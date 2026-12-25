import { describe, it, expect } from 'vitest'
import {
  EVENT_KINDS, population, createHive, stepHive, scareHive, slotPosition, hourOf, canFly,
} from '../src/sim/hiveField.js'
import { CELL, cellAt, clearCell, hexDistance } from '../src/sim/comb.js'
import { wrapAngle } from '../src/sim/waggle.js'
import { CONFIG, slotClass } from '../src/worlds/hive/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const noon = (over = {}) => ({
  weather: 'soleado', phaseIndex: 6, phaseT: 0, temperature: 24, activity: 0.7, seasonT: 0.35, ...over,
})
function make(seed = 11) {
  const rand = seeded(seed)
  const state = createHive(CONFIG, slotClass, rand)
  return { state, rand }
}
function run({ state, rand }, sec, eco = noon(), each = () => {}) {
  const events = []
  for (let i = 0; i < Math.round(sec / 0.05); i++) {
    const out = stepHive(state, CONFIG, 0.05, eco, rand)
    events.push(...out)
    each(state, out)
  }
  return events
}
const kindsOf = (events) => events.filter((e) => e.type === 'moment').map((e) => e.kind)
const all = (state) => [...state.bees, ...state.workers]

describe('población de la colmena', () => {
  const hive = make()

  it('18 individuos de su clase y unos 150 obreros de fondo', () => {
    expect(hive.state.bees).toHaveLength(18)
    hive.state.bees.forEach((b, i) => expect(b.type).toBe(slotClass(i)))
    expect(hive.state.workers).toHaveLength(150)
    expect(hive.state.queen).toBe(hive.state.bees[0])
  })

  it('la reina camina con su corte alrededor, mirándola', () => {
    run(hive, 8)
    const q = hive.state.queen
    const court = hive.state.workers.filter((w) => w.mode === 'court')
    expect(court.length).toBeGreaterThanOrEqual(7)
    for (const w of court) {
      const d = Math.hypot(w.x - q.x, w.y - q.y)
      expect(d).toBeGreaterThan(1.5)
      expect(d).toBeLessThan(6)
      const facing = Math.atan2(q.y - w.y, q.x - w.x)
      expect(Math.abs(wrapAngle(w.heading - facing))).toBeLessThan(0.6)
    }
  })

  it('el panal parte con cría, polen y miel', () => {
    const count = (s) => make().state.comb.cells.filter((c) => c.state === s).length
    for (const s of [CELL.EGG, CELL.LARVA, CELL.SEALED, CELL.POLLEN, CELL.NECTAR, CELL.CAPPED, CELL.EMPTY]) {
      expect(count(s), s).toBeGreaterThan(5)
    }
  })

  it('las posiciones son siempre finitas y quienes caminan no se salen del panal', () => {
    const h = make(12)
    // Se acumulan los casos malos: un expect por abeja y cuadro tarda segundos.
    const broken = [], outside = []
    let walking = 0
    run(h, 90, noon(), (state) => {
      for (const b of all(state)) {
        if (!Number.isFinite(b.x + b.y + b.z + b.heading)) broken.push(b)
        if (b.mode !== 'walk') continue
        walking++
        const inside = Math.abs(b.x) <= CONFIG.comb.rx + 1
          && b.y <= CONFIG.comb.top + 1 && b.y >= CONFIG.entrance.y - 1
        if (!inside) outside.push({ x: b.x, y: b.y })
      }
    })
    expect(walking).toBeGreaterThan(10000)
    expect(broken).toEqual([])
    expect(outside).toEqual([])
  })
})

