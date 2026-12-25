import { describe, it, expect } from 'vitest'
import { NODES, createFrond, stepFrond, frondCurve, uncoiled, pinnaOpen, frondLength } from '../src/sim/frond.js'
import { createSporangium, stepSporangium } from '../src/sim/sporangium.js'
import { createSporophyte, stepSporophyte, sporophyteTip } from '../src/sim/sporophyte.js'
import { CONFIG } from '../src/worlds/moss/definition.js'

const F = CONFIG.fern
const frond = (over = {}) => ({ ...createFrond(F, { x: 0, y: 0, z: 0, dir: 0.4, lean: 0.2, length: 30 }, () => 0.5), ...over })
const tip = (c) => [c[(NODES - 1) * 3], c[(NODES - 1) * 3 + 1], c[(NODES - 1) * 3 + 2]]

describe('fronda del helecho', () => {
  it('enrollada es un báculo: el largo se guarda en la espiral', () => {
    const out = new Float32Array(NODES * 3)
    const coiled = tip(frondCurve(frond({ stage: 'unrolling', unroll: 0.1, grow: 1 }), F, 0, out))
    const open = tip(frondCurve(frond({ stage: 'open', unroll: 1, grow: 1 }), F, 0, out))
    expect(Math.hypot(...open)).toBeGreaterThan(Math.hypot(...coiled) * 1.7)
  })

  it('la espiral gira varias vueltas y se achica a medida que se abre', () => {
    const out = new Float32Array(NODES * 3)
    const turns = (unroll) => {
      frondCurve(frond({ stage: 'unrolling', unroll, grow: 1, dir: 0 }), F, 0, out)
      let sum = 0
      for (let i = 2; i < NODES; i++) {
        const a = Math.atan2(out[(i - 1) * 3 + 1] - out[(i - 2) * 3 + 1], out[(i - 1) * 3] - out[(i - 2) * 3])
        const b = Math.atan2(out[i * 3 + 1] - out[(i - 1) * 3 + 1], out[i * 3] - out[(i - 1) * 3])
        sum += Math.atan2(Math.sin(b - a), Math.cos(b - a))
      }
      return Math.abs(sum) / (Math.PI * 2)
    }
    expect(turns(0.15)).toBeGreaterThan(1.5)
    expect(turns(0.6)).toBeLessThan(turns(0.15))
    expect(turns(1)).toBeLessThan(0.5)
  })

  it('las hojuelas se abren detrás del frente y siguen plegadas en la espiral', () => {
    const f = frond({ stage: 'unrolling', unroll: 0.5 })
    expect(pinnaOpen(f, 0.2)).toBe(1)
    expect(pinnaOpen(f, 0.9)).toBe(0)
    expect(uncoiled(frond({ unroll: 1, stage: 'open' }))).toBe(1)
  })

  it('de joven es corta y crece hasta su talla, más rápido con el aire húmedo', () => {
    const young = () => frond({ size: 0.5, hold: 1e9 })
    const wet = young(), dry = young(), first = frondLength(wet)
    for (let i = 0; i < 600; i++) { stepFrond(wet, F, 0.1, 1); stepFrond(dry, F, 0.1, 0) }
    expect(frondLength(wet)).toBeGreaterThan(first * 1.15)
    expect(frondLength(wet) - first).toBeGreaterThan((frondLength(dry) - first) * 1.5)
    for (let i = 0; i < 9000; i++) stepFrond(wet, F, 0.1, 1)
    expect(frondLength(wet)).toBeCloseTo(wet.length)
  })

  it('vive en orden: brota, se desenrolla, madura, envejece y vuelve a brotar', () => {
    const f = frond({ stage: 'crozier', t: 0, unroll: 0, grow: 0 })
    const seen = ['crozier']
    let opened = 0
    for (let i = 0; i < 12000; i++) {
      if (stepFrond(f, F, 0.1, 1, () => 0.5) === 'unfurled') opened++
      if (seen.at(-1) !== f.stage) seen.push(f.stage)
      expect(f.unroll).toBeGreaterThanOrEqual(0)
      expect(f.unroll).toBeLessThanOrEqual(1)
    }
    expect(seen.slice(0, 5)).toEqual(['crozier', 'unrolling', 'open', 'aging', 'crozier'])
    expect(opened).toBeGreaterThanOrEqual(2)
  })

  it('con el aire húmedo se desenrolla más rápido', () => {
    const a = frond({ stage: 'unrolling', unroll: 0 }), b = frond({ stage: 'unrolling', unroll: 0 })
    for (let i = 0; i < 100; i++) { stepFrond(a, F, 0.1, 1); stepFrond(b, F, 0.1, 0) }
    expect(a.unroll).toBeGreaterThan(b.unroll * 1.5)
    expect(b.unroll).toBeGreaterThan(0)
  })
})

