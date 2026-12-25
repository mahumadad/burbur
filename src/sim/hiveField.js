// La colmena entera: el panal, las abejas y lo que hace cada una, la danza, la
// temperatura de la cría, la avispa, la alarma, la enjambrazón y la cadencia de
// lo que se narra. Puro: sin three/tone/DOM. El render solo dibuja este estado.
import {
  CELL, createComb, cellAt, spiral, nextEmpty, hexDistance,
  layEgg, addNectar, addPollen, clearCell, stepComb,
} from './comb.js'
import { createDance, dancePose } from './waggle.js'
import { createThermo, stepThermo } from './thermo.js'
import { createWasp, stepWasp } from './wasp.js'

const TAU = Math.PI * 2
const GOLDEN = 2.39996
const BORN_SEC = 3.5
const FALL_SEC = 2.5
export const EVENT_KINDS = ['dance', 'birth', 'capped', 'wasp', 'heatball', 'waspdown', 'waspleft', 'swarm']
/** Muerta: cayendo del panal, o ya en el fondo. Su lugar lo toma una recién nacida. */
const isDead = (b) => b.mode === 'dead' || b.mode === 'gone'
/** Cuántas abejas vivas hay, contando las que andan afuera. */
export const population = (state) =>
  state.bees.length + state.workers.reduce((n, w) => n + (isDead(w) ? 0 : 1), 0)
/** Modos en los que una abeja camina libre y puede tomar otro papel. */
const IDLE = new Set(['walk', 'shiver', 'fan'])

export const hourOf = (eco) => ((eco.phaseIndex ?? 6) + (eco.phaseT ?? 0)) * 2

export const ageOf = (cfg, seasonT) =>
  cfg.ages[Math.floor(((((seasonT ?? 0) % 1) + 1) % 1) * cfg.ages.length)]

export function canFly(cfg, eco) {
  const h = hourOf(eco)
  return h >= cfg.flying.from && h < cfg.flying.to
    && eco.weather !== 'lluvia'
    && (eco.temperature ?? 20) >= cfg.flying.minTemp
}

function bee(type, x, y, rand) {
  return {
    type, x, y, z: 0.4, heading: rand() * TAU, mode: 'walk',
    tx: x, ty: y, wait: rand() * 2, speed: 1.1 + rand() * 1.1, timer: 0,
    seed: rand(), gait: rand() * TAU, moving: 0, agit: 0, grow: 1,
    waggling: false, carry: null, cell: null, trip: 0,
  }
}

/** Un panal en plena temporada: cría al centro, polen alrededor, miel afuera. */
function seedComb(comb, cfg, center, nest, rand) {
  const { timing, brood } = cfg
  const cycle = timing.eggSec + timing.larvaSec + timing.sealedSec
  for (const cell of comb.cells) {
    const d = hexDistance(cell, center)
    const r = rand()
    if (nest.has(cell)) {
      if (r < 0.14) continue
      let age = rand() * cycle
      layEgg(comb, cell)
      if (age < timing.eggSec) { cell.t = age; continue }
      age -= timing.eggSec
      if (age < timing.larvaSec) {
        cell.state = CELL.LARVA; cell.t = age; cell.level = age / timing.larvaSec
        continue
      }
      cell.state = CELL.SEALED; cell.t = age - timing.larvaSec; cell.level = 1
    } else if (d <= brood.pollenRings) {
      if (r < 0.66) addPollen(comb, cell, 0.45 + rand() * 0.55)
      else if (r < 0.78) addNectar(comb, cell, 0.3 + rand() * 0.5)
    } else {
      // Arriba se guarda la miel; abajo quedan celdas libres.
      const high = cell.y > 5
      const capped = high ? 0.6 : 0.14, honey = high ? 0.14 : 0.08, nectar = high ? 0.12 : 0.2
      if (r < capped) { addNectar(comb, cell, 1); cell.state = CELL.CAPPED }
      else if (r < capped + honey) { addNectar(comb, cell, 1); cell.state = CELL.HONEY; cell.t = rand() * timing.capSec }
      else if (r < capped + honey + nectar) addNectar(comb, cell, 0.25 + rand() * 0.55)
    }
  }
}

