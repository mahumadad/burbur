// Lo que le pasa al sonido cuando hay algo demasiado pesado en la sala. Puro (sin Tone):
// `w` va de 0 (nada) a 1 (encima). engine.js lo aplica a toda la mezcla.

/** Cuánto queda de la mezcla limpia y cuánto de la turbia, y cómo se deforma. */
export function warp(w) {
  const k = Math.min(1, Math.max(0, w || 0))
  return {
    dry: 1 - 0.78 * k, wet: 0.72 * k,
    cutoff: 2600 * (520 / 2600) ** k, // Hz: por encima de eso ya no pasa nada
    detune: k ? -500 * k : 0, // cents: una cuarta más abajo
    stretch: 1 + 0.55 * k, // el tiempo se arrastra
  }
}

/** La misma frase del ícaro, cantada con ese peso encima: más lenta y más grave. */
export function drag({ notes, span }, w) {
  const { stretch, detune } = warp(w), down = 2 ** (detune / 1200)
  return {
    span: span * stretch,
    notes: notes.map((n) => ({ ...n, at: n.at * stretch, len: n.len * stretch, ...(n.hz ? { hz: n.hz * down } : {}) })),
  }
}
