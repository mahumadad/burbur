// Lo que pasa por la CLÍNICA además de los seres dorados. Puro (sin three).
//
// - Espíritus que ENTRAN en el paciente y lo dejan de oro o cambiando de color. Uno de los
//   vegetalistas de Luna (1984), don José, contaba que los suyos le entraban al cuerpo; los
//   defensores de don Celso eran animales y el espíritu del ayahuma, un hombre sin cabeza.
// - Ángeles como los describe la Biblia: serafines (Isaías 6), querubines y ruedas con ojos
//   (Ezequiel 1 y 10). Y los cuatro con espada que don Emilio ponía en sus esquinas (Luna).
// - Humos: el del tabaco, el del copal, y el que llena el templo en Isaías 6.

const TAU = Math.PI * 2
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smooth = (v) => { const x = clamp01(v); return x * x * (3 - 2 * x) }
export const between = ([a, b], rand) => a + rand() * (b - a)
/** Se acerca a `to` a velocidad constante, sin pasarse. */
export const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step))
/** Ángulo de la puerta i; las columnas quedan a medio camino entre dos puertas. */
export const doorAngle = (cfg, i) => (i / cfg.hall.doors) * TAU

/** Azar propio, sembrado una vez: así las visitas doradas no dependen de lo que pase aquí. */
function dice(seed) {
  let s = (seed * 4294967296) >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let v = Math.imul(s ^ (s >>> 15), 1 | s)
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296
  }
}
/** Saca del mazo; cuando se acaba lo baraja de nuevo sin repetir el último. */
function deal(deck, keys, rand) {
  if (!deck.left.length) {
    deck.left = keys.filter((k) => keys.length < 2 || k !== deck.last)
    for (let i = deck.left.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [deck.left[i], deck.left[j]] = [deck.left[j], deck.left[i]]
    }
  }
  return (deck.last = deck.left.pop())
}
const deck = () => ({ left: [], last: null })

export function createSpirits(cfg, seed) {
  const rand = dice(seed)
  return {
    rand, resting: true,
    spirits: deck(), angels: deck(), smokes: deck(), modes: deck(),
    spirit: { active: false, wait: Infinity, t: 0, form: null, k: 0, x: 0, y: 0, z: 0, heading: 0, a: 0, way: 1 },
    angel: { active: false, wait: Infinity, t: 0, form: null, from: 0, turn: 2, base: 0 },
    ember: { k: 0, t: 0, x: 0, y: 0, z: 0, from: null },
    // La gran boa: `rests` son los descansos desde su última pasada.
    great: { active: false, wait: Infinity, t: 0, idle: 0, trips: 0, rests: 0, weight: 0, route: null },
    // `t` son los segundos que le quedan de efecto; `k`, cuánto se nota.
    spell: { k: 0, t: 0, mode: 'oro' },
    // Lo que hace la visita: `n` cuenta cuántas van; la primera siempre es una purga.
    gifts: { left: ['purga'], last: null },
    gift: { active: false, given: false, kind: null, n: 0, t: 0, from: [] },
    bloom: { t: -1, wait: Infinity, dry: 0 },
    smoke: { active: false, wait: cfg.smoke.firstAfter, t: 0, kind: null, base: 0, way: 1 },
  }
}

/** Hacia dónde queda el fondo de la sala para quien mira. */
const behind = (state, own) => (state.viewer === null ? own.rand() * TAU : state.viewer + Math.PI)
const doorAt = (cfg, a) => Math.floor((((a / TAU) % 1) + 1) * cfg.hall.doors) % cfg.hall.doors

function possess(own, cfg, mode) {
  own.spell.mode = mode
  own.spell.t = cfg.spirits.spell.riseSec + cfg.spirits.spell.holdSec
}

