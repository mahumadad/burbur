// La fauna de la fumarola y lo que le cae de arriba: cangrejos yeti que
// caminan, camarones en ronda, peces en vueltas largas, un pulpo que cambia de
// roca, y muy de vez en cuando una carcasa. Puro: sin three/tone/DOM.

const TAU = Math.PI * 2
const between = (rand, lo, hi) => lo + rand() * (hi - lo)

/** Altura del fondo: un montículo bajo la chimenea grande y roca irregular. */
export function floorAt(cfg, x, z) {
  return cfg.floorY + 2.2 * Math.exp(-(x * x + z * z) / 45)
    + 0.35 * Math.sin(x * 0.52 + 1.3) * Math.cos(z * 0.43)
    + 0.2 * Math.sin((x + z) * 0.9)
}

/** Recorta (x, z) al disco del campo. */
function clampToField(cfg, c) {
  const r = Math.hypot(c.x, c.z)
  if (r <= cfg.field.radius) return
  c.x *= cfg.field.radius / r
  c.z *= cfg.field.radius / r
}

/** Empuja (x, z) fuera de las chimeneas: nadie las atraviesa. */
function keepClear(cfg, x, z, out) {
  for (const ch of cfg.chimneys) {
    const clear = ch.baseR + 0.4
    const dx = x - ch.x, dz = z - ch.z
    const d = Math.hypot(dx, dz)
    if (d >= clear) continue
    x = ch.x + (d ? dx / d : 1) * clear
    z = ch.z + (d ? dz / d : 0) * clear
  }
  out.x = x; out.z = z
  return out
}
const _p = { x: 0, z: 0 }
/** Diferencia de ángulos por el camino corto. */
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

const SPAWN = {
  crab(cfg, k, rand) {
    const a = k * 2.39996 + rand() * 0.5, d = between(rand, 5.5, 9)
    const { x: bx, z: bz } = keepClear(cfg, Math.cos(a) * d, Math.sin(a) * d, _p)
    return { home: [bx, bz], bx, bz, tx: bx, tz: bz, rest: rand() * 3, speed: between(rand, 0.7, 1.1) }
  },
  shrimp(cfg, k, rand) {
    const host = cfg.chimneys[k % cfg.chimneys.length]
    return {
      cx: host.x, cz: host.z, orbit: host.baseR + between(rand, 0.8, 2.6), angle: rand() * TAU,
      w: between(rand, 0.18, 0.34) * (k % 2 ? 1 : -1),
      h: between(rand, 2.5, k % 3 === 0 ? 13 : 8),
    }
  },
  fish(cfg, k, rand) {
    return {
      orbit: between(rand, 6.2, 7.2), angle: k * 2.39996 + rand(),
      w: between(rand, 0.09, 0.17) * (k % 3 === 0 ? -1 : 1),
      h: between(rand, 3.6, 10),
    }
  },
  octopus(cfg, k, rand) {
    const perch = k % cfg.life.perches.length
    const [bx, bz] = cfg.life.perches[perch]
    return { perch, last: perch, bx, bz, fromX: bx, fromZ: bz, rest: between(rand, 14, 26), glide: 0 }
  },
}

export function createLife(cfg, slotClass, rand = Math.random) {
  const seen = {}
  const life = Array.from({ length: 18 }, (_, i) => {
    const type = slotClass(i)
    const k = (seen[type] = (seen[type] ?? -1) + 1)
    const c = {
      type, index: i, seed: rand(), age: rand() * 40, flee: 0, push: 0,
      x: 0, y: 0, z: 0, hx: 1, hz: 0, moving: 0, lift: 0,
      ...SPAWN[type](cfg, k, rand),
    }
    return c
  })
  for (const c of life) place(cfg, c, 0)
  return life
}

export function fleeLife(life, strength = 1) {
  for (const c of life) c.flee = Math.min(1, strength)
}

