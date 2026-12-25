// Chimeneas de sulfuro: crecen por los minerales que precipitan, se derrumban al
// pasarse de altura y vuelven a crecer desde el muñón. Puro: sin three/tone/DOM.

const TAU = Math.PI * 2
const between = (rand, [lo, hi]) => lo + rand() * (hi - lo)

export function createChimney(spec, floorY, rand = Math.random) {
  return {
    spec, x: spec.x, z: spec.z, floorY,
    height: spec.start,
    limit: between(rand, spec.maxH),
    state: 'growing',
    timer: 0, from: 0, stub: 0, collapses: 0,
    seed: rand() * 100,
  }
}

/** Desplazamiento lateral del eje a la altura `h`: la chimenea no sube derecha. */
export function axisX(ch, h) { return ch.x + Math.sin(h * 0.23 + ch.seed) * 0.6 * Math.min(1, h / 6) }
export function axisZ(ch, h) { return ch.z + Math.cos(h * 0.31 + ch.seed * 1.7) * 0.6 * Math.min(1, h / 6) }

/**
 * Radio de la pared a `h` unidades sobre la base, en la dirección `angle`.
 * Determinista (nada tiembla entre cuadros) y periódico en el ángulo.
 */
export function chimneyRadius(ch, h, angle) {
  const { baseR, mouthR } = ch.spec
  const taper = Math.pow(Math.max(0, 1 - h / Math.max(ch.height, 1)), 1.7)
  const knob = Math.sin(angle * 3 + h * 0.9 + ch.seed) * 0.16
    + Math.sin(angle * 5 - h * 1.7 + ch.seed * 2.3) * 0.11
    + Math.sin(h * 2.6 + ch.seed * 3.1) * 0.09
  return (mouthR + (baseR - mouthR) * taper) * (1 + knob)
}

export function mouthOf(ch) {
  return { x: axisX(ch, ch.height), y: ch.floorY + ch.height, z: axisZ(ch, ch.height) }
}

export function createDebris(capacity) {
  const d = { n: capacity, cursor: 0 }
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'size', 'spin', 'life', 'floor']) d[k] = new Float32Array(capacity)
  return d
}

function spawnDebris(debris, ch, cfg, fromH, toH, rand) {
  for (let k = 0; k < cfg.debrisPerCollapse; k++) {
    const i = debris.cursor
    debris.cursor = (i + 1) % debris.n
    const h = toH + (fromH - toH) * rand()
    const a = rand() * TAU, r = chimneyRadius(ch, h, a)
    debris.x[i] = axisX(ch, h) + Math.cos(a) * r
    debris.y[i] = ch.floorY + h
    debris.z[i] = axisZ(ch, h) + Math.sin(a) * r
    const push = 0.6 + rand() * 2.2
    debris.vx[i] = Math.cos(a) * push
    debris.vy[i] = rand() * 1.5
    debris.vz[i] = Math.sin(a) * push
    debris.size[i] = 0.35 + rand() * rand() * 1.3
    debris.spin[i] = (rand() - 0.5) * 6
    debris.life[i] = cfg.debrisLife
    debris.floor[i] = ch.floorY
  }
}

/**
 * Bajo el agua: caen con arrastre, se asientan y se disuelven en el fondo.
 * `ground(x, z)` es el relieve; sin él, el suelo plano de cada chimenea.
 */
export function stepDebris(debris, dt, cfg, ground = null) {
  const drag = Math.exp(-0.5 * dt)
  for (let i = 0; i < debris.n; i++) {
    if (debris.life[i] <= 0) continue
    debris.life[i] -= dt
    if (debris.y[i] <= debris.floor[i]) continue
    debris.vy[i] = (debris.vy[i] - cfg.gravity * dt) * drag
    debris.vx[i] *= drag
    debris.vz[i] *= drag
    debris.x[i] += debris.vx[i] * dt
    debris.z[i] += debris.vz[i] * dt
    if (ground) debris.floor[i] = ground(debris.x[i], debris.z[i])
    debris.y[i] = Math.max(debris.floor[i], debris.y[i] + debris.vy[i] * dt)
  }
}

function startCollapse(ch, cfg, debris, rand) {
  ch.state = 'collapsing'
  ch.timer = cfg.collapseSec
  ch.from = ch.height
  ch.stub = Math.max(ch.spec.minH, ch.height * (0.35 + rand() * 0.2))
  ch.collapses++
  spawnDebris(debris, ch, cfg, ch.from, ch.stub, rand)
}

/** Lo derriba un temblor. Un muñón no tiene qué perder: devuelve false. */
export function forceCollapse(ch, cfg, debris, rand = Math.random) {
  if (ch.state !== 'growing' || ch.height < ch.spec.minH * 1.4) return false
  startCollapse(ch, cfg, debris, rand)
  return true
}

/** @returns true en el cuadro en que empieza un derrumbe. */
export function stepChimney(ch, dt, cfg, flow, debris, rand = Math.random) {
  if (ch.state === 'collapsing') {
    ch.timer -= dt
    const left = Math.max(0, ch.timer / cfg.collapseSec)
    // Acelera al caer: arranca lento y termina de golpe.
    ch.height = ch.stub + (ch.from - ch.stub) * (1 - (1 - left) * (1 - left))
    if (ch.timer <= 0) {
      ch.state = 'growing'
      ch.height = ch.stub
      ch.limit = between(rand, ch.spec.maxH)
    }
    return false
  }
  ch.height += cfg.grow * ch.spec.grow * flow * dt
  if (ch.height < ch.limit) return false
  startCollapse(ch, cfg, debris, rand)
  return true
}
