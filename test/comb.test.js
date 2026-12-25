import { describe, it, expect } from 'vitest'
import {
  CELL, createComb, cellAt, neighbors, hexDistance, spiral, nextEmpty,
  layEgg, addNectar, addPollen, clearCell, stepComb, larvaSize,
} from '../src/sim/comb.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const SPEC = { size: 1.15, rx: 27, ry: 20, top: 17, power: 2.4 }
const TIMING = { eggSec: 3, larvaSec: 6, sealedSec: 12, ripenSec: 4, capSec: 5 }
const run = (comb, sec, dt = 0.1) => {
  const changes = []
  for (let i = 0; i < Math.round(sec / dt); i++) changes.push(...stepComb(comb, dt, TIMING))
  return changes
}

describe('vecindad hexagonal', () => {
  const comb = createComb(SPEC)
  const center = cellAt(comb, 0, 0)

  it('arma un panal de varios cientos de celdas vacías', () => {
    expect(comb.cells.length).toBeGreaterThan(400)
    expect(comb.cells.length).toBeLessThan(800)
    expect(comb.cells.every((c) => c.state === CELL.EMPTY)).toBe(true)
  })

  it('una celda interior tiene seis vecinas, todas a la misma distancia', () => {
    const near = neighbors(comb, center)
    expect(near).toHaveLength(6)
    expect(new Set(near).size).toBe(6)
    for (const n of near) {
      expect(hexDistance(center, n)).toBe(1)
      expect(Math.hypot(n.x - center.x, n.y - center.y)).toBeCloseTo(Math.sqrt(3) * SPEC.size, 6)
    }
  })

  it('la vecindad es simétrica y el borde tiene menos vecinas', () => {
    let edges = 0
    for (const c of comb.cells) {
      const near = neighbors(comb, c)
      if (near.length < 6) edges++
      for (const n of near) expect(neighbors(comb, n)).toContain(c)
    }
    expect(edges).toBeGreaterThan(30)
  })

  it('la espiral sale del centro y avanza anillo por anillo, celda contigua a celda', () => {
    const order = spiral(comb, center, 4)
    expect(order).toHaveLength(1 + 6 + 12 + 18 + 24)
    expect(new Set(order).size).toBe(order.length)
    expect(order[0]).toBe(center)
    for (let i = 1; i < order.length; i++) {
      const ring = hexDistance(center, order[i]), before = hexDistance(center, order[i - 1])
      expect(ring).toBeGreaterThanOrEqual(before)
      expect(hexDistance(order[i], order[i - 1])).toBeLessThanOrEqual(ring === before ? 1 : 2)
    }
  })

  it('los huevos puestos uno tras otro siguen la espiral desde el centro', () => {
    const fresh = createComb(SPEC)
    const order = spiral(fresh, cellAt(fresh, 0, 0), 3)
    let at = 0
    for (let k = 0; k < 10; k++) {
      at = nextEmpty(order, at)
      expect(at).toBe(k)
      expect(layEgg(fresh, order[at])).toBe(true)
    }
    clearCell(fresh, order[2])
    expect(nextEmpty(order, 10)).toBe(10)
    for (let k = 10; k < order.length; k++) layEgg(fresh, order[k])
    expect(nextEmpty(order, 10)).toBe(2)
    layEgg(fresh, order[2])
    expect(nextEmpty(order, 0)).toBe(-1)
  })
})

describe('ciclo de la cría', () => {
  it('huevo, larva, celda sellada, nacimiento y celda libre, en ese orden y a su tiempo', () => {
    const comb = createComb(SPEC)
    const cell = cellAt(comb, 0, 0)
    expect(layEgg(comb, cell)).toBe(true)
    expect(cell.state).toBe(CELL.EGG)
    expect(run(comb, 2.5)).toEqual([])
    expect(run(comb, 1)).toEqual([{ type: 'hatch', cell }])
    expect(cell.state).toBe(CELL.LARVA)
    expect(run(comb, 6)).toEqual([{ type: 'sealed', cell }])
    expect(cell.state).toBe(CELL.SEALED)
    expect(run(comb, 11)).toEqual([])
    expect(run(comb, 1.5)).toEqual([{ type: 'birth', cell }])
    expect(cell.state).toBe(CELL.EMPTY)
    expect(layEgg(comb, cell)).toBe(true)
  })

  it('el néctar se llena, madura a miel y se sella', () => {
    const comb = createComb(SPEC)
    const cell = cellAt(comb, 2, -1)
    expect(addNectar(comb, cell, 0.5)).toBe(true)
    expect(run(comb, 20)).toEqual([])
    expect(cell.state).toBe(CELL.NECTAR)
    expect(addNectar(comb, cell, 0.7)).toBe(true)
    expect(cell.level).toBe(1)
    expect(run(comb, 4.2)).toEqual([{ type: 'honey', cell }])
    expect(cell.state).toBe(CELL.HONEY)
    expect(addNectar(comb, cell, 0.5)).toBe(false)
    expect(run(comb, 5.2)).toEqual([{ type: 'capped', cell }])
    expect(cell.state).toBe(CELL.CAPPED)
    expect(run(comb, 30)).toEqual([])
  })
})

describe('un solo contenido por celda', () => {
  const comb = createComb(SPEC)
  const occupy = {
    [CELL.EGG]: (c) => layEgg(comb, c),
    [CELL.POLLEN]: (c) => addPollen(comb, c, 0.5),
    [CELL.NECTAR]: (c) => addNectar(comb, c, 0.5),
  }

  it.each(Object.keys(occupy))('una celda con %s rechaza cualquier otra cosa', (state) => {
    const cell = comb.cells[Object.keys(occupy).indexOf(state)]
    expect(occupy[state](cell)).toBe(true)
    for (const [other, put] of Object.entries(occupy)) {
      // Néctar y polen se siguen acumulando sobre su propio contenido.
      const tops = other === state && state !== CELL.EGG
      expect(put(cell)).toBe(tops)
      expect(cell.state).toBe(state)
    }
  })

  it('con miles de operaciones al azar ninguna celda ocupada cambia de contenido', () => {
    const rand = seeded(7)
    const mixed = createComb(SPEC)
    const ops = [
      [CELL.EGG, (c) => layEgg(mixed, c)],
      [CELL.POLLEN, (c) => addPollen(mixed, c, 0.4)],
      [CELL.NECTAR, (c) => addNectar(mixed, c, 0.4)],
    ]
    for (let i = 0; i < 6000; i++) {
      const cell = mixed.cells[(rand() * 40) | 0]
      const [kind, put] = ops[(rand() * ops.length) | 0]
      const before = cell.state
      const done = put(cell)
      const allowed = before === CELL.EMPTY || (before === kind && kind !== CELL.EGG)
      expect(done).toBe(allowed)
      expect(cell.state).toBe(done ? kind : before)
      if (rand() < 0.2) stepComb(mixed, 1, TIMING)
      if (rand() < 0.02) clearCell(mixed, cell)
      expect(Object.values(CELL)).toContain(cell.state)
    }
  })
})

describe('larvaSize', () => {
  it('nace diminuta, crece sin parar y llena la celda al sellarse', () => {
    expect(larvaSize(0)).toBeGreaterThan(0)
    expect(larvaSize(0)).toBeLessThan(0.15)
    for (let k = 1; k <= 20; k++) expect(larvaSize(k / 20)).toBeGreaterThan(larvaSize((k - 1) / 20))
    expect(larvaSize(1)).toBeCloseTo(1, 9)
  })
  it('engorda sobre todo al final, como las de verdad', () => {
    expect(larvaSize(0.5)).toBeLessThan(0.45)
  })
})
