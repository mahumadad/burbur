import { describe, it, expect } from 'vitest'
import { createFlock, stepFlock, scareFlock, syncOrder } from '../src/sim/flamingos.js'
import { inLagoon } from '../src/sim/lagoons.js'
import { CONFIG } from '../src/worlds/salar/definition.js'

const P = CONFIG.flock
const lagoon = CONFIG.lagoons[0]
const TAU = Math.PI * 2

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
// Diez fases repartidas en la rueda: el enjambre totalmente desincronizado.
const SPREAD_PHASES = Array.from({ length: 10 }, (_, i) => (i / 10) * TAU)
const SYNC_PHASES = new Array(10).fill(1.1)

function make(seed = 5) {
  const rand = seeded(seed)
  const flock = createFlock(P, lagoon, rand)
  return { flock, rand }
}
function run(ctx, sec, { phases = SPREAD_PHASES, spread = 1, dt = 0.05, each } = {}) {
  const events = []
  for (let i = 0; i < Math.round(sec / dt); i++) {
    events.push(...stepFlock(ctx.flock, P, dt, { lagoon, spread, phases }, ctx.rand))
    if (each) each(ctx.flock)
  }
  return events
}
const centroid = (birds) => ({
  x: birds.reduce((s, b) => s + b.x, 0) / birds.length,
  z: birds.reduce((s, b) => s + b.z, 0) / birds.length,
})
const widest = (birds) => {
  const c = centroid(birds)
  return Math.max(...birds.map((b) => Math.hypot(b.x - c.x, b.z - c.z)))
}
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length
const noMarch = (ctx) => { ctx.flock.marchIn = 1e9; ctx.flock.since = -1e9 }

describe('flamencos comiendo', () => {
  it('la bandada es numerosa y parte dentro de la laguna', () => {
    const { flock } = make()
    expect(flock.birds).toHaveLength(P.count)
    expect(flock.birds.length).toBeGreaterThan(10)
    for (const b of flock.birds) expect(inLagoon(lagoon, b.x, b.z, 1)).toBe(true)
  })

  it('caminan en grupo: aunque partan dispersos se juntan y no se separan', () => {
    const ctx = make()
    noMarch(ctx)
    ctx.flock.birds.forEach((b, i) => {
      const a = (i / P.count) * TAU
      b.x = lagoon.x + Math.cos(a) * 13; b.z = lagoon.z + Math.sin(a) * 13
    })
    expect(widest(ctx.flock.birds)).toBeGreaterThan(P.groupRadius * 1.3)
    run(ctx, 30)
    let worst = 0
    run(ctx, 90, { each: (f) => { worst = Math.max(worst, widest(f.birds)) } })
    expect(worst).toBeLessThan(P.groupRadius * 1.5)
  })

  it('no se enciman', () => {
    const ctx = make()
    noMarch(ctx)
    run(ctx, 20)
    const birds = ctx.flock.birds
    let closest = Infinity
    birds.forEach((a, i) => birds.slice(i + 1).forEach((b) => {
      closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z))
    }))
    expect(closest).toBeGreaterThan(0.8)
  })

  it.each([1.12, 1, 0.9])('no salen de la laguna mientras comen (agua %s)', (spread) => {
    const ctx = make(9)
    noMarch(ctx)
    run(ctx, 5, { spread })
    let outside = 0
    run(ctx, 200, { spread, each: (f) => {
      for (const b of f.birds) if (!inLagoon(lagoon, b.x, b.z, spread)) outside++
    } })
    expect(outside).toBe(0)
  })

  it('la orilla los frena aunque la bandada tire hacia afuera', () => {
    const ctx = make()
    noMarch(ctx)
    const shore = { x: lagoon.x + lagoon.r * 2, z: lagoon.z }
    Object.assign(ctx.flock.anchor, shore)
    Object.assign(ctx.flock.goal, { x: shore.x + 5, z: shore.z })
    ctx.flock.goalIn = 1e9
    let outside = 0
    run(ctx, 60, { each: (f) => {
      for (const b of f.birds) if (!inLagoon(lagoon, b.x, b.z, 1)) outside++
    } })
    expect(Math.max(...ctx.flock.birds.map((b) => b.x))).toBeGreaterThan(lagoon.x + lagoon.r * 0.6)
    expect(outside).toBe(0)
  })

  it('el grupo se pasea por la laguna', () => {
    const ctx = make()
    noMarch(ctx)
    const from = centroid(ctx.flock.birds)
    let far = 0
    run(ctx, 120, { each: (f) => {
      const c = centroid(f.birds)
      far = Math.max(far, Math.hypot(c.x - from.x, c.z - from.z))
    } })
    expect(far).toBeGreaterThan(3)
  })

  it('comen repartidos por la laguna, con espacio para cada silueta', () => {
    const ctx = make()
    noMarch(ctx)
    run(ctx, 30)
    const gaps = [], reach = []
    run(ctx, 90, { each: (f) => {
      const near = f.birds.map((a) => Math.min(...f.birds.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z))))
      gaps.push(mean(near))
      reach.push(widest(f.birds))
    } })
    expect(mean(gaps)).toBeGreaterThan(4.6)
    expect(mean(reach)).toBeGreaterThan(lagoon.r * 0.5)
  })

  it('mientras unos filtran, otros se yerguen con el cuello en S', () => {
    const ctx = make()
    noMarch(ctx)
    run(ctx, 5)
    let samples = 0, mixed = 0, i = 0
    run(ctx, 120, { each: (f) => {
      if (i++ % 20) return
      samples++
      const up = f.birds.filter((b) => b.neck < 0.35).length
      const down = f.birds.filter((b) => b.neck > 0.7).length
      if (up >= 3 && down >= f.birds.length / 2) mixed++
    } })
    expect(mixed / samples).toBeGreaterThan(0.85)
  })

  it('filtran con el cuello abajo, sin moverse de su sitio los pies del suelo', () => {
    const ctx = make()
    noMarch(ctx)
    run(ctx, 20)
    expect(ctx.flock.mode).toBe('feed')
    expect(mean(ctx.flock.birds.map((b) => b.neck))).toBeGreaterThan(0.7)
    for (const b of ctx.flock.birds) expect(b.y).toBe(0)
  })
})

