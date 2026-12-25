// Los que viven en el musgo: tardígrados, rotíferos, colémbolos y ácaros. Cada
// uno responde al agua que tiene encima. Puro: sin three/tone/DOM.
import { wrapAngle } from './waggle.js'

const TAU = Math.PI * 2

export const animal = (type, x, z, rand) => ({
  type, x, y: 0, z, heading: rand() * TAU, seed: rand(),
  mode: 'walk', wait: 0, t: 0, tx: x, tz: z,
  vx: 0, vy: 0, vz: 0,          // empujón de la salpicadura, o el salto
  gait: rand() * TAU, moving: 0, curl: 0, spin: rand() * TAU, pitch: 0, air: false, k: 1, grow: 1,
})

/** Un punto al azar del óvalo donde se mueven. */
export function anywhere(home, rand, out = {}) {
  const a = rand() * TAU, r = Math.sqrt(rand())
  out.x = home.x + Math.cos(a) * home.rx * r
  out.z = home.z + Math.sin(a) * home.rz * r
  return out
}

/** Nadie se sale del óvalo: se devuelve al borde. */
export function keepHome(b, home, slack = 1.1) {
  const u = (b.x - home.x) / home.rx, v = (b.z - home.z) / home.rz
  const d = Math.hypot(u, v)
  if (d <= slack) return
  b.x = home.x + (u / d) * slack * home.rx
  b.z = home.z + (v / d) * slack * home.rz
}

/** Las gotas posadas son una pared: se bordean. */
export function skirt(b, pools, margin) {
  for (const p of pools) {
    if (p.r < 0.4) continue
    const dx = b.x - p.x, dz = b.z - p.z
    const d = Math.hypot(dx, dz) || 1e-3, min = p.r + margin
    if (d < min) { b.x = p.x + (dx / d) * min; b.z = p.z + (dz / d) * min }
  }
}

/** Avanza hacia (tx, tz) girando de a poco. @returns {boolean} si ya llegó */
export function walkTo(b, tx, tz, speed, dt, turnRate = 1.6) {
  const dx = tx - b.x, dz = tz - b.z
  const d = Math.hypot(dx, dz)
  if (d < 0.3) return true
  const off = wrapAngle(Math.atan2(dz, dx) - b.heading)
  b.heading = wrapAngle(b.heading + off * (1 - Math.exp(-turnRate * dt)))
  // De costado casi no avanza: primero se acomoda.
  const step = Math.min(d, speed * dt * Math.max(0.15, Math.cos(off)))
  b.x += Math.cos(b.heading) * step
  b.z += Math.sin(b.heading) * step
  b.moving = 1
  b.gait += step * 3.4
  return false
}

/** Resbala con el empujón de una salpicadura. */
export function slide(b, dt) {
  if (b.vx === 0 && b.vz === 0) return
  // Integra exacto el frenado, para que el resbalón mida lo mismo con cualquier dt.
  const k = (1 - Math.exp(-2.2 * dt)) / 2.2
  b.x += b.vx * k; b.z += b.vz * k
  const drag = Math.exp(-2.2 * dt)
  b.vx *= drag; b.vz *= drag
  if (Math.hypot(b.vx, b.vz) < 0.05) { b.vx = 0; b.vz = 0 }
}

/**
 * Tardígrado: camina mientras hay agua; seco por un rato se hace bolita (tun) y,
 * mojado de nuevo, tarda en despertar.
 * @param {number} open  agua del musgo donde está, 0..1
 * @param {(out)=>void} choose  elige un nuevo destino
 * @returns {'tun'|'revive'|null}
 */
export function stepBear(b, cfg, dt, open, choose) {
  b.moving = 0
  slide(b, dt)
  switch (b.mode) {
    case 'walk':
      b.t = open < cfg.dryAt ? b.t + dt : Math.max(0, b.t - dt)
      if (b.t > cfg.holdSec * (0.4 + 1.2 * b.seed)) {
        b.mode = 'curling'; b.t = 0
        return 'tun'
      }
      if (walkTo(b, b.tx, b.tz, cfg.speed * (0.35 + 0.65 * open), dt)) choose(b)
      b.wait -= dt
      if (b.wait <= 0) { b.wait = 9 + b.seed * 6; choose(b) }
      return null
    case 'curling':
      b.curl = Math.min(1, b.curl + dt / cfg.curlSec)
      if (b.curl >= 1) { b.mode = 'tun'; b.t = 0 }
      return null
    case 'tun':
      b.t = open > cfg.wetAt ? b.t + dt : 0
      if (b.t > 1 + b.seed * 3) { b.mode = 'waking'; b.t = 0; return 'revive' }
      return null
    default: // waking
      b.curl = Math.max(0, b.curl - dt / cfg.wakeSec)
      if (b.curl <= 0) { b.mode = 'walk'; b.t = 0 }
      return null
  }
}

