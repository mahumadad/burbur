import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Las formas del mundo MUSGO, armadas por código. Los bichos miran hacia +x y
// pisan en y = 0; cada vértice trae su color y, si es de una pata, de dónde sale.

const TAU = Math.PI * 2
const attr = (list, n) => new THREE.Float32BufferAttribute(list, n)

/** Una pieza pintada. `leg`: [fase, tipo] y `hip`, el punto del que cuelga. */
function piece(geo, color, { hip = [0, 0, 0], leg = null, reach = 1 } = {}) {
  geo.deleteAttribute('uv')
  const pos = geo.attributes.position
  const col = [], hips = [], legs = []
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    col.push(...(typeof color === 'function' ? color(...p) : color))
    hips.push(...hip)
    const d = Math.hypot(p[0] - hip[0], p[1] - hip[1], p[2] - hip[2])
    legs.push(leg ? leg[0] : 0, leg ? Math.min(1, d / reach) : 0, leg ? leg[1] ?? 1 : 0)
  }
  geo.setAttribute('color', attr(col, 3))
  geo.setAttribute('aHip', attr(hips, 3))
  geo.setAttribute('aLeg', attr(legs, 3))
  return geo
}
function join(parts) {
  const out = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return out
}
const ball = (at, r, nu = 14, nv = 10) => {
  const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r]
  return new THREE.SphereGeometry(1, nu, nv).scale(rx, ry, rz).translate(...at)
}
/** Un cono truncado entre dos puntos. */
function limb(a, b, ra, rb, sides = 6) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b)
  const dir = to.clone().sub(from)
  const geo = new THREE.CylinderGeometry(rb, ra, dir.length(), sides, 3)
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()))
  return geo.translate(...from.add(to).multiplyScalar(0.5).toArray())
}
/** Esfera estirada a lo largo de x y torneada con `radius(u)`, u en -1..1. */
function torso(half, radius, nu = 24, nv = 34) {
  const geo = new THREE.SphereGeometry(1, nu, nv).rotateZ(-Math.PI / 2)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), side = Math.hypot(p.getY(i), p.getZ(i)) || 1
    const r = radius(u)
    p.setXYZ(i, u * half, (p.getY(i) / side) * (side > 1e-4 ? r : 0), (p.getZ(i) / side) * (side > 1e-4 ? r : 0))
  }
  geo.computeVertexNormals()
  return geo
}

// ─── Musgo ─────────────────────────────────────────────────────────────────
/** Un tallito con hojas en espiral. x: ancho, y: avance por la hoja, z: pliegue. */
export function shootGeometry(leaves = 19) {
  const pos = [], leaf = [], index = []
  const push = (p, l) => { pos.push(...p); leaf.push(...l); return pos.length / 3 - 1 }
  for (let k = 0; k < leaves; k++) {
    // Más apretadas hacia la punta.
    const h = 0.14 + 0.86 * Math.pow(k / (leaves - 1), 0.8)
    const l = [h, k * 2.39996, 1]
    const base = push([0, 0, 0], l)
    const left = push([-0.15, 0.36, 0.05], l), mid = push([0, 0.42, -0.03], l), right = push([0.15, 0.36, 0.05], l)
    const tip = push([0, 1, 0], l)
    index.push(base, mid, left, base, right, mid, left, mid, tip, mid, right, tip)
  }
  const rings = 3, sides = 3
  const first = pos.length / 3
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * TAU, r = 0.05 - j * 0.012
      push([Math.cos(a) * r, 0, Math.sin(a) * r], [j / (rings - 1), 0, 0])
    }
  }
  for (let j = 0; j + 1 < rings; j++) {
    for (let i = 0; i < sides; i++) {
      const a = first + j * sides + i, b = first + j * sides + ((i + 1) % sides)
      index.push(a, a + sides, b, b, a + sides, b + sides)
    }
  }
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', attr(pos, 3))
  geo.setAttribute('aLeaf', attr(leaf, 3))
  geo.setIndex(index)
  return geo
}

/** Copia una geometría como base de instancias con atributos propios. */
export function instanced(geo) {
  const out = new THREE.InstancedBufferGeometry()
  for (const name of Object.keys(geo.attributes)) out.setAttribute(name, geo.attributes[name])
  out.setIndex(geo.index)
  return out
}

