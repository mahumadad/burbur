import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { blade, dot, goldenGeometry, lathe, limb, mirror, part, tube } from './geometry.js'
import { along, eye } from './spirits.js'

// El carro divino. De la visión de Ezequiel toma las ruedas dentro de ruedas con los aros
// llenos de ojos y las cuatro alas; del ratha hindú, el templo con su torre, las ruedas de
// sol de Konark, el trono de loto y los siete caballos de Surya. Frente = +x.

const TAU = Math.PI * 2
const gold = (g) => part(g, 2)
export const WHEEL = { r: 2.7, at: [[0.9, 3.7], [0.9, -3.7], [-5.3, 3.7], [-5.3, -3.7]] }
const MID = -2.2 // el centro del templo

/** Losa cuadrada: `half` es medio lado, y se asienta en `y`. */
const slab = (half, high, y) => gold(new THREE.BoxGeometry(half * 2, high, half * 2).translate(MID, y + high / 2, 0))
/** Remate de torre: disco acanalado, vasija y punta. */
const finial = (x, y, z, k) => gold(lathe([[0.05, 0], [0.75, 0.05], [0.95, 0.3], [0.7, 0.55], [0.3, 0.65], [0.55, 1.0], [0.5, 1.35], [0.16, 1.6], [0.2, 1.8], [0.02, 2.7]], 20).scale(k, k, k).translate(x, y, z))

export function carriageGeometry() {
  const list = [
    // Zócalo en gradas, con un friso rojo.
    slab(3.0, 0.5, 2.5), slab(3.5, 0.45, 3.0), part(new THREE.BoxGeometry(6.3, 0.6, 6.3).translate(MID, 3.75, 0), 6), slab(3.55, 0.35, 4.05),
    // Techo y torre: pisos que se achican en curva.
    slab(3.5, 0.3, 10.2), slab(3.1, 0.35, 10.5),
    ...Array.from({ length: 9 }, (_, i) => { const u = i / 9, half = 2.65 * (1 - u * u * 0.72); return [slab(half, 0.42, 10.85 + i * 0.62), slab(half * 0.86, 0.2, 11.27 + i * 0.62)] }).flat(),
    finial(MID, 16.4, 0, 1.15),
    // Timón hacia los caballos.
    ...limb([1.2, 3.0, 0], [6.2, 3.2, 0], 0.2, 0.14).map(gold), ...limb([5.6, 3.35, -4.6], [5.6, 3.35, 4.6], 0.13).map(gold),
  ]
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const at = [MID + x * 2.9, 0, z * 2.9]
      list.push(gold(lathe([[0.42, 0], [0.42, 0.3], [0.2, 0.55], [0.24, 2.6], [0.17, 5.0], [0.45, 5.5], [0.45, 5.85]], 14).translate(at[0], 4.4, at[2])))
      list.push(finial(at[0], 10.5, at[2], 0.62)) // torrecitas
      // Una llama en cada esquina del zócalo.
      list.push(part(blade([MID + x * 3.4, 4.4, z * 3.4], [MID + x * 3.7, 6.2, z * 3.7], 0.3, 0.7), 9))
    }
    // Ejes de las ruedas.
    list.push(...limb([MID + x * 3.1, WHEEL.r, -3.7], [MID + x * 3.1, WHEEL.r, 3.7], 0.24).map(gold))
  }
  // Ojos por el friso, en las cuatro caras.
  for (let k = 0; k < 5; k++) {
    const v = -2.4 + k * 1.2
    for (const s of [-1, 1]) list.push(eye([MID + v, 3.75, s * 3.2], 0.27, [0, 0, s]), eye([MID + s * 3.2, 3.75, v], 0.27, [s, 0, 0]))
  }
  // Y uno en cada cara de la torre, en su nicho.
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) list.push(eye([MID + x * 2.65, 12.0, z * 2.65], 0.5, [x, 0.1, z]), gold(new THREE.TorusGeometry(0.72, 0.11, 8, 28).rotateY(x ? Math.PI / 2 : 0).translate(MID + x * 2.6, 12.0, z * 2.6)))
  // Trono: dos coronas de pétalos de loto.
  for (let k = 0; k < 24; k++) {
    const a = (k / 12) * TAU + (k > 11 ? 0.26 : 0), r = k > 11 ? 1.5 : 2.1
    list.push(part(blade([MID + Math.cos(a) * 0.6, 4.5, Math.sin(a) * 0.6], [MID + Math.cos(a) * r, k > 11 ? 5.5 : 5.0, Math.sin(a) * r], 0.36, 0.3), 13))
  }
  // Aureola de llamas detrás de quien conduce.
  list.push(gold(new THREE.TorusGeometry(2.3, 0.13, 8, 56).rotateY(Math.PI / 2).translate(MID - 1.5, 7.7, 0)))
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * TAU, c = Math.cos(a), h = Math.sin(a)
    list.push(part(blade([MID - 1.5, 7.7 + h * 2.35, c * 2.35], [MID - 1.5, 7.7 + h * 3.1, c * 3.1], 0.17, 0.6), 9))
  }
  // Cuatro alas: dos se alzan y dos cubren los costados.
  list.push(...mirror((s) => Array.from({ length: 11 }, (_, k) => {
    const u = k / 10, a = 1.35 - u * 1.25, b = 0.25 - u * 0.85, root = [MID - 2.6 - u * 0.5, 9.0 - u * 1.6, s * 3.4], low = [MID - 1.2 - u * 1.6, 6.6 - u * 0.7, s * 3.5]
    const long = 7.4 - u * 2.6, short = 4.0 - u * 1.2
    return [
      part(blade(root, [root[0] - 2.2 - u * 1.4, root[1] + Math.sin(a) * long, root[2] + s * Math.cos(a) * long * 0.62], 0.44), 8),
      part(blade(low, [low[0] - 1.6 - u, low[1] + Math.sin(b) * short, low[2] + s * Math.cos(b) * short * 0.7], 0.36), k % 2 ? 8 : 12),
    ]
  }).flat()))
  const driver = goldenGeometry().scale(0.48, 0.48, 0.48).translate(MID + 0.1, 5.0, 0)
  return mergeGeometries([...list.map((g) => g.index ? g.toNonIndexed() : g), driver.index ? driver.toNonIndexed() : driver])
}

