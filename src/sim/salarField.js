// El salar entero: agua, costra, bandada, fauna, géiseres, rayos y la cadencia
// de lo que se narra. Puro: sin three/tone/DOM. El render solo dibuja el estado
// que se calcula aquí.
import { createCrust, stepCrust } from './saltcrust.js'
import { createWater, stepWater, inLagoon } from './lagoons.js'
import { createFlock, stepFlock, scareFlock, syncOrder } from './flamingos.js'
import { createFauna, stepFauna, scareFauna } from './altiplanoFauna.js'
import { createGeysers, stepGeysers } from './geysers.js'

const TAU = Math.PI * 2
export const EVENT_KINDS = ['takeoff', 'landing', 'march', 'catch', 'miss', 'geyser', 'mirror']
const NO_PHASES = []

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a, b, t) => a + (b - a) * t

/** El cielo de la hora: altura del sol, luz del día, estrellas, alba y arrebol. */
export function skyAt(cfg, phaseIndex, phaseT = 0) {
  const a = cfg.sun[phaseIndex % cfg.sun.length]
  const b = cfg.sun[(phaseIndex + 1) % cfg.sun.length]
  const el = lerp(a.el, b.el, phaseT)
  return {
    el,
    day: clamp01((el + 0.05) / 0.45),
    stars: clamp01((-el - 0.05) / 0.5),
    dawn: lerp(a.dawn, b.dawn, phaseT),
    dusk: lerp(a.dusk, b.dusk, phaseT),
  }
}

export function ageOf(cfg, seasonT) {
  const s = ((seasonT % 1) + 1) % 1
  return s >= cfg.seasons.wetFrom && s < cfg.seasons.wetTo ? cfg.seasons.wet : cfg.seasons.dry
}

export function createSalar(cfg, slotClass, rand = Math.random) {
  const count = {}
  const slots = Array.from({ length: 18 }, (_, i) => {
    const kind = slotClass(i)
    count[kind] = (count[kind] ?? -1) + 1
    return { kind, index: count[kind] }
  })
  const water = createWater()
  const crust = createCrust(cfg.crust, rand)
  // Cada grieta recuerda la única laguna que la puede alcanzar, si hay alguna:
  // así no se prueban todas en cada paso.
  for (const e of crust.edges) {
    e.lagoon = cfg.lagoons.find((l) => (
      Math.hypot(e.mx - l.x, e.mz - l.z) <= l.r * cfg.water.spreadWet * (1 + l.w1 + l.w2) + 5)) ?? null
  }
  // Mojado si el medio está en la orilla o alguna punta de la cresta entra al agua.
  const inLake = (e) => e.lagoon !== null && (
    inLagoon(e.lagoon, e.mx, e.mz, water.spread, -1.2) ||
    e.ridge.some((p) => inLagoon(e.lagoon, p.x, p.z, water.spread, -0.6)))
  for (const e of crust.edges) if (inLake(e)) e.crack = 0
  const fauna = createFauna(cfg, rand)
  return {
    t: 0, slots, water, crust, fauna, crustChanged: true,
    flock: createFlock(cfg.flock, cfg.lagoons[0], rand),
    geysers: createGeysers(cfg.geysers, rand),
    isWet: (e) => water.flood > e.low || inLake(e),
    wind: { x: 0, z: 0 },
    sky: skyAt(cfg, 6),
    bolt: { x: 0, z: 0, age: Infinity, seed: 0 }, stormWait: cfg.storm.minSec,
    pulseLeft: 0.5,
    said: {},
    foxSlot: slots.findIndex((s) => s.kind === 'predator'),
    flamingoSlots: slots.flatMap((s, i) => (s.kind === 'flamingo' ? [i] : [])),
    flamingos: { x: 0, z: 0, airborne: false },
  }
}

/** Cadencia mínima por tipo de suceso, para no inundar el registro. */
function tell(state, cfg, events, kind, extra) {
  if (state.t - (state.said[kind] ?? -Infinity) < cfg.cadence[kind]) return
  state.said[kind] = state.t
  events.push({ type: 'moment', kind, ...extra })
}

