// La danza en ocho. En el panal vertical, "arriba" representa al sol: el ángulo
// de la corrida respecto a la vertical es el rumbo a la flor respecto al sol, y
// lo que dura la corrida es la distancia. Puro: sin three/DOM.

const TAU = Math.PI * 2

/** Ángulo en (-π, π]. */
export function wrapAngle(a) {
  const w = a - TAU * Math.round(a / TAU)
  return w <= -Math.PI + 1e-12 ? w + TAU : w
}

/**
 * Rumbo del sol (radianes, como en la brújula) a esa hora, en el hemisferio
 * sur: sale por el este, pasa por el norte al mediodía y se pone al oeste.
 */
export const sunAzimuth = (hour) => wrapAngle(((12 - hour) * 15 * Math.PI) / 180)

/** Ángulo de la danza respecto a la vertical, positivo hacia la derecha. */
export const danceAngle = (bearing, sunAz) => wrapAngle(bearing - sunAz)

/** Dirección en el plano del panal (y hacia arriba) para ese ángulo. */
export const headingOf = (angle) => ({ x: Math.sin(angle), y: Math.cos(angle) })

/** Segundos de corrida: un segundo por kilómetro, dentro de lo que se alcanza a ver. */
export const waggleSeconds = (meters) => Math.min(4, Math.max(0.5, meters / 1000))

export function createDance(cx, cy, flower, hour) {
  const runSec = waggleSeconds(flower.meters)
  return {
    cx, cy,
    angle: danceAngle(flower.bearing, sunAzimuth(hour)),
    meters: flower.meters,
    runSec,
    returnSec: 1.1,
    length: Math.min(7, 2.6 + runSec * 1.3),
    waggleHz: 7,
    sway: 0.34,
  }
}

/**
 * Dónde está quien baila en el segundo `t`: una corrida recta meneando el
 * abdomen y media vuelta de regreso, alternando lados.
 */
export function dancePose(dance, t, out = {}) {
  const { cx, cy, runSec, returnSec, length, waggleHz, sway } = dance
  const period = runSec + returnSec
  const n = Math.floor(t / period)
  const u = t - n * period
  const dx = Math.sin(dance.angle), dy = Math.cos(dance.angle)
  const px = dy, py = -dx // a la derecha de la corrida
  const half = length / 2
  out.cycle = n
  if (u < runSec) {
    const s = u / runSec
    const wag = Math.sin(u * TAU * waggleHz)
    // El meneo se apaga en las puntas para empalmar con la vuelta sin saltos.
    const edge = Math.min(1, Math.min(u, runSec - u) * 20)
    out.x = cx + dx * (s - 0.5) * length + px * wag * sway * edge
    out.y = cy + dy * (s - 0.5) * length + py * wag * sway * edge
    const yaw = Math.cos(u * TAU * waggleHz) * 0.3 * edge
    out.hx = dx * Math.cos(yaw) + px * Math.sin(yaw)
    out.hy = dy * Math.cos(yaw) + py * Math.sin(yaw)
    out.waggling = true
    return out
  }
  const s = (u - runSec) / returnSec
  const side = n % 2 === 0 ? 1 : -1
  const a = Math.PI * s
  const wide = length * 0.45
  out.x = cx + dx * Math.cos(a) * half + px * side * Math.sin(a) * wide
  out.y = cy + dy * Math.cos(a) * half + py * side * Math.sin(a) * wide
  const tx = -dx * Math.sin(a) * half + px * side * Math.cos(a) * wide
  const ty = -dy * Math.sin(a) * half + py * side * Math.cos(a) * wide
  const m = Math.hypot(tx, ty) || 1
  out.hx = tx / m
  out.hy = ty / m
  out.waggling = false
  return out
}