describe('postura y nacimientos', () => {
  it('con la cría vacía la reina parte por el centro y sigue en espiral', () => {
    const h = make()
    const { comb, queen } = h.state
    const center = cellAt(comb, CONFIG.brood.q, CONFIG.brood.r)
    for (const c of comb.cells) clearCell(comb, c)
    h.state.spiralAt = 0
    queen.x = center.x; queen.y = center.y
    const laid = []
    const seen = new Set()
    run(h, 25, noon(), () => {
      for (const c of comb.cells) if (c.state === CELL.EGG && !seen.has(c)) { seen.add(c); laid.push(c) }
    })
    expect(laid.length).toBeGreaterThanOrEqual(8)
    expect(laid[0]).toBe(center)
    for (let i = 1; i < laid.length; i++) {
      expect(hexDistance(center, laid[i])).toBeGreaterThanOrEqual(hexDistance(center, laid[i - 1]))
    }
  })

  it('cada huevo suena como una nota entre 0 y 1', () => {
    const pulses = run(make(), 40).filter((e) => e.type === 'pulse')
    expect(pulses.length).toBeGreaterThan(5)
    for (const p of pulses) {
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1)
    }
  })

  it('cuando una celda eclosiona sale una abeja de ahí mismo', () => {
    const h = make()
    const cell = h.state.comb.cells.find((c) => c.state === CELL.SEALED)
    cell.t = CONFIG.timing.sealedSec - 0.01
    const events = run(h, 0.1)
    expect(kindsOf(events)).toContain('birth')
    const born = h.state.workers.filter((w) => w.mode === 'born')
    expect(born.some((w) => Math.hypot(w.x - cell.x, w.y - cell.y) < 0.5)).toBe(true)
    expect(cell.glow).toBeGreaterThan(0.5)
    run(h, 6)
    expect(born.every((w) => w.mode !== 'born')).toBe(true)
  })
})

describe('danza y salida', () => {
  it('al mediodía con sol una pecoreadora baila y sus seguidoras salen en ese rumbo', () => {
    const h = make()
    let dance = null, dancer = null, followers = null
    const events = run(h, 6, noon(), (state) => {
      if (!dance && state.dance) {
        dance = state.dance
        dancer = state.bees[state.dance.slot]
        followers = state.dance.followers.map((i) => state.workers[i])
      }
    })
    const told = events.find((e) => e.kind === 'dance')
    expect(told.agentIdx).toBe(dance.slot)
    expect(slotClass(dance.slot)).toBe('forager')
    expect(followers.length).toBeGreaterThanOrEqual(4)
    expect(dancer.mode).toBe('dance')

    for (let i = 0; i < 1200 && h.state.dance; i++) run(h, 0.05)
    expect(h.state.dance).toBe(null)
    for (const b of [dancer, ...followers]) expect(b.mode).toBe('out')
    const before = followers.map((b) => ({ x: b.x, y: b.y }))
    run(h, 0.5)
    followers.forEach((b, i) => {
      const gone = Math.atan2(b.x - before[i].x, b.y - before[i].y)
      expect(Math.abs(wrapAngle(gone - dance.angle))).toBeLessThan(0.05)
    })
  })

  it.each([
    ['la pista de quien baila', (s) => ({ x: s.dance.cx, y: s.dance.cy }), 6],
    ['el espacio de la reina y su corte', (s) => s.queen, 4],
  ])('las que caminan sin participar despejan %s', (_, where, radius) => {
    const h = make()
    run(h, 3)
    let samples = 0, inside = 0
    run(h, 4, noon(), (state) => {
      expect(state.dance).not.toBe(null)
      const c = where(state)
      for (const b of all(state)) {
        if (b.mode !== 'walk' || b.type === 'queen') continue
        samples++
        if (Math.hypot(b.x - c.x, b.y - c.y) < radius) inside++
      }
    })
    expect(samples).toBeGreaterThan(3000)
    expect(inside / samples).toBeLessThan(0.01)
  })

  it('las que salieron vuelven por la piquera y dejan carga', () => {
    const h = make()
    const stores = () => h.state.comb.cells.reduce((a, c) => a + (c.state === CELL.NECTAR || c.state === CELL.POLLEN ? c.level : 0), 0)
    CONFIG.stores.eatSec = 1e9
    const before = stores()
    const modes = new Set()
    run(h, 90, noon(), (state) => { for (const b of all(state)) modes.add(b.mode) })
    CONFIG.stores.eatSec = 6
    expect([...modes]).toEqual(expect.arrayContaining(['out', 'away', 'in']))
    expect(stores()).toBeGreaterThan(before)
  })

  it.each([
    ['con lluvia', { weather: 'lluvia' }],
    ['de noche', { phaseIndex: 0 }],
    ['con un frío de 4 °C', { weather: 'frío', temperature: 4 }],
  ])('%s nadie sale ni baila', (_, over) => {
    const h = make()
    expect(canFly(CONFIG, noon(over))).toBe(false)
    const events = run(h, 200, noon(over), (state) => {
      expect(all(state).filter((b) => b.mode === 'out' || b.mode === 'swarm')).toEqual([])
      expect(state.dance).toBe(null)
    })
    expect(kindsOf(events)).not.toContain('dance')
  })

  it('si empieza a llover, la danza se corta y las de afuera vuelven', () => {
    const h = make()
    run(h, 30)
    run(h, 40, noon({ weather: 'lluvia' }))
    expect(h.state.dance).toBe(null)
    expect(all(h.state).filter((b) => b.mode === 'out' || b.mode === 'away')).toEqual([])
  })

  it('la hora sale de la fase del día', () => {
    expect(hourOf({ phaseIndex: 0, phaseT: 0 })).toBe(0)
    expect(hourOf({ phaseIndex: 6, phaseT: 0.5 })).toBe(13)
    expect(canFly(CONFIG, noon())).toBe(true)
  })
})

