// COCHAYUYO (Durvillaea antarctica) como cintas continuas. Puro: sin three/DOM.
// Cada cinta sale de un disco de fijación, sube por el estipe y se abre en una
// correa. Cada sección tiene tres vértices (borde, nervadura, borde).
import { wallRadius } from './bowl.js'

export const KELP_SECTIONS = 16
const STRAPS = 5   // correas por mata

const STIPE = [0.10, 0.12, 0.045]
const OLIVE = [0.14, 0.19, 0.05]
const GOLD = [0.52, 0.40, 0.13]

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/**
 * @param {Array<{x:number,y:number,z:number}>} bases  dónde se fija cada mata
 */
export function createKelp(bases, rand = Math.random) {
  const straps = []
  for (const base of bases) {
    const ph0 = rand() * Math.PI * 2
    // Una de cada ~4 es una mata VIEJA: estipe más alto y correas más largas.
    const big = rand() < 0.26
    const scale = big ? 1.7 + rand() * 0.8 : 0.85 + rand() * 0.35
    for (let s = 0; s < STRAPS; s++) {
      const az = rand() * Math.PI * 2
      straps.push({
        base, az, scale,
        top: base.y + 1.2 * scale,
        len: (5 + rand() * 5.5) * scale,
        reach: (2 + rand() * 2.5) * (big ? 1.4 : 1),
        width: (0.55 + rand() * 0.3) * (big ? 1.45 : 1),
        ph: ph0 + s * 0.9,
      })
    }
  }

  const vertexCount = straps.length * KELP_SECTIONS * 3
  const colors = new Float32Array(vertexCount * 3)
  const index = []
  straps.forEach((strap, n) => {
    for (let k = 0; k < KELP_SECTIONS; k++) {
      const u = Math.max(0, (k - 1) / (KELP_SECTIONS - 2))
      const body = k < 2 ? STIPE : mix(OLIVE, GOLD, u)
      const rib = mix(body, [body[0] * 1.5, body[1] * 1.45, body[2] * 1.3], 0.7)
      const i = (n * KELP_SECTIONS + k) * 3
      colors.set(body, i * 3)
      colors.set(rib, (i + 1) * 3)
      colors.set(body, (i + 2) * 3)
      if (k === KELP_SECTIONS - 1) continue
      for (let side = 0; side < 2; side++) {
        const a = i + side, b = a + 1, c = a + 3, d = b + 3
        index.push(a, c, b, b, c, d)
      }
    }
  })
  return { straps, index, vertexCount, colors }
}

/**
 * Escribe las posiciones del cuadro: una onda viaja por la cinta (la punta se
 * retrasa) y la corriente la inclina. La base queda clavada.
 * @param {object} P        cfg.tidepool
 * @param {Float32Array} pos  `vertexCount * 3`
 * @param {number} t        segundos
 * @param {number} agitation  oleaje 0..1.6
 * @param {number} cap      altura máxima: las puntas no asoman sobre el agua
 */
export function writeKelp(P, kelp, pos, t, agitation, cap) {
  const cx = -Math.cos(P.portillo.ang), cz = -Math.sin(P.portillo.ang)
  const lean = agitation * 1.6
  let o = 0
  for (let n = 0; n < kelp.straps.length; n++) {
    const s = kelp.straps[n]
    const dx = Math.cos(s.az), dz = Math.sin(s.az)
    const wave = t * 0.9 + s.ph
    for (let k = 0; k < KELP_SECTIONS; k++) {
      // k = 0 disco de fijación, k = 1 tope del estipe, el resto la correa.
      const u = Math.max(0, (k - 1) / (KELP_SECTIONS - 2))
      const w = k === 0 ? 0 : k === 1 ? 0.06 : 0.12 + 0.88 * u
      const out = s.reach * u * u
      const rest = k === 0 ? s.base.y : s.top + (s.len - 1.2 * s.scale) * (0.9 * u + 0.1 * Math.sin(u * Math.PI))
      const y = Math.min(rest + Math.sin(wave * 1.3 + w * 3.0) * 0.16 * w, cap)
      let x = s.base.x + dx * out + Math.sin(wave + w * 2.2) * 0.85 * w + cx * lean * w
      let z = s.base.z + dz * out + Math.cos(wave * 0.85 + w * 2.2) * 0.85 * w + cz * lean * w
      const r = Math.hypot(x, z), max = wallRadius(P, y)
      if (k > 0 && r > max) { x *= max / r; z *= max / r }
      // Estipe redondo y angosto; la correa se ensancha y luego se afina.
      const half = 0.5 * s.width * (k < 2 ? 0.55 : 0.35 + 1.3 * Math.sin(Math.PI * (0.15 + 0.82 * u)))
      const twist = s.az + Math.PI / 2 + Math.sin(wave * 0.7 - u * 3) * 0.6 * u
      const wx = Math.cos(twist) * half, wz = Math.sin(twist) * half
      pos[o++] = x - wx; pos[o++] = y; pos[o++] = z - wz
      pos[o++] = x; pos[o++] = y + half * 0.25; pos[o++] = z
      pos[o++] = x + wx; pos[o++] = y; pos[o++] = z + wz
    }
  }
}