// ─── Espíritus ─────────────────────────────────────────────────────────────
function stepSpirit(state, own, cfg, dt, tell) {
  const { spirit: s, rand } = own
  const { comeSec, circleSec, enterSec, bedside } = cfg.spirits
  if (!s.active) {
    s.wait -= dt
    if (s.wait > 0) return
    const door = doorAt(cfg, behind(state, own)) + (rand() < 0.5 ? 0 : 1)
    Object.assign(s, { active: true, wait: Infinity, t: 0, form: deal(own.spirits, Object.keys(cfg.spirits.forms), rand), a: doorAngle(cfg, door), way: rand() < 0.5 ? -1 : 1 })
    tell('spirit', { target: s.form })
  } else s.t += dt
  const { patient } = state, [door, over] = cfg.spirits.forms[s.form].y
  const px = s.x, pz = s.z
  // Llega por el eje de la puerta, rodea la camilla y entra en el pecho.
  const come = smooth(s.t / comeSec), circle = smooth((s.t - comeSec) / circleSec), into = clamp01((s.t - comeSec - circleSec) / enterSec)
  const r = cfg.hall.radius - 1 + (bedside - cfg.hall.radius + 1) * come
  const a = s.a + s.way * circle * 2.4
  const u = into * into * (2 - into) // arranca lento y cae adentro
  const y = door + (over - door) * smooth(come * 1.6 - 0.6)
  s.x = Math.cos(a) * r * (1 - u) + patient.x * u
  s.z = Math.sin(a) * r * (1 - u)
  s.y = y * (1 - u) + patient.y * u + Math.sin(Math.PI * into) * 2.5
  s.k = smooth((s.t + 0.05) / 1.5) * (1 - 0.9 * smooth(into * 1.15 - 0.15))
  if (into > 0) s.heading = Math.atan2(-s.z, patient.x - s.x)
  else if (come < 0.999 || s.t === 0) s.heading = s.a + Math.PI
  else if (Math.hypot(s.x - px, s.z - pz) > 1e-4) {
    // Gira de a poco hacia donde camina.
    const want = Math.atan2(s.z - pz, s.x - px)
    s.heading += Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading)) * (1 - Math.exp(-3 * dt))
  }
  if (into >= 1) {
    s.active = false
    s.k = 0
    possess(own, cfg, deal(own.modes, ['oro', 'colores'], rand))
    tell('enter', { target: s.form, mode: own.spell.mode })
  }
}

// ─── Ángeles ───────────────────────────────────────────────────────────────
export const angelCount = (cfg, form) => cfg.angels.forms[form].group ?? 1

/** Dónde va el ángel `i`: cruza de puerta a puerta por el fondo, o baja a su esquina. */
export function angelAt(cfg, angel, i, out) {
  const { sec, ring, forms } = cfg.angels, form = forms[angel.form]
  const u = clamp01(angel.t / sec), p = Math.abs(2 * u - 1)
  if (form.group) {
    const a = angel.base + (i / form.group) * TAU, away = smooth((p - 0.45) / 0.55)
    out.x = Math.cos(a) * ring; out.z = Math.sin(a) * ring
    out.y = form.y + 24 * away
    out.k = smooth((1 - p) / 0.4)
  } else {
    const a = doorAngle(cfg, angel.from + angel.turn * smooth((u - 0.2) / 0.6))
    const away = smooth((p - 0.35) / 0.65), r = ring + (cfg.hall.radius - 1 - ring) * away
    out.x = Math.cos(a) * r; out.z = Math.sin(a) * r
    out.y = 8 + (form.y - 8) * (1 - away)
    out.k = smooth((cfg.hall.radius - 1 - r) / 16)
  }
  // No se dan vuelta al andar: siempre de cara al centro.
  out.heading = Math.atan2(-out.z, -out.x)
  return out
}

function stepAngel(state, own, cfg, dt, tell) {
  const { angel, ember, rand, smoke } = own
  if (!angel.active) {
    angel.wait -= dt
    if (angel.wait > 0) return
    const form = angel.form = angel.next ??= deal(own.angels, Object.keys(cfg.angels.forms), rand)
    if (form === 'serafin') {
      // Su humo tiene que llenar la sala: espera a que se vaya el otro.
      if (smoke.active) return
      smoke.wait = Infinity
    }
    const back = behind(state, own), way = rand() < 0.5 ? -1 : 1
    Object.assign(angel, { active: true, next: null, wait: Infinity, t: 0, from: doorAt(cfg, back + Math.PI / 8) - way, turn: way * 2, base: back + Math.PI / 4 })
    tell('angel', { target: form })
    return
  }
  const half = cfg.angels.sec / 2
  if (angel.form === 'serafin' && angel.t < half && angel.t + dt >= half) {
    ember.from = angelAt(cfg, angel, 0, {})
    ember.k = 1
    ember.t = 0
  }
  angel.t += dt
  if (angel.t >= cfg.angels.sec) angel.active = false
}

