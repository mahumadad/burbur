// La bandada de flamencos: filtra en grupo, marcha al ritmo del enjambre,
// despega ante un susto y regresa. Puro: sin three/tone/DOM.
import { keepInside } from './lagoons.js'

const TAU = Math.PI * 2

/** Orden de Kuramoto: 1 = todas las fases juntas, 0 = repartidas. */
export function syncOrder(phases) {
  let x = 0, y = 0
  for (const p of phases) { x += Math.cos(p); y += Math.sin(p) }
  return phases.length ? Math.hypot(x, y) / phases.length : 0
}

function meanPhase(phases) {
  let x = 0, y = 0
  for (const p of phases) { x += Math.cos(p); y += Math.sin(p) }
  return Math.atan2(y, x)
}

/** Acerca `v` a `target` a razón de `rate` por segundo (independiente de dt). */
const ease = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt))

function turnTo(from, to, maxStep) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + Math.max(-maxStep, Math.min(maxStep, d))
}

export function createFlock(cfg, lagoon, rand = Math.random) {
  const birds = []
  for (let i = 0; i < cfg.count; i++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * cfg.groupRadius * 0.85
    birds.push({
      x: lagoon.x + Math.cos(a) * r, y: 0, z: lagoon.z + Math.sin(a) * r, vx: 0, vz: 0,
      heading: rand() * TAU, neck: 1, open: 0, head: 0,
      flap: rand() * TAU, stride: rand() * TAU, drift: rand() * TAU,
      turn: (i * 0.618034) % 1, // su turno para erguirse, repartido sin azar
      // Sitio propio dentro de la bandada en vuelo.
      delay: rand() * 0.7, lane: rand() - 0.5, lift: rand() - 0.5, lag: (i / cfg.count) * cfg.flightTrail,
      sx: lagoon.x, sz: lagoon.z,
    })
  }
  return {
    birds, mode: 'feed', t: 0,
    anchor: { x: lagoon.x, z: lagoon.z }, goal: { x: lagoon.x, z: lagoon.z }, goalIn: 0,
    marchIn: cfg.marchFirst, since: 0, timer: 0, age: 0, angle: 0, heading: 0,
    pending: null,
  }
}

function separate(flock, b, cfg, out) {
  for (const o of flock.birds) {
    if (o === b) continue
    const dx = b.x - o.x, dz = b.z - o.z
    const d2 = dx * dx + dz * dz
    if (d2 >= cfg.separation * cfg.separation || d2 === 0) continue
    const d = Math.sqrt(d2), k = ((cfg.separation - d) / d) * 1.8
    out.x += dx * k
    out.z += dz * k
  }
}

/** Aplica la velocidad deseada en el suelo, sin salir de la laguna. */
function walk(b, want, rate, max, dt, lagoon, spread, margin) {
  const s = Math.hypot(want.x, want.z)
  const k = s > max ? max / s : 1
  b.vx = ease(b.vx, want.x * k, rate, dt)
  b.vz = ease(b.vz, want.z * k, rate, dt)
  b.x += b.vx * dt
  b.z += b.vz * dt
  keepInside(lagoon, b, spread, margin)
}

const _want = { x: 0, z: 0 }

function startMarch(flock, cfg, lagoon, events) {
  flock.mode = 'march'
  flock.timer = cfg.marchSec
  const dx = lagoon.x - flock.anchor.x, dz = lagoon.z - flock.anchor.z
  flock.heading = Math.hypot(dx, dz) > 0.5 ? Math.atan2(dx, dz) : flock.birds[0].heading
  events.push('march')
}