// ─── Helecho ───────────────────────────────────────────────────────────────
/** Tubo del raquis: y avanza de 0 a 1 y la escena lo curva con los puntos. */
export function rachisGeometry() {
  return instanced(new THREE.CylinderGeometry(1, 1, 1, 7, 90, true).translate(0, 0.5, 0))
}
/** Una hojuela partida en lóbulos. x: a lo largo, z: a lo ancho (-1..1), y: posición dentro del lóbulo. */
export function pinnaGeometry(lobes = 13) {
  const pos = [], index = []
  const put = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1 }
  const wide = (x) => Math.pow(Math.sin(Math.PI * Math.min(1, x * 0.88 + 0.12)), 0.75)
  for (const s of [-1, 1]) {
    for (let k = 0; k < lobes; k++) {
      const a = k / lobes, b = (k + 1) / lobes, m = (a + b) / 2
      const lean = 0.055 // los lóbulos apuntan hacia la punta
      const w = wide(m)
      const i0 = put(a, 0, 0), i1 = put(b, 1, 0)
      const i2 = put(a + lean * 0.5, 0.08, s * w * 0.62), i3 = put(b + lean * 0.35, 0.92, s * w * 0.62)
      const i4 = put(m + lean, 0.5, s * w)
      index.push(i0, i1, i3, i0, i3, i2, i2, i3, i4)
    }
  }
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', attr(pos, 3))
  geo.setIndex(index)
  return geo
}
/** Esporangio: copa abajo y, arriba, la mitad que se dobla con el anillo al lomo. */
export function sporangiumGeometry() {
  const parts = []
  const add = (geo, color, lid) => {
    geo.deleteAttribute('uv')
    const n = geo.attributes.position.count
    geo.setAttribute('color', attr(Array.from({ length: n }, () => color).flat(), 3))
    geo.setAttribute('aLid', attr(new Array(n).fill(lid), 1))
    parts.push(geo)
  }
  add(new THREE.SphereGeometry(1, 8, 4, 0, TAU, Math.PI / 2, Math.PI / 2), [0.80, 0.52, 0.16], 0)
  add(new THREE.SphereGeometry(1, 8, 4, 0, TAU, 0, Math.PI / 2), [0.92, 0.64, 0.22], 1)
  add(new THREE.TorusGeometry(1.02, 0.17, 5, 10, Math.PI), [0.42, 0.18, 0.05], 1)
  add(new THREE.SphereGeometry(0.6, 6, 4).translate(0, 0.05, 0), [1.0, 0.86, 0.42], 0)
  return instanced(join(parts))
}

// ─── Esporofito ────────────────────────────────────────────────────────────
export function sporophyteGeometry() {
  const parts = []
  const add = (geo, part) => {
    geo.deleteAttribute('uv')
    geo.setAttribute('aPart', attr(new Array(geo.attributes.position.count).fill(part), 1))
    parts.push(geo)
  }
  const urn = (list, n = 12) => new THREE.LatheGeometry(list.map(([r, y]) => new THREE.Vector2(r, y)), n)
  add(new THREE.CylinderGeometry(1, 1, 1, 5, 10, true).translate(0, 0.5, 0), 0)
  add(urn([[0.02, -0.05], [0.16, 0.02], [0.30, 0.25], [0.46, 0.65], [0.50, 1.0], [0.44, 1.35], [0.36, 1.52], [0.40, 1.6], [0.34, 1.6], [0.28, 1.4], [0.01, 1.3]]), 1)
  // La tapa, con su pico.
  add(urn([[0.42, 1.6], [0.38, 1.72], [0.24, 1.88], [0.09, 2.06], [0.03, 2.35], [0.001, 2.4]]), 2)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU
    add(new THREE.ConeGeometry(0.075, 0.5, 3).translate(0.33, 1.78, 0).rotateY(a), 3)
  }
  return instanced(join(parts))
}

/** Gota posada, de radio 1: casquete con una falda fina de menisco. */
export function poolGeometry() {
  const line = [[1.07, 0], [1.03, 0.02], [1.0, 0.05]]
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * (Math.PI / 2)
    line.push([Math.max(0.0001, Math.cos(a) * 0.985), 0.09 + Math.sin(a) * 0.56])
  }
  return new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), 48)
}

/** Liquen copa (Cladonia): un trompo hueco sobre un pie. */
export function cupGeometry() {
  const line = [[0.16, 0], [0.11, 0.5], [0.12, 1.1], [0.2, 1.6], [0.42, 2.0], [0.62, 2.25], [0.60, 2.32], [0.40, 2.08], [0.12, 1.8], [0.001, 1.72]]
  const geo = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), 16)
  return piece(geo, (x, y) => {
    const k = 0.72 + 0.28 * Math.min(1, y / 2)
    return y > 2.2 ? [0.72, 0.42, 0.28] : [0.80 * k, 0.95 * k, 0.80 * k]
  })
}

