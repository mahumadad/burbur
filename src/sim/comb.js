// El panal: celdas hexagonales (punta arriba) en coordenadas axiales (q, r).
// Cada celda tiene UN solo estado; nunca dos contenidos. Puro: sin three/DOM.

export const CELL = Object.freeze({
  EMPTY: 'empty', EGG: 'egg', LARVA: 'larva', SEALED: 'sealed',
  POLLEN: 'pollen', NECTAR: 'nectar', HONEY: 'honey', CAPPED: 'capped',
})

// En orden de giro: recorrerlas seguidas dibuja un anillo.
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]
const SQRT3 = Math.sqrt(3)
const key = (q, r) => q * 1000 + r

export const hexToXY = (q, r, size) => ({ x: size * SQRT3 * (q + r / 2), y: size * 1.5 * r })

export const hexDistance = (a, b) =>
  (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2

/**
 * Panal colgante: borde inferior redondeado (superelipse) y arriba cortado
 * recto, donde se pega a la madera.
 */
export function createComb({ size, rx, ry, top, power }) {
  const cells = []
  const index = new Map()
  const rows = Math.ceil(ry / (size * 1.5))
  const cols = Math.ceil(rx / (size * SQRT3)) + rows
  for (let r = -rows; r <= rows; r++) {
    for (let q = -cols; q <= cols; q++) {
      const { x, y } = hexToXY(q, r, size)
      if (y > top) continue
      // Borde irregular pero fijo: depende solo del ángulo.
      const a = Math.atan2(y, x)
      const ragged = 1 + 0.05 * Math.sin(a * 7 + 1) + 0.035 * Math.sin(a * 13 + 4)
      if (Math.abs(x / rx) ** power + Math.abs(y / ry) ** power > ragged) continue
      const cell = { q, r, x, y, state: CELL.EMPTY, t: 0, level: 0, glow: 0 }
      index.set(key(q, r), cell)
      cells.push(cell)
    }
  }
  return { size, cells, index }
}

export const cellAt = (comb, q, r) => comb.index.get(key(q, r)) ?? null

export function neighbors(comb, cell) {
  const out = []
  for (const [dq, dr] of DIRS) {
    const n = cellAt(comb, cell.q + dq, cell.r + dr)
    if (n) out.push(n)
  }
  return out
}

/** Las celdas desde `center` hacia afuera, anillo por anillo. */
export function spiral(comb, center, radius) {
  const out = [center]
  for (let k = 1; k <= radius; k++) {
    let q = center.q + DIRS[4][0] * k, r = center.r + DIRS[4][1] * k
    for (let side = 0; side < 6; side++) {
      for (let step = 0; step < k; step++) {
        const cell = cellAt(comb, q, r)
        if (cell) out.push(cell)
        q += DIRS[side][0]; r += DIRS[side][1]
      }
    }
  }
  return out
}

/** Índice de la próxima celda vacía de `order` desde `from` (circular), o -1. */
export function nextEmpty(order, from = 0) {
  for (let k = 0; k < order.length; k++) {
    const i = (from + k) % order.length
    if (order[i].state === CELL.EMPTY) return i
  }
  return -1
}

/** Tamaño de la larva (0–1) según su avance: nace diminuta y engorda al final. */
export const larvaSize = (level) => 0.1 + 0.9 * level ** 1.7

function set(cell, state, level = 0) {
  cell.state = state
  cell.t = 0
  cell.level = level
  return true
}

export function layEgg(comb, cell) {
  return cell.state === CELL.EMPTY && set(cell, CELL.EGG)
}

function store(cell, state, amount) {
  if (cell.state === CELL.EMPTY) return set(cell, state, Math.min(1, amount))
  if (cell.state !== state) return false
  if (cell.level < 1) {
    cell.level = Math.min(1, cell.level + amount)
    cell.t = 0 // la maduración cuenta desde que se llena
  }
  return true
}

export const addNectar = (comb, cell, amount) => store(cell, CELL.NECTAR, amount)
export const addPollen = (comb, cell, amount) => store(cell, CELL.POLLEN, amount)

export function clearCell(comb, cell) {
  set(cell, CELL.EMPTY)
}

/**
 * Avanza los relojes: huevo → larva → sellada → nace; néctar → miel → sellada.
 * @returns los cambios `{type:'hatch'|'sealed'|'birth'|'honey'|'capped', cell}`
 */
export function stepComb(comb, dt, timing, out = []) {
  for (const cell of comb.cells) {
    cell.t += dt
    switch (cell.state) {
      case CELL.EGG:
        if (cell.t >= timing.eggSec) { set(cell, CELL.LARVA); out.push({ type: 'hatch', cell }) }
        break
      case CELL.LARVA:
        cell.level = Math.min(1, cell.t / timing.larvaSec)
        if (cell.t >= timing.larvaSec) { set(cell, CELL.SEALED, 1); out.push({ type: 'sealed', cell }) }
        break
      case CELL.SEALED:
        if (cell.t >= timing.sealedSec) { set(cell, CELL.EMPTY); out.push({ type: 'birth', cell }) }
        break
      case CELL.NECTAR:
        if (cell.level >= 1 && cell.t >= timing.ripenSec) { set(cell, CELL.HONEY, 1); out.push({ type: 'honey', cell }) }
        break
      case CELL.HONEY:
        if (cell.t >= timing.capSec) { set(cell, CELL.CAPPED, 1); out.push({ type: 'capped', cell }) }
        break
    }
  }
  return out
}
