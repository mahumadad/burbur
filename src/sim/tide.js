// Nivel de marea de la POZA. Puro: sin three/tone/DOM.
// El reloj del mundo son 12 fases = un día solar; la marea es SEMIDIURNA, así
// que da DOS vueltas en ese día (dos pleamares y dos bajamares), igual que en la
// costa chilena. Ver docs/superpowers/specs/2026-08-13-mundo-poza-marea-design.md §2.1.

// Fases por ciclo de marea: 12 fases / 2 ciclos = 6.
const PHASES_PER_CYCLE = 6

/**
 * Sumersión de la poza en la fase dada.
 * @param {number} phaseIndex  fase 0-based del ecosistema (0..11)
 * @param {number} [phaseT]    0..1 dentro de la fase
 * @returns {number} 0 = bajamar (poza aislada) … 1 = pleamar (sumergida)
 */
export function tideLevel(phaseIndex, phaseT = 0) {
  const x = phaseIndex + phaseT
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / PHASES_PER_CYCLE)
}

// El brillo del perfil de la poza nunca baja de 0.55; bajo este valor caen las
// fases nocturnas completas (bajamar nocturna, vaciante nocturna y madrugada).
const NIGHT_GAIN = 0.72

/** ¿Está oscuro como para ver destellar la noctiluca? */
export function isNight(gain) {
  return gain < NIGHT_GAIN
}

/** Golpe de oleaje que provoca sacudir la poza. */
export function scareImpulse(strength) {
  return Math.min(1.6, 0.9 + strength * 0.6)
}

/** El golpe se apaga solo: a los 3 s queda un 5 %. */
export function decayImpulse(impulse, dt) {
  const next = impulse * Math.exp(-dt)
  return next < 0.01 ? 0 : next
}

/** Agitación de la superficie: el oleaje del clima más el golpe propio. */
export function surfaceAgitation(rain, impulse) {
  return Math.min(1.6, rain * 0.8 + impulse)
}

/** Destellos por segundo de cada mota de plancton: raros en calma; un golpe los enciende. */
export function noctilucaRate(night, impulse) {
  return night ? 0.036 + impulse * 0.45 : 0
}

/** Luz (0–1) para mallas sin iluminación propia, como el cochayuyo. */
export function ambientLight(gain) {
  const day = Math.max(0, Math.min(1, (gain - 0.6) / 0.6))
  return 0.22 + 0.78 * day
}
