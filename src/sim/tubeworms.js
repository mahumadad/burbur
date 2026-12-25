// Jardín de gusanos tubícolas gigantes: el penacho rojo se esconde de golpe
// cuando algo pasa cerca (o llega una ola) y vuelve a asomar de a poco.
// Puro: sin three/tone/DOM.

const TAU = Math.PI * 2

export function createGarden(cfg, floorAt, rand = Math.random) {
  const worms = []
  for (const cluster of cfg.clusters) {
    for (let k = 0; k < cluster.count; k++) {
      const a = rand() * TAU, d = Math.sqrt(rand()) * cluster.r
      const x = cluster.x + Math.cos(a) * d, z = cluster.z + Math.sin(a) * d
      worms.push({
        x, y: floorAt(x, z), z,
        len: cfg.lenMin + rand() * (cfg.lenMax - cfg.lenMin),
        leanX: (rand() - 0.5) * 0.5, leanZ: (rand() - 0.5) * 0.5,
        seed: rand(),
        ext: 1,       // 1 = penacho fuera, 0 = dentro del tubo
        hold: 0,      // segundos que le quedan escondido
        pending: -1,  // retardo de la ola que viene (-1 = ninguna)
      })
    }
  }
  return worms
}

export function crownOf(w, out = {}) {
  out.x = w.x + w.leanX * w.len
  out.y = w.y + w.len
  out.z = w.z + w.leanZ * w.len
  return out
}

function startle(w, cfg) {
  const fresh = w.hold <= 0
  w.hold = cfg.holdSec * (0.8 + w.seed * 0.4)
  return fresh
}

/** Programa una ola de retirada que sale de (x, z) a `speed` unidades/s. */
export function waveRetreat(worms, x, z, speed) {
  let n = 0
  for (const w of worms) {
    const delay = Math.hypot(w.x - x, w.z - z) / speed
    if (w.pending < 0 || delay < w.pending) w.pending = delay
    n++
  }
  return n
}

/**
 * @param {Array<{x,y,z,r}>} threats  lo que pasa cerca, con su radio de alarma
 * @returns cuántos se asustaron en este paso
 */
export function stepGarden(worms, dt, threats, cfg) {
  let startled = 0
  for (const w of worms) {
    if (w.pending >= 0) {
      w.pending -= dt
      if (w.pending <= 0) {
        w.pending = -1
        if (startle(w, cfg)) startled++
      }
    }
    for (const t of threats) {
      const dx = w.x + w.leanX * w.len - t.x, dy = w.y + w.len - t.y, dz = w.z + w.leanZ * w.len - t.z
      if (dx * dx + dy * dy + dz * dz < t.r * t.r) {
        if (startle(w, cfg)) startled++
        break
      }
    }
    if (w.hold > 0) {
      w.hold -= dt
      w.ext = Math.max(0, w.ext - cfg.retractRate * dt)
    } else {
      w.ext = Math.min(1, w.ext + cfg.recoverRate * dt)
    }
  }
  return startled
}
