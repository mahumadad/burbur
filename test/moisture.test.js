import { describe, it, expect } from 'vitest'
import { createMoisture, stepMoisture, pour, waterAt, openAt, frontAt, openness, meanOpen } from '../src/sim/moisture.js'
import { CONFIG } from '../src/worlds/moss/definition.js'

const cfg = CONFIG.moisture
const still = { gain: 0, loss: 0 }
const make = (start = 0) => createMoisture({ ...cfg, start })
function run(m, sec, air = still, dt = 0.05) {
  for (let i = 0; i < Math.round(sec / dt); i++) stepMoisture(m, dt, air)
}
/** Radio al que llega el verde medido desde (0,0) hacia +x. */
const reach = (m) => {
  let r = 0
  while (r < cfg.half && openAt(m, r, 0) > 0.5) r += 0.25
  return r
}

describe('humedad del musgo', () => {
  it('parte pareja, y abierta o cerrada según el agua que haya', () => {
    expect(meanOpen(make(0))).toBe(0)
    expect(meanOpen(make(1))).toBe(1)
    expect(openness(0.05)).toBe(0)
    expect(openness(0.3)).toBeGreaterThan(openness(0.2))
  })

  it('una gota moja donde cae y no al otro lado', () => {
    const m = make()
    pour(m, -10, 6, 60, 2)
    run(m, 3)
    expect(openAt(m, -10, 6)).toBeGreaterThan(0.7)
    expect(waterAt(m, 14, -10)).toBe(0)
    expect(openAt(m, 14, -10)).toBe(0)
  })

  it('el verde se extiende como una onda desde la gota', () => {
    const m = make()
    pour(m, 0, 0, 120, 2)
    const radii = [2, 5, 9].map((until, i, all) => { run(m, until - (all[i - 1] ?? 0)); return reach(m) })
    expect(radii[0]).toBeGreaterThan(1.5)
    expect(radii[1]).toBeGreaterThan(radii[0] + 1)
    expect(radii[2]).toBeGreaterThan(radii[1])
    expect(radii[2]).toBeLessThan(16)
  })

  it('el frente de la onda está en el borde, no en el centro', () => {
    const m = make()
    pour(m, 0, 0, 120, 2)
    run(m, 6)
    const edge = reach(m) + 1
    expect(frontAt(m, edge, 0)).toBeGreaterThan(frontAt(m, 0, 0) + 0.1)
  })

  it('sin evaporación el agua se reparte pero no aparece ni desaparece', () => {
    const m = make(0.2)
    const total = () => m.water.reduce((a, v) => a + v, 0)
    const before = total()
    pour(m, 3, 3, 50, 2)
    run(m, 5)
    expect(total() * m.cell ** 2).toBeCloseTo(before * m.cell ** 2 + 50, 0)
  })

  it('se seca con el sol y el musgo se cierra; la lluvia lo reabre', () => {
    const m = make(0.8)
    run(m, 90, { gain: 0, loss: 0.03 })
    expect(meanOpen(m)).toBeLessThan(0.05)
    run(m, 30, { gain: 0.1, loss: 0 })
    expect(meanOpen(m)).toBeGreaterThan(0.95)
  })

  it('reabre más rápido de lo que se cierra', () => {
    const wet = make(0), dry = make(1)
    wet.water.fill(1); dry.water.fill(0)
    run(wet, 1.5); run(dry, 1.5)
    expect(meanOpen(wet)).toBeGreaterThan(1 - meanOpen(dry))
  })

  it('da casi lo mismo a 60 y a 5 cuadros por segundo', () => {
    const a = make(0.3), b = make(0.3)
    for (const [m, dt] of [[a, 0.016], [b, 0.2]]) {
      pour(m, 2, -3, 90, 2)
      run(m, 12, { gain: 0.004, loss: 0.02 }, dt)
    }
    let worst = 0
    for (let i = 0; i < a.water.length; i++) worst = Math.max(worst, Math.abs(a.open[i] - b.open[i]))
    expect(worst).toBeLessThan(0.06)
  })

  it('nunca pasa del tope ni baja de cero, ni con un diluvio', () => {
    const m = make(0.5)
    for (let k = 0; k < 40; k++) pour(m, 0, 0, 200, 2)
    run(m, 10, { gain: 5, loss: 0 }, 0.2)
    expect(Math.max(...m.water)).toBeLessThanOrEqual(cfg.maxWater + 1e-5)
    run(m, 10, { gain: 0, loss: 5 }, 0.2)
    expect(Math.min(...m.water)).toBe(0)
    expect(m.water.every(Number.isFinite)).toBe(true)
    expect(m.soaking.length).toBeLessThanOrEqual(cfg.maxSoaking)
  })
})
