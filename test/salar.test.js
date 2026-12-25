import { describe, it, expect, vi } from 'vitest'
import { PerspectiveCamera, Vector3, Scene, Group } from 'three'
import { CONFIG, CENSUS, LEXICON, PROFILE, slotClass } from '../src/worlds/salar/definition.js'
import { EVENT_KINDS, createSalar, stepSalar, scareSalar, slotPosition } from '../src/sim/salarField.js'
import { lensNDC } from '../src/render/lens.js'
import { portraitOrbit } from '../src/render/stageOptions.js'
import { CONFIG as APP } from '../src/config.js'
import { createCensus } from '../src/sim/agents.js'
import { createEcosystem } from '../src/sim/ecosystem.js'
import { createEventEngine } from '../src/sim/events.js'
import { narrate } from '../src/sim/narrator.js'
import { createSalarScene } from '../src/worlds/salar.js'
import { facets } from './helpers/facets.js'

// Anota dónde dice la simulación que está cada individuo (sin cambiar nada).
const seen = vi.hoisted(() => [])
vi.mock('../src/sim/salarField.js', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    slotPosition: (state, i, out) => {
      const p = real.slotPosition(state, i, out)
      seen[i] = { x: p.x, y: p.y, z: p.z }
      return p
    },
  }
})

// El escenario real necesita WebGL; este doble conserva escena y cámara de
// three, así el render corre entero (salvo compilar shaders y pintar).
const stages = vi.hoisted(() => [])
vi.mock('../src/render/stage.js', () => ({
  createStage: (container, cfg) => {
    const aspect = container.clientWidth / container.clientHeight
    const camera = new PerspectiveCamera(93.2, aspect, 0.5, 900)
    const target = new Vector3(...cfg.stage.camera.target)
    camera.position.setFromSphericalCoords(cfg.stage.camera.orbR, cfg.stage.camera.phi, 0).add(target)
    camera.lookAt(target)
    const metrics = { w: container.clientWidth, h: container.clientHeight, ox: 0, oy: 0, dpr: 1, proj: 425 }
    const stage = {
      scene: new Scene(), camera, metrics, flashes: [], rendered: 0, disposed: false,
      controls: { target, maxDistance: cfg.stage.orbit.maxDist },
      labelEl: { style: {}, textContent: '' },
      setResizeHook: (fn) => { stage.onResize = fn; fn(metrics) },
      flash: (v) => { stage.flashes.push(v) }, resize: () => {},
      render: () => { stage.rendered++ }, dispose: () => { stage.disposed = true },
    }
    stages.push(stage)
    return stage
  },
}))

const TYPES = ['flamingo', 'vicuna', 'predator', 'bird', 'salar']
const count = (type) => Array.from({ length: 18 }, (_, i) => slotClass(i)).filter((t) => t === type).length
function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

describe('censo y slots de SALAR', () => {
  it('los flamencos son mayoría y cada slot recibe un nombre de su clase', () => {
    expect(count('flamingo')).toBeGreaterThanOrEqual(9)
    for (const t of ['vicuna', 'predator', 'bird']) expect(count(t)).toBeGreaterThan(0)
    const { visible } = createCensus(CENSUS, 18, Math.random, null, slotClass)
    for (let i = 0; i < 18; i++) expect(visible[i].type).toBe(slotClass(i))
  })

  it('usa tipos válidos y el paisaje está marcado static', () => {
    for (const a of CENSUS) expect(TYPES).toContain(a.type)
    for (const a of CENSUS.filter((x) => x.type === 'salar')) expect(a.static).toBe(true)
  })
})