describe('temblar y ventilar', () => {
  const crew = (h, mode) => h.state.workers.filter((w) => w.mode === mode)

  it('con frío tiemblan sobre la cría', () => {
    const h = make()
    run(h, 60, noon({ weather: 'frío', temperature: 2 }))
    expect(crew(h, 'shiver').length).toBeGreaterThan(10)
    expect(crew(h, 'fan')).toHaveLength(0)
    for (const w of crew(h, 'shiver')) expect(Math.hypot(w.x - h.state.center.x, w.y - h.state.center.y)).toBeLessThan(15)
    expect(Math.abs(h.state.thermo.brood - 35)).toBeLessThan(1)
  })

  it('en la ola de calor ventilan junto a la piquera', () => {
    const h = make()
    run(h, 60, noon({ weather: 'ola de calor', temperature: 41 }))
    expect(crew(h, 'fan').length).toBeGreaterThan(5)
    expect(crew(h, 'shiver')).toHaveLength(0)
    for (const w of crew(h, 'fan')) expect(w.y).toBeLessThan(-10)
  })
})

describe('avispa', () => {
  it('entra, la envuelven en una bola y cae', () => {
    const h = make()
    h.state.wasp.wait = 0
    let tightest = 0
    const events = run(h, 45, noon(), (state) => {
      if (state.wasp.state !== 'balled') return
      const near = state.workers.filter((w) => w.mode === 'ball' && Math.hypot(w.x - state.wasp.x, w.y - state.wasp.y) < 4)
      tightest = Math.max(tightest, near.length)
    })
    const told = kindsOf(events).filter((k) => ['wasp', 'heatball', 'waspdown'].includes(k))
    expect(told).toEqual(['wasp', 'heatball', 'waspdown'])
    expect(tightest).toBeGreaterThanOrEqual(CONFIG.wasp.minBall)
    expect(h.state.wasp.state).toBe('away')
    expect(h.state.workers.filter((w) => w.mode === 'ball')).toHaveLength(0)
  })
})

