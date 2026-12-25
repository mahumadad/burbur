// El esporangio del helecho, una catapulta que funciona con agua. Al SECARSE, el
// anillo pierde agua y se dobla hacia atrás; cuando el agua que queda ya no
// aguanta la tensión, se corta y el anillo se suelta de golpe. Mojado no dispara
// nunca: solo vuelve a cargarse. Puro: sin three/tone/DOM.

/** @param {number} water 0..1  @param {number} seed 0..1, cuánto aguanta antes de soltarse */
export function createSporangium(water, seed) {
  return { water, seed, armed: water > 0.75, bend: 0, snap: 0 }
}

/**
 * @param {number} air  humedad del aire, 0..1
 * @returns {boolean} true en el momento del disparo
 */
export function stepSporangium(s, cfg, dt, air) {
  const before = s.water
  s.water += (air - s.water) * (1 - Math.exp(-dt / (air > s.water ? cfg.wetSec : cfg.drySec)))
  s.snap = Math.max(0, s.snap - dt * 1.6)
  if (s.water >= cfg.wetAt) s.armed = true
  const limit = cfg.fireAt[0] + s.seed * (cfg.fireAt[1] - cfg.fireAt[0])
  if (s.armed && s.water < before && s.water <= limit) {
    s.armed = false
    s.bend = 0
    s.snap = 1
    return true
  }
  // La tensión solo se acumula perdiendo agua.
  s.bend = s.armed ? Math.min(1, Math.max(0, (0.95 - s.water) / (0.95 - limit))) : 0
  return false
}
