import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { blade, dot, lathe, limb, mirror, part, tube, winged } from './geometry.js'
import { along, eye } from './spirits.js'

// Cuerpos de las grandes visitas. Mismo frente (+x) que geometry.js y sus mismos `aPart`,
// más estos: 14 red violeta con cruces, 15 sombrero de hongo, 16 relámpago, 17 ojo de luz,
// 18 escama de agua, 19 venado azul de puntos, 20 pétalo de ayahuma, 21 madera oscura.

const TAU = Math.PI * 2
const all = (list, k) => list.map((g) => part(g, k))
const V = (p) => new THREE.Vector3(...p)

/** Un hongo que nace en `at` y crece hacia `dir`. */
function mushroom(at, dir, size) {
  const d = V(dir).normalize(), turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)
  const put = (g) => g.scale(size, size, size).applyQuaternion(turn).translate(...at)
  return [
    part(put(new THREE.CylinderGeometry(0.13, 0.17, 1.1, 8).translate(0, 0.5, 0)), 5),
    part(put(new THREE.SphereGeometry(0.62, 14, 8, 0, TAU, 0, Math.PI * 0.56).scale(1, 0.95, 1).translate(0, 0.95, 0)), 15),
  ]
}
/** Rayo quebrado de `a` a `b`, que se afina hacia la punta. */
function bolt(a, b, r, bend, n = 6) {
  const from = V(a), to = V(b), side = new THREE.Vector3(0, -(to.z - from.z), to.y - from.y).normalize()
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    return from.clone().lerp(to, u).addScaledVector(side, i && i < n ? (i % 2 ? 1 : -1) * bend * (1 - u * 0.4) : 0).toArray()
  })
  return points.slice(1).flatMap((p, i) => limb(points[i], p, r * (1 - (i / n) * 0.45), r * (1 - ((i + 1) / n) * 0.45)))
}