describe('alarma y enjambrazón', () => {
  it('agitar lanza una onda que recorre el panal y se apaga', () => {
    const h = make()
    run(h, 1)
    scareHive(h.state, CONFIG, 1)
    const radii = []
    let shaken = 0
    run(h, 2, noon(), (state) => {
      radii.push(state.alarm.r)
      shaken = Math.max(shaken, all(state).filter((b) => b.agit > 0.2).length)
    })
    for (let i = 1; i < radii.length; i++) expect(radii[i]).toBeGreaterThan(radii[i - 1])
    expect(radii.at(-1)).toBeGreaterThan(CONFIG.comb.ry * 1.5)
    expect(shaken).toBeGreaterThan(30)
    run(h, 8)
    expect(h.state.alarm.power).toBe(0)
    expect(all(h.state).every((b) => b.agit < 0.01)).toBe(true)
  })

  it('la enjambrazón es muy rara y, cuando ocurre, media colmena sale y regresa', () => {
    const h = make()
    expect(h.state.swarm.wait).toBeGreaterThanOrEqual(900)
    h.state.swarm.wait = 0
    const events = run(h, 3)
    expect(kindsOf(events)).toContain('swarm')
    expect(h.state.workers.filter((w) => w.mode === 'swarm').length).toBeGreaterThan(60)
    expect(h.state.swarm.wait).toBeGreaterThanOrEqual(900)
    run(h, 90)
    expect(h.state.workers.filter((w) => w.mode === 'swarm' || w.mode === 'away').length).toBeLessThan(20)
  })
})

describe('la nube del enjambre', () => {
  it('se junta en una nube sobre el panal y luego se va en la misma dirección', () => {
    const h = make()
    h.state.swarm.wait = 0
    const cloud = () => {
      const b = h.state.workers.filter((w) => w.mode === 'swarm')
      const x = b.reduce((a, w) => a + w.x, 0) / b.length
      const y = b.reduce((a, w) => a + w.y, 0) / b.length
      return { x, y, near: b.filter((w) => Math.hypot(w.x - x, w.y - y) < 12).length }
    }
    run(h, 6)
    const formed = cloud()
    expect(formed.near).toBeGreaterThan(60)
    expect(Math.abs(formed.x)).toBeLessThan(18)
    expect(Math.abs(formed.y)).toBeLessThan(14)
    run(h, 7)
    const gone = cloud()
    expect(gone.x).toBeGreaterThan(formed.x + 20)
    expect(gone.y).toBeGreaterThan(formed.y + 8)
  })
})

describe('avisos', () => {
  it('ningún tipo de suceso se repite antes de su cadencia mínima', () => {
    const h = make(21)
    const last = {}
    const seen = new Set()
    h.state.wasp.wait = 5
    run(h, 420, noon(), (state, out) => {
      for (const e of out.filter((x) => x.type === 'moment')) {
        expect(EVENT_KINDS).toContain(e.kind)
        expect(state.t - (last[e.kind] ?? -Infinity)).toBeGreaterThanOrEqual(CONFIG.cadence[e.kind])
        last[e.kind] = state.t
        seen.add(e.kind)
      }
    })
    expect([...seen]).toEqual(expect.arrayContaining(['dance', 'birth', 'capped', 'wasp', 'heatball', 'waspdown']))
  })

  it('cada slot tiene una posición y se declara invisible cuando está fuera', () => {
    const h = make()
    for (let i = 0; i < 18; i++) {
      const p = slotPosition(h.state, i)
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true)
      expect(p.visible).toBe(true)
    }
    h.state.bees[3].mode = 'away'
    expect(slotPosition(h.state, 3).visible).toBe(false)
  })
})

