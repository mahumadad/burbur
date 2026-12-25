// El hongo que BRILLA (Mycena de luz verde): cada tanto la red empuja un racimo de
// paraguas luminosos sobre el lomo del tronco. A diferencia de la gírgola, que se
// gana cazando, este vuelve siempre. Puro: sin three/DOM.
// Marco local de cada hongo: la base en el origen, +y arriba.

const TAU = Math.PI * 2
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)
const lerp = (a, b, t) => a + (b - a) * t
/** Azar que solo depende de la semilla: no toca el sorteo del resto del mundo. */
export const chance = (seed, k = 0) => {
  const v = Math.sin(seed * 127.1 + k * 311.7 + 17.3) * 43758.5453
  return v - Math.floor(v)
}

const NEXT = { bud: 'grow', grow: 'glow', glow: 'fade', fade: 'rest' }
const lasts = (cfg, stage) => cfg[`${stage}Sec`]

export function createGlowcap(cfg) {
  return { stage: 'rest', t: cfg.restSec - cfg.firstAfter, births: 0, spot: null, members: [] }
}

/** Un paraguas grande y varios chicos alrededor, cada uno a su tiempo. */
function cluster(cfg, seed) {
  return Array.from({ length: cfg.count }, (_, i) => {
    const r = (k) => chance(seed + i * 3.7, k)
    const a = (i / (cfg.count - 1)) * TAU + r(1)
    const far = i === 0 ? 0 : 4 + r(2) * 7
    return {
      dx: Math.cos(a) * far, dz: Math.sin(a) * far,
      size: i === 0 ? 1 : 0.28 + r(3) * 0.38,
      lean: (r(4) - 0.5) * 0.7, turn: r(5) * TAU, delay: i === 0 ? 0 : 0.1 + r(6) * 0.4,
    }
  })
}

/**
 * @param {(seed:number)=>object|null} place  dónde brota; null si no hay micelio
 * @returns {'bud'|'glow'|null} avisa al asomar y al encenderse
 */
export function stepGlowcap(g, cfg, dt, place) {
  g.t += dt
  if (g.t < lasts(cfg, g.stage)) return null
  if (g.stage === 'rest') {
    const spot = place(g.births + 1)
    if (!spot) return null
    g.births++
    g.spot = spot
    g.members = cluster(cfg, g.births)
    g.stage = 'bud'; g.t = 0
    return 'bud'
  }
  g.stage = NEXT[g.stage]; g.t = 0
  return g.stage === 'glow' ? 'glow' : null
}

/** Cuánto creció, 0..1; `delay` atrasa a los hongos chicos. */
export function growthOf(g, cfg, delay = 0) {
  if (g.stage === 'rest') return 0
  if (g.stage === 'glow') return 1
  if (g.stage === 'fade') return 1 - smooth(clamp01(g.t / cfg.fadeSec))
  const age = g.stage === 'bud' ? g.t : cfg.budSec + g.t
  return smooth(clamp01((age / (cfg.budSec + cfg.growSec) - delay) / (1 - delay)))
}
/** Cuánto se abrió el sombrero: se abre al final de su crecimiento. */
export const openOf = (grow) => smooth(clamp01((grow - 0.55) / 0.45))

/** Cuánta luz da, 0..1. */
export function lightOf(g, cfg) {
  const p = clamp01(g.t / lasts(cfg, g.stage))
  switch (g.stage) {
    case 'bud': return 0.15 + 0.15 * p
    case 'grow': return 0.3 + 0.3 * p
    case 'glow': return 0.6 + 0.4 * smooth(clamp01(g.t / 4))
    case 'fade': return (1 - p) ** 2
    default: return 0
  }
}

const SIDES = 12, RINGS = 5, STEM = 7
const HEIGHT = 17, WIDE = 8.6, SHUT = 2.6

/**
 * Geometría de un hongo.
 * @returns {{cap:number[][][], stem:number[][][], foot:number[][][], ribs:number[][][], gills:number[][][], rim:number[][], tip:number[]}}
 */
export function glowcapGeometry(m, grow, open) {
  const s = m.size * grow
  const cx = Math.cos(m.turn), cz = Math.sin(m.turn)
  const axis = (t) => {
    const away = m.lean * HEIGHT * s * t * t
    return [cx * away, HEIGHT * s * t, cz * away]
  }
  const stem = []
  for (let i = 0; i < STEM; i++) stem.push([axis(i / STEM), axis((i + 1) / STEM)])
  // El estípite: un tubo que se afina hacia arriba.
  const foot = [], FEET = 6
  const skin = (t, k) => {
    const c = axis(t), r = (0.85 - 0.4 * t) * s, a = (k / FEET) * TAU
    return [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]
  }
  for (let i = 0; i < STEM; i++) for (let k = 0; k < FEET; k++) {
    const t0 = i / STEM, t1 = (i + 1) / STEM
    foot.push([skin(t0, k), skin(t1, k), skin(t1, k + 1)], [skin(t0, k), skin(t1, k + 1), skin(t0, k + 1)])
  }
  const top = axis(1)
  const R = lerp(SHUT, WIDE, open) * s, H = lerp(8.5, 4.6, open) * s
  const tip = [top[0], top[1] + H * 0.35, top[2]]
  // Perfil: domo arriba y falda que, al abrirse, casi se aplana.
  const at = (side, t) => {
    const a = (side / SIDES) * TAU, r = R * Math.sin(t * Math.PI * 0.5) ** 0.85
    const wave = t === 1 && side % 2 ? 0.94 : 1
    return [tip[0] + Math.cos(a) * r * wave, tip[1] - H * t ** 2.1, tip[2] + Math.sin(a) * r * wave]
  }
  const cap = [], ribs = [], gills = [], rim = []
  for (let k = 0; k < SIDES; k++) {
    for (let j = 0; j < RINGS; j++) {
      const t0 = j / RINGS, t1 = (j + 1) / RINGS
      const a = at(k, t0), b = at(k, t1), c = at(k + 1, t1), d = at(k + 1, t0)
      cap.push([a, b, c])
      if (j > 0) cap.push([a, c, d])
      if (k % 2 === 0) ribs.push([a, b])
      if (j === RINGS - 1 || j === 2) ribs.push([b, c])
    }
    const edge = at(k, 1)
    rim.push(edge)
    // Láminas: del pie al borde, por debajo.
    const root = [top[0], tip[1] - H * 0.55, top[2]]
    gills.push([root, [lerp(top[0], edge[0], 0.93), edge[1] - 0.12 * s, lerp(top[2], edge[2], 0.93)]])
  }
  return { cap, stem, foot, ribs, gills, rim, tip }
}
