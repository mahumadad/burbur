// El bosque en miniatura entero. El motor es el agua: la que cae, la que cuaja
// de noche, la que se reparte por el musgo y la que se lleva el aire seco. De
// ella cuelga lo demás: cojines, helechos, cápsulas, esporas y bichos.
// Puro: sin three/tone/DOM. El render solo dibuja este estado.
import { fbm } from '../render/noise.js'
import { ageOf } from './hiveField.js'
import { createMoisture, stepMoisture, pour, openAt, meanOpen } from './moisture.js'
import { NODES, createFrond, stepFrond, frondCurve } from './frond.js'
import { createSporangium, stepSporangium } from './sporangium.js'
import { createSporophyte, stepSporophyte, sporophyteTip } from './sporophyte.js'
import {
  animal, anywhere, keepHome, skirt, stepBear, stepRotifer, stepSpringtail, stepMite, leap,
} from './mossFauna.js'

const TAU = Math.PI * 2
export const EVENT_KINDS = [
  'sporangium', 'capsule', 'drop', 'unfurled', 'tun', 'revive', 'hunt', 'escape', 'sprout', 'shed',
]

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const free = (list) => list.find((s) => !s.active)

// ─── El suelo ──────────────────────────────────────────────────────────────
/** El tronco: un lomo a lo largo de x, con la corteza ondulada. */
export function logAt(cfg, x, z) {
  const { radius, bark } = cfg.log
  const back = Math.min(radius * 0.98, Math.abs(z))
  return Math.sqrt(radius * radius - back * back) - radius
    + (fbm(x * 0.09 + 40, z * 0.34 + 40) - 0.44) * bark * 2
}

/** Los cojines sobre el tronco: cuánto suben y cuál manda ahí (o -1 si no hay). */
export function cushionAt(cfg, x, z, out = {}) {
  out.h = 0; out.index = -1; out.edge = 0
  const ragged = 1 + (fbm(x * 0.28 + 9, z * 0.28 + 9) - 0.44) * 0.45
  for (let i = 0; i < cfg.cushions.length; i++) {
    const c = cfg.cushions[i]
    const d = Math.hypot(x - c.x, z - c.z) / (c.r * ragged)
    if (d >= 1) continue
    const h = c.h * Math.pow(1 - d * d, 0.62)
    if (h > out.h) { out.h = h; out.index = i; out.edge = 1 - d }
  }
  return out
}

const _c = {}
/** Altura firme: tronco más cojín, sin contar los tallos. */
export const groundAt = (cfg, x, z) => logAt(cfg, x, z) + cushionAt(cfg, x, z, _c).h

/** Por donde caminan: las puntas del musgo, que bajan cuando se seca. */
export function surfaceAt(state, cfg, x, z) {
  const log = logAt(cfg, x, z)
  const c = cushionAt(cfg, x, z, _c)
  if (c.index < 0) return log
  const { height, shrink } = cfg.shoot
  const tall = height * cfg.cushions[c.index].size * Math.min(1, c.edge * 5)
  return log + c.h + tall * 0.8 * (1 - shrink * (1 - openAt(state.wet, x, z)))
}

// ─── El aire ───────────────────────────────────────────────────────────────
const phaseOf = (eco) => (eco.phaseIndex ?? 6) + (eco.phaseT ?? 0)
/** Altura del sol, 0 de noche a 1 al mediodía. */
export const sunOf = (eco) => Math.max(0, Math.sin(((phaseOf(eco) - 2.6) / 7.6) * Math.PI)) * (phaseOf(eco) < 10.2 ? 1 : 0)
/** El rocío cuaja de noche y dura hasta la mañana. */
export const dewOf = (cfg, eco) => {
  const p = phaseOf(eco)
  const night = p >= 10 ? clamp01((p - 10) / 1.2) : clamp01((4.6 - p) / 1.8)
  return night * (cfg.weathers[eco.weather]?.dew ?? 0.5)
}
/** Hacia qué humedad va el aire. */
export const airTarget = (cfg, eco) =>
  clamp01((eco.rain ?? 0) * 2.4 + (eco.fog ?? 0) * 0.95 + dewOf(cfg, eco) * 0.75 - sunOf(eco) * 0.18)

