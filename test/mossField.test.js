import { describe, it, expect, beforeAll } from 'vitest'
import {
  EVENT_KINDS, createMoss, stepMoss, scareMoss, slotPosition, slotMood, surfaceAt, dropBig, airTarget,
} from '../src/sim/mossField.js'
import { stepMite } from '../src/sim/mossFauna.js'
import { meanOpen, openAt } from '../src/sim/moisture.js'
import { createEcosystem } from '../src/sim/ecosystem.js'
import { CONFIG, PROFILE, slotClass } from '../src/worlds/moss/definition.js'
import { CONFIG as APP } from '../src/config.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const ecoFor = (weather, phaseIndex = 6, over = {}) => ({
  weather, phaseIndex, phaseT: 0, seasonT: 0.35, activity: 0.6, temperature: 18,
  rain: PROFILE.weatherData[weather].rain, fog: PROFILE.weatherData[weather].fog, ...over,
})
const DRY = ecoFor('sequía'), WET = ecoFor('aguacero')
function make(seed = 7) {
  const rand = seeded(seed)
  return { state: createMoss(CONFIG, slotClass, rand), rand }
}
function run({ state, rand }, sec, eco, each = () => {}, dt = 0.05) {
  const events = []
  for (let i = 0; i < Math.round(sec / dt); i++) {
    const out = stepMoss(state, CONFIG, dt, eco, rand)
    events.push(...out)
    each(state, out)
  }
  return events
}
const kinds = (events) => events.filter((e) => e.kind).map((e) => e.kind)
/** Nadie estorba: ni gotas grandes ni cazadores. */
const calm = (m) => { m.state.bigWait = 1e9; for (const a of m.state.mites) a.wait = 1e9; return m }

describe('población de MUSGO', () => {
  it('18 individuos de su clase y colémbolos de fondo', () => {
    const { state } = make()
    expect(state.slots.map((s) => s.type)).toEqual(Array.from({ length: 18 }, (_, i) => slotClass(i)))
    expect(state.springtails.length).toBe(state.slots.filter((s) => s.type === 'springtail').length + CONFIG.springtail.extras)
  })
  it('la posición de cada slot es la de su bicho', () => {
    const { state } = make()
    state.slots.forEach((s, i) => {
      const p = slotPosition(state, i, {})
      expect([p.x, p.y, p.z]).toEqual([s.x, s.y, s.z])
    })
  })
})

describe('el agua manda', () => {
  it('en sequía se seca y con aguacero se reabre', () => {
    const m = calm(make())
    run(m, 80, DRY)
    expect(meanOpen(m.state.wet)).toBeLessThan(0.15)
    run(m, 25, WET)
    expect(meanOpen(m.state.wet)).toBeGreaterThan(0.9)
  })
  it('de noche, con rocío, se humedece sin que llueva', () => {
    const m = calm(make())
    run(m, 80, DRY)
    run(m, 90, ecoFor('rocío', 1))
    expect(meanOpen(m.state.wet)).toBeGreaterThan(0.6)
  })
  it('una sequía larga seca el musgo aunque sea de noche', () => {
    const m = calm(make())
    run(m, 110, ecoFor('sequía', 11))
    expect(meanOpen(m.state.wet)).toBeLessThan(0.3)
  })
  it('el brillo en pantalla de un clima no cambia cuánto seca', () => {
    const dark = { ...CONFIG, weathers: { ...CONFIG.weathers, 'sequía': { ...CONFIG.weathers['sequía'], power: 0.1 } } }
    const [a, b] = [CONFIG, dark].map((cfg) => {
      const { state, rand } = make()
      for (let i = 0; i < 400; i++) stepMoss(state, cfg, 0.05, DRY, rand)
      return meanOpen(state.wet)
    })
    expect(a).toBe(b)
  })
  it('los pozos de agua crecen con la lluvia y se achican al sol', () => {
    const m = calm(make())
    run(m, 60, WET)
    const full = m.state.pools.map((p) => p.r)
    run(m, 120, DRY)
    m.state.pools.forEach((p, i) => expect(p.r).toBeLessThan(full[i] * 0.6))
  })
  it('la estación cuenta: en sequía estival se seca antes que en las lluvias', () => {
    const after = (seasonT) => { const m = calm(make()); run(m, 25, ecoFor('sequía', 6, { seasonT })); return meanOpen(m.state.wet) }
    expect(after(0.35)).toBeLessThan(after(0.85) - 0.1)
  })
  it('el pasto seco baja y el mojado sube', () => {
    const m = calm(make())
    const c = CONFIG.cushions[0]
    const wet = surfaceAt(m.state, CONFIG, c.x, c.z)
    run(m, 80, DRY)
    expect(surfaceAt(m.state, CONFIG, c.x, c.z)).toBeLessThan(wet - 0.3)
  })
})

