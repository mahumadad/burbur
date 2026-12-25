import { describe, it, expect } from 'vitest'
import {
  shoreRadius, inLagoon, keepInside, keepOutside, createWater, stepWater,
} from '../src/sim/lagoons.js'
import { CONFIG } from '../src/worlds/salar/definition.js'

const W = CONFIG.water
const main = CONFIG.lagoons[0]
const angles = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2)
const at = (l, a, d) => ({ x: l.x + Math.cos(a) * d, z: l.z + Math.sin(a) * d })
const run = (water, sec, weather, wetSeason = false, dt = 0.1) => {
  let mirrors = 0
  for (let i = 0; i < Math.round(sec / dt); i++) if (stepWater(water, W, dt, weather, wetSeason)) mirrors++
  return mirrors
}

describe('lagunas', () => {
  it('la orilla es irregular y crece con el agua', () => {
    const radii = angles.map((a) => shoreRadius(main, a, 1))
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1)
    for (const a of angles) expect(shoreRadius(main, a, 1.1)).toBeGreaterThan(shoreRadius(main, a, 0.9))
  })

  it('hay turquesas y rojizas, y no se tocan ni con la crecida', () => {
    expect(new Set(CONFIG.lagoons.map((l) => l.tint))).toEqual(new Set(['turquesa', 'rojiza']))
    CONFIG.lagoons.forEach((a, i) => CONFIG.lagoons.slice(i + 1).forEach((b) => {
      const reach = (l) => Math.max(...angles.map((t) => shoreRadius(l, t, W.spreadWet)))
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(reach(a) + reach(b))
    }))
  })

  it('sabe qué está dentro, con margen hacia adentro', () => {
    expect(inLagoon(main, main.x, main.z, 1)).toBe(true)
    for (const a of angles) {
      const r = shoreRadius(main, a, 1)
      const edge = at(main, a, r - 0.5)
      expect(inLagoon(main, edge.x, edge.z, 1)).toBe(true)
      expect(inLagoon(main, edge.x, edge.z, 1, 1)).toBe(false)
      const out = at(main, a, r + 0.5)
      expect(inLagoon(main, out.x, out.z, 1)).toBe(false)
    }
  })

  it('devuelve adentro o afuera a quien se pasó', () => {
    for (const a of angles) {
      const far = at(main, a, 60)
      keepInside(main, far, 1, 1)
      expect(inLagoon(main, far.x, far.z, 1, 0.99)).toBe(true)
      const near = at(main, a, 2)
      keepOutside(main, near, 1, 1)
      expect(inLagoon(main, near.x, near.z, 1, -0.99)).toBe(false)
    }
    const still = { x: main.x + 1, z: main.z }
    keepInside(main, still, 1, 1)
    expect(still).toEqual({ x: main.x + 1, z: main.z })
  })
})

describe('agua del salar', () => {
  it('el invierno altiplánico inunda y el cielo despejado seca', () => {
    const water = createWater()
    expect(water.flood).toBe(0)
    run(water, 60, 'invierno altiplánico')
    expect(water.flood).toBe(1)
    run(water, 200, 'despejado')
    expect(water.flood).toBe(0)
  })

  it('avisa del espejo una sola vez por crecida', () => {
    const water = createWater()
    expect(run(water, 60, 'invierno altiplánico')).toBe(1)
    expect(run(water, 60, 'invierno altiplánico')).toBe(0)
    run(water, 200, 'despejado')
    expect(run(water, 60, 'invierno altiplánico')).toBe(1)
  })

  it('en la estación húmeda las lagunas crecen y en la seca se achican', () => {
    const wet = createWater(), dry = createWater()
    run(wet, 120, 'despejado', true)
    run(dry, 120, 'despejado', false)
    expect(wet.spread).toBeCloseTo(W.spreadWet, 2)
    expect(dry.spread).toBeCloseTo(W.spreadDry, 2)
  })

  it('avanza según dt', () => {
    const a = createWater(), b = createWater()
    run(a, 10, 'invierno altiplánico', false, 0.5)
    run(b, 10, 'invierno altiplánico', false, 0.01)
    expect(b.flood).toBeCloseTo(a.flood, 3)
  })
})
