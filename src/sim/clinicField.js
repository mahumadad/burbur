// La CLÍNICA por dentro. Puro (sin three): quién está, dónde, y cuándo la sala se
// abre, se pliega o mira. Las visitas de los seres dorados son el corazón: entran
// por una puerta, se inclinan sobre el paciente y se van por otra.
//
// La inspiran los vegetalistas de Iquitos que entrevistó Luis Eduardo Luna (1984): los
// espíritus de las plantas ("doctorcitos") se presentan con formas humanas o animales,
// a menudo como gente pequeña y fuerte; la enfermedad es algo que está en el cuerpo
// (flema, virotes) y se saca; y un pajarito se comió los gusanos de un enfermo.

import { angelAt, between, busy, createSpirits, createTide, doorAngle, ebbing, grandAt, hushAt, pace, retreat, smooth, spineAt, stepSpirits, stepTide, surge, toward } from './clinicSpirits.js'

export { doorAngle }
const TAU = Math.PI * 2
export const EVENT_KINDS = ['arrive', 'tend', 'depart', 'fold', 'gaze', 'rise', 'purge', 'clean', 'sun', 'spirit', 'enter', 'angel', 'smoke', 'gift', 'bloom', 'great', 'crown', 'grand', 'umbral', 'ola']

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const floorOf = (cfg, seasonT) => cfg.floors[Math.floor((((seasonT % 1) + 1) % 1) * cfg.floors.length)]

/** Punto de la serpiente en el instante t: cada cuenta es la cabeza de hace un rato. */
export function serpentAt(cfg, s, t, out, tide = null) {
  const { ring, y } = cfg.serpent
  const a = s.a + t * 0.28 * s.way
  const r = (ring[0] + ring[1]) / 2 + ((ring[1] - ring[0]) / 2) * Math.sin(t * 0.5 + s.seed * 9)
  const u = tide ? hushAt(cfg, tide, t) : 0
  retreat(cfg, s.gate, u, a, r, out)
  out.y = (y[0] + y[1]) / 2 + ((y[1] - y[0]) / 2) * Math.sin(t * 0.7 + s.seed * 23)
  out.y += (cfg.tide.y - out.y) * smooth(u / 0.7) // baja hasta caber por la puerta
  return out
}

/** Deja decidida la próxima visita: cuántos, por dónde entran y por dónde salen. */
function plan(state, cfg, wait, rand) {
  const { doors } = cfg.hall
  // Primero los altos; después todas las formas en orden barajado, sin repetir hasta agotarlas.
  if (!state.bag.length) {
    state.bag = Object.keys(cfg.golden.forms).filter((f) => f !== state.visit.form)
    for (let i = state.bag.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [state.bag[i], state.bag[j]] = [state.bag[j], state.bag[i]]
    }
  }
  const form = state.visit.form ? state.bag.pop() : 'altos'
  const [least, most] = cfg.golden.forms[form].group
  // Nunca más de dos visitas sin sol.
  const sun = !!state.visit.form && (form === 'fenix' || state.sunless > 1 || rand() < cfg.sun.chance)
  state.sunless = sun ? 0 : state.sunless + 1
  const from = Math.floor(rand() * doors)
  const turn = (rand() < 0.5 ? -1 : 1) * (2 + Math.floor(rand() * 2))
  Object.assign(state.visit, {
    form, sun, aimed: false, active: false, wait, t: 0, from, turn, to: (from + turn + doors) % doors,
    count: least + Math.floor(rand() * (most - least + 1)),
    said: 0,
  })
}

