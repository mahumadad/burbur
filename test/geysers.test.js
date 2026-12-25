import { describe, it, expect } from 'vitest'
import { createGeysers, stepGeysers } from '../src/sim/geysers.js'
import { CONFIG } from '../src/worlds/salar/definition.js'

const P = CONFIG.geysers

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
function run(g, sec, { dawn = 1, windX = 0, windZ = 0, dt = 0.05, rand = seeded(8), each } = {}) {
  let eruptions = 0
  for (let i = 0; i < Math.round(sec / dt); i++) {
    eruptions += stepGeysers(g, P, dt, { dawn, windX, windZ }, rand)
    if (each) each(g)
  }
  return eruptions
}
const alive = (g) => {
  const out = []
  for (let i = 0; i < g.capacity; i++) if (g.age[i] < g.life[i]) out.push(i)
  return out
}

describe('géiseres', () => {
  it('estallan al alba y casi nada de día', () => {
    const dawn = createGeysers(P, seeded(1)), noon = createGeysers(P, seeded(1))
    let dawnSteam = 0, noonSteam = 0
    const erupted = run(dawn, 120, { dawn: 1, each: (g) => { dawnSteam += alive(g).length } })
    const quiet = run(noon, 120, { dawn: 0, each: (g) => { noonSteam += alive(g).length } })
    expect(erupted).toBeGreaterThan(3)
    expect(quiet).toBe(0)
    expect(dawnSteam).toBeGreaterThan(noonSteam * 4)
  })

  it('el primero estalla pronto', () => {
    expect(run(createGeysers(P, seeded(2)), 4)).toBeGreaterThan(0)
  })

  it('el vapor sube desde la boca, se lo lleva el viento y se disipa', () => {
    const g = createGeysers(P, seeded(3))
    run(g, 8, { windX: 2 })
    const live = alive(g)
    expect(live.length).toBeGreaterThan(20)
    let high = 0, drift = 0
    for (const i of live) {
      high = Math.max(high, g.y[i])
      drift += g.x[i] - g.spouts[g.spout[i]].x
      expect(g.y[i]).toBeGreaterThanOrEqual(0)
    }
    expect(high).toBeGreaterThan(5)
    expect(drift / live.length).toBeGreaterThan(0.5)
    for (const s of g.spouts) { s.wait = 1e9; s.left = 0 }
    run(g, 30, { dawn: 0 })
    expect(alive(g)).toHaveLength(0)
  })

  it('no desborda su capacidad ni deja valores rotos', () => {
    const g = createGeysers(P, seeded(4))
    for (const s of g.spouts) s.wait = 0
    run(g, 300, { dawn: 1, windX: 3, windZ: -2 })
    expect(g.x.length).toBe(g.capacity)
    for (const arr of [g.x, g.y, g.z, g.age, g.life]) expect(arr.every(Number.isFinite)).toBe(true)
  })
})
