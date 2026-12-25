import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Cuerpos de la CLÍNICA. `aPart` dice de qué está hecho cada pedazo:
// 0 ornamento, 1 rayas de caramelo, 2 oro, 3 oro con franjas de tinta, 4 planta viva,
// 5 blanco, 6 rojo, 7 kené (dibujo de laberinto), 8 pluma de nácar, 9 fuego, 10 ojo,
// 11 piel con rosetas, 12 tornasol, 13 pétalo. El frente de los seres es +x.

export const part = (geo, k) => {
  geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(k), 1))
  return geo
}
export const lathe = (points, around) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), around)

/** Tubo recto entre dos puntos, con las puntas redondeadas. */
export function limb(a, b, r0, r1 = r0) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b)
  const dir = to.clone().sub(from), long = dir.length()
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  const tube = new THREE.CylinderGeometry(r1, r0, long, 12, 1, true)
  tube.applyQuaternion(q)
  tube.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  const ball = (p, r) => new THREE.SphereGeometry(r, 12, 8).translate(...p)
  return [tube, ball(a, r0), ball(b, r1)]
}

/** Columna-pagoda: faroles apilados, con un alero en cada piso. */
export function columnGeometry(height) {
  const points = []
  for (let i = 0; i <= 150; i++) {
    const y = (i / 150) * height, u = y % 9
    const belly = 1.9 * Math.pow(Math.abs(Math.sin((y * Math.PI) / 9)), 0.8)
    const eave = 2.0 * Math.exp(-((u - 6.6) ** 2) * 4) + 1.0 * Math.exp(-((u - 2.2) ** 2) * 6)
    const foot = 3 * Math.exp(-y * 0.8) + 3.5 * Math.exp((y - height) * 0.5)
    points.push([1.0 + belly + eave + foot, y])
  }
  return part(lathe(points, 40), 0)
}

/** Doctor-tótem: discos apilados, dos asas a rayas y espinas. La cabeza es un ojo aparte. */
export function doctorGeometry() {
  const points = [[0.05, 0]]
  for (let i = 0; i <= 90; i++) {
    const y = (i / 90) * 6.1, u = (y / 0.76) % 1
    const wide = 1.05 + 0.65 * Math.sin(y * 1.35 + 0.6) ** 2 - y * 0.05
    points.push([wide * (0.72 + 0.28 * Math.sqrt(Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, u))))), y])
  }
  points.push([0.05, 6.15])
  const list = [part(lathe(points, 28), 0)]
  for (const s of [-1, 1]) {
    list.push(part(new THREE.TorusGeometry(1.45, 0.24, 10, 44, Math.PI * 1.25).rotateY(Math.PI / 2).rotateX(s * 0.55).translate(0, 4.2, s * 1.75), 1))
    for (let k = 0; k < 3; k++) {
      const a = s * (0.45 + k * 0.42)
      list.push(part(new THREE.ConeGeometry(0.2, 1.5, 10).translate(0, 2.0, 0).rotateX(a).translate(0, 7.3, 0), 1))
    }
  }
  return mergeGeometries(list)
}

/** Ser dorado: túnica alta, seis brazos en abanico y corona de rayos. */
export function goldenGeometry() {
  const robe = lathe([
    [0.05, 0], [2.3, 0.02], [2.05, 0.5], [1.5, 1.7], [1.05, 3.4], [0.72, 5.1], [0.8, 5.9], [1.08, 6.7],
    [1.12, 7.15], [0.7, 7.6], [0.34, 7.9], [0.30, 8.4], [0.05, 8.45],
  ], 40)
  const list = [robe, new THREE.SphereGeometry(0.66, 26, 20).scale(0.95, 1.55, 0.9).translate(0.08, 9.15, 0)]
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const elbow = [0.5, 5.9 + k * 1.15, s * (2.2 + k * 0.12)], hand = [1.5 - k * 0.45, 6.5 + k * 1.75, s * (3.0 + (k === 1 ? 0.45 : 0))]
      list.push(...limb([0, 6.95, s * 0.95], elbow, 0.26, 0.18), ...limb(elbow, hand, 0.18, 0.11))
      list.push(new THREE.SphereGeometry(0.24, 10, 8).scale(1, 1.6, 0.7).translate(hand[0], hand[1] + 0.25, hand[2]))
    }
  }
  for (let k = 0; k < 13; k++) {
    const a = ((k / 12) * 2 - 1) * 2.0
    list.push(new THREE.ConeGeometry(0.13, k % 2 ? 1.1 : 1.8, 8).translate(0, k % 2 ? 1.95 : 2.3, 0).rotateX(a).translate(-0.25, 9.2, 0))
  }
  list.push(new THREE.TorusGeometry(1.35, 0.09, 8, 48).rotateY(Math.PI / 2).translate(-0.25, 9.2, 0))
  return part(mergeGeometries(list), 2)
}

