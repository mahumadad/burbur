// La fumarola entera: pulso de la fuente, chimeneas, humo, jardín, fauna, caídas
// y la cadencia de lo que se narra. Puro: sin three/tone/DOM. El render solo
// dibuja el estado que se calcula aquí.
import { createPlume, stepPlume } from './plume.js'
import {
  createChimney, stepChimney, forceCollapse, mouthOf, createDebris, stepDebris,
} from './chimney.js'
import { createGarden, stepGarden, waveRetreat } from './tubeworms.js'
import {
  createLife, stepLife, fleeLife, threatsOf, floorAt, createFall, stepFall,
} from './ventLife.js'

const TAU = Math.PI * 2
export const EVENT_KINDS = ['collapse', 'quake', 'wave', 'whalefall', 'foodfall']

export const ageOf = (cfg, seasonT) =>
  cfg.ages[Math.floor((((seasonT % 1) + 1) % 1) * cfg.ages.length)]

export function createField(cfg, slotClass, rand = Math.random) {
  return {
    t: 0,
    chimneys: cfg.chimneys.map((spec) => createChimney(spec, cfg.floorY, rand)),
    debris: createDebris(cfg.debrisCapacity),
    ground: (x, z) => floorAt(cfg, x, z),
    plume: createPlume(cfg.plume.capacity),
    worms: createGarden(cfg.worms, (x, z) => floorAt(cfg, x, z), rand),
    life: createLife(cfg, slotClass, rand),
    fall: createFall(cfg, rand),
    current: { x: 0, z: 0 },
    beat: 0, beatLeft: 0.5,
    quake: { left: 0, wait: 0 },
    shake: 0, scare: 0, scarePending: false,
    waveQueued: false,
    said: {},
    sources: cfg.chimneys.map((spec) => ({ x: 0, y: 0, z: 0, r: spec.mouthR, rate: 0 })),
  }
}

/** Cadencia mínima por tipo de suceso, para no inundar el registro. */
function tell(state, cfg, events, kind) {
  if (state.t - (state.said[kind] ?? -Infinity) < cfg.cadence[kind]) return
  state.said[kind] = state.t
  events.push({ type: 'moment', kind })
}

function launchWave(state, cfg, x, z) {
  waveRetreat(state.worms, x, z, cfg.worms.waveSpeed)
  state.waveQueued = true
}

/** Una ola que entra por un borde cualquiera del campo. */
function waveFromEdge(state, cfg, rand) {
  const a = rand() * TAU
  launchWave(state, cfg, Math.cos(a) * cfg.field.radius, Math.sin(a) * cfg.field.radius)
}

function stepQuake(state, cfg, dt, eco, events, rand) {
  const q = state.quake
  q.left = Math.max(0, q.left - dt)
  q.wait -= dt
  if (eco.weather !== 'temblor' || q.wait > 0) return
  q.wait = cfg.cadence.quake + rand() * cfg.quake.jitterSec
  q.left = cfg.quake.sec
  tell(state, cfg, events, 'quake')
  waveFromEdge(state, cfg, rand)
  // La sacudida remata a la chimenea que ya estaba al límite.
  for (const ch of state.chimneys) {
    if (ch.height / ch.limit > cfg.quake.breakAt && forceCollapse(ch, cfg, state.debris, rand)) {
      tell(state, cfg, events, 'collapse')
      break
    }
  }
}

/**
 * @param {{weather:string, seasonT:number, activity:number, windDir:number, wind?:number}} eco
 * @returns eventos del mundo: sucesos `{type:'moment', kind}` y notas `{type:'pulse', y}`.
 */
export function stepField(state, cfg, dt, eco, rand = Math.random) {
  const events = []
  state.t += dt
  const sea = cfg.weathers[eco.weather] ?? cfg.weathers.calma
  const age = ageOf(cfg, eco.seasonT)
  const activity = eco.activity ?? 0.5
  const speed = sea.current + (eco.wind || 0) * 0.4
  state.current.x = Math.cos(eco.windDir || 0) * speed
  state.current.z = Math.sin(eco.windDir || 0) * speed

  // El reloj de este mundo: el latido de la fuente.
  const main = state.chimneys[0]
  state.beat *= Math.exp(-3 * dt)
  state.beatLeft -= dt
  if (state.beatLeft <= 0) {
    state.beatLeft = cfg.beat.sec / (0.5 + activity)
    state.beat = 1
    events.push({ type: 'pulse', y: Math.min(1, Math.max(0, main.height / main.spec.maxH[1])) })
  }

  const flow = age.flow * (0.5 + activity)
  for (const ch of state.chimneys) {
    if (stepChimney(ch, dt, cfg, flow, state.debris, rand)) {
      tell(state, cfg, events, 'collapse')
      launchWave(state, cfg, ch.x, ch.z)
    }
  }
  stepQuake(state, cfg, dt, eco, events, rand)
  if (state.scarePending) {
    state.scarePending = false
    waveFromEdge(state, cfg, rand)
  }
  stepDebris(state.debris, dt, cfg, state.ground)

  state.scare = Math.max(0, state.scare - dt / 2)
  state.shake = Math.max(state.quake.left / cfg.quake.sec, state.scare)

  const landed = stepFall(state.fall, cfg, dt, rand)
  if (landed) tell(state, cfg, events, landed)
  stepLife(state.life, cfg, dt, state.fall, rand)

  if (state.waveQueued) {
    state.waveQueued = false
    tell(state, cfg, events, 'wave')
  }
  stepGarden(state.worms, dt, threatsOf(state.life, cfg), cfg.worms)

  for (let i = 0; i < state.chimneys.length; i++) {
    const ch = state.chimneys[i], src = state.sources[i]
    const m = mouthOf(ch)
    src.x = m.x; src.y = m.y; src.z = m.z
    // El humo sale a borbotones con cada latido, y en el derrumbe revienta.
    const burst = ch.state === 'collapsing' ? 2.2 : 0.75 + state.beat * 1.1
    src.rate = cfg.plume.rate * ch.spec.vigor * sea.smoke * age.flow * burst
  }
  stepPlume(state.plume, state.sources, state.current, dt, cfg.plume, rand)
  return events
}

/** AGITAR: los animales huyen y los penachos se esconden en ola. */
export function scareField(state, strength = 1) {
  state.scare = Math.min(1, strength)
  state.scarePending = true
  fleeLife(state.life, strength)
}

export function slotPosition(state, i, out = {}) {
  const c = state.life[i % state.life.length]
  out.x = c.x; out.y = c.y; out.z = c.z; out.visible = true
  return out
}
