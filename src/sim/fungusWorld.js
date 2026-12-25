// El mundo MICELIO sin dibujo: red, sustrato, fauna, caza y fructificación.
// `worlds/fungus.js` solo dibuja lo que este módulo decide. Puro: sin three/DOM.
import { createLogShape } from './logShape.js'
import { createSubstrate, resourceAt, remainingAt, consume, decayClass, updateDecay } from './decay.js'
import { createNetwork, updateNetwork } from './mycelium.js'
import { createFruiting, updateFruiting } from './fruiting.js'
import { createGlowcap, stepGlowcap, chance } from './glowcap.js'
import { createFlush, stepFlush } from './flush.js'
import { createRoamers, updateRoamers } from './wander.js'

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)

const DEMARC_EVERY = 22       // cadencia mínima de la línea de demarcación

/**
 * @param {object} cfg    CONFIG completo
 * @param {object} opts   { names: nombres de la fauna visible, rand }
 */
export function createFungusSim(cfg, { names = [], rand = Math.random } = {}) {
  const cc = cfg.fungus
  const shape = createLogShape(cc.substrate, cfg.world.radius)
  const sub = createSubstrate(cc.substrate, rand)

  // Las dos colonias prenden en puntos distantes del lomo.
  const [s0x, s0z] = shape.uvToWorld(-0.33, shape.logR * 0.20)
  const [s1x, s1z] = shape.uvToWorld(0.30, -shape.logR * 0.20)
  const seeds = [{ x: s0x, z: s0z, colony: 0 }, { x: s1x, z: s1z, colony: 1 }]
  const net = createNetwork(cc.mycelium, seeds, rand)

  // Sobre la madera TODA la cara vale lo mismo (lo que quede sin comer). Las capas
  // del sustrato son de una cápsula recta: leídas en planta, los flancos del
  // tronco curvo caían en "corteza" sin carbono y la red se podaba ahí.
  const field = {
    resourceAt: (x, z) => (shape.onLogXZ(x, z)
      ? remainingAt(sub, x, z)
      : Math.min(1, resourceAt(sub, x, z).carbon)),
    moisture: 0.9, onLog: shape.onLogXZ, canLeave: shape.soilContactXZ, flankDir: shape.flankDirXZ,
  }
  // Arranca con POCO: un puñado de hifas prendidas, para ver crecer la colonia.
  for (let i = 0; i < 120; i++) updateNetwork(net, cc.mycelium, 1 / 30, rand, field)

  const roamers = createRoamers(cfg.wander, cc.fauna, rand)
  const isNematode = names.map((n) => n === 'nematodo')
  const W = cc.worms
  const respawnDelay = () => W.respawnMin + rand() * (W.respawnMax - W.respawnMin)
  /** Un nematodo nuevo en algún punto de la cara del tronco. */
  function placeWorm(w) {
    let u = 0, v = 0
    for (let k = 0; k < 30; k++) {
      u = (rand() * 2 - 1) * shape.halfLen
      v = (rand() * 2 - 1) * shape.logR
      if (shape.insideLog(u, v)) break
    }
    ;[w.x, w.z] = shape.uvToWorld(u, v)
    w.ang = rand() * Math.PI * 2
    w.state = 'free'
    w.timer = 0
  }
  const worms = Array.from({ length: W.count }, () => {
    const w = { x: 0, z: 0, ang: 0, state: 'free', timer: 0 }
    placeWorm(w)
    return w
  })
  const catches = []
  const fruiting = createFruiting(cc.fruiting)
  const glowcap = createGlowcap(cc.glowcap)
  // Azar propio: las tropas no le cambian el sorteo a la red ni a la caza.
  let flushSeed = 0
  const flush = createFlush(cc.flush, () => chance(++flushSeed * 0.731, 9))
  const nitrogen = { stock: 0, hunted: 0, absorbed: 0, traps: 0 }
  let lastStage = 'dormant'
  let demarcCooldown = 0
  let trapCooldown = 0
  let peelTimer = 0
  let digestTimer = 0
  let rot = decayClass(sub)
  let clock = 0

  // Dónde hay hifas, por celda gruesa: la presa cae al tocar la RED, no solo las
  // puntas (que suelen andar lejos, abriendo frente). Se rehace una vez por segundo.
  const hyphae = new Set()
  const cellOf = (x, z) => Math.floor(x / cc.trapRadius) * 4096 + Math.floor(z / cc.trapRadius)
  function mapHyphae() {
    hyphae.clear()
    for (const n of net.nodes) if (n.alive) hyphae.add(cellOf(n.x, n.z))
  }
  mapHyphae()
  const mycelialAt = (x, z) => hyphae.has(cellOf(x, z))

  /** El hongo atrapó una presa: el nitrógeno entra siempre; el aviso, con cadencia. */
  function trap(events, x, z, ang = 0) {
    catches.push({ x, z, ang, age: 0 })      // el render dibuja el lazo cerrándose
    nitrogen.stock += cc.fruiting.trapNitrogen
    nitrogen.hunted += cc.fruiting.trapNitrogen
    nitrogen.traps += 1
    if (trapCooldown > 0) return
    trapCooldown = cc.trapNoticeEvery
    events.push({ type: 'conflict', agent: 'nematodo', agentType: 'soil_fauna', kind: 'trap' })
  }

  /** Dónde brota el hongo que brilla: una hifa viva sobre el lomo, no en las puntas. */
  function glowSpot(seed) {
    const near = []
    for (const n of net.nodes) {
      if (!n.alive || n.side < 0) continue
      const [u, v] = shape.worldToUV(n.x, n.z)
      if (Math.abs(u) < shape.halfLen * 0.6 && Math.abs(v) < shape.logRAt(u) * 0.55) near.push({ x: n.x, z: n.z, u, v })
    }
    return near.length ? near[Math.floor(chance(seed) * near.length)] : null
  }

  /** Dónde sale un hongo de una tropa: en la madera colonizada o en la tierra. */
  function flushSpot(on, near, own) {
    const R = shape.R
    if (on === 'soil') {
      for (let k = 0; k < 24; k++) {
        const a = own() * Math.PI * 2, far = near ? 3 + own() * 11 : R * (0.42 + own() * 0.6)
        const x = (near ? near.x : 0) + Math.cos(a) * far, z = (near ? near.z : 0) + Math.sin(a) * far
        const [u, v] = shape.worldToUV(x / R, z / R)
        // Despejado del tronco: el sombrero no puede nacer metido en la corteza.
        const clear = Math.abs(v) > shape.logRAt(u) * 1.35 || Math.abs(u) > shape.halfLen + shape.logR * 1.2
        if (clear && Math.hypot(x, z) < R * 1.08) return { x, y: 0, z, up: [0, 1, 0] }
      }
      return null
    }
    let u, v
    if (near) { u = near.u + (own() - 0.5) * 0.17; v = near.v + (own() - 0.5) * 0.15 } else {
      const alive = net.nodes.filter((n) => n.alive && n.side >= 0 && shape.onLogXZ(n.x, n.z))
      if (!alive.length) return null
      const n = alive[Math.floor(own() * alive.length)]
      ;[u, v] = shape.worldToUV(n.x, n.z)
    }
    const lr = shape.logRAt(u)
    u = Math.max(-shape.halfLen * 0.92, Math.min(shape.halfLen * 0.92, u))
    v = Math.max(-lr * 0.86, Math.min(lr * 0.86, v))
    const [x, z] = shape.uvToWorld(u, v)
    // Hacia afuera de la madera, pero buscando el cielo.
    const s = v / lr, up = [shape.perpX(u) * s, Math.sqrt(1 - s * s) + 0.75, shape.perpZ(u) * s]
    const m = Math.hypot(...up)
    return { x: x * R, y: shape.surfaceY(x, z) - 0.2, z: z * R, u, v, up: up.map((c) => c / m) }
  }

  function updateWorms(dt, events) {
    for (const w of worms) {
      if (w.state === 'free') {
        w.ang += (rand() - 0.5) * 3 * dt
        const x = w.x + Math.cos(w.ang) * W.speed * dt, z = w.z + Math.sin(w.ang) * W.speed * dt
        if (shape.onLogXZ(x, z)) { w.x = x; w.z = z } else w.ang += Math.PI
        if (rand() < W.trapPerSec * dt && mycelialAt(w.x, w.z)) {
          trap(events, w.x, w.z, w.ang)
          w.state = 'gone'
          w.timer = respawnDelay()
        }
        continue
      }
      w.timer -= dt
      if (w.timer <= 0) placeWorm(w)
    }
  }

  /**
   * @returns {{events: object[], barriers: object[]}} eventos para el registro y
   * barreras del frente trabado (una marca por cada una).
   */
  function step(dt, eco) {
    clock += dt
    const moisture = eco ? clamp01(eco.fog * 0.6 + eco.rain * 0.6) : 0.5
    const activity = eco ? eco.activity : 0.6
    const growthMul = Math.max(0.08, moisture * 0.6 + activity * 0.4)
    field.moisture = moisture

    const events = []
    const barriers = []
    for (let i = catches.length - 1; i >= 0; i--) {
      catches[i].age += dt
      if (catches[i].age >= W.strugglesFor) catches.splice(i, 1)
    }
    demarcCooldown -= dt
    trapCooldown -= dt
    for (const ev of updateNetwork(net, cc.mycelium, dt * growthMul, rand, field)) {
      if (ev.type === 'barrier') barriers.push(ev)
    }
    if (barriers.length && demarcCooldown <= 0) {
      demarcCooldown = DEMARC_EVERY
      events.push({ type: 'conflict', agent: 'Pleurotus', agentType: 'colony', kind: 'demarcation' })
    }

    // El micelio COME donde tiene puntas; los cadáveres también dan nitrógeno.
    for (const t of net.tips) {
      if (!t.alive) continue
      const got = consume(sub, t.x, t.z, cc.eatRate * dt * growthMul)
      nitrogen.stock += got.nitrogen
      nitrogen.absorbed += got.nitrogen
    }

    // Toda la red digiere, no solo las puntas: es lo que pudre el tronco a lo
    // largo de la sesión. Una vez por segundo basta.
    digestTimer += dt
    if (digestTimer >= 1) {
      const amount = cc.digestRate * digestTimer * growthMul
      for (const n of net.nodes) {
        if (!n.alive) continue
        const got = consume(sub, n.x, n.z, amount)
        nitrogen.stock += got.nitrogen
        nitrogen.absorbed += got.nitrogen
      }
      mapHyphae()
      digestTimer = 0
    }

    // TRAMPA (Pleurotus es nematófago): sus presas propias y, si la fauna
    // visible trae un nematodo, también ese.
    updateWorms(dt, events)
    updateRoamers(roamers, cfg.wander, dt, rand, clock)
    for (let i = 0; i < roamers.length; i++) {
      const r = roamers[i]
      if (!isNematode[i] || Math.hypot(r.x, r.z) >= 0.66 || !mycelialAt(r.x, r.z)) continue
      if (rand() >= W.trapPerSec * dt) continue
      trap(events, r.x, r.z)
      const a = rand() * Math.PI * 2
      r.x = Math.cos(a) * 0.8; r.z = Math.sin(a) * 0.8; r.vx = 0; r.vz = 0
    }

    // Descomposición: la clase sale de lo comido; la corteza se va soltando.
    peelTimer += dt
    if (peelTimer >= 1) {
      rot = decayClass(sub)
      updateDecay(sub, cc.substrate, peelTimer)
      peelTimer = 0
    }

    const glowing = stepGlowcap(glowcap, cc.glowcap, dt, glowSpot)
    if (glowing) events.push({ type: 'glowcap', kind: glowing })

    events.push(...stepFlush(flush, cc.flush, dt, { moisture, place: flushSpot }))

    if (eco) {
      const st = updateFruiting(fruiting, cc.fruiting, dt, {
        nitrogen: nitrogen.stock, temperature: eco.temperature, moisture,
        co2: clamp01(1 - activity), light: eco.gain,
      })
      if (st.nitrogenSpent > 0) { nitrogen.stock -= st.nitrogenSpent; st.nitrogenSpent = 0 }
      if (st.stage !== lastStage) {
        if (st.stage === 'primordia') {
          events.push({ type: 'fruiting', kind: st.deformed ? 'deformed' : 'primordia' })
        } else if (st.stage === 'sporulating') {
          events.push({ type: 'fruiting', kind: 'sporulating' })
        }
        lastStage = st.stage
      }
    }
    return { events, barriers }
  }

  return { shape, sub, net, field, seeds, roamers, worms, catches, fruiting, glowcap, flush, nitrogen, step, decayClass: () => rot }
}
