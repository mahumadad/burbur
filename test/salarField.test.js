import { describe, it, expect } from 'vitest'
import {
  EVENT_KINDS, createSalar, stepSalar, scareSalar, slotPosition, skyAt, ageOf,
} from '../src/sim/salarField.js'
import { inLagoon } from '../src/sim/lagoons.js'
import { CONFIG, slotClass } from '../src/worlds/salar/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const PHASES = Array.from({ length: 10 }, (_, i) => i * 0.63)
const ecoFor = (over = {}) => ({
  weather: 'despejado', seasonT: 0.35, activity: 0.7, windDir: 0.8, wind: 0.2,
  phaseIndex: 6, phaseT: 0, ...over,
})
function make(seed = 12) {
  const rand = seeded(seed)
  return { state: createSalar(CONFIG, slotClass, rand), rand }
}
function run(ctx, sec, over = {}, { dt = 0.05, each } = {}) {
  const events = []
  const eco = ecoFor(over)
  for (let i = 0; i < Math.round(sec / dt); i++) {
    const out = stepSalar(ctx.state, CONFIG, dt, eco, PHASES, ctx.rand)
    for (const e of out) events.push({ ...e, at: ctx.state.t })
    if (each) each(ctx.state)
  }
  return events
}
const kindsOf = (events) => new Set(events.filter((e) => e.kind).map((e) => e.kind))
const meanCrack = (state) => state.crust.edges.reduce((s, e) => s + e.crack, 0) / state.crust.edges.length

describe('individuos', () => {
  it('los 18 slots corresponden a un animal dibujado de su clase', () => {
    const { state } = make()
    const seen = new Set()
    for (let i = 0; i < 18; i++) {
      const p = slotPosition(state, i)
      expect(p.visible).toBe(true)
      for (const v of [p.x, p.y, p.z]) expect(Number.isFinite(v)).toBe(true)
      expect(p.kind).toBe(slotClass(i))
      seen.add(`${p.kind}:${p.index}`)
    }
    expect(seen.size).toBe(18)
  })
})