// ─── Armado ────────────────────────────────────────────────────────────────
export function createMoss(cfg, slotClass, rand = Math.random) {
  const wet = createMoisture(cfg.moisture)
  const pools = cfg.pools.map((p) => ({ ...p, y: logAt(cfg, p.x, p.z), r: p.max * 0.85, shake: 0 }))

  const fronds = []
  cfg.ferns.forEach((fern) => {
    const y = groundAt(cfg, fern.x, fern.z) - 0.4
    for (let k = 0; k < fern.fronds; k++) {
      const spread = fern.fronds > 1 ? k / (fern.fronds - 1) - 0.5 : 0
      fronds.push(createFrond(cfg.fern, {
        x: fern.x + spread * 1.6, y, z: fern.z,
        dir: fern.dir + spread * 3.1,
        lean: 0.1 + Math.abs(spread) * 0.5,
        length: fern.length * (0.78 + rand() * 0.3),
        size: cfg.fern.youngSize + (k % 3) * 0.09,
      }, rand))
    }
  })
  // Parte cada una en un momento distinto de su vida; siempre hay báculos a la vista.
  fronds.forEach((f, i) => {
    const turn = i % 4
    if (turn === 1) { f.stage = 'unrolling'; f.unroll = 0.08 + rand() * 0.3 }
    else if (turn === 3 && i % 8 === 3) { f.stage = 'unrolling'; f.unroll = 0.5 + rand() * 0.25 }
    else f.t = rand() * f.hold * 0.8
  })
  // Cada una suelta su nube a su turno: `shedIn` es cuánto le falta.
  fronds.forEach((f, i) => { f.shedIn = cfg.shed.everySec * ((i * 0.618) % 1); f.shed = 0 })
  const curves = new Float32Array(fronds.length * NODES * 3)

  const sporangia = []
  for (let i = 0; i < fronds.length; i++) {
    for (let k = 0; k < cfg.sporangium.perFrond; k++) {
      sporangia.push({
        ...createSporangium(1, rand()), frond: i, node: 0.34 + (k / cfg.sporangium.perFrond) * 0.5, side: k % 2 ? 1 : -1,
        x: 0, y: 0, z: 0, shown: 0,
      })
    }
  }

  // Los esporofitos salen de los cojines, repartidos.
  const sporophytes = []
  const fertile = cfg.cushions.filter((c) => !c.bare)
  for (let i = 0; sporophytes.length < cfg.sporophyte.count && i < 4000; i++) {
    const c = fertile[i % fertile.length]
    const a = rand() * TAU, r = Math.sqrt(rand()) * c.r * 0.72
    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r
    if (sporophytes.some((s) => Math.hypot(s.x - x, s.z - z) < 1.6)) continue
    const s = createSporophyte(cfg.sporophyte, { x, y: groundAt(cfg, x, z) + 0.6, z, tipX: x, tipY: 0, tipZ: z }, rand)
    if (rand() < 0.65) { s.stage = 'ripe'; s.t = 0 }
    sporophytes.push(s)
  }

  // Gotas colgadas: de las cápsulas y de las frondas.
  const hanging = []
  for (let i = 0; i < sporophytes.length; i += 3) hanging.push({ from: 'capsule', index: i, node: 0 })
  for (let i = 0; i < fronds.length; i++) for (const node of [0.55, 0.8, 0.99]) hanging.push({ from: 'frond', index: i, node })
  for (const h of hanging) Object.assign(h, { x: 0, y: 0, z: 0, seed: rand(), size: rand() * 0.45 })

  const spot = {}, taken = []
  // Repartidos y fuera de las gotas: se prueba hasta encontrar un lugar despejado.
  const settle = (room) => {
    for (let k = 0; k < 60; k++) {
      anywhere(cfg.home, rand, spot)
      if (taken.every((p) => Math.hypot(p.x - spot.x, p.z - spot.z) > room)
        && pools.every((p) => Math.hypot(p.x - spot.x, p.z - spot.z) > p.max + 1.7)) break
    }
    taken.push({ ...spot })
    return spot
  }
  const slots = Array.from({ length: 18 }, (_, i) => {
    settle(slotClass(i) === 'rotifer' ? 0 : 4)
    return animal(slotClass(i), spot.x, spot.z, rand)
  })
  const of = (type) => slots.filter((s) => s.type === type)
  const rotifers = of('rotifer')
  rotifers.forEach((r, i) => { r.pool = i % pools.length; r.turn = (i / rotifers.length) * TAU * 1.5; r.mode = 'feed' })
  const mites = of('mite')
  mites.forEach((m, i) => { m.mode = 'roam'; m.wait = cfg.mite.firstSec * (1 + i); m.prey = null })
  const extras = Array.from({ length: cfg.springtail.extras }, () => {
    settle(2)
    const s = animal('extra', spot.x, spot.z, rand)
    s.k = 0.72 + rand() * 0.2
    return s
  })
  const springtails = [...of('springtail'), ...extras]
  for (const s of springtails) s.wait = 2 + rand() * 12

  const state = {
    t: 0, air: 0.9, sun: 0.5, wind: 0,
    wet, pools, fronds, curves, sporangia, sporophytes, hanging,
    slots, bears: of('tardigrade'), rotifers, springtails, extras, mites,
    falling: Array.from({ length: cfg.drops.falling }, () => ({ active: false, big: false, x: 0, y: 0, z: 0, vy: 0, r: 0 })),
    droplets: Array.from({ length: cfg.drops.droplets }, () => ({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0 })),
    splashes: Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0, t: 99, size: 0 })),
    splashAt: 0,
    spores: Array.from({ length: cfg.spores.max }, () => ({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, kind: 0 })),
    sporeAt: 0,
    sprouts: Array.from({ length: cfg.sprout.max }, () => ({ active: false, x: 0, y: 0, z: 0, t: 0, dry: 0, grow: 0, seed: 0 })),
    bigWait: cfg.drops.firstSec,
    lidWait: 0,
    fired: 0, // esporangios disparados desde el comienzo
    said: {},
  }
  state.walkers = [...state.bears, ...mites, ...springtails]
  for (const b of slots) b.y = surfaceAt(state, cfg, b.x, b.z)
  for (const b of extras) b.y = surfaceAt(state, cfg, b.x, b.z)
  placePlants(state, cfg)
  return state
}