/** Isaías 6: el serafín toma una brasa del altar y le toca la boca al que está abajo. */
function stepEmber(state, own, cfg, dt, tell) {
  const { ember: e, smoke } = own
  if (!e.from) return
  e.t += dt
  const u = smooth(e.t / cfg.angels.emberSec), { patient } = state
  e.x = e.from.x + (patient.x + 2 - e.from.x) * u
  e.z = e.from.z * (1 - u)
  e.y = e.from.y + (patient.y + 0.4 - e.from.y) * u + Math.sin(Math.PI * u) * 3
  if (u < 1) return
  e.k = 0
  e.from = null
  possess(own, cfg, 'oro')
  own.modes.last = 'oro'
  tell('enter', { target: 'brasa', mode: 'oro' })
  waft(state, own, 'gloria')
  tell('smoke', { target: 'gloria' })
}

// ─── La gran boa negra ─────────────────────────────────────────────────────
// La madre boa de los relatos del río y del monte (Yacumama, Sachamama), de un negro que
// se traga la luz. Entra por una puerta, sube por la bóveda, pasa sobre quien mira y se va.

/** Su camino entero: puntos seguidos y a qué distancia de la puerta queda cada uno. */
function layRoute(cfg, from, way) {
  const { ring, low, high } = cfg.great, wall = cfg.hall.radius
  const turn = TAU + TAU / cfg.hall.doors, a0 = doorAngle(cfg, from), knots = []
  const put = (a, r, y) => knots.push([Math.cos(a) * r, y, Math.sin(a) * r])
  for (const r of [wall + 8, wall, 44, 35, 28]) put(a0, r, low - 1)
  const steps = 22
  for (let i = 1; i < steps; i++) {
    const u = i / steps, rise = Math.sin(Math.PI * u) ** 2
    put(a0 + way * turn * u, ring + 1.2 * Math.sin(u * 40), low + (high - low) * smooth(rise * 1.15))
  }
  for (const r of [28, 35, 44, wall, wall + 8]) put(a0 + way * turn, r, low - 1)
  // Catmull-Rom entre nudos, y el largo acumulado para recorrerlo a paso parejo.
  const points = [], at = [0]
  for (let i = 1; i < knots.length - 2; i++) {
    for (let j = 0; j < 14; j++) {
      const u = j / 14, [p0, p1, p2, p3] = knots.slice(i - 1, i + 3)
      points.push([0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u * u + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * u ** 3)))
    }
  }
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(...points[i].map((v, c) => v - points[i - 1][c])))
  return { points, at, long: at[at.length - 1] }
}

/** El punto del cuerpo que va a `behind` unidades de la punta. Afuera de la sala sigue derecho. */
export function spineAt(cfg, great, behind, out) {
  const { points, at, long } = great.route, d = great.t * cfg.great.speed - behind
  let i = 0, hi = at.length - 2
  while (i < hi) { const m = (i + hi + 1) >> 1; if (at[m] <= d) i = m; else hi = m - 1 }
  const u = (d - at[i]) / (at[i + 1] - at[i]), a = points[i], b = points[i + 1] // u se sale de 0..1 en las puntas
  out.x = a[0] + (b[0] - a[0]) * u
  out.y = a[1] + (b[1] - a[1]) * u
  out.z = a[2] + (b[2] - a[2]) * u
  out.d = d
  return out
}

function stepGreat(state, own, cfg, dt, tell) {
  const { great: g } = own, { speed, long, easeSec } = cfg.great
  if (!g.active) {
    g.wait -= dt
    g.idle += dt
    if (g.wait <= 0 && !own.spirit.active && !own.angel.active && !state.visit.active) {
      const way = own.rand() < 0.5 ? -1 : 1
      Object.assign(g, { active: true, wait: Infinity, t: 0, idle: 0, rests: 0, trips: g.trips + 1, route: layRoute(cfg, doorAt(cfg, behind(state, own) + Math.PI / 8), way) })
      tell('great')
    }
  } else {
    g.t += dt
    if (g.t * speed > g.route.long + long) g.active = false
  }
  // El peso llega con la cabeza y empieza a irse cuando ya va saliendo.
  const inside = g.active && g.t * speed < g.route.long + long * 0.4
  g.weight = toward(g.weight, inside ? 1 : 0, dt / easeSec)
}

// ─── Lo que pasa junto a la camilla ────────────────────────────────────────
// A veces es una purga; otras le salen cosas doradas, le ponen flores o le brotan.
const GIFTS = ['purga', 'oro', 'siembra', 'florece']
const spot = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