const named = (type, i, center, comb, cfg, rand) => {
  if (type === 'queen') return bee(type, center.x, center.y, rand)
  if (type === 'forager') {
    const a = i * GOLDEN
    return bee(type, cfg.dance.at[0] + Math.cos(a) * 6, cfg.dance.at[1] + Math.sin(a) * 4.5, rand)
  }
  if (type === 'nurse') {
    const a = i * GOLDEN
    return bee(type, center.x + Math.cos(a) * 8, center.y + Math.sin(a) * 6.5, rand)
  }
  const side = i % 2 ? -1 : 1
  return bee(type, side * (12 + rand() * 5), -6 + rand() * 14, rand)
}

export function createHive(cfg, slotClass, rand = Math.random) {
  const comb = createComb(cfg.comb)
  const center = cellAt(comb, cfg.brood.q, cfg.brood.r)
  // Las celdas de cría, en el orden en que la reina las recorre.
  const order = spiral(comb, center, cfg.brood.rings)
    .filter((c) => Math.abs(c.x) <= cfg.brood.halfWidth && c.y <= cfg.brood.top)
  seedComb(comb, cfg, center, new Set(order), rand)
  const bees = Array.from({ length: 18 }, (_, i) => named(slotClass(i), i, center, comb, cfg, rand))
  const queen = bees[0]
  queen.speed = cfg.queen.speed
  const workers = Array.from({ length: cfg.workers }, (_, i) => {
    const c = comb.cells[(rand() * comb.cells.length) | 0]
    const w = bee('worker', c.x, c.y, rand)
    w.z = 0.3 + rand() * 0.2
    if (i < cfg.crews.court) {
      const a = (i / cfg.crews.court) * TAU
      w.x = queen.x + Math.cos(a) * 3.4; w.y = queen.y + Math.sin(a) * 3.1
      w.heading = a + Math.PI
      w.mode = 'court'
    }
    return w
  })
  return {
    t: 0,
    comb, center, bees, queen, workers,
    order,
    spiralAt: 0,
    layWait: 0.5,
    dance: null,
    danceWait: cfg.dance.firstSec,
    thermo: createThermo(cfg.thermo),
    wasp: createWasp(cfg.wasp, rand),
    raid: { guard: 0, bite: 0, lost: 0 }, // cuánto tardan en reaccionar, y las bajas
    alarm: { x: cfg.entrance.x, y: cfg.entrance.y, r: 0, power: 0 },
    swarm: { wait: cfg.swarm.minSec + rand() * cfg.swarm.spreadSec, left: 0 },
    eatWait: cfg.stores.eatSec,
    hour: 12,
    said: {},
  }
}

/** Cadencia mínima por tipo de suceso, para no inundar el registro. */
function tell(state, cfg, events, kind, extra) {
  if (state.t - (state.said[kind] ?? -Infinity) < cfg.cadence[kind]) return
  state.said[kind] = state.t
  events.push({ type: 'moment', kind, ...extra })
}

const note = (cfg, y) => ({
  type: 'pulse', y: Math.min(1, Math.max(0, (y + cfg.comb.ry) / (cfg.comb.ry * 2))),
})

/** Camina hacia (tx, ty). Devuelve true al llegar. */
function moveTo(b, tx, ty, speed, dt, face = true) {
  const dx = tx - b.x, dy = ty - b.y
  const d = Math.hypot(dx, dy)
  if (d < 0.08) return true
  const step = Math.min(d, speed * dt)
  b.x += (dx / d) * step
  b.y += (dy / d) * step
  b.gait += step * 3.2
  b.moving = 1
  if (face) turn(b, Math.atan2(dy, dx), dt)
  return d - step < 0.08
}

function turn(b, to, dt) {
  const diff = Math.atan2(Math.sin(to - b.heading), Math.cos(to - b.heading))
  b.heading += diff * (1 - Math.exp(-8 * dt))
}

/** Un destino al azar, cerca de `(x, y)` si se puede. */
function cellNear(state, x, y, reach, rand) {
  const { cells } = state.comb
  let cell = cells[(rand() * cells.length) | 0]
  for (let i = 0; i < 6 && Math.hypot(cell.x - x, cell.y - y) > reach; i++) {
    cell = cells[(rand() * cells.length) | 0]
  }
  return cell
}

