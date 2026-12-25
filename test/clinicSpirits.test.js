import { describe, it, expect } from 'vitest'
import { createClinic, stepClinic, doorAngle } from '../src/sim/clinicField.js'
import { angelAt, angelCount, flowerAt, giftAt, smokeAt, spineAt } from '../src/sim/clinicSpirits.js'
import { CONFIG, slotClass } from '../src/worlds/clinic/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const eco = { weather: 'quietud', phaseIndex: 6, phaseT: 0, seasonT: 0.3, activity: 0.7 }
function tour(seed, sec, each = () => {}, { dt = 0.1, viewer = 0.4 } = {}) {
  const rand = seeded(seed), state = createClinic(CONFIG, slotClass, rand), events = []
  for (let i = 0; i < Math.round(sec / dt); i++) {
    state.viewer = viewer
    const out = stepClinic(state, CONFIG, dt, eco, rand)
    events.push(...out.filter((e) => e.kind))
    each(state, out)
  }
  return { state, events }
}
const reach = (p) => Math.hypot(p.x, p.z)
const SPIRITS = Object.keys(CONFIG.spirits.forms), ANGELS = Object.keys(CONFIG.angels.forms)
/** Distancia a la columna más cercana. */
const toColumn = (p) => Math.min(...Array.from({ length: CONFIG.hall.doors }, (_, i) => {
  const a = doorAngle(CONFIG, i + 0.5), r = CONFIG.hall.columns
  return Math.hypot(p.x - Math.cos(a) * r, p.z - Math.sin(a) * r)
}))

describe('los espíritus que entran en el paciente', () => {
  it('en diez minutos vienen todos: animales y otras formas', () => {
    expect(SPIRITS).toEqual(['pantera', 'bufeo', 'boa', 'colibri', 'ayahuma', 'flor'])
    for (const seed of [2, 7]) {
      const seen = new Set()
      tour(seed, 900, (st) => { if (st.spirit.active) seen.add(st.spirit.form) })
      expect([...seen].sort()).toEqual([...SPIRITS].sort())
    }
  })
  it('entran por una puerta que se está mirando, llegan al cuerpo achicándose y desaparecen en él', () => {
    let trips = 0
    let was = null
    tour(7, 600, (st) => {
      const s = st.spirit
      if (s.active && !was) {
        trips++
        expect(reach(s)).toBeGreaterThan(CONFIG.hall.radius - 4)
        expect(Math.cos(Math.atan2(s.z, s.x) - 0.4)).toBeLessThan(-0.65)
      }
      if (!s.active && was) {
        expect(Math.hypot(was.x - st.patient.x, was.y - st.patient.y, was.z)).toBeLessThan(1.5)
        expect(was.k).toBeLessThan(0.35)
      }
      was = s.active ? { ...s } : null
    }, { dt: 0.05 })
    expect(trips).toBeGreaterThan(3)
  })
  it('van sin saltos y sin chocar las columnas', () => {
    let was = null
    tour(3, 400, (st) => {
      const s = st.spirit
      if (s.active) {
        expect(toColumn(s)).toBeGreaterThan(8)
        expect(s.y).toBeGreaterThanOrEqual(0)
        if (was) expect(Math.hypot(s.x - was.x, s.y - was.y, s.z - was.z)).toBeLessThan(1.1)
      }
      was = s.active ? { ...s } : null
    }, { dt: 0.05 })
  })
  it('vienen cuando no hay seres dorados junto a la camilla', () => {
    tour(5, 600, (st) => { if (st.spirit.active) expect(st.golden.every((g) => g.tend === 0)).toBe(true) })
  })
  it('ningún doctor tapa la vista mientras pasa algo', () => {
    const viewer = 0.4
    let checked = 0
    tour(7, 600, (st) => {
      const near = st.spirit.active ? st.spirit.t : st.angel.active ? st.angel.t : st.gift.active ? 9 : st.bloom.t
      if (near < 6) return
      checked++
      // Tampoco se amontonan al correrse.
      for (const a of st.doctors) for (const b of st.doctors) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5)
      for (const d of st.doctors) {
        const off = Math.atan2(d.z, d.x) - viewer
        expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeGreaterThan(0.3)
      }
    }, { viewer })
    expect(checked).toBeGreaterThan(200)
  })
  it('al entrar, el paciente queda de oro o cambiando de color un buen rato, y se le pasa', () => {
    const modes = new Set()
    let bright = 0, jump = 0, was = 0, rest = 0
    const { events } = tour(7, 700, (st) => {
      const { spell } = st
      if (spell.k > 0) modes.add(spell.mode); else rest++
      if (spell.k > 0.95) bright++
      expect(spell.k).toBeGreaterThanOrEqual(0)
      expect(spell.k).toBeLessThanOrEqual(1)
      jump = Math.max(jump, Math.abs(spell.k - was)); was = spell.k
    })
    expect(modes).toEqual(new Set(['oro', 'colores']))
    const enters = events.filter((e) => e.kind === 'enter').length
    expect(enters).toBeGreaterThan(3)
    expect((bright * 0.1) / enters).toBeGreaterThan(8)
    expect(rest).toBeGreaterThan(1500) // a veces, no siempre
    expect(jump).toBeLessThan(0.09)
  })
  it('nadie cambia de color sin que algo le haya entrado antes', () => {
    let entered = false
    tour(4, 200, (st, out) => {
      if (out.some((e) => e.kind === 'enter')) entered = true
      if (!entered) expect(st.spell.k).toBe(0)
    })
    expect(entered).toBe(true)
  })
})