/** Cadencia mínima por tipo de suceso, para no inundar el registro. */
function tell(state, cfg, events, kind, x, extra) {
  if (state.t - (state.said[kind] ?? -Infinity) < cfg.cadence[kind]) return
  state.said[kind] = state.t
  events.push({ type: 'moment', kind, dir: x < -5 ? 'left' : x > 5 ? 'right' : 'ahead', ...extra })
}
/** Nota al caer agua. La grande, grave y siempre. Las chicas, una cada tanto y con
 *  la altura según dónde caen: con lluvia, todas a la vez eran un martilleo. */
function ring(state, cfg, d, events) {
  if (d.big) { events.push({ type: 'pulse', y: 0.11 }); return }
  if (state.t - (state.said.note ?? -Infinity) < cfg.drops.noteSec) return
  state.said.note = state.t
  const place = Math.abs(d.x * 0.37 + d.z * 0.61) % 1
  events.push({ type: 'pulse', y: 0.28 + 0.42 * place })
}

// ─── Agua que cae ──────────────────────────────────────────────────────────
function release(state, x, y, z, r, big, vy) {
  const d = free(state.falling)
  if (!d) return
  Object.assign(d, { active: true, big, x, y, z, r, vy })
}

/** La gota meteorito, desde las hojas del bosque de arriba. */
export function dropBig(state, cfg, x, z) {
  release(state, x, cfg.drops.from, z, cfg.drops.big, true, -6)
}