function wander(state, cfg, b, dt, rand) {
  if (b.wait > 0) { b.wait -= dt; return }
  if (!moveTo(b, b.tx, b.ty, b.speed, dt)) return
  // Cada clase ronda su rincón.
  let c
  if (b.type === 'forager') c = cellNear(state, cfg.dance.at[0], cfg.dance.at[1], 11, rand)
  else if (b.type === 'nurse') c = cellNear(state, state.center.x, state.center.y, 10, rand)
  else if (b.type === 'drone') c = cellNear(state, b.x < 0 ? -16 : 16, b.y, 9, rand)
  else c = cellNear(state, b.x, b.y, 9, rand)
  b.tx = c.x; b.ty = c.y
  b.wait = rand() * 1.8
}

/** Quien pasa por una zona ocupada se corre hacia afuera. */
function clearOf(b, cx, cy, radius, dt) {
  const dx = b.x - cx, dy = b.y - cy
  const d = Math.hypot(dx, dy)
  if (d >= radius) return
  const step = Math.min(radius - d, 9 * dt)
  b.x += d > 0.01 ? (dx / d) * step : step
  b.y += d > 0.01 ? (dy / d) * step : 0
  b.moving = 1
  b.gait += step * 3.2
}

function toWalk(b) {
  b.mode = 'walk'
  b.tx = b.x; b.ty = b.y
  b.wait = 0
  b.waggling = false
}

/** Donde una pecoreadora deja su carga: el polen cerca de la cría, el néctar afuera. */
function storeCell(state, cfg, kind, rand) {
  const { rings, pollenRings } = cfg.brood
  const empty = [], partial = []
  for (const cell of state.comb.cells) {
    const d = hexDistance(cell, state.center)
    if (kind === 'pollen' ? d <= rings || d > pollenRings + 1 : d <= pollenRings) continue
    if (cell.state === CELL.EMPTY) empty.push(cell)
    else if (cell.state === kind && cell.level < 1) partial.push(cell)
  }
  const pool = partial.length && (!empty.length || rand() < 0.25) ? partial : empty
  return pool.length ? pool[(rand() * pool.length) | 0] : null
}

function enter(state, cfg, b, rand, fromEntrance) {
  b.carry = rand() < 0.35 ? CELL.POLLEN : CELL.NECTAR
  b.cell = storeCell(state, cfg, b.carry, rand) ?? cellNear(state, b.x, b.y, 12, rand)
  if (fromEntrance) {
    b.x = cfg.entrance.x + (rand() - 0.5) * 5
    b.y = cfg.entrance.y
    b.z = 0.4
  }
  b.mode = 'in'
}

function takeOff(b, angle, trip) {
  b.mode = 'out'
  b.heading = Math.atan2(Math.cos(angle), Math.sin(angle))
  b.trip = trip
  b.waggling = false
}

function stepCells(state, cfg, dt, events, rand) {
  for (const cell of state.comb.cells) if (cell.glow > 0) cell.glow = Math.max(0, cell.glow - dt / 1.8)
  for (const change of stepComb(state.comb, dt, cfg.timing)) {
    const { cell, type } = change
    if (type === 'sealed' || type === 'capped') {
      cell.glow = 1
      tell(state, cfg, events, 'capped')
    } else if (type === 'birth') {
      cell.glow = 1
      events.push(note(cfg, cell.y))
      tell(state, cfg, events, 'birth')
      emerge(state, cfg, cell, rand)
    }
  }
}

function hatchAt(w, cell, rand) {
  w.mode = 'born'
  w.x = cell.x; w.y = cell.y; w.z = 0.4
  w.timer = 0; w.grow = 0.3
  w.agit = 0; w.carry = null
  w.heading = rand() * TAU
}

/** La recién nacida es uno de los obreros libres, que reaparece en su celda. */
function emerge(state, cfg, cell, rand) {
  const { court, followers, thermo, ball } = cfg.crews
  // Primero se cubren las bajas; si no falta nadie, sale una de las libres.
  const missing = state.workers.find((w) => w.mode === 'gone')
  if (missing) { hatchAt(missing, cell, rand); return }
  const first = court + followers + thermo + ball
  const n = state.workers.length - first
  const from = (rand() * n) | 0
  for (let k = 0; k < n; k++) {
    const w = state.workers[first + ((from + k) % n)]
    if (w.mode !== 'walk') continue
    hatchAt(w, cell, rand)
    return
  }
}