describe('la gota grande', () => {
  it('moja donde cae, salpica y empuja a los que están cerca', () => {
    const m = calm(make())
    run(m, 80, DRY)
    const bear = m.state.bears[0], far = m.state.bears[1]
    Object.assign(bear, { x: 1.5, z: 5, mode: 'walk' })
    Object.assign(far, { x: -14, z: 8, mode: 'walk' })
    dropBig(m.state, CONFIG, 0, 5)
    const events = run(m, 3, DRY)
    expect(kinds(events)).toContain('drop')
    expect(bear.x).toBeGreaterThan(3)
    expect(Math.abs(far.x + 14)).toBeLessThan(2.5)
    run(m, 5, DRY)
    expect(openAt(m.state.wet, 0, 5)).toBeGreaterThan(0.7)
    expect(openAt(m.state.wet, 24, -20)).toBeLessThan(0.2)
  })
  it('no moja antes de tocar el suelo', () => {
    const m = calm(make())
    run(m, 80, DRY)
    const before = openAt(m.state.wet, 0, 5)
    dropBig(m.state, CONFIG, 0, 5)
    run(m, 0.6, DRY)
    expect(m.state.falling.some((d) => d.active && d.big)).toBe(true)
    expect(openAt(m.state.wet, 0, 5)).toBeLessThanOrEqual(before + 0.01)
  })
})

describe('tardígrados', () => {
  it('al secarse se hacen bolita, no caminan, y al mojarse despiertan', () => {
    const m = calm(make())
    const dry = run(m, 110, DRY)
    expect(kinds(dry)).toContain('tun')
    expect(m.state.bears.every((b) => b.mode === 'tun' && b.curl === 1)).toBe(true)
    expect(slotMood(m.state, 0)).toBe('tun')
    const at = m.state.bears.map((b) => [b.x, b.z])
    run(m, 5, DRY)
    expect(m.state.bears.map((b) => [b.x, b.z])).toEqual(at)
    const wet = run(m, 40, WET)
    expect(kinds(wet)).toContain('revive')
    expect(m.state.bears.every((b) => b.mode === 'walk' && b.curl === 0)).toBe(true)
  })
  it('mojados nunca se hacen bolita', () => {
    expect(kinds(run(calm(make()), 120, WET))).not.toContain('tun')
  })
  it('bordean las gotas posadas, no las atraviesan', () => {
    const m = calm(make())
    const pool = m.state.pools[0], b = m.state.bears[0]
    Object.assign(b, { x: pool.x, z: pool.z })
    let deepest = Infinity
    run(m, 60, WET, (s) => {
      for (const w of s.bears) for (const p of s.pools) deepest = Math.min(deepest, Math.hypot(w.x - p.x, w.z - p.z) - p.r)
    })
    expect(deepest).toBeGreaterThan(0.8)
  })
  it('si algo los empuja afuera, vuelven al óvalo', () => {
    const m = calm(make())
    const h = CONFIG.home
    for (const w of [...m.state.bears, ...m.state.mites, ...m.state.springtails]) w.x = h.x + h.rx * 3
    run(m, 0.05, WET)
    for (const w of [...m.state.bears, ...m.state.mites, ...m.state.springtails]) {
      expect(Math.hypot((w.x - h.x) / h.rx, (w.z - h.z) / h.rz)).toBeLessThan(1.25)
    }
  })
  it('dos en el mismo lugar se hacen un lado', () => {
    const m = calm(make())
    const [a, b] = m.state.bears
    m.state.walkers.forEach((w, i) => { if (w !== a && w !== b) w.x = -500 - i * 9 })
    m.state.walkers = [a, b]
    Object.assign(a, { x: 1, z: 9, tx: 6, tz: 9, heading: 0, wait: 99 })
    Object.assign(b, { x: 1, z: 9.3, tx: 6, tz: 9.3, heading: 0, wait: 99 })
    run(m, 4, WET)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.2)
  })
  it('caminan lento', () => {
    const m = calm(make())
    let top = 0
    let last = m.state.bears.map((b) => [b.x, b.z])
    run(m, 30, WET, (s) => {
      s.bears.forEach((b, i) => { top = Math.max(top, Math.hypot(b.x - last[i][0], b.z - last[i][1]) / 0.05) })
      last = s.bears.map((b) => [b.x, b.z])
    })
    expect(top).toBeGreaterThan(0.2)
    expect(top).toBeLessThan(CONFIG.bear.speed * 1.6)
  })
})