function splash(state, x, y, z, r, rand) {
  Object.assign(state.splashes[state.splashAt], { x, y, z, t: 0, size: r })
  state.splashAt = (state.splashAt + 1) % state.splashes.length
  const n = r > 1 ? 34 : 4
  for (let k = 0; k < n; k++) {
    const d = free(state.droplets)
    if (!d) return
    // La corona: un anillo de gotitas hacia arriba y afuera.
    const a = (k / n) * TAU + rand() * 0.2, out = (r > 1 ? 7 : 2.6) * (0.7 + rand() * 0.6)
    Object.assign(d, {
      active: true, x: x + Math.cos(a) * r * 0.8, y: y + 0.3, z: z + Math.sin(a) * r * 0.8,
      vx: Math.cos(a) * out, vy: (r > 1 ? 13 : 5) * (0.55 + rand() * 0.6), vz: Math.sin(a) * out,
      r: (r > 1 ? 0.2 : 0.09) * (0.6 + rand() * 0.9),
    })
  }
}

function hit(state, cfg, d, events, rand) {
  const { drops } = cfg
  const y = surfaceAt(state, cfg, d.x, d.z)
  splash(state, d.x, y, d.z, d.r, rand)
  ring(state, cfg, d, events)
  const pool = state.pools.find((p) => Math.hypot(p.x - d.x, p.z - d.z) < p.r + 0.5)
  if (pool) { pool.r = Math.min(pool.max, Math.max(pool.r, 0.5) + d.r * 0.25); pool.shake = 1 }
  if (!d.big) { pour(state.wet, d.x, d.z, drops.small, drops.smallRadius); return }
  pour(state.wet, d.x, d.z, drops.bigWater, drops.bigRadius)
  for (const list of [state.bears, state.mites, state.springtails]) {
    for (const b of list) {
      if (b.mode === 'eaten') continue
      const dx = b.x - d.x, dz = b.z - d.z
      const near = Math.hypot(dx, dz)
      if (near > drops.pushRadius) continue
      const away = near > 0.01 ? Math.atan2(dz, dx) : rand() * TAU
      if (list === state.springtails) { if (!b.air) leap(b, cfg.springtail, away, rand); continue }
      const push = drops.push * (1 - near / drops.pushRadius) * 1.6
      b.vx += Math.cos(away) * push
      b.vz += Math.sin(away) * push
    }
  }
  tell(state, cfg, events, 'drop', d.x)
}