describe('marcha nupcial', () => {
  const march = (phases) => {
    const ctx = make()
    ctx.flock.marchIn = 0
    const events = run(ctx, 6, { phases })
    return { ctx, events }
  }

  it('forman filas con el cuello arriba y miran hacia el mismo lado', () => {
    const { ctx, events } = march(SPREAD_PHASES)
    expect(events).toEqual(['march'])
    expect(ctx.flock.mode).toBe('march')
    expect(mean(ctx.flock.birds.map((b) => b.neck))).toBeLessThan(0.15)
    const hx = mean(ctx.flock.birds.map((b) => Math.sin(b.heading)))
    const hz = mean(ctx.flock.birds.map((b) => Math.cos(b.heading)))
    expect(Math.hypot(hx, hz)).toBeGreaterThan(0.95)
    expect(widest(ctx.flock.birds)).toBeLessThan(P.groupRadius)
  })

  it('giran la cabeza al ritmo de la fase de cada uno', () => {
    const together = march(SYNC_PHASES).ctx.flock.birds
    expect(new Set(together.map((b) => b.head.toFixed(5))).size).toBe(1)
    expect(Math.abs(together[0].head)).toBeGreaterThan(0.1)
    const apart = march(SPREAD_PHASES).ctx.flock.birds
    // Diez fases repartidas parejo tienen exactamente cinco senos distintos.
    expect(new Set(apart.slice(0, 10).map((b) => b.head.toFixed(5))).size).toBe(5)
  })

  it('se arma sola cuando el enjambre se sincroniza', () => {
    const synced = make()
    synced.flock.marchIn = 1e9
    expect(run(synced, P.marchCooldown + 2, { phases: SYNC_PHASES })).toContain('march')
    const loose = make()
    loose.flock.marchIn = 1e9
    expect(run(loose, P.marchCooldown + 2)).not.toContain('march')
  })

  it('termina, vuelven a comer y no salen de la laguna', () => {
    const ctx = make()
    ctx.flock.marchIn = 0
    let outside = 0
    const events = run(ctx, P.marchSec + 3, { each: (f) => {
      for (const b of f.birds) if (!inLagoon(lagoon, b.x, b.z, 1)) outside++
    } })
    expect(events).toEqual(['march'])
    expect(ctx.flock.mode).toBe('feed')
    expect(outside).toBe(0)
  })

  it('mide la sincronía del enjambre', () => {
    expect(syncOrder(SYNC_PHASES)).toBeCloseTo(1, 6)
    expect(syncOrder(SPREAD_PHASES)).toBeCloseTo(0, 6)
  })
})

describe('susto y regreso', () => {
  const scared = () => {
    const ctx = make()
    noMarch(ctx)
    run(ctx, 5)
    scareFlock(ctx.flock, P)
    return ctx
  }

  it('despegan en bandada con las alas abiertas', () => {
    const ctx = scared()
    const events = run(ctx, P.flightSec * 0.6)
    expect(events).toEqual(['takeoff'])
    for (const b of ctx.flock.birds) {
      expect(b.y).toBeGreaterThan(4)
      expect(b.open).toBeGreaterThan(0.9)
    }
    expect(widest(ctx.flock.birds)).toBeLessThan(P.flightRadius * 1.6)
  })

  it('vuelven a la laguna y siguen comiendo', () => {
    const ctx = scared()
    const events = run(ctx, P.flightSec + 25)
    expect(events).toEqual(['takeoff', 'landing'])
    expect(ctx.flock.mode).toBe('feed')
    for (const b of ctx.flock.birds) {
      expect(b.y).toBe(0)
      expect(b.open).toBeLessThan(0.05)
      expect(inLagoon(lagoon, b.x, b.z, 1)).toBe(true)
    }
  })

  it('un segundo susto en el aire alarga el vuelo sin despegar de nuevo', () => {
    const ctx = scared()
    run(ctx, P.flightSec - 2)
    scareFlock(ctx.flock, P)
    const events = run(ctx, 4)
    expect(events).toEqual([])
    expect(ctx.flock.mode).toBe('flee')
  })

  it('el vuelo avanza según dt', () => {
    const fly = (dt) => {
      const ctx = make()
      noMarch(ctx)
      scareFlock(ctx.flock, P)
      run(ctx, 6, { dt })
      return ctx.flock.birds[0]
    }
    const coarse = fly(0.05), fine = fly(0.01)
    expect(Math.hypot(coarse.x - fine.x, coarse.y - fine.y, coarse.z - fine.z)).toBeLessThan(1.5)
  })
})
