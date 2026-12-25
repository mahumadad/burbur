// Estrella de sol (Heliaster) cazando choritos por QUIMIOTAXIS. Puro: sin
// three/tone/DOM. Es el depredador LENTO de la poza: repta sobre la roca siguiendo
// el rastro del banco de choritos, se pliega encima, evierte el estómago y digiere
// fuera del cuerpo — por eso tras comer queda un buen rato quieta (refractario).
// Ver docs/superpowers/specs/2026-08-13-mundo-poza-marea-design.md §4.2.

export const SEASTAR_CFG = {
  crawlSpeed: 0.9,   // unidades/s — lentísima comparada con un pez
  senseRadius: 140,  // hasta dónde huele el banco: el agua de la poza es chica
  eatRadius: 1.6,    // distancia a la que ya está encima
  refractory: 14,    // segundos digiriendo tras comer
  regrowSec: 90,     // segundos por chorito que vuelve a su banco
}

/**
 * @param {number} x
 * @param {number} z
 * @param {number} [y]  altura de apoyo
 */
export function createSeastar(x, z, y = 0) {
  return { x, y, z, cooldown: 0, target: -1 }
}

function distance(star, p) {
  return Math.hypot(p.x - star.x, (p.y ?? star.y) - star.y, p.z - star.z)
}

// El parche más "oloroso": densidad de presa atenuada por la distancia.
function bestPatch(star, patches, cfg) {
  let best = -1, bestScore = 0
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i]
    if (p.count <= 0) continue
    const d = distance(star, p)
    if (d > cfg.senseRadius) continue
    const score = p.count / (1 + d)
    if (score > bestScore) { bestScore = score; best = i }
  }
  return best
}

/**
 * Avanza la estrella un paso. MUTA `star` y, al comer, el `count` del parche.
 * @param {object} star      de createSeastar
 * @param {Array<{x:number,y?:number,z:number,count:number}>} patches
 * @param {number} dt        segundos
 * @param {object} cfg       SEASTAR_CFG
 * @param {(x:number,z:number)=>number} [ground]  altura de la roca; sin él, plano
 * @returns {number} índice del parche comido en este paso, o -1
 */
export function updateSeastar(star, patches, dt, cfg, ground) {
  if (star.cooldown > 0) {
    star.cooldown = Math.max(0, star.cooldown - dt)
    return -1
  }
  const i = bestPatch(star, patches, cfg)
  star.target = i
  if (i < 0) return -1

  const p = patches[i]
  if (distance(star, p) <= cfg.eatRadius) {
    p.count -= 1
    star.cooldown = cfg.refractory
    star.target = -1
    return i
  }
  const dx = p.x - star.x, dz = p.z - star.z
  const flat = Math.hypot(dx, dz)
  if (flat < 1e-9) return -1     // justo debajo de algo que no está en la roca
  const step = cfg.crawlSpeed * dt
  let k = Math.min(1, step / flat)
  // Repta sobre la roca: en pendiente el mismo paso cubre menos planta.
  for (let it = 0; it < 3 && ground; it++) {
    const len = Math.hypot(dx * k, ground(star.x + dx * k, star.z + dz * k) - star.y, dz * k)
    if (len <= step * 1.02) break
    k *= step / len
  }
  star.x += dx * k
  star.z += dz * k
  if (ground) star.y = ground(star.x, star.z)
  return -1
}

/** El banco comido se repuebla de a un chorito, sin pasar de su tamaño (`max`). */
export function regrowMussels(patches, dt, cfg) {
  for (const p of patches) {
    if (p.count >= p.max) { p.regrow = 0; continue }
    p.regrow += dt
    if (p.regrow >= cfg.regrowSec) { p.regrow -= cfg.regrowSec; p.count += 1 }
  }
}