function stepWater(state, cfg, dt, eco, age, events, rand) {
  const { air, drops } = cfg
  const rain = eco.rain ?? 0, fog = eco.fog ?? 0
  const sun = state.sun, dew = dewOf(cfg, eco)
  const target = airTarget(cfg, eco)
  state.air += (target - state.air) * (1 - Math.exp(-dt / (target > state.air ? air.wetSec : air.drySec)))
  const thirst = (1 - state.air) * age.dry
  stepMoisture(state.wet, dt, {
    gain: rain * air.rain + dew * air.dew + fog * air.fog,
    loss: thirst * (air.dry + sun * air.sun),
  })

  for (const p of state.pools) {
    const fill = clamp01(rain * 1.5 + dew * 0.5 + fog * 0.25)
    p.r = Math.min(p.max, Math.max(0, p.r + dt * p.max * (fill / cfg.pool.growSec - (thirst * (0.35 + sun)) / cfg.pool.drySec)))
    p.shake *= Math.exp(-1.7 * dt)
  }

  // Las colgadas engordan con la humedad y se sueltan por su peso.
  for (const h of state.hanging) {
    const grow = clamp01(rain * 1.6 + dew + fog * 0.55) * (0.6 + 0.8 * h.seed) / drops.hangSec
    h.size = Math.max(0, h.size + dt * (grow - thirst * 0.03))
    if (h.size >= drops.hangMax * (0.75 + 0.25 * h.seed)) drip(state, h)
  }

  // De los árboles de arriba siempre termina cayendo algo; con lluvia, más seguido.
  state.bigWait -= dt * (1 + rain)
  if (state.bigWait <= 0) {
    state.bigWait = drops.everySec[0] + rand() * drops.everySec[1]
    const at = anywhere(cfg.home, rand)
    dropBig(state, cfg, at.x * 0.8, at.z)
  }
  for (const d of state.falling) {
    if (!d.active) continue
    d.y += d.vy * dt - 0.5 * drops.gravity * dt * dt
    d.vy -= drops.gravity * dt
    if (d.y > surfaceAt(state, cfg, d.x, d.z)) continue
    d.active = false
    hit(state, cfg, d, events, rand)
  }
  for (const d of state.droplets) {
    if (!d.active) continue
    d.x += d.vx * dt; d.z += d.vz * dt
    d.y += d.vy * dt - 0.5 * drops.gravity * dt * dt
    d.vy -= drops.gravity * dt
    if (d.vy < 0 && d.y < surfaceAt(state, cfg, d.x, d.z)) d.active = false
  }
  for (const s of state.splashes) s.t += dt
}

function drip(state, h) {
  if (h.size > 0.12) release(state, h.x, h.y - h.size, h.z, h.size * 0.8, false, 0)
  h.size = 0
}

// ─── Plantas ───────────────────────────────────────────────────────────────
const swayOf = (state, seed) => Math.sin(state.t * 0.8 + seed * 9) * (0.05 + state.wind * 0.3)

/** Dónde quedan este cuadro frondas, cápsulas, esporangios y gotas colgadas. */
function placePlants(state, cfg) {
  const { curves, fronds } = state
  fronds.forEach((f, i) => frondCurve(f, cfg.fern, swayOf(state, i * 0.37) * 1.4, curves, i * NODES * 3))
  const node = (frond, at, out) => {
    const k = (frond * NODES + Math.round(at * (NODES - 1))) * 3
    out.x = curves[k]; out.y = curves[k + 1]; out.z = curves[k + 2]
  }
  for (const s of state.sporophytes) {
    sporophyteTip(s, swayOf(state, s.seed) * 1.6, _tip)
    s.tipX = _tip.x; s.tipY = _tip.y; s.tipZ = _tip.z
  }
  for (const s of state.sporangia) {
    const f = fronds[s.frond]
    node(s.frond, s.node, s)
    // Se asoman por el borde de la hojuela, a los costados del raquis.
    s.x += -Math.sin(f.dir) * s.side * 1.5
    s.z += Math.cos(f.dir) * s.side * 1.5
    s.y -= 0.35
    s.shown = f.stage === 'open' ? 1 : 0
  }
  for (const h of state.hanging) {
    if (h.from === 'frond') node(h.index, h.node, h)
    else {
      const s = state.sporophytes[h.index]
      h.x = s.tipX; h.y = s.tipY; h.z = s.tipZ
    }
    h.y -= 0.35
  }
}
const _tip = {}

function sow(state, n, kind, x, y, z, vx, vy, vz, rand) {
  for (let k = 0; k < n; k++) {
    // El arreglo es circular: si se llena, la nueva ocupa el lugar de la más vieja.
    const s = state.spores[state.sporeAt]
    state.sporeAt = (state.sporeAt + 1) % state.spores.length
    Object.assign(s, {
      active: true, kind, t: 0, x, y, z,
      vx: vx * (0.6 + rand() * 0.8) + (rand() - 0.5) * 3,
      vy: vy * (0.6 + rand() * 0.6),
      vz: vz * (0.6 + rand() * 0.8) + (rand() - 0.5) * 3,
    })
  }
}