/** Un rayo en algún punto del horizonte cercano. */
export function strikeBolt(state, rand = Math.random) {
  const a = rand() * TAU, r = 34 + rand() * 40
  const b = state.bolt
  b.x = Math.cos(a) * r
  b.z = Math.sin(a) * r
  b.age = 0
  b.seed = rand() * 100
}

/**
 * @param {{weather:string, seasonT:number, activity:number, windDir:number,
 *   wind?:number, phaseIndex:number, phaseT:number}} eco
 * @param {number[]} phases  fases del enjambre de los flamencos con nombre
 * @returns eventos: sucesos `{type:'moment', kind}` y notas `{type:'pulse', y}`.
 */
export function stepSalar(state, cfg, dt, eco, phases = NO_PHASES, rand = Math.random) {
  const events = []
  state.t += dt
  const sea = cfg.weathers[eco.weather] ?? cfg.weathers.despejado
  const season = ageOf(cfg, eco.seasonT ?? 0.35)
  const activity = eco.activity ?? 0.5

  if (stepWater(state.water, cfg.water, dt, eco.weather, season.wet)) tell(state, cfg, events, 'mirror')
  state.crustChanged = stepCrust(state.crust, cfg.crust, dt, state.isWet)

  const speed = sea.wind + (eco.wind || 0)
  state.wind.x = Math.cos(eco.windDir || 0) * speed
  state.wind.z = Math.sin(eco.windDir || 0) * speed
  state.sky = skyAt(cfg, eco.phaseIndex ?? 6, eco.phaseT ?? 0)

  const flamingo = () => ({ agentIdx: state.flamingoSlots[(rand() * state.flamingoSlots.length) | 0] })
  const env = { lagoon: cfg.lagoons[0], spread: state.water.spread, phases }
  for (const kind of stepFlock(state.flock, cfg.flock, dt, env, rand)) {
    tell(state, cfg, events, kind, flamingo())
  }

  state.flamingos.airborne = state.flock.mode === 'flee' || state.flock.mode === 'return'
  const hunt = stepFauna(state.fauna, cfg, dt, { spread: state.water.spread, flamingos: state.flamingos }, rand)
  for (const e of hunt) {
    if (e.target === 'flamingo') scareFlock(state.flock, cfg.flock)
    tell(state, cfg, events, e.kind, { agentIdx: state.foxSlot, target: e.target })
  }

  const erupted = stepGeysers(state.geysers, cfg.geysers, dt,
    { dawn: state.sky.dawn, windX: state.wind.x, windZ: state.wind.z }, rand)
  if (erupted && state.sky.dawn > 0.5) tell(state, cfg, events, 'geyser')

  state.bolt.age += dt
  state.stormWait -= dt
  if (sea.storm > 0 && state.stormWait <= 0) {
    state.stormWait = cfg.storm.minSec + rand() * cfg.storm.spreadSec
    strikeBolt(state, rand)
  }

  // La nota del salar: más aguda cuanto más junto late el enjambre.
  state.pulseLeft -= dt
  if (state.pulseLeft <= 0) {
    state.pulseLeft = cfg.pulse.sec / (0.5 + activity)
    events.push({ type: 'pulse', y: clamp01(state.flamingos.airborne ? 1 : 0.15 + syncOrder(phases) * 0.7) })
  }
  return events
}

/** AGITAR: la bandada despega y el resto huye o se esconde. */
export function scareSalar(state, cfg) {
  scareFlock(state.flock, cfg.flock)
  scareFauna(state.fauna, cfg)
}

export function slotPosition(state, i, out = {}) {
  const { kind, index } = state.slots[i % state.slots.length]
  const f = state.fauna
  const c = kind === 'flamingo' ? state.flock.birds[index]
    : kind === 'vicuna' ? f.vicunas[index]
      : kind === 'predator' ? f.fox : f.gulls[index]
  out.x = c.x
  out.z = c.z
  out.y = kind === 'flamingo' ? c.y + 3.4 : kind === 'vicuna' ? 2.4 : kind === 'predator' ? 1.2 : c.y
  out.kind = kind
  out.index = index
  out.visible = true
  return out
}
