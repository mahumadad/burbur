import { describe, it, expect } from 'vitest'
import { createWasp, stepWasp } from '../src/sim/wasp.js'
import { CONFIG } from '../src/worlds/hive/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const CFG = CONFIG.wasp
const make = () => createWasp(CFG, seeded(3))
/** Corre la avispa; `touching(w)` dice cuántas abejas la envuelven. */
function run(w, sec, { canEnter = true, touching = () => 0 } = {}) {
  const rand = seeded(4)
  const log = []
  let peak = 0
  for (let i = 0; i < sec * 20; i++) {
    for (const kind of stepWasp(w, 0.05, CFG, { canEnter, touching: touching(w) }, rand)) log.push(kind)
    peak = Math.max(peak, w.heat)
  }
  return { log, peak }
}

describe('avispa chaqueta amarilla', () => {
  it('tarda en aparecer y no entra si nadie puede volar', () => {
    const w = make()
    expect(w.state).toBe('away')
    expect(w.wait).toBeGreaterThanOrEqual(CFG.firstSec)
    w.wait = 0
    expect(run(w, 30, { canEnter: false }).log).toEqual([])
    expect(w.state).toBe('away')
  })

  it('entra por la piquera y camina hacia la cría', () => {
    const w = make()
    w.wait = 0
    expect(run(w, 0.1).log).toEqual(['wasp'])
    expect(w.state).toBe('entering')
    const from = Math.hypot(w.x - CFG.spot[0], w.y - CFG.spot[1])
    run(w, 2)
    expect(Math.hypot(w.x - CFG.spot[0], w.y - CFG.spot[1])).toBeLessThan(from - 2)
  })

  it('envuelta en la bola de calor se calienta, muere y cae', () => {
    const w = make()
    w.wait = 0
    const { log, peak } = run(w, 40, { touching: () => CFG.ballSize })
    expect(log).toEqual(['wasp', 'heatball', 'waspdown'])
    // Suficiente para la avispa, por debajo de lo que mataría a las abejas.
    expect(peak).toBeGreaterThanOrEqual(CFG.lethal)
    expect(peak).toBeLessThan(48)
    expect(w.state).toBe('away')
    expect(w.wait).toBeGreaterThan(0)
  })

  it('la bola se forma sobre la cría, a la vista, y no en la puerta', () => {
    const w = make()
    w.wait = 0
    const rand = seeded(4)
    let where = null
    for (let i = 0; i < 400 && !where; i++) {
      const out = stepWasp(w, 0.05, CFG, { canEnter: true, touching: CFG.ballSize }, rand)
      if (out.includes('heatball')) where = { x: w.x, y: w.y }
    }
    expect(where).not.toBe(null)
    expect(Math.hypot(where.x - CFG.spot[0], where.y - CFG.spot[1])).toBeLessThan(2)
  })

  it('sin abejas encima no se calienta y termina yéndose', () => {
    const w = make()
    w.wait = 0
    const { log, peak } = run(w, CFG.stayMaxSec + 15)
    expect(log).toEqual(['wasp'])
    expect(peak).toBeLessThan(CFG.lethal)
    expect(w.state).toBe('away')
  })
})

describe('bola incompleta', () => {
  it('si las abejas la sueltan, la avispa queda libre otra vez', () => {
    const w = make()
    w.wait = 0
    run(w, 12, { touching: () => CFG.minBall })
    expect(w.state).toBe('balled')
    run(w, 0.1)
    expect(w.state).toBe('entering')
  })
})