export function createClinic(cfg, slotClass, rand = Math.random) {
  const slots = Array.from({ length: 18 }, (_, i) => ({
    type: slotClass(i), index: i, seed: rand(), visible: true, x: 0, y: 0, z: 0, heading: 0,
  }))
  const of = (type) => slots.filter((s) => s.type === type)
  const doctors = of('doctor'), eyes = of('eye'), serpents = of('serpent'), golden = of('golden')
  doctors.forEach((d, i) => { d.a = (i / doctors.length) * TAU + 0.3; d.r = cfg.doctor.ring; d.push = 0; d.bow = 0 })
  eyes.forEach((e, i) => { e.a = (i / eyes.length) * TAU })
  serpents.forEach((s, i) => { s.a = (i / serpents.length) * TAU; s.way = i % 2 ? -1 : 1 })
  golden.forEach((g) => { g.visible = false; g.tend = 0; g.spread = 0; g.form = 'altos' })
  const state = {
    t: 0, round: 0, slots, doctors, eyes, serpents, golden,
    doors: Array.from({ length: cfg.hall.doors }, (_, i) => ({ a: doorAngle(cfg, i), open: 0 })),
    visit: {}, bag: [], sunless: 0,
    viewer: null, // ángulo de la cámara, si hay alguien mirando
    sun: 0, sunT: -1,
    // `burden` es lo que carga la persona: 1 al llegar, 0 limpia.
    burden: 1, purging: false, purgeWait: 0, released: 0,
    shades: Array.from({ length: cfg.purge.shades }, () => ({ kind: 'flema', k: 0, t: 0, x: 0, y: 0, z: 0, heading: 0, seed: rand() })),
    bird: { k: 0, x: 0, y: 0, z: 0, heading: 0, eaten: 0 },
    patient: { x: 0, y: cfg.patient.low, lift: 0, risen: false },
    fold: 0, foldT: -1, foldWait: cfg.fold.firstAfter,
    gaze: 0, gazeT: 0, gazeWait: cfg.gaze.firstAfter,
    lamp: { k: 0, t: -1, wait: cfg.lamp.firstAfter, n: 0 },
    breath: 0,
    said: {},
  }
  const own = createSpirits(cfg, golden[0].seed)
  Object.assign(state, { own, spirit: own.spirit, angel: own.angel, ember: own.ember, spell: own.spell, smoke: own.smoke, gift: own.gift, bloom: own.bloom, great: own.great, crown: own.crown, grand: own.grand, mood: own.mood })
  state.tide = createTide(cfg, own.rand)
  plan(state, cfg, cfg.golden.firstAfter, rand)
  place(state, cfg)
  return state
}

function tell(state, cfg, events, kind, extra) {
  if (state.t - (state.said[kind] ?? -Infinity) < cfg.cadence[kind]) return
  state.said[kind] = state.t
  events.push({ type: 'moment', kind, ...extra })
}

// ─── Seres dorados ─────────────────────────────────────────────────────────
/**
 * Pone a `g` a la fracción `out01` del camino cojín → puerta, girado `turn` (de 1,
 * su lugar junto al cojín, a 0, el eje de la puerta). Entre las columnas ya va derecho.
 */
function walk(cfg, door, side, out01, turn, g) {
  const inner = cfg.golden.forms[g.form].bedside, outer = cfg.hall.radius - 1
  const r = inner + (outer - inner) * out01
  const a = door + side * turn
  g.x = Math.cos(a) * r
  g.z = Math.sin(a) * r
}

/** Altura y alas según qué tan adentro va: entre las columnas pasan plegadas. */
function wing(cfg, g, t) {
  const { fly } = cfg.golden.forms[g.form], r = Math.hypot(g.x, g.z)
  g.spread = smooth((cfg.hall.columns - 2 - r) / 7)
  if (!fly) { g.y = 0.5 + Math.sin(t * 1.1 + g.seed * 9) * 0.3; return }
  const [door, over, bed] = fly
  const inside = smooth((44 - r) / 16), down = smooth((24 - r) / (24 - cfg.golden.forms[g.form].bedside))
  g.y = door + (over - door) * inside + (bed - over) * down + Math.sin(t * 1.3 + g.seed * 9) * 0.5
}

