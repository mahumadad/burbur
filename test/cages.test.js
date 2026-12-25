import { describe, it, expect } from 'vitest'
import { CAGES, writeCage } from '../src/sim/cages.js'

const corners = (edges) => {
  const degree = new Map()
  for (let i = 0; i < edges.length; i += 3) {
    const key = [edges[i], edges[i + 1], edges[i + 2]].map((v) => (v + 0).toFixed(3)).join()
    degree.set(key, (degree.get(key) ?? 0) + 1)
  }
  return degree
}
const at = (over = {}) => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, across: 1, high: 1, long: 1, ...over })

describe('jaulas geométricas', () => {
  it.each([['box', 8, 12], ['octa', 6, 12], ['wedge', 6, 9], ['hex', 12, 18], ['frustum', 8, 12], ['ico', 12, 30]])(
    '%s es un poliedro cerrado: %i vértices y %i aristas', (kind, vertices, edges) => {
      expect(CAGES[kind].length).toBe(edges * 6)
      const degree = corners(CAGES[kind])
      expect(degree.size).toBe(vertices)
      expect(Math.min(...degree.values())).toBeGreaterThanOrEqual(3)
    })
  it.each(Object.keys(CAGES))('%s llena la caja unitaria sin salirse, para poder ceñirla a cualquier animal', (kind) => {
    for (let axis = 0; axis < 3; axis++) {
      const v = [...CAGES[kind]].filter((_, i) => i % 3 === axis)
      expect(Math.max(...v)).toBeCloseTo(1, 1)
      expect(Math.min(...v)).toBeCloseTo(-1, 1)
    }
  })
  it('se ciñe al animal: el largo sigue su rumbo y el alto queda vertical', () => {
    const out = new Float32Array(CAGES.box.length)
    // Mira hacia +x: el largo (3) debe caer en x y el ancho (1) en z.
    writeCage(out, 0, 'box', at({ x: 10, y: 5, z: -2, fx: 1, fz: 0, across: 1, high: 2, long: 3 }))
    const span = (axis) => { const v = [...out].filter((_, i) => i % 3 === axis); return [Math.min(...v), Math.max(...v)] }
    expect(span(0)).toEqual([7, 13])
    expect(span(1)).toEqual([3, 7])
    expect(span(2)).toEqual([-3, -1])
  })
  it('cabecea con quien sube, sin deformarse', () => {
    const out = new Float32Array(CAGES.box.length)
    const s = Math.SQRT1_2
    writeCage(out, 0, 'box', at({ fy: s, fz: s, long: 4 }))
    for (let i = 0; i < out.length; i += 6) {
      const len = Math.hypot(out[i] - out[i + 3], out[i + 1] - out[i + 4], out[i + 2] - out[i + 5])
      expect([2, 8].some((d) => Math.abs(d - len) < 1e-5)).toBe(true)
    }
    expect(Math.max(...[...out].filter((_, i) => i % 3 === 1))).toBeGreaterThan(3)
  })
  it('gira sobre su eje vertical sin mover el centro', () => {
    const out = new Float32Array(CAGES.box.length)
    writeCage(out, 0, 'box', at({ x: 3, spin: Math.PI / 4 }))
    const xs = [...out].filter((_, i) => i % 3 === 0)
    expect(Math.max(...xs)).toBeCloseTo(3 + Math.SQRT2)
    expect(Math.min(...xs)).toBeCloseTo(3 - Math.SQRT2)
  })
  it('escribe a continuación de la anterior y no se pasa del buffer', () => {
    const out = new Float32Array(CAGES.box.length + 6)
    const next = writeCage(out, 0, 'box', at())
    expect(next).toBe(CAGES.box.length)
    expect(writeCage(out, next, 'octa', at())).toBe(next)
    expect([...out.slice(next)]).toEqual([0, 0, 0, 0, 0, 0])
  })
})
