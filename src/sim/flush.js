// Las TROPAS de hongos de Micelio: el micelio es la red, y esto es lo que asoma. Cada
// tropa brota junta, se abre, suelta esporas, se marchita y vuelve a salir en otro lado.
// A diferencia de la gírgola (que se gana cazando), aquí siempre hay algo creciendo.
// Puro: sin three/DOM. Posiciones y tamaños en unidades de mundo.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)

/** Cuánto de la altura del sombrero cuelga por debajo de la punta del pie. */
export const DROOP = 0.38

/**
 * Formas de hongo. `on`: dónde salen; `count`: cuántos por tropa; `build`: medidas en
 * tamaño 1 (largo del pie, radio del sombrero, alto del sombrero, radio del pie).
 */
export const FORMS = {
  campana: { on: 'log', build: [12.5, 3.9, 4.6, 0.62], count: [9, 15], size: [0.5, 1.25] },
  linterna: { on: 'log', build: [9, 4.8, 2.4, 1.05], count: [5, 8], size: [0.55, 1.2] },
  parasol: { on: 'soil', build: [19, 7.4, 4.4, 1.45], count: [3, 5], size: [0.65, 1.3] },
  tinta: { on: 'soil', build: [13, 3.0, 5.4, 0.72], count: [9, 14], size: [0.4, 1.0] },
}
const ORDER = Object.keys(FORMS)
const NEXT = { grow: 'stand', stand: 'fade', fade: 'rest' }

export function createFlush(cfg, rand = Math.random) {
  const troops = Array.from({ length: cfg.troops }, (_, id) => ({
    id, form: ORDER[id % ORDER.length], stage: 'rest', births: 0, members: [],
    // Al llegar no todo está por brotar: las primeras salen de inmediato.
    t: 0, last: id < cfg.troops * 0.7 ? id * 1.2 : 20 + rand() * 25,
  }))
  return { troops, rand, quiet: 0 }
}

function sprout(troop, place, rand) {
  const form = FORMS[troop.form]
  const heart = place(form.on, null, rand)
  if (!heart) return false
  const [lo, hi] = form.count, [small, big] = form.size
  const count = lo + Math.floor(rand() * (hi - lo + 1))
  troop.members = []
  for (let i = 0; i < count; i++) {
    const at = i ? place(form.on, heart, rand) : heart
    if (!at) continue
    troop.members.push({
      ...at, size: i ? small + (big * 0.8 - small) * rand() ** 1.4 : big * (0.85 + rand() * 0.15),
      turn: rand() * Math.PI * 2, lean: 0.1 + rand() * 0.5, seed: rand(), delay: i ? 0.05 + rand() * 0.45 : 0,
    })
  }
  return true
}

/**
 * @param {object} ctx  { moisture 0..1, place(on, near, rand) → {x,y,z,up}|null }
 * @returns {{type:'flush', form:string}[]} tropas que se acaban de abrir, con cadencia mínima
 */
export function stepFlush(f, cfg, dt, { moisture, place }) {
  const events = []
  const pace = 0.55 + 1.1 * clamp01(moisture)
  f.quiet -= dt
  for (const t of f.troops) {
    // La humedad apura el brote; de pie, todos duran parecido.
    t.t += dt * (t.stage === 'stand' ? 1 : pace)
    if (t.t < t.last) continue
    if (t.stage === 'rest') {
      if (!sprout(t, place, f.rand)) { t.t = 0; t.last = 3; continue }
      t.births++
      t.stage = 'grow'; t.last = cfg.growSec
    } else {
      t.stage = NEXT[t.stage]
      if (t.stage === 'stand') {
        // La primera vuelta dura distinto en cada tropa: así no se marchitan todas juntas.
        t.last = cfg.standSec * (t.births === 1 ? 0.35 + (t.id / f.troops.length) * 1.1 : 0.7 + 0.6 * f.rand())
        if (f.quiet <= 0) { f.quiet = cfg.noticeEvery; events.push({ type: 'flush', form: t.form }) }
      }
      if (t.stage === 'fade') t.last = cfg.fadeSec
      if (t.stage === 'rest') { t.last = cfg.restSec * (0.5 + f.rand()); t.members = [] }
    }
    t.t = 0
  }
  return events
}

/** Cómo está un hongo ahora: `grow` alto, `open` sombrero, `wilt` marchito; todo en 0..1. */
export function bodyOf(troop, m, cfg) {
  if (troop.stage === 'rest') return { grow: 0, open: 0, wilt: 0 }
  if (troop.stage === 'stand') return { grow: 1, open: 1, wilt: 0 }
  const k = clamp01(troop.t / troop.last)
  if (troop.stage === 'fade') {
    // Se seca primero y se encoge al final.
    const shrink = 1 - smooth(clamp01((k - 0.45) / 0.55))
    return { grow: shrink, open: shrink, wilt: smooth(clamp01(k * 1.8)) }
  }
  const grow = smooth(clamp01((k - m.delay) / (1 - m.delay)))
  return { grow, open: grow * smooth(clamp01((grow - 0.45) / 0.55)), wilt: 0 }
}