function stepVisit(state, cfg, dt, events, rand) {
  const { visit: v, golden } = state
  const { enterSec, tendSec, leaveSec, gapSec, restSec } = cfg.golden
  if (!v.active) {
    // Antes de abrir la puerta se elige la que queda enfrente de quien mira.
    if (state.viewer !== null && !v.aimed && v.wait < 2) {
      v.aimed = true
      const { doors } = cfg.hall
      v.from = (Math.floor((state.viewer / TAU + 0.5) * doors) + (state.golden[0].seed < 0.5 ? 0 : 1) + 2 * doors) % doors
      v.to = (v.from + v.turn + doors) % doors
    }
    // Mientras haya otro adentro, o por entrar, nadie abre otra puerta. Si los llamaron
    // agitando, solo esperan a las grandes.
    const { great, grand } = state, hold = great.active || great.wait < Infinity || grand.active || grand.wait < Infinity || (!v.called && busy(state.own))
    if (ebbing(state.tide)) return // la oleada terminó: nadie más entra
    if (!hold) v.wait -= dt
    else v.wait = Math.max(cfg.calm.sec * pace(cfg, state.tide), v.wait - dt)
    if (v.wait > 0) return
    v.active = true
    v.called = false
    v.t = 0
  }
  v.t += dt
  const from = doorAngle(cfg, v.from), to = from + (v.turn / cfg.hall.doors) * TAU
  let left = 0
  golden.forEach((g, k) => {
    const u = v.t - k * gapSec
    g.visible = k < v.count && u >= 0 && u < enterSec + tendSec + leaveSec
    if (k < v.count && u < enterSec + tendSec + leaveSec) left++
    if (!g.visible) { g.tend = 0; return }
    g.form = v.form
    // Junto al cojín cada uno tiene su lugar.
    const side = (k - (v.count - 1) / 2) * 0.75
    const px = g.x, pz = g.z
    if (u < enterSec + tendSec) walk(cfg, from, side, 1 - smooth(u / enterSec), smooth(u / enterSec * 2 - 1), g)
    else {
      // Al irse, primero rodea el cojín sin apuro y después toma el pasillo.
      const p = (u - enterSec - tendSec) / leaveSec
      walk(cfg, to, from + side - to, smooth((p - 0.35) / 0.65), 1 - smooth(p / 0.6), g)
    }
    const u2 = u - enterSec
    g.tend = smooth(u2 / 1.6) * smooth((tendSec - u2) / 1.6)
    // Mira hacia donde avanza; al atender, al paciente.
    if (g.tend > 0.02 || Math.hypot(g.x - px, g.z - pz) < 1e-4) g.heading = Math.atan2(-g.z, -g.x)
    else g.heading = Math.atan2(g.z - pz, g.x - px)
    wing(cfg, g, state.t)
  })
  const lead = golden[0]
  if (v.said === 0) { v.said = 1; tell(state, cfg, events, 'arrive', { agentIdx: lead.index, target: v.form }) }
  if (v.said === 1 && v.t > enterSec) { v.said = 2; tell(state, cfg, events, 'tend', { agentIdx: lead.index, target: v.form }) }
  if (v.sun && state.sunT < 0 && v.said === 2 && v.t > enterSec + 2 && v.t - dt <= enterSec + 2) { state.sunT = 0; tell(state, cfg, events, 'sun') }
  if (v.said === 2 && v.t > enterSec + tendSec + leaveSec * 0.5) { v.said = 3; tell(state, cfg, events, 'depart', { agentIdx: lead.index, target: v.form }) }
  if (!left) plan(state, cfg, between(restSec, rand) * pace(cfg, state.tide), rand)
}

