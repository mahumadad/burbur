import { describe, it, expect } from 'vitest'
import { EVENT_KINDS, createClinic, stepClinic, scareClinic, slotPosition, doorAngle, serpentAt, floorOf } from '../src/sim/clinicField.js'
import { CONFIG, PROFILE, slotClass } from '../src/worlds/clinic/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const ecoFor = (weather = 'quietud') => ({ weather, phaseIndex: 6, phaseT: 0, seasonT: 0.3, activity: 0.7 })
function make(seed = 7) {
  const rand = seeded(seed)
  return { state: createClinic(CONFIG, slotClass, rand), rand }
}
function run({ state, rand }, sec, each = () => {}, weather, dt = 0.05) {
  const events = []
  for (let i = 0; i < Math.round(sec / dt); i++) {
    const out = stepClinic(state, CONFIG, dt, ecoFor(weather), rand)
    events.push(...out)
    each(state, out)
  }
  return events
}
const kinds = (events) => events.filter((e) => e.kind).map((e) => e.kind)
const present = (state) => state.golden.filter((g) => g.visible)
const reach = (p) => Math.hypot(p.x, p.z)

describe('población de la CLÍNICA', () => {
  it('18 individuos de su clase; al llegar no hay ningún ser dorado', () => {
    const { state } = make()
    expect(state.slots.map((s) => s.type)).toEqual(Array.from({ length: 18 }, (_, i) => slotClass(i)))
    expect(present(state)).toHaveLength(0)
    expect(slotPosition(state, 14, {}).visible).toBe(false)
    expect(slotPosition(state, 0, {}).visible).toBe(true)
  })
  it('nadie sale de la sala ni atraviesa el cojín', () => {
    const m = make()
    run(m, 200, (st) => {
      for (const s of st.slots) {
        if (!s.visible) continue
        for (const v of [s.x, s.y, s.z]) expect(Number.isFinite(v)).toBe(true)
        expect(reach(s)).toBeGreaterThan(5.5)
        expect(reach(s)).toBeLessThan(CONFIG.hall.radius + 4)
      }
    }, 'marea de color', 0.1)
  })
})

describe('la visita de los seres dorados', () => {
  it('pasan a veces: llegan pronto, se van y después descansan', () => {
    const m = make()
    let there = 0, away = 0, visits = 0, was = false
    run(m, 420, (st) => {
      const now = present(st).length > 0
      if (now) there++; else away++
      if (now && !was) visits++
      was = now
    }, 'quietud', 0.1)
    expect(visits).toBeGreaterThanOrEqual(3)
    expect(away).toBeGreaterThan(there * 0.6) // son un acontecimiento, no parte del decorado
    expect(there).toBeGreaterThan(600)
  })
  it('el primero entra antes de los 20 segundos', () => {
    expect(kinds(run(make(), 20))).toContain('arrive')
  })
  it('entran por una puerta, llegan al cojín y salen por OTRA', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const m = make(seed)
      const g = m.state.golden
      let first = null, last = null, closest = Infinity
      run(m, 50, () => {
        const one = g.find((x) => x.visible)
        if (!one) return
        first ??= { x: one.x, z: one.z, i: g.indexOf(one) }
        const same = g[first.i]
        if (!same.visible) return
        closest = Math.min(closest, reach(same))
        last = { x: same.x, z: same.z }
      })
      const door = (p) => {
        const a = Math.atan2(p.z, p.x)
        const gaps = Array.from({ length: CONFIG.hall.doors }, (_, i) => Math.abs(Math.atan2(Math.sin(a - doorAngle(CONFIG, i)), Math.cos(a - doorAngle(CONFIG, i)))))
        const best = gaps.indexOf(Math.min(...gaps))
        expect(gaps[best]).toBeLessThan(0.12)
        return best
      }
      expect(reach(first)).toBeGreaterThan(CONFIG.hall.radius - 4)
      expect(reach(last)).toBeGreaterThan(CONFIG.hall.radius - 4)
      expect(closest).toBeLessThan(CONFIG.golden.bedside + 1)
      expect(door(last)).not.toBe(door(first))
    }
  })
  it('pasan entre las columnas, sin chocarlas, y no saltan', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const was = new Map()
      run(make(seed), 120, (st) => {
        for (const g of st.golden) {
          if (!g.visible) { was.delete(g); continue }
          const p = was.get(g)
          if (p) expect(Math.hypot(g.x - p.x, g.z - p.z)).toBeLessThan(1)
          was.set(g, { x: g.x, z: g.z })
          for (let i = 0; i < CONFIG.hall.doors; i++) {
            const a = doorAngle(CONFIG, i + 0.5), r = CONFIG.hall.columns
            expect(Math.hypot(g.x - Math.cos(a) * r, g.z - Math.sin(a) * r)).toBeGreaterThan(5)
          }
        }
      })
    }
  })
  it('cuando vienen varios no se enciman junto al cojín', () => {
    let groups = 0
    for (let seed = 1; seed <= 10; seed++) {
      run(make(seed), 60, (st) => {
        const tending = present(st).filter((g) => g.tend > 0.5)
        if (tending.length > 1) groups++
        for (const a of tending) for (const b of tending) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3.5)
      }, 'quietud', 0.1)
    }
    expect(groups).toBeGreaterThan(0)
  })
  it('la puerta se abre a su paso y el paciente sube mientras lo atienden', () => {
    const m = make()
    let open = 0, high = 0
    const low = m.state.patient.y
    const events = run(m, 45, (st) => {
      if (present(st).length) open = Math.max(open, ...st.doors.map((d) => d.open))
      if (st.golden.some((g) => g.tend > 0.5)) high = Math.max(high, st.patient.y)
    })
    expect(open).toBeGreaterThan(0.8)
    expect(high).toBeGreaterThan(low + 2.5)
    expect(kinds(events)).toEqual(expect.arrayContaining(['arrive', 'tend', 'rise', 'depart']))
    run(m, 20)
    expect(Math.max(...m.state.doors.map((d) => d.open))).toBeLessThan(1)
  })
  it('los doctores les abren paso', () => {
    const m = make()
    const ring = () => m.state.doctors.reduce((a, d) => a + reach(d), 0) / m.state.doctors.length
    run(m, 10)
    const before = ring()
    let far = 0
    run(m, 30, () => { far = Math.max(far, ring()) })
    expect(far).toBeGreaterThan(before + 3)
  })
})