function stepGift(state, own, cfg, dt, tell) {
  const { gift, bloom, rand } = own, care = Math.max(...state.golden.map((g) => g.tend))
  if (!state.visit.active) gift.given = false
  if (care > 0.5 && !gift.given) {
    Object.assign(gift, { given: true, active: true, kind: deal(own.gifts, GIFTS, rand), n: gift.n + 1, t: 0 })
    gift.from = state.golden.filter((g) => g.tend > 0).map(({ x, y, z }) => ({ x: x * 1.3, y: y + 11, z: z * 1.3 }))
    if (gift.kind !== 'purga') tell('gift', { target: gift.kind })
    // La primera visita no; después, nunca pasan más de dos sin que se llene la sala.
    if (gift.n > 1 && !state.visit.sun && (bloom.dry > 0 || rand() < cfg.bloom.chance)) { bloom.dry = 0; bloom.wait = 2 } else if (gift.n > 1) bloom.dry++
  }
  if (gift.active) {
    gift.t += dt
    if (gift.kind !== 'purga') state.burden = Math.max(0, state.burden - dt / (cfg.gifts.sec * 0.6))
    if (gift.t >= cfg.gifts.sec) {
      gift.active = false
      if (gift.kind === 'siembra') {
        possess(own, cfg, 'colores')
        tell('enter', { target: 'flores', mode: 'colores' })
      }
    }
  }
  bloom.wait -= dt
  if (bloom.wait <= 0) { bloom.wait = Infinity; bloom.t = 0; tell('bloom') }
  if (bloom.t >= 0) {
    bloom.t += dt
    if (bloom.t > bloomSec(cfg)) bloom.t = -1
  }
}

/** Dónde va la mariposa o la flor `i` de la visita; `k` es su tamaño. */
export function giftAt(cfg, state, i, out) {
  const { gift, patient } = state, { sec, count, flySec } = cfg.gifts
  out.x = out.y = out.z = out.k = out.turn = 0
  if (!gift.active || gift.kind === 'purga') return out
  const u = (gift.t - (i / count) * (sec - flySec)) / flySec
  if (u <= 0 || u >= 1) return out
  const bodyX = -3.6 + 7.2 * spot(i, 1), a = spot(i, 2) * TAU
  out.turn = a + u * 3
  if (gift.kind === 'siembra') {
    // De las manos de quien atiende al cuerpo, en arco.
    const from = gift.from[i % gift.from.length], v = smooth(u), off = 1 - v
    out.x = (from.x + Math.cos(a) * 1.5) * off + bodyX * 0.6 * v
    out.z = (from.z + Math.sin(a) * 1.5) * off
    out.y = from.y * off + patient.y * v + Math.sin(Math.PI * u) * (2 + 3 * spot(i, 3))
    out.k = smooth(u / 0.18) * smooth((1 - u) / 0.12)
    return out
  }
  // Nace pegada al cuerpo, crece ahí, se suelta y sube en espiral.
  const free = smooth((u - 0.3) / 0.7), r = 0.7 + (5 + 6 * spot(i, 3)) * free, b = a + free * 2.5
  out.x = bodyX * (1 - free * 0.6) + Math.cos(b) * (r - 0.5) * free
  out.z = Math.sin(b) * r
  out.y = Math.max(0.6, patient.y + 0.5 * Math.cos(a) + (4 + 7 * spot(i, 4)) * free * free)
  out.k = smooth(u / 0.3) * smooth((1 - u) / 0.25)
  return out
}

const bloomSec = (cfg) => cfg.bloom.spreadSec + cfg.bloom.openSec + cfg.bloom.holdSec + cfg.bloom.spreadSec + cfg.bloom.closeSec
/** La flor `i` de las que llenan la sala: en el piso, o trepando por las columnas. */
export function flowerAt(cfg, state, i, out) {
  const { count, spreadSec, openSec, holdSec, closeSec, climb } = cfg.bloom, { columns, doors } = cfg.hall
  const up = i < count * climb
  if (up) {
    // Enroscadas en su columna, por el lado de adentro.
    const c = doorAngle(cfg, (i % doors) + 0.5), h = spot(i, 1), side = (spot(i, 2) - 0.5) * 3.4
    out.x = Math.cos(c) * columns - Math.cos(c + side) * 4.6
    out.z = Math.sin(c) * columns - Math.sin(c + side) * 4.6
    out.y = 1 + h * 26
    out.face = c + side + Math.PI
  } else {
    const a = i * 2.39996, r = 6.5 + 32 * Math.sqrt((i - count * climb) / (count * (1 - climb)))
    out.x = Math.cos(a) * r; out.z = Math.sin(a) * r
    out.y = 0.5 + 1.3 * spot(i, 5)
    out.face = null
  }
  const far = Math.min(1, Math.hypot(out.x, out.z) / 40 + (up ? out.y / 60 : 0)) * spreadSec, { t } = state.bloom
  out.k = t < 0 ? 0 : smooth((t - far) / openSec) * smooth((spreadSec + openSec + holdSec + far + closeSec - t) / closeSec)
  out.size = 0.75 + 0.7 * spot(i, 3)
  out.turn = spot(i, 4) * TAU
  return out
}