const _angel = {}
function stepDoors(state, cfg, dt) {
  const { visit: v } = state
  state.doors.forEach((d, i) => {
    const u = hushAt(cfg, state.tide, state.t)
    let want = (!v.active && v.wait < 2 && i === v.from && !ebbing(state.tide)) || (u > 0 && u < 1) ? 1 : 0
    for (const g of state.golden) {
      if (!g.visible || Math.hypot(g.x, g.z) < 26) continue
      const off = Math.atan2(g.z, g.x) - d.a
      if (Math.cos(off) > 0.97) want = 1
    }
    const { spirit, angel } = state
    if (spirit.active && Math.hypot(spirit.x, spirit.z) > 26 && Math.cos(Math.atan2(spirit.z, spirit.x) - d.a) > 0.97) want = 1
    if (angel.active && !cfg.angels.forms[angel.form].group) {
      const at = angelAt(cfg, angel, 0, _angel)
      if (Math.hypot(at.x, at.z) > 26 && Math.cos(Math.atan2(at.z, at.x) - d.a) > 0.97) want = 1
    }
    const { great, grand } = state, ajolote = grand.active && grand.route
    if (great.active || ajolote) {
      // Una puerta para la cabeza y otra para la cola; ninguna se cierra sobre su cuerpo.
      const long = ajolote ? cfg.grand.forms[grand.form].long : cfg.great.long
      for (let k = 0; k <= 10; k++) {
        const at = spineAt(cfg, ajolote ? grand : great, (k / 10) * long, _angel)
        if (Math.hypot(at.x, at.z) > 30 && Math.cos(Math.atan2(at.z, at.x) - d.a) > 0.97) want = 1
      }
    }
    if (grand.active && !ajolote) {
      for (let k = 0; k <= (grand.form === 'venado' ? 1 : 0); k++) {
        const at = grandAt(cfg, grand, k, _angel)
        if (Math.hypot(at.x, at.z) > 26 && Math.cos(Math.atan2(at.z, at.x) - d.a) > 0.97) want = 1
      }
    }
    // También se abre para dejar salir lo que se va.
    for (const s of state.shades) if (s.k > 0 && s.door === i && Math.hypot(s.x, s.z) > 24) want = Math.max(want, 0.5)
    d.open = toward(d.open, want, dt * 0.8)
  })
}

// ─── La purga ──────────────────────────────────────────────────────────────
const SHADES = ['flema', 'virote', 'bicho']

function release(state, cfg, s, rand) {
  s.kind = SHADES[state.released++ % 3]
  s.door = Math.floor(rand() * cfg.hall.doors)
  Object.assign(s, { t: 0, k: 0.01, out: 0.6 + rand() * 1.5, turn: rand() * TAU, speed: between(cfg.purge.speed, rand), eaten: false })
  s.y0 = state.patient.y
  crawl(state, cfg, s, 0)
}

/** Sale girando del cuerpo, cae al piso (el virote sigue por el aire) y toma un pasillo. */
function crawl(state, cfg, s, dt) {
  const px = s.x, pz = s.z
  s.out += dt * s.speed * smooth(s.t / 1.2 + 0.15)
  const door = doorAngle(cfg, s.door)
  // Entre las columnas todos van ya por el eje del pasillo.
  const free = 1 - smooth((s.out - 4) / 18)
  const off = Math.atan2(Math.sin(s.turn - door), Math.cos(s.turn - door))
  const zig = s.kind === 'bicho' ? Math.sin(s.t * 5 + s.seed * 9) * 1.3 / Math.max(6, s.out) : 0
  const a = door + off * free + zig
  s.x = Math.cos(a) * s.out
  s.z = Math.sin(a) * s.out
  const fall = smooth(s.t / 1.3)
  s.y = s.kind === 'virote' ? s.y0 + (4.5 - s.y0) * fall : s.y0 + (0.55 - s.y0) * fall
  if (dt > 0) s.heading = Math.atan2(s.z - pz, s.x - px)
}