// ─── Bichos ────────────────────────────────────────────────────────────────
export function bearGeometry() {
  const cream = (x, y, z) => {
    // El vientre deja ver la comida verde; el lomo es más claro.
    const gut = Math.max(0, 1 - Math.hypot(x / 1.1, (y - 0.93) / 0.5, z / 0.6))
    const fold = 0.95 + 0.05 * Math.cos(x * 9.5)
    return [0.92 * fold - gut * 0.28, 0.82 * fold - gut * 0.06, 0.86 * fold - gut * 0.45]
  }
  const plump = (u) => 0.74 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 3.2)), 0.55)
    * (1 + 0.035 * Math.cos(u * 15.2)) * (u > 0.45 ? 1 - (u - 0.45) * 0.62 : 1)
  const parts = [piece(torso(1.62, plump).translate(0, 1.0, 0), cream)]
  // El hocico redondo y los dos ojitos.
  parts.push(piece(limb([1.38, 0.9, 0], [1.78, 0.8, 0], 0.27, 0.19, 12), [0.94, 0.76, 0.76]))
  parts.push(piece(ball([1.79, 0.8, 0], [0.05, 0.12, 0.12], 10, 6), [0.35, 0.16, 0.10]))
  for (const s of [-1, 1]) {
    parts.push(piece(ball([1.30, 1.2, 0.36 * s], 0.095, 8, 6), [0.04, 0.02, 0.03]))
    for (let k = 0; k < 4; k++) {
      const last = k === 3
      const hip = [[0.98, 0.18, -0.62, -1.28][k], 0.68, (last ? 0.3 : 0.46) * s]
      const foot = [hip[0] + (last ? -0.34 : 0.12), 0.1, (last ? 0.55 : 1.16) * s]
      const leg = [(k % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0) + k * 0.5, 1]
      const at = { hip, leg, reach: 0.9 }
      parts.push(piece(limb(hip, foot, 0.27, 0.17, 9), [0.86, 0.72, 0.70], at))
      parts.push(piece(ball(foot, 0.175, 9, 6), [0.90, 0.76, 0.74], at))
      for (const c of [-1, 0, 1]) {
        const claw = [foot[0] + (last ? -0.2 : 0.2), 0.0, foot[2] + c * 0.12 + 0.05 * s]
        parts.push(piece(limb([foot[0], 0.1, foot[2] + c * 0.08], claw, 0.045, 0.012, 4), [0.36, 0.20, 0.10], at))
      }
    }
  }
  return join(parts)
}

export function rotiferGeometry() {
  const line = [[0.001, 0], [0.07, 0.02], [0.06, 0.25], [0.10, 0.45], [0.27, 0.72], [0.36, 1.0], [0.33, 1.3], [0.22, 1.52], [0.20, 1.62], [0.27, 1.76], [0.001, 1.8]]
  const body = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), 14)
  const parts = [piece(body, (x, y) => (y > 0.6 && y < 1.3 ? [0.98, 0.66, 0.34] : [0.92, 0.94, 0.84]))]
  parts.push(piece(ball([0.18, 1.6, 0.07], 0.045, 6, 5), [0.75, 0.05, 0.05]))
  parts.push(piece(ball([0.18, 1.6, -0.07], 0.045, 6, 5), [0.75, 0.05, 0.05]))
  // La corona: dos ruedas de cilios.
  const hip = [0, 1.6, 0]
  for (const s of [-1, 1]) {
    const c = [0, 1.86, 0.27 * s]
    parts.push(piece(limb([0, 1.6, 0.08 * s], c, 0.1, 0.24, 10), [0.92, 0.94, 0.84]))
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * TAU
      const at = (r, y) => [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r]
      const cil = limb(at(0.22, 0), at(0.42, 0.13), 0.035, 0.014, 4)
      parts.push(piece(cil, [0.92, 1.0, 0.92], { hip, leg: [a * s, 2], reach: 0.55 }))
    }
  }
  return join(parts)
}