describe('perfil de SALAR', () => {
  it('tiene 12 fases y entre 5 y 7 climas, todos con datos finitos', () => {
    expect(PROFILE.phases).toHaveLength(12)
    expect(PROFILE.phaseData).toHaveLength(12)
    expect(new Set(PROFILE.phases).size).toBe(12)
    expect(PROFILE.weathers).toEqual(Object.keys(CONFIG.weathers))
    expect(PROFILE.weathers).toEqual([
      'despejado', 'viento blanco', 'camanchaca', 'tormenta eléctrica', 'invierno altiplánico', 'nevada',
    ])
    for (const p of PROFILE.phaseData) {
      expect(p.light).toHaveLength(3)
      for (const v of [p.act, p.temp, p.gain, ...p.light]) expect(Number.isFinite(v)).toBe(true)
    }
    for (const w of PROFILE.weathers) {
      for (const k of ['act', 'tension', 'temp', 'rain', 'fog']) expect(Number.isFinite(PROFILE.weatherData[w][k])).toBe(true)
      for (const k of ['wind', 'cloud', 'mist', 'whiteout', 'snow', 'rain', 'storm']) {
        expect(Number.isFinite(CONFIG.weathers[w][k])).toBe(true)
      }
    }
  })

  it('la amplitud térmica va de unos -15 a 20 °C', () => {
    let min = Infinity, max = -Infinity
    for (const weather of PROFILE.weathers) {
      for (const season of [0, 0.25, 0.35, 0.6, 0.85]) {
        const eco = createEcosystem({ dayLengthSec: 120, weatherMinSec: 1e6, weatherMaxSec: 1e6, startPhase: 0 })
        eco.setProfile(PROFILE)
        eco.setFijos({ weather, season })
        for (let i = 0; i < 120; i++) {
          const s = eco.update(1)
          min = Math.min(min, s.temperature); max = Math.max(max, s.temperature)
        }
      }
    }
    expect(min).toBeGreaterThanOrEqual(-17)
    expect(min).toBeLessThanOrEqual(-14)
    expect(max).toBeGreaterThanOrEqual(19)
    expect(max).toBeLessThanOrEqual(22)
  })
})

describe('léxico de SALAR', () => {
  const ctx = { phase: 'alba', weather: 'camanchaca' }

  it('cada suceso que emite la simulación tiene su frase, con o sin nombre', () => {
    for (const kind of EVENT_KINDS) {
      expect(typeof LEXICON.byKind[kind]).toBe('function')
      for (const ev of [{ type: 'moment', kind }, { type: 'moment', kind, agent: 'zorro Atoq', agentType: 'predator' }]) {
        const out = narrate(ev, ctx, () => 0.5, LEXICON)
        expect(out.log.length).toBeGreaterThan(0)
        expect(out.short.length).toBeGreaterThan(0)
        expect(out.log + out.short).not.toMatch(/undefined|null|NaN/)
      }
    }
  })

  it('el zorro que falla dice sobre quién saltó', () => {
    const say = (target) => narrate({ type: 'moment', kind: 'miss', target, agent: 'zorro Atoq' }, ctx, () => 0.5, LEXICON).log
    expect(LEXICON.byKind.miss(ctx, { kind: 'miss', target: 'flamingo' }).log).toMatch(/flamenco/i)
    expect(say(undefined)).toMatch(/Zorro Atoq/)
  })

  it('narra todos los tipos de evento del motor sin huecos', () => {
    const pop = createCensus(CENSUS, 18, Math.random, null, slotClass)
    for (const a of pop.census) expect(LEXICON.actions[a.type]).toBeDefined()
    const engine = createEventEngine(pop, { baseRate: 40, ambientProb: 0.35, lexicon: LEXICON })
    const types = new Set()
    for (let i = 0; i < 400; i++) {
      for (const e of engine.update(0.5, { time: i, ...ctx, activity: 1, changedTime: i % 40 === 0, changedWeather: false })) {
        types.add(e.type)
        expect(e.log).not.toMatch(/undefined|NaN/)
      }
    }
    expect([...types]).toEqual(expect.arrayContaining(['sound', 'overview', 'shift', 'conflict', 'moment']))
  })
})

