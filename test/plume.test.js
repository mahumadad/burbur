import { describe, it, expect } from 'vitest'
import { createPlume, stepPlume, emitParticle, aliveCount } from '../src/sim/plume.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const CFG = {
  ambient: 2, source: 350, cool: 0.4, riseMin: 0.5, riseMax: 6,
  entrain: 0.35, turbulence: 0.9, spread: 0.16, maxRadius: 4, life: 10,
}
const src = (rate) => [{ x: 0, y: 0, z: 0, r: 1, rate }]
const STILL = { x: 0, z: 0 }

function run(plume, sources, current, seconds, dt, rand = seeded(1)) {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) stepPlume(plume, sources, current, dt, CFG, rand)
}

describe('emisión de humo', () => {
  it('emite según la tasa y el tiempo, no según los cuadros', () => {
    const fine = createPlume(500)
    const coarse = createPlume(500)
    run(fine, src(20), STILL, 4, 1 / 120)
    run(coarse, src(20), STILL, 4, 1 / 20)
    expect(Math.abs(aliveCount(fine) - 80)).toBeLessThanOrEqual(1)
    expect(Math.abs(aliveCount(coarse) - 80)).toBeLessThanOrEqual(1)
  })

  it('nunca pasa la capacidad del buffer', () => {
    const plume = createPlume(32)
    run(plume, src(200), STILL, 3, 1 / 60)
    expect(aliveCount(plume)).toBe(32)
    expect(plume.x).toHaveLength(32)
  })

  it('las partículas mueren al cumplir su vida', () => {
    const plume = createPlume(8)
    emitParticle(plume, src(0)[0], CFG, seeded(2))
    run(plume, src(0), STILL, CFG.life + 0.5, 0.05)
    expect(aliveCount(plume)).toBe(0)
  })
})

describe('ascenso, enfriamiento y ensanchamiento', () => {
  it('sube, se enfría sin bajar del agua que la rodea y se ensancha', () => {
    const plume = createPlume(4)
    const i = emitParticle(plume, src(0)[0], CFG, seeded(3))
    expect(plume.temp[i]).toBeCloseTo(CFG.source, 3)
    const rand = seeded(4)
    let y = plume.y[i], temp = plume.temp[i], radius = plume.radius[i]
    for (let k = 0; k < 70; k++) { // 7 s: menos que la vida más corta
      stepPlume(plume, src(0), STILL, 0.1, CFG, rand)
      expect(plume.y[i]).toBeGreaterThan(y)
      expect(plume.temp[i]).toBeLessThan(temp)
      expect(plume.temp[i]).toBeGreaterThanOrEqual(CFG.ambient)
      expect(plume.radius[i]).toBeGreaterThanOrEqual(radius)
      y = plume.y[i]; temp = plume.temp[i]; radius = plume.radius[i]
    }
    expect(radius).toBeGreaterThan(2)
    expect(radius).toBeLessThanOrEqual(CFG.maxRadius)
  })

  it('al enfriarse sube cada vez más lento', () => {
    const plume = createPlume(4)
    const i = emitParticle(plume, src(0)[0], CFG, seeded(3))
    run(plume, src(0), STILL, 1, 0.05)
    const early = plume.vy[i]
    run(plume, src(0), STILL, 6, 0.05)
    expect(plume.vy[i]).toBeLessThan(early * 0.6)
  })

  it('deriva con la corriente, más cuanto más arriba', () => {
    const plume = createPlume(4)
    const i = emitParticle(plume, src(0)[0], CFG, seeded(5))
    const current = { x: 3, z: 0 }
    run(plume, src(0), current, 1, 0.05)
    const lowSlope = plume.x[i] / plume.y[i]
    run(plume, src(0), current, 6, 0.05)
    expect(plume.x[i]).toBeGreaterThan(6)
    expect(plume.x[i] / plume.y[i]).toBeGreaterThan(lowSlope * 1.5)
  })

  it('el movimiento depende de dt, no del número de cuadros', () => {
    const a = createPlume(4), b = createPlume(4)
    const i = emitParticle(a, src(0)[0], CFG, seeded(6))
    emitParticle(b, src(0)[0], CFG, seeded(6))
    run(a, src(0), { x: 1, z: 0 }, 3, 1 / 120)
    run(b, src(0), { x: 1, z: 0 }, 3, 1 / 30)
    expect(Math.abs(a.y[i] - b.y[i])).toBeLessThan(0.3)
    expect(Math.abs(a.x[i] - b.x[i])).toBeLessThan(0.3)
    expect(Math.abs(a.temp[i] - b.temp[i])).toBeLessThan(1)
  })
})
