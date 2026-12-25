// Siluetas de los habitantes de la POZA, como geometría cruda: caras y líneas
// en coordenadas locales (frente = +z, arriba = +y). Puro: sin three/DOM.
// Sin azar por cuadro: cada forma se construye una vez y no tiembla.

const TAU = Math.PI * 2

function shape() {
  const tris = [], lines = []
  const bucket = (list, color) => {
    let p = list.find((q) => q.color === color)
    if (!p) { p = { color, pos: [] }; list.push(p) }
    return p.pos
  }
  return {
    tris, lines,
    tri(color, a, b, c) { bucket(tris, color).push(...a, ...b, ...c) },
    line(color, ...pts) {
      const pos = bucket(lines, color)
      for (let i = 1; i < pts.length; i++) pos.push(...pts[i - 1], ...pts[i])
    },
  }
}

/** Cuerpo de revolución aplanado a lo largo de z: `secs` = [z, semiancho, semialto, y]. */
function loft(s, color, secs, n = 10) {
  const ring = ([z, w, h, y = 0]) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU
    return [Math.cos(a) * w, y + Math.sin(a) * h, z]
  })
  for (let k = 1; k < secs.length; k++) {
    const A = ring(secs[k - 1]), B = ring(secs[k])
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      s.tri(color, A[i], B[i], A[j])
      s.tri(color, A[j], B[i], B[j])
    }
  }
}

/** Estrella de sol (Heliaster): disco ancho y unos treinta brazos cortos. */
export function sunStar() {
  const s = shape()
  const ARMS = 30, DISC = 1.15
  const top = [0, 0.55, 0]
  for (let i = 0; i < ARMS; i++) {
    const a = (i / ARMS) * TAU, half = (TAU / ARMS) * 0.46
    const len = 2.4 + 0.15 * Math.sin(i * 7.3)         // brazos algo desparejos
    const bend = 0.1 * Math.sin(i * 3.1)
    const at = (ang, r, y) => [Math.cos(ang) * r, y, Math.sin(ang) * r]
    const l = at(a - half, DISC, 0.28), r = at(a + half, DISC, 0.28)
    const ridge = at(a, DISC, 0.45), tip = at(a + bend, len, 0.06)
    const color = i % 2 ? 0xc9561f : 0xe2742a
    s.tri(color, l, tip, ridge)
    s.tri(color, ridge, tip, r)
    s.tri(0x8e3512, top, l, ridge)
    s.tri(0x8e3512, top, ridge, r)
    // Hilera de espinas claras a lo largo del brazo.
    s.line(0xffd9a0, ridge, at(a + bend * 0.6, DISC + (len - DISC) * 0.55, 0.3), tip)
  }
  return s
}

/** Pez de poza: huso comprimido, aleta dorsal y cola en horquilla. */
export function fish() {
  const s = shape()
  loft(s, 0x7fb6b0, [
    [-0.9, 0.04, 0.09], [-0.45, 0.13, 0.26], [0.2, 0.22, 0.42],
    [0.8, 0.18, 0.32], [1.15, 0.08, 0.13], [1.32, 0.001, 0.001],
  ])
  const base = [0, 0, -0.85]
  s.tri(0xb8d9c8, base, [0, 0.46, -1.45], [0, 0.02, -1.15])
  s.tri(0xb8d9c8, base, [0, 0.02, -1.15], [0, -0.46, -1.45])
  s.tri(0x9ab08c, [0, 0.38, 0.45], [0, 0.66, -0.05], [0, 0.26, -0.4])
  s.line(0xe6fff6, [0, 0.02, 1.3], [0, 0.42, 0.2], [0, 0.66, -0.05], [0, 0.22, -0.45],
    [0, 0.09, -0.85], [0, 0.46, -1.45], [0, 0.02, -1.15], [0, -0.46, -1.45],
    [0, -0.09, -0.85], [0, -0.4, 0.2], [0, 0.02, 1.3])
  for (const x of [-0.16, 0.16]) s.line(0x10202a, [x, 0.08, 0.98], [x, 0.14, 1.04])   // ojos
  for (const x of [-1, 1]) s.line(0xb8d9c8, [0.2 * x, -0.1, 0.45], [0.55 * x, -0.28, 0.05])
  return s
}

/** Jaiba: caparazón ancho, cuatro pares de patas y dos pinzas al frente. */
export function crab() {
  const s = shape()
  const rim = [[0, 0.6], [0.6, 0.55], [1.0, 0.1], [0.65, -0.45], [-0.65, -0.45], [-1.0, 0.1], [-0.6, 0.55]]
    .map(([x, z]) => [x, 0.3, z])
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length]
    s.tri(0x8c4a2b, [0, 0.58, 0], a, b)
    s.line(0xe8a070, a, b)
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const z = 0.25 - k * 0.24
      s.line(0xd98255, [0.75 * side, 0.3, z], [1.45 * side, 0.55, z - 0.12 - k * 0.1],
        [1.75 * side, -0.25, z - 0.28 - k * 0.14])
    }
    const elbow = [1.0 * side, 0.3, 0.85], wrist = [0.65 * side, 0.3, 1.25]
    s.line(0xd98255, [0.6 * side, 0.3, 0.5], elbow, wrist)
    const tipIn = [0.2 * side, 0.34, 1.55], tipOut = [0.62 * side, 0.34, 1.75]
    s.tri(0xc4673c, wrist, tipOut, [0.82 * side, 0.3, 1.3])
    s.tri(0xc4673c, wrist, [0.5 * side, 0.3, 1.42], tipIn)
    s.line(0xffd0a8, wrist, tipIn)
    s.line(0xffd0a8, wrist, tipOut)
    s.line(0xfff0d0, [0.18 * side, 0.42, 0.58], [0.24 * side, 0.66, 0.7])     // ojos pedunculados
  }
  return s
}