function stepQueen(state, cfg, dt, events) {
  const q = state.queen
  state.layWait -= dt
  const i = nextEmpty(state.order, state.spiralAt)
  if (i < 0) return
  const cell = state.order[i]
  if (moveTo(q, cell.x, cell.y, cfg.queen.speed, dt) && state.layWait <= 0 && layEgg(state.comb, cell)) {
    state.spiralAt = (i + 1) % state.order.length
    state.layWait = cfg.queen.laySec
    events.push(note(cfg, cell.y))
  }
}

function claimCrews(state, cfg) {
  const { court, followers, thermo, ball } = cfg.crews
  const w = state.workers
  for (let i = 0; i < court; i++) if (w[i].mode === 'walk') w[i].mode = 'court'

  const shivering = Math.round(state.thermo.shiver * thermo)
  const fanning = Math.round(state.thermo.fan * thermo)
  for (let i = 0; i < thermo; i++) {
    const b = w[court + followers + i]
    if (!IDLE.has(b.mode)) continue
    const want = i < shivering ? 'shiver' : i < fanning ? 'fan' : 'walk'
    if (want === b.mode) continue
    if (want === 'walk') toWalk(b)
    else b.mode = want
  }

  // Tardan en darse cuenta: mientras tanto la avispa caza.
  const angry = state.wasp.state === 'balled' || (state.wasp.state === 'entering' && state.raid.guard <= 0)
  const first = court + followers + thermo
  for (let i = 0; i < ball; i++) {
    const b = w[first + i]
    if (angry && IDLE.has(b.mode)) b.mode = 'ball'
    else if (!angry && b.mode === 'ball') toWalk(b)
  }
}

function endDance(state, cfg, flying, flow) {
  const dance = state.dance
  const dancer = state.bees[dance.slot]
  const trip = 4 + dance.meters / 500
  for (const b of [dancer, ...dance.followers.map((i) => state.workers[i])]) {
    if (flying) takeOff(b, dance.angle, trip)
    else toWalk(b)
  }
  state.dance = null
  state.danceWait = cfg.dance.restSec / flow
}

function startDance(state, cfg, rand) {
  const foragers = []
  state.bees.forEach((b, i) => { if (b.type === 'forager' && b.mode === 'walk') foragers.push(i) })
  const { court, followers } = cfg.crews
  const crowd = []
  for (let i = court; i < court + followers; i++) if (state.workers[i].mode === 'walk') crowd.push(i)
  if (!foragers.length || !crowd.length) return
  const { at, nearMeters, farMeters } = cfg.dance
  // Baila la que está más cerca de la pista.
  const far = (i) => Math.hypot(state.bees[i].x - at[0], state.bees[i].y - at[1])
  const slot = foragers.reduce((best, i) => (far(i) < far(best) ? i : best))
  const flower = { bearing: rand() * TAU, meters: nearMeters + rand() * (farMeters - nearMeters) }
  state.dance = { ...createDance(at[0], at[1], flower, state.hour), slot, followers: crowd, t: 0, started: false }
  state.bees[slot].mode = 'todance'
  for (const i of crowd) state.workers[i].mode = 'follow'
}

function stepDance(state, cfg, dt, flying, flow, events, rand) {
  if (!state.dance) {
    state.danceWait -= dt
    if (flying && state.danceWait <= 0) startDance(state, cfg, rand)
    return
  }
  const dance = state.dance
  if (!flying) { endDance(state, cfg, false, flow); return }
  const dancer = state.bees[dance.slot]
  if (!dance.started) {
    const start = dancePose(dance, 0)
    if (!moveTo(dancer, start.x, start.y, 10, dt)) return
    dance.started = true
    dancer.mode = 'dance'
    tell(state, cfg, events, 'dance', { agentIdx: dance.slot, dir: Math.sin(dance.angle) < 0 ? 'left' : 'right' })
  }
  dance.t += dt
  const pose = dancePose(dance, dance.t)
  dancer.x = pose.x; dancer.y = pose.y
  dancer.heading = Math.atan2(pose.hy, pose.hx)
  dancer.waggling = pose.waggling
  dancer.moving = 1
  dancer.gait += dt * 14
  if (dance.t >= (dance.runSec + dance.returnSec) * cfg.dance.cycles) endDance(state, cfg, true, flow)
}

