// Cometas: órbitas muy excéntricas, dos colas, captura por el gigante, muerte al
// rozar la estrella y renacimiento lejano. Puro: sin three/tone/DOM.
import { TAU, createOrbit, meanMotion, orbitState, orbitFromState } from './orbits.js'

const lerp = (a, b, t) => a + (b - a) * t
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)

function newOrbit(cfg, mu, rand, grazes) {
  const q = grazes ? lerp(cfg.grazeMin, cfg.grazeMax, rand()) : lerp(cfg.qMin, cfg.qMax, rand())
  const Q = lerp(cfg.apoMin, cfg.apoMax, rand())
  return createOrbit({
    a: (q + Q) / 2, e: (Q - q) / (Q + q), arg: rand() * TAU,
    dir: rand() < 0.75 ? 1 : -1, mu,
    // Vienen de la nube lejana: cualquier plano, no el de los planetas.
    inc: (rand() * 2 - 1) * cfg.incMax, node: rand() * TAU,
  })
}

export function createComets(cfg, count, mu, rand = Math.random) {
  const early = Math.ceil(count / 2) // estos arrancan cerca de la estrella, con cola
  const comets = []
  for (let i = 0; i < count; i++) {
    const orbit = newOrbit(cfg, mu, rand, false)
    orbit.M0 = i < early ? lerp(-0.55, 0.35, i / Math.max(1, early - 1)) : rand() * TAU
    const c = {
      orbit, state: 'orbit', timer: 0, near: false, absorbed: false,
      angle: 0, captureR: 0, captureY: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0,
    }
    orbitState(orbit, 0, c)
    comets.push(c)
  }
  return { comets }
}

/**
 * @param {{x:number,z:number,radius:number}} giant
 * @returns {{type:'captured'|'destroyed'|'absorbed'|'reborn', idx:number}[]}
 */
export function updateComets(field, cfg, dt, t, giant, rand = Math.random) {
  const events = []
  for (let i = 0; i < field.comets.length; i++) {
    const c = field.comets[i]
    if (c.state === 'orbit') {
      orbitState(c.orbit, t, c)
      if (c.r < cfg.destroyRadius) {
        c.state = 'shattered'; c.timer = cfg.shatterSec; c.absorbed = false
        events.push({ type: 'destroyed', idx: i })
        continue
      }
      const d = Math.hypot(c.x - giant.x, c.y - (giant.y ?? 0), c.z - giant.z)
      if (d > cfg.captureRadius * 1.2) c.near = false
      else if (d < cfg.captureRadius && !c.near) {
        c.near = true // una sola tirada por encuentro
        if (rand() < cfg.captureChance) {
          c.state = 'captured'; c.timer = 0
          c.captureR = Math.max(Math.hypot(c.x - giant.x, c.z - giant.z), giant.radius)
          c.captureY = c.y - (giant.y ?? 0)
          c.angle = Math.atan2(c.z - giant.z, c.x - giant.x)
          events.push({ type: 'captured', idx: i })
        }
      }
    } else if (c.state === 'captured') {
      c.timer += dt
      const k = clamp01(c.timer / cfg.captureSec)
      const rad = lerp(c.captureR, giant.radius, k)
      const spin = c.orbit.dir * cfg.captureSpin
      c.angle += spin * dt
      c.x = giant.x + Math.cos(c.angle) * rad
      c.z = giant.z + Math.sin(c.angle) * rad
      c.y = (giant.y ?? 0) + c.captureY * (1 - k)
      c.vx = -Math.sin(c.angle) * rad * spin
      c.vz = Math.cos(c.angle) * rad * spin
      c.vy = -c.captureY / cfg.captureSec
      c.r = Math.hypot(c.x, c.y, c.z)
      if (k >= 1) {
        c.state = 'shattered'; c.timer = cfg.shatterSec; c.absorbed = true
        events.push({ type: 'absorbed', idx: i })
      }
    } else {
      c.timer -= dt
      if (c.absorbed) { c.x = giant.x; c.y = giant.y ?? 0; c.z = giant.z }
      if (c.timer <= 0) {
        c.orbit = newOrbit(cfg, c.orbit.mu, rand, rand() < cfg.grazeChance)
        c.orbit.M0 = Math.PI - meanMotion(c.orbit) * t // en el apoastro: lejos
        c.state = 'orbit'; c.near = false; c.absorbed = false
        orbitState(c.orbit, t, c)
        events.push({ type: 'reborn', idx: i })
      }
    }
  }
  return events
}

/** Cuánto lo calienta la estrella: 0 lejos, 1 cerca. */
export const cometHeat = (r, cfg) => clamp01((cfg.tailOn - r) / (cfg.tailOn - cfg.tailFull))

/** Cola de iones: recta, en dirección opuesta a la estrella. */
export function ionTail(c, cfg, wind, out = {}) {
  out.dx = c.x / c.r
  out.dy = c.y / c.r
  out.dz = c.z / c.r
  out.len = cfg.ionMax * cometHeat(c.r, cfg) * wind.ion
  return out
}

/** Punto `s` (0..1) de la cola de polvo: se aleja de la estrella y queda atrás. */
export function dustPoint(c, cfg, wind, s, out = {}) {
  const len = cfg.dustMax * cometHeat(c.r, cfg) * wind.dust
  const rx = c.x / c.r, ry = c.y / c.r, rz = c.z / c.r
  const vr = c.vx * rx + c.vy * ry + c.vz * rz
  let tx = c.vx - vr * rx, ty = c.vy - vr * ry, tz = c.vz - vr * rz
  const tm = Math.hypot(tx, ty, tz) || 1
  tx /= tm; ty /= tm; tz /= tm
  const lag = len * cfg.dustCurve * s * s
  out.x = c.x + rx * len * s - tx * lag
  out.y = c.y + ry * len * s - ty * lag
  out.z = c.z + rz * len * s - tz * lag
  return out
}

/** El tirón de una estrella de paso: frena el giro y empuja hacia adentro. */
export function perturbInward(field, cfg, strength, t, rand = Math.random) {
  for (const c of field.comets) {
    if (c.state !== 'orbit') continue
    // El tirón ocurre dentro de su plano: se calcula ahí y el plano se conserva.
    const { mu, inc, node } = c.orbit
    const f = orbitState({ ...c.orbit, inc: 0 }, t)
    const rx = f.x / f.r, rz = f.z / f.r
    const vr = f.vx * rx + f.vz * rz
    const keep = Math.max(0.3, 1 - strength * (0.1 + 0.2 * rand()))
    const inward = -(Math.abs(vr) + strength * 0.35 * Math.sqrt(mu / f.r))
    let vx = rx * inward + (f.vx - vr * rx) * keep
    let vz = rz * inward + (f.vz - vr * rz) * keep
    // Tope de energía: la órbita sigue ligada y el cometa no se pierde de vista.
    const vmax2 = mu * (2 / f.r - 1 / Math.max(c.orbit.a, cfg.scareMaxA))
    const k = Math.min(1, Math.sqrt(vmax2 / (vx * vx + vz * vz)))
    vx *= k; vz *= k
    c.orbit = { ...orbitFromState(f.x, f.z, vx, vz, mu, t), inc, node }
    orbitState(c.orbit, t, c)
  }
}