/** Erizo: caparazón redondo erizado de púas. */
export function urchin() {
  const s = shape()
  const R = 0.62, cy = 0.45
  loft(s, 0x3a1650, [
    [-R, 0.001, 0.001, cy], [-R * 0.7, R * 0.71, R * 0.6, cy], [0, R, R * 0.8, cy],
    [R * 0.7, R * 0.71, R * 0.6, cy], [R, 0.001, 0.001, cy],
  ], 12)
  const N = 110, golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 1.35              // casi nada hacia abajo: está apoyado
    const h = Math.sqrt(Math.max(0, 1 - y * y))
    const d = [Math.cos(i * golden) * h, y, Math.sin(i * golden) * h]
    const len = 1.55 + 0.35 * Math.sin(i * 5.7)
    s.line(i % 4 ? 0x8a3fb0 : 0xc78be0,
      [d[0] * R, cy + d[1] * R * 0.8, d[2] * R], [d[0] * len, cy + d[1] * len * 0.85, d[2] * len])
  }
  return s
}

/** Caracol (y loco): concha enrollada sobre un pie que se arrastra. */
export function snail() {
  const s = shape()
  loft(s, 0x8a7a66, [
    [-0.9, 0.05, 0.05, 0.05], [-0.4, 0.5, 0.14, 0.12], [0.5, 0.42, 0.14, 0.12], [0.95, 0.2, 0.09, 0.1],
  ])
  loft(s, 0x2e2430, [
    [-1.05, 0.02, 0.02, 0.55], [-0.75, 0.42, 0.36, 0.6], [-0.3, 0.68, 0.6, 0.72],
    [0.15, 0.55, 0.45, 0.58], [0.45, 0.25, 0.2, 0.38],
  ], 14)
  const spiral = []
  for (let i = 0; i <= 70; i++) {
    const t = i / 70, a = t * TAU * 2.6, r = 0.62 * (1 - t)
    spiral.push([0.7 - t * 0.25, 0.72 + Math.sin(a) * r, -0.3 + Math.cos(a) * r])
  }
  for (const side of [1, -1]) s.line(0xd9c7a8, ...spiral.map(([x, y, z]) => [x * side, y, z]))
  for (const side of [-1, 1]) s.line(0xc8b090, [0.14 * side, 0.18, 0.9], [0.3 * side, 0.42, 1.3])  // antenas
  return s
}

/** Chungungo: nutria de mar, cuerpo largo, patas cortas y cola gruesa que se afina. */
export function otter() {
  const s = shape()
  loft(s, 0x4a3426, [
    [-1.3, 0.22, 0.2], [-0.8, 0.45, 0.4], [0.2, 0.48, 0.44], [1.0, 0.34, 0.32],
    [1.35, 0.38, 0.34, 0.08], [1.75, 0.34, 0.3, 0.1], [2.1, 0.14, 0.12, 0.04],
  ], 12)
  loft(s, 0x39281d, [[-3.4, 0.01, 0.01], [-2.4, 0.11, 0.1], [-1.3, 0.22, 0.2]], 8)
  for (const x of [-1, 1]) {
    s.tri(0x39281d, [0.22 * x, 0.32, 1.5], [0.34 * x, 0.58, 1.45], [0.36 * x, 0.3, 1.66])
    s.line(0x8a6a50, [0.3 * x, -0.25, 0.75], [0.55 * x, -0.6, 0.95], [0.62 * x, -0.6, 1.2])
    s.line(0x8a6a50, [0.3 * x, -0.25, -0.85], [0.6 * x, -0.55, -1.15], [0.7 * x, -0.55, -1.5])
    s.line(0xe8d8c0, [0.16 * x, 0.06, 2.0], [0.55 * x, 0.02, 2.2])     // bigotes
    s.line(0x101010, [0.19 * x, 0.24, 1.86], [0.19 * x, 0.28, 1.92])   // ojos
  }
  s.line(0xb89a78, [0, -0.32, 1.9], [0, -0.45, 1.0], [0, -0.45, 0.1])   // garganta clara
  s.line(0x9a7a5c, [0, 0.14, 2.1], [0, 0.45, 1.35], [0, 0.32, 1.0], [0, 0.46, 0.1],
    [0, 0.42, -0.8], [0, 0.22, -1.3], [0, 0.11, -2.4], [0, 0, -3.4])     // lomo
  return s
}

/** Qué silueta le toca a un individuo según su clase de slot y su nombre. */
export function shapeFor(role, name) {
  if (role === 'fish') return fish
  if (name === 'loco' || name === 'caracol negro') return snail
  if (role === 'predator') return sunStar
  return name === 'erizo' ? urchin : crab
}

/** Guiñada y cabeceo (Euler 'YXZ') para que +z apunte según la velocidad. */
export function heading(vx, vy, vz) {
  return { yaw: Math.atan2(vx, vz), pitch: -Math.atan2(vy, Math.hypot(vx, vz)) }
}