// El encuadre se prueba con la misma cámara y el mismo lente que usa stage.js.
describe.each([
  ['escritorio', 1440 / 900, 0.08],
  ['móvil vertical', 390 / 844, 0.05],
])('encuadre en %s', (_, aspect, minBird) => {
  const { camera: cam, orbit, breathe } = CONFIG.stage
  const dist = portraitOrbit(cam.orbR, aspect)
  const target = new Vector3(cam.target[0], breathe.baseY, cam.target[2])
  const view = (azimuth) => {
    const c = new PerspectiveCamera(50 + APP.render.fisheye * 72, aspect, 0.5, 900)
    c.position.setFromSphericalCoords(dist, cam.phi, azimuth).add(target)
    c.lookAt(target)
    c.updateMatrixWorld()
    return (p) => {
      const v = new Vector3(p.x, p.y, p.z).project(c)
      return lensNDC(v.x, v.y, APP.render.fisheye)
    }
  }
  const azimuths = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2)

  it('caben los 18 individuos, en el suelo y en vuelo, en toda la vuelta', () => {
    const rand = seeded(31)
    const state = createSalar(CONFIG, slotClass, rand)
    const eco = { weather: 'despejado', seasonT: 0.35, activity: 0.7, windDir: 0, wind: 0, phaseIndex: 6, phaseT: 0 }
    const points = []
    for (let k = 0; k < 90; k++) {
      if (k === 30) scareSalar(state, CONFIG, 1)
      for (let i = 0; i < 20; i++) stepSalar(state, CONFIG, 0.1, eco, [], rand)
      for (let i = 0; i < 18; i++) points.push({ ...slotPosition(state, i) })
    }
    let worst = 0
    for (const az of azimuths) {
      const project = view(az)
      for (const p of points) {
        const [x, y] = project(p)
        worst = Math.max(worst, Math.abs(x), Math.abs(y))
      }
    }
    expect(worst).toBeLessThanOrEqual(1)
  })

  it('un flamenco en el centro se lee: ocupa una parte visible del alto', () => {
    for (const az of azimuths) {
      const project = view(az)
      const [, foot] = project({ x: 0, y: 0, z: 0 })
      const [, head] = project({ x: 0, y: CONFIG.flock.height, z: 0 })
      expect((head - foot) / 2).toBeGreaterThan(minBird)
    }
  })

  it('la órbita permite esa distancia y deja ver el horizonte', () => {
    expect(orbit.maxDist).toBeGreaterThanOrEqual(dist)
    const [, horizon] = view(0)({ x: 0, y: 0, z: -5000 })
    expect(horizon).toBeGreaterThan(0.6)
    expect(horizon).toBeLessThan(0.95)
  })
})

