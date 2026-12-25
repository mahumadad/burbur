import { describe, it, expect } from 'vitest'
import { CONFIG } from '../src/config.js'
import { createGlowcap, stepGlowcap, growthOf, lightOf, glowcapGeometry } from '../src/sim/glowcap.js'
import { createFungusSim } from '../src/sim/fungusWorld.js'
import { FUNGUS_LEXICON } from '../src/sim/narrator.js'

const cfg = CONFIG.fungus.glowcap
const DT = 0.1
const SPOT = { u: 0.1, v: 0 }
const life = cfg.budSec + cfg.growSec + cfg.glowSec + cfg.fadeSec

/** Corre `sec` segundos y anota [segundo, etapa] en cada cambio. */
function run(sec, place = () => SPOT) {
  const g = createGlowcap(cfg), log = []
  for (let i = 1; i <= sec / DT; i++) {
    const before = g.stage
    stepGlowcap(g, cfg, DT, place)
    if (g.stage !== before) log.push([i * DT, g.stage])
  }
  return { g, log }
}

describe('el hongo que brilla', () => {
  it('fructifica solo, antes del primer minuto, y recorre su ciclo en orden', () => {
    const { log } = run(cfg.firstAfter + life + 1)
    expect(log[0][0]).toBeLessThan(60)
    expect(log.map(([, s]) => s)).toEqual(['bud', 'grow', 'glow', 'fade', 'rest'])
  })
  it('vuelve a brotar tras descansar, en otro lugar del tronco', () => {
    const seen = []
    const { log } = run(cfg.firstAfter + life * 2 + cfg.restSec + 2, (seed) => { seen.push(seed); return SPOT })
    expect(log.filter(([, s]) => s === 'bud')).toHaveLength(2)
    expect(new Set(seen).size).toBe(2)
  })
  it('sin micelio donde brotar, espera', () => {
    expect(run(300, () => null).log).toEqual([])
  })
  it('crece sin saltos: de nada a entero, y al final se encoge', () => {
    const g = createGlowcap(cfg), sizes = []
    for (let t = 0; t < cfg.firstAfter + life + 1; t += DT) { stepGlowcap(g, cfg, DT, () => SPOT); sizes.push(growthOf(g, cfg)) }
    expect(Math.max(...sizes)).toBe(1)
    for (let i = 1; i < sizes.length; i++) expect(Math.abs(sizes[i] - sizes[i - 1])).toBeLessThan(0.05)
    expect(sizes.at(-1)).toBe(0)
  })
  it('brilla más cuando esporula que al asomar o al irse', () => {
    const at = (stage, t) => lightOf({ stage, t }, cfg)
    expect(at('rest', 0)).toBe(0)
    expect(at('glow', cfg.glowSec / 2)).toBeGreaterThan(at('bud', cfg.budSec / 2) * 2)
    expect(at('glow', cfg.glowSec / 2)).toBeGreaterThan(at('fade', cfg.fadeSec * 0.8) * 2)
  })
})

describe('forma del hongo que brilla', () => {
  const m = { size: 1, lean: 0.2, turn: 0.4, delay: 0 }
  const radius = (points) => Math.max(...points.map((p) => Math.hypot(p[0] - points.tip[0], p[2] - points.tip[2])))
  it('cerrado es una campana angosta; abierto, un paraguas más ancho que el pie', () => {
    const shut = glowcapGeometry(m, 1, 0), open = glowcapGeometry(m, 1, 1)
    const wide = (g) => radius(Object.assign([...g.rim], { tip: g.tip }))
    expect(wide(open)).toBeGreaterThan(wide(shut) * 1.8)
    expect(wide(open)).toBeGreaterThan(4)
  })
  it('tiene un estípite con cuerpo, del suelo al sombrero, no solo una línea', () => {
    const p = glowcapGeometry(m, 1, 1).foot.flat()
    expect(Math.min(...p.map((q) => q[1]))).toBeCloseTo(0, 5)
    expect(Math.max(...p.map((q) => q[1]))).toBeCloseTo(17, 5)
    const base = p.filter((q) => q[1] < 0.01).map((q) => Math.hypot(q[0], q[2]))
    expect(Math.min(...base)).toBeGreaterThan(0.6)
  })
  it('las láminas cuelgan por debajo del sombrero, entre el pie y el borde', () => {
    const g = glowcapGeometry(m, 1, 1)
    expect(g.gills.length).toBeGreaterThanOrEqual(10)
    for (const [a, b] of g.gills) for (const p of [a, b]) expect(p[1]).toBeLessThan(g.tip[1])
  })
  it('al nacer casi no mide, y no deja puntos rotos en ningún momento', () => {
    expect(glowcapGeometry(m, 0.05, 0).tip[1]).toBeLessThan(2)
    for (const grow of [0, 0.3, 1]) for (const open of [0, 0.5, 1]) {
      const g = glowcapGeometry(m, grow, open)
      const all = [...g.cap.flat(), ...g.stem.flat(), ...g.ribs.flat(), ...g.gills.flat()]
      expect(all.flat().every(Number.isFinite)).toBe(true)
    }
  })
})

describe('en el tronco', () => {
  const eco = { fog: 0.5, rain: 0, activity: 0.6, temperature: 30, gain: 1, weather: 'niebla' } // 30 °C: la gírgola no sale
  it('nace de una hifa viva, sobre el lomo, y el registro lo cuenta', () => {
    const sim = createFungusSim(CONFIG, { names: [], rand: Math.random })
    let born = null
    for (let t = 0; t < 90 && !born; t += 0.2) born = sim.step(0.2, eco).events.find((e) => e.type === 'glowcap') ?? null
    expect(born).toMatchObject({ kind: 'bud' })
    const { x, z, u, v } = sim.glowcap.spot
    expect(sim.net.nodes.some((n) => n.x === x && n.z === z)).toBe(true)
    expect(Math.abs(v)).toBeLessThan(sim.shape.logRAt(u) * 0.6)
    const said = FUNGUS_LEXICON.glowcap({}, born)
    expect(said.log).toMatch(/\p{L}+/u)
    expect(FUNGUS_LEXICON.glowcap({}, { kind: 'glow' }).log).not.toBe(said.log)
  })
})
