// Posición VISUAL de un punto de pantalla bajo el lente fisheye de stage.js.
// Puro: sin three/DOM. Coordenadas NDC (-1..1).

/**
 * @param {number} px        NDC lógico (lo que devuelve `project`)
 * @param {number} py
 * @param {number} strength  fuerza del fisheye (la misma `rc.fisheye` del shader)
 * @returns {[number, number]} NDC donde ese punto se ve en pantalla
 */
export function lensNDC(px, py, strength) {
  const k = Math.min(strength, 0.62)
  // El shader muestra en el radio visual `r` lo que está en `r * f(r)`, con
  // rn = |ndc| / 1.4142 (NDC va de -1 a 1; la esquina vale rn = 1).
  const rp = Math.hypot(px, py) / 1.4142
  if (rp === 0) return [0, 0]
  // Se resuelve k·r³ + (1-k)·r = rp por Newton: el punto fijo oscila cerca de
  // las esquinas. Partiendo por encima de la raíz converge sin pasarse.
  let r = Math.max(1, rp)
  for (let it = 0; it < 8; it++) {
    r -= (k * r * r * r + (1 - k) * r - rp) / (3 * k * r * r + (1 - k))
  }
  return [px * (r / rp), py * (r / rp)]
}