export function springtailGeometry() {
  const body = (u) => 0.40 * Math.pow(Math.max(0, 1 - u * u), 0.5) * (1 + 0.09 * Math.cos(u * 17)) * (0.9 - 0.18 * u)
  const slate = (x, y) => {
    const band = 0.72 + 0.28 * Math.cos(x * 13)
    const back = 0.6 + 0.5 * Math.max(0, y - 0.4)
    return [0.40 * band * back + 0.05, 0.44 * band * back + 0.06, 1.35 * band * back + 0.12]
  }
  const parts = [piece(torso(1.05, body, 16, 26).translate(-0.1, 0.56, 0), slate)]
  parts.push(piece(ball([1.02, 0.60, 0], [0.33, 0.30, 0.30], 14, 10), [0.60, 0.58, 0.90]))
  for (const s of [-1, 1]) {
    parts.push(piece(ball([1.15, 0.72, 0.2 * s], 0.075, 8, 6), [0.03, 0.02, 0.06]))
    // Antenas largas, en dos tramos.
    parts.push(piece(limb([1.24, 0.70, 0.12 * s], [1.62, 1.06, 0.38 * s], 0.05, 0.04, 5), [0.80, 0.72, 0.86]))
    parts.push(piece(limb([1.62, 1.06, 0.38 * s], [2.12, 1.02, 0.62 * s], 0.04, 0.015, 5), [0.92, 0.80, 0.72]))
    for (let k = 0; k < 3; k++) {
      const hip = [0.62 - k * 0.36, 0.42, 0.2 * s]
      const at = { hip, leg: [(k + (s > 0 ? 1 : 0)) % 2 ? Math.PI : 0, 1], reach: 0.7 }
      const knee = [hip[0] + 0.05 - k * 0.05, 0.36, 0.52 * s]
      parts.push(piece(limb(hip, knee, 0.06, 0.045, 5), [0.74, 0.66, 0.82], at))
      parts.push(piece(limb(knee, [knee[0] + 0.05 - k * 0.08, 0.0, 0.70 * s], 0.045, 0.018, 5), [0.86, 0.76, 0.80], at))
    }
    // La furca, plegada bajo el vientre hacia adelante.
    const hinge = [-0.86, 0.34, 0]
    const at = { hip: hinge, leg: [0, 2], reach: 1 }
    parts.push(piece(limb([-0.86, 0.32, 0.03 * s], [-0.42, 0.14, 0.09 * s], 0.07, 0.05, 5), [0.88, 0.80, 0.92], at))
    parts.push(piece(limb([-0.42, 0.14, 0.09 * s], [0.22, 0.10, 0.16 * s], 0.05, 0.015, 5), [0.95, 0.88, 0.96], at))
  }
  return join(parts)
}

export function miteGeometry(rand) {
  const red = (x, y, z) => {
    const fold = 0.80 + 0.2 * Math.cos(x * 7 + Math.abs(z) * 3) * Math.cos(z * 6)
    return [0.92 * fold, 0.10 * fold, 0.045 * fold]
  }
  const plump = (u) => 0.92 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.5) * (1 - 0.14 * u) * (1 + 0.04 * Math.cos(u * 9))
  const body = torso(1.3, plump, 26, 26).scale(1, 0.82, 1.06).translate(-0.15, 0.98, 0)
  const parts = [piece(body, red)]
  // El terciopelo: pelitos cortos por todo el lomo.
  const p = body.attributes.position, n = body.attributes.normal
  for (let k = 0; k < 420; k++) {
    const i = (rand() * p.count) | 0
    const a = [p.getX(i), p.getY(i), p.getZ(i)]
    if (a[1] < 0.5) continue
    const long = 0.13 + rand() * 0.1
    const b = [a[0] + n.getX(i) * long - 0.05, a[1] + n.getY(i) * long, a[2] + n.getZ(i) * long]
    parts.push(piece(limb(a, b, 0.03, 0.008, 3), (x, y, z) => {
      const tip = Math.hypot(x - a[0], y - a[1], z - a[2]) / long
      return [0.85 + 0.15 * tip, 0.10 + 0.42 * tip, 0.05 + 0.25 * tip]
    }))
  }
  parts.push(piece(ball([1.2, 0.74, 0], [0.34, 0.24, 0.26], 10, 8), [0.72, 0.09, 0.05]))
  for (const s of [-1, 1]) {
    parts.push(piece(ball([1.24, 0.95, 0.17 * s], 0.06, 8, 6), [0.03, 0.01, 0.01]))
    parts.push(piece(limb([1.42, 0.68, 0.14 * s], [1.72, 0.42, 0.18 * s], 0.08, 0.03, 5), [0.86, 0.22, 0.10]))
    for (let k = 0; k < 4; k++) {
      const hip = [0.86 - k * 0.42, 0.58, 0.5 * s]
      const a = [0.75, 0.28, -0.28, -0.75][k]
      const knee = [hip[0] + Math.sin(a) * 0.55, 0.86, hip[2] + Math.cos(a) * 0.62 * s]
      const foot = [hip[0] + Math.sin(a) * 1.15, 0.0, hip[2] + Math.cos(a) * 1.22 * s]
      const at = { hip, leg: [(k + (s > 0 ? 1 : 0)) % 2 ? Math.PI : 0, 1], reach: 1.4 }
      parts.push(piece(limb(hip, knee, 0.13, 0.10, 6), [0.80, 0.12, 0.06], at))
      parts.push(piece(limb(knee, foot, 0.10, 0.045, 6), [0.92, 0.26, 0.12], at))
    }
  }
  return join(parts)
}
