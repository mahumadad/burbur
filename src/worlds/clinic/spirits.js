import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { blade, dot, lathe, limb, mirror, part, tube, winged } from './geometry.js'

// Cuerpos de los espíritus que entran en el paciente y de los ángeles. Mismos códigos de
// `aPart` y mismo frente (+x) que geometry.js.

const X = [1, 0, 0]
const cone = (r, long, sides = 10) => new THREE.ConeGeometry(r, long, sides)
/** Cuerpo torneado a lo largo de x: `points` son [x, radio]. */
export const along = (points, around = 24) => lathe(points.map(([x, r]) => [r, x]), around).rotateZ(-Math.PI / 2)
/** Un ojo que mira hacia `dir`: el polo de la esfera es la pupila. */
export function eye(at, r, dir) {
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize())
  return part(new THREE.SphereGeometry(r, 16, 14).applyQuaternion(turn).translate(...at), 10)
}

// ─── Espíritus ─────────────────────────────────────────────────────────────
/** Pantera: las patas llevan en `aWing` el pie con que marchan. */
export function pantherGeometry() {
  const still = [
    part(along([[-3.4, 0.05], [-3.1, 0.8], [-2.2, 1.25], [-0.8, 1.05], [0.6, 1.15], [1.7, 1.4], [2.6, 1.05], [3.0, 0.05]]).translate(0, 3.7, 0), 11),
    ...limb([2.2, 4.0, 0], [3.7, 5.0, 0], 0.95, 0.75).map((g) => part(g, 11)),
    part(dot([4.0, 5.15, 0], 1.0, [1.1, 0.95, 0.95]), 11), part(dot([4.95, 4.8, 0], 0.58, [1.15, 0.8, 0.95]), 11), part(dot([5.55, 4.95, 0], 0.17), 2),
    part(tube([[-3.2, 4.1, 0], [-4.8, 3.2, 0.2], [-6.0, 4.2, 0], [-6.6, 5.9, -0.3], [-5.9, 6.9, -0.2]], 0.24, 40, 8), 11),
    ...mirror((s) => [part(dot([3.55, 6.0, s * 0.62], 0.36, [0.5, 1, 0.8]), 11), eye([4.7, 5.4, s * 0.55], 0.24, [0.8, 0.15, s * 0.6])]),
  ]
  const leg = (x, s, back) => mergeGeometries([
    ...limb([x, 3.4, s * 0.75], [x + (back ? -0.5 : 0.15), 1.8, s * 0.8], back ? 0.78 : 0.62, 0.38),
    ...limb([x + (back ? -0.5 : 0.15), 1.8, s * 0.8], [x + (back ? 0 : 0.1), 0.35, s * 0.8], 0.38, 0.28),
    dot([x + 0.35, 0.3, s * 0.8], 0.42, [1.4, 0.7, 1]),
  ])
  const mark = (geo, k) => {
    geo.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(k), 1))
    return geo
  }
  return mergeGeometries([
    ...still.map((g) => mark(g, 0)),
    ...mirror((s) => [mark(part(leg(1.8, s, false), 11), s), mark(part(leg(-2.3, s, true), 11), -s)]),
  ])
}

/** Bufeo, el delfín rosado del río: hocico largo, frente abombada y aletas anchas. */
export function dolphinGeometry() {
  return mergeGeometries([
    part(along([[-5.0, 0.12], [-4.2, 0.35], [-2.6, 0.85], [-0.6, 1.35], [1.2, 1.4], [2.6, 1.05], [3.3, 0.5], [3.7, 0.30], [5.9, 0.17], [6.0, 0.02]], 28), 12),
    part(dot([2.7, 0.75, 0], 0.85, [1, 0.8, 0.9]), 12),
    part(blade([0.4, 1.2, 0], [-1.6, 2.1, 0], 0.7, 0.2, [0, 0, 1]), 12),
    ...mirror((s) => [
      part(blade([1.3, -0.7, s * 0.9], [-0.4, -1.7, s * 3.6], 0.75), 12),
      part(blade([-4.6, 0, s * 0.1], [-6.4, 0.1, s * 2.2], 0.62), 12),
      eye([3.1, 0.35, s * 0.62], 0.17, [0.4, 0.1, s]),
    ]),
  ])
}

