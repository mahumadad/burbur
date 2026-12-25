import { Vector3 } from 'three'

/**
 * De qué está hecho un cuerpo: cuántas caras tiene y cuántas son planas de verdad (sus
 * tres vértices comparten la normal de la cara). `pick(i)` descarta vértices.
 */
export function facets(geo, pick = () => true) {
  const { position: p, normal: n } = geo.attributes
  const at = (a, i) => new Vector3().fromBufferAttribute(a, i)
  const index = geo.index?.array
  const total = (index ?? { length: p.count }).length / 3
  let faces = 0, flat = 0
  for (let f = 0; f < total; f++) {
    const [a, b, c] = [0, 1, 2].map((k) => (index ? index[f * 3 + k] : f * 3 + k))
    if (!pick(a)) continue
    const face = at(p, b).sub(at(p, a)).cross(at(p, c).sub(at(p, a)))
    if (face.length() < 1e-9) continue
    face.normalize()
    faces++
    if ([a, b, c].every((i) => Math.abs(at(n, i).normalize().dot(face)) > 0.995)) flat++
  }
  return { faces, flat }
}