describe('el salar entero', () => {
  it.each(Object.keys(CONFIG.weathers))('aguanta %s sin valores rotos', (weather) => {
    const ctx = make()
    run(ctx, 60, { weather, phaseIndex: 2 })
    for (let i = 0; i < 18; i++) {
      const p = slotPosition(ctx.state, i)
      for (const v of [p.x, p.y, p.z]) expect(Number.isFinite(v)).toBe(true)
    }
    expect(Number.isFinite(meanCrack(ctx.state))).toBe(true)
  })

  it('el invierno altiplánico lo vuelve espejo y borra las grietas; al secarse vuelven', () => {
    const ctx = make()
    const dryCrack = meanCrack(ctx.state)
    const events = run(ctx, 80, { weather: 'invierno altiplánico' })
    expect(events.filter((e) => e.kind === 'mirror')).toHaveLength(1)
    expect(ctx.state.water.flood).toBe(1)
    expect(meanCrack(ctx.state)).toBeLessThan(0.05)
    run(ctx, 200)
    expect(meanCrack(ctx.state)).toBeGreaterThan(dryCrack * 0.9)
  })

  it('al agitar los flamencos despegan, se ven en el aire y regresan', () => {
    const ctx = make()
    ctx.state.flock.marchIn = 1e9
    run(ctx, 2)
    scareSalar(ctx.state, CONFIG, 1)
    ctx.state.fauna.fox.timer = 1e9 // que el zorro no la vuelva a espantar
    let top = 0
    const events = run(ctx, CONFIG.flock.flightSec + 25, {}, {
      each: (s) => { top = Math.max(top, slotPosition(s, 0).y) },
    })
    expect(top).toBeGreaterThan(8)
    const order = events.filter((e) => e.kind === 'takeoff' || e.kind === 'landing').map((e) => e.kind)
    expect(order.slice(0, 2)).toEqual(['takeoff', 'landing'])
    expect(slotPosition(ctx.state, 0).y).toBeLessThan(6)
  })

  it('al alba hay géiseres y marcha nupcial; a la larga el zorro captura y falla', () => {
    const ctx = make()
    const events = run(ctx, 600, { phaseIndex: 2 })
    const kinds = kindsOf(events)
    for (const k of ['geyser', 'march', 'catch', 'miss', 'takeoff', 'landing']) expect(kinds).toContain(k)
    for (const k of kinds) expect(EVENT_KINDS).toContain(k)
  })

  it('el zorro que se lanza sobre los flamencos los hace despegar', () => {
    const ctx = make()
    let flewOnMiss = 0, misses = 0
    for (let i = 0; i < 20000; i++) {
      const out = stepSalar(ctx.state, CONFIG, 0.05, ecoFor(), PHASES, ctx.rand)
      if (out.some((e) => e.kind === 'miss' && e.target === 'flamingo')) {
        misses++
        if (ctx.state.flock.mode === 'flee') flewOnMiss++
      }
    }
    expect(misses).toBeGreaterThan(0)
    expect(flewOnMiss).toBe(misses)
  })

  it('mientras comen, ningún flamenco se sale de la laguna aunque cambie la estación', () => {
    const ctx = make()
    let outside = 0, seen = 0
    for (const seasonT of [0.35, 0.8, 0.35]) {
      run(ctx, 100, { seasonT }, { each: (s) => {
        if (s.flock.mode !== 'feed') return
        seen++
        for (const b of s.flock.birds) if (!inLagoon(CONFIG.lagoons[0], b.x, b.z, s.water.spread)) outside++
      } })
    }
    expect(seen).toBeGreaterThan(100)
    expect(outside).toBe(0)
  })

  it('cada suceso dice quién fue cuando es un animal', () => {
    const ctx = make()
    const events = run(ctx, 600, { phaseIndex: 2 })
    for (const e of events.filter((x) => ['catch', 'miss'].includes(x.kind))) expect(slotClass(e.agentIdx)).toBe('predator')
    for (const e of events.filter((x) => ['takeoff', 'landing', 'march'].includes(x.kind))) {
      expect(slotClass(e.agentIdx)).toBe('flamingo')
    }
  })

  it('no inunda el registro: cada suceso respeta su cadencia', () => {
    const ctx = make()
    const last = {}
    const events = []
    for (let k = 0; k < 40; k++) {
      scareSalar(ctx.state, CONFIG, 1)
      events.push(...run(ctx, 4, { phaseIndex: 2 }))
    }
    let checked = 0
    for (const e of events.filter((x) => x.kind)) {
      if (last[e.kind] !== undefined) {
        expect(e.at - last[e.kind]).toBeGreaterThanOrEqual(CONFIG.cadence[e.kind] - 1e-6)
        checked++
      }
      last[e.kind] = e.at
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('emite notas con altura entre 0 y 1', () => {
    const pulses = run(make(), 30).filter((e) => e.type === 'pulse')
    expect(pulses.length).toBeGreaterThan(3)
    for (const p of pulses) {
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1)
    }
  })

  it('con tormenta eléctrica caen rayos; despejado, no', () => {
    let strikes = 0, calm = 0
    const count = (bucket) => (s) => { if (s.bolt.age === 0) bucket() }
    run(make(), 60, { weather: 'tormenta eléctrica' }, { each: count(() => strikes++) })
    run(make(), 60, {}, { each: count(() => calm++) })
    expect(strikes).toBeGreaterThan(2)
    expect(calm).toBe(0)
  })
})

describe('costra y lagunas', () => {
  it('al abrir el mundo ninguna cresta entra en el agua', () => {
    const { state } = make()
    const wet = state.crust.edges
      .filter((e) => e.crack > 0)
      .filter((e) => e.ridge.some((p) => CONFIG.lagoons.some((l) => inLagoon(l, p.x, p.z, 1))))
    expect(wet).toHaveLength(0)
    expect(state.crust.edges.filter((e) => e.crack === 1).length).toBeGreaterThan(state.crust.edges.length * 0.8)
  })
})

describe('agitar', () => {
  it('asusta a toda la fauna: la bandada despega y las vicuñas y gaviotas se alarman', () => {
    const ctx = make()
    run(ctx, 1)
    scareSalar(ctx.state, CONFIG)
    expect(ctx.state.flock.mode).toBe('flee')
    for (const v of ctx.state.fauna.vicunas) expect(v.alert).toBe(1)
    for (const g of ctx.state.fauna.gulls) expect(g.scare).toBe(1)
  })
})

describe('reloj y estación', () => {
  it('de noche hay estrellas, al mediodía sol y al alba vapor', () => {
    expect(skyAt(CONFIG, 0, 0).stars).toBeCloseTo(1, 2)
    expect(skyAt(CONFIG, 0, 0).day).toBeCloseTo(0, 2)
    expect(skyAt(CONFIG, 6, 0).stars).toBe(0)
    expect(skyAt(CONFIG, 6, 0).day).toBe(1)
    expect(skyAt(CONFIG, 2, 0).dawn).toBe(1)
    expect(skyAt(CONFIG, 6, 0).dawn).toBe(0)
    expect(skyAt(CONFIG, 9, 0).dusk).toBeGreaterThan(0.5)
  })

  it('el cielo cambia de a poco entre una fase y la siguiente', () => {
    for (let i = 0; i < 12; i++) {
      const end = skyAt(CONFIG, i, 0.999), next = skyAt(CONFIG, (i + 1) % 12, 0)
      for (const k of ['el', 'day', 'stars', 'dawn', 'dusk']) expect(end[k]).toBeCloseTo(next[k], 1)
    }
  })

  it('la estación es húmeda en verano y seca el resto', () => {
    expect(ageOf(CONFIG, 0.35).label).toBe('estación húmeda')
    expect(ageOf(CONFIG, 0.8).label).toBe('estación seca')
  })
})