describe('rotíferos', () => {
  it('viven dentro de su gota y giran la corona', () => {
    const m = calm(make())
    run(m, 30, WET, (s) => {
      for (const r of s.rotifers) {
        const p = s.pools[r.pool]
        expect(Math.hypot(r.x - p.x, r.z - p.z)).toBeLessThan(p.r)
      }
    })
    expect(m.state.rotifers.every((r) => r.curl < 0.1 && r.spin > 10)).toBe(true)
  })
  it('sin agua se contraen y la corona se detiene', () => {
    const m = calm(make())
    run(m, 200, DRY)
    const spin = m.state.rotifers.map((r) => r.spin)
    expect(m.state.rotifers.every((r) => r.curl > 0.9)).toBe(true)
    run(m, 5, DRY)
    m.state.rotifers.forEach((r, i) => expect(r.spin - spin[i]).toBeLessThan(0.5))
  })
})

describe('colémbolos y ácaros', () => {
  const hunt = (luck) => {
    const m = make()
    m.state.bigWait = 1e9
    run(m, 2, WET)
    const mite = m.state.mites[0], prey = m.state.springtails.at(-1)
    m.state.mites[1].wait = 1e9
    for (const s of m.state.springtails) { s.wait = 1e9; if (s !== prey) { s.x = -14; s.z = 10; s.air = false } }
    Object.assign(prey, { x: 6, z: 6, air: false, mode: 'walk' })
    Object.assign(mite, { x: 0, z: 6, mode: 'roam', wait: 0 })
    m.rand = () => luck
    const events = run(m, 6, ecoFor('rocío'))
    return { m, prey, mite, events }
  }
  it('si acierta, el ácaro se come al colémbolo y luego llega otro', () => {
    const { m, prey, events } = hunt(0.01)
    expect(kinds(events)).toContain('hunt')
    expect(kinds(events)).not.toContain('escape')
    expect(prey.mode).toBe('eaten')
    m.rand = seeded(3)
    run(m, CONFIG.springtail.returnSec + CONFIG.mite.eatSec + 5, ecoFor('rocío'))
    expect(prey.mode).not.toBe('eaten')
  })
  it('si falla, el colémbolo salta y se escapa', () => {
    const { prey, mite, events } = hunt(0.99)
    expect(kinds(events)).toContain('escape')
    expect(kinds(events)).not.toContain('hunt')
    expect(prey.mode).not.toBe('eaten')
    expect(Math.hypot(prey.x - mite.x, prey.z - mite.z)).toBeGreaterThan(2.5)
  })
  it('nunca se comen a un colémbolo con nombre', () => {
    const m = make(21)
    run(m, 600, ecoFor('rocío'), (s) => {
      expect(s.slots.some((b) => b.mode === 'eaten')).toBe(false)
    }, 0.1)
  })
  it('el salto sube, baja y termina en el suelo', () => {
    const m = calm(make())
    run(m, 3, WET)
    const s = m.state.springtails[0]
    s.wait = 0; s.air = false
    let top = 0
    run(m, 3, WET, (st) => { top = Math.max(top, s.y - surfaceAt(st, CONFIG, s.x, s.z)) })
    expect(top).toBeGreaterThan(2)
    s.wait = 1e9
    run(m, 3, WET)
    expect(s.air).toBe(false)
    expect(s.y).toBeCloseTo(surfaceAt(m.state, CONFIG, s.x, s.z), 1)
  })
})

