// Géiseres del salar: estallan con el frío del alba y sueltan vapor que el
// viento se lleva. Puro: sin three/tone/DOM. Las partículas viven en arreglos
// preasignados que el render lee tal cual.

export function createGeysers(cfg, rand = Math.random) {
  const n = cfg.capacity
  const f = () => new Float32Array(n)
  return {
    capacity: n, next: 0,
    x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), age: f(), life: f(),
    spout: new Uint8Array(n),
    // Escalonados: el primero revienta casi al llegar.
    spouts: cfg.spots.map(([x, z], i) => ({ x, z, wait: 1.5 + i * 3 + rand(), left: 0, power: 0, acc: 0 })),
  }
}

function emit(g, cfg, at, s, power, rand) {
  const i = g.next
  g.next = (g.next + 1) % g.capacity
  const a = rand() * Math.PI * 2, r = rand() * 0.5
  g.x[i] = s.x + Math.cos(a) * r
  g.z[i] = s.z + Math.sin(a) * r
  g.y[i] = 0.3
  g.vx[i] = Math.cos(a) * rand() * 0.8
  g.vz[i] = Math.sin(a) * rand() * 0.8
  g.vy[i] = cfg.rise * (0.35 + 0.4 * rand() + 0.65 * power)
  g.age[i] = 0
  g.life[i] = cfg.life * (0.6 + 0.6 * rand())
  g.spout[i] = at
}

/**
 * @param {{dawn:number, windX:number, windZ:number}} env
 * @returns {number} cuántos géiseres reventaron en este paso
 */
export function stepGeysers(g, cfg, dt, env, rand = Math.random) {
  const { dawn, windX, windZ } = env
  for (let i = 0; i < g.capacity; i++) {
    if (g.age[i] >= g.life[i]) continue
    g.age[i] += dt
    const t = Math.min(1, g.age[i] / g.life[i])
    g.x[i] += (g.vx[i] + windX * (0.2 + t)) * dt
    g.z[i] += (g.vz[i] + windZ * (0.2 + t)) * dt
    g.y[i] += g.vy[i] * (1 - 0.75 * t) * dt
  }
  let started = 0
  for (let k = 0; k < g.spouts.length; k++) {
    const s = g.spouts[k]
    s.left = Math.max(0, s.left - dt)
    s.wait -= dawn > 0.5 ? dt : dt * cfg.offDawnRate
    if (s.wait <= 0) {
      s.left = cfg.burstSec
      s.wait = cfg.every + rand() * cfg.spread
      started++
    }
    // Arranca de golpe y se apaga de a poco.
    s.power = s.left > 0 ? Math.min(1, (cfg.burstSec - s.left) / 0.5 + 0.2) * Math.min(1, s.left / 2) : 0
    s.acc += (cfg.rate * s.power + cfg.idleRate * dawn) * dt
    while (s.acc >= 1) {
      s.acc -= 1
      emit(g, cfg, k, s, s.power, rand)
    }
  }
  return started
}