/** Rotífero: vive dentro de una gota posada; si se seca, se contrae y espera. */
export function stepRotifer(b, cfg, dt, pool, t) {
  const wet = pool.r > cfg.needs
  b.curl += ((wet ? 0 : 1) - b.curl) * (1 - Math.exp(-dt / (wet ? 2.5 : 4)))
  b.mode = wet ? 'feed' : 'tun'
  b.spin += dt * cfg.spin * (1 - b.curl)
  // Se mece agarrado del fondo, siempre dentro del agua.
  // Con la gota seca quedan juntos en el fondo, pero no encimados.
  const reach = Math.max(pool.r, 1.6) * (0.18 + 0.38 * b.seed) * (1 - 0.4 * b.curl)
  const a = b.turn + Math.sin(t * 0.13 + b.seed * 9) * 0.5
  b.x = pool.x + Math.cos(a) * reach
  b.z = pool.z + Math.sin(a) * reach
  b.heading = a + Math.sin(t * 0.4 + b.seed * 20) * 0.7
  b.pitch = Math.sin(t * 0.7 + b.seed * 12) * 0.35 * (1 - b.curl)
}

/** El salto de la furca: siempre hacia adelante y sin saber dónde va a caer. */
export function leap(b, cfg, heading, rand) {
  b.air = true
  b.heading = heading
  const reach = cfg.reach[0] + rand() * cfg.reach[1]
  b.vy = cfg.hop[0] + rand() * cfg.hop[1]
  b.vx = Math.cos(heading) * reach
  b.vz = Math.sin(heading) * reach
  b.pitch = 0
}

/** @param {(x,z)=>number} floorAt */
export function stepSpringtail(b, cfg, dt, floorAt, choose, rand) {
  b.moving = 0
  if (b.air) {
    b.x += b.vx * dt; b.z += b.vz * dt
    b.y += b.vy * dt - 0.5 * cfg.gravity * dt * dt
    b.vy -= cfg.gravity * dt
    b.pitch += dt * (4 + b.seed * 10) // cada uno gira a su ritmo
    const floor = floorAt(b.x, b.z)
    if (b.vy < 0 && b.y <= floor) {
      b.y = floor
      b.air = false
      b.vx = b.vy = b.vz = 0
      b.pitch = 0
      choose(b)
    }
    return
  }
  slide(b, dt)
  if (walkTo(b, b.tx, b.tz, cfg.speed, dt, 3)) choose(b)
  b.wait -= dt
  if (b.wait <= 0) {
    b.wait = cfg.everySec[0] + rand() * cfg.everySec[1]
    leap(b, cfg, b.heading + (rand() - 0.5) * 1.6, rand)
  }
}

/**
 * Ácaro: ronda, elige una presa a la vista, la sigue y se lanza. A veces falla.
 * @param {Array} prey  colémbolos que puede cazar
 * @returns {{kind:'hunt'|'escape', prey:object}|null}
 */
export function stepMite(b, cfg, dt, prey, shelter, choose, rand) {
  b.moving = 0
  b.t += dt
  slide(b, dt)
  switch (b.mode) {
    case 'eat':
      if (b.t >= cfg.eatSec) { b.mode = 'rest'; b.t = 0; b.prey = null }
      return null
    case 'rest':
      if (b.t >= 5) { b.mode = 'roam'; b.wait = cfg.restSec[0] + rand() * cfg.restSec[1] }
      return null
    case 'stalk': {
      const p = b.prey
      const d = Math.hypot(p.x - b.x, p.z - b.z)
      if (p.mode === 'eaten' || d > cfg.see * 1.4 || b.t > 14) { b.mode = 'rest'; b.t = 0; b.prey = null; return null }
      if (!p.air && d < cfg.near) { b.mode = 'pounce'; b.t = 0 } else walkTo(b, p.x, p.z, cfg.stalk, dt, 5)
      return null
    }
    case 'pounce': {
      const p = b.prey
      const there = walkTo(b, p.x, p.z, cfg.pounce, dt, 20)
      if (!there && b.t < 0.3 && !p.air) return null
      if (p.mode === 'eaten') { b.mode = 'rest'; b.t = 0; b.prey = null; return null }
      b.t = 0
      if (!p.air && rand() < cfg.chance) { b.mode = 'eat'; return { kind: 'hunt', prey: p } }
      b.mode = 'rest'; b.prey = null
      return { kind: 'escape', prey: p }
    }
    default: { // roam
      if (walkTo(b, b.tx, b.tz, cfg.speed, dt)) choose(b)
      b.wait -= dt
      if (b.wait > 0 || shelter) return null
      let best = null, bestD = cfg.see
      for (const p of prey) {
        if (p.mode === 'eaten' || p.air) continue
        const d = Math.hypot(p.x - b.x, p.z - b.z)
        if (d < bestD) { bestD = d; best = p }
      }
      if (best) { b.prey = best; b.mode = 'stalk'; b.t = 0 }
      return null
    }
  }
}