// ─── Otras figuras de los seres dorados ───────────────────────────────────
const V = (p) => new THREE.Vector3(...p)
/** Pluma u hoja: un huso chato que nace en `base` y apunta a `tip`; `face` es hacia dónde muestra la cara. */
export function blade(base, tip, wide, thin = 0.16, face) {
  const dir = V(tip).sub(V(base)), long = dir.length()
  const geo = new THREE.SphereGeometry(1, 8, 8).scale(wide, long / 2, wide * thin).translate(0, long / 2, 0)
  // La cara ancha queda mirando hacia arriba, salvo que la pluma misma suba.
  const y = dir.normalize(), up = face ? V(face) : Math.abs(y.y) > 0.8 ? V([1, 0, 0]) : V([0, 1, 0])
  const x = new THREE.Vector3().crossVectors(y, up).normalize(), z = new THREE.Vector3().crossVectors(x, y)
  return geo.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z)).translate(...base)
}
export const tube = (points, r, along = 40, around = 8) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(V)), along, r, around)
export const dot = (at, r, s = [1, 1, 1]) => new THREE.SphereGeometry(r, 18, 14).scale(...s).translate(...at)
export const mirror = (fn) => [-1, 1].flatMap(fn)
/** Marca qué vértices son de ala: el shader los pliega y los bate. */
export function winged(body, wings) {
  const mark = (geo, k) => {
    geo.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(k), 1))
    return geo
  }
  return mergeGeometries([...body.map((g) => mark(g, 0)), ...wings.map((g) => mark(g, 1))])
}

/** Doctorcito: gente pequeña y fuerte, con corona y falda de hojas y un atado de hojas en la mano. */
export function littleDoctorGeometry() {
  const gold = [
    lathe([[0.05, 0.6], [1.5, 0.7], [1.75, 1.6], [1.45, 2.9], [1.75, 4.1], [1.55, 4.9], [0.6, 5.4], [0.05, 5.5]], 28),
    dot([0.1, 6.7, 0], 1.5, [0.95, 1, 1]),
    ...mirror((s) => [
      ...limb([0, 0.9, s * 0.7], [0.1, 0.2, s * 0.75], 0.55, 0.6),
      ...limb([0, 4.5, s * 1.5], [1.1, 4.6 + s * 0.5, s * 2.8], 0.42, 0.34),
      ...limb([1.1, 4.6 + s * 0.5, s * 2.8], [2.3, 5.8 + s * 0.8, s * 2.5], 0.34, 0.26),
    ]),
    new THREE.TorusGeometry(1.5, 0.16, 8, 36).rotateX(Math.PI / 2).translate(0.1, 7.2, 0),
  ]
  const leaves = []
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a)
    leaves.push(blade([c * 1.45, 7.2, z * 1.45], [c * 2.3, 9.6 - c * 0.7, z * 2.3], 0.42))
    leaves.push(blade([c * 1.4, 2.6, z * 1.4], [c * 2.4, 0.6, z * 2.4], 0.5))
  }
  for (let k = -3; k <= 3; k++) leaves.push(blade([2.3, 6.5, 2.5], [3.1 + 0.2 * Math.cos(k), 8.9, 2.5 + k * 0.42], 0.3))
  return mergeGeometries([part(mergeGeometries(gold), 2), part(mergeGeometries(leaves), 4)])
}

