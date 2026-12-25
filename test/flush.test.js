import { describe, it, expect } from 'vitest'
import { CONFIG } from '../src/config.js'
import { createFlush, stepFlush, bodyOf, FORMS, DROOP } from '../src/sim/flush.js'
import { FUNGUS_LEXICON } from '../src/sim/narrator.js'
import { createFungusSim } from '../src/sim/fungusWorld.js'

const cfg = CONFIG.fungus.flush
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
const FLAT = (kind, near) => ({ x: (near?.x ?? 0) + 1, y: 0, z: near?.z ?? 0, up: [0, 1, 0] })
const run = (f, sec, ctx = {}, each = () => {}) => {
  const events = []
  for (let t = 0; t < sec; t += 0.1) { events.push(...stepFlush(f, cfg, 0.1, { moisture: 0.6, place: FLAT, ...ctx })); each(t) }
  return events
}
const bodies = (f) => f.troops.flatMap((t) => t.members.map((m) => bodyOf(t, m, cfg)))
const standing = (f) => bodies(f).filter((b) => b.grow > 0.8 && b.wilt < 0.3).length

describe('hongos fructificando en Micelio', () => {
  it('desde el primer minuto y siempre hay hartos hongos de pie', () => {
    const f = createFlush(cfg, seeded(4))
    run(f, 45)
    let least = Infinity
    run(f, 600, {}, () => { least = Math.min(least, standing(f)) })
    expect(least).toBeGreaterThan(12)
  })
  it('cada tropa nace, se abre, se marchita y vuelve a brotar en otro lado', () => {
    const f = createFlush(cfg, seeded(5))
    const seen = f.troops.map(() => new Set()), births = f.troops.map((t) => t.births)
    let n = 0
    const place = () => ({ x: ++n, y: 0, z: 0, up: [0, 1, 0] })
    run(f, 500, { place }, () => f.troops.forEach((t, i) => seen[i].add(t.stage)))
    seen.forEach((s, i) => {
      expect([...s].sort()).toEqual(['fade', 'grow', 'rest', 'stand'])
      expect(f.troops[i].births).toBeGreaterThan(births[i] + 1)
    })
  })
  it('crecen sin saltos y el sombrero se abre después de levantarse', () => {
    const f = createFlush(cfg, seeded(6))
    run(f, 20)
    let last = new Map()
    run(f, 400, {}, () => {
      const now = new Map()
      for (const t of f.troops) for (const [i, m] of t.members.entries()) {
        const b = bodyOf(t, m, cfg), id = `${t.id}/${t.births}/${i}`
        for (const v of [b.grow, b.open, b.wilt]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
        expect(b.open).toBeLessThanOrEqual(b.grow + 1e-9)
        if (last.has(id)) expect(Math.abs(b.grow - last.get(id))).toBeLessThan(0.06)
        now.set(id, b.grow)
      }
      last = now
    })
  })
  it('la humedad los apura', () => {
    const born = (moisture) => { const f = createFlush(cfg, seeded(7)); run(f, 600, { moisture }); return f.troops.reduce((a, t) => a + t.births, 0) }
    expect(born(1)).toBeGreaterThan(born(0) * 1.2)
  })
  it('sin dónde brotar, espera sin romperse', () => {
    const f = createFlush(cfg, seeded(8))
    run(f, 200, { place: () => null })
    expect(f.troops.every((t) => t.stage === 'rest')).toBe(true)
    run(f, 60)
    expect(standing(f)).toBeGreaterThan(5)
  })
  it('avisa cuando una tropa se abre, sin inundar el registro', () => {
    const f = createFlush(cfg, seeded(9))
    const events = run(f, 600)
    expect(events.length).toBeGreaterThan(5)
    expect(events.length).toBeLessThan(40)
    for (const e of events) expect(Object.keys(FORMS)).toContain(e.form)
    const said = Object.keys(FORMS).map((form) => FUNGUS_LEXICON.flush({}, { type: 'flush', form }).log)
    expect(new Set(said).size).toBe(Object.keys(FORMS).length)
  })
})

describe('el estípite', () => {
  it('todas las formas tienen un pie que se ve: largo bajo el sombrero y con cuerpo', () => {
    for (const [name, { build: [tall, wide, cap, foot] }] of Object.entries(FORMS)) {
      expect(tall - cap * DROOP, name).toBeGreaterThan(tall * 0.7)
      expect(foot * 2, `${name}: grosor`).toBeGreaterThan(tall * 0.09)
      expect(foot, `${name}: más angosto que el sombrero`).toBeLessThan(wide * 0.35)
    }
  })
})

describe('dónde brotan', () => {
  const eco = { fog: 0.6, rain: 0.4, activity: 0.7, temperature: 12, gain: 0.8, windDir: 0 }
  const sim = createFungusSim(CONFIG, { names: [], rand: seeded(3) })
  for (let i = 0; i < 700; i++) sim.step(0.1, eco)
  const R = CONFIG.world.radius
  const all = sim.flush.troops.flatMap((t) => t.members.map((m) => ({ ...m, form: t.form })))

  it('hay hongos en el tronco y también en la tierra', () => {
    const wood = all.filter((m) => sim.shape.onLogXZ(m.x / R, m.z / R)).length
    expect(wood).toBeGreaterThan(8)
    expect(all.length - wood).toBeGreaterThan(8)
  })
  it('ninguno flota ni queda enterrado: la base toca la madera o el suelo', () => {
    for (const m of all) {
      expect(Math.abs(m.y - sim.shape.surfaceY(m.x / R, m.z / R)), m.form).toBeLessThan(0.6)
      expect(Math.hypot(...m.up)).toBeCloseTo(1, 5)
      expect(m.up[1], 'nunca cabeza abajo').toBeGreaterThan(0.2)
    }
  })
  it('todos caben en la isla de tierra', () => {
    for (const m of all) expect(Math.hypot(m.x, m.z)).toBeLessThan(R * 1.12)
  })
})
