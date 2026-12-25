import { describe, it, expect } from 'vitest'
import { createGarden, stepGarden, waveRetreat, crownOf } from '../src/sim/tubeworms.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const CFG = {
  clusters: [{ x: 0, z: 0, r: 1, count: 6 }, { x: 20, z: 0, r: 1, count: 6 }],
  lenMin: 2, lenMax: 4, retractRate: 5, recoverRate: 0.25, holdSec: 2,
}
const floor = () => -5
const make = () => createGarden(CFG, floor, seeded(11))
const near = (w) => w.x < 10
const run = (worms, seconds, dt, threats = []) => {
  let n = 0
  for (let i = 0; i < Math.round(seconds / dt); i++) n += stepGarden(worms, dt, threats, CFG)
  return n
}
const threatAt = (worms) => [{ ...crownOf(worms[0]), r: 4 }]

describe('jardín de gusanos tubícolas', () => {
  it('planta los tubos sobre el fondo, con el penacho afuera', () => {
    const worms = make()
    expect(worms).toHaveLength(12)
    for (const w of worms) {
      expect(w.y).toBe(-5)
      expect(w.ext).toBe(1)
      expect(w.len).toBeGreaterThanOrEqual(2)
      expect(w.len).toBeLessThanOrEqual(4)
    }
  })

  it('se esconden los que sienten algo cerca y los lejanos siguen afuera', () => {
    const worms = make()
    const retracted = run(worms, 0.5, 0.05, threatAt(worms))
    expect(retracted).toBe(6)
    for (const w of worms.filter(near)) expect(w.ext).toBe(0)
    for (const w of worms.filter((x) => !near(x))) expect(w.ext).toBe(1)
  })

  it('se retraen rápido y vuelven de a poco', () => {
    const worms = make()
    run(worms, 0.5, 0.05, threatAt(worms))
    run(worms, CFG.holdSec + 1, 0.05)
    expect(worms[0].ext).toBeGreaterThan(0)
    expect(worms[0].ext).toBeLessThan(0.6)
    run(worms, 8, 0.05)
    expect(worms[0].ext).toBe(1)
  })

  it('la ola recorre el jardín desde su origen', () => {
    const worms = make()
    expect(waveRetreat(worms, -5, 0, 10)).toBe(12)
    run(worms, 0.8, 0.05)
    for (const w of worms.filter(near)) expect(w.ext).toBeLessThan(1)
    for (const w of worms.filter((x) => !near(x))) expect(w.ext).toBe(1)
    run(worms, 2, 0.05)
    for (const w of worms.filter((x) => !near(x))) expect(w.ext).toBeLessThan(1)
  })

  it('el movimiento depende de dt, no del número de cuadros', () => {
    const a = make(), b = make()
    waveRetreat(a, 0, 0, 100); waveRetreat(b, 0, 0, 100)
    run(a, 4, 1 / 120); run(b, 4, 1 / 30)
    for (let i = 0; i < a.length; i++) expect(Math.abs(a[i].ext - b[i].ext)).toBeLessThan(0.06)
  })
})