/** Carruaje solar: un cuenco con dosel, dos serpientes de proa y su conductor. Las ruedas van aparte. */
export const WHEEL = { r: 2.1, at: [[2.9, 2.6], [2.9, -2.6], [-2.9, 2.6], [-2.9, -2.6]] }
export function carriageGeometry() {
  const list = [
    new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(4.8, 1.9, 2.1).translate(0, 4.3, 0),
    new THREE.TorusGeometry(1, 0.05, 8, 56).rotateX(Math.PI / 2).scale(4.8, 5, 2.1).translate(0, 4.3, 0),
    lathe([[0.05, 12.2], [0.3, 11.6], [0.5, 11.2], [2.0, 10.6], [3.0, 9.7], [3.3, 9.2], [3.0, 9.25], [0.05, 9.9]], 36),
    new THREE.TorusGeometry(2.5, 0.16, 8, 56).rotateY(Math.PI / 2).translate(-4.4, 8.2, 0),
    ...mirror((s) => [
      ...limb([1.9, 4.2, s * 1.6], [1.9, 9.4, s * 1.9], 0.13), ...limb([-1.9, 4.2, s * 1.6], [-1.9, 9.4, s * 1.9], 0.13),
      ...limb([2.9, 2.1, 0], [2.9, 2.1, s * 2.6], 0.2), ...limb([-2.9, 2.1, 0], [-2.9, 2.1, s * 2.6], 0.2),
      tube([[3.8, 3.4, s * 0.7], [5.8, 2.9, s * 1.1], [7.2, 4.4, s * 1.2], [6.6, 6.3, s * 1.1], [7.6, 7.6, s * 1.0], [8.7, 7.2, s * 0.95]], 0.36, 48, 10),
      dot([8.9, 7.15, s * 0.95], 0.62, [1.5, 0.8, 0.9]),
      blade([8.4, 7.6, s * 0.95], [7.2, 9.0, s * 1.3], 0.35), blade([8.2, 7.5, s * 0.95], [6.8, 8.1, s * 1.8], 0.3),
    ]),
  ]
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, long = k % 2 ? 1.1 : 1.9
    list.push(new THREE.ConeGeometry(0.22, long, 8).translate(0, 2.6 + long / 2, 0).rotateX(a).translate(-4.4, 8.2, 0))
  }
  const driver = goldenGeometry().scale(0.56, 0.56, 0.56).translate(0.2, 3.4, 0)
  return mergeGeometries([part(mergeGeometries(list), 2), driver])
}
export function wheelGeometry() {
  const { r } = WHEEL
  const list = [new THREE.TorusGeometry(r, 0.2, 10, 48), new THREE.TorusGeometry(r * 0.62, 0.09, 8, 40), dot([0, 0, 0], 0.5, [1, 1, 0.8])]
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    list.push(new THREE.CylinderGeometry(0.07, 0.13, r, 6).translate(0, r / 2, 0).rotateZ(a))
  }
  return part(mergeGeometries(list), 2)
}

/** Fénix: envergadura de casi veinte unidades y una cola de plumas con ojos. */
export function phoenixGeometry() {
  const body = [
    part(dot([0, 0, 0], 1, [2.7, 1.35, 1.25]), 3),
    part(tube([[1.8, 0.5, 0], [3.1, 1.3, 0], [3.5, 2.6, 0], [4.5, 3.3, 0]], 0.55, 30, 12), 3),
    part(dot([4.8, 3.4, 0], 0.72, [1.25, 1, 0.9]), 2),
    part(new THREE.ConeGeometry(0.26, 1.3, 10).rotateZ(-Math.PI / 2 - 0.25).translate(6.1, 3.2, 0), 2),
    ...mirror((s) => [part(dot([5.05, 3.6, s * 0.5], 0.2), 5)]),
  ]
  for (let k = 0; k < 5; k++) body.push(part(blade([4.5, 3.9, 0], [3.4 - k * 0.42, 6.2 - k * 0.5, (k - 2) * 0.75], 0.17), 2))
  for (let k = -4; k <= 4; k++) {
    const long = 11.5 - Math.abs(k) * 0.9, z = k * 1.15, y = -2.4 - 0.5 * Math.cos(k)
    body.push(part(blade([-2.2, 0, k * 0.16], [-2.2 - long, y, z], 0.42), k % 2 ? 2 : 3))
    body.push(part(dot([-1.9 - long, y - 0.02, z], 0.85, [1.25, 0.25, 0.8]), 0))
  }
  const wings = mirror((s) => {
    const list = [part(tube([[1.0, 0.5, s * 0.8], [1.9, 0.9, s * 3.4], [1.3, 0.9, s * 6.2], [-0.4, 0.7, s * 9.2]], 0.32, 30, 8), 2)]
    for (let k = 0; k < 17; k++) {
      const u = k / 16, z = 0.9 + u * 8.1, x = 1.0 + 1.3 * Math.sin(u * 2.4) - u * u * 1.7
      const long = 3.6 + 2.6 * Math.sin(u * 2.2)
      list.push(part(blade([x, 0.65, s * z], [x - long * (1 - u * 0.45), 0.2, s * (z + u * long * 0.75)], 0.42), 2))
      if (k % 2) list.push(part(blade([x, 0.95, s * z], [x - long * 0.5, 0.75, s * (z + u * long * 0.3)], 0.4), 3))
    }
    return list
  })
  return winged(body, wings)
}

