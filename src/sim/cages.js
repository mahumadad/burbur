// Las JAULAS: poliedros de aristas que envuelven a los animales, como en el Bosque
// y la Laguna. Cada una ocupa la caja unitaria [-1, 1], así que ceñirla a un animal
// es darle su medio ancho, medio alto y medio largo. Puro: sin three/DOM.
// Marco local: +z adelante, +y arriba, +x al costado.

const TAU = Math.PI * 2

/** Las aristas entre los pares de vértices indicados. */
function join(points, pairs) {
  return Float32Array.from(pairs.flatMap(([a, b]) => [...points[a], ...points[b]]))
}
/** Prisma o tronco: una tapa abajo y otra arriba, con `n` lados. */
function prism(bottom, top) {
  const n = bottom.length
  return join([...bottom, ...top], bottom.flatMap((_, i) => {
    const j = (i + 1) % n
    return [[i, j], [n + i, n + j], [i, n + i]]
  }))
}
const square = (r, y) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]
const hexagon = (y) => Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * TAU
  return [Math.sin(a) / Math.sin(TAU / 6), y, Math.cos(a)]
})
function icosahedron() {
  const g = 0.618034
  const p = []
  for (const a of [-1, 1]) for (const b of [-g, g]) p.push([0, b, a], [b, a, 0], [a, 0, b])
  const pairs = []
  for (let i = 0; i < p.length; i++) {
    for (let j = i + 1; j < p.length; j++) {
      const d = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1], p[i][2] - p[j][2])
      if (d < 1.3) pairs.push([i, j])
    }
  }
  return join(p, pairs)
}

export const CAGES = {
  box: prism(square(1, -1), square(1, 1)),
  frustum: prism(square(1, -1), square(0.55, 1)),
  hex: prism(hexagon(-1), hexagon(1)),
  octa: join([[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]],
    [[0, 1], [1, 2], [2, 3], [3, 0], ...[0, 1, 2, 3].flatMap((i) => [[i, 4], [i, 5]])]),
  // Cuña: el prisma triangular de los planeadores, con la quilla adelante.
  wedge: prism([[0, -1, 1], [1, -1, -1], [-1, -1, -1]], [[0, 1, 0.35], [0.6, 1, -1], [-0.6, 1, -1]]),
  ico: icosahedron(),
}

/**
 * Escribe una jaula puesta en el mundo.
 * @param {Float32Array} out  segmentos (6 números cada uno)
 * @param {{x,y,z,fx,fy,fz,across,high,long,spin}} at  centro, hacia dónde mira
 *   (unitario), medidas a cada lado del centro y giro propio
 * @returns {number} el índice donde sigue la próxima; si no cabe, no escribe nada
 */
export function writeCage(out, from, kind, at) {
  const edges = CAGES[kind]
  if (from + edges.length > out.length) return from
  const { fx, fy, fz } = at
  const flat = Math.hypot(fx, fz) || 1e-6
  const rx = fz / flat, rz = -fx / flat                        // costado, siempre horizontal
  const ux = fy * rz, uy = fz * rx - fx * rz, uz = -fy * rx    // arriba = adelante × costado
  const c = Math.cos(at.spin ?? 0), s = Math.sin(at.spin ?? 0)
  for (let i = 0; i < edges.length; i += 3) {
    const a = (edges[i] * c + edges[i + 2] * s) * at.across
    const b = edges[i + 1] * at.high
    const d = (edges[i + 2] * c - edges[i] * s) * at.long
    out[from + i] = at.x + rx * a + ux * b + fx * d
    out[from + i + 1] = at.y + uy * b + fy * d
    out[from + i + 2] = at.z + rz * a + uz * b + fz * d
  }
  return from + edges.length
}