describe('esporangio del helecho', () => {
  const S = CONFIG.sporangium
  const go = (s, air, sec, dt = 0.05) => {
    let shots = 0
    for (let i = 0; i < Math.round(sec / dt); i++) if (stepSporangium(s, S, dt, air)) shots++
    return shots
  }
  it('mojado no dispara, por mucho que espere', () => {
    expect(go(createSporangium(1, 0.5), 1, 300)).toBe(0)
  })
  it('dispara una vez al secarse, y el anillo se abre antes de soltarse', () => {
    const s = createSporangium(1, 0.5)
    let widest = 0, shots = 0
    for (let i = 0; i < 2000 && !shots; i++) { if (stepSporangium(s, S, 0.05, 0)) shots++; else widest = Math.max(widest, s.bend) }
    expect(shots).toBe(1)
    expect(widest).toBeGreaterThan(0.8)
    expect(s.bend).toBe(0)
    expect(go(s, 0, 300)).toBe(0)
  })
  it('mojarse no lo dispara: solo lo vuelve a cargar', () => {
    const s = createSporangium(1, 0.5)
    go(s, 0, 100)
    expect(go(s, 1, 100)).toBe(0)
    expect(go(s, 0, 100)).toBe(1)
  })
  it('cargado y seco, un aire húmedo no lo hace saltar', () => {
    const s = Object.assign(createSporangium(1, 0.5), { armed: true, water: 0.05 })
    expect(go(s, 1, 100)).toBe(0)
  })
  it('si parte seco no tiene agua en el anillo y no dispara', () => {
    expect(go(createSporangium(0, 0.5), 0, 300)).toBe(0)
  })
  it.each([0.016, 0.2])('dispara a un tiempo parecido con dt %s', (dt) => {
    const s = createSporangium(1, 0.5)
    let t = 0
    while (!stepSporangium(s, S, dt, 0) && t < 200) t += dt
    expect(t).toBeGreaterThan(5)
    expect(t).toBeLessThan(25)
  })
})

describe('cápsula del musgo', () => {
  const C = CONFIG.sporophyte
  const make = (over) => ({ ...createSporophyte(C, { x: 1, y: 2, z: 3 }, () => 0.5), ...over })
  const go = (s, open, sec) => {
    const out = []
    for (let i = 0; i < sec * 20; i++) { const e = stepSporophyte(s, C, 0.05, open, 1); if (e) out.push(e) }
    return out
  }
  it('madura, y no abre el opérculo mientras siga mojada', () => {
    const s = make({ stage: 'growing', t: 0 })
    expect(go(s, 1, 300)).toEqual([])
    expect(s.stage).toBe('ripe')
    expect(s.lid).toBe(0)
  })
  it('al secarse suelta la tapa, echa esporas y termina vacía', () => {
    const s = make({ stage: 'ripe', t: C.ripeSec })
    const out = go(s, 0, C.openSec + 2)
    expect(out[0]).toBe('capsule')
    expect(out.filter((e) => e === 'capsule')).toHaveLength(1)
    expect(out.filter((e) => e === 'puff').length).toBeGreaterThan(3)
    expect(s.stage).toBe('empty')
  })
  it('abierta deja de echar esporas si se moja', () => {
    const s = make({ stage: 'ripe', t: C.ripeSec })
    go(s, 0, 3)
    expect(s.stage).toBe('open')
    expect(go(s, 1, 5)).toEqual([])
  })
  it('la punta de la seta queda arriba de su base y crece con ella', () => {
    const low = sporophyteTip(make({ grow: 0.2 }), 0, {}), high = sporophyteTip(make({ grow: 1 }), 0, {})
    expect(low.y).toBeGreaterThan(2)
    expect(high.y).toBeGreaterThan(low.y + 3)
  })
})