describe('la avispa baja la población', () => {
  const attack = (seed) => {
    const h = make(seed)
    h.state.wasp.wait = 0
    const before = population(h.state)
    let low = before
    const events = run(h, 45, noon(), (state) => { low = Math.min(low, population(state)) })
    return { h, before, low, events }
  }

  it('mata obreras antes de que la envuelvan, sin tocar a la reina ni vaciar la colmena', () => {
    const lost = []
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const { h, before, low, events } = attack(seed)
      lost.push(before - low)
      expect(low).toBeGreaterThan(before * 0.6)
      expect(h.state.queen.mode).toBe('walk')
      expect(h.state.workers.filter((w) => w.mode === 'court').length).toBeGreaterThan(0)
      expect(kindsOf(events)).toContain('waspdown')
    }
    expect(Math.max(...lost)).toBeGreaterThanOrEqual(12)
    expect(new Set(lost).size).toBeGreaterThan(1)   // no todos los ataques son iguales
  })

  it('el aviso final cuenta cuántas cayeron', () => {
    const { before, low, events } = attack(11)
    const down = events.find((e) => e.kind === 'waspdown')
    expect(down.lost).toBeGreaterThan(0)
    expect(down.lost).toBeGreaterThanOrEqual(before - low)
  })

  it('las muertas caen del panal y no vuelven a trabajar solas', () => {
    const { h } = attack(11)
    const gone = h.state.workers.filter((w) => w.mode === 'gone')
    expect(gone.length).toBeGreaterThan(0)
    for (const cell of h.state.comb.cells) clearCell(h.state.comb, cell)   // sin cría no hay reemplazo
    const left = population(h.state)
    run(h, 10)
    expect(population(h.state)).toBe(left)
  })

  it('los nacimientos reponen a las que faltan', () => {
    const { h, before } = attack(11)
    expect(population(h.state)).toBeLessThan(before)
    h.state.wasp.wait = 1e9
    h.state.swarm.wait = 1e9
    run(h, 240)
    expect(population(h.state)).toBe(before)
  })
})

describe('límites del ataque y de las bajas', () => {
  const raid = (over, sec = 20) => {
    const cfg = { ...CONFIG, wasp: { ...CONFIG.wasp, guardSec: [60, 60], reach: 60, biteSec: 0.1, ...over } }
    const { state, rand } = make(11)
    state.wasp.wait = 0
    const from = new Set()
    let deaths = 0
    for (let i = 0; i < sec / 0.05; i++) {
      const before = state.workers.map((w) => w.mode)
      stepHive(state, cfg, 0.05, noon(), rand)
      state.workers.forEach((w, k) => { if (w.mode === 'dead' && before[k] !== 'dead') { from.add(before[k]); deaths++ } })
    }
    return { state, from, deaths }
  }

  it('aunque nadie reaccione, no pasa del máximo de bajas por visita', () => {
    expect(raid({ maxKills: 5 }).state.raid.lost).toBe(5)
  })

  it('no caza a la corte, ni a quienes siguen la danza, ni a las que están afuera', () => {
    const { state, from, deaths } = raid({ maxKills: 149 })
    expect(state.raid.lost).toBe(deaths) // nadie muere dos veces
    expect(from.size).toBeGreaterThan(0)
    for (const mode of ['court', 'follow', 'out', 'away', 'in']) expect(from).not.toContain(mode)
  })

  it('la enjambrazón no revive a las muertas', () => {
    const h = make(11)
    const last = h.state.workers.at(-1)
    last.mode = 'gone'
    h.state.swarm.wait = 0
    h.state.wasp.wait = 1e9
    stepHive(h.state, CONFIG, 0.05, noon(), h.rand)
    expect(h.state.workers.some((w) => w.mode === 'swarm')).toBe(true)
    expect(last.mode).toBe('gone')
  })
})

describe('la avispa y el resto de la colmena', () => {
  it('no sale el enjambre con la avispa adentro', () => {
    const h = make(11)
    h.state.wasp.state = 'entering'
    h.state.swarm.wait = 0
    stepHive(h.state, CONFIG, 0.05, noon(), h.rand)
    expect(h.state.workers.some((w) => w.mode === 'swarm')).toBe(false)
  })

  it('si la avispa se va viva, también se cuentan sus víctimas', () => {
    const cfg = { ...CONFIG, wasp: { ...CONFIG.wasp, guardSec: [99, 99], stayMaxSec: 10 } }
    const { state, rand } = make(11)
    state.wasp.wait = 0
    const events = []
    for (let i = 0; i < 400; i++) events.push(...stepHive(state, cfg, 0.05, noon(), rand))
    const left = events.filter((e) => e.kind === 'waspleft')
    expect(left).toHaveLength(1)
    expect(left[0].lost).toBe(state.raid.lost)
    expect(left[0].lost).toBeGreaterThan(0)
    expect(events.some((e) => e.kind === 'waspdown')).toBe(false)
  })
})