function stepPurge(state, cfg, dt, events) {
  const { purge } = cfg, care = Math.max(...state.golden.map((g) => g.tend))
  if (care > 0.5 && state.burden > 0 && state.gift.kind === 'purga') {
    if (!state.purging) { state.purging = true; state.purgeWait = 0; tell(state, cfg, events, 'purge') }
  }
  if (state.purging) {
    state.purgeWait -= dt
    const s = state.shades.find((x) => !(x.k > 0))
    if (state.purgeWait <= 0 && state.burden > 0 && s) {
      release(state, cfg, s, state.own.rand)
      state.purgeWait = purge.everySec
      state.burden = Math.max(0, state.burden - 1 / purge.shades)
      if (state.burden < 1e-6) state.burden = 0
    }
  } else if (!state.visit.active) state.burden = Math.min(1, state.burden + dt / purge.refillSec) // se sienta otra persona
  let left = 0
  for (const s of state.shades) {
    if (!(s.k > 0)) continue
    s.t += dt
    crawl(state, cfg, s, dt)
    const gone = s.eaten ? 0 : smooth((cfg.hall.radius - 1 - s.out) / 9)
    s.k = Math.min(gone, smooth(s.t / 0.5) + 0.01)
    if (s.k > 0) left++
  }
  if (state.purging && !left && state.burden === 0) { state.purging = false; tell(state, cfg, events, 'clean') }
  stepBird(state, cfg, dt)
}

/** El pajarito que baja de la lámpara a comerse los bichos. */
function stepBird(state, cfg, dt) {
  const b = state.bird
  if (!(b.k > 0)) {
    if (!state.purging) return
    b.x = 0; b.z = 0; b.y = cfg.lamp.y - 6; b.k = 0.001
  }
  b.k = toward(b.k, state.purging ? 1 : 0, dt * 0.9)
  let prey = null, near = Infinity
  for (const s of state.shades) {
    if (!(s.k > 0.3) || s.kind !== 'bicho' || s.out > 28) continue
    const d = Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z)
    if (d < near) { near = d; prey = s }
  }
  if (prey && near < 1.3) { prey.eaten = true; b.eaten++; prey = null }
  // Sin presa, da vueltas sobre el cojín.
  const a = state.t * 1.4
  const to = prey ?? { x: Math.cos(a) * 6, y: 13, z: Math.sin(a) * 6 }
  const dx = to.x - b.x, dy = to.y - b.y, dz = to.z - b.z, d = Math.hypot(dx, dy, dz)
  const go = Math.min(1, (cfg.purge.bird * dt) / Math.max(1e-6, d))
  b.x += dx * go; b.y += dy * go; b.z += dz * go
  if (Math.hypot(dx, dz) > 0.01) b.heading = Math.atan2(dz, dx)
}

function stepSun(state, cfg, dt) {
  if (state.sunT < 0) return
  const { riseSec, holdSec, fallSec } = cfg.sun
  state.sunT += dt
  state.sun = smooth(state.sunT / riseSec) * smooth((riseSec + holdSec + fallSec - state.sunT) / fallSec)
  if (state.sunT >= riseSec + holdSec + fallSec) { state.sunT = -1; state.sun = 0 }
}

// ─── El resto ──────────────────────────────────────────────────────────────
/** Por qué puerta sale cada uno: la que le va a quedar más cerca a mitad de camino. */
function gates(state, cfg) {
  const near = (a) => doorAngle(cfg, Math.round((a / TAU) * cfg.hall.doors)), mid = state.t + cfg.tide.outSec * 0.4
  for (const d of state.doctors) d.gate = near(d.a + state.round)
  for (const e of state.eyes) e.gate = near(e.a - mid * cfg.eye.turn)
  for (const s of state.serpents) s.gate = near(s.a + mid * 0.28 * s.way)
}

