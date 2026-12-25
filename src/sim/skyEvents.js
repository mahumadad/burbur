// Sucesos del cielo de fondo: lluvia de meteoros, supernova lejana y el paso de
// una estrella cercana. Puro: sin three/tone/DOM.
import { TAU } from './orbits.js'

const lerp = (a, b, t) => a + (b - a) * t

export function createSky(cfg, rand = Math.random) {
  const meteors = []
  for (let i = 0; i < cfg.meteorPool; i++) meteors.push({ x: 0, y: 0, z: 0, vx: 0, vz: 0, life: 0, ttl: 1 })
  return {
    meteors,
    nextShower: lerp(cfg.showerMinSec, cfg.showerMaxSec, rand()),
    showerLeft: 0,
    spawnDebt: 0,
    heading: 0,
    // `sx`, `sy`: posición en la bóveda de fondo, en coordenadas de pantalla.
    nova: { active: false, wait: cfg.novaMinSec, age: 0, flash: 0, sx: 0, sy: 0 },
    passage: { active: false, age: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0 },
  }
}

/** La lluvia cae toda en el mismo sentido (`heading`), desde un borde del disco. */
function spawnMeteor(sky, cfg, rand) {
  const m = sky.meteors.find((x) => x.life <= 0)
  if (!m) return
  const h = sky.heading
  const along = 15 + rand() * 40, across = (rand() * 2 - 1) * 65
  const speed = lerp(cfg.meteorSpeedMin, cfg.meteorSpeedMax, rand())
  m.x = -Math.cos(h) * along - Math.sin(h) * across
  m.z = -Math.sin(h) * along + Math.cos(h) * across
  m.y = 6 + rand() * 14
  m.vx = Math.cos(h) * speed
  m.vz = Math.sin(h) * speed
  m.ttl = m.life = lerp(cfg.meteorLifeMin, cfg.meteorLifeMax, rand())
}

/**
 * @param {number} bombard  qué tan seguido caen meteoros (1 = normal)
 * @returns {('meteors'|'supernova')[]}
 */
export function updateSky(sky, cfg, dt, bombard, rand = Math.random) {
  const events = []

  sky.nextShower -= dt * bombard
  if (sky.nextShower <= 0) {
    sky.showerLeft = cfg.showerSec
    sky.heading = rand() * TAU
    sky.nextShower = lerp(cfg.showerMinSec, cfg.showerMaxSec, rand())
    events.push('meteors')
  }
  if (sky.showerLeft > 0) {
    sky.showerLeft -= dt
    sky.spawnDebt += cfg.showerRate * dt
    while (sky.spawnDebt >= 1) { sky.spawnDebt -= 1; spawnMeteor(sky, cfg, rand) }
  }
  for (const m of sky.meteors) {
    if (m.life <= 0) continue
    m.x += m.vx * dt
    m.z += m.vz * dt
    m.life -= dt
  }

  const nova = sky.nova
  nova.wait -= dt
  if (nova.active) {
    nova.age += dt
    if (nova.age >= cfg.novaSec) nova.active = false
  } else if (nova.wait <= 0 && rand() < dt / cfg.novaMeanSec) {
    nova.active = true
    nova.age = 0
    nova.wait = cfg.novaMinSec
    nova.sx = (rand() * 2 - 1) * 0.45
    nova.sy = 0.35 + rand() * 0.4
    events.push('supernova')
  }
  nova.flash = nova.active ? Math.max(0, 1 - nova.age / cfg.novaFlashSec) : 0

  const p = sky.passage
  if (p.active) {
    p.age += dt
    p.x += p.vx * dt
    p.z += p.vz * dt
    if (p.age >= cfg.passageSec) p.active = false
  }
  return events
}

/** Una estrella cruza en línea recta, rozando el borde exterior del sistema. */
export function triggerPassage(sky, rand = Math.random) {
  const a = rand() * TAU
  const p = sky.passage
  const near = 55, half = 90
  const speed = (half * 2) / 5
  p.active = true
  p.age = 0
  p.x = Math.cos(a) * near + Math.sin(a) * half
  p.z = Math.sin(a) * near - Math.cos(a) * half
  p.y = 14
  p.vx = -Math.sin(a) * speed
  p.vz = Math.cos(a) * speed
}
