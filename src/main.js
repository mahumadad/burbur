import * as Tone from 'tone'
import { CONFIG } from './config.js'
import { createSwarm, updateSwarm, attract, perturbPhases } from './sim/fireflies.js'
import { createAmbient } from './sim/ambient.js'
import { createEcosystem } from './sim/ecosystem.js'
import { parseFijos } from './sim/urlFijos.js'
import { createCensus, castOf } from './sim/agents.js'
import { createEventEngine } from './sim/events.js'
import { narrate } from './sim/narrator.js'
import { WORLDS, worldById } from './worlds/registry.js'
import { createAudio } from './audio/engine.js'
import { unlockIOSAudio } from './audio/ios-unmute.js'
import { createHud } from './ui/hud.js'
import { createEventLog } from './ui/eventlog.js'
import { createWorldSelector } from './ui/selector.js'
import { createShake } from './ui/shake.js'

// Reloj HH:MM a partir del avance del día (para los timestamps del log).
function clockLabel(eco) {
  const frac = (eco.phaseIndex + eco.phaseT) / 12
  const h = Math.floor(frac * 24) % 24
  const m = Math.floor(((frac * 24) % 1) * 60)
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0')
}

const overlay = document.getElementById('overlay')
const app = document.getElementById('app')
let running = false

// La semilla de la puerta late en los colores de los mundos que hay adentro
// (acentos del registry), pasando suave de uno al otro — un guiño a lo que espera.
const seedEl = document.querySelector('.seed')
let seedTimer = null
if (seedEl) {
  const accents = WORLDS.map((w) => w.accent)
  let ci = 0
  seedEl.style.color = accents[0]
  seedTimer = setInterval(() => { seedEl.style.color = accents[ci = (ci + 1) % accents.length] }, 3200)
}