describe('la sala viva', () => {
  it('se pliega y se despliega sola, más seguido con caleidoscopio', () => {
    const count = (weather) => {
      const m = make()
      let peak = 0, low = 1
      const n = kinds(run(m, 400, (st) => { peak = Math.max(peak, st.fold); low = Math.min(low, st.fold) }, weather, 0.1)).filter((k) => k === 'fold').length
      expect(peak).toBeGreaterThan(0.8)
      expect(peak).toBeLessThanOrEqual(1)
      expect(low).toBe(0)
      return n
    }
    expect(count('caleidoscopio')).toBeGreaterThan(count('quietud'))
  })
  it('el pliegue es suave: nada de destellos', () => {
    let was = 0, jump = 0
    run(make(), 200, (st) => { jump = Math.max(jump, Math.abs(st.fold - was)); was = st.fold })
    expect(jump).toBeLessThan(0.06)
  })
  it('a ratos todos los ojos te miran', () => {
    const m = make()
    let peak = 0
    expect(kinds(run(m, 90, (st) => { peak = Math.max(peak, st.gaze) }))).toContain('gaze')
    expect(peak).toBeGreaterThan(0.9)
  })
  it('las cuentas de la serpiente van seguidas, sin huecos ni nudos', () => {
    const { state } = make()
    for (const s of state.serpents) {
      for (let k = 1; k < CONFIG.serpent.beads; k++) {
        const a = serpentAt(CONFIG, s, 30 - (k - 1) * CONFIG.serpent.gapSec, {}), b = serpentAt(CONFIG, s, 30 - k * CONFIG.serpent.gapSec, {})
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
        expect(d).toBeGreaterThan(0.15)
        expect(d).toBeLessThan(1.1)
      }
    }
  })
  it('agitar pliega la sala y llama a los dorados', () => {
    const m = make()
    run(m, 2)
    scareClinic(m.state, CONFIG, 1)
    let fold = 0
    const got = kinds(run(m, 6, (st) => { fold = Math.max(fold, st.fold) }))
    expect(fold).toBeGreaterThan(0.6)
    expect(got).toContain('arrive')
  })
  it('agitar llama a los dorados aunque hubiera otro en camino, y ese les deja el turno', () => {
    const m = make()
    while (!(m.state.spirit.wait < Infinity)) run(m, 0.05)
    run(m, 5)
    scareClinic(m.state, CONFIG, 1)
    expect(kinds(run(m, 6))).toContain('arrive')
    run(m, 25, (st) => { if (st.visit.active) expect(st.spirit.active || st.angel.active || st.crown.active).toBe(false) })
  })
  it('agitar mientras ya hay visita no la corta ni la duplica', () => {
    const m = make()
    run(m, 22)
    const before = present(m.state).map((g) => ({ g, x: g.x, z: g.z }))
    expect(before.length).toBeGreaterThan(0)
    scareClinic(m.state, CONFIG, 1)
    expect(kinds(run(m, 0.05))).not.toContain('arrive')
    for (const { g, x, z } of before) expect(Math.hypot(g.x - x, g.z - z)).toBeLessThan(1)
  })
  it('cada suceso declarado ocurre, y nombra solo a dorados presentes', () => {
    const m = make()
    const seen = new Set()
    run(m, 1800, (st, out) => {
      for (const e of out) {
        if (!e.kind) continue
        seen.add(e.kind)
        if (e.agentIdx != null) expect(slotClass(e.agentIdx)).toBe('golden')
        if (e.kind === 'arrive' || e.kind === 'tend') expect(st.slots[e.agentIdx].visible).toBe(true)
      }
    }, 'caleidoscopio', 0.1)
    expect(seen).toEqual(new Set(EVENT_KINDS))
  })
  it('recorre los cuatro pisos', () => {
    expect([0, 0.3, 0.6, 0.99].map((s) => floorOf(CONFIG, s).label)).toEqual(CONFIG.floors.map((f) => f.label))
    expect(PROFILE.weathers).toEqual(Object.keys(CONFIG.weathers))
  })
})