function stepFeed(flock, cfg, dt, env, rand, events) {
  const { lagoon, spread, phases } = env
  flock.marchIn -= dt
  flock.since += dt
  if (flock.marchIn <= 0 || (flock.since > cfg.marchCooldown && syncOrder(phases) > cfg.marchSync)) {
    startMarch(flock, cfg, lagoon, events)
    return
  }
  const a = flock.anchor, g = flock.goal
  flock.goalIn -= dt
  const gx = g.x - a.x, gz = g.z - a.z, gd = Math.hypot(gx, gz)
  if (flock.goalIn <= 0 || gd < 0.5) {
    const t = rand() * TAU, r = (cfg.roam[0] + (cfg.roam[1] - cfg.roam[0]) * rand()) * lagoon.r * spread
    g.x = lagoon.x + Math.cos(t) * r
    g.z = lagoon.z + Math.sin(t) * r
    flock.goalIn = 10 + rand() * 12
  } else {
    a.x += (gx / gd) * cfg.anchorSpeed * dt
    a.z += (gz / gd) * cfg.anchorSpeed * dt
  }

  const loose = cfg.groupRadius * cfg.loose
  for (const b of flock.birds) {
    b.drift += (rand() - 0.5) * Math.sqrt(dt) * 2.4
    _want.x = Math.sin(b.drift) * cfg.walkSpeed * 0.6
    _want.z = Math.cos(b.drift) * cfg.walkSpeed * 0.6
    const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz)
    if (d > loose) {
      const pull = Math.min(2.5, (d - loose) * 0.6) * cfg.walkSpeed
      _want.x += (dx / d) * pull
      _want.z += (dz / d) * pull
    }
    separate(flock, b, cfg, _want)
    walk(b, _want, 3, cfg.walkSpeed * 2.5, dt, lagoon, spread, cfg.shoreMargin)

    const up = (flock.t / cfg.lookCycle + b.turn) % 1 < cfg.lookShare
    b.neck = ease(b.neck, up ? 0.15 : 1, 2.5, dt)
    b.head = Math.sin(flock.t * 2.2 + b.drift) * 0.35 // barre el agua de lado a lado
    const speed = Math.hypot(b.vx, b.vz)
    b.stride += speed * dt * 3.5
    if (speed > 0.08) b.heading = turnTo(b.heading, Math.atan2(b.vx, b.vz), 2.5 * dt)
  }
}

function stepMarch(flock, cfg, dt, env, rand) {
  const { lagoon, spread, phases } = env
  const a = flock.anchor
  const cx = lagoon.x - a.x, cz = lagoon.z - a.z
  if (Math.hypot(cx, cz) > lagoon.r * spread * 0.3) {
    flock.heading = turnTo(flock.heading, Math.atan2(cx, cz), 1.1 * dt)
  }
  const fx = Math.sin(flock.heading), fz = Math.cos(flock.heading)
  a.x += fx * cfg.marchSpeed * dt
  a.z += fz * cfg.marchSpeed * dt

  const cols = cfg.marchCols, rows = Math.ceil(flock.birds.length / cols)
  const shared = phases.length ? meanPhase(phases) : flock.t * 2
  for (let i = 0; i < flock.birds.length; i++) {
    const b = flock.birds[i]
    const side = ((i % cols) - (cols - 1) / 2) * cfg.rowGap
    const ahead = ((rows - 1) / 2 - Math.floor(i / cols)) * cfg.rowGap
    _want.x = (a.x + fx * ahead + fz * side - b.x) * 1.8 + fx * cfg.marchSpeed
    _want.z = (a.z + fz * ahead - fx * side - b.z) * 1.8 + fz * cfg.marchSpeed
    walk(b, _want, 5, cfg.marchSpeed * 3.5, dt, lagoon, spread, cfg.shoreMargin)
    const phase = i < phases.length ? phases[i] : shared
    b.neck = ease(b.neck, 0, 2.5, dt)
    b.head = Math.sin(phase) * cfg.headSwing
    b.stride = phase
    b.heading = turnTo(b.heading, flock.heading, 3.5 * dt)
  }
  flock.timer -= dt
  if (flock.timer > 0) return
  flock.mode = 'feed'
  flock.marchIn = cfg.marchEvery + rand() * 20
  flock.since = 0
}