describe('los ángeles', () => {
  it('pasan a veces, y en veinte minutos se ven los cuatro', () => {
    expect(ANGELS).toEqual(['serafin', 'querubin', 'ofanim', 'guardianes'])
    const seen = new Set()
    let on = 0
    tour(7, 1200, (st) => { if (st.angel.active) { seen.add(st.angel.form); on++ } })
    expect([...seen].sort()).toEqual([...ANGELS].sort())
    expect(on / 12000).toBeGreaterThan(0.08)
    expect(on / 12000).toBeLessThan(0.4)
  })
  it('los guardianes son cuatro, uno por esquina; los demás van de a uno', () => {
    for (const form of ANGELS) expect(angelCount(CONFIG, form)).toBe(form === 'guardianes' ? 4 : 1)
    const angel = { form: 'guardianes', t: CONFIG.angels.sec / 2, from: 1, turn: 2, base: 0.7 }
    const at = [0, 1, 2, 3].map((i) => angelAt(CONFIG, angel, i, {}))
    for (let i = 0; i < 4; i++) {
      const next = at[(i + 1) % 4], gap = Math.atan2(next.z, next.x) - Math.atan2(at[i].z, at[i].x)
      expect(Math.cos(gap)).toBeCloseTo(0, 5)
      expect(at[i].k).toBeCloseTo(1, 5)
    }
  })
  it('cruzan por el lado que se mira, lejos de la cámara y de las columnas, sin saltos', () => {
    const viewer = 0.4, lens = 23.4
    let was = null, frames = 0
    tour(7, 1200, (st) => {
      const { angel } = st
      if (!angel.active) { was = null; return }
      const now = Array.from({ length: angelCount(CONFIG, angel.form) }, (_, i) => angelAt(CONFIG, angel, i, {}))
      now.forEach((p, i) => {
        frames++
        expect(Math.hypot(p.x - Math.cos(viewer) * lens, p.z - Math.sin(viewer) * lens)).toBeGreaterThan(12)
        if (p.k > 0.9) expect(toColumn(p)).toBeGreaterThan(9)
        if (was) expect(Math.hypot(p.x - was[i].x, p.y - was[i].y, p.z - was[i].z)).toBeLessThan(1.6)
      })
      was = now
    }, { viewer })
    expect(frames).toBeGreaterThan(1000)
  })
  it('entran y salen desde la nada: chicos en la puerta, enteros en la sala', () => {
    for (const form of ANGELS) {
      const angel = { form, t: 0, from: 1, turn: 3, base: 0.7 }
      expect(angelAt(CONFIG, angel, 0, {}).k).toBeLessThan(0.02)
      expect(angelAt(CONFIG, { ...angel, t: CONFIG.angels.sec }, 0, {}).k).toBeLessThan(0.02)
      expect(angelAt(CONFIG, { ...angel, t: CONFIG.angels.sec / 2 }, 0, {}).k).toBeCloseTo(1, 5)
    }
  })
  it('el serafín espera a que se vaya el humo que esté pasando, así el suyo no lo corta', () => {
    const rand = seeded(3), state = createClinic(CONFIG, slotClass, rand)
    Object.assign(state.smoke, { active: true, kind: 'copal', t: 5 })
    state.own.angels.left = ['serafin']
    state.angel.wait = 0
    let waited = 0
    while (!state.angel.active && waited < 60) {
      const busy = state.smoke.active
      stepClinic(state, CONFIG, 0.1, eco, rand)
      if (state.angel.active) expect(busy && state.smoke.active).toBe(false)
      waited += 0.1
    }
    expect(state.angel.form).toBe('serafin')
    expect(waited).toBeGreaterThan(5)
    expect(waited).toBeLessThan(40)
  })
  it('la brasa del serafín toca al paciente: lo deja de oro y llena la sala de humo', () => {
    let checked = 0
    let was = null
    tour(7, 1200, (st, out) => {
      if (st.ember.k > 0) expect(st.angel.form).toBe('serafin')
      if (was?.ember > 0 && st.ember.k === 0) {
        checked++
        expect(st.spell.mode).toBe('oro')
        expect(st.spell.t).toBeGreaterThanOrEqual(0)
        expect(st.smoke.kind).toBe('gloria')
        expect(out.some((e) => e.kind === 'enter' && e.target === 'brasa')).toBe(true)
      }
      was = { ember: st.ember.k }
    })
    expect(checked).toBeGreaterThan(0)
  })
})