/**
 * La esporada: cada fronda abierta suelta, a su turno, una nube dorada desde la
 * mitad de su largo hacia la punta. Con el aire empapado espera: mojadas no vuelan.
 */
function stepShed(state, cfg, dt, age, events, rand) {
  const { shed } = cfg
  state.fronds.forEach((f, i) => {
    f.shed = Math.max(0, f.shed - dt / shed.glowSec)
    if (f.stage !== 'open') return
    f.shedIn -= dt
    if (f.shedIn > 0 || state.air > shed.airMax) return
    f.shedIn = shed.everySec * (0.8 + rand() * 0.4)
    f.shed = 1
    const n = Math.round(shed.spores * age.spores)
    for (let k = 0; k < n; k++) {
      const at = (i * NODES + Math.round((0.45 + 0.53 * (k / n)) * (NODES - 1))) * 3
      const side = k % 2 ? 1 : -1
      const wide = side * (0.4 + rand() * 2)
      const nx = -Math.sin(f.dir), nz = Math.cos(f.dir)
      sow(state, 1, 2, state.curves[at] + nx * wide, state.curves[at + 1] - 0.3, state.curves[at + 2] + nz * wide,
        nx * side * 2.2, 1.4, nz * side * 2.2, rand)
    }
    tell(state, cfg, events, 'shed', f.x)
  })
}

function stepPlants(state, cfg, dt, age, events, rand) {
  for (const f of state.fronds) {
    if (stepFrond(f, cfg.fern, dt, Math.min(1.6, state.air * age.unroll), rand)) tell(state, cfg, events, 'unfurled', f.x)
  }
  stepShed(state, cfg, dt, age, events, rand)
  const { sporangium } = cfg
  for (const s of state.sporangia) {
    // Solo hay esporangios en frondas maduras.
    if (!s.shown) { s.armed = false; s.bend = s.snap = 0; s.water = state.air; continue }
    if (!stepSporangium(s, sporangium, dt, state.air)) continue
    state.fired++
    const a = rand() * TAU
    sow(state, Math.round(sporangium.spores * age.spores), 1, s.x, s.y, s.z, Math.cos(a) * 9, 11, Math.sin(a) * 9, rand)
    tell(state, cfg, events, 'sporangium', s.x)
  }
  state.lidWait -= dt
  for (const s of state.sporophytes) {
    const got = stepSporophyte(s, cfg.sporophyte, dt, openAt(state.wet, s.x, s.z), age.spores, state.lidWait <= 0)
    if (got === 'capsule') {
      state.lidWait = 1.2
      sow(state, 7, 0, s.tipX, s.tipY + 0.6, s.tipZ, 0, 3.4, 0, rand)
      tell(state, cfg, events, 'capsule', s.x)
    } else if (got === 'puff') sow(state, 1, 0, s.tipX, s.tipY + 0.6, s.tipZ, 0, 1.6, 0, rand)
  }
}

function stepSpores(state, cfg, dt, age, events, rand) {
  const { spores, sprout } = cfg
  const drag = Math.exp(-1.9 * dt)
  const gust = 0.5 + state.wind * 2.2
  for (const s of state.spores) {
    if (!s.active) continue
    s.t += dt
    // Livianísimas: el aire las frena enseguida y después solo flotan.
    s.vx = s.vx * drag + Math.sin(s.y * 0.5 + state.t * 0.6) * gust * (1 - drag)
    s.vz = s.vz * drag + Math.cos(s.x * 0.4 + state.t * 0.5) * gust * (1 - drag)
    s.vy = s.vy * drag - spores.fall * (1 - drag)
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt
    if (s.t > spores.lifeSec) { s.active = false; continue }
    if (s.y > surfaceAt(state, cfg, s.x, s.z)) continue
    s.active = false
    if (Math.abs(s.x) > 24 || Math.abs(s.z) > 20) continue
    if (openAt(state.wet, s.x, s.z) < sprout.wetAt || rand() > sprout.chance * age.sprout) continue
    if (state.pools.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < p.max + 0.4)) continue
    const p = free(state.sprouts)
    if (!p) continue
    Object.assign(p, { active: true, x: s.x, z: s.z, y: groundAt(cfg, s.x, s.z), t: 0, dry: 0, grow: 0, seed: rand() })
    tell(state, cfg, events, 'sprout', p.x)
  }
  for (const p of state.sprouts) {
    if (!p.active) continue
    const open = openAt(state.wet, p.x, p.z)
    p.t += dt
    // Seco no crece, y si la sed dura demasiado se pierde.
    p.dry = open < 0.2 ? p.dry + dt : 0
    if (p.dry > sprout.thirstSec || p.t > sprout.lifeSec) p.grow -= dt / 6
    else p.grow = Math.min(1, p.grow + (dt / sprout.growSec) * open)
    if (p.grow < 0) p.active = false
  }
}