/** Hombre hongo con cabeza de abeja: piel de red, hongos por todo el contorno y astas de rayo. */
export function mushroomManGeometry() {
  const joint = {
    hip: [0, 4.9, 0.75], knee: [0.15, 2.7, 1.75], foot: [0, 0.3, 2.15],
    shoulder: [0, 8.5, 1.95], elbow: [0.05, 7.0, 3.55], hand: [0.7, 5.1, 3.2],
  }
  const at = (name, s) => { const [x, y, z] = joint[name]; return [x, y, z * s] }
  const body = [
    ...all([...limb([0, 5.0, 0], [0, 6.4, 0], 1.05, 1.15), ...limb([0, 6.4, 0], [0, 8.2, 0], 1.15, 1.4), ...limb([0, 8.4, -1.7], [0, 8.4, 1.7], 0.85), ...limb([0, 8.8, 0], [0.3, 9.9, 0], 0.7, 0.8)], 14),
    // Cara de abeja: hocico en cuña con sus galones, y dos ojos de luz.
    part(new THREE.SphereGeometry(1, 24, 18).scale(1.0, 1.15, 1.25).translate(0.75, 10.6, 0), 14),
    part(new THREE.ConeGeometry(1.05, 3.0, 20).rotateX(Math.PI).scale(0.8, 1, 1).rotateZ(0.28).translate(1.5, 8.9, 0), 21),
    ...[0, 1, 2].map((k) => part(tube([[1.75, 9.35 - k * 0.55, -0.72 + k * 0.17], [2.45 - k * 0.05, 9.0 - k * 0.55, 0], [1.75, 9.35 - k * 0.55, 0.72 - k * 0.17]], 0.13, 16, 6), 2)),
    // La frente es otro hongo, con dos espirales.
    part(new THREE.SphereGeometry(1.35, 26, 12, 0, TAU, 0, Math.PI * 0.55).scale(1, 0.95, 1.1).translate(0.45, 11.45, 0), 15),
    ...all(bolt([0.4, 12.6, 0.3], [0.2, 17.2, 1.2], 0.34, 0.5), 16), ...all(bolt([0.4, 12.6, -0.3], [0.2, 17.2, -1.2], 0.34, 0.5), 16),
    ...mirror((s) => [
      part(dot([1.35, 10.75, s * 0.95], 0.62, [0.7, 1.25, 0.8]), 17),
      part(tube(Array.from({ length: 26 }, (_, i) => { const a = i * 0.52, r = 0.08 + i * 0.019; return [1.72 - 0.1 * r, 11.85 + Math.sin(a) * r, s * 0.62 + Math.cos(a) * r] }), 0.06, 60, 5), 2),
      ...all([...limb(at('hip', s), at('knee', s), 0.92, 0.66), ...limb(at('knee', s), at('foot', s), 0.66, 0.52), dot([0.45, 0.3, s * 2.15], 0.55, [1.7, 0.6, 1])], 14),
      ...all([...limb(at('shoulder', s), at('elbow', s), 0.72, 0.56), ...limb(at('elbow', s), at('hand', s), 0.56, 0.42), dot(at('hand', s), 0.55)], 14),
      ...all(bolt([0.35, 12.3, s * 0.8], [0, 15.6, s * 3.9], 0.32, 0.45), 16), ...all(bolt([0.1, 14.2, s * 2.4], [0, 14.0, s * 4.7], 0.2, 0.3, 4), 16),
      // Un ramo de hongos en cada mano.
      ...[-0.9, 0, 0.9].flatMap((t) => mushroom([0.8, 5.0, s * 3.4], [0.35, -0.25 + t * 0.9, s * (1 - Math.abs(t) * 0.35)], 1.55)),
      ...mushroom([0.2, 11.9, s * 1.0], [0.1, 0.8, s], 1.15),
    ]),
  ]
  // Hongos por todo el contorno: brazos, costados y piernas, por fuera y por dentro.
  const row = (a, b, r, out, n, size) => Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n, p = V(a).lerp(V(b), u)
    return mushroom(p.addScaledVector(V(out).normalize(), r * 0.8).toArray(), out, size * (0.85 + 0.3 * ((i * 0.618) % 1)))
  }).flat()
  for (const s of [-1, 1]) {
    body.push(
      ...row(at('shoulder', s), at('elbow', s), 0.66, [0, 0.75, s * 0.7], 4, 0.78), ...row(at('elbow', s), at('hand', s), 0.5, [0, 0.15, s], 3, 0.78),
      ...row(at('shoulder', s), at('elbow', s), 0.66, [0.1, -0.8, -s * 0.5], 3, 0.6), ...row([0, 8, s * 1.0], [0, 5.3, s * 0.5], 0.75, [0, -0.1, s], 5, 0.68),
      ...row(at('hip', s), at('knee', s), 0.8, [0, 0.25, s], 4, 0.72), ...row(at('knee', s), at('foot', s), 0.6, [0, 0.05, s], 4, 0.72),
      ...row(at('knee', s), at('foot', s), 0.6, [0, 0.1, -s], 4, 0.55),
    )
  }
  const wings = mirror((s) => [
    part(blade([-0.7, 8.6, s * 0.9], [-1.3, 10.4, s * 6.4], 1.05, 0.08, [1, 0, 0]), 14), part(blade([-0.7, 8.3, s * 0.8], [-1.2, 7.6, s * 5.0], 0.75, 0.08, [1, 0, 0]), 14),
  ])
  return winged(body, wings)
}

