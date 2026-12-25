// Humedad del musgo, por zona. El agua se reparte por capilaridad (difusión que
// crece con la humedad), así cada gota avanza como un frente y no como una
// mancha que se diluye. `open` es lo que el musgo alcanza a responder: se abre
// rápido y se cierra lento. Puro: sin three/tone/DOM.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const OPEN_AT = [0.1, 0.5]

/** Cuánto abre las hojas un musgo con esa agua: 0 cerrado y pardo, 1 abierto y verde. */
export const openness = (water, at = OPEN_AT) => smooth(at[0], at[1], water)

/** @param {{n:number, half:number, start:number, openAt:number[]}} cfg */
export function createMoisture(cfg) {
  const { n, half, start } = cfg
  const size = n * n
  return {
    n, half, cell: (2 * half) / (n - 1),
    water: new Float32Array(size).fill(start),
    next: new Float32Array(size),
    open: new Float32Array(size).fill(openness(start, cfg.openAt)),
    front: new Float32Array(size),
    soaking: [], // gotas que el musgo todavía está absorbiendo
    cfg,
  }
}

function sample(m, grid, x, z) {
  const last = m.n - 1
  const u = Math.min(last, Math.max(0, (x + m.half) / m.cell))
  const v = Math.min(last, Math.max(0, (z + m.half) / m.cell))
  const i = Math.min(last - 1, u | 0), j = Math.min(last - 1, v | 0)
  const fu = u - i, fv = v - j, at = j * m.n + i
  return (grid[at] * (1 - fu) + grid[at + 1] * fu) * (1 - fv)
    + (grid[at + m.n] * (1 - fu) + grid[at + m.n + 1] * fu) * fv
}
export const waterAt = (m, x, z) => sample(m, m.water, x, z)
export const openAt = (m, x, z) => sample(m, m.open, x, z)
/** Dónde va la onda: alto donde el musgo se está reabriendo ahora mismo. */
export const frontAt = (m, x, z) => sample(m, m.front, x, z)

export function meanOpen(m) {
  let sum = 0
  for (let i = 0; i < m.open.length; i++) sum += m.open[i]
  return sum / m.open.length
}

/** Una gota: `amount` de agua (altura × área) que se absorbe de a poco en ese disco. */
export function pour(m, x, z, amount, radius) {
  if (m.soaking.length >= m.cfg.maxSoaking) {
    // Sin cupo, el agua se suma a la última en absorberse.
    m.soaking[m.soaking.length - 1].left += amount
    return
  }
  m.soaking.push({ x, z, radius, left: amount, rate: amount / m.cfg.soakSec })
}

function soak(m, drop, h) {
  const { n, cell, half, water, cfg } = m
  const give = Math.min(drop.left, drop.rate * h)
  drop.left -= give
  const r = Math.max(drop.radius, cell * 1.1)
  const i0 = Math.max(0, Math.ceil((drop.x - r + half) / cell)), i1 = Math.min(n - 1, Math.floor((drop.x + r + half) / cell))
  const j0 = Math.max(0, Math.ceil((drop.z - r + half) / cell)), j1 = Math.min(n - 1, Math.floor((drop.z + r + half) / cell))
  const inside = (i, j) => Math.hypot(i * cell - half - drop.x, j * cell - half - drop.z) <= r
  let count = 0
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inside(i, j)) count++
  if (!count) return
  const add = give / (count * cell * cell)
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (inside(i, j)) water[j * n + i] = Math.min(cfg.maxWater, water[j * n + i] + add)
    }
  }
}

function spread(m, h) {
  const { n, water, next, cell, cfg } = m
  next.set(water)
  const k = (cfg.spread * h) / (2 * cell * cell)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * n + i, w = water[a]
      if (i + 1 < n) {
        const b = water[a + 1], flow = k * (w + b) * (w - b)
        next[a] -= flow; next[a + 1] += flow
      }
      if (j + 1 < n) {
        const b = water[a + n], flow = k * (w + b) * (w - b)
        next[a] -= flow; next[a + n] += flow
      }
    }
  }
  m.water = next
  m.next = water
}

/**
 * @param {{gain:number, loss:number}} air  agua por segundo que llega y que se evapora
 */
export function stepMoisture(m, dt, air) {
  const { cfg } = m
  // Paso interno corto: la difusión explícita se rompe con pasos largos.
  const steps = Math.max(1, Math.ceil(dt / cfg.maxStep))
  const h = dt / steps
  const up = 1 - Math.exp(-h / cfg.openSec), down = 1 - Math.exp(-h / cfg.closeSec)
  for (let s = 0; s < steps; s++) {
    for (const drop of m.soaking) soak(m, drop, h)
    spread(m, h)
    const { water, open, front } = m
    for (let i = 0; i < water.length; i++) {
      // La lluvia deja el musgo lleno, no inundado: el resto escurre.
      let w = water[i]
      if (w < 1) w = Math.min(1, w + air.gain * h)
      w = Math.min(cfg.maxWater, Math.max(0, w - air.loss * h))
      water[i] = w
      const gap = openness(w, cfg.openAt) - open[i]
      open[i] += gap * (gap > 0 ? up : down)
      front[i] = Math.max(0, gap)
    }
  }
  let kept = 0
  for (const drop of m.soaking) if (drop.left > 1e-6) m.soaking[kept++] = drop
  m.soaking.length = kept
}