describe('distintos seres dorados', () => {
  const FORMS = Object.keys(CONFIG.golden.forms)
  /** Corre hasta ver las cinco formas y entrega cada cuadro con visita. */
  const tour = (seed, each) => {
    const m = make(seed), seen = new Set()
    run(m, 1100, (st) => {
      const now = present(st)
      if (now.length) seen.add(st.visit.form)
      for (const g of now) each(g, st, CONFIG.golden.forms[st.visit.form])
    }, 'quietud', 0.1)
    return seen
  }
  it('en dieciocho minutos pasan todas las formas, y cada grupo es del tamaño de la suya', () => {
    expect(FORMS).toEqual(['altos', 'doctorcitos', 'carruaje', 'fenix', 'abeja'])
    for (const seed of [2, 7]) {
      const seen = tour(seed, (g, st, form) => {
        expect(g.form).toBe(st.visit.form)
        expect(st.visit.count).toBeGreaterThanOrEqual(form.group[0])
        expect(st.visit.count).toBeLessThanOrEqual(form.group[1])
      })
      expect([...seen].sort()).toEqual([...FORMS].sort())
    }
  })
  it('entran por el lado que se está mirando, donde quiera que esté la cámara', () => {
    for (const viewer of [0.3, 2, -1.8]) {
      const m = make(4)
      let was = false, seen = 0
      run(m, 200, (st) => {
        st.viewer = viewer
        const g = present(st)[0]
        if (g && !was) { seen++; expect(Math.cos(Math.atan2(g.z, g.x) - viewer)).toBeLessThan(-0.65) }
        was = !!g
      }, 'quietud', 0.1)
      expect(seen).toBeGreaterThan(1)
    }
  })
  it('las alas van plegadas entre las columnas y abiertas junto al paciente', () => {
    let gate = 0, open = 0
    tour(7, (g) => {
      const r = reach(g)
      if (r > CONFIG.hall.columns - 2) { gate++; expect(g.spread).toBeLessThan(0.05) }
      if (g.tend > 0.5) { open++; expect(g.spread).toBeGreaterThan(0.95) }
    })
    expect(gate).toBeGreaterThan(50)
    expect(open).toBeGreaterThan(50)
  })
  it('el fénix y la abeja vuelan; los demás van por el suelo; todos caben por la puerta', () => {
    const top = { altos: 0, doctorcitos: 0, carruaje: 0, fenix: 0, abeja: 0 }
    tour(7, (g) => {
      top[g.form] = Math.max(top[g.form], g.y)
      if (reach(g) > CONFIG.hall.radius - 6) expect(g.y).toBeLessThan(13)
    })
    expect(top.fenix).toBeGreaterThan(18)
    expect(top.abeja).toBeGreaterThan(5)
    for (const f of ['altos', 'doctorcitos', 'carruaje']) expect(top[f]).toBeLessThan(1.5)
  })
})

