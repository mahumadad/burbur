// Humo negro de una fuente hidrotermal: cada partícula sale a la temperatura de
// la boca, sube por flotabilidad, se enfría, incorpora agua (se ensancha) y la
// corriente la va arrastrando. Puro: sin three/tone/DOM. Buffers preasignados.

const TAU = Math.PI * 2
const FLOATS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'temp', 'radius', 'age', 'life', 'seed']

export function createPlume(capacity) {
  const plume = { n: capacity, cursor: 0, alive: new Uint8Array(capacity), acc: [] }
  for (const k of FLOATS) plume[k] = new Float32Array(capacity)
  return plume
}

export function aliveCount(plume) {
  let n = 0
  for (let i = 0; i < plume.n; i++) n += plume.alive[i]
  return n
}

/**
 * Suelta una partícula en la boca `src`. Con el buffer lleno pisa la más
 * antigua (el cursor da la vuelta). Devuelve su índice.
 */
export function emitParticle(plume, src, cfg, rand = Math.random) {
  const i = plume.cursor
  plume.cursor = (i + 1) % plume.n
  const a = rand() * TAU, d = Math.sqrt(rand()) * src.r * 0.6
  plume.x[i] = src.x + Math.cos(a) * d
  plume.y[i] = src.y
  plume.z[i] = src.z + Math.sin(a) * d
  plume.vx[i] = 0
  plume.vy[i] = cfg.riseMin + cfg.riseMax * (0.85 + rand() * 0.3)
  plume.vz[i] = 0
  plume.temp[i] = cfg.source
  plume.radius[i] = src.r * (0.35 + rand() * 0.25)
  plume.age[i] = 0
  plume.life[i] = cfg.life * (0.75 + rand() * 0.25)
  plume.seed[i] = rand()
  plume.alive[i] = 1
  return i
}

/**
 * @param {Array<{x,y,z,r,rate}>} sources  bocas activas; `rate` en partículas/s
 * @param {{x:number, z:number}} current   corriente de fondo
 */
export function stepPlume(plume, sources, current, dt, cfg, rand = Math.random) {
  // Las exponenciales hacen que el resultado no dependa del tamaño del paso.
  const cool = Math.exp(-cfg.cool * dt)
  const lift = 1 - Math.exp(-3 * dt)
  const drag = 1 - Math.exp(-cfg.entrain * dt)
  const span = cfg.source - cfg.ambient
  for (let i = 0; i < plume.n; i++) {
    if (!plume.alive[i]) continue
    plume.age[i] += dt
    if (plume.age[i] >= plume.life[i]) { plume.alive[i] = 0; continue }
    plume.temp[i] = cfg.ambient + (plume.temp[i] - cfg.ambient) * cool
    const buoy = Math.max(0, (plume.temp[i] - cfg.ambient) / span)
    plume.vy[i] += (cfg.riseMin + cfg.riseMax * Math.sqrt(buoy) - plume.vy[i]) * lift
    plume.vx[i] += (current.x - plume.vx[i]) * drag
    plume.vz[i] += (current.z - plume.vz[i]) * drag
    // Turbulencia determinista: cada partícula gira con su propia fase, y los
    // remolinos crecen a medida que se aleja de la boca.
    const eddy = cfg.turbulence * Math.min(1, plume.age[i] / 2)
    const phase = plume.age[i] * (1.3 + plume.seed[i] * 1.6) + plume.seed[i] * TAU
    const dx = (plume.vx[i] + Math.cos(phase) * eddy) * dt
    const dz = (plume.vz[i] + Math.sin(phase) * eddy) * dt
    const dy = plume.vy[i] * dt
    plume.x[i] += dx
    plume.y[i] += dy
    plume.z[i] += dz
    plume.radius[i] = Math.min(cfg.maxRadius, plume.radius[i] + cfg.spread * Math.hypot(dx, dy, dz))
  }
  for (let s = 0; s < sources.length; s++) {
    plume.acc[s] = (plume.acc[s] ?? 0) + sources[s].rate * dt
    while (plume.acc[s] >= 1) {
      plume.acc[s] -= 1
      emitParticle(plume, sources[s], cfg, rand)
    }
  }
}