function walkCrab(cfg, c, dt, fall, rand) {
  const eating = fall.active && fall.landed
  if (eating) {
    const a = c.seed * TAU
    keepClear(cfg, fall.x + Math.cos(a) * 2, fall.z + Math.sin(a) * 2, _p)
    c.tx = _p.x; c.tz = _p.z
  }
  // Camina en coordenadas polares: así rodea la chimenea grande.
  const r = Math.hypot(c.bx, c.bz), a = Math.atan2(c.bz, c.bx)
  const dr = Math.hypot(c.tx, c.tz) - r
  const arc = turnTo(a, Math.atan2(c.tz, c.tx)) * r
  const d = Math.hypot(dr, arc)
  if (d < 0.15) {
    c.moving = 0
    c.rest -= dt
    if (c.rest <= 0 && !eating) {
      const to = rand() * TAU, far = between(rand, 0.8, 2.8)
      keepClear(cfg, c.home[0] + Math.cos(to) * far, c.home[1] + Math.sin(to) * far, _p)
      c.tx = _p.x; c.tz = _p.z
      c.rest = between(rand, 1, 5)
    }
    return
  }
  const step = Math.min(d, c.speed * (eating ? 1.7 : 1) * dt)
  const nr = r + (dr / d) * step
  const na = a + (arc / d) * step / Math.max(r, 1)
  keepClear(cfg, Math.cos(na) * nr, Math.sin(na) * nr, _p)
  const mx = _p.x - c.bx, mz = _p.z - c.bz
  const moved = Math.hypot(mx, mz) || 1
  c.bx = _p.x; c.bz = _p.z
  c.moving = 1
  c.hx = mx / moved; c.hz = mz / moved
}

function glideOctopus(cfg, c, dt, rand) {
  const GLIDE = 7
  if (c.glide > 0) {
    c.glide = Math.max(0, c.glide - dt)
    return
  }
  c.rest -= dt
  if (c.rest > 0) return
  const n = cfg.life.perches.length
  let next = (rand() * n) | 0
  while (next === c.perch || next === c.last) next = (next + 1) % n
  c.fromX = c.bx; c.fromZ = c.bz
  c.last = c.perch
  c.perch = next
  ;[c.bx, c.bz] = cfg.life.perches[next]
  c.glide = GLIDE
  c.rest = between(rand, 18, 40)
}

/** Posición visible: la base de cada clase más el empujón del susto. */
function place(cfg, c, dt) {
  c.flee *= Math.exp(-dt / 4)
  c.push += (c.flee * cfg.life.fleeReach - c.push) * (1 - Math.exp(-4 * dt))
  let x, z, lift
  if (c.type === 'fish' || c.type === 'shrimp') {
    const a = c.angle + c.w * c.age
    const wobble = c.type === 'fish' ? Math.sin(c.age * 0.31 + c.seed * TAU) * 0.8 : Math.sin(c.age * 1.7 + c.seed * TAU) * 0.5
    const r = c.orbit + wobble
    x = (c.cx ?? 0) + Math.cos(a) * r
    z = (c.cz ?? 0) + Math.sin(a) * r
    lift = c.h + Math.sin(c.age * (c.type === 'fish' ? 0.5 : 1.9) + c.seed * TAU) * 0.8
    const dir = Math.sign(c.w)
    c.hx = -Math.sin(a) * dir; c.hz = Math.cos(a) * dir
    c.moving = 1
  } else if (c.type === 'octopus') {
    const t = c.glide > 0 ? 1 - c.glide / 7 : 1
    const e = t * t * (3 - 2 * t)
    // Pasa por el anillo interior, en arco: entre las chimeneas, no a través.
    const r0 = Math.hypot(c.fromX, c.fromZ)
    const a0 = Math.atan2(c.fromZ, c.fromX)
    const straight = r0 + (Math.hypot(c.bx, c.bz) - r0) * e
    const r = straight - (straight - 7.4) * Math.sin(t * Math.PI)
    const a = a0 + turnTo(a0, Math.atan2(c.bz, c.bx)) * e
    x = Math.cos(a) * r
    z = Math.sin(a) * r
    lift = 1.2 + Math.sin(t * Math.PI) * 4
    c.moving = c.glide > 0 ? 1 : 0
    const gone = Math.hypot(x - c.x, z - c.z)
    if (c.glide > 0 && dt > 0 && gone > 1e-4) { c.hx = (x - c.x) / gone; c.hz = (z - c.z) / gone }
  } else {
    x = c.bx; z = c.bz; lift = 0.55
  }
  const d = Math.hypot(x, z) || 1
  keepClear(cfg, x + (x / d) * c.push, z + (z / d) * c.push, c)
  clampToField(cfg, c)
  c.lift = lift
  c.y = floorAt(cfg, c.x, c.z) + lift
}