describe('esporas y brotes', () => {
  const sow = (eco) => {
    const m = calm(make())
    run(m, 90, eco)
    for (const s of m.state.sprouts) s.active = false
    m.state.spores.forEach((s, i) => { Object.assign(s, { active: i < 200, x: -8 + (i % 20), z: 2 + (i % 9), y: 6, vx: 0, vy: 0, vz: 0, t: 0 }) })
    const events = run(m, 12, eco)
    return { events, n: m.state.sprouts.filter((s) => s.active).length }
  }
  it('en zona húmeda algunas germinan', () => {
    const { events, n } = sow(WET)
    expect(n).toBeGreaterThan(2)
    expect(n).toBeLessThanOrEqual(CONFIG.sprout.max)
    expect(kinds(events)).toContain('sprout')
  })
  it('un brote sin agua se pierde antes de cumplir su vida', () => {
    const m = calm(make())
    run(m, 90, DRY)
    const p = m.state.sprouts[0]
    Object.assign(p, { active: true, x: 0, y: 0, z: 8, t: 0, dry: 0, grow: 1, seed: 0.5 })
    run(m, CONFIG.sprout.thirstSec - 5, DRY)
    expect(p.active).toBe(true)
    run(m, 15, DRY)
    expect(p.active).toBe(false)
  })
  it('con viento las esporas derivan más', () => {
    const drift = (wind) => {
      const m = calm(make())
      const s = m.state.spores[0]
      Object.assign(s, { active: true, x: 0, y: 40, z: 0, vx: 0, vy: 0, vz: 0, t: 0 })
      let path = 0, x = 0, z = 0
      run(m, 4, { ...WET, wind }, () => { path += Math.hypot(s.x - x, s.z - z); x = s.x; z = s.z })
      return path
    }
    expect(drift(1)).toBeGreaterThan(drift(0) * 2)
  })
  it('en seco no germina ninguna', () => expect(sow(DRY).n).toBe(0))
  it('el helecho solo dispara mientras el aire se seca', () => {
    const m = calm(make())
    expect(kinds(run(m, 90, WET))).not.toContain('sporangium')
    expect(kinds(run(m, 60, DRY))).toContain('sporangium')
    expect(kinds(run(m, 60, DRY).slice(1))).not.toContain('sporangium')
    expect(airTarget(CONFIG, WET)).toBeGreaterThan(0.9)
    expect(airTarget(CONFIG, DRY)).toBeLessThan(0.1)
  })
})

describe('agitar', () => {
  it('suelta las gotas colgadas y hace saltar a los colémbolos', () => {
    const m = calm(make())
    run(m, 30, ecoFor('rocío', 1))
    for (const s of m.state.springtails) s.wait = 1e9
    run(m, 3, ecoFor('rocío', 1))
    const hung = m.state.hanging.filter((h) => h.size > 0.3).length
    expect(hung).toBeGreaterThan(4)
    scareMoss(m.state, CONFIG, 1)
    expect(m.state.hanging.filter((h) => h.size > 0.3).length).toBe(0)
    expect(m.state.falling.filter((d) => d.active).length).toBeGreaterThanOrEqual(hung)
    run(m, 0.3, ecoFor('rocío', 1))
    const up = m.state.springtails.filter((s) => s.air).length
    expect(up).toBeGreaterThan(m.state.springtails.length * 0.7)
  })
})

