// El esporofito del musgo: una seta fina que levanta una cápsula. Madura con el
// tiempo, pero solo suelta la tapa (el opérculo) cuando se seca; mojada, la boca
// se cierra y no deja salir esporas. Puro: sin three/tone/DOM.

export function createSporophyte(cfg, at, rand = Math.random) {
  const [low, high] = cfg.height
  return {
    ...at,
    height: low + rand() * (high - low),
    lean: rand() * Math.PI * 2, tilt: 0.6 + rand() * 1.6, seed: rand(),
    stage: 'growing', t: rand() * cfg.growSec, grow: 1, lid: 0, puff: 0,
  }
}

const enter = (s, stage) => { s.stage = stage; s.t = 0 }

/**
 * @param {number} open   cuánta agua tiene el musgo al pie, 0..1
 * @param {number} speed  apuro de la estación
 * @param {boolean} mayOpen  permite que las tapas salten de a una
 * @returns {'capsule'|'puff'|null}
 */
export function stepSporophyte(s, cfg, dt, open, speed = 1, mayOpen = true) {
  s.t += dt * (s.stage === 'growing' ? speed : 1)
  switch (s.stage) {
    case 'growing':
      s.grow = Math.min(1, 0.05 + s.t / (cfg.growSec * 0.7))
      s.lid = 0
      if (s.t >= cfg.growSec) enter(s, 'ripe')
      return null
    case 'ripe':
      if (!mayOpen || s.t < cfg.ripeSec * s.seed || open > cfg.dryAt) return null
      enter(s, 'open')
      s.puff = cfg.puffSec * 0.5
      return 'capsule'
    case 'open':
      s.lid = Math.min(1, s.lid + dt * 1.8)
      if (s.t >= cfg.openSec) { enter(s, 'empty'); return null }
      if (open > cfg.dryAt + 0.1) return null
      s.puff -= dt
      if (s.puff > 0) return null
      s.puff += cfg.puffSec
      return 'puff'
    default: // empty: se marchita y da paso a la siguiente
      s.grow = Math.max(0.05, 1 - Math.max(0, s.t / cfg.emptySec - 0.6) / 0.4)
      if (s.t >= cfg.emptySec) enter(s, 'growing')
      return null
  }
}

/** Dónde queda la cápsula. `sway` es el balanceo del viento en ese momento. */
export function sporophyteTip(s, sway, out) {
  const h = s.height * s.grow
  const off = s.tilt * s.grow * s.grow + sway
  out.x = s.x + Math.cos(s.lean) * off
  out.y = s.y + h
  out.z = s.z + Math.sin(s.lean) * off
  return out
}