/** Abeja deidad: ojos facetados, corona de rayos y cuatro alas de encaje. */
export function goldenBeeGeometry() {
  const body = [
    part(dot([0.2, 0, 0], 1.9, [1.05, 1, 1]), 2),
    part(dot([2.7, 0.3, 0], 1.25, [0.9, 1, 1.15]), 2),
    part(new THREE.SphereGeometry(1, 28, 22).rotateZ(Math.PI / 2).scale(3.5, 2.1, 2.0).rotateZ(0.28).translate(-4.0, -1.0, 0), 3),
    part(new THREE.ConeGeometry(0.28, 1.7, 10).rotateZ(Math.PI / 2 + 0.35).translate(-7.7, -2.2, 0), 2),
    part(new THREE.TorusGeometry(1.7, 0.11, 8, 44).rotateY(Math.PI / 2).translate(2.0, 1.4, 0), 2),
  ]
  for (let k = 0; k < 11; k++) {
    const a = ((k / 10) * 2 - 1) * 1.5, long = k % 2 ? 1.0 : 1.8
    body.push(part(new THREE.ConeGeometry(0.15, long, 8).translate(0, 1.8 + long / 2, 0).rotateX(a).translate(2.0, 1.4, 0), 2))
  }
  body.push(...mirror((s) => [
    part(dot([3.1, 0.6, s * 0.95], 0.8, [0.8, 1.15, 0.7]), 0),
    part(tube([[3.6, 1.1, s * 0.35], [4.5, 2.3, s * 0.7], [5.7, 2.3, s * 1.1]], 0.1, 16, 6), 2),
    ...[0, 1, 2].map((k) => part(tube([[1.2 - k * 1.1, -1.3, s * 0.9], [1.8 - k * 1.5, -1.9, s * 2.4], [1.6 - k * 1.7, -4.2, s * 2.6], [2.1 - k * 1.8, -4.9, s * 2.5]], 0.17, 18, 6), 2)),
  ]))
  const wings = mirror((s) => [[0.9, 6.2, 1.5, 0.25], [-0.9, 4.4, 1.15, -0.25]].flatMap(([x, long, wide, sweep]) => {
    const tip = [x - 1.2 + sweep * 3, 2.9, s * (1.2 + long)]
    const list = [part(tube([[x, 1.6, s * 0.9], [x + 0.5, 2.5, s * (1 + long * 0.5)], tip], 0.13, 20, 6), 2)]
    // Encaje: anillos sobre la membrana, en vez de una lámina entera.
    for (let k = 0; k < 5; k++) {
      const u = (k + 0.7) / 5.4
      list.push(part(new THREE.TorusGeometry(wide * (0.35 + 0.5 * Math.sin(u * 2.7)), 0.09, 6, 22).rotateX(Math.PI / 2 - s * 0.2)
        .translate(x - 0.7 * u - wide * 0.45, 1.7 + u * 1.1, s * (0.9 + long * u)), 2))
    }
    return list
  }))
  return winged(body, wings)
}

/** El pajarito blanco de cuello rojo que se come los bichos. */
export function birdGeometry() {
  const body = [
    part(dot([0, 0, 0], 0.55, [1.5, 0.9, 0.9]), 5), part(dot([0.75, 0.32, 0], 0.36), 5), part(dot([0.52, 0.18, 0], 0.36, [0.6, 1, 1]), 6),
    part(new THREE.ConeGeometry(0.11, 0.6, 8).rotateZ(-Math.PI / 2).translate(1.3, 0.3, 0), 2),
    ...[-1, 0, 1].map((k) => part(blade([-0.7, 0, 0], [-2.1, 0.1, k * 0.45], 0.16), 5)),
  ]
  const wings = mirror((s) => [0, 1, 2, 3].map((k) => part(blade([0.35 - k * 0.12, 0.2, s * 0.35], [-0.1 - k * 0.42, 0.25, s * (2.3 - k * 0.35)], 0.24), 5)))
  return winged(body, wings)
}