describe('una sesión de 20 minutos', () => {
  // La misma partida para todas las preguntas: es la prueba lenta del archivo.
  const seen = { events: [], bad: 0, over: 0, out: 0, sprouts: 0, opens: [] }
  let state
  beforeAll(() => {
    const rand = seeded(5)
    state = createMoss(CONFIG, slotClass, rand)
    const eco = createEcosystem(APP.ecosystem, rand)
    eco.setProfile(PROFILE)
    const h = CONFIG.home
    for (let i = 0; i < 12000; i++) {
      const out = stepMoss(state, CONFIG, 0.1, eco.update(0.1), rand)
      for (const e of out) if (e.kind) seen.events.push({ kind: e.kind, t: i / 10 })
      const count = (l) => l.reduce((n, s) => n + (s.active ? 1 : 0), 0)
      if (count(state.sprouts) > CONFIG.sprout.max || state.spores.length !== CONFIG.spores.max
        || state.falling.length !== CONFIG.drops.falling || state.droplets.length !== CONFIG.drops.droplets
        || state.wet.soaking.length > CONFIG.moisture.maxSoaking) seen.over++
      seen.sprouts = Math.max(seen.sprouts, count(state.sprouts))
      for (const l of [state.slots, state.springtails, state.mites, state.spores, state.falling, state.droplets, state.sprouts]) {
        for (const b of l) if (!Number.isFinite(b.x + b.y + b.z + (b.heading ?? 0))) seen.bad++
      }
      for (const b of [...state.bears, ...state.mites, ...state.springtails]) {
        if (b.mode !== 'eaten' && Math.hypot((b.x - h.x) / h.rx, (b.z - h.z) / h.rz) > 1.25) seen.out++
      }
      seen.opens.push(meanOpen(state.wet))
    }
  }, 60000)

  it('ningún valor se rompe y nadie se va del escenario', () => {
    expect(seen.bad).toBe(0)
    expect(seen.out).toBe(0)
  })
  it('las poblaciones respetan su tope', () => {
    expect(seen.over).toBe(0)
    expect(seen.sprouts).toBeGreaterThan(3)
  })
  it('ocurren todos los sucesos', () => {
    expect(new Set(seen.events.map((e) => e.kind))).toEqual(new Set(EVENT_KINDS))
  })
  it('cada suceso respeta su cadencia mínima', () => {
    for (const kind of EVENT_KINDS) {
      const at = seen.events.filter((e) => e.kind === kind).map((e) => e.t)
      const gaps = at.slice(1).map((t, i) => t - at[i])
      expect(Math.min(Infinity, ...gaps), kind).toBeGreaterThanOrEqual(CONFIG.cadence[kind] - 0.11)
    }
  })
  it('el musgo pasa de verde a pardo y vuelve', () => {
    expect(Math.max(...seen.opens)).toBeGreaterThan(0.9)
    expect(Math.min(...seen.opens)).toBeLessThan(0.3)
  })
})

describe('independencia del paso de tiempo', () => {
  it('a 60 y a 5 cuadros por segundo pasa algo parecido', () => {
    const sum = [0.016, 0.2].map((dt) => {
      let open = 0, tuns = 0, drops = 0, fired = 0
      for (const seed of [3, 9]) {
        const m = make(seed)
        const events = [...run(m, 60, WET, undefined, dt), ...run(m, 90, DRY, undefined, dt)]
        open += meanOpen(m.state.wet) / 2
        tuns += m.state.bears.filter((b) => b.mode === 'tun').length
        drops += kinds(events).filter((k) => k === 'drop').length
        fired += m.state.fired
      }
      return { open, tuns, drops, fired }
    })
    expect(Math.abs(sum[0].open - sum[1].open)).toBeLessThan(0.12)
    expect(Math.abs(sum[0].tuns - sum[1].tuns)).toBeLessThanOrEqual(4)
    expect(Math.abs(sum[0].drops - sum[1].drops)).toBeLessThanOrEqual(3)
    expect(Math.min(sum[0].fired, sum[1].fired)).toBeGreaterThan(10)
    expect(Math.abs(sum[0].fired - sum[1].fired)).toBeLessThan(sum[0].fired * 0.35)
  })
})

describe('salto de los colémbolos', () => {
  it('al agitar no giran todos en la misma pose', () => {
    const { state, rand } = make()
    scareMoss(state, CONFIG, 1, rand)
    for (let i = 0; i < 6; i++) stepMoss(state, CONFIG, 0.03, WET, rand)
    const poses = state.springtails.filter((b) => b.air).map((b) => b.pitch)
    expect(poses.length).toBeGreaterThan(5)
    expect(Math.max(...poses) - Math.min(...poses)).toBeGreaterThan(0.5)
  })
})

