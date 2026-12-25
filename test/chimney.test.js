import { describe, it, expect } from 'vitest'
import {
  createChimney, stepChimney, forceCollapse, chimneyRadius, mouthOf,
  createDebris, stepDebris,
} from '../src/sim/chimney.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const CFG = { floorY: -10, grow: 1, collapseSec: 2, debrisPerCollapse: 20, gravity: 6, debrisLife: 8 }
const SPEC = { x: 2, z: -3, baseR: 4, mouthR: 1, minH: 6, maxH: [18, 22], start: 14, grow: 1 }

function make() {
  const rand = seeded(7)
  return { rand, ch: createChimney(SPEC, CFG.floorY, rand), debris: createDebris(64) }
}

function runUntilCollapse({ rand, ch, debris }) {
  let count = 0
  for (let i = 0; i < 2000 && ch.state === 'growing'; i++) {
    if (stepChimney(ch, 0.05, CFG, 1, debris, rand)) count++
  }
  return count
}

describe('crecimiento', () => {
  it('crece con el flujo de minerales y se detiene sin flujo', () => {
    const { rand, ch, debris } = make()
    stepChimney(ch, 1, CFG, 1, debris, rand)
    expect(ch.height).toBeCloseTo(15, 6)
    stepChimney(ch, 1, CFG, 0, debris, rand)
    expect(ch.height).toBeCloseTo(15, 6)
  })

  it('la boca está en la punta', () => {
    const { ch } = make()
    const mouth = mouthOf(ch)
    expect(mouth.y).toBeCloseTo(CFG.floorY + ch.height, 6)
    expect(Math.hypot(mouth.x - SPEC.x, mouth.z - SPEC.z)).toBeLessThan(SPEC.baseR)
  })
})

describe('colapso', () => {
  it('se derrumba al pasarse de altura, avisa una sola vez y vuelve a crecer', () => {
    const world = make()
    const { rand, ch, debris } = world
    expect(ch.limit).toBeGreaterThanOrEqual(18)
    expect(ch.limit).toBeLessThanOrEqual(22)
    expect(runUntilCollapse(world)).toBe(1)
    expect(ch.state).toBe('collapsing')
    const top = ch.height
    stepChimney(ch, 1, CFG, 1, debris, rand)
    expect(ch.height).toBeLessThan(top)
    expect(ch.height).toBeGreaterThan(SPEC.minH)
    stepChimney(ch, 1.1, CFG, 1, debris, rand)
    expect(ch.state).toBe('growing')
    expect(ch.height).toBeGreaterThanOrEqual(SPEC.minH)
    expect(ch.height).toBeLessThan(top * 0.7)
    expect(ch.collapses).toBe(1)
    const stub = ch.height
    stepChimney(ch, 1, CFG, 1, debris, rand)
    expect(ch.height).toBeGreaterThan(stub)
  })

  it('suelta escombros que caen, tocan el fondo y desaparecen', () => {
    const world = make()
    const { debris } = world
    runUntilCollapse(world)
    const alive = () => debris.life.filter((l) => l > 0).length
    expect(alive()).toBe(CFG.debrisPerCollapse)
    const startY = debris.y[0]
    expect(startY).toBeGreaterThan(CFG.floorY + SPEC.minH)
    for (let i = 0; i < 20; i++) stepDebris(debris, 0.05, CFG)
    expect(debris.y[0]).toBeLessThan(startY)
    for (let i = 0; i < 100; i++) stepDebris(debris, 0.05, CFG)
    for (let i = 0; i < CFG.debrisPerCollapse; i++) expect(debris.y[i]).toBeCloseTo(debris.floor[i], 5)
    for (let i = 0; i < 200; i++) stepDebris(debris, 0.05, CFG)
    expect(alive()).toBe(0)
  })

  it('los escombros se asientan sobre el relieve que haya debajo', () => {
    const world = make()
    const { debris } = world
    runUntilCollapse(world)
    const ground = (x) => CFG.floorY + 0.1 * x
    for (let i = 0; i < 120; i++) stepDebris(debris, 0.05, CFG, ground)
    for (let i = 0; i < CFG.debrisPerCollapse; i++) expect(debris.y[i]).toBeCloseTo(ground(debris.x[i]), 4)
  })

  it('un temblor no derriba un muñón', () => {
    const { rand, ch, debris } = make()
    ch.height = SPEC.minH + 0.5
    expect(forceCollapse(ch, CFG, debris, rand)).toBe(false)
    expect(ch.state).toBe('growing')
    ch.height = 17
    expect(forceCollapse(ch, CFG, debris, rand)).toBe(true)
    expect(ch.state).toBe('collapsing')
  })
})

describe('silueta', () => {
  it('es ancha abajo, irregular alrededor y no cambia entre cuadros', () => {
    const { ch } = make()
    expect(chimneyRadius(ch, 0.5, 0)).toBeGreaterThan(chimneyRadius(ch, ch.height, 0) * 1.8)
    const around = Array.from({ length: 16 }, (_, i) => chimneyRadius(ch, 5, (i / 16) * Math.PI * 2))
    expect(Math.max(...around) - Math.min(...around)).toBeGreaterThan(0.4)
    expect(Math.min(...around)).toBeGreaterThan(0)
    expect(chimneyRadius(ch, 5, 1.3)).toBe(chimneyRadius(ch, 5, 1.3))
    expect(chimneyRadius(ch, 5, 0)).toBeCloseTo(chimneyRadius(ch, 5, Math.PI * 2), 6)
  })
})