function place(state, cfg) {
  const { doctor, eye } = cfg, { tide } = state
  // Se elige al salir y otra vez al volver, cuando ya no se ve a nadie.
  const u = hushAt(cfg, tide, state.t), leg = tide.back < Infinity ? 2 : tide.out < Infinity ? 1 : 0
  if (leg !== tide.leg && (leg !== 2 || u === 1)) gates(state, cfg)
  tide.leg = leg
  const away = (i) => hushAt(cfg, tide, state.t - i * 0.5) // salen uno tras otro
  for (const s of [...state.doctors, ...state.eyes, ...state.serpents]) s.visible = u < 1
  for (const [i, d] of state.doctors.entries()) {
    retreat(cfg, d.gate, away(i), d.a + state.round + d.push, d.r, d)
    d.y = Math.abs(Math.sin(state.t * 0.9 + d.seed * 9)) * 0.35
    d.heading = Math.atan2(-d.z, -d.x)
  }
  for (const [i, e] of state.eyes.entries()) {
    const go = away(i)
    retreat(cfg, e.gate, go, e.a - state.t * eye.turn, eye.ring, e)
    e.y = eye.y[0] + (eye.y[1] - eye.y[0]) * (0.5 + 0.5 * Math.sin(state.t * 0.35 + e.seed * 17))
  }
  for (const s of state.serpents) serpentAt(cfg, s, state.t, s, tide)
}

function stepDoctors(state, cfg, dt) {
  const { viewer, spirit, angel, gift, bloom, spell, great, crown, grand } = state
  const guests = state.golden.filter((g) => g.visible && Math.hypot(g.x, g.z) < 34)
  const show = guests.length > 0 || spirit.active || angel.active || gift.active || bloom.t >= 0 || spell.k > 0 || great.active || crown.active || grand.active
  const ease = 1 - Math.exp(-1.1 * dt)
  if (!show && !ebbing(state.tide)) state.round += dt * cfg.doctor.turn // hacen su ronda en los ratos de calma
  for (const d of state.doctors) {
    d.r += ((guests.length ? cfg.doctor.back : cfg.doctor.ring) - d.r) * ease
    d.bow += (Math.max(guests.length ? 1 : 0, great.weight * 1.3, grand.active ? 1 : 0) - d.bow) * ease
    // Se corre a un lado si uno le viene encima.
    let push = 0
    const big = grand.active && !grand.route ? [0, 1].slice(0, grand.form === 'venado' ? 2 : 1).map((k) => grandAt(cfg, grand, k, {})) : []
    for (const g of spirit.active ? [...guests, spirit] : guests) {
      const near = 8 - Math.hypot(g.x - d.x, g.z - d.z)
      if (near <= 0) continue
      const off = Math.atan2(d.z, d.x) - Math.atan2(g.z, g.x)
      push += (Math.sin(off) < 0 ? -1 : 1) * near / 14
    }
    for (const g of big) {
      const near = 12 - Math.hypot(g.x - d.x, g.z - d.z)
      if (near > 0) push += (Math.sin(Math.atan2(d.z, d.x) - Math.atan2(g.z, g.x)) < 0 ? -1 : 1) * near / 14
    }
    // Y mientras pasa algo nadie se queda delante de quien mira: los de ese lado se
    // reparten hacia los costados, sin encimarse.
    if (show && viewer !== null) {
      const a = d.a + state.round - viewer, off = Math.atan2(Math.sin(a), Math.cos(a))
      // Se queda con el costado que eligió aunque quien mira se mueva un poco.
      if (!d.side || d.side * off < -0.6) d.side = off < 0 ? -1 : 1
      push += d.side * 0.75 * (1 - (d.side * off) / Math.PI)
    } else d.side = 0
    d.push += (push - d.push) * ease
  }
}

function stepPatient(state, cfg, dt, events) {
  const { patient: p } = state
  const { low, high, breathSec } = cfg.patient
  const was = state.breath
  state.breath = (state.t / breathSec) % 1
  // Un latido grave por respiración.
  if (state.breath < was) events.push({ type: 'pulse', y: 0.12 })
  const care = Math.max(state.spell.k * 0.8, state.crown.fill * state.crown.k * 0.5, ...state.golden.map((g) => g.tend))
  p.lift += (care - p.lift) * (1 - Math.exp(-0.7 * dt))
  p.y = low + (high - low) * p.lift + Math.sin(state.breath * TAU) * 0.3 * p.lift // sentado no se despega
  if (!p.risen && p.lift > 0.6) { p.risen = true; tell(state, cfg, events, 'rise') }
  if (p.lift < 0.2) p.risen = false
}