/** Boa: veintidós unidades de dibujo; el cuerpo lo ondula el shader. */
export const BOA = { tail: -19 }
export function boaGeometry() {
  const points = [[BOA.tail, 0.03]]
  for (let i = 1; i <= 110; i++) {
    const u = i / 110
    points.push([BOA.tail + u * 20.5, 0.95 * Math.pow(Math.sin(Math.PI * Math.min(0.94, 0.03 + u * 0.93)), 0.55) * (0.75 + 0.25 * Math.sin(u * 5))])
  }
  points.push([1.6, 0.05])
  return mergeGeometries([
    part(along(points, 22), 7),
    part(dot([2.0, 0.15, 0], 1, [1.7, 0.72, 1.05]), 7),
    part(tube([[3.5, 0, 0], [4.6, -0.1, 0], [5.2, 0.1, 0.4]], 0.07, 12, 5), 6), part(tube([[4.6, -0.1, 0], [5.2, 0.1, -0.4]], 0.07, 8, 5), 6),
    ...mirror((s) => [eye([2.5, 0.55, s * 0.68], 0.3, [0.5, 0.5, s])]),
  ])
}

/** Colibrí: cuerpo tornasol, pico larguísimo y cola en tijera. */
export function hummingbirdGeometry() {
  const body = [
    part(along([[-2.4, 0.1], [-1.4, 0.75], [0, 1.15], [1.1, 1.0], [2.0, 0.6]]).rotateZ(0.5), 12),
    part(dot([2.0, 1.75, 0], 0.88), 12), part(dot([1.95, 1.05, 0], 0.72, [0.9, 1, 1]), 2),
    part(tube([[2.7, 1.8, 0], [4.4, 1.75, 0], [6.3, 1.45, 0]], 0.09, 20, 6), 2),
    ...mirror((s) => [
      eye([2.45, 2.0, s * 0.66], 0.24, [0.5, 0.1, s]),
      ...[0, 1, 2].map((k) => part(blade([-1.9, -1.0, s * 0.2], [-4.4 - k * 1.1, -2.6 - k * 0.5, s * (0.5 + k * 0.75)], 0.34), k === 1 ? 2 : 12)),
    ]),
  ]
  const wings = mirror((s) => Array.from({ length: 9 }, (_, k) => {
    const u = k / 8
    return part(blade([0.8 - u * 1.0, 1.0, s * 0.6], [1.4 - u * 3.4, 1.4, s * (6.6 - u * 3.2)], 0.36), k % 3 === 1 ? 2 : 12)
  }))
  return winged(body, wings)
}

/** Ayahuma: un hombre sin cabeza; en su lugar se abre la flor del árbol y al cinto cuelgan sus frutos. */
export function ayahumaGeometry() {
  const list = [
    part(lathe([[0.05, 3.4], [1.0, 3.6], [0.95, 4.4], [1.25, 5.8], [1.5, 6.7], [1.1, 7.3], [0.45, 7.6], [0.4, 8.0], [0.05, 8.05]], 26).scale(0.8, 1, 1), 7),
    part(new THREE.TorusGeometry(0.98, 0.16, 8, 32).rotateX(Math.PI / 2).scale(0.85, 1, 1).translate(0, 3.9, 0), 2),
    ...mirror((s) => [
      ...limb([0, 3.6, s * 0.5], [0.15, 1.9, s * 0.65], 0.55, 0.38), ...limb([0.15, 1.9, s * 0.65], [0, 0.3, s * 0.7], 0.38, 0.27),
      dot([0.3, 0.2, s * 0.7], 0.34, [1.6, 0.6, 1]),
      ...limb([0, 6.7, s * 1.35], [0.5, 5.2, s * 2.3], 0.42, 0.3), ...limb([0.5, 5.2, s * 2.3], [1.9, 5.7, s * 2.5], 0.3, 0.2), dot([2.1, 5.8, s * 2.5], 0.3),
    ].map((g) => part(g, 7))),
  ]
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a)
    list.push(part(blade([c * 0.3, 8.0, z * 0.3], [c * 2.5, 9.5, z * 2.5], 0.85, 0.2), 12))
  }
  for (let k = 0; k < 16; k++) {
    const a = k * 2.4, d = 0.2 + 0.55 * (k / 16)
    list.push(...limb([Math.cos(a) * 0.15, 8.0, Math.sin(a) * 0.15], [Math.cos(a) * d, 9.5 - d * 0.6, Math.sin(a) * d], 0.05, 0.12).map((g) => part(g, 2)))
  }
  for (let k = 0; k < 5; k++) {
    const a = -1.2 + k * 0.6
    list.push(part(dot([Math.cos(a) * 0.95, 3.1 - (k % 2) * 0.55, Math.sin(a) * 1.15], 0.42), 4))
  }
  return mergeGeometries(list)
}