function moveFlying(b, tx, ty, tz, speed, cfg, dt) {
  const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz)
  if (d > 1e-4) {
    const step = Math.min(d, speed * dt)
    b.x += (dx / d) * step
    b.z += (dz / d) * step
    b.heading = turnTo(b.heading, Math.atan2(dx, dz), 4 * dt)
  }
  b.y = Math.max(0, b.y + Math.max(-cfg.climbRate * dt, Math.min(cfg.climbRate * dt, ty - b.y)))
}

function stepFlee(flock, cfg, dt, env) {
  const { lagoon } = env
  flock.age += dt
  flock.angle += cfg.flightTurn * dt
  for (const b of flock.birds) {
    const t = flock.age - b.delay
    if (t <= 0) continue
    const a = flock.angle - b.lag
    const r = cfg.flightRadius + b.lane * cfg.flightLanes
    moveFlying(b,
      lagoon.x + Math.cos(a) * r, cfg.flightHeight + b.lift * cfg.flightLayers, lagoon.z + Math.sin(a) * r,
      cfg.flySpeed * Math.min(1, 0.25 + t * 0.8), cfg, dt)
    b.open = ease(b.open, 1, 4, dt)
    b.neck = ease(b.neck, 0, 3, dt)
    b.head = 0
    b.flap += dt * 9
  }
  flock.timer -= dt
}

function startReturn(flock, cfg, env, rand) {
  flock.mode = 'return'
  flock.anchor.x = env.lagoon.x
  flock.anchor.z = env.lagoon.z
  for (const b of flock.birds) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * cfg.groupRadius * 0.8
    b.sx = env.lagoon.x + Math.cos(a) * r
    b.sz = env.lagoon.z + Math.sin(a) * r
    b.vx = b.vz = 0
  }
}

function stepReturn(flock, cfg, dt, env, events) {
  let down = true
  for (const b of flock.birds) {
    const d = Math.hypot(b.sx - b.x, b.sz - b.z)
    const speed = Math.max(1.5, Math.min(cfg.flySpeed * 0.8, d * 1.6))
    moveFlying(b, b.sx, Math.min(cfg.flightHeight, d * 0.8), b.sz, speed, cfg, dt)
    if (b.y < 0.05) b.y = 0
    b.open = ease(b.open, b.y > 0.6 ? 1 : 0, 4, dt)
    b.neck = ease(b.neck, 0, 3, dt)
    b.flap += dt * 7
    if (b.y === 0) keepInside(env.lagoon, b, env.spread, cfg.shoreMargin)
    if (b.y > 0 || b.open >= 0.05) down = false
  }
  if (!down) return
  flock.mode = 'feed'
  flock.since = 0
  flock.marchIn = Math.max(flock.marchIn, 20)
  events.push('landing')
}

/**
 * @param {{lagoon:object, spread:number, phases:number[]}} env  `phases` del enjambre
 * @returns {string[]} 'march' | 'takeoff' | 'landing'
 */
export function stepFlock(flock, cfg, dt, env, rand = Math.random) {
  const events = []
  flock.t += dt
  if (flock.pending) { events.push(flock.pending); flock.pending = null }
  if (flock.mode === 'feed') stepFeed(flock, cfg, dt, env, rand, events)
  else if (flock.mode === 'march') stepMarch(flock, cfg, dt, env, rand)
  else if (flock.mode === 'flee') {
    stepFlee(flock, cfg, dt, env)
    if (flock.timer <= 0) startReturn(flock, cfg, env, rand)
  } else stepReturn(flock, cfg, dt, env, events)
  return events
}

/** Un susto: la bandada despega; si ya volaba, se queda más rato arriba. */
export function scareFlock(flock, cfg) {
  if (flock.mode === 'feed' || flock.mode === 'march') {
    flock.pending = 'takeoff'
    flock.age = 0
    flock.angle = Math.atan2(flock.anchor.z, flock.anchor.x)
    for (const b of flock.birds) { b.vx = 0; b.vz = 0 }
  }
  flock.mode = 'flee'
  flock.timer = cfg.flightSec
}
