// Órbitas de Kepler con el foco en la estrella (el origen). Cada una vive en su
// propio plano: `inc` es cuánto se inclina y `node` hacia dónde queda la bisagra.
// Puro: sin three/tone/DOM.

export const TAU = Math.PI * 2

/** Anomalía excéntrica E que cumple E - e·sin E = M (Newton con arranque de Danby). */
export function solveKepler(M, e) {
  const m = Math.atan2(Math.sin(M), Math.cos(M))
  let E = m + 0.85 * e * Math.sign(m)
  for (let i = 0; i < 40; i++) {
    const f = E - e * Math.sin(E) - m
    if (Math.abs(f) < 1e-12) break
    const d1 = 1 - e * Math.cos(E)
    const d2 = e * Math.sin(E)
    E -= f / (d1 - (f * d2) / (2 * d1)) // Halley: no se escapa con e cercano a 1
  }
  return E
}

/** `dir` = 1 o -1 (sentido de giro); `arg` = ángulo del periastro en el plano. */
export function createOrbit({ a, e, arg = 0, M0 = 0, dir = 1, mu, inc = 0, node = 0 }) {
  return { a, e, arg, M0, dir, mu, inc, node }
}

/** Lleva (x, z) del plano de la órbita al espacio, girándolo sobre la bisagra. */
function lift(o, x, z, out, kx, ky, kz) {
  const cn = Math.cos(o.node), sn = Math.sin(o.node)
  const along = x * cn + z * sn, across = z * cn - x * sn
  const w = across * Math.cos(o.inc)
  out[kx] = along * cn - w * sn
  out[ky] = across * Math.sin(o.inc)
  out[kz] = along * sn + w * cn
  return out
}

/** Punto de la elipse para la anomalía excéntrica `E` (para dibujarla). */
export function orbitPoint(o, E, out = {}) {
  const p = o.a * (Math.cos(E) - o.e)
  const q = o.dir * o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E)
  const c = Math.cos(o.arg), s = Math.sin(o.arg)
  return lift(o, p * c - q * s, p * s + q * c, out, 'x', 'y', 'z')
}

export const meanMotion = (o) => Math.sqrt(o.mu / (o.a * o.a * o.a))
export const period = (o) => TAU / meanMotion(o)
export const meanAnomaly = (o, t) => o.M0 + meanMotion(o) * t
export const periapsis = (o) => o.a * (1 - o.e)
export const apoapsis = (o) => o.a * (1 + o.e)

/** Posición, velocidad y distancia en el tiempo `t`. Escribe en `out`. */
export function orbitState(o, t, out = {}) {
  const E = solveKepler(meanAnomaly(o, t), o.e)
  const cE = Math.cos(E), sE = Math.sin(E)
  const b = o.a * Math.sqrt(1 - o.e * o.e)
  const dE = meanMotion(o) / (1 - o.e * cE)
  const p = o.a * (cE - o.e), q = o.dir * b * sE
  const vp = -o.a * sE * dE, vq = o.dir * b * cE * dE
  const c = Math.cos(o.arg), s = Math.sin(o.arg)
  lift(o, p * c - q * s, p * s + q * c, out, 'x', 'y', 'z')
  lift(o, vp * c - vq * s, vp * s + vq * c, out, 'vx', 'vy', 'vz')
  out.r = o.a * (1 - o.e * cE)
  return out
}

/** Cuántas veces pasó por el periastro entre t0 (excluido) y t1. */
export function periapsisPassages(o, t0, t1) {
  return Math.floor(meanAnomaly(o, t1) / TAU) - Math.floor(meanAnomaly(o, t0) / TAU)
}

/** Órbita ligada (elíptica) que pasa por (x, z) con velocidad (vx, vz) en `t`. */
export function orbitFromState(x, z, vx, vz, mu, t) {
  const r = Math.hypot(x, z)
  const v2 = vx * vx + vz * vz
  const a = 1 / (2 / r - v2 / mu)
  const rv = x * vx + z * vz
  const ex = ((v2 - mu / r) * x - rv * vx) / mu
  const ez = ((v2 - mu / r) * z - rv * vz) / mu
  // Sin giro propio la elipse se cierra en una recta (e = 1) y el redondeo la pasa:
  // de ahí en adelante todo saldría NaN.
  const e = Math.min(0.999, Math.hypot(ex, ez))
  const dir = x * vz - z * vx >= 0 ? 1 : -1
  const arg = e > 1e-9 ? Math.atan2(ez, ex) : Math.atan2(z, x)
  const nu = dir * (Math.atan2(z, x) - arg)
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2))
  const o = createOrbit({ a, e, arg, dir, mu })
  o.M0 = E - e * Math.sin(E) - meanMotion(o) * t
  return o
}