export function stepLife(life, cfg, dt, fall, rand = Math.random) {
  for (const c of life) {
    c.age += dt
    if (c.type === 'crab') walkCrab(cfg, c, dt, fall, rand)
    else if (c.type === 'octopus') glideOctopus(cfg, c, dt, rand)
    place(cfg, c, dt)
  }
}

/** Lo bastante grande como para que los gusanos se escondan al verlo pasar. */
export function threatsOf(life, cfg) {
  const out = []
  for (const c of life) {
    if (c.type === 'fish') out.push({ x: c.x, y: c.y, z: c.z, r: cfg.worms.fishScare })
    else if (c.type === 'octopus') out.push({ x: c.x, y: c.y, z: c.z, r: cfg.worms.octopusScare })
  }
  return out
}

// ─── LO QUE CAE DE ARRIBA ───────────────────────────────────────────────────
const wait = (spec, rand) => spec.minSec + rand() * spec.spreadSec

export function createFall(cfg, rand = Math.random) {
  return {
    active: false, landed: false, kind: null,
    x: 0, y: 0, z: 0, age: 0, remain: 0, angle: 0,
    nextFood: wait(cfg.fall.food, rand),
    nextWhale: wait(cfg.fall.whale, rand),
  }
}

export function startFall(fall, cfg, kind, rand = Math.random) {
  const a = rand() * TAU, d = between(rand, 7, 8.5)
  fall.active = true
  fall.landed = false
  fall.kind = kind
  fall.x = Math.cos(a) * d
  fall.z = Math.sin(a) * d
  fall.y = cfg.floorY + cfg.fall.height
  // Se posa atravesada respecto de la fuente, para no clavarse en la chimenea.
  fall.angle = a + Math.PI / 2 + (rand() - 0.5) * 0.6
  fall.age = 0
  fall.remain = 1
}

/** @returns el tipo de caída que empieza en este paso, o null. */
export function stepFall(fall, cfg, dt, rand = Math.random) {
  if (fall.active) {
    const spec = fall.kind === 'whalefall' ? cfg.fall.whale : cfg.fall.food
    fall.age += dt
    if (!fall.landed) {
      const ground = floorAt(cfg, fall.x, fall.z)
      fall.y = Math.max(ground, fall.y - spec.sink * dt)
      fall.landed = fall.y === ground
    } else {
      fall.remain -= dt / spec.feedSec
      if (fall.remain <= 0) fall.active = false
    }
    return null
  }
  fall.nextFood -= dt
  fall.nextWhale -= dt
  if (fall.nextWhale <= 0) {
    fall.nextWhale = wait(cfg.fall.whale, rand)
    startFall(fall, cfg, 'whalefall', rand)
    return 'whalefall'
  }
  if (fall.nextFood <= 0) {
    fall.nextFood = wait(cfg.fall.food, rand)
    startFall(fall, cfg, 'foodfall', rand)
    return 'foodfall'
  }
  return null
}
