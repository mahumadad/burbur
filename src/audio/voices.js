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
  // musgo: lo que está en el agua suena a gota; lo que camina, a roce menudo
  ['tardigrade', 'bloop'], ['rotifer', 'bloop'], ['springtail', 'rustle'], ['mite', 'rustle'], ['moss', 'bloop'],
  // clínica
  ['doctor', 'tone'], ['eye', 'bloop'], ['serpent', 'rustle'], ['golden', 'shimmer'], ['hall', 'tone'],
])

// Los cazadores de la poza comparten tipo con el zorro, pero no tienen patas.
const FOOTLESS = /estrella|loco/

/** @returns {string|null} la voz, o null si el tipo usa la de siempre */
export function extraVoice(type, name = '') {
  if (type === 'predator' && FOOTLESS.test(name)) return null
  return VOICES.get(type) ?? null
}