// ─── Lo que sale en la purga ──────────────────────────────────────────────
export const phlegmGeometry = () => mergeGeometries([
  new THREE.IcosahedronGeometry(0.95, 4), new THREE.IcosahedronGeometry(0.5, 3).translate(-1.0, -0.1, 0.3), new THREE.IcosahedronGeometry(0.3, 2).translate(-1.7, -0.2, -0.1),
])
/** Virote: el dardo de la brujería, con púas hacia atrás. */
export function dartGeometry() {
  const list = [new THREE.ConeGeometry(0.2, 3.4, 8).rotateZ(-Math.PI / 2).translate(0.6, 0, 0)]
  for (let k = 0; k < 9; k++) {
    const a = k * 2.1, x = 1.2 - k * 0.3
    list.push(new THREE.ConeGeometry(0.08, 0.95, 5).rotateZ(0.95).translate(x, 0.32, 0).rotateX(a))
  }
  return mergeGeometries(list)
}
/** Bicho: un ciempiés de cuentas. */
export function verminGeometry() {
  const list = []
  for (let k = 0; k < 9; k++) list.push(new THREE.SphereGeometry(0.44 - Math.abs(k - 3) * 0.035, 12, 9).translate(1.5 - k * 0.48, 0, 0))
  for (let k = 0; k < 8; k++) {
    for (const s of [-1, 1]) {
      const x = 1.2 - k * 0.45
      list.push(...limb([x, 0, s * 0.3], [x - 0.1, 0.35, s * 0.95], 0.07, 0.05), ...limb([x - 0.1, 0.35, s * 0.95], [x - 0.3, -0.5, s * 1.35], 0.05, 0.02))
    }
  }
  for (const s of [-1, 1]) list.push(...limb([1.8, 0.1, s * 0.15], [2.8, 0.5, s * 0.6], 0.06, 0.02))
  return mergeGeometries(list)
}

// ─── Lianas ───────────────────────────────────────────────────────────────
/** Dos tallos que se enroscan entre sí, como la ayahuasca, con hojas de a pares. */
export function lianaGeometry({ height, radius, turns, thick, leaves, along }) {
  const list = []
  const at = (u, k) => {
    const a = u * turns * Math.PI * 2 + k * Math.PI
    return [Math.cos(a) * radius, u * height, Math.sin(a) * radius]
  }
  for (const k of [0, 1]) list.push(tube(Array.from({ length: turns * 8 + 1 }, (_, i) => at(i / (turns * 8), k)), thick, along, 5))
  for (let i = 0; i < leaves; i++) {
    const p = at((i + 0.5) / leaves, i % 2), a = Math.atan2(p[2], p[0]), long = thick * 5
    for (const s of [-1, 1]) {
      const b = a + s * 0.9
      list.push(blade(p, [p[0] + Math.cos(b) * long, p[1] + long * 0.35, p[2] + Math.sin(b) * long], thick * 1.5))
    }
  }
  return part(mergeGeometries(list), 4)
}

/** El paciente, acostado a lo largo de x y con los brazos sueltos. */
export function patientGeometry() {
  return mergeGeometries([
    new THREE.SphereGeometry(0.62, 22, 16).scale(1.2, 1, 0.9).translate(3.7, 0.1, 0),
    ...limb([2.9, 0, 0], [3.3, 0.05, 0], 0.28),
    ...limb([2.3, 0, 0], [0.2, -0.05, 0], 0.72, 0.58),
    ...[-1, 1].flatMap((s) => [
      ...limb([2.4, 0, s * 0.75], [1.0, -0.5, s * 1.35], 0.27, 0.22), ...limb([1.0, -0.5, s * 1.35], [-0.2, -1.05, s * 1.45], 0.22, 0.15),
      ...limb([0.1, -0.05, s * 0.36], [-2.0, 0.05, s * 0.5], 0.4, 0.29), ...limb([-2.0, 0.05, s * 0.5], [-4.1, -0.35, s * 0.55], 0.29, 0.17),
    ]),
  ])
}

export function bedGeometry(y) {
  return mergeGeometries([
    part(new THREE.BoxGeometry(9.6, 0.5, 3.4).translate(0, y, 0), 0),
    part(new THREE.CylinderGeometry(0.55, 1.6, y, 24).translate(0, y / 2, 0), 1),
    ...[-1, 1].map((s) => part(new THREE.TorusGeometry(1.5, 0.16, 8, 36, Math.PI).rotateY(Math.PI / 2).translate(s * 4.8, y, 0), 1)),
  ])
}

/** Bóveda y muro en un solo perfil; `uv.y` va de 0 en el piso a 1 en la clave. */
export function vaultGeometry({ radius, wall, height }) {
  const points = [[radius, 0], [radius, wall * 0.5]]
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 0.5
    points.push([Math.max(0.02, Math.cos(a) * radius), wall + Math.sin(a) * (height - wall)])
  }
  const geo = lathe(points, 128)
  // LatheGeometry reparte uv.y por punto y no por largo: se rehace por largo.
  let long = 0
  const at = points.map(([r, y], i) => (long += i ? Math.hypot(r - points[i - 1][0], y - points[i - 1][1]) : 0))
  const { uv } = geo.attributes
  for (let i = 0; i < uv.count; i++) uv.setY(i, at[i % points.length] / long)
  return geo
}
