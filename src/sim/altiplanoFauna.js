// El resto de la fauna del salar: vicuñas en manada, el zorro culpeo que acecha,
// la vizcacha del roquerío, el suri y las gaviotas andinas.
// Puro: sin three/tone/DOM.
import { keepOutside, shoreRadius } from './lagoons.js'

const TAU = Math.PI * 2
const ease = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt))
const turnTo = (from, to, maxStep) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + Math.max(-maxStep, Math.min(maxStep, d))
}
const between = (rand, a, b) => a + rand() * (b - a)

/** Mantiene a un animal de tierra dentro del campo y fuera del agua. */
function onLand(p, cfg, spread, margin = 0.6) {
  const d = Math.hypot(p.x, p.z), max = cfg.field.radius - 1e-6 // sin pasarse por redondeo
  if (d > max) { p.x *= max / d; p.z *= max / d }
  for (const l of cfg.lagoons) keepOutside(l, p, spread, margin)
}

/** Camina hacia (tx,tz) sin pasarse; devuelve la distancia que quedaba. */
function approach(p, tx, tz, speed, dt) {
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz)
  if (d < 1e-4) return d
  const step = Math.min(d, speed * dt)
  p.x += (dx / d) * step
  p.z += (dz / d) * step
  p.heading = turnTo(p.heading, Math.atan2(dx, dz), 5 * dt)
  p.stride += step * 2.4
  return d
}

export function createFauna(cfg, rand = Math.random) {
  const F = cfg.fauna
  const [px, pz] = F.vicunas.pastures[0]
  const vicunas = Array.from({ length: F.vicunas.count }, (_, i) => {
    const a = (i / F.vicunas.count) * TAU, r = F.vicunas.herdRadius * (0.45 + 0.5 * rand())
    const v = {
      ox: Math.cos(a) * r, oz: Math.sin(a) * r, x: 0, z: 0, heading: rand() * TAU,
      stride: rand() * TAU, graze: 1, alert: 0, look: 0, lookIn: 3 + rand() * 9,
    }
    v.x = px + v.ox
    v.z = pz + v.oz
    onLand(v, cfg, 1)
    return v
  })
  const [dx, dz] = F.fox.den
  const [rx, rz] = F.vizcacha.rocks[0]
  const gulls = Array.from({ length: F.gulls.count }, (_, i) => ({
    angle: i * 1.3 + rand(), radius: 8 + i * 2.1, height: 9 + (i % 3) * 2.6,
    x: 0, y: 9, z: 0, heading: 0, flap: rand() * TAU, scare: 0,
  }))
  const fauna = {
    t: 0, vicunas,
    herd: { angle: Math.atan2(pz, px), radius: Math.hypot(px, pz), at: 0, wait: between(rand, F.vicunas.moveMin, F.vicunas.moveMax) },
    fox: { x: dx, z: dz, heading: 1.6, stride: 0, mode: 'rest', timer: F.fox.restSec * 0.5, tx: dx, tz: dz, target: null, crouch: 0, carry: false },
    vizcacha: { x: rx, z: rz, hop: 0, rock: 0, fromX: rx, fromZ: rz, mode: 'sit', timer: between(rand, F.vizcacha.sitMin, F.vizcacha.sitMax), heading: 1.2 },
    suri: { angle: 2.2, x: Math.cos(2.2) * F.suri.radius, z: Math.sin(2.2) * F.suri.radius, heading: 0, stride: 0, mode: 'walk', timer: 3 },
    gulls,
  }
  placeGulls(fauna, cfg, 0)
  return fauna
}

