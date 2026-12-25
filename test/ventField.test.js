import { describe, it, expect } from 'vitest'
import {
  createField, stepField, scareField, slotPosition, ageOf, EVENT_KINDS,
} from '../src/sim/ventField.js'
import { CONFIG, slotClass } from '../src/worlds/vent/definition.js'
import { aliveCount } from '../src/sim/plume.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const eco = (weather = 'calma', extra = {}) => ({
  weather, seasonT: 0.6, activity: 0.7, windDir: 0, wind: 0, ...extra,
})
const make = (seed = 41) => {
  const rand = seeded(seed)
  return { rand, state: createField(CONFIG, slotClass, rand) }
}
function run({ state, rand }, seconds, ecoNow = eco(), dt = 0.05) {
  const events = []
  for (let i = 0; i < Math.round(seconds / dt); i++) events.push(...stepField(state, CONFIG, dt, ecoNow, rand))
  return events
}
const ofKind = (events, kind) => events.filter((e) => e.kind === kind)

describe('pulso de la fuente', () => {
  it('suena como nota con altura entre 0 y 1, sin inundar', () => {
    const pulses = run(make(), 30).filter((e) => e.type === 'pulse')
    expect(pulses.length).toBeGreaterThan(5)
    expect(pulses.length).toBeLessThan(40)
    for (const p of pulses) {
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1)
    }
  })

  it('las chimeneas sueltan humo', () => {
    const world = make()
    run(world, 8)
    expect(aliveCount(world.state.plume)).toBeGreaterThan(150)
  })
})

describe('sucesos', () => {
  it('la chimenea grande se derrumba en los primeros dos minutos y levanta una ola', () => {
    const world = make()
    const events = run(world, 120)
    expect(ofKind(events, 'collapse').length).toBeGreaterThanOrEqual(1)
    expect(ofKind(events, 'wave').length).toBeGreaterThanOrEqual(1)
    expect(world.state.chimneys[0].collapses).toBeGreaterThanOrEqual(1)
  })

  it('el temblor sacude, esconde penachos y respeta su cadencia', () => {
    const world = make()
    run(world, 1)
    const events = run(world, 1, eco('temblor'))
    expect(ofKind(events, 'quake')).toHaveLength(1)
    expect(ofKind(events, 'wave')).toHaveLength(1)
    expect(world.state.shake).toBeGreaterThan(0)
    expect(world.state.worms.filter((w) => w.ext < 1).length).toBeGreaterThan(10)
    const later = run(world, 90, eco('temblor'))
    expect(ofKind(later, 'quake').length).toBeGreaterThanOrEqual(1)
    expect(ofKind(later, 'quake').length).toBeLessThanOrEqual(90 / CONFIG.cadence.quake + 1)
  })

  it('agitar esconde los penachos en ola y avisa una vez', () => {
    const world = make()
    run(world, 1)
    scareField(world.state, 1, world.rand)
    const events = run(world, 2)
    expect(ofKind(events, 'wave')).toHaveLength(1)
    expect(world.state.worms.every((w) => w.ext < 1)).toBe(true)
    expect(world.state.life.every((c) => c.flee > 0)).toBe(true)
  })

  it('avisa cuando cae alimento o una ballena', () => {
    const world = make()
    world.state.fall.nextFood = 0.1
    expect(ofKind(run(world, 1), 'foodfall')).toHaveLength(1)
    const other = make()
    other.state.fall.nextWhale = 0.1
    expect(ofKind(run(other, 1), 'whalefall')).toHaveLength(1)
    expect(other.state.fall.kind).toBe('whalefall')
  })

  it('solo emite sucesos conocidos y aguanta todos los climas sin NaN', () => {
    const world = make()
    for (const w of Object.keys(CONFIG.weathers)) {
      for (const e of run(world, 40, eco(w, { windDir: 2 }))) {
        const known = e.type === 'pulse' || EVENT_KINDS.includes(e.kind)
        expect(known).toBe(true)
      }
    }
    for (let i = 0; i < 18; i++) {
      const p = slotPosition(world.state, i, {})
      for (const v of [p.x, p.y, p.z]) expect(Number.isFinite(v)).toBe(true)
    }
    const { plume } = world.state
    for (let i = 0; i < plume.n; i++) expect(Number.isFinite(plume.x[i] + plume.y[i] + plume.temp[i])).toBe(true)
  })

  it('la edad de la fuente sale de la estación', () => {
    expect(ageOf(CONFIG, 0).label).toBe(CONFIG.ages[0].label)
    expect(ageOf(CONFIG, 0.99).label).toBe(CONFIG.ages.at(-1).label)
    expect(ageOf(CONFIG, 1.01).label).toBe(CONFIG.ages[0].label)
  })
})

describe('cadencia de los avisos', () => {
  it('agitar varias veces seguidas no repite el aviso de la ola', () => {
    const world = make()
    const events = []
    for (let k = 0; k < 3; k++) {
      scareField(world.state, 1, world.rand)
      events.push(...run(world, 0.5))
    }
    expect(ofKind(events, 'wave')).toHaveLength(1)
  })
})

describe('temblor', () => {
  it('sacude una vez y descansa, no en cada cuadro', () => {
    const { state, rand } = make()
    let shakes = 0
    for (let i = 0; i < 100; i++) {
      stepField(state, CONFIG, 0.05, eco('temblor'), rand)
      if (state.quake.left === CONFIG.quake.sec) shakes++ // recién disparado
    }
    expect(shakes).toBe(1)
  })
})
