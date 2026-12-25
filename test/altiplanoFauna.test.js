import { describe, it, expect } from 'vitest'
import { createFauna, stepFauna, scareFauna } from '../src/sim/altiplanoFauna.js'
import { inLagoon } from '../src/sim/lagoons.js'
import { CONFIG } from '../src/worlds/salar/definition.js'

const P = CONFIG.fauna
const lagoons = CONFIG.lagoons

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
function make(seed = 4) {
  const rand = seeded(seed)
  return { fauna: createFauna(CONFIG, rand), rand }
}
const flock = { x: 0, z: 0, airborne: false }
function run(ctx, sec, { dt = 0.05, spread = 1, flamingos = flock, each } = {}) {
  const events = []
  for (let i = 0; i < Math.round(sec / dt); i++) {
    const out = stepFauna(ctx.fauna, CONFIG, dt, { spread, flamingos }, ctx.rand)
    events.push(...out)
    if (each) each(ctx.fauna, out)
  }
  return events
}
const wet = (x, z, spread = 1) => lagoons.some((l) => inLagoon(l, x, z, spread))

describe('vicuñas', () => {
  it('pastan juntas, fuera del agua y dentro del campo', () => {
    const ctx = make()
    let bad = 0, worst = 0
    run(ctx, 20)
    run(ctx, 200, { spread: 1.12, each: (f) => {
      const cx = f.vicunas.reduce((s, v) => s + v.x, 0) / f.vicunas.length
      const cz = f.vicunas.reduce((s, v) => s + v.z, 0) / f.vicunas.length
      for (const v of f.vicunas) {
        if (wet(v.x, v.z, 1.12) || Math.hypot(v.x, v.z) > CONFIG.field.radius) bad++
        worst = Math.max(worst, Math.hypot(v.x - cx, v.z - cz))
      }
    } })
    expect(bad).toBe(0)
    expect(worst).toBeLessThan(P.vicunas.herdRadius * 2)
  })

  it('ante un susto corren y después se calman', () => {
    const ctx = make()
    run(ctx, 10)
    const before = ctx.fauna.vicunas.map((v) => ({ x: v.x, z: v.z }))
    scareFauna(ctx.fauna, CONFIG)
    run(ctx, 2)
    const moved = ctx.fauna.vicunas.map((v, i) => Math.hypot(v.x - before[i].x, v.z - before[i].z))
    expect(Math.min(...moved)).toBeGreaterThan(3)
    expect(ctx.fauna.vicunas.every((v) => v.alert > 0.3)).toBe(true)
    run(ctx, 30)
    expect(ctx.fauna.vicunas.every((v) => v.alert < 0.1)).toBe(true)
  })
})

describe('zorro culpeo y vizcacha', () => {
  it('nunca entra a las lagunas', () => {
    const ctx = make()
    let bad = 0
    run(ctx, 400, { spread: 1.12, each: (f) => { if (wet(f.fox.x, f.fox.z, 1.12)) bad++ } })
    expect(bad).toBe(0)
  })

  it('acecha agazapado, acercándose, antes de lanzarse', () => {
    const ctx = make()
    ctx.fauna.fox.timer = 0
    // Solo la primera cacería: en la siguiente la presa puede estar más lejos.
    let first = null, last = null, crouch = 0, next = null
    run(ctx, 40, { each: (f) => {
      if (next !== null) return
      if (f.fox.mode !== 'stalk') {
        if (first !== null) next = f.fox.mode
        return
      }
      const d = Math.hypot(f.fox.tx - f.fox.x, f.fox.tz - f.fox.z)
      first ??= d
      last = d
      crouch = Math.max(crouch, f.fox.crouch)
    } })
    expect(first).not.toBeNull()
    expect(last).toBeLessThan(first)
    expect(crouch).toBeGreaterThan(0.8)
    expect(next).toBe('pounce')
  })

  it('a veces captura y a veces falla, y ronda a los flamencos', () => {
    const ctx = make()
    const events = run(ctx, 900)
    expect(events.some((e) => e.kind === 'catch')).toBe(true)
    expect(events.some((e) => e.kind === 'miss' && e.target === 'vizcacha')).toBe(true)
    expect(events.some((e) => e.kind === 'miss' && e.target === 'flamingo')).toBe(true)
  })

  it('al capturar se lleva la vizcacha, y más tarde aparece otra', () => {
    const ctx = make()
    let caughtAt = null
    for (let i = 0; i < 40000 && caughtAt === null; i++) {
      const out = stepFauna(ctx.fauna, CONFIG, 0.05, { spread: 1, flamingos: flock }, ctx.rand)
      if (out.some((e) => e.kind === 'catch')) caughtAt = i
    }
    expect(caughtAt).not.toBeNull()
    expect(ctx.fauna.fox.carry).toBe(true)
    expect(ctx.fauna.vizcacha.mode).toBe('gone')
    run(ctx, P.vizcacha.respawnSec + 1)
    expect(ctx.fauna.vizcacha.mode).not.toBe('gone')
    expect(ctx.fauna.fox.carry).toBe(false)
  })

  it('no caza flamencos que están en el aire', () => {
    const ctx = make()
    const events = run(ctx, 600, { flamingos: { x: 0, z: 0, airborne: true } })
    expect(events.filter((e) => e.target === 'flamingo')).toEqual([])
  })
})

describe('gaviotas y suri', () => {
  it('las gaviotas vuelan en círculo sobre la laguna', () => {
    const ctx = make()
    let bad = 0, travelled = 0
    let prev = { x: ctx.fauna.gulls[0].x, z: ctx.fauna.gulls[0].z }
    run(ctx, 100, { each: (f) => {
      for (const g of f.gulls) if (g.y < 1 || g.y > 25 || Math.hypot(g.x, g.z) > CONFIG.field.radius) bad++
      travelled += Math.hypot(f.gulls[0].x - prev.x, f.gulls[0].z - prev.z)
      prev = { x: f.gulls[0].x, z: f.gulls[0].z }
    } })
    expect(bad).toBe(0)
    expect(travelled).toBeGreaterThan(100)
  })

  it('el suri corre a ratos sin meterse al agua', () => {
    const ctx = make()
    const modes = new Set()
    let bad = 0
    run(ctx, 200, { spread: 1.12, each: (f) => {
      modes.add(f.suri.mode)
      if (wet(f.suri.x, f.suri.z, 1.12) || Math.hypot(f.suri.x, f.suri.z) > CONFIG.field.radius) bad++
    } })
    expect(modes.has('run')).toBe(true)
    expect(modes.size).toBeGreaterThan(1)
    expect(bad).toBe(0)
  })

  it('todo avanza según dt, no por cuadro', () => {
    const walk = (dt) => {
      const ctx = make()
      run(ctx, 5, { dt })
      return ctx.fauna.gulls[0]
    }
    const coarse = walk(0.05), fine = walk(0.01)
    expect(Math.hypot(coarse.x - fine.x, coarse.z - fine.z)).toBeLessThan(0.5)
  })
})
