// La fronda del helecho: nace enrollada (báculo), se desenrolla desde la base,
// madura, se marchita y vuelve a brotar. La parte enrollada es una espiral de
// Arquímedes de paso fijo, así que se achica sola a medida que cede largo.
// Puro: sin three/tone/DOM.

export const NODES = 72

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** @param {{x,y,z,dir,lean,length}} at  dónde nace, hacia dónde se inclina y cuánto mide */
export function createFrond(cfg, at, rand = Math.random) {
  return {
    size: 1, // qué parte de su talla adulta alcanzó
    ...at,
    stage: 'open', t: 0, unroll: 1, age: 0, grow: 1,
    hold: cfg.openSec[0] + rand() * cfg.openSec[1],
  }
}

function enter(f, stage) { f.stage = stage; f.t = 0 }

/** @returns {'unfurled'|null} avisa cuando termina de abrirse */
export function stepFrond(f, cfg, dt, vigor = 1, rand = Math.random) {
  f.t += dt
  // La mata sigue creciendo toda su vida, y más con agua.
  f.size = Math.min(1, f.size + (dt / cfg.matureSec) * (0.3 + 0.7 * vigor))
  switch (f.stage) {
    case 'crozier':
      f.grow = Math.min(1, f.t / cfg.crozierSec)
      f.age = 0
      if (f.grow >= 1) enter(f, 'unrolling')
      return null
    case 'unrolling':
      // Lo empuja el agua: con el aire seco avanza a menos de la mitad.
      f.unroll = Math.min(1, f.unroll + (dt / cfg.unrollSec) * (0.4 + 0.6 * vigor))
      if (f.unroll < 1) return null
      enter(f, 'open')
      f.hold = cfg.openSec[0] + rand() * cfg.openSec[1]
      return 'unfurled'
    case 'open':
      if (f.t >= f.hold) enter(f, 'aging')
      return null
    default: // aging
      f.age = Math.min(1, f.t / cfg.ageSec)
      // Al final se encoge y deja el lugar al báculo siguiente.
      f.grow = 1 - smooth(0.8, 1, f.age)
      if (f.age >= 1) { enter(f, 'crozier'); f.unroll = 0; f.grow = 0; f.age = 0 }
      return null
  }
}

/** Hasta qué fracción de su largo está desenrollada. */
export const uncoiled = (f) => (f.unroll >= 1 ? 1 : 0.12 + 0.88 * f.unroll)
/** Largo actual: la fronda también crece mientras se abre. */
export const frondLength = (f) => f.length * (0.45 + 0.55 * f.unroll) * f.grow * f.size

/** Cuánto se abrió la hojuela que nace en la fracción `s` del raquis. */
export const pinnaOpen = (f, s) => (f.unroll >= 1 ? 1 : smooth(0, 0.22, uncoiled(f) - s))

/**
 * Los puntos del raquis, de la base a la punta.
 * @param {number} sway  balanceo por el viento, en radianes por largo completo
 * @param {Float32Array} out  NODES × 3
 */
export function frondCurve(f, cfg, sway, out, offset = 0) {
  const L = Math.max(0.02, frondLength(f))
  const ds = L / (NODES - 1)
  const from = uncoiled(f) * L
  const hx = Math.cos(f.dir), hz = Math.sin(f.dir)
  // Al abrirse del todo la espiral se relaja en vez de cortarse.
  const tight = f.unroll >= 1 ? 0 : smooth(0, 0.08, 1 - f.unroll)
  let angle = f.lean, x = f.x, y = f.y, z = f.z
  for (let i = 0; i < NODES; i++) {
    out[offset + i * 3] = x; out[offset + i * 3 + 1] = y; out[offset + i * 3 + 2] = z
    const s = (i + 0.5) * ds
    // La punta pesa: el arco se cierra hacia el final, y más al marchitarse.
    let bend = (cfg.arch * 30 / f.length + cfg.wilt * f.age) * (0.35 + 1.5 * (s / L)) + sway / f.length
    if (tight > 0) {
      const coil = -1 / Math.sqrt(cfg.minCurl ** 2 + 2 * cfg.pitch * Math.max(0, L - s))
      const k = smooth(from - 0.07 * L, from + 0.03 * L, s) * tight
      bend = bend * (1 - k) + coil * k
    }
    const mid = angle + bend * ds * 0.5
    x += Math.sin(mid) * hx * ds
    z += Math.sin(mid) * hz * ds
    y += Math.cos(mid) * ds
    angle += bend * ds
  }
  return out
}