// ─── Bichos ────────────────────────────────────────────────────────────────
/** Se hacen un lado: los que caminan no se enciman. */
function makeRoom(list, dt) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (a.air || a.mode === 'eaten' || a.mode === 'tun') continue
    let ux = 0, uz = 0
    for (const b of list) {
      if (a === b || b.air || b.mode === 'eaten') continue
      if (a.prey === b || b.prey === a) continue
      const dx = a.x - b.x, dz = a.z - b.z
      const d = Math.hypot(dx, dz), min = (GIRTH[a.type] + GIRTH[b.type])
      if (d >= min || d < 1e-3) continue
      const k = (min - d) * 0.5 / d
      ux += dx * k; uz += dz * k
    }
    // De a poco y con tope entre todos los vecinos: es un codazo, no un empujón.
    const u = Math.hypot(ux, uz)
    if (u < 1e-6) continue
    const k = Math.min(0.2 * dt, u) / u
    a.x += ux * k; a.z += uz * k
  }
}
const GIRTH = { tardigrade: 1.9, mite: 2, springtail: 1.1, extra: 0.9 }

function stepFauna(state, cfg, dt, eco, events, rand) {
  const { home } = cfg
  const idx = (b) => ({ agentIdx: state.slots.indexOf(b) })
  const wander = (b) => { const p = anywhere(home, rand); b.tx = p.x; b.tz = p.z }
  // El tardígrado prueba varios rumbos cercanos y se queda con el más húmedo.
  const seekWet = (b) => {
    let best = -1
    for (let k = 0; k < 4; k++) {
      const p = anywhere(home, rand)
      const x = b.x + (p.x - b.x) * 0.4, z = b.z + (p.z - b.z) * 0.4
      const w = openAt(state.wet, x, z) + rand() * 0.15
      if (w > best) { best = w; b.tx = x; b.tz = z }
    }
  }
  const floorAt = (x, z) => surfaceAt(state, cfg, x, z)
  /** Se apoya en el suelo sin saltos bruscos. */
  const stand = (b) => {
    const floor = floorAt(b.x, b.z)
    // Si el cojín sube rápido, no queda debajo de las puntas.
    b.y = Math.max(floor - 0.3, b.y + (floor - b.y) * (1 - Math.exp(-9 * dt)))
  }

  for (const b of state.bears) {
    const told = stepBear(b, cfg.bear, dt, openAt(state.wet, b.x, b.z), seekWet)
    if (told) tell(state, cfg, events, told, b.x, idx(b))
    skirt(b, state.pools, 1.3)
    keepHome(b, home)
    stand(b)
  }
  for (const b of state.rotifers) {
    const pool = state.pools[b.pool]
    stepRotifer(b, cfg.rotifer, dt, pool, state.t)
    b.y = pool.y + 0.15
  }
  for (const b of state.springtails) {
    if (b.mode === 'eaten') {
      b.t += dt
      // Mientras se lo comen se va consumiendo; después llega otro desde el borde.
      b.grow = Math.max(0, 1 - b.t / cfg.mite.eatSec)
      if (b.t < cfg.springtail.returnSec) continue
      const a = rand() * TAU
      Object.assign(b, { mode: 'walk', t: 0, grow: 0.05, air: false, x: home.x + Math.cos(a) * home.rx, z: home.z + Math.sin(a) * home.rz })
      b.y = floorAt(b.x, b.z)
      wander(b)
      continue
    }
    b.grow = Math.min(1, b.grow + dt / 2.5)
    const flying = b.air
    stepSpringtail(b, cfg.springtail, dt, floorAt, wander, rand)
    keepHome(b, home)
    if (b.air) continue
    if (flying) {
      b.y = floorAt(b.x, b.z)
      // Si cayó sobre una gota posada, el agua lo sostiene y rebota hacia afuera.
      const pool = state.pools.find((p) => p.r >= 0.4 && Math.hypot(b.x - p.x, b.z - p.z) < p.r + 0.8)
      if (pool) { leap(b, cfg.springtail, Math.atan2(b.z - pool.z, b.x - pool.x), rand); continue }
    }
    skirt(b, state.pools, 0.8)
    keepHome(b, home)
    stand(b)
  }
  makeRoom(state.walkers, dt)
  const shelter = (eco.rain ?? 0) > 0.6
  for (const m of state.mites) {
    const out = stepMite(m, cfg.mite, dt, state.extras, shelter, wander, rand)
    if (out?.kind === 'hunt') { out.prey.mode = 'eaten'; out.prey.t = 0; out.prey.vx = out.prey.vz = 0 }
    if (out?.kind === 'escape' && !out.prey.air) {
      leap(out.prey, cfg.springtail, Math.atan2(out.prey.z - m.z, out.prey.x - m.x), rand)
    }
    if (out) tell(state, cfg, events, out.kind, m.x, idx(m))
    skirt(m, state.pools, 1.6)
    keepHome(m, home)
    stand(m)
  }
}