/** Flor de geometría: pétalos en espiral de Fibonacci alrededor de un núcleo, y tres aros. */
export function flowerGeometry() {
  const list = [part(dot([0, 0, 0], 1.7), 7)]
  const N = 74
  for (let k = 0; k < N; k++) {
    const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), a = k * 2.39996
    const d = [Math.cos(a) * r, y, Math.sin(a) * r], long = k % 3 === 0 ? 4.4 : 3.3
    const side = [Math.cos(a + 0.8), 0.2, Math.sin(a + 0.8)]
    list.push(part(blade(d.map((v) => v * 1.5), d.map((v, i) => v * long + side[i] * 0.9), 0.5, 0.18, [-d[0] * y, r, -d[2] * y]), k % 3 ? 12 : 2))
  }
  const ring = () => new THREE.TorusGeometry(4.9, 0.09, 6, 80)
  list.push(part(ring(), 2), part(ring().rotateX(Math.PI / 3), 2), part(ring().rotateX(-Math.PI / 3), 2))
  return mergeGeometries(list)
}

// ─── Bendiciones ───────────────────────────────────────────────────────────
/** Flor abierta hacia +y: dos vueltas de pétalos y un centro de oro. */
export function blossomGeometry() {
  const list = [part(new THREE.SphereGeometry(0.22, 8, 6).scale(1, 0.7, 1).translate(0, 0.16, 0), 2)]
  for (const [n, reach, rise, wide, turn] of [[6, 1.05, 0.28, 0.34, 0], [5, 0.62, 0.5, 0.24, 0.5]]) {
    for (let k = 0; k < n; k++) {
      const a = ((k + turn) / n) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a)
      list.push(part(blade([c * 0.1, 0.05, z * 0.1], [c * reach, rise, z * reach], wide), 13))
    }
  }
  return mergeGeometries(list)
}
/** Mariposa de oro. */
export function butterflyGeometry() {
  return winged(
    [part(dot([0, 0, 0], 0.13, [3.4, 1, 1]), 2)],
    mirror((s) => [part(blade([0.15, 0, s * 0.05], [0.75, 0, s * 1.35], 0.5, 0.1), 2), part(blade([-0.1, 0, s * 0.05], [-0.65, 0, s * 0.95], 0.38, 0.1), 3)]),
  )
}

// ─── Ángeles ───────────────────────────────────────────────────────────────
/**
 * Un ala vista de frente: plumas que nacen entre `root` y `wrist` y giran, en el plano yz,
 * de `turn[0]` a `turn[1]` (0 = hacia afuera, π/2 = hacia arriba).
 */
function fan(s, { root, wrist, turn, long, n = 15, wide = 0.5, lean = 0 }) {
  const list = [part(tube([[root[0], root[1], s * root[2]], [(root[0] + wrist[0]) / 2 + 0.3, (root[1] + wrist[1]) / 2 + 0.3, s * (root[2] + wrist[2]) / 2], [wrist[0], wrist[1], s * wrist[2]]], 0.26, 20, 8), 2)]
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1), a = turn[0] + (turn[1] - turn[0]) * u
    const at = root.map((v, i) => (v + (wrist[i] - v) * u) * (i === 2 ? s : 1))
    const reach = long * (0.55 + 0.45 * Math.sin(Math.PI * (0.18 + 0.62 * u)))
    const to = (l, x) => [at[0] + lean * l + x, at[1] + Math.sin(a) * l, at[2] + s * Math.cos(a) * l]
    list.push(part(blade(at, to(reach, -0.1), wide, 0.16, X), 8))
    list.push(part(blade([at[0] + 0.16, at[1], at[2]], to(reach * 0.5, 0.2), wide * 0.85, 0.16, X), k % 2 ? 2 : 8))
  }
  return list
}
const flames = (n, r, y, long, lean = 0.5) => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a)
  return part(blade([c * r, y, z * r], [c * r * (1 + lean), y + long * (k % 2 ? 0.7 : 1), z * r * (1 + lean)], 0.34, 0.3), 9)
})

/** Serafín (Isaías 6): arde; dos alas le cubren la cara, dos los pies y con dos vuela. */
export function seraphGeometry() {
  const body = [
    part(lathe([[0.05, -4.6], [0.7, -3.6], [1.15, -1.4], [0.8, 0.4], [1.0, 1.6], [0.45, 2.3], [0.05, 2.4]], 28), 9),
    part(dot([0.05, 3.3, 0], 0.95, [0.9, 1.2, 0.9]), 2),
    ...flames(14, 1.0, 3.6, 2.6), ...flames(10, 0.9, -1.0, -3.6, 0.8),
    ...mirror((s) => [
      eye([0.85, 3.45, s * 0.34], 0.2, [1, 0, s * 0.2]),
      ...fan(s, { root: [0.7, 1.0, 0.7], wrist: [1.2, 2.0, 1.9], turn: [1.95, 1.15], long: 5.2, n: 10, wide: 0.42 }),
      ...fan(s, { root: [0.7, -0.4, 0.6], wrist: [1.1, -1.4, 1.7], turn: [-1.95, -1.2], long: 6.0, n: 10, wide: 0.42 }),
    ]),
  ]
  const wings = mirror((s) => fan(s, { root: [-0.4, 0.8, 0.8], wrist: [-0.7, 3.8, 4.6], turn: [-1.05, 0.95], long: 6.6, n: 18, wide: 0.56 }))
  const geo = winged(body, wings)
  geo.userData.wings = 6
  return geo
}