describe('escena de SALAR', () => {
  const wide = { clientWidth: 1440, clientHeight: 900 }
  const names = Array.from({ length: 18 }, (_, i) => `individuo ${i}`)
  const swarm = { flash: new Float32Array(18).fill(0.5), phases: Array.from({ length: 18 }, (_, i) => i * 0.4) }
  const ecoFor = (weather, over = {}) => ({
    weather, seasonT: 0.35, activity: 0.7, windDir: 1, wind: 0.3, gain: 1.1, light: [1, 0.9, 0.8],
    temperature: -4, rain: PROFILE.weatherData[weather].rain, fog: PROFILE.weatherData[weather].fog,
    phase: 'alba', phaseIndex: 2, phaseT: 0.2, ...over,
  })
  /** Cuántos valores no finitos quedan en los buffers que se suben a la GPU. */
  const broken = (scene) => {
    let bad = 0
    scene.traverse((o) => {
      for (const attr of Object.values(o.geometry?.attributes ?? {})) {
        for (const v of attr.array) if (!Number.isFinite(v)) bad++
      }
      for (const v of o.instanceMatrix?.array ?? []) if (!Number.isFinite(v)) bad++
      for (const u of Object.values(o.material?.uniforms ?? {})) {
        if (typeof u.value === 'number' && !Number.isFinite(u.value)) bad++
      }
    })
    return bad
  }
  const named = (scene, name) => {
    const found = scene.getObjectByName(name)
    expect(found, `falta ${name} en la escena`).toBeDefined()
    return found
  }

  it('dibuja todos los climas y agitar sin errores ni NaN', () => {
    const world = createSalarScene(wide, APP, names)
    const stage = stages.at(-1)
    const kinds = new Set()
    for (const weather of Object.keys(CONFIG.weathers)) {
      for (let i = 0; i < 600; i++) {
        const eco = ecoFor(weather)
        for (const e of world.update(swarm, 0.05, eco)) kinds.add(e.kind ?? e.type)
        expect(eco.seasonLabel).toBe('estación húmeda')
      }
    }
    world.scare(1)
    world.setPointer(0, 0)
    for (let i = 0; i < 80; i++) world.update(swarm, 0.05, ecoFor('despejado', { phaseIndex: 11 }))
    expect([...kinds]).toEqual(expect.arrayContaining(['pulse', 'march', 'geyser', 'mirror']))
    expect(stage.rendered).toBe(600 * 6 + 80)
    expect(broken(stage.scene)).toBe(0)
  })

  it('lo que la simulación decide llega a la pantalla', () => {
    const world = createSalarScene(wide, APP, names)
    const stage = stages.at(-1)
    const ground = named(stage.scene, 'suelo').material.uniforms
    const birds = named(stage.scene, 'animales-palos')
    world.update(swarm, 0.05, ecoFor('despejado'))
    expect(ground.uFlood.value).toBe(0)
    expect(birds.count).toBeGreaterThan(200)
    const still = birds.instanceMatrix.array.slice(0, 160)
    for (let i = 0; i < 1600; i++) world.update(swarm, 0.05, ecoFor('invierno altiplánico'))
    expect(ground.uFlood.value).toBe(1)
    expect(birds.instanceMatrix.array.slice(0, 160)).not.toEqual(still)
    expect(named(stage.scene, 'costra').geometry.attributes.aCrack.array.every((v) => v < 0.05)).toBe(true)
  })

  it('los animales están hechos de figuras simples de caras planas', () => {
    const world = createSalarScene(wide, APP, names)
    const { scene } = stages.at(-1)
    world.update(swarm, 0.05, ecoFor('despejado'))
    for (const shape of ['palos', 'conos', 'gemas', 'cubos', 'cristales']) {
      const mesh = named(scene, `animales-${shape}`)
      expect(mesh.count, shape).toBeGreaterThan(0)
      const { faces, flat } = facets(mesh.geometry)
      expect(faces, shape).toBeLessThanOrEqual(20)
      expect(flat, shape).toBe(faces)
    }
    expect(scene.getObjectByName('animales-bolas')).toBeUndefined()
  })

  it('refleja en el agua a los animales y los volcanes', () => {
    createSalarScene(wide, APP, names)
    const stage = stages.at(-1)
    const mirror = named(stage.scene, 'reflejos')
    expect(mirror).toBeInstanceOf(Group)
    expect(mirror.scale.y).toBe(-1)
    expect(mirror.getObjectByName('reflejo-animales-palos')).toBeDefined()
    expect(mirror.getObjectByName('reflejo-volcan')).toBeDefined()
  })

  const run = (world, sec, weather, sw = swarm) => {
    const events = []
    for (let i = 0; i < Math.round(sec / 0.05); i++) events.push(...world.update(sw, 0.05, ecoFor(weather)))
    return events
  }
  const calm = () => ({ flash: new Float32Array(18), phases: Array.from({ length: 18 }, (_, i) => i * 0.4) })

  it('agitar hace despegar a la bandada', () => {
    const world = createSalarScene(wide, APP, names)
    expect(run(world, 1, 'despejado').map((e) => e.kind)).not.toContain('takeoff')
    world.scare(1)
    expect(run(world, 1, 'despejado').map((e) => e.kind)).toContain('takeoff')
  })

  it('cuando el enjambre se sincroniza, los flamencos marchan', () => {
    const together = { flash: new Float32Array(18), phases: new Array(18).fill(1) }
    // Desde que termina una marcha, la siguiente por reloj tarda 55 s o más:
    // antes de eso solo el enjambre puede armarla.
    const second = (sw) => {
      const random = vi.spyOn(Math, 'random').mockImplementation(seeded(5))
      const world = createSalarScene(wide, APP, names)
      let started = false
      for (let i = 0; i < 120 && !started; i++) started = run(world, 1, 'despejado', calm()).some((e) => e.kind === 'march')
      expect(started).toBe(true)
      run(world, CONFIG.flock.marchSec + 1, 'despejado', calm())
      const kinds = run(world, CONFIG.flock.marchCooldown + 3, 'despejado', sw).map((e) => e.kind)
      random.mockRestore()
      return kinds
    }
    // El zorro no va por los flamencos: un despegue reiniciaría la espera.
    const share = CONFIG.fauna.fox.flamingoShare
    CONFIG.fauna.fox.flamingoShare = 0
    try {
      expect(second(calm())).not.toContain('march')
      expect(second(together)).toContain('march')
    } finally {
      CONFIG.fauna.fox.flamingoShare = share
    }
  })

  it('cada individuo late en pantalla con su destello', () => {
    const world = createSalarScene(wide, APP, names)
    const colors = named(stages.at(-1).scene, 'animales-palos').instanceColor
    const sum = () => colors.array.reduce((a, v) => a + v, 0)
    const sw = calm()
    run(world, 0.05, 'despejado', sw)
    const dark = sum()
    for (let slot = 0; slot < 15; slot++) {
      sw.flash.fill(0)
      sw.flash[slot] = 1
      run(world, 0.05, 'despejado', sw)
      expect(sum(), `el slot ${slot} no se ilumina`).toBeGreaterThan(dark + 1)
    }
  })

  it('el vapor de los géiseres se ve al alba', () => {
    const world = createSalarScene(wide, APP, names)
    const steam = named(stages.at(-1).scene, 'vapor').geometry.attributes
    expect(run(world, 20, 'despejado').map((e) => e.kind)).toContain('geyser')
    expect(steam.aAlpha.array.filter((a) => a > 0.05).length).toBeGreaterThan(30)
  })

  it.each([
    ['viento blanco', 'ventisca', (o) => o.geometry.drawRange.count],
    ['camanchaca', 'camanchaca', (o) => (o.visible ? Math.max(...o.geometry.attributes.aAlpha.array) : 0)],
    ['nevada', 'nieve', (o) => (o.visible ? 1 : 0)],
    ['tormenta eléctrica', 'lluvia', (o) => (o.visible ? 1 : 0)],
  ])('con %s se ve en la escena (%s)', (weather, name, amount) => {
    const world = createSalarScene(wide, APP, names)
    const thing = named(stages.at(-1).scene, name)
    run(world, 0.05, 'despejado')
    const before = amount(thing)
    run(world, 6, weather)
    expect(amount(thing)).toBeGreaterThan(before)
  })

  const luma = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z

  it('la sal es blanca de día, cálida al atardecer y azulada de noche', () => {
    const world = createSalarScene(wide, APP, names)
    const u = named(stages.at(-1).scene, 'suelo').material.uniforms
    const at = (phaseIndex) => {
      world.update(swarm, 0.05, ecoFor('despejado', { phaseIndex, phaseT: 0, light: [1, 1, 1], gain: 1 }))
      return u.uSalt.value.clone().multiply(u.uSaltLight.value)
    }
    const noon = at(6), dusk = at(9), night = at(0)
    expect(Math.min(noon.x, noon.y, noon.z)).toBeGreaterThan(0.78)
    expect(noon.x - noon.z).toBeLessThan(0.15)
    expect(dusk.x - dusk.z).toBeGreaterThan(0.2)
    expect(dusk.x).toBeGreaterThan(0.75)
    expect(night.z).toBeGreaterThan(night.x * 1.4)
    expect(luma(night)).toBeLessThan(luma(noon) * 0.4)
  })

  it('en la tarde despejada de estación húmeda la costra sigue blanca', () => {
    const world = createSalarScene(wide, APP, names)
    const u = named(stages.at(-1).scene, 'suelo').material.uniforms
    world.update(swarm, 0.05, ecoFor('despejado', { phaseIndex: 8, phaseT: 0 }))
    const salt = u.uSalt.value.clone().multiply(u.uSaltLight.value)
    expect(Math.min(salt.x, salt.y, salt.z)).toBeGreaterThan(0.65)
  })

  it('en estación húmeda la sal brilla mojada y en la seca no', () => {
    const world = createSalarScene(wide, APP, names)
    const u = named(stages.at(-1).scene, 'suelo').material.uniforms
    const wait = (seasonT) => {
      for (let i = 0; i < 600; i++) world.update(swarm, 0.05, ecoFor('despejado', { seasonT }))
      return u.uWet.value
    }
    expect(wait(0.35)).toBeGreaterThan(0.9)
    expect(wait(0.8)).toBeLessThan(0.1)
  })

  it('la laguna es clara en la orilla y oscura al centro', () => {
    createSalarScene(wide, APP, names)
    const u = named(stages.at(-1).scene, 'suelo').material.uniforms
    u.uShallow.value.forEach((shallow, i) => expect(luma(shallow)).toBeGreaterThan(luma(u.uWater.value[i]) * 2.5))
    expect(u.uShallow.value).toHaveLength(CONFIG.lagoons.length)
  })

  it('el destello del host dibuja un rayo', () => {
    const world = createSalarScene(wide, APP, names)
    const stage = stages.at(-1)
    const bolt = named(stage.scene, 'rayo')
    world.update(swarm, 0.05, ecoFor('despejado'))
    expect(bolt.visible).toBe(false)
    world.flash(0.7)
    world.update(swarm, 0.05, ecoFor('tormenta eléctrica'))
    expect(bolt.visible).toBe(true)
    expect(stage.flashes).toContain(0.7)
  })

  it('el puntero muestra el nombre de un individuo', () => {
    const world = createSalarScene(wide, APP, names)
    const stage = stages.at(-1)
    let shown = null
    for (let i = 0; i < 100 && !shown; i++) {
      world.setPointer((i % 10) * 0.08 - 0.36, Math.floor(i / 10) * 0.08 - 0.36)
      world.update(swarm, 0.016, ecoFor('despejado'))
      if (stage.labelEl.style.opacity === '1') shown = stage.labelEl.textContent
    }
    expect(names).toContain(shown)
    world.setPointer(null, null)
    world.update(swarm, 0.016, ecoFor('despejado'))
    expect(stage.labelEl.style.opacity).toBe('0')
  })

  it('la etiqueta cae sobre el individuo tal como lo deja el lente', () => {
    const world = createSalarScene(wide, APP, names)
    const stage = stages.at(-1)
    const project = (p, lens) => {
      const v = new Vector3(p.x, p.y, p.z).project(stage.camera)
      return lens ? lensNDC(v.x, v.y, APP.render.fisheye) : [v.x, v.y]
    }
    world.setPointer(0, 0)
    world.update(swarm, 0.001, ecoFor('despejado'))
    // Lejos del centro es donde el lente mueve más la imagen.
    const bend = (p) => Math.hypot(...project(p, true).map((v, k) => v - project(p, false)[k]))
    const far = seen.map((_, i) => i).sort((a, b) => bend(seen[b]) - bend(seen[a]))[0]
    expect(bend(seen[far])).toBeGreaterThan(0.15)
    world.setPointer(...project(seen[far], true))
    world.update(swarm, 0.001, ecoFor('despejado'))
    const shown = names.indexOf(stage.labelEl.textContent)
    expect(stage.labelEl.style.opacity).toBe('1')
    expect(shown).toBeGreaterThanOrEqual(0)
    const [sx, sy] = project(seen[shown], true)
    expect(Math.hypot(sx - project(seen[far], true)[0], sy - project(seen[far], true)[1])).toBeLessThan(0.02)
    expect(parseFloat(stage.labelEl.style.left)).toBeCloseTo((sx * 0.5 + 0.5) * 1440, 0)
  })

  it('en móvil vertical parte más lejos y sigue el cambio de formato', () => {
    createSalarScene({ clientWidth: 390, clientHeight: 844 }, APP, names)
    const tall = stages.at(-1)
    const far = portraitOrbit(CONFIG.stage.camera.orbR, 390 / 844)
    expect(far).toBeGreaterThan(CONFIG.stage.camera.orbR * 1.4)
    expect(tall.camera.position.distanceTo(tall.controls.target)).toBeCloseTo(far, 4)
    tall.camera.aspect = 1440 / 900
    tall.onResize(tall.metrics)
    expect(tall.camera.position.distanceTo(tall.controls.target)).toBeCloseTo(CONFIG.stage.camera.orbR, 4)
  })

  it('se desmonta a través del escenario', () => {
    const world = createSalarScene(wide, APP, names)
    world.dispose()
    expect(stages.at(-1).disposed).toBe(true)
  })
})