function stepSwarm(state, cfg, dt, eco, flying, flow, events, rand) {
  const s = state.swarm
  s.wait -= dt
  s.left = Math.max(0, s.left - dt)
  // Solo con buena floración, sol y en la mitad del día.
  const fine = flying && flow >= 0.8 && eco.weather === 'soleado' && state.hour >= 9 && state.hour < 16
  if (s.wait > 0 || !fine || state.wasp.state !== 'away') return
  s.wait = cfg.swarm.minSec + rand() * cfg.swarm.spreadSec
  s.left = cfg.swarm.outSec
  for (let i = state.workers.length - cfg.crews.swarm; i < state.workers.length; i++) {
    const w = state.workers[i]
    if (isDead(w)) continue
    w.mode = 'swarm'
    w.timer = -rand() * 2.5 // no despegan todas a la vez
    w.grow = 1
  }
  tell(state, cfg, events, 'swarm')
}

function stepWaspIn(state, cfg, dt, flying, events, rand) {
  const wasp = state.wasp
  let touching = 0
  for (const w of state.workers) {
    if (w.mode === 'ball' && Math.hypot(w.x - wasp.x, w.y - wasp.y) < 3.4) touching++
  }
  const canEnter = flying && state.swarm.left <= 0
  const raid = state.raid
  const inside = wasp.state === 'entering'
  for (const kind of stepWasp(wasp, dt, cfg.wasp, { canEnter, touching }, rand)) {
    if (kind === 'wasp') {
      const [soon, late] = cfg.wasp.guardSec
      raid.guard = soon + rand() * (late - soon)
      raid.bite = 0; raid.lost = 0
    }
    tell(state, cfg, events, kind, kind === 'waspdown' ? { lost: raid.lost } : undefined)
  }
  if (inside && wasp.state === 'leaving') tell(state, cfg, events, 'waspleft', { lost: raid.lost })
  if (wasp.state !== 'entering') return
  raid.guard -= dt
  raid.bite -= dt
  if (raid.bite > 0 || raid.lost >= cfg.wasp.maxKills) return
  const prey = preyOf(state, cfg.wasp.reach)
  if (!prey) return
  raid.bite = cfg.wasp.biteSec
  raid.lost++
  prey.mode = 'dead'
  prey.timer = 0
  prey.carry = null
}

/** La obrera más cercana a la avispa. La corte y quienes siguen la danza se salvan. */
function preyOf(state, reach) {
  const { wasp } = state
  let best = null, bestD = reach
  for (const w of state.workers) {
    if (!IDLE.has(w.mode) && w.mode !== 'ball') continue
    const d = Math.hypot(w.x - wasp.x, w.y - wasp.y)
    if (d < bestD) { bestD = d; best = w }
  }
  return best
}