function stepVicunas(f, cfg, dt, spread, rand) {
  const P = cfg.fauna.vicunas, herd = f.herd
  const fleeing = f.vicunas.some((v) => v.alert > 0.35)
  if (fleeing) {
    // El grupo ya no está donde pastaba: el centro sigue a la manada.
    let x = 0, z = 0
    for (const v of f.vicunas) { x += v.x; z += v.z }
    herd.angle = Math.atan2(z, x)
  } else {
    herd.wait -= dt
    if (herd.wait <= 0) {
      herd.at = (herd.at + 1 + ((rand() * (P.pastures.length - 1)) | 0)) % P.pastures.length
      herd.wait = between(rand, P.moveMin, P.moveMax)
    }
    // Se rodea la laguna: el centro avanza en ángulo y radio, no en línea recta.
    const [px, pz] = P.pastures[herd.at]
    const rate = (P.walkSpeed * 0.8 * dt) / herd.radius
    herd.angle = turnTo(herd.angle, Math.atan2(pz, px), rate)
    herd.radius += Math.max(-rate * 10, Math.min(rate * 10, Math.hypot(px, pz) - herd.radius))
  }
  const hx = Math.cos(herd.angle) * herd.radius, hz = Math.sin(herd.angle) * herd.radius

  for (const v of f.vicunas) {
    v.lookIn -= dt
    v.look -= dt
    if (v.lookIn <= 0) { v.look = 2 + rand() * 2; v.lookIn = 7 + rand() * 12 }
    let moving = false
    if (v.alert > 0.35) {
      // Huida en arco: hacia un lado y sin alejarse del campo.
      const a = Math.atan2(v.z, v.x) + (P.fleeSpeed * dt) / Math.max(10, Math.hypot(v.x, v.z))
      const r = ease(Math.hypot(v.x, v.z), 26, 0.8, dt)
      approach(v, Math.cos(a) * r, Math.sin(a) * r, P.fleeSpeed, dt)
      moving = true
    } else {
      const tx = hx + v.ox, tz = hz + v.oz
      const d = Math.hypot(tx - v.x, tz - v.z)
      if (d > 0.7) {
        approach(v, tx, tz, P.walkSpeed * (d > 4 ? 2.4 : 1), dt)
        moving = true
      }
    }
    for (const o of f.vicunas) {
      if (o === v) continue
      const dx = v.x - o.x, dz = v.z - o.z, d = Math.hypot(dx, dz)
      if (d > 0 && d < 2.6) { v.x += (dx / d) * (2.6 - d) * dt; v.z += (dz / d) * (2.6 - d) * dt }
    }
    onLand(v, cfg, spread)
    v.graze = ease(v.graze, moving || v.look > 0 || v.alert > 0.05 ? 0 : 1, 2.5, dt)
    v.alert = Math.max(0, v.alert - dt / P.calmSec)
  }
}

function rest(fox, P, rand) {
  fox.mode = 'rest'
  fox.timer = between(rand, P.restSec, P.restSec * 2)
  fox.target = null
  fox.carry = false
}

function chooseTarget(f, cfg, env, rand) {
  const P = cfg.fauna.fox, fox = f.fox
  if (!env.flamingos.airborne && rand() < P.flamingoShare) {
    // La orilla de la laguna grande que le queda al frente.
    const l = cfg.lagoons[0]
    const a = Math.atan2(fox.z - l.z, fox.x - l.x)
    const r = shoreRadius(l, a, env.spread) + 1.2
    fox.target = 'flamingo'
    fox.tx = l.x + Math.cos(a) * r
    fox.tz = l.z + Math.sin(a) * r
  } else if (f.vizcacha.mode === 'sit') {
    fox.target = 'vizcacha'
    fox.tx = f.vizcacha.x
    fox.tz = f.vizcacha.z
  } else {
    fox.timer = 2
    return
  }
  fox.mode = 'stalk'
  fox.timer = P.stalkMax
}

function strike(f, cfg, rand, events) {
  const P = cfg.fauna.fox, fox = f.fox, viz = f.vizcacha
  if (fox.target === 'flamingo') {
    events.push({ kind: 'miss', target: 'flamingo' })
    return rest(fox, P, rand)
  }
  if (viz.mode !== 'sit' && viz.mode !== 'hop') return rest(fox, P, rand)
  if (rand() < P.catchChance) {
    viz.mode = 'gone'
    viz.timer = cfg.fauna.vizcacha.respawnSec
    fox.mode = 'carry'
    fox.carry = true
    fox.timer = 12
    events.push({ kind: 'catch', target: 'vizcacha' })
  } else {
    viz.mode = 'hidden'
    viz.timer = cfg.fauna.vizcacha.hideSec
    rest(fox, P, rand)
    events.push({ kind: 'miss', target: 'vizcacha' })
  }
}

function stepFox(f, cfg, dt, env, rand, events) {
  const P = cfg.fauna.fox, fox = f.fox
  fox.timer -= dt
  let crouch = 0
  if (fox.mode === 'rest') {
    if (Math.hypot(P.den[0] - fox.x, P.den[1] - fox.z) > 0.8) approach(fox, P.den[0], P.den[1], P.stalkSpeed, dt)
    if (fox.timer <= 0) chooseTarget(f, cfg, env, rand)
  } else if (fox.mode === 'stalk') {
    crouch = 1
    if (fox.target === 'vizcacha') { fox.tx = f.vizcacha.x; fox.tz = f.vizcacha.z }
    const lost = fox.target === 'flamingo' ? env.flamingos.airborne : f.vizcacha.mode === 'hidden' || f.vizcacha.mode === 'gone'
    const d = approach(fox, fox.tx, fox.tz, P.stalkSpeed, dt)
    if (lost || fox.timer <= 0) rest(fox, P, rand)
    else if (d < P.pounceDist) { fox.mode = 'pounce'; fox.timer = P.pounceMax }
  } else if (fox.mode === 'pounce') {
    if (fox.target === 'vizcacha') { fox.tx = f.vizcacha.x; fox.tz = f.vizcacha.z }
    const d = approach(fox, fox.tx, fox.tz, P.rushSpeed, dt)
    if (d < 0.7 || fox.timer <= 0) strike(f, cfg, rand, events)
  } else {
    const d = approach(fox, P.den[0], P.den[1], P.stalkSpeed * 1.8, dt)
    if (d < 0.8 || fox.timer <= 0) rest(fox, P, rand)
  }
  fox.crouch = ease(fox.crouch, crouch, 3, dt)
  onLand(fox, cfg, env.spread, 0.8)
}

