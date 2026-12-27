import { describe, it, expect } from 'vitest'
import { createClinic, stepClinic, scareClinic, doorAngle } from '../src/sim/clinicField.js'
import { angelAt, angelCount, flowerAt, grandAt, giftAt, hushAt, smokeAt, spineAt } from '../src/sim/clinicSpirits.js'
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
  it('en tres cuartos de hora vienen todos: animales y otras formas', () => {
    expect(SPIRITS).toEqual(['pantera', 'bufeo', 'boa', 'colibri', 'ayahuma', 'flor'])
    for (const seed of [2, 7]) {
      const seen = new Set()
      tour(seed, 2700, (st) => { if (st.spirit.active) seen.add(st.spirit.form) })
      expect([...seen].sort()).toEqual([...SPIRITS].sort())
    }
  })
  it('entran por una puerta que se está mirando, llegan al cuerpo achicándose y desaparecen en él', () => {
    let trips = 0
    let was = null
    tour(7, 1800, (st) => {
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
  it('vienen cuando no hay seres dorados junto al cojín', () => {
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
    const { events } = tour(7, 1500, (st) => {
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
  it('pasan a veces, y en una hora se ven los cuatro', () => {
    expect(ANGELS).toEqual(['serafin', 'querubin', 'ofanim', 'guardianes'])
    const seen = new Set()
    let on = 0
    tour(7, 3600, (st) => { if (st.angel.active) { seen.add(st.angel.form); on++ } })
    expect([...seen].sort()).toEqual([...ANGELS].sort())
    expect(on / 36000).toBeGreaterThan(0.02)
    expect(on / 36000).toBeLessThan(0.4)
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
    tour(7, 3600, (st) => {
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
    tour(7, 3600, (st, out) => {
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
    tour(7, 3600, (st) => { if (st.smoke.active) { on++; seen.add(st.smoke.kind) } })
    expect(seen).toEqual(new Set(Object.keys(CONFIG.smoke.kinds)))
    expect(on / 36000).toBeGreaterThan(0.2)
    expect(on / 36000).toBeLessThan(0.7)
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
  it('pasa a veces: brota desde el cojín hacia afuera, queda un rato y se cierra', () => {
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

describe('las pausas entre unos y otros', () => {
  it('cada visita tiene su rato: nadie se encima y siempre queda la sala en calma antes del siguiente', () => {
    for (const seed of [2, 3, 5, 7]) {
      let calm = 0, was = false, empty = 0, arrivals = 0
      tour(seed, 2400, (st) => {
        const on = [st.visit, st.spirit, st.angel, st.great, st.crown, st.grand].filter((w) => w.active).length
        expect(on).toBeLessThanOrEqual(1)
        if (on && !was && st.t > 30) { arrivals++; expect(calm).toBeGreaterThan(13) }
        if (on) calm = 0; else { calm += 0.1; empty++ }
        was = on > 0
      })
      expect(arrivals).toBeGreaterThan(20) // con calma, pero sin que la sala quede muerta
      expect(empty / 24000).toBeGreaterThan(0.45)
    }
  })
})

describe('las grandes visitas', () => {
  const viewer = 0.4, FORMS = ['hongo', 'venado', 'ajolote', 'sirena']
  /** Hace venir a una y entrega cada cuadro. */
  const bring = (form, each = () => {}, sec = 75) => {
    const rand = seeded(7), state = createClinic(CONFIG, slotClass, rand), events = []
    Object.assign(state.visit, { wait: 90 })
    state.own.grands.left = [form]
    state.grand.wait = 0
    for (let i = 0; i < sec * 20; i++) {
      state.viewer = viewer
      events.push(...stepClinic(state, CONFIG, 0.05, eco, rand))
      each(state)
    }
    return { state, events }
  }
  it('vienen a veces, por turno: la boa primero, y en dos horas pasan todas', () => {
    expect(Object.keys(CONFIG.grand.forms)).toEqual(FORMS)
    for (const seed of [2, 7]) {
      const order = []
      let was = null
      tour(seed, 7200, (st) => {
        const now = st.great.active ? 'boa' : st.grand.active ? st.grand.form : null
        if (now && now !== was) order.push(now)
        was = now
      }, { dt: 0.2 })
      expect(order[0]).toBe('boa')
      expect(new Set(order)).toEqual(new Set(['boa', ...FORMS]))
      order.forEach((f, i) => { if (i) expect(f).not.toBe(order[i - 1]) })
    }
  })
  it('entran por el fondo, se quedan a un lado de la lámpara, a la vista, y se van sin saltos ni choques', () => {
    for (const form of ['hongo', 'venado', 'sirena']) {
      for (const who of form === 'venado' ? [0, 1] : [0]) {
        let was = null, seen = 0, first = null, last = null
        bring(form, (st) => {
          if (!st.grand.active) { was = null; return }
          const p = grandAt(CONFIG, st.grand, who, {})
          first ??= { ...p }; last = { ...p }
          expect(p.k).toBeGreaterThan(0.45) // nunca se esfuma: entra y sale con su cuerpo
          expect(toColumn(p)).toBeGreaterThan(8)
          expect(Math.hypot(p.x - Math.cos(viewer) * 23.4, p.z - Math.sin(viewer) * 23.4)).toBeGreaterThan(20)
          if (was) expect(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)).toBeLessThan(0.6)
          if (p.stay === 1) {
            seen++
            const off = Math.abs(Math.atan2(Math.sin(Math.atan2(p.z, p.x) - viewer), Math.cos(Math.atan2(p.z, p.x) - viewer)))
            expect(off).toBeGreaterThan(1.7) // al fondo
            expect(off).toBeLessThan(2.5) // pero no detrás de la lámpara
            expect(p.k).toBeCloseTo(1, 5)
          }
          was = { ...p }
        })
        expect(seen).toBeGreaterThan(200)
        for (const p of [first, last]) {
          // Cruza el portal hasta perderse entera del otro lado.
          expect(reach(p)).toBeGreaterThan(CONFIG.hall.radius + 6)
          const a = Math.atan2(p.z, p.x) / (Math.PI / 4)
          expect(Math.abs(a - Math.round(a))).toBeLessThan(0.01)
        }
      }
    }
  })
  it('si la cámara gira, la acompañan de a poco para no quedar detrás de la lámpara', () => {
    const rand = seeded(7), state = createClinic(CONFIG, slotClass, rand)
    state.visit.wait = 90
    state.own.grands.left = ['hongo']
    state.grand.wait = 0
    let seen = 0, was = null
    for (let i = 0; i < 32 * 20; i++) {
      const look = 0.4 + i * 0.05 * 0.03 // lo que gira sola
      state.viewer = look
      stepClinic(state, CONFIG, 0.05, eco, rand)
      const p = grandAt(CONFIG, state.grand, 0, {})
      if (was) expect(Math.hypot(p.x - was.x, p.z - was.z)).toBeLessThan(0.6)
      was = p
      if (p.stay !== 1) continue
      seen++
      const a = Math.atan2(p.z, p.x) - look, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))
      expect(Math.abs(off - (Math.PI - CONFIG.grand.side))).toBeLessThan(0.12)
    }
    expect(seen).toBeGreaterThan(200)
  })
  it('el venado va por el suelo y el águila por el aire, uno a cada lado', () => {
    bring('venado', (st) => {
      if (!st.grand.active) return
      const deer = grandAt(CONFIG, st.grand, 0, {}), eagle = grandAt(CONFIG, st.grand, 1, {})
      expect(deer.y).toBe(0)
      expect(eagle.y).toBeGreaterThan(8)
      expect(Math.hypot(deer.x - eagle.x, deer.z - eagle.z)).toBeGreaterThan(15)
    })
  })
  it('el ajolote es más grueso que la boa y da la vuelta entera por la bóveda sin tocar nada', () => {
    expect(CONFIG.grand.forms.ajolote.girth).toBeGreaterThan(CONFIG.great.girth)
    let top = 0, seen = 0
    const { state } = bring('ajolote', (st) => {
      if (!st.grand.active) return
      for (let k = 0; k <= 16; k++) {
        const p = spineAt(CONFIG, st.grand, (k / 16) * CONFIG.grand.forms.ajolote.long, {})
        if (reach(p) > CONFIG.hall.radius) continue
        seen++
        top = Math.max(top, p.y)
        expect(toColumn(p)).toBeGreaterThan(4.6 + CONFIG.grand.forms.ajolote.girth)
        expect(Math.hypot(p.x - Math.cos(viewer) * 23.4, p.y - 16.4, p.z - Math.sin(viewer) * 23.4)).toBeGreaterThan(8)
      }
    })
    expect(seen).toBeGreaterThan(1000)
    expect(top).toBeGreaterThan(28)
    expect(state.grand.active).toBe(false)
  })
  it('cada una trae su ambiente: de a poco, y al irse no queda nada', () => {
    const peak = {}
    for (const form of FORMS) {
      const top = peak[form] = { weight: 0, vivid: 0, volt: 0 }, was = { ...top }
      const { state, events } = bring(form, (st) => {
        for (const key in top) {
          top[key] = Math.max(top[key], st.mood[key])
          expect(Math.abs(st.mood[key] - was[key])).toBeLessThan(0.02)
          was[key] = st.mood[key]
        }
      })
      expect(events.filter((e) => e.kind === 'grand').map((e) => e.target)).toEqual([form])
      expect(state.mood).toEqual({ weight: 0, vivid: 0, volt: 0 })
    }
    for (const form of ['hongo', 'venado']) { expect(peak[form].weight).toBeGreaterThan(0.6); expect(peak[form].vivid).toBeGreaterThan(0.8) }
    expect(peak.venado.volt).toBe(1)
    for (const form of ['hongo', 'ajolote', 'sirena']) expect(peak[form].volt).toBeLessThan(0.5)
    expect(peak.sirena.weight).toBe(0)
  })
  it('la boa sigue siendo oscura: pesa, pero sin color ni electricidad', () => {
    let on = 0
    tour(7, 420, (st) => { if (st.great.weight === 1) { on++; expect(st.mood).toEqual({ weight: 0, vivid: 0, volt: 0 }) } })
    expect(on).toBeGreaterThan(50)
  })
})

describe('la luz en la coronilla', () => {
  it('a veces, meditando, baja una luz y le entra por la coronilla', () => {
    for (const seed of [2, 7]) {
      let on = 0
      const { events } = tour(seed, 3600, (st) => { if (st.crown.active) on++ })
      const n = events.filter((e) => e.kind === 'crown').length
      expect(n).toBeGreaterThanOrEqual(3)
      expect(on / 36000).toBeLessThan(0.15)
    }
  })
  it('primero baja y recién después lo llena; se enciende y se apaga de a poco, y él sube un poco', () => {
    let was = null, high = 0, full = 0
    tour(7, 2400, (st) => {
      const { crown: c } = st
      for (const v of [c.k, c.down, c.fill]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
      if (c.fill > 0) expect(c.down).toBe(1)
      if (was) expect(Math.abs(c.k - was.k)).toBeLessThan(0.1)
      if (!c.active) expect(c.k).toBe(0)
      if (c.fill === 1 && c.k > 0.9) { full++; high = Math.max(high, st.patient.y) }
      was = { ...c }
    })
    expect(full).toBeGreaterThan(20)
    expect(high).toBeGreaterThan(CONFIG.patient.low + 1.5)
  })
})

describe('la gran boa negra', () => {
  const viewer = 0.4
  it('pasa a veces: nunca en los primeros dos minutos, y es de las raras', () => {
    for (const seed of [2, 7]) {
      let on = 0, trips = 0, was = false
      tour(seed, 5400, (st) => {
        const { active } = st.great
        if (active) { on++; expect(st.t).toBeGreaterThan(120) }
        if (active && !was) trips++
        was = active
      })
      expect(trips).toBeGreaterThanOrEqual(2)
      expect(on / 54000).toBeLessThan(0.08)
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

describe('las oleadas y el umbral', () => {
  const anyone = (st) => st.visit.active || st.spirit.active || st.angel.active || st.great.active || st.crown.active || st.grand.active
  it('en un rato largo hay varias oleadas, y entre una y otra él queda solo', () => {
    for (const seed of [2, 7]) {
      let still = 0, long = 0, n = 0
      tour(seed, 1800, (st) => {
        if (hushAt(CONFIG, st.tide, st.t) < 1) { still = 0; return }
        if (!still) n++
        still += 0.1
        long = Math.max(long, still)
        expect(anyone(st)).toBe(false)
        // Nadie a la vista: todos del otro lado de los portales.
        for (const s of [...st.doctors, ...st.eyes, ...st.serpents]) if (still > 4) { expect(reach(s)).toBeGreaterThan(CONFIG.hall.radius + 2); expect(s.visible).toBe(false) }
      })
      expect(n).toBeGreaterThanOrEqual(4)
      expect(n).toBeLessThanOrEqual(9)
      expect(long).toBeGreaterThan(30)
      expect(long).toBeLessThan(60)
    }
  })
  it('se van y vuelven caminando por las puertas, sin saltos ni rozar columnas', () => {
    const was = new Map()
    let crossed = 0
    tour(7, 600, (st) => {
      const u = hushAt(CONFIG, st.tide, st.t)
      for (const s of [...st.doctors, ...st.eyes, ...st.serpents]) {
        const p = { x: s.x, y: s.y, z: s.z }, q = was.get(s)
        was.set(s, p)
        if (reach(p) > CONFIG.hall.radius + 2) continue // del otro lado nadie lo ve
        if (u > 0) {
          expect(toColumn(p)).toBeGreaterThan(6)
          if (reach(p) > CONFIG.hall.radius - 6) { crossed++; expect(p.y).toBeLessThan(18) }
        }
        if (u > 0 && q && reach(q) < CONFIG.hall.radius + 2) expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(1.4)
      }
    })
    expect(crossed).toBeGreaterThan(50)
  })
  it('la tensión crece con la oleada y las pausas se acortan; en el umbral no queda nada', () => {
    const early = [], late = []
    for (const seed of [2, 3, 5, 7]) {
      let calm = 0, was = false, heat = 0
      tour(seed, 3600, (st) => {
        const on = anyone(st)
        if (on && !was && st.t > 30 && hushAt(CONFIG, st.tide, st.t) === 0) (heat < 0.3 ? early : heat > 0.8 ? late : []).push(calm)
        if (!on && was) heat = st.tide.heat
        calm = on ? 0 : calm + 0.1
        was = on
        expect(st.tide.heat).toBeGreaterThanOrEqual(0)
        expect(st.tide.heat).toBeLessThanOrEqual(1)
        if (hushAt(CONFIG, st.tide, st.t) === 1) expect(st.tide.heat).toBe(0)
      })
    }
    const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1]
    expect(early.length).toBeGreaterThan(5)
    expect(late.length).toBeGreaterThan(5)
    expect(mid(late)).toBeLessThan(mid(early) * 0.75)
  })
  it('agitar en pleno umbral los trae de vuelta', () => {
    const rand = seeded(7), state = createClinic(CONFIG, slotClass, rand)
    state.viewer = 0.4
    for (let i = 0; i < 9000 && hushAt(CONFIG, state.tide, state.t) < 1; i++) stepClinic(state, CONFIG, 0.1, eco, rand)
    expect(hushAt(CONFIG, state.tide, state.t)).toBe(1)
    scareClinic(state, CONFIG, 1)
    for (let i = 0; i < 200; i++) stepClinic(state, CONFIG, 0.1, eco, rand)
    expect(hushAt(CONFIG, state.tide, state.t)).toBe(0)
    expect(state.visit.active).toBe(true)
    for (const d of state.doctors) expect(reach(d)).toBeLessThan(25)
  })
})

describe('la flor del ojo, arriba', () => {
  it('viene a ratos: casi siempre el techo está libre, y se abre y se cierra sin saltos', () => {
    for (const seed of [2, 7, 11]) {
      let open = 0, times = 0, was = 0, longest = 0, run = 0, away = 0, gone = 0
      tour(seed, 1800, (st) => {
        const { k } = st.lamp
        expect(k).toBeGreaterThanOrEqual(0)
        expect(k).toBeLessThanOrEqual(1)
        expect(Math.abs(k - was)).toBeLessThan(0.05)
        if (k > 0 && was === 0) times++
        run = k > 0 ? run + 0.1 : 0
        gone = k > 0 ? 0 : gone + 0.1
        if (k > 0) open += 0.1
        longest = Math.max(longest, run); away = Math.max(away, gone)
        was = k
      })
      expect(times).toBeGreaterThanOrEqual(8)
      expect(open / 1800).toBeLessThan(0.25)
      expect(longest).toBeLessThan(45)
      expect(away).toBeLessThan(240)
    }
  })
  it('al llegar no está', () => {
    tour(7, 20, (st) => expect(st.lamp.k).toBe(0))
  })
  it('la luz que baja a la coronilla sale de ella', () => {
    let seen = 0
    tour(7, 3600, (st) => {
      if (!(st.crown.down > 0.5 && st.crown.k > 0.5)) return
      seen++
      expect(st.lamp.k).toBeGreaterThan(0.6)
    })
    expect(seen).toBeGreaterThan(0)
  })
  it('deja el espacio libre a las visitas gigantes y al umbral', () => {
    let grand = 0, still = 0
    for (const seed of [2, 7]) tour(seed, 3600, (st) => {
      if (st.grand.active && st.grand.t > 8) { grand++; expect(st.lamp.k).toBe(0) }
      if (hushAt(CONFIG, st.tide, st.t) === 1) { still++; expect(st.lamp.k).toBe(0) }
    })
    expect(grand).toBeGreaterThan(0)
    expect(still).toBeGreaterThan(0)
  })
})