describe('sonido del agua', () => {
  it.each(['llovizna', 'aguacero', 'neblina'])('con %s suena de a poco y con alturas distintas, no una nota repetida', (weather) => {
    const m = calm(make())
    const notes = run(m, 120, ecoFor(weather)).filter((e) => e.type === 'pulse')
    expect(notes.length).toBeGreaterThan(10)
    expect(notes.length).toBeLessThanOrEqual(120 / CONFIG.drops.noteSec + 1)
    expect(new Set(notes.map((e) => e.y.toFixed(1))).size).toBeGreaterThanOrEqual(4)
    for (const e of notes) expect(e.y).toBeLessThan(0.72) // nada de agudos punzantes
  })
  it('la gota grande suena siempre y es la más grave', () => {
    const m = make()
    dropBig(m.state, CONFIG, 0, 0)
    const notes = run(m, 4, DRY).filter((e) => e.type === 'pulse').map((e) => e.y)
    expect(Math.min(...notes)).toBeLessThan(0.2)
  })
})

describe('cada suceso señala a su protagonista', () => {
  it('tun, revive, hunt y escape traen el índice y el lado del bicho correcto', () => {
    const expected = { tun: ['curling'], revive: ['waking'], hunt: ['eat'], escape: ['rest'] }
    const seen = new Set()
    for (const seed of [7, 8]) {
      const m = make(seed)
      const check = (s, out) => {
        for (const e of out.filter((o) => expected[o.kind])) {
          const b = s.slots[e.agentIdx]
          seen.add(e.kind)
          expect(b.type).toBe(['tun', 'revive'].includes(e.kind) ? 'tardigrade' : 'mite')
          expect(expected[e.kind]).toContain(b.mode)
          if (Math.abs(Math.abs(b.x) - 5) > 1) expect(e.dir).toBe(b.x < -5 ? 'left' : b.x > 5 ? 'right' : 'ahead')
        }
      }
      run(m, 100, DRY, check)
      run(m, 40, WET, check)
      run(m, 160, ecoFor('rocío'), check)
    }
    expect([...seen].sort()).toEqual(Object.keys(expected).sort())
  })
})

describe('las gotas posadas son agua', () => {
  it('los colémbolos no caminan por dentro ni aterrizan de un salto brusco', () => {
    let landings = 0, jumps = 0, inside = 0
    for (const seed of [3, 4]) {
      const m = make(seed)
      let before = m.state.springtails.map((s) => ({ x: s.x, z: s.z, air: s.air }))
      run(m, 90, WET, (st) => {
        st.springtails.forEach((s, i) => {
          const was = before[i]
          if (s.mode !== 'eaten' && was.air && !s.air) {
            landings++
            if (Math.hypot(s.x - was.x, s.z - was.z) > 0.7) jumps++
            expect(s.y).toBeCloseTo(surfaceAt(st, CONFIG, s.x, s.z), 0)
          }
          if (s.mode !== 'eaten' && !s.air) for (const p of st.pools) if (Math.hypot(s.x - p.x, s.z - p.z) < p.r + 0.7) inside++
        })
        before = st.springtails.map((s) => ({ x: s.x, z: s.z, air: s.air }))
      })
    }
    expect(landings).toBeGreaterThan(60)
    expect(jumps).toBe(0)
    expect(inside).toBe(0)
  })
  it('una gota que cae en el pozo lo llena y lo sacude', () => {
    const m = calm(make())
    const p = m.state.pools[0]
    p.r = 1; p.shake = 0
    dropBig(m.state, CONFIG, p.x, p.z)
    run(m, 2.5, ecoFor('neblina'))
    expect(p.r).toBeGreaterThan(1.3)
    expect(p.shake).toBeGreaterThan(0)
  })
  it('ningún brote nace dentro', () => {
    const m = calm(make())
    run(m, 30, WET)
    for (const s of m.state.sprouts) s.active = false
    const p = m.state.pools[0]
    m.state.spores.forEach((s, i) => Object.assign(s, {
      active: true, x: p.x + Math.cos(i) * (i % 4), z: p.z + Math.sin(i) * (i % 4), y: 6, vx: 0, vy: 0, vz: 0, t: 0,
    }))
    run(m, 12, WET)
    const near = m.state.sprouts.filter((s) => s.active).map((s) => Math.hypot(s.x - p.x, s.z - p.z))
    expect(m.state.spores.filter((s) => s.active).length).toBeLessThan(100)
    for (const d of near) expect(d).toBeGreaterThanOrEqual(p.max + 0.4)
  })
  it('con el pozo seco los rotíferos no quedan encimados', () => {
    const m = calm(make())
    run(m, 1, DRY)
    for (const p of m.state.pools) p.r = 0
    run(m, 0.5, DRY)
    const [a, b] = m.state.rotifers.filter((r) => r.pool === 0)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.4)
  })
})