async function start() {
  if (running) return
  running = true
  // La semilla se abre y el velo se disuelve mientras el mundo aparece detrás;
  // el overlay se saca del DOM al terminar la animación (~1.3s).
  overlay.classList.add('leaving')
  setTimeout(() => overlay.classList.add('hidden'), 1300)
  if (seedTimer) clearInterval(seedTimer)

  // iOS silencia el Web Audio con el switch de silencio; esto lo desbloquea
  // DENTRO del gesto del tap (debe ir antes del primer await).
  unlockIOSAudio()
  // Búfer de audio de 0,2 s: responde un poco después, pero no se
  // entrecorta cuando el computador está ocupado.
  Tone.setContext(new Tone.Context({ latencyHint: 0.2 }))
  await Tone.start()
  // Piezas GLOBALES (persisten entre mundos): audio, ambiente, ecosistema, HUD.
  const audio = await createAudio(CONFIG)
  const ambient = createAmbient(CONFIG.ambient)
  const ecosystem = createEcosystem(CONFIG.ecosystem)
  // Depuración/exhibición: la URL puede FIJAR variables del ecosistema (ver
  // sim/urlFijos.js y el README). P. ej. ?snow=1, ?rain=1&wind=1, ?weather=heavy
  // rain, ?season=0.6, ?temperatura=-5. El ecosistema aplica casi todas; el
  // viento se computa acá, así que lo pinamos abajo en el loop. ?grown (leído en
  // cada mundo) además nace los árboles adultos: con la estación fija el año no da
  // la vuelta, así que sin esto se quedarían de plantón y no verías la copa.
  const fijos = parseFijos(location.search)
  ecosystem.setFijos(fijos)
  const eventLog = createEventLog('#8fe04a')
  const hud = createHud('#8fe04a', {
    // Tres capas independientes (los sliders del panel).
    onDrone: (db) => audio.setDroneVol(db),        // FONDO: el drone ambiental
    onWorld: (db) => audio.setWeatherVol(db),      // MUNDO: truenos, viento, lluvia
    onActivity: (db) => audio.setActivityVol(db),  // ACTIVIDAD: la fauna y los eventos
  })

  // ── Registro de mundos: el mundo activo se construye/reemplaza en caliente ──
  // Cada mundo tiene lo SUYO (swarm, censo, escena, motor de eventos); al cambiar
  // se construye el nuevo y se hace dispose del viejo.
  let world = null
  let selector = null
  function applyAccent(accent) {
    document.documentElement.style.setProperty('--accent', accent)
  }
  function buildWorld(id) {
    const def = worldById(id)
    const swarm = createSwarm(CONFIG.fireflies)
    // El mundo puede declarar qué slots vuelan (`def.aerial`): esos solo reciben
    // aves. Sin declararlo, el censo asigna como siempre.
    const pop = createCensus(def.census, CONFIG.fireflies.count, undefined,
      def.aerial ? (i) => def.aerial(i, CONFIG) : null,
      def.slotClass ? (i) => def.slotClass(i, CONFIG) : null, def.uniqueNames)
    // El vocabulario del mundo (fases y climas) cambia con el mundo; el reloj no.
    ecosystem.setProfile(def.ecosystem)
    const scene = def.build(app, CONFIG, pop.visible.map((v) => v.name))
    // Cada mundo narra con su propio vocabulario; sin léxico, el del bosque. Una
    // escena puede traer el suyo, atado a lo que hacen sus individuos.
    const lexicon = scene.lexicon ?? def.lexicon
    const events = createEventEngine(scene.lexicon ? castOf(pop) : pop, { ...CONFIG.events, lexicon })
    applyAccent(def.accent)
    // El panel ECOSISTEMA se adapta al mundo (la célula oculta la estación, etc.).
    hud.setWorld(def.hud)
    // El bed de "mundo" (clima de exterior) se apaga en mundos interiores; si no,
    // arrastraba el fondo de lluvia/viento de los demás mundos (célula, neurona).
    // El bed de "mundo" se apaga en interiores (célula, neurona). La poza NO lo
    // apaga: es lo que `setWind` modula, y bajo el agua eso es la corriente.
    const ax0 = def.audio || {}
    audio.setWeatherBed(ax0.rain !== false || ax0.surf === true)
    return { def, swarm, pop, scene, events, lexicon }
  }
  function switchWorld(id) {
    if (world && world.def.id === id) return
    // Liberar el mundo viejo (y su contexto WebGL) ANTES de construir el nuevo,
    // así nunca hay dos contextos vivos a la vez (evita la pantalla negra).
    if (world) world.scene.dispose()
    // El throb del drone es global: cada mundo que lo mueva (la neurona) lo hace
    // por evento; al salir se vuelve al valor por defecto para no arrastrarlo.
    audio.setThrob(0.2)
    world = buildWorld(id)
    eventLog.clear() // el REGISTRO es por mundo: se vacía al cambiar
    if (selector) selector.setActive(world.def.id)
  }
  // Nombre de paridad con murmur (el selector de mundo lo llama).
  window.setScene = switchWorld
  world = buildWorld('land')

  // ── Shake: sacude el mundo (dispersa individuos + traqueteo + alarma) ──
  let lastEco = null
  function doShake() {
    if (world && world.scene.scare) world.scene.scare(1)
    audio.rattle()
    // En la neurona la sacudida es un SHOCK terapéutico: el traqueteo hace de
    // choque y no va el graznido de alarma (no pega dentro de un cerebro).
    const neuron = world && world.def.id === 'neuron'
    if (!neuron && world?.def.audio?.crow !== false) audio.fauna('flying_animal', 'all around', 'crow') // graznido de alarma
    if (lastEco) {
      const ev = neuron
        ? { type: 'conflict', kind: 'shock', log: 'Un shock recorre la red: se reinicia y se calma.', short: 'shock · reset' }
        : { type: 'shift', log: 'El mundo fue sacudido.', short: 'sacudida' }
      eventLog.push(ev, clockLabel(lastEco))
    }
  }
  const shake = createShake(doShake) // gestos físicos + animación
  // Selector VERTICAL a la derecha (mundos + tarjeta de AGITAR), estilo murmur,
  // pensado para mobile. La tarjeta de agitar usa el mismo trigger que los gestos.
  selector = createWorldSelector(WORLDS, 'land', switchWorld, shake.trigger)

  // Interacción: el mouse atrae a los individuos cercanos del mundo activo.
  let mouse = null
  app.addEventListener('pointermove', (e) => {
    const rect = app.getBoundingClientRect()
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1)
    mouse = { x: nx * CONFIG.fireflies.bounds.x, y: ny * CONFIG.fireflies.bounds.y }
    // El nombre del agente aparece al pasar el mouse por encima (no en el centro).
    if (world.scene.setPointer) world.scene.setPointer(nx, ny)
  })
  app.addEventListener('pointerleave', () => {
    mouse = null
    if (world.scene.setPointer) world.scene.setPointer(null, null)
  })
  // Barra espaciadora: perturba las fases (desincroniza → mira cómo re-sincronizan).
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); perturbPhases(world.swarm, Math.PI) }
  })

  let last = performance.now()
  let lightningCooldown = 4
  // Antiflood de los pulsos de ATP (M2): token bucket de ~6/s sostenidos. El
  // pop visual del mundo no pasa por acá — solo limita cuánto SUENA.
  const PULSE_TOKENS_MAX = 6
  let pulseTokens = PULSE_TOKENS_MAX
  // Los spikes de la neurona son MUCHOS (lluvia de clicks): bucket más alto.
  const SPIKE_TOKENS_MAX = 22
  let spikeTokens = SPIKE_TOKENS_MAX
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    // Se leen del mundo activo cada frame → tras un cambio, apuntan al nuevo.
    const { swarm, pop, scene, events } = world
    if (mouse) attract(swarm, CONFIG.fireflies, mouse.x, mouse.y, 0.6 * dt)
    const eco = ecosystem.update(dt) // eco.seasonT lo da el ecosistema (para HUD + follaje)
    lastEco = eco
    // En los mundos que van por oleadas el panel sigue la tensión que lleva la escena.
    const tidal = world.def.audio?.trance && eco.heat != null, still = tidal && eco.hush > 0.3
    if (tidal) {
      eco.tension = Math.min(1, eco.tension * 0.5 + eco.heat * 0.6) * (1 - eco.hush)
      eco.activity *= 1 - 0.9 * eco.hush
    }
    hud.update(eco)
    audio.setMood(eco.tension)

    // Motor de eventos: alimenta el log, la píldora y un acento de sonido.
    const evs = still ? [] : events.update(dt, { // en el umbral nadie habla
      time: performance.now() / 1000,
      phase: eco.phase, weather: eco.weather, activity: eco.activity,
      changedTime: eco.changedTime, changedWeather: eco.changedWeather,
    })
    if (evs.length) {
      const label = clockLabel(eco)
      for (const ev of evs) {
        eventLog.push(ev, label)
        // Cada agente tiene su voz (fauna). Los acentos sintéticos de los eventos
        // de "sonido" ambiental se quitaron: quedaban como pings raros sobre el drone.
        if (ev.agentType) audio.fauna(ev.agentType, ev.dir, ev.agent)
      }
    }

    // Sonidos de exterior gateados por mundo: la célula no truena ni llueve.
    const ax = world.def.audio || {}
    // Tormenta: relámpagos y truenos cuando llueve (más con lluvia fuerte).
    // NO cuando hace frío suficiente para nevar (nada de "thundersnow"), ni en
    // mundos sin lluvia (interior). `coldStorm` nombra el clima que truena aunque
    // hiele: la tormenta eléctrica del altiplano.
    if (ax.rain !== false && eco.rain > (ax.thunderFrom ?? 0.3) && (eco.temperature > -3 || ax.coldStorm === eco.weather)) {
      lightningCooldown -= dt
      if (lightningCooldown <= 0 && Math.random() < 1.1 * dt * eco.rain) {
        lightningCooldown = 2.5 + Math.random() * 5
        const strength = 0.55 + eco.rain * 0.45
        scene.flash(0.7 * strength)
        // El trueno llega tras el destello (según "distancia").
        const delay = 300 + Math.random() * 1600
        setTimeout(() => audio.thunder(strength), delay)
        if (Math.random() < 0.5) setTimeout(() => scene.flash(0.4 * strength), 90)
      }
    }

    // El enjambre avanza (los latidos son SOLO visuales): se quitaron las notas
    // melódicas de las luciérnagas — sobre el drone sonaban como "pings locos".
    updateSwarm(swarm, CONFIG.fireflies, dt)
    const env = ambient.update(dt)
    let wind = Math.max(env.wind, eco.rain * 0.4)
    eco.wind = wind // el mundo lo usa para mecer el pasto y soltar hojas
    if (fijos.wind != null) { eco.wind = fijos.wind; wind = fijos.wind }
    audio.setWind(wind)
    // Lluvia: siseo por intensidad + goteo a un ritmo proporcional. En mundos
    // sin lluvia (célula) se silencia aunque el "clima" del perfil tenga agua.
    audio.setRain(ax.rain === false ? 0 : eco.rain)
    if (ax.rain !== false && eco.rain > 0.02 && Math.random() < eco.rain * 26 * dt) audio.drip()
    // Poza: bajo el agua no llueve. El "clima" es oleaje — marejada de fondo,
    // burbujas al romper y el cascabeleo de las piedras con la resaca.
    if (ax.surf === true) {
      audio.surge(eco.rain)
      if (eco.rain > 0.05 && Math.random() < eco.rain * 14 * dt) audio.bubble()
      if (Math.random() < eco.rain * 2.5 * dt) audio.stoneKnock()
    } else {
      audio.surge(0)
    }
    // Los grillos son de clima cálido: enmudecen con el frío y fuera del bosque/laguna.
    if (ax.insects !== false && env.cricket && eco.temperature > 4 && Math.random() < eco.activity) audio.cricket()
    if (ax.owl !== false && env.owl) audio.owl()
    const predations = scene.update(swarm, dt, eco)
    audio.trance(ax.trance ? eco.trance : null, eco.weight) // la escena dice con cuánta fuerza
    audio.weigh(ax.trance ? eco.rough : 0) // cuánto se tuerce la mezcla: solo con la boa
    audio.hush(ax.trance ? eco.hush : 0) // y cuánto silencio pide el umbral
    audio.charge(ax.trance ? eco.volt : 0) // y cuánta corriente trae
    // El bucket se recarga en el tiempo, no por evento: sostiene ~6/s incluso
    // en frames sin pulsos.
    pulseTokens = Math.min(PULSE_TOKENS_MAX, pulseTokens + PULSE_TOKENS_MAX * dt)
    spikeTokens = Math.min(SPIKE_TOKENS_MAX, spikeTokens + SPIKE_TOKENS_MAX * dt)
    // Eventos grandes del mundo activo: la predación del bosque (manda
    // hunterIdx) o eventos propios de otros mundos (mandan agent/agentType ya
    // resueltos, o solo kind, para lo que no tiene individuo en el censo).
    if (predations && predations.length) {
      const label = clockLabel(eco)
      for (const p of predations) {
        // El pulso de ATP es sonido puro (el latido del consumo): no se narra.
        if (p.type === 'pulse') {
          if (pulseTokens >= 1) { pulseTokens -= 1; audio.triggerFlash(ax.pulse01 ? (p.y * 2 - 1) * CONFIG.fireflies.bounds.y : p.y, 0.5) }
          continue
        }
        // Spike de la neurona: un click seco, con su propio bucket (más denso).
        if (p.type === 'spike') {
          if (spikeTokens >= 1) { spikeTokens -= 1; audio.spike(p.pan || 0, p.bright || 1) }
          continue
        }
        // Ritmo cerebral: mueve el throb del drone a la banda dominante.
        if (p.type === 'throb') { audio.setThrob(p.hz); continue }
        const idx = p.agentIdx ?? p.hunterIdx
        const who = idx != null ? pop.visible[idx] : null
        const agent = p.agent ?? who?.name
        const agentType = p.agentType ?? who?.type
        if (!agent && !p.kind) continue // solo se descarta lo vacío de verdad
        const ev = { type: p.type ?? 'conflict', agent, agentIdx: idx, dir: p.dir, kind: p.kind, lost: p.lost, target: p.target, mode: p.mode }
        const text = narrate({ ...ev, agentType },
          { phase: eco.phase, weather: eco.weather }, undefined, world.lexicon)
        eventLog.push({ ...ev, agentType, ...text }, label)
        if (agentType) audio.fauna(agentType, p.dir, agent)
      }
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

overlay.addEventListener('click', start)