/** Rueda de sol con veinticuatro rayos y otra que la cruza por dentro; ojos en los dos aros. */
export function wheelGeometry() {
  const { r } = WHEEL
  const list = [new THREE.TorusGeometry(r - 0.2, 0.2, 10, 60), new THREE.TorusGeometry(r * 0.66, 0.08, 8, 48), new THREE.TorusGeometry(r * 0.74, 0.13, 8, 48).rotateY(Math.PI / 2), dot([0, 0, 0], 0.55, [1, 1, 0.8])].map(gold)
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU, wide = k % 3 === 0
    list.push(gold(new THREE.CylinderGeometry(wide ? 0.07 : 0.03, wide ? 0.17 : 0.05, r - 0.25, 6).translate(0, (r - 0.25) / 2, 0).rotateZ(a)))
  }
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * TAU, c = Math.cos(a), h = Math.sin(a)
    for (const s of [-1, 1]) list.push(eye([c * (r - 0.2), h * (r - 0.2), s * 0.17], 0.2, [0, 0, s]))
    if (k % 2) list.push(eye([0, h * r * 0.79, c * r * 0.79], 0.18, [0, h, c]))
    list.push(part(blade([0, 0, 0.3], [c * 0.95, h * 0.95, 0.42], 0.2, 0.3, [0, 0, 1]), 13))
  }
  return mergeGeometries(list.map((g) => g.index ? g.toNonIndexed() : g))
}

/** Los siete caballos, en abanico; las patas llevan en `aWing` el pie con que marchan. */
export function horsesGeometry() {
  const mark = (geo, k) => { geo.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(k), 1)); return geo }
  const horse = (step) => {
    const still = [
      part(along([[-1.6, 0.05], [-1.45, 0.5], [-0.9, 0.68], [0, 0.58], [0.8, 0.66], [1.3, 0.45], [1.5, 0.05]], 18).translate(0, 3.3, 0), 5),
      ...limb([1.05, 3.6, 0], [1.85, 5.0, 0], 0.5, 0.32).map((g) => part(g, 5)), ...limb([1.85, 5.05, 0], [2.75, 4.55, 0], 0.34, 0.2).map((g) => part(g, 5)),
      // Pretal, montura y penacho de oro.
      gold(new THREE.TorusGeometry(0.62, 0.09, 8, 28).rotateY(Math.PI / 2).rotateZ(0.35).translate(0.95, 3.45, 0)), gold(dot([-0.15, 3.85, 0], 0.5, [1.1, 0.3, 1])),
      ...[-1, 0, 1].map((k) => part(blade([1.95, 5.35, 0], [1.75 + k * 0.3, 6.35 - Math.abs(k) * 0.2, k * 0.12], 0.13, 0.5), 6)),
      ...[0, 1, 2, 3, 4].map((k) => part(blade([1.72 - k * 0.2, 5.15 - k * 0.36, 0], [0.75 - k * 0.22, 5.35 - k * 0.42, 0.12 * (k % 2 ? 1 : -1)], 0.2, 0.4), 9)),
      ...[-1, 0, 1].map((k) => part(blade([-1.5, 3.6, 0], [-2.9, 2.9 + k * 0.45, k * 0.25], 0.2, 0.5), 9)),
      ...mirror((s) => [part(blade([1.75, 5.25, s * 0.18], [1.7, 5.8, s * 0.26], 0.1, 0.5), 5), eye([2.1, 5.05, s * 0.28], 0.1, [0.4, 0, s])]),
    ]
    const leg = (x, s, back) => part(mergeGeometries([
      ...limb([x, 3.1, s * 0.34], [x + (back ? -0.3 : 0.25), 1.7, s * 0.36], back ? 0.36 : 0.28, 0.16), ...limb([x + (back ? -0.3 : 0.25), 1.7, s * 0.36], [x, 0.4, s * 0.36], 0.15, 0.1),
      dot([x + 0.05, 0.25, s * 0.36], 0.18, [1.2, 1, 1]),
    ]), 5)
    return mergeGeometries([...still.map((g) => mark(g, 0)), ...mirror((s) => [mark(leg(0.85, s, false), s * step), mark(leg(-1.05, s, true), -s * step)])])
  }
  const reins = [], team = Array.from({ length: 7 }, (_, i) => {
    const k = i - 3, x = 7.3 - Math.abs(k) * 0.62, z = k * 1.42
    reins.push(mark(gold(tube([[MID + 1.2, 7.0, 0], [2.6, 5.7, z * 0.5], [x + 2.3, 4.7, z]], 0.035, 24, 4)), 0))
    return horse(i % 2 ? 1 : -1).translate(x, 0, z)
  })
  return mergeGeometries([...team, ...reins])
}