describe('los humos divinos', () => {
  it('pasan a veces y de distintas clases', () => {
    const seen = new Set()
    let on = 0
    tour(7, 900, (st) => { if (st.smoke.active) { on++; seen.add(st.smoke.kind) } })
    expect(seen).toEqual(new Set(Object.keys(CONFIG.smoke.kinds)))
    expect(on / 9000).toBeGreaterThan(0.2)
    expect(on / 9000).toBeLessThan(0.7)
  })
  it('cada bocanada nace y muere transparente, y nunca se pega a la cámara', () => {
    const viewer = 0.4
    let seen = 0
    const was = []
    tour(3, 500, (st) => {
      for (let i = 0; i < CONFIG.smoke.puffs; i++) {
        const p = smokeAt(CONFIG, st, i, {})
        expect(p.k).toBeGreaterThanOrEqual(0)
        expect(p.k).toBeLessThanOrEqual(1)
        if (was[i] !== undefined) expect(Math.abs(p.k - was[i])).toBeLessThan(0.12)
        was[i] = p.k
        if (!(p.k > 0)) continue
        seen++
        expect(Math.hypot(p.x - Math.cos(viewer) * 23.4, p.z - Math.sin(viewer) * 23.4)).toBeGreaterThan(9)
        expect(p.y).toBeGreaterThan(1)
      }
    }, { viewer })
    expect(seen).toBeGreaterThan(1000)
  })
})