function stepHall(state, cfg, dt, look, events, rand) {
  const { fold, gaze } = cfg
  const still = hushAt(cfg, state.tide, state.t) > 0 // en el umbral no pasa nada
  if (state.foldT < 0) {
    if (!still) state.foldWait -= dt * look.fold
    if (state.foldWait <= 0) { state.foldT = 0; tell(state, cfg, events, 'fold') }
  } else {
    state.foldT += dt
    state.fold = Math.sin(Math.PI * clamp01(state.foldT / fold.sec)) ** 2
    if (state.foldT >= fold.sec) { state.foldT = -1; state.fold = 0; state.foldWait = between(fold.everySec, rand) }
  }
  if (state.gazeT > 0) state.gazeT -= dt
  else {
    if (!still) state.gazeWait -= dt
    if (state.gazeWait <= 0) {
      state.gazeT = gaze.sec
      state.gazeWait = between(gaze.everySec, rand)
      tell(state, cfg, events, 'gaze')
    }
  }
  state.gaze = toward(state.gaze, state.gazeT > 0 ? 1 : 0, dt * 0.9)
}

/** La flor con el ojo se abre sola a ratos, o cuando baja la luz; las visitas grandes la cierran. */
function stepLamp(state, cfg, dt) {
  const { lamp, crown, grand, great } = state, { everySec, openSec, staySec, closeSec } = cfg.lamp
  const taken = grand.active || great.active || hushAt(cfg, state.tide, state.t) > 0
  if (lamp.t >= 0) lamp.t += dt
  else lamp.wait -= dt
  if (lamp.wait <= 0 && lamp.t < 0 && !taken) lamp.t = 0
  if (crown.active) lamp.t = Math.max(lamp.t, 0)
  if (taken || (lamp.t > openSec + staySec && !crown.active)) {
    // La próxima pausa cambia de una vez a otra, sin gastar el azar de los demás.
    if (lamp.t >= 0) lamp.wait = everySec[0] + (everySec[1] - everySec[0]) * ((++lamp.n * 0.618) % 1)
    lamp.t = -1
  }
  lamp.k = lamp.t >= 0 ? toward(lamp.k, 1, dt / openSec) : toward(lamp.k, 0, dt / closeSec)
}

/** Avanza la clínica. Devuelve los sucesos del cuadro. */
export function stepClinic(state, cfg, dt, eco, rand = Math.random) {
  const events = []
  state.t += dt
  stepTide(state, state.own, cfg, dt, (kind, extra) => tell(state, cfg, events, kind, extra))
  stepVisit(state, cfg, dt, events, rand)
  stepSpirits(state, state.own, cfg, dt, (kind, extra) => tell(state, cfg, events, kind, extra))
  stepLamp(state, cfg, dt)
  stepPurge(state, cfg, dt, events)
  stepSun(state, cfg, dt)
  stepDoors(state, cfg, dt)
  stepDoctors(state, cfg, dt)
  stepPatient(state, cfg, dt, events)
  stepHall(state, cfg, dt, cfg.weathers[eco.weather], events, rand)
  place(state, cfg)
  return events
}

/** AGITAR: la sala se pliega y los dorados vienen a ver qué pasó. */
export function scareClinic(state, cfg, strength = 1) {
  if (state.foldT < 0) state.foldWait = 0
  if (ebbing(state.tide)) surge(state, cfg)
  if (state.visit.active) return
  state.visit.wait = Math.min(state.visit.wait, 2 / Math.max(0.2, strength))
  state.visit.called = true
  // Los que venían en camino dejan su turno.
  state.own.queue = []
  for (const who of [state.spirit, state.angel, state.crown]) who.wait = Infinity
}

export function slotPosition(state, i, out) {
  const s = state.slots[i]
  out.x = s.x; out.y = s.y; out.z = s.z; out.visible = s.visible
  return out
}