/**
 * @param {{weather:string, phaseIndex:number, phaseT:number, seasonT:number, rain:number, fog:number, wind?:number}} eco
 * @returns sucesos `{type:'moment', kind, dir, agentIdx?}` y notas `{type:'pulse', y}`
 */
export function stepMoss(state, cfg, dt, eco, rand = Math.random) {
  const events = []
  state.t += dt
  state.wind = Math.min(1, eco.wind ?? 0)
  // El sol pica menos cuando hay nubes o neblina.
  state.sun = sunOf(eco) * (cfg.weathers[eco.weather]?.heat ?? 1)
  const age = ageOf(cfg, eco.seasonT)
  stepWater(state, cfg, dt, eco, age, events, rand)
  stepPlants(state, cfg, dt, age, events, rand)
  placePlants(state, cfg)
  stepSpores(state, cfg, dt, age, events, rand)
  stepFauna(state, cfg, dt, eco, events, rand)
  return events
}

/** AGITAR: cae el rocío colgado y los colémbolos saltan. */
export function scareMoss(state, cfg, strength = 1, rand = Math.random) {
  for (const h of state.hanging) drip(state, h)
  for (const s of state.springtails) {
    if (s.mode !== 'eaten' && !s.air && rand() < 0.95 * strength) leap(s, cfg.springtail, rand() * TAU, rand)
  }
  for (const p of state.pools) p.shake = 1
}

export function slotPosition(state, i, out = {}) {
  const b = state.slots[i % state.slots.length]
  out.x = b.x; out.y = b.y; out.z = b.z
  return out
}

/** Qué está haciendo cada individuo, para que el registro cuente lo que pasa. */
export function slotMood(state, i) {
  const b = state.slots[i]
  if (b.type === 'springtail') return b.air ? 'air' : 'walk'
  return b.mode === 'curling' ? 'tun' : b.mode
}
export const moodOfType = (state, type) => slotMood(state, state.slots.findIndex((s) => s.type === type))
export const wetness = (state) => meanOpen(state.wet)
