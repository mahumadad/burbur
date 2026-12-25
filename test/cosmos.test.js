import { describe, it, expect } from 'vitest'
import { CONFIG, CENSUS, LEXICON, PROFILE, slotClass } from '../src/worlds/cosmos/definition.js'
import { EVENT_KINDS } from '../src/sim/solarSystem.js'
import { createCensus } from '../src/sim/agents.js'
import { createEcosystem } from '../src/sim/ecosystem.js'
import { createEventEngine } from '../src/sim/events.js'
import { narrate } from '../src/sim/narrator.js'

const TYPES = ['planet', 'comet', 'asteroid', 'moon', 'sky']
const count = (type) => Array.from({ length: 18 }, (_, i) => slotClass(i)).filter((t) => t === type).length

describe('censo y slots de COSMOS', () => {
  it('los 18 slots reciben un tipo válido que coincide con lo que se dibuja', () => {
    for (let i = 0; i < 18; i++) expect(TYPES).toContain(slotClass(i))
    expect(count('planet')).toBe(CONFIG.planets.length)
    expect(count('comet')).toBe(CONFIG.comets.count)
    expect(count('moon')).toBe(CONFIG.planets.reduce((n, p) => n + p.moons.length, 0))
    expect(count('asteroid')).toBe(CONFIG.asteroids.length)
  })

  it('cada slot recibe un nombre de su clase', () => {
    const { visible } = createCensus(CENSUS, 18, Math.random, null, slotClass)
    for (let i = 0; i < 18; i++) expect(visible[i].type).toBe(slotClass(i))
  })

  it('usa tipos válidos y el paisaje está marcado static', () => {
    for (const a of CENSUS) expect(TYPES).toContain(a.type)
    for (const a of CENSUS.filter((x) => x.type === 'sky')) expect(a.static).toBe(true)
  })
})

describe('perfil de COSMOS', () => {
  it('tiene 12 fases y entre 5 y 7 vientos, todos con datos finitos', () => {
    expect(PROFILE.phases).toHaveLength(12)
    expect(PROFILE.phaseData).toHaveLength(12)
    expect(PROFILE.weathers.length).toBeGreaterThanOrEqual(5)
    expect(PROFILE.weathers.length).toBeLessThanOrEqual(7)
    for (const p of PROFILE.phaseData) {
      for (const v of [p.act, p.temp, p.gain, ...p.light]) expect(Number.isFinite(v)).toBe(true)
      expect(p.light).toHaveLength(3)
    }
    for (const w of PROFILE.weathers) {
      const d = PROFILE.weatherData[w]
      for (const k of ['act', 'tension', 'temp', 'rain', 'fog']) expect(Number.isFinite(d[k])).toBe(true)
      for (const k of ['ion', 'dust', 'corona', 'kink', 'grain']) expect(Number.isFinite(CONFIG.winds[w][k])).toBe(true)
    }
  })

  it('el ecosistema recorre las 12 fases con temperatura finita', () => {
    const eco = createEcosystem({ dayLengthSec: 120, weatherMinSec: 10, weatherMaxSec: 20, startPhase: 0 })
    eco.setProfile(PROFILE)
    const seen = new Set()
    for (let i = 0; i < 120; i++) {
      const s = eco.update(1)
      seen.add(s.phase)
      expect(Number.isFinite(s.temperature)).toBe(true)
      expect(PROFILE.weathers).toContain(s.weather)
    }
    expect(seen.size).toBe(12)
  })
})

describe('léxico de COSMOS', () => {
  const ctx = { phase: 'periastro', weather: 'llamarada' }

  it('cada suceso que emite la simulación tiene su frase', () => {
    for (const kind of EVENT_KINDS) {
      expect(typeof LEXICON.byKind[kind]).toBe('function')
      const out = narrate({ type: 'moment', kind, agent: 'Lenga', agentType: 'planet' }, ctx, () => 0.5, LEXICON)
      expect(out.log.length).toBeGreaterThan(0)
      expect(out.short.length).toBeGreaterThan(0)
      expect(out.log).not.toMatch(/undefined/)
    }
  })

  it('narra todos los tipos de evento del motor sin huecos', () => {
    const pop = createCensus(CENSUS, 18, Math.random, null, slotClass)
    for (const a of pop.census) expect(LEXICON.actions[a.type]).toBeDefined()
    const engine = createEventEngine(pop, { baseRate: 40, ambientProb: 0.35, lexicon: LEXICON })
    const types = new Set()
    for (let i = 0; i < 400; i++) {
      for (const e of engine.update(0.5, { time: i, ...ctx, activity: 1, changedTime: i % 40 === 0, changedWeather: false })) {
        types.add(e.type)
        expect(e.log).not.toMatch(/undefined|NaN/)
      }
    }
    expect([...types]).toEqual(expect.arrayContaining(['sound', 'overview', 'shift', 'conflict', 'moment']))
  })
})
