// Lagunas del salar y el agua que las hace crecer o inunda la costra.
// Puro: sin three/tone/DOM. El shader del suelo replica `shoreRadius`, así que
// cualquier cambio de la orilla se hace en los dos lados.

export function shoreRadius(l, angle, spread = 1) {
  return l.r * spread * (1 + l.w1 * Math.sin(2 * angle + l.p1) + l.w2 * Math.sin(3 * angle + l.p2))
}

/** `margin` > 0 exige estar esa distancia hacia adentro de la orilla. */
export function inLagoon(l, x, z, spread = 1, margin = 0) {
  const dx = x - l.x, dz = z - l.z
  return Math.hypot(dx, dz) <= shoreRadius(l, Math.atan2(dz, dx), spread) - margin
}

/** Lleva el punto a `radio de orilla + offset` si está del lado equivocado. */
function toShore(l, p, spread, offset, inside) {
  const dx = p.x - l.x, dz = p.z - l.z
  const d = Math.hypot(dx, dz)
  const a = Math.atan2(dz, dx)
  const limit = shoreRadius(l, a, spread) + offset
  if (inside ? d <= limit : d >= limit) return false
  p.x = l.x + Math.cos(a) * limit
  p.z = l.z + Math.sin(a) * limit
  return true
}

export const keepInside = (l, p, spread, margin = 0) => toShore(l, p, spread, -margin, true)
export const keepOutside = (l, p, spread, margin = 0) => toShore(l, p, spread, margin, false)

export const createWater = () => ({ flood: 0, spread: 1 })

/**
 * La lluvia inunda la costra y sin ella se seca; la estación mueve las orillas.
 * @param {{flood:number, spread:number}} water
 * @returns {boolean} true cuando el salar recién se vuelve espejo
 */
export function stepWater(water, cfg, dt, weather, wetSeason) {
  const speed = cfg.rise[weather] ?? 0
  const before = water.flood
  water.flood = Math.min(1, Math.max(0, water.flood + (speed > 0 ? speed : -1 / cfg.fallSec) * dt))
  const target = wetSeason ? cfg.spreadWet : cfg.spreadDry
  const step = cfg.spreadSpeed * dt
  water.spread += Math.max(-step, Math.min(step, target - water.spread))
  return before < cfg.mirrorAt && water.flood >= cfg.mirrorAt
}