function stepBee(state, cfg, b, i, dt, flying, rand) {
  const { flight, entrance, comb } = cfg
  switch (b.mode) {
    case 'walk':
      wander(state, cfg, b, dt, rand)
      // Se despeja la pista de baile y el sitio de la reina.
      if (state.dance) clearOf(b, state.dance.cx, state.dance.cy, cfg.dance.clear, dt)
      clearOf(b, state.queen.x, state.queen.y, cfg.queen.clear, dt)
      break
    case 'court': {
      const q = state.queen
      const a = (i / cfg.crews.court) * TAU + Math.sin(state.t * 0.35 + b.seed * 6) * 0.22
      // Un óvalo a lo largo del cuerpo de la reina, que es muy larga.
      const along = Math.cos(a) * 4.5, across = Math.sin(a) * 3.3
      const hx = Math.cos(q.heading), hy = Math.sin(q.heading)
      moveTo(b, q.x + hx * along - hy * across, q.y + hy * along + hx * across, 6, dt, false)
      turn(b, Math.atan2(q.y - b.y, q.x - b.x), dt)
      break
    }
    case 'follow': {
      const d = state.dance
      if (!d) { toWalk(b); break }
      const dancer = state.bees[d.slot]
      const k = i - cfg.crews.court
      const spread = (k / Math.max(1, cfg.crews.followers - 1) - 0.5) * 3.4
      const a = dancer.heading + Math.PI + spread
      moveTo(b, dancer.x + Math.cos(a) * 3, dancer.y + Math.sin(a) * 3, 7, dt, false)
      turn(b, Math.atan2(dancer.y - b.y, dancer.x - b.x), dt)
      break
    }
    case 'shiver': {
      const k = i - cfg.crews.court - cfg.crews.followers
      const a = k * GOLDEN, r = 4 + 6.5 * Math.sqrt((k + 0.5) / cfg.crews.thermo)
      moveTo(b, state.center.x + Math.cos(a) * r, state.center.y + Math.sin(a) * r * 0.85, 5, dt)
      break
    }
    case 'fan': {
      const k = i - cfg.crews.court - cfg.crews.followers
      const x = entrance.x - 9 + (k % 10) * 2 + (Math.floor(k / 10) % 2)
      const y = entrance.y + 2.6 + Math.floor(k / 10) * 1.8
      if (moveTo(b, x, y, 6, dt)) turn(b, Math.PI / 2, dt)
      break
    }
    case 'ball': {
      const k = i - cfg.crews.court - cfg.crews.followers - cfg.crews.thermo
      const wasp = state.wasp
      // Capas apretadas que se revuelven alrededor de la avispa.
      const a = k * GOLDEN + state.t * (k % 2 ? 0.7 : -0.7)
      const r = 0.6 + 2 * Math.sqrt((k + 0.5) / cfg.crews.ball)
      moveTo(b, wasp.x + Math.cos(a) * r, wasp.y + Math.sin(a) * r, 9, dt, false)
      turn(b, Math.atan2(wasp.y - b.y, wasp.x - b.x), dt)
      b.z += (2.3 - r * 0.6 - b.z) * (1 - Math.exp(-5 * dt))
      return
    }
    case 'out': {
      if (!flying) { enter(state, cfg, b, rand, false); break }
      b.x += Math.cos(b.heading) * flight.speed * dt
      b.y += Math.sin(b.heading) * flight.speed * dt
      b.z += (flight.height - b.z) * (1 - Math.exp(-2.5 * dt))
      if (Math.abs(b.x) > comb.rx + 12 || Math.abs(b.y) > comb.ry + 12) {
        b.mode = 'away'
        b.timer = b.trip * (0.8 + rand() * 0.5)
      }
      return
    }
    case 'away':
      b.timer -= dt
      // Con mal tiempo apuran la vuelta.
      if (!flying) b.timer = Math.min(b.timer, 4 + b.seed * 3)
      if (b.timer <= 0) enter(state, cfg, b, rand, true)
      return
    case 'in': {
      const c = b.cell
      if (moveTo(b, c.x, c.y, Math.hypot(c.x - b.x, c.y - b.y) > 14 ? 9 : 5, dt)) {
        if (b.carry === CELL.POLLEN) addPollen(state.comb, c, cfg.stores.load)
        else addNectar(state.comb, c, cfg.stores.load)
        b.carry = null
        toWalk(b)
      }
      break
    }
    case 'dead':
      // Se suelta del panal y cae girando.
      b.timer += dt
      b.y -= 11 * b.timer * dt
      b.z += (3 - b.z) * (1 - Math.exp(-3 * dt))
      b.heading += (4 + b.seed * 4) * dt
      if (b.timer >= FALL_SEC) b.mode = 'gone'
      return
    case 'gone':
      return
    case 'born':
      b.timer += dt
      b.grow = Math.min(1, 0.3 + (b.timer / BORN_SEC) * 0.7)
      if (b.timer >= BORN_SEC) { b.grow = 1; toWalk(b) }
      break
    case 'swarm': {
      b.timer += dt
      if (b.timer < 0) break
      const { at, gatherSec, outSec, awaySec } = cfg.swarm
      // Primero una nube que gira sobre el panal; después se van juntas.
      const spin = b.seed * TAU + b.timer * (1.6 + b.seed)
      const reach = 1.5 + ((b.seed * 7.3) % 1) * 7
      const drift = Math.max(0, b.timer - gatherSec)
      const tx = at[0] + Math.cos(spin) * reach + drift * drift * 1.5
      const ty = at[1] + Math.sin(spin) * reach * 0.75 + drift * drift * 0.75
      const ease = 1 - Math.exp(-1.4 * dt)
      const dx = tx - b.x, dy = ty - b.y
      const d = Math.hypot(dx, dy)
      const step = Math.min(d * ease + 2 * dt, 26 * dt, d)
      if (d > 0.01) { b.x += (dx / d) * step; b.y += (dy / d) * step }
      // Mira hacia donde gira.
      turn(b, Math.atan2(Math.cos(spin) * 0.75, -Math.sin(spin)), dt)
      b.z += (2.5 + b.seed * 5 - b.z) * (1 - Math.exp(-1.5 * dt))
      if (b.timer > outSec) {
        b.mode = 'away'
        b.timer = awaySec * (0.5 + rand() * 0.8)
      }
      return
    }
  }
  // Las que caminan vuelven a pisar la cera.
  const floor = b.type === 'worker' ? 0.3 + b.seed * 0.2 : 0.6
  b.z += (floor - b.z) * (1 - Math.exp(-4 * dt))
}