describe('el agua que cuelga y el sol', () => {
  it('en seco las gotas colgadas se evaporan', () => {
    const m = calm(make())
    run(m, 60, DRY)
    for (const h of m.state.hanging) h.size = 0.3
    run(m, 5, DRY)
    for (const h of m.state.hanging) expect(h.size).toBeLessThan(0.3)
  })
  it('un sol más suave seca menos', () => {
    const mild = { ...CONFIG, weathers: { ...CONFIG.weathers, 'sequía': { ...CONFIG.weathers['sequía'], heat: 0.1 } } }
    const [hot, soft] = [CONFIG, mild].map((cfg) => {
      const { state, rand } = make()
      for (let i = 0; i < 400; i++) stepMoss(state, cfg, 0.05, DRY, rand)
      return meanOpen(state.wet)
    })
    expect(soft).toBeGreaterThan(hot + 0.05)
  })
})

describe('ácaros prudentes', () => {
  it('con aguacero no empiezan a acechar, y al escampar sí', () => {
    const m = make()
    m.state.bigWait = 1e9
    const ready = () => { for (const a of m.state.mites) Object.assign(a, { mode: 'roam', wait: 0, x: 0, z: 10 }); Object.assign(m.state.extras[0], { x: 5, z: 10, air: false, wait: 1e9, mode: 'walk' }) }
    ready()
    const modes = new Set()
    run(m, 5, WET, (s) => s.mites.forEach((a) => modes.add(a.mode)))
    expect([...modes]).toEqual(['roam'])
    ready()
    run(m, 1, ecoFor('rocío'), (s) => s.mites.forEach((a) => modes.add(a.mode)))
    expect(modes.has('stalk') || modes.has('pounce')).toBe(true)
  })
  it('una presa que ya saltó se escapa aunque haya suerte', () => {
    const mite = { mode: 'pounce', t: 1, x: 0, z: 0, vx: 0, vz: 0, heading: 0, gait: 0, prey: { x: 1, z: 0, air: true, mode: 'walk' } }
    expect(stepMite(mite, CONFIG.mite, 0.01, [], false, () => {}, () => 0).kind).toBe('escape')
  })
})

describe('esporangios, cápsulas y vida de los brotes', () => {
  it('solo hay esporangios en frondas abiertas', () => {
    const m = calm(make())
    let closed = 0, wrong = 0
    const wasOpen = new Set()
    const check = (st) => {
      for (const s of st.sporangia) {
        if (st.fronds[s.frond].stage === 'open') { wasOpen.add(s); continue }
        // El cuadro en que la fronda se cierra todavía trae la tensión de antes.
        if (wasOpen.delete(s)) { if (s.shown) wrong++; continue }
        closed++
        if (s.shown || s.snap > 0 || s.bend > 0) wrong++
      }
    }
    run(m, 90, WET, check)
    run(m, 60, DRY, check)
    expect(m.state.fired).toBeGreaterThan(0)
    expect(closed).toBeGreaterThan(0)
    expect(wrong).toBe(0)
  })
  it('las cápsulas esperan a que el musgo se seque y saltan de a una', () => {
    const m = calm(make())
    run(m, 20, WET)
    const all = m.state.sporophytes
    for (const s of all) Object.assign(s, { stage: 'ripe', t: 1e3, grow: 1, lid: 0 })
    run(m, 40, WET)
    expect(all.every((s) => s.stage === 'ripe')).toBe(true)
    const at = []
    let open = 0
    run(m, 90, DRY, (st) => {
      const n = all.filter((s) => s.stage !== 'ripe').length
      for (let k = open; k < n; k++) at.push(st.t)
      open = n
    })
    expect(at.length).toBeGreaterThan(5)
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(1.1)
  })
  it('un brote mojado también muere de viejo', () => {
    const m = calm(make())
    run(m, 5, WET)
    const p = m.state.sprouts[0]
    Object.assign(p, { active: true, x: 0, y: 0, z: 9, t: CONFIG.sprout.lifeSec - 1, dry: 0, grow: 1, seed: 0.5 })
    run(m, 9, WET, (s) => { for (const q of s.spores) q.active = false })
    expect(p.active).toBe(false)
  })
  it('todos los cojines del escenario tienen cápsulas, salvo los que se declaran pelados', () => {
    const { state } = make()
    CONFIG.cushions.forEach((c) => {
      const n = state.sporophytes.filter((s) => Math.hypot(s.x - c.x, s.z - c.z) < c.r * 0.72).length
      if (!c.bare) expect(n).toBeGreaterThan(0)
    })
  })
})