/** Las cuatro caras, cada una mirando a +x: hombre, león, toro y águila. */
const FACES = [
  // Hombre.
  () => [part(dot([0, 0, 0], 1, [0.85, 1.2, 0.85]), 2), part(cone(0.16, 0.6, 6).rotateZ(-0.5).translate(0.92, -0.05, 0), 2),
    part(tube([[0.72, -0.6, -0.3], [0.86, -0.66, 0], [0.72, -0.6, 0.3]], 0.07, 10, 6), 6),
    ...mirror((s) => [eye([0.72, 0.22, s * 0.36], 0.2, [1, 0, s * 0.3])])],
  // León: melena de fuego.
  () => [part(dot([0, 0, 0], 1, [0.8, 1, 0.95]), 2), part(dot([0.8, -0.3, 0], 0.48, [1, 0.8, 1.1]), 2), part(dot([1.25, -0.12, 0], 0.16), 6),
    ...Array.from({ length: 18 }, (_, k) => {
      const a = (k / 18) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a)
      return part(blade([0, c * 0.75, z * 0.75], [-0.7, c * 2.0, z * 1.9], 0.34, 0.3, X), k % 2 ? 9 : 2)
    }),
    ...mirror((s) => [eye([0.68, 0.28, s * 0.42], 0.18, [1, 0, s * 0.3])])],
  // Toro.
  () => [part(dot([0.2, -0.1, 0], 1, [1.15, 0.95, 0.8]), 3), part(dot([1.15, -0.45, 0], 0.5, [0.9, 0.8, 1.05]), 2),
    part(new THREE.TorusGeometry(0.26, 0.06, 6, 18).rotateY(Math.PI / 2).translate(1.62, -0.75, 0), 2),
    ...mirror((s) => [
      part(tube([[0, 0.6, s * 0.6], [0.1, 1.0, s * 1.5], [0.4, 1.9, s * 1.8], [0.6, 2.4, s * 1.5]], 0.2, 20, 8), 5),
      part(blade([-0.1, 0.4, s * 0.7], [-0.2, 0.1, s * 1.7], 0.28), 2), eye([0.8, 0.2, s * 0.55], 0.18, [0.8, 0, s * 0.6]),
    ])],
  // Águila.
  () => [part(dot([0, 0.1, 0], 0.95, [1, 1.05, 0.85]), 8), part(tube([[0.8, 0.1, 0], [1.6, 0.05, 0], [1.9, -0.55, 0]], 0.24, 14, 8), 2),
    ...[-2, -1, 0, 1, 2].map((k) => part(blade([-0.2, 0.7, k * 0.2], [-1.5, 1.6 - Math.abs(k) * 0.2, k * 0.6], 0.24), 8)),
    ...mirror((s) => [eye([0.62, 0.35, s * 0.5], 0.2, [0.8, 0, s * 0.6])])],
]