function stepAlarm(state, cfg, dt) {
  const a = state.alarm
  if (a.power > 0) {
    a.r += cfg.alarm.speed * dt
    a.power *= Math.exp(-cfg.alarm.fade * dt)
    if (a.power < 0.02) a.power = 0
  }
  const calm = Math.exp(-1.5 * dt)
  for (const list of [state.bees, state.workers]) {
    for (const b of list) {
      b.agit *= calm
      if (a.power > 0 && Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - a.r) < cfg.alarm.width) {
        b.agit = Math.max(b.agit, a.power)
        b.wait = 0
      }
    }
  }
}

/**
 * @param {{weather:string, phaseIndex:number, phaseT:number, temperature:number, seasonT:number}} eco
 * @returns eventos: sucesos `{type:'moment', kind, agentIdx?, dir?}` y notas `{type:'pulse', y}`.
 */
export function stepHive(state, cfg, dt, eco, rand = Math.random) {
  const events = []
  state.t += dt
  state.hour = hourOf(eco)
  const flying = canFly(cfg, eco)
  const flow = ageOf(cfg, eco.seasonT).flow
  stepThermo(state.thermo, dt, eco.temperature ?? 20, cfg.thermo)
  for (const b of state.bees) b.moving = 0
  for (const b of state.workers) b.moving = 0

  stepCells(state, cfg, dt, events, rand)
  stepQueen(state, cfg, dt, events)
  claimCrews(state, cfg)
  stepDance(state, cfg, dt, flying, flow, events, rand)
  stepSwarm(state, cfg, dt, eco, flying, flow, events, rand)
  stepWaspIn(state, cfg, dt, flying, events, rand)

  for (let i = 1; i < state.bees.length; i++) stepBee(state, cfg, state.bees[i], i, dt, flying, rand)
  for (let i = 0; i < state.workers.length; i++) stepBee(state, cfg, state.workers[i], i, dt, flying, rand)

  state.eatWait -= dt
  if (state.eatWait <= 0) {
    state.eatWait = cfg.stores.eatSec
    const cell = state.comb.cells[(rand() * state.comb.cells.length) | 0]
    if (cell.state === CELL.HONEY || cell.state === CELL.CAPPED || cell.state === CELL.POLLEN) clearCell(state.comb, cell)
  }
  stepAlarm(state, cfg, dt)
  return events
}

/** AGITAR: una onda de alarma sale de la piquera y recorre el panal. */
export function scareHive(state, cfg, strength = 1) {
  state.alarm.x = cfg.entrance.x
  state.alarm.y = cfg.entrance.y
  state.alarm.r = 0
  state.alarm.power = Math.min(1, strength)
}

export function slotPosition(state, i, out = {}) {
  const b = state.bees[i % state.bees.length]
  out.x = b.x; out.y = b.y; out.z = b.z; out.visible = b.mode !== 'away'
  return out
}
