import { describe, it, expect } from 'vitest'
import { createThermo, stepThermo } from '../src/sim/thermo.js'
import { CONFIG } from '../src/worlds/hive/definition.js'

const CFG = CONFIG.thermo
const run = (outside, sec = 400, start = CFG.target) => {
  const st = createThermo(CFG)
  st.brood = start
  let both = 0
  for (let i = 0; i < sec * 20; i++) {
    stepThermo(st, 0.05, outside, CFG)
    if (st.shiver > 0 && st.fan > 0) both++
  }
  expect(both).toBe(0)
  return st
}

describe('temperatura de la cría', () => {
  it.each([-10, 0, 12, 22, 34, 44])('con %d °C afuera la cría queda cerca de 35 °C', (outside) => {
    expect(CFG.target).toBe(35)
    expect(Math.abs(run(outside).brood - 35)).toBeLessThan(0.5)
  })

  it.each([15, 50])('partiendo de %d °C converge y se queda', (start) => {
    const st = run(8, 400, start)
    expect(Math.abs(st.brood - 35)).toBeLessThan(0.5)
    for (let i = 0; i < 2000; i++) {
      stepThermo(st, 0.05, 8, CFG)
      expect(Math.abs(st.brood - 35)).toBeLessThan(0.5)
    }
  })

  it('con frío tiemblan, y más cuanto más frío', () => {
    const cool = run(15), cold = run(-8)
    expect(cool.shiver).toBeGreaterThan(0.1)
    expect(cold.shiver).toBeGreaterThan(cool.shiver)
    expect(cold.shiver).toBeLessThanOrEqual(1)
    expect(cold.fan).toBe(0)
  })

  it('con calor ventilan, sin temblar', () => {
    const hot = run(42)
    expect(hot.fan).toBeGreaterThan(0.1)
    expect(hot.shiver).toBe(0)
  })

  it('sin nadie regulando, la cría se iría con el clima', () => {
    const st = createThermo(CFG)
    const lazy = { ...CFG, shiverHeat: 0, fanCool: 0 }
    for (let i = 0; i < 4000; i++) stepThermo(st, 0.05, 5, lazy)
    expect(st.brood).toBeLessThan(15)
  })
})