/** Venado azul con astas de rayo; las patas llevan en `aWing` el pie con que marchan. */
export function deerGeometry() {
  const still = [
    part(along([[-2.9, 0.05], [-2.7, 0.75], [-1.9, 1.15], [-0.5, 1.0], [0.9, 1.1], [1.9, 1.15], [2.6, 0.7], [2.8, 0.05]]).translate(0, 4.3, 0), 19),
    ...all([...limb([2.0, 4.7, 0], [3.1, 6.5, 0], 0.8, 0.52), ...limb([3.1, 6.5, 0], [3.3, 7.2, 0], 0.52, 0.55)], 19),
    part(dot([3.55, 7.45, 0], 0.7, [1.1, 0.95, 0.85]), 19), ...all(limb([3.8, 7.35, 0], [5.0, 6.85, 0], 0.48, 0.28), 19), part(dot([5.25, 6.8, 0], 0.17), 21),
    part(blade([-2.7, 4.8, 0], [-3.7, 5.5, 0], 0.34, 0.5), 5),
    ...mirror((s) => {
      const main = [[3.3, 7.95, s * 0.35], [2.9, 9.2, s * 1.1], [3.1, 10.6, s * 2.0], [3.9, 11.9, s * 2.3]]
      const tines = [[[3.0, 8.9, s * 0.95], [4.2, 9.9, s * 1.0]], [[2.95, 9.8, s * 1.5], [2.0, 11.4, s * 2.1]], [[3.2, 10.9, s * 2.08], [3.0, 12.3, s * 3.1]]]
      return [
        part(blade([3.2, 7.8, s * 0.5], [2.8, 8.2, s * 1.7], 0.3, 0.3), 19), eye([3.95, 7.65, s * 0.5], 0.2, [0.5, 0.1, s]),
        part(tube(main, 0.17, 30, 7), 16), ...tines.map((t) => part(tube(t, 0.12, 8, 6), 16)),
        ...[main[3], ...tines.map((t) => t[1])].map((p, i) => part(dot(p, i ? 0.2 : 0.27), 17)),
      ]
    }),
  ]
  const leg = (x, s, back) => mergeGeometries([
    ...limb([x, 4.0, s * 0.6], [x + (back ? -0.45 : 0.1), 2.1, s * 0.62], back ? 0.68 : 0.5, 0.26),
    ...limb([x + (back ? -0.45 : 0.1), 2.1, s * 0.62], [x + (back ? -0.05 : 0.1), 0.3, s * 0.62], 0.25, 0.15), dot([x + 0.1, 0.18, s * 0.62], 0.22, [1.3, 0.9, 1]),
  ])
  const mark = (geo, k) => { geo.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(k), 1)); return geo }
  return mergeGeometries([...still.map((g) => mark(g, 0)), ...mirror((s) => [mark(part(leg(1.8, s, false), 19), s), mark(part(leg(-2.0, s, true), 19), -s)])])
}

/** Águila de puntas encendidas. */
export function eagleGeometry() {
  const body = [
    part(along([[-3.4, 0.1], [-2.4, 0.75], [-0.6, 1.3], [1.0, 1.15], [2.2, 0.75], [2.9, 0.6], [3.0, 0.05]]), 19), part(dot([3.1, 0.35, 0], 0.88, [1.1, 0.95, 0.9]), 8),
    part(tube([[3.8, 0.4, 0], [4.6, 0.35, 0], [4.95, -0.35, 0]], 0.26, 14, 8), 2),
    ...[-3, -2, -1, 0, 1, 2, 3].map((k) => part(blade([-2.6, 0, k * 0.18], [-6.6 + Math.abs(k) * 0.35, -0.3, k * 0.85], 0.5), k % 2 ? 8 : 16)),
    ...[-2, -1, 0, 1, 2].map((k) => part(blade([2.8, 1.0, k * 0.2], [1.4, 1.9 - Math.abs(k) * 0.2, k * 0.6], 0.22), 8)),
    ...mirror((s) => [eye([3.6, 0.6, s * 0.55], 0.24, [0.7, 0, s]), ...all([...limb([-0.6, -0.9, s * 0.5], [-1.5, -1.7, s * 0.5], 0.36, 0.17), ...[-1, 0, 1].map((k) => blade([-1.5, -1.7, s * 0.5], [-2.3, -2.0, s * 0.5 + k * 0.35], 0.1, 0.8))], 2)]),
  ]
  const wings = mirror((s) => {
    const list = [part(tube([[0.9, 0.5, s * 0.8], [1.7, 0.8, s * 3.6], [1.0, 0.8, s * 7.0], [-0.4, 0.6, s * 9.6]], 0.34, 30, 8), 19)]
    for (let k = 0; k < 18; k++) {
      const u = k / 17, z = 1.0 + u * 8.4, x = 1.0 + 1.1 * Math.sin(u * 2.4) - u * u * 1.6, long = 3.8 + 2.4 * Math.sin(u * 2.2)
      list.push(part(blade([x, 0.6, s * z], [x - long * (1 - u * 0.5), 0.2, s * (z + u * long * 0.8)], 0.44), k % 3 === 1 ? 16 : 8), part(blade([x, 0.9, s * z], [x - long * 0.5, 0.7, s * (z + u * long * 0.35)], 0.42), 19))
    }
    return list
  })
  return winged(body, wings)
}