describe('lo que pasa cuando un ser dorado se acerca', () => {
  const KINDS = ['purga', 'oro', 'siembra', 'florece']
  /** Lo que trajo cada visita, en orden. */
  const gifts = (seed, sec, each = () => {}) => {
    const seen = []
    let was = 0
    tour(seed, sec, (st) => {
      if (st.gift.n !== was) { was = st.gift.n; seen.push(st.gift.kind) }
      each(st)
    })
    return seen
  }
  it('la purga es solo una de las cosas que pueden pasar, y nunca viene dos veces seguidas', () => {
    for (const seed of [2, 5, 7]) {
      const seen = gifts(seed, 1500)
      expect(new Set(seen)).toEqual(new Set(KINDS))
      expect(seen.filter((k) => k === 'purga').length / seen.length).toBeLessThan(0.45)
      seen.forEach((k, i) => { if (i) expect(k).not.toBe(seen[i - 1]) })
    }
  })
  it('si no toca purga no sale nada oscuro, y la persona igual queda limpia', () => {
    let blessed = 0
    gifts(7, 1200, (st) => {
      if (st.gift.kind === 'purga' || !st.gift.active) return
      blessed++
      expect(st.purging).toBe(false)
      expect(st.shades.every((s) => !(s.k > 0))).toBe(true)
      if (st.gift.t > CONFIG.gifts.sec - 1) expect(st.burden).toBeLessThan(0.1)
    })
    expect(blessed).toBeGreaterThan(300)
  })
  it('lo dorado y las flores salen del cuerpo; las que siembran van hacia él', () => {
    const ends = { oro: [], siembra: [], florece: [] }
    const track = new Map()
    gifts(7, 1200, (st) => {
      for (let i = 0; i < CONFIG.gifts.count; i++) {
        const g = giftAt(CONFIG, st, i, {}), was = track.get(i)
        expect(g.k).toBeGreaterThanOrEqual(0)
        expect(g.k).toBeLessThanOrEqual(1)
        const body = Math.hypot(Math.max(0, Math.abs(g.x) - 4.5), g.y - st.patient.y, g.z)
        if (g.k > 0) {
          expect(g.y).toBeGreaterThan(0)
          expect(reach(g)).toBeLessThan(22)
          if (was) { was.last = body; expect(Math.abs(g.k - was.k)).toBeLessThan(0.25); was.k = g.k } else track.set(i, { kind: st.gift.kind, first: body, last: body, k: g.k })
        } else if (was) { ends[was.kind].push(was); track.delete(i) }
      }
    })
    for (const kind of ['oro', 'florece']) {
      expect(ends[kind].length).toBeGreaterThan(20)
      for (const e of ends[kind]) { expect(e.first).toBeLessThan(3); expect(e.last).toBeGreaterThan(e.first + 3) }
    }
    expect(ends.siembra.length).toBeGreaterThan(20)
    for (const e of ends.siembra) { expect(e.first).toBeGreaterThan(4); expect(e.last).toBeLessThan(2.5) }
  })
  it('cuando le meten flores queda cambiando de color', () => {
    let last = null, checked = 0
    tour(7, 1200, (st, out) => {
      const e = out.find((x) => x.kind === 'enter' && x.target === 'flores')
      if (e) { checked++; expect(last).toBe('siembra'); expect(st.spell.mode).toBe('colores') }
      last = st.gift.kind
    })
    expect(checked).toBeGreaterThan(0)
  })
})

describe('la sala llena de flores', () => {
  it('pasa a veces: brota desde la camilla hacia afuera, queda un rato y se cierra', () => {
    let full = 0, none = 0, jump = 0
    const was = []
    const { events } = tour(7, 900, (st) => {
      let open = 0
      for (let i = 0; i < CONFIG.bloom.count; i += 9) {
        const f = flowerAt(CONFIG, st, i, {})
        open += f.k
        if (was[i] !== undefined) jump = Math.max(jump, Math.abs(f.k - was[i]))
        was[i] = f.k
        if (f.k > 0) { expect(reach(f)).toBeGreaterThan(5); expect(reach(f)).toBeLessThan(CONFIG.hall.radius); expect(f.y).toBeGreaterThanOrEqual(0) }
      }
      const share = open / Math.ceil(CONFIG.bloom.count / 9)
      if (share > 0.9) full++
      if (share === 0) none++
    })
    const blooms = events.filter((e) => e.kind === 'bloom').length
    expect(blooms).toBeGreaterThanOrEqual(2)
    expect((full * 0.1) / blooms).toBeGreaterThan(6)
    expect(none / 9000).toBeGreaterThan(0.5)
    expect(jump).toBeLessThan(0.15)
  })
  it('las de cerca se abren antes que las de lejos', () => {
    const st = { bloom: { t: 3 } }
    const all = Array.from({ length: CONFIG.bloom.count }, (_, i) => flowerAt(CONFIG, st, i, {}))
    const mean = (list) => list.reduce((a, f) => a + f.k, 0) / list.length
    expect(mean(all.filter((f) => reach(f) < 16))).toBeGreaterThan(mean(all.filter((f) => reach(f) > 26)) + 0.3)
  })
})

