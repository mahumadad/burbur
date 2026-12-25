// Voz sintética de los tipos que solo existen en los mundos nuevos (y en la
// poza). Puro: el motor decide cómo suena cada voz; esto solo dice cuál toca.
const VOICES = new Map([
  // cosmos
  ['planet', 'tone'], ['moon', 'tone'], ['comet', 'shimmer'], ['asteroid', 'tick'],
  // agua
  ['fish', 'bloop'], ['octopus', 'bloop'], ['crab', 'tick'], ['shrimp', 'tick'],
  // salar
  ['flamingo', 'honk'], ['bird', 'chirp'], ['vicuna', 'step'], ['predator', 'step'],
  // colmena
  ['queen', 'buzz'], ['forager', 'buzz'], ['nurse', 'buzz'], ['drone', 'buzz'],
])

/** @returns {string|null} la voz, o null si el tipo usa la de siempre */
export function extraVoice(type) { return VOICES.get(type) ?? null }