/** Flor del ayahuma (Couroupita): seis pétalos rosados de punta amarilla y su capucha blanca. */
function couroupita(at, out, size) {
  const list = []
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; list.push(part(blade([Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], [Math.cos(a) * 1.15, 0.4, Math.sin(a) * 1.15], 0.46, 0.22), 20)) }
  list.push(part(tube([[-0.35, 0.1, 0], [-0.55, 0.65, 0], [-0.1, 1.0, 0], [0.35, 0.75, 0]], 0.24, 14, 8).scale(1, 1, 1.7), 5), part(dot([0, 0.15, 0], 0.32, [1, 0.6, 1]), 2))
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(out).normalize())
  return list.map((g) => g.scale(size, size, size).applyQuaternion(turn).translate(...at))
}
/** Sirena del ayahuma; el origen es la cintura. Donde iría la cara solo hay luz, detrás del pelo. */
export function mermaidGeometry() {
  const tail = Array.from({ length: 40 }, (_, i) => { const u = i / 39; return [Math.max(0.03, 1.15 * (1 - u) ** 0.8 * (0.92 + 0.16 * Math.sin(u * 5)) + 0.12), -u * 8.6] }).reverse()
  const list = [
    part(lathe([...tail, [1.0, 0.4], [0.82, 1.1], [1.0, 2.1], [1.12, 2.9], [0.75, 3.5], [0.3, 3.8], [0.27, 4.4]], 30).scale(0.82, 1, 1), 18),
    part(dot([0.1, 5.15, 0], 0.72, [0.88, 1.18, 0.86]), 17),
    ...mirror((s) => [
      ...all([...limb([0, 3.2, s * 1.0], [0.6, 2.0, s * 2.2], 0.3, 0.22), ...limb([0.6, 2.0, s * 2.2], [1.5, 3.0, s * 3.1], 0.22, 0.13), blade([1.5, 3.0, s * 3.1], [1.9, 3.8, s * 3.4], 0.2, 0.4)], 18),
      ...[0, 1, 2, 3].map((k) => part(blade([0, -8.2, s * 0.1], [-0.3 + k * 0.15, -10.4 - k * 0.5, s * (3.6 - k * 0.95)], 0.55, 0.12, [1, 0, 0]), k % 2 ? 12 : 18)),
      part(blade([0, -1.4, s * 0.9], [-0.7, -3.4, s * 2.6], 0.5, 0.12, [1, 0, 0]), 12),
      ...couroupita([0.75, 0.35, s * 0.75], [1, 0.3, s * 0.6], 0.42),
    ]),
    ...couroupita([0.95, 0.25, 0], [1, 0.2, 0], 0.55),
  ]
  // El pelo: ramas que suben un poco y caen hasta la cola, con flores, hojas y frutos.
  for (let k = 0; k < 21; k++) {
    const a = Math.PI * (0.36 + 1.28 * (k / 20)), c = Math.cos(a), z = Math.sin(a), wild = ((k * 0.618) % 1), long = 6.5 + 4.5 * wild
    const root = [0.05 + c * 0.55, 5.75 - 0.2 * Math.abs(z), z * 0.6], sway = (v) => 0.45 * Math.sin(v * 2.3 + k * 1.7)
    const line = [root, [c * 1.3, 6.5 + 0.7 * wild, z * 1.4], ...[1, 2, 3, 4].map((j) => { const u = j / 4; return [c * (1.7 + u * 1.5) + sway(j), 6.0 - long * u, z * (2.0 + u * 1.9) + sway(j + 2)] })]
    list.push(part(tube(line, 0.13 + 0.06 * wild, 34, 6), 21))
    const curve = new THREE.CatmullRomCurve3(line.map(V))
    for (let j = 0; j < 4; j++) {
      const p = curve.getPoint(0.24 + j * 0.2 + wild * 0.08).toArray(), out = [c + 0.35, 0.25, z]
      if ((k + j) % 3 !== 2) list.push(...couroupita(p, out, 0.62 + 0.35 * ((k * 0.37 + j * 0.21) % 1)))
      else for (const s of [-1, 1]) list.push(part(blade(p, [p[0] + c * 0.5, p[1] - 0.7, p[2] + s * 0.8], 0.28), 4))
    }
    if (k % 5 === 2) list.push(part(dot(curve.getPoint(1).toArray(), 0.55), 21))
  }
  // Corona de flores sobre la frente: ayuda a que el rostro no se distinga.
  for (let k = 0; k < 9; k++) { const a = -1.7 + (k / 8) * 3.4; list.push(...couroupita([0.1 + Math.cos(a) * 0.72, 5.85, Math.sin(a) * 0.75], [Math.cos(a), 0.55, Math.sin(a)], 0.44)) }
  // Y dos ramas finas que le cruzan la cara.
  for (const s of [-1, 1]) list.push(part(tube([[0.6, 5.9, s * 0.35], [0.95, 5.3, s * 0.3], [0.95, 4.5, s * 0.6], [1.2, 3.0, s * 0.9]], 0.09, 20, 5), 21))
  return mergeGeometries(list)
}