describe('la gran boa negra', () => {
  const viewer = 0.4
  it('pasa a veces: nunca en los primeros dos minutos, y a lo más ocupa un quinto del tiempo', () => {
    for (const seed of [2, 7]) {
      let on = 0, trips = 0, was = false
      tour(seed, 1500, (st) => {
        const { active } = st.great
        if (active) { on++; expect(st.t).toBeGreaterThan(120) }
        if (active && !was) trips++
        was = active
      })
      expect(trips).toBeGreaterThanOrEqual(3)
      expect(on / 15000).toBeLessThan(0.2)
    }
  })
  it('entra por el fondo, sube por la bóveda sobre quien mira y sale por otra puerta', () => {
    let first = null, last = null, top = 0, over = 0
    tour(7, 420, (st) => {
      if (!st.great.active) return
      const p = spineAt(CONFIG, st.great, 0, {})
      if (reach(p) > CONFIG.hall.radius) { if (first) last ??= { ...p }; return }
      first ??= { ...p }
      top = Math.max(top, p.y)
      if (Math.cos(Math.atan2(p.z, p.x) - viewer) > 0.9) over = Math.max(over, p.y)
    }, { dt: 0.05, viewer })
    const a = (p) => Math.atan2(p.z, p.x)
    expect(Math.cos(a(first) - viewer)).toBeLessThan(-0.65)
    expect(top).toBeGreaterThan(30)
    expect(over).toBeGreaterThan(28)
    expect(Math.cos(a(first) - a(last))).toBeLessThan(0.8)
  })
  it('todo su cuerpo va seguido, sin chocar columnas, ni el piso, ni la cámara', () => {
    let seen = 0
    tour(7, 420, (st) => {
      if (!st.great.active) return
      let was = null
      for (let k = 0; k <= 40; k++) {
        const p = spineAt(CONFIG, st.great, (k / 40) * CONFIG.great.long, {})
        if (was) {
          const gap = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)
          expect(gap).toBeGreaterThan(CONFIG.great.long / 40 * 0.6)
          expect(gap).toBeLessThan(CONFIG.great.long / 40 * 1.05)
        }
        was = { ...p }
        if (reach(p) > CONFIG.hall.radius) continue
        seen++
        expect(toColumn(p)).toBeGreaterThan(4.6 + CONFIG.great.girth)
        expect(p.y).toBeGreaterThan(CONFIG.great.girth + 1)
        expect(Math.hypot(p.x - Math.cos(viewer) * 23.4, p.y - 16.4, p.z - Math.sin(viewer) * 23.4)).toBeGreaterThan(9)
      }
    }, { viewer, dt: 0.2 })
    expect(seen).toBeGreaterThan(1000)
  })
  it('el ambiente se pone pesado con ella y se alivia cuando se va, siempre de a poco', () => {
    let peak = 0, jump = 0, was = 0
    const { state } = tour(7, 420, (st) => {
      peak = Math.max(peak, st.great.weight)
      jump = Math.max(jump, Math.abs(st.great.weight - was)); was = st.great.weight
      if (!st.great.active && st.great.idle > 12) expect(st.great.weight).toBe(0)
    })
    expect(peak).toBe(1)
    expect(jump).toBeLessThan(0.03)
    expect(state.great.trips).toBeGreaterThan(0)
  })
  it('nadie más entra mientras está: ni dorados, ni espíritus, ni ángeles', () => {
    let on = false
    tour(5, 900, (st) => {
      if (st.great.active && !on) for (const who of [st.spirit, st.angel, st.visit]) expect(who.active).toBe(false)
      on = st.great.active
      if (on) for (const who of [st.spirit, st.angel, st.visit]) expect(who.active).toBe(false)
    })
  })
})

describe('el azar propio', () => {
  it('sumar espíritus no cambia el orden de las visitas doradas', () => {
    const forms = (chance) => {
      const cfg = { ...CONFIG, spirits: { ...CONFIG.spirits, chance }, angels: { ...CONFIG.angels, chance } }
      const rand = seeded(7), state = createClinic(cfg, slotClass, rand), seen = []
      for (let i = 0; i < 4000; i++) { stepClinic(state, cfg, 0.1, eco, rand); if (seen.at(-1) !== state.visit.form) seen.push(state.visit.form) }
      return seen
    }
    expect(forms(0)).toEqual(forms(1))
  })
})