/** Querubín (Ezequiel 1 y 10): cuatro caras, cuatro alas, cubierto de ojos, piernas de bronce. */
export function cherubGeometry() {
  const list = [
    part(lathe([[0.05, -5.4], [1.5, -5.2], [1.3, -3.0], [0.9, -0.8], [1.3, 1.2], [1.0, 2.2], [0.5, 2.8], [0.05, 2.9]], 30), 3),
    ...flames(16, 1.35, -5.0, -1.9, 0.35),
  ]
  // La derecha del querubín es +z: ahí van el hombre y el león; a la izquierda, el toro.
  ;[0, -Math.PI / 2, Math.PI / 2, Math.PI].forEach((turn, i) => list.push(...FACES[i]().map((g) => g.scale(1.5, 1.5, 1.5).translate(1.95, 0, 0).rotateY(turn).translate(0.3, 4.9, 0))))
  list.push(part(new THREE.TorusGeometry(2.7, 0.1, 8, 60).rotateX(Math.PI / 2).translate(0.3, 8.1, 0), 2))
  let eyes = 0
  const see = (at, r, dir = X) => { eyes++; return eye(at, r, dir) }
  for (let k = 0; k < 7; k++) list.push(see([1.05 + 0.28 * Math.sin(k), 1.3 - k * 0.95, (k % 2 ? 1 : -1) * 0.42], 0.27))
  list.push(...mirror((s) => fan(s, { root: [0.6, 1.4, 0.9], wrist: [1.0, 0.2, 2.0], turn: [-1.8, -1.15], long: 6.0, n: 9, wide: 0.42 })))
  const wings = mirror((s) => [
    ...fan(s, { root: [-0.5, 1.6, 0.9], wrist: [-0.9, 5.2, 4.4], turn: [-0.75, 1.25], long: 6.4, n: 18, wide: 0.56 }),
    ...[0, 1, 2, 3, 4, 5].map((k) => {
      const a = -0.5 + k * 0.32, r = 3.0 + (k % 2) * 1.2
      return see([-0.35, 3.4 + Math.sin(a) * r, s * (2.6 + Math.cos(a) * r)], 0.36)
    }),
  ])
  const geo = winged(list, wings)
  Object.assign(geo.userData, { wings: 4, faces: 4, eyes })
  return geo
}

/** Un aro de los ofanim (Ezequiel 1, 16-18): alto, y lleno de ojos todo alrededor. */
export function ophanGeometry() {
  const R = 6, N = 20
  const list = [
    part(new THREE.TorusGeometry(R, 0.62, 10, 96).scale(1, 1, 1.3), 0),
    ...mirror((s) => [part(new THREE.TorusGeometry(R + 0.35, 0.13, 8, 96).translate(0, 0, s * 0.62), 2), part(new THREE.TorusGeometry(R - 0.42, 0.1, 8, 96).translate(0, 0, s * 0.5), 2)]),
  ]
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2, c = Math.cos(a), y = Math.sin(a)
    list.push(eye([c * (R + 0.42), y * (R + 0.42), 0], 0.46, [c, y, 0]))
    for (const s of [-1, 1]) list.push(eye([c * R, y * R, s * 0.55], 0.36, [0, 0, s]))
  }
  const geo = mergeGeometries(list)
  geo.userData.eyes = N * 3
  return geo
}
/** Lo que llevan adentro: «el espíritu de los seres estaba en las ruedas». */
export function ophanCoreGeometry() {
  const list = [part(dot([0, 0, 0], 1.25), 9), eye([0.35, 0, 0], 1.05, X)]
  for (let k = 0; k < 22; k++) {
    const y = 1 - (2 * (k + 0.5)) / 22, r = Math.sqrt(1 - y * y), a = k * 2.39996
    list.push(part(blade([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * r * 2.6, y * 2.6, Math.sin(a) * r * 2.6], 0.3, 0.3), 9))
  }
  return mergeGeometries(list)
}

/** Guardián de una esquina (Luna, 1984): ángel de pie con la espada en llamas. */
export function guardianGeometry() {
  const body = [
    part(lathe([[0.05, 0], [1.9, 0.05], [1.6, 1.2], [1.05, 3.4], [0.75, 5.0], [1.1, 6.6], [0.9, 7.2], [0.35, 7.7], [0.05, 7.8]], 30), 8),
    part(new THREE.TorusGeometry(0.8, 0.13, 8, 32).rotateX(Math.PI / 2).translate(0, 5.0, 0), 2),
    part(dot([0.05, 8.5, 0], 0.75, [0.9, 1.15, 0.9]), 2), part(new THREE.TorusGeometry(1.35, 0.1, 8, 44).rotateY(Math.PI / 2).translate(-0.4, 8.7, 0), 2),
    ...mirror((s) => [...limb([0, 6.7, s * 0.95], [1.0, 5.3, s * 1.2], 0.32, 0.24), ...limb([1.0, 5.3, s * 1.2], [1.8, 5.5, s * 0.15], 0.24, 0.17)].map((g) => part(g, 8))),
    part(limb([1.85, 4.7, 0], [1.85, 6.0, 0], 0.14)[0], 2), part(limb([1.85, 6.1, -0.85], [1.85, 6.1, 0.85], 0.14)[0], 2),
    part(blade([1.85, 6.1, 0], [1.85, 12.4, 0], 0.42, 0.25, X), 9),
  ]
  const wings = mirror((s) => fan(s, { root: [-0.5, 6.2, 0.6], wrist: [-0.8, 8.6, 2.6], turn: [-1.25, 1.0], long: 4.8, n: 14, wide: 0.44 }))
  const geo = winged(body, wings)
  geo.userData.wings = 2
  return geo
}