/** Cabeza del ajolote: ancha, redonda y con su sonrisa; seis branquias como plumas. `aPart`: 0.25 piel, 1 ojo, 2 boca, 3 branquia. */
export function axolotlHeadGeometry() {
  const skin = (g) => part(g, 0.25), gill = (g) => part(g, 3)
  const lip = Array.from({ length: 21 }, (_, i) => { const a = -1.25 + (i / 20) * 2.5; return [2.0 + Math.cos(a) * 3.95, -0.62 + 0.62 * Math.abs(a / 1.25) ** 2.4, Math.sin(a) * 4.2] })
  const list = [
    skin(new THREE.SphereGeometry(1, 48, 32).scale(4.0, 2.55, 4.3).translate(1.9, 0.1, 0)), skin(dot([-1.6, 0, 0], 1, [3.4, 2.7, 3.2])),
    part(tube(lip, 0.11, 60, 6), 2),
  ]
  for (const s of [-1, 1]) {
    list.push(skin(dot([3.7, 1.45, s * 2.75], 1.0, [1, 0.75, 0.9])), part(dot([4.05, 1.62, s * 3.1], 0.72, [0.9, 0.95, 0.8]), 1), part(dot([5.85, 0.55, s * 0.7], 0.13), 2))
    ;[1.05, 0.42, -0.2].forEach((rise, k) => {
      // Cada branquia sale hacia afuera, se echa atrás y lleva barbas a los dos lados.
      const long = 7.2 - Math.abs(k - 0.7) * 0.8, c = Math.cos(rise), h = Math.sin(rise)
      const line = [0, 0.35, 0.7, 1].map((u) => [-0.4 - k * 0.75 - u * u * 3.4, 0.9 - k * 0.55 + h * long * u + 0.5 * Math.sin(u * 3), s * (2.7 + c * long * u)])
      const curve = new THREE.CatmullRomCurve3(line.map(V))
      list.push(...line.slice(1).flatMap((p, i) => limb(line[i], p, 0.5 - i * 0.12, 0.38 - i * 0.12)).map((g) => part(g, 0.25)))
      for (let j = 0; j < 22; j++) {
        const u = 0.1 + (j / 21) * 0.9, p = curve.getPoint(u), t = curve.getTangent(u), reach = 1.0 + 1.5 * Math.sin(Math.PI * (0.12 + u * 0.8))
        for (const side of [-1, 1]) {
          const out = new THREE.Vector3(-0.35, c * side, -s * h * side).addScaledVector(t, 0.75).normalize()
          list.push(gill(blade(p.toArray(), p.clone().addScaledVector(out, reach).toArray(), 0.15, 0.6, [1, 0, 0])))
        }
      }
    })
  }
  return mergeGeometries(list)
}
/** Pata corta y blanda, con cuatro dedos redondos; cuelga del cuerpo hacia -y. */
export function axolotlLegGeometry() {
  const list = [...limb([0, 0, 0], [-0.7, -1.9, 0], 0.85, 0.6), ...limb([-0.7, -1.9, 0], [0.3, -3.3, 0], 0.6, 0.48)]
  for (let k = 0; k < 4; k++) { const a = -0.9 + k * 0.6; list.push(...limb([0.3, -3.3, 0], [0.3 + 1.7 * Math.cos(a), -4.0, 1.7 * Math.sin(a)], 0.34, 0.19)) }
  return part(mergeGeometries(list), 0.25)
}
/** Un tramo de la aleta que le corre por el lomo y la cola: velo de nácar. */
export const finGeometry = () => part(new THREE.SphereGeometry(1, 14, 10).scale(1.5, 1, 0.09), 0)