describe('la purga', () => {
  const alive = (st) => st.shades.filter((s) => s.k > 0)
  it('salen del paciente solo cuando lo atienden, se alejan y ninguno se queda', () => {
    const m = make()
    let most = 0
    const born = new Map()
    run(m, 13, (st) => expect(alive(st)).toHaveLength(0))
    run(m, 32, (st) => {
      most = Math.max(most, alive(st).length)
      for (const s of st.shades) {
        if (!(s.k > 0)) { born.delete(s); continue }
        if (!born.has(s)) { born.set(s, reach(s)); expect(reach(s)).toBeLessThan(4) }
        expect(s.y).toBeGreaterThan(0)
        expect(reach(s)).toBeLessThan(CONFIG.hall.radius + 1)
      }
    })
    expect(most).toBeGreaterThan(5)
    run(m, 6)
    expect(alive(m.state)).toHaveLength(0)
  })
  it('sale de todo: flema, virotes y bichos', () => {
    const kindsSeen = new Set()
    run(make(), 50, (st) => { for (const s of alive(st)) kindsSeen.add(s.kind) })
    expect(kindsSeen).toEqual(new Set(['flema', 'virote', 'bicho']))
  })
  it('la carga baja a cero con la visita, y vuelve de a poco con la siguiente persona', () => {
    const m = make()
    expect(m.state.burden).toBe(1)
    let was = 1, jump = 0
    const events = run(m, 46, (st) => { jump = Math.max(jump, Math.abs(st.burden - was)); was = st.burden })
    expect(m.state.burden).toBeLessThan(0.35)
    expect(jump).toBeLessThan(0.1)
    expect(kinds(events)).toEqual(expect.arrayContaining(['purge', 'clean']))
    expect(kinds(events).indexOf('purge')).toBeLessThan(kinds(events).indexOf('clean'))
  })
  it('los que se arrastran no chocan con las columnas', () => {
    for (const seed of [1, 4, 9]) {
      run(make(seed), 50, (st) => {
        for (const s of alive(st)) {
          for (let i = 0; i < CONFIG.hall.doors; i++) {
            const a = doorAngle(CONFIG, i + 0.5), r = CONFIG.hall.columns
            expect(Math.hypot(s.x - Math.cos(a) * r, s.z - Math.sin(a) * r)).toBeGreaterThan(4)
          }
        }
      })
    }
  })
  it('el pajarito baja solo durante la purga y se come algún bicho', () => {
    let eaten = 0
    for (const seed of [1, 2, 3]) {
      const m = make(seed)
      run(m, 13, (st) => expect(st.bird.k).toBe(0))
      let px = null
      run(m, 37, (st) => {
        const b = st.bird
        if (px && b.k > 0) expect(Math.hypot(b.x - px.x, b.y - px.y, b.z - px.z)).toBeLessThan(1.5)
        px = b.k > 0 ? { ...b } : null
      })
      eaten += m.state.bird.eaten
      expect(m.state.bird.k).toBe(0)
    }
    expect(eaten).toBeGreaterThan(2)
  })
})

describe('el sol dorado', () => {
  it('algunas visitas dejan todo dorado: llega entero, dura unos segundos y se va', () => {
    const m = make()
    let peak = 0, bright = 0, frames = 0
    const got = kinds(run(m, 700, (st) => {
      peak = Math.max(peak, st.sun); frames++
      if (st.sun > 0.8) bright++
      expect(st.sun).toBeGreaterThanOrEqual(0)
      expect(st.sun).toBeLessThanOrEqual(1)
    }, 'quietud', 0.1))
    expect(peak).toBeGreaterThan(0.95)
    expect(bright / frames).toBeGreaterThan(0.02)
    expect(bright / frames).toBeLessThan(0.15)
    expect(got.filter((k) => k === 'sun').length).toBeGreaterThanOrEqual(2)
  })
  it('sube y baja sin golpes, y nunca dos veces seguidas', () => {
    for (const seed of [3, 7]) {
      let was = 0, jump = 0, end = -Infinity
      run(make(seed), 420, (st) => {
        if (st.sun > 0 && was === 0) expect(st.t - end).toBeGreaterThan(20)
        if (st.sun === 0 && was > 0) end = st.t
        jump = Math.max(jump, Math.abs(st.sun - was)); was = st.sun
      })
      expect(jump).toBeLessThan(0.03) // por cuadro de 50 ms: menos de 0,6 por segundo
    }
  })
  it('el fénix siempre lo trae, y la primera visita nunca', () => {
    const m = make()
    const suns = new Map()
    run(m, 420, (st) => { if (present(st).length) suns.set(st.visit.form, st.visit.sun) }, 'quietud', 0.1)
    expect(suns.get('fenix')).toBe(true)
    const first = make(5)
    run(first, 44, (st) => expect(st.sun).toBe(0))
  })
})
