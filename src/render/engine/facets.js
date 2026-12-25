/** Corta una geometría en caras planas: cada triángulo con su propia normal, como una gema. */
export function faceted(geo) {
  const out = geo.index ? geo.toNonIndexed() : geo
  out.computeVertexNormals()
  return out
}