function stepVizcacha(f, cfg, dt, rand) {
  const P = cfg.fauna.vizcacha, v = f.vizcacha
  v.timer -= dt
  if (v.mode === 'hop') {
    v.hop = Math.min(1, v.hop + dt / 0.7)
    const [tx, tz] = P.rocks[v.rock]
    v.x = v.fromX + (tx - v.fromX) * v.hop
    v.z = v.fromZ + (tz - v.fromZ) * v.hop
    if (v.hop >= 1) { v.mode = 'sit'; v.timer = between(rand, P.sitMin, P.sitMax) }
  } else if (v.timer <= 0) {
    if (v.mode === 'sit') {
      v.rock = (v.rock + 1 + ((rand() * (P.rocks.length - 1)) | 0)) % P.rocks.length
      v.fromX = v.x
      v.fromZ = v.z
      v.hop = 0
      v.mode = 'hop'
      v.heading = Math.atan2(P.rocks[v.rock][0] - v.x, P.rocks[v.rock][1] - v.z)
    } else {
      if (v.mode === 'gone') {
        v.rock = (rand() * P.rocks.length) | 0
        ;[v.x, v.z] = P.rocks[v.rock]
      }
      v.mode = 'sit'
      v.timer = between(rand, P.sitMin, P.sitMax)
    }
  }
}

function stepSuri(f, cfg, dt, spread, rand) {
  const P = cfg.fauna.suri, s = f.suri
  s.timer -= dt
  if (s.timer <= 0) {
    const r = rand()
    s.mode = r < 0.4 ? 'walk' : r < 0.75 ? 'run' : 'stand'
    s.timer = between(rand, 4, 9)
  }
  const speed = s.mode === 'run' ? P.runSpeed : s.mode === 'walk' ? P.walkSpeed : 0
  s.angle = (s.angle + (speed * dt) / P.radius) % TAU
  s.x = Math.cos(s.angle) * P.radius
  s.z = Math.sin(s.angle) * P.radius
  onLand(s, cfg, spread)
  s.heading = Math.atan2(-Math.sin(s.angle), Math.cos(s.angle))
  s.stride += speed * dt * 1.5
}

function placeGulls(f, cfg, dt) {
  const l = cfg.lagoons[0]
  for (let i = 0; i < f.gulls.length; i++) {
    const g = f.gulls[i]
    g.angle += ((4.5 + g.scare * 6) * dt) / g.radius
    g.scare = Math.max(0, g.scare - dt / 8)
    const r = g.radius * (1 + 0.14 * Math.sin(g.angle * 2 + i))
    const x = l.x + Math.cos(g.angle) * r, z = l.z + Math.sin(g.angle) * r
    if (dt > 0) g.heading = Math.atan2(x - g.x, z - g.z)
    g.x = x
    g.z = z
    g.y = g.height + Math.sin(f.t * 0.7 + i * 2) * 1.2 + g.scare * 4
    g.flap += dt * (3.5 + g.scare * 6)
  }
}

/**
 * @param {{spread:number, flamingos:{airborne:boolean}}} env
 * @returns {{kind:'catch'|'miss', target:'vizcacha'|'flamingo'}[]}
 */
export function stepFauna(f, cfg, dt, env, rand = Math.random) {
  const events = []
  f.t += dt
  stepVicunas(f, cfg, dt, env.spread, rand)
  stepVizcacha(f, cfg, dt, rand)
  stepFox(f, cfg, dt, env, rand, events)
  stepSuri(f, cfg, dt, env.spread, rand)
  placeGulls(f, cfg, dt)
  return events
}

export function scareFauna(f, cfg) {
  for (const v of f.vicunas) v.alert = 1
  for (const g of f.gulls) g.scare = 1
  if (f.vizcacha.mode === 'sit' || f.vizcacha.mode === 'hop') {
    f.vizcacha.mode = 'hidden'
    f.vizcacha.timer = cfg.fauna.vizcacha.hideSec
  }
  if (f.fox.mode !== 'carry') {
    f.fox.mode = 'rest'
    f.fox.target = null
    f.fox.timer = cfg.fauna.fox.restSec
  }
  f.suri.mode = 'run'
  f.suri.timer = 6
}