// ─── Humos ─────────────────────────────────────────────────────────────────
function waft(state, own, kind) {
  Object.assign(own.smoke, { active: true, wait: Infinity, t: 0, kind, base: behind(state, own), way: own.rand() < 0.5 ? -1 : 1 })
}

/** La bocanada `i`: nace a un lado del fondo, cruza subiendo y se deshace. */
export function smokeAt(cfg, own, i, out) {
  const { smoke } = own, { puffSec, lagSec, kinds } = cfg.smoke
  out.k = 0
  if (!smoke.active) return out
  const { wide, r, y } = kinds[smoke.kind]
  const u = (smoke.t - i * lagSec) / puffSec
  if (u <= 0 || u >= 1) return out
  const a = smoke.base + smoke.way * (wide * (2 * u - 1) + (spot(i, 1) - 0.5) * 0.5)
  const d = r[0] + (r[1] - r[0]) * spot(i, 2) + Math.sin(u * 5 + i) * 1.5
  out.x = Math.cos(a) * d
  out.z = Math.sin(a) * d
  out.y = y[0] + (y[1] - y[0]) * (0.25 * spot(i, 3) + 0.75 * u) + Math.sin(u * 7 + i * 1.7) * 0.8
  out.k = smooth(u / 0.25) * smooth((1 - u) / 0.35)
  out.size = 5 + 7 * u + 3 * spot(i, 4)
  out.seed = spot(i, 5)
  return out
}

function stepSmoke(state, own, cfg, dt, tell) {
  const { smoke, rand } = own, { puffs, puffSec, lagSec, everySec, kinds } = cfg.smoke
  if (smoke.active) {
    smoke.t += dt
    if (smoke.t < puffSec + lagSec * (puffs - 1)) return
    smoke.active = false
    smoke.wait = between(everySec, rand)
    return
  }
  smoke.wait -= dt
  if (smoke.wait > 0) return
  waft(state, own, deal(own.smokes, Object.keys(kinds).filter((k) => k !== 'gloria'), rand))
  tell('smoke', { target: smoke.kind })
}

/** Avanza a todos los que pasan. `tell(kind, extra)` avisa al registro. */
export function stepSpirits(state, own, cfg, dt, tell) {
  const { rand, spell } = own
  // Aprovechan el rato en que no hay seres dorados.
  const resting = !state.visit.active
  if (resting && !own.resting) {
    const { great } = own
    great.rests++
    const heavy = great.rests >= cfg.great.rests[great.trips ? 1 : 0] && (!great.trips || rand() < cfg.great.chance || great.rests >= cfg.great.rests[2])
    if (heavy) great.wait = 4 // y ese descanso es solo de ella
    const pass = !heavy && rand() < cfg.angels.chance
    if (pass) own.angel.wait = between(cfg.angels.after, rand)
    if (!heavy && (rand() < cfg.spirits.chance || !pass || !own.spirits.last)) // el primero no se hace esperar
      own.spirit.wait = between(cfg.spirits.after, rand)
  }
  own.resting = resting
  stepGreat(state, own, cfg, dt, tell)
  stepSpirit(state, own, cfg, dt, tell)
  stepAngel(state, own, cfg, dt, tell)
  stepEmber(state, own, cfg, dt, tell)
  stepSmoke(state, own, cfg, dt, tell)
  stepGift(state, own, cfg, dt, tell)
  const { riseSec, fallSec } = cfg.spirits.spell
  spell.t = Math.max(0, spell.t - dt)
  spell.k = spell.t > 0 ? toward(spell.k, 1, dt / riseSec) : toward(spell.k, 0, dt / fallSec)
}
