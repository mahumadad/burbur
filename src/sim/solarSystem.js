// El sistema solar joven: planetas, lunas, asteroides, eclipses, pulsos de
// periastro y la cadencia de lo que se narra. Puro: sin three/tone/DOM.
// El render solo dibuja el estado que se calcula aquí.
import { TAU, createOrbit, orbitState, periapsisPassages } from './orbits.js'
import { createComets, updateComets, perturbInward } from './comets.js'
import { createSky, updateSky, triggerPassage } from './skyEvents.js'

export const EVENT_KINDS = ['eclipse', 'meteors', 'captured', 'destroyed', 'supernova', 'passage']

export const ageOf = (cfg, seasonT) =>
  cfg.ages[Math.floor((((seasonT % 1) + 1) % 1) * cfg.ages.length)]

/**
 * Cuánto tapa el cuerpo A la estrella vista desde B (0 = nada, 1 = centrado).
 * La estrella está en el origen; A tiene que quedar entre ella y B.
 */
export function shadowDepth(ax, az, ra, bx, bz, rb, slack, ay = 0, by = 0) {
  const da = Math.hypot(ax, ay, az)
  const along = (ax * bx + ay * by + az * bz) / da
  if (along <= da) return 0
  const off = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / da
  const limit = (ra + rb) * slack
  return off < limit ? 1 - off / limit : 0
}

export function createSystem(cfg, rand = Math.random) {
  const body = (spec, mu) => ({
    spec, radius: spec.radius, flash: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0,
    orbit: createOrbit({
      a: spec.a, e: spec.e ?? 0, arg: spec.arg ?? rand() * TAU, M0: spec.M0 ?? rand() * TAU, mu,
      inc: spec.inc, node: spec.node,
    }),
  })
  const planets = cfg.planets.map((spec) => ({
    ...body(spec, cfg.mu),
    moons: spec.moons.map((m) => body(m, cfg.moonMu)),
  }))
  const moons = planets.flatMap((host) => host.moons.map((moon) => ({ host, moon })))
  const asteroids = cfg.asteroids.map((spec) => body(spec, cfg.mu))
  const comets = createComets(cfg.comets, cfg.comets.count, cfg.mu, rand)
  const slots = { planet: 0, comet: planets.length, moon: 0, asteroid: 0 }
  slots.moon = slots.comet + cfg.comets.count
  slots.asteroid = slots.moon + moons.length
  const state = {
    t: 0,
    planets, moons, asteroids, comets, slots,
    giant: planets.reduce((best, p, i) => (p.radius > planets[best].radius ? i : best), 0),
    sky: createSky(cfg.sky, rand),
    shadow: new Float32Array(planets.length * planets.length), // [ocultador·n + tapado]
    said: {},
    passagePending: false,
  }
  moveBodies(state)
  return state
}

function moveBodies(state) {
  for (const p of state.planets) orbitState(p.orbit, state.t, p)
  for (const a of state.asteroids) orbitState(a.orbit, state.t, a)
  for (const { host, moon } of state.moons) {
    orbitState(moon.orbit, state.t, moon)
    moon.x += host.x
    moon.y += host.y
    moon.z += host.z
  }
}

/** Cadencia mínima por tipo de suceso, para no inundar el registro. */
function narrate(state, cfg, events, ev) {
  if (state.t - (state.said[ev.kind] ?? -Infinity) < cfg.cadence[ev.kind]) return
  state.said[ev.kind] = state.t
  events.push(ev)
}

/**
 * @param {{weather:string, seasonT:number}} eco
 * @returns eventos del mundo; `agentIdx` es el slot del protagonista.
 */
export function stepSystem(state, cfg, dt, eco, rand = Math.random) {
  const events = []
  const t0 = state.t
  state.t += dt
  moveBodies(state)

  const planets = state.planets
  const n = planets.length
  let aMin = Infinity, aMax = -Infinity
  for (const p of planets) { aMin = Math.min(aMin, p.orbit.a); aMax = Math.max(aMax, p.orbit.a) }
  for (let i = 0; i < n; i++) {
    const p = planets[i]
    p.flash *= Math.exp(-dt / 0.6)
    if (periapsisPassages(p.orbit, t0, state.t) > 0) {
      p.flash = 1
      // Más interior, más agudo.
      events.push({ type: 'pulse', y: 0.95 - (0.9 * (p.orbit.a - aMin)) / (aMax - aMin), planet: i })
    }
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      const a = planets[i], b = planets[j]
      const k = shadowDepth(a.x, a.z, a.radius, b.x, b.z, b.radius, cfg.eclipseSlack, a.y, b.y)
      const was = state.shadow[i * n + j]
      state.shadow[i * n + j] = k
      if (k > 0 && was === 0) {
        narrate(state, cfg, events, { type: 'moment', kind: 'eclipse', agentIdx: state.slots.planet + j })
      }
    }
  }

  const giant = planets[state.giant]
  for (const ev of updateComets(state.comets, cfg.comets, dt, state.t, giant, rand)) {
    if (ev.type === 'absorbed') giant.flash = 1
    if (ev.type === 'captured' || ev.type === 'destroyed') {
      narrate(state, cfg, events, { type: 'conflict', kind: ev.type, agentIdx: state.slots.comet + ev.idx })
    }
  }

  const bombard = ageOf(cfg, eco.seasonT).bombard * cfg.winds[eco.weather].grain
  for (const kind of updateSky(state.sky, cfg.sky, dt, bombard, rand)) {
    narrate(state, cfg, events, { type: 'moment', kind })
  }
  if (state.passagePending) {
    state.passagePending = false
    narrate(state, cfg, events, { type: 'moment', kind: 'passage' })
  }
  return events
}

/** Sacudida: pasa una estrella cercana y lanza los cometas hacia adentro. */
export function scareSystem(state, cfg, strength, rand = Math.random) {
  perturbInward(state.comets, cfg.comets, strength, state.t, rand)
  triggerPassage(state.sky, rand)
  state.passagePending = true
}

/** Dónde está el individuo del slot `i` (y si se ve). Escribe en `out`. */
export function slotPosition(state, i, out = {}) {
  const { slots } = state
  let b
  if (i < slots.comet) b = state.planets[i]
  else if (i < slots.moon) b = state.comets.comets[i - slots.comet]
  else if (i < slots.asteroid) b = state.moons[i - slots.moon].moon
  else b = state.asteroids[i - slots.asteroid]
  out.x = b.x
  out.y = b.y
  out.z = b.z
  out.visible = b.state !== 'shattered'
  return out
}