describe('los bichos sobre el musgo', () => {
  it('no quedan hundidos cuando el suelo sube de golpe', () => {
    const m = calm(make())
    run(m, 2, WET)
    for (const b of m.state.walkers) if (!b.air) b.y -= 3
    run(m, 0.05, WET)
    const down = m.state.walkers.filter((b) => !b.air)
    expect(down.length).toBeGreaterThan(5)
    for (const b of down) expect(b.y).toBeGreaterThan(surfaceAt(m.state, CONFIG, b.x, b.z) - 0.4)
  })
  it('el colémbolo que reemplaza al comido crece de a poco', () => {
    const m = calm(make())
    const s = m.state.extras[0]
    Object.assign(s, { mode: 'eaten', t: CONFIG.springtail.returnSec, grow: 0, air: false })
    run(m, 0.1, WET)
    expect(s.mode).toBe('walk')
    expect(s.grow).toBeLessThan(0.3)
    run(m, 4, WET)
    expect(s.grow).toBe(1)
  })
})

describe('los helechos crecen y esporulan', () => {
  const SOFT = ecoFor('sol filtrado')
  const grown = (st) => st.fronds.reduce((a, f) => a + f.size, 0) / st.fronds.length
  it('la mata arranca joven y a los cinco minutos se nota más grande', () => {
    const m = calm(make())
    const before = grown(m.state)
    expect(before).toBeLessThan(0.75)
    run(m, 300, SOFT, undefined, 0.1)
    expect(grown(m.state)).toBeGreaterThan(before * 1.25)
  })
  it('las frondas abiertas sueltan nubes de esporas doradas, sin esperar a la sequía', () => {
    const m = calm(make())
    let most = 0
    const seen = kinds(run(m, 90, SOFT, (st) => { most = Math.max(most, st.spores.filter((s) => s.active && s.kind === 2).length) }))
    expect(seen).toContain('shed')
    expect(most).toBeGreaterThan(40)
    expect(most).toBeLessThan(CONFIG.spores.max * 0.8) // deja lugar a las del musgo
  })
  it('cada nube nace en su fronda, no en cualquier parte', () => {
    const m = calm(make())
    let checked = 0
    run(m, 60, SOFT, (st) => {
      for (const s of st.spores) {
        if (!s.active || s.kind !== 2 || s.t > 0.051) continue
        const near = Math.min(...Array.from({ length: st.curves.length / 3 }, (_, i) =>
          Math.hypot(st.curves[i * 3] - s.x, st.curves[i * 3 + 1] - s.y, st.curves[i * 3 + 2] - s.z)))
        expect(near).toBeLessThan(4)
        checked++
      }
    })
    expect(checked).toBeGreaterThan(20)
  })
  it('con aguacero no suelta: las esporas mojadas no vuelan', () => {
    const m = calm(make())
    run(m, 20, WET)
    expect(kinds(run(m, 60, WET))).not.toContain('shed')
  })
  it('una fronda enrollada o marchita no suelta', () => {
    const m = calm(make())
    for (const f of m.state.fronds) Object.assign(f, { stage: 'crozier', t: 0, unroll: 0, grow: 0 })
    expect(kinds(run(m, 40, SOFT))).not.toContain('shed')
  })
})
