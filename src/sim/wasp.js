// La avispa chaqueta amarilla: entra por la piquera, camina hacia la cría y, si
// las abejas la envuelven, muere cocida dentro de la bola de calor (soporta
// menos temperatura que ellas). Puro: el enjambre solo le dice cuántas la tocan.

/** Temperatura en la bola sin nadie encima, en °C. */
const REST_HEAT = 35

export function createWasp(cfg, rand = Math.random) {
  return {
    state: 'away',
    wait: cfg.firstSec + rand() * cfg.spreadSec,
    x: cfg.gate[0], y: cfg.gate[1],
    heading: Math.PI / 2,
    heat: REST_HEAT,
    hot: 0, age: 0,
  }
}

function walk(w, tx, ty, speed, dt) {
  const dx = tx - w.x, dy = ty - w.y
  const d = Math.hypot(dx, dy)
  if (d < 0.05) return
  const step = Math.min(d, speed * dt)
  w.x += (dx / d) * step
  w.y += (dy / d) * step
  w.heading = Math.atan2(dy, dx)
}

function leave(w, cfg, rand) {
  w.state = 'away'
  w.wait = cfg.minSec + rand() * cfg.spreadSec
  w.heat = REST_HEAT
  w.hot = 0
}

/**
 * @param {{canEnter:boolean, touching:number}} env
 * @returns los sucesos `'wasp' | 'heatball' | 'waspdown'` de este paso
 */
export function stepWasp(w, dt, cfg, { canEnter, touching }, rand = Math.random, out = []) {
  if (w.state === 'away') {
    w.wait -= dt
    if (w.wait > 0 || !canEnter) return out
    w.state = 'entering'
    w.x = cfg.gate[0]; w.y = cfg.gate[1]
    w.heat = REST_HEAT
    w.hot = 0; w.age = 0
    out.push('wasp')
    return out
  }
  w.age += dt
  if (w.state === 'entering') {
    walk(w, cfg.spot[0], cfg.spot[1], cfg.speed, dt)
    // La dejan llegar: el cierre ocurre ya sobre la cría.
    const there = Math.hypot(w.x - cfg.spot[0], w.y - cfg.spot[1]) < 1.5
    if (touching >= cfg.minBall && there) {
      w.state = 'balled'
      out.push('heatball')
    } else if (w.age > cfg.stayMaxSec) {
      w.state = 'leaving'
    }
  } else if (w.state === 'balled') {
    const goal = REST_HEAT + (cfg.ballHeat - REST_HEAT) * Math.min(1, touching / cfg.ballSize)
    w.heat += (goal - w.heat) * (1 - Math.exp(-cfg.heatRate * dt))
    // Se revuelve dentro de la bola.
    w.heading += Math.sin(w.age * 9) * 3 * dt
    if (w.heat >= cfg.lethal) w.hot += dt
    if (w.hot >= cfg.holdSec) {
      w.state = 'falling'
      out.push('waspdown')
    } else if (touching < cfg.minBall / 2) {
      w.state = 'entering'
    }
  } else if (w.state === 'falling') {
    w.y -= cfg.fallSpeed * dt
    w.heading += 5 * dt
    w.heat += (REST_HEAT - w.heat) * (1 - Math.exp(-dt))
    if (w.y < cfg.gate[1] - 6) leave(w, cfg, rand)
  } else {
    walk(w, cfg.gate[0], cfg.gate[1], cfg.speed * 1.6, dt)
    if (Math.hypot(w.x - cfg.gate[0], w.y - cfg.gate[1]) < 0.2) leave(w, cfg, rand)
  }
  return out
}
