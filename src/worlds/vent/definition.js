// Mundo FUMAROLA: una fuente hidrotermal de la dorsal de Chile, a 2.500 m.
// Definición pura (sin three): configuración, censo, léxico y perfil del
// "pulso" y de la "corriente".
import { phaseES, weatherES } from '../../i18n.js'

const PHI = 1.36 // inclinación de la cámara: apenas por encima del fondo

export const CONFIG = {
  floorY: -14,
  field: { radius: 16 }, // nada animado sale de este disco: de ahí sale el encuadre

  // La primera es la protagonista. `rubble` es la altura del suelo a su alrededor.
  chimneys: [
    { x: 0, z: 0, baseR: 4.2, mouthR: 1.15, minH: 8, maxH: [22, 25], start: 18, grow: 1, vigor: 1, rubble: 2.2 },
    { x: -10, z: 4.5, baseR: 2.6, mouthR: 0.75, minH: 4, maxH: [13, 15], start: 11, grow: 0.6, vigor: 0.42, rubble: 0.6 },
    { x: 8.5, z: -8, baseR: 2.3, mouthR: 0.65, minH: 4, maxH: [11, 13], start: 8, grow: 0.5, vigor: 0.36, rubble: 0.6 },
  ],
  grow: 0.07,            // unidades de altura por segundo con flujo 1
  collapseSec: 2.6,
  debrisPerCollapse: 46,
  debrisCapacity: 140,
  debrisLife: 14,
  gravity: 7,            // caída bajo el agua

  plume: {
    capacity: 900, rate: 24, ambient: 2, source: 350, cool: 0.42,
    riseMin: 0.45, riseMax: 5, entrain: 0.22, turbulence: 0.75,
    spread: 0.11, maxRadius: 2.8, life: 11,
  },

  worms: {
    clusters: [
      { x: 6.2, z: 4.2, r: 2.8, count: 26 },
      { x: -4.8, z: -6, r: 2.4, count: 18 },
      { x: -2.6, z: 8, r: 2.1, count: 14 },
    ],
    lenMin: 1.8, lenMax: 4.2,
    retractRate: 6, recoverRate: 0.25, holdSec: 2.4,
    waveSpeed: 24, fishScare: 2.3, octopusScare: 3.2,
  },

  life: {
    fleeReach: 4,
    // Donde se posa el pulpo entre paseo y paseo.
    perches: [[12, 7.5], [-11.5, -2.5], [2, -12], [-8, 11], [12.5, -1]],
  },

  fall: {
    height: 26,
    food: { sink: 1.7, feedSec: 35, minSec: 120, spreadSec: 300 },
    whale: { sink: 1.1, feedSec: 90, minSec: 420, spreadSec: 900 },
  },

  beat: { sec: 2.6 },
  quake: { sec: 3.5, jitterSec: 10, breakAt: 0.8 },
  // Segundos mínimos entre dos avisos del mismo tipo.
  cadence: { collapse: 8, quake: 25, wave: 14, whalefall: 60, foodfall: 40 },

  // La corriente de fondo: arrastre, nieve marina y espesor del humo.
  weathers: {
    'calma': { current: 0.25, snow: 0.6, smoke: 1.0 },
    'corriente': { current: 2.3, snow: 0.8, smoke: 1.0 },
    'nevada marina': { current: 0.5, snow: 1.9, smoke: 0.9 },
    'pluma densa': { current: 0.8, snow: 0.5, smoke: 1.9 },
    'temblor': { current: 0.9, snow: 1.0, smoke: 1.35 },
  },

  // La "estación" es la edad de la fuente. `mat` = vigor del tapete de bacterias.
  ages: [
    { label: 'fuente naciente', flow: 1.25, mat: 0.55 },
    { label: 'chimeneas jóvenes', flow: 1.15, mat: 0.8 },
    { label: 'comunidad madura', flow: 1.0, mat: 1.0 },
    { label: 'fuente en declive', flow: 0.65, mat: 0.7 },
  ],

  // `reach` es cuánto del semiancho puede ocupar el campo antes del lente.
  fit: { minDist: 37, reach: 0.66, tanHalfFov: Math.tan((93.2 / 2) * Math.PI / 180) },

  stage: {
    camera: { orbR: 37, theta: Math.PI / 2, phi: PHI, target: [0, -2, 0] },
    orbit: { minDist: 20, maxDist: 110, minPolar: 0.95, maxPolar: 1.5 },
    breathe: { baseY: -2, ampY: 0.6 },
    fog: { color: 0x000000, density: 0.0015 },
    background: 0x010104,
  },
}

/** Distancia de cámara para que el campo entero quepa en ese formato. */
export function fitDistance(aspect) {
  const { minDist, reach, tanHalfFov } = CONFIG.fit
  const R = CONFIG.field.radius
  // La cámara gira: en una pantalla angosta manda el ancho del disco, visto
  // desde fuera de él.
  const side = R / (tanHalfFov * aspect * reach)
  return Math.max(minDist, Math.hypot(R, side))
}

/** Clase de cada slot: 0 pulpo, 1–6 cangrejos yeti, 7–12 camarones, 13–17 peces. */
export const slotClass = (i) => (i < 1 ? 'octopus' : i < 7 ? 'crab' : i < 13 ? 'shrimp' : 'fish')

const named = (type, names) => names.map((name) => ({ name, type }))

export const CENSUS = [
  ...named('octopus', ['pulpo Nácar', 'pulpo Fantasma', 'pulpo Velo']),
  ...named('crab', [
    'yeti Pelusa', 'yeti Tenaza', 'yeti Hollín', 'yeti Azufre',
    'yeti Ovillo', 'yeti Brasa', 'yeti Lanudo', 'yeti Piñén',
  ]),
  ...named('shrimp', [
    'camarón Chispa', 'camarón Ascua', 'camarón Pirita', 'camarón Vaho',
    'camarón Mica', 'camarón Centella', 'camarón Sílice', 'camarón Rescoldo',
  ]),
  ...named('fish', [
    'pez Brumo', 'pez Sombra', 'pez Lastre', 'pez Congrio',
    'pez Cirio', 'pez Umbral', 'pez Silencio',
  ]),
  // El paisaje no ocupa slot: habla desde el censo.
  ...[
    'las chimeneas', 'el jardín de gusanos', 'el almejar', 'el tapete de bacterias',
    'la grieta caliente', 'la dorsal', 'el humo negro', 'la nieve marina',
  ].map((name) => ({ name, type: 'vent', static: true })),
]

const say = (l, s) => ({ l, s })
const ACTIONS = {
  crab: [
    say('agita las pinzas sobre el agua tibia', 'agita las pinzas'),
    say('cultiva bacterias en los pelos de sus brazos', 'cultiva sus brazos'),
    say('avanza de lado entre las rocas', 'camina de lado'),
    say('se amontona cerca del calor sin quemarse', 'busca calor'),
    say('empuja a un vecino por el mejor puesto', 'defiende su puesto'),
  ],
  shrimp: [
    say('ronda el borde del chorro hirviente', 'ronda el chorro'),
    say('mueve las antenas en la oscuridad', 'tantea'),
    say('da un coletazo y retrocede', 'da un coletazo'),
    say('percibe el brillo del calor con la espalda', 'sigue el brillo'),
  ],
  fish: [
    say('ondula despacio sobre el jardín', 'ondula'),
    say('husmea entre las almejas', 'husmea'),
    say('flota quieto junto a la corriente tibia', 'flota'),
    say('da una vuelta larga alrededor de la fuente', 'da la vuelta'),
  ],
  octopus: [
    say('despliega los brazos sobre una roca', 'despliega los brazos'),
    say('palidece todavía más y se queda quieto', 'se queda quieto'),
    say('se impulsa con un chorro lento', 'se impulsa'),
    say('mete un brazo en una grieta', 'explora una grieta'),
  ],
  vent: [
    say('aguanta en la oscuridad', 'aguanta'),
    say('brilla apenas junto al calor', 'brilla apenas'),
    say('sigue ahí sin ver nunca el sol', 'sigue ahí'),
  ],
  'las chimeneas': [
    say('precipitan una capa más de sulfuro', 'precipitan sulfuro'),
    say('crujen al ganar altura', 'crujen'),
  ],
  'el jardín de gusanos': [
    say('asoma sus penachos rojos', 'asoma'),
    say('atrapa azufre para sus huéspedes', 'respira azufre'),
  ],
  'el almejar': [say('abre las valvas sobre una filtración', 'se abre')],
  'el tapete de bacterias': [say('convierte el azufre en comida para todos', 'fabrica comida')],
  'la grieta caliente': [say('deja escapar un hilo de agua que tiembla', 'rezuma')],
  'la dorsal': [say('separa dos placas un cabello más', 'se abre')],
  'el humo negro': [say('se ensancha y se pierde corriente abajo', 'deriva')],
  'la nieve marina': [say('baja desde un mundo con luz', 'cae')],
}

const AMBIENT = [
  say('Un mineral se congela en el agua fría y cae', 'cae un mineral'),
  say('Una burbuja de gas revienta en la roca', 'revienta una burbuja'),
  say('Un destello azul parpadea lejos de la fuente', 'destello azul'),
  say('El agua hirviente silba en una grieta', 'silba una grieta'),
  say('Algo crepita dentro de la chimenea', 'crepita'),
]

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pick = (arr, rand) => arr[(rand() * arr.length) | 0]
const line = (log, short) => ({ log, short })

export const LEXICON = {
  actions: ACTIONS,
  ambient: AMBIENT,
  fallbackType: 'vent',
  place: 'la fuente',
  moment: (ctx) => line(`Corriente de fondo: ${weatherES(ctx.weather)}. A 2.500 metros solo alumbra el agua hirviente.`, 'oscuridad total'),
  overview: (ctx) => line(`La fuente sigue latiendo: ${phaseES(ctx.phase)}, con ${weatherES(ctx.weather)}.`, 'panorama'),
  shift: (ctx) => line(`Cambia el pulso de la fuente: ${phaseES(ctx.phase)}, con ${weatherES(ctx.weather)}.`, `pulso · ${phaseES(ctx.phase)}`),
  conflict: (ctx, ev, rand) => {
    const a = pick(ACTIONS[ev.agentType] || ACTIONS.vent, rand)
    return line(`El calor sube de golpe; ${ev.agent} ${a.l}.`, `${ev.agent} ${a.s}`)
  },
  byKind: {
    collapse: () => line('Una chimenea no aguanta su altura: se derrumba y empieza a crecer otra vez.', 'colapso'),
    quake: () => line('La dorsal tiembla y el fondo entero se sacude.', 'temblor'),
    wave: () => line('Los penachos rojos se esconden en ola, tubo por tubo.', 'retirada de penachos'),
    whalefall: () => line('Desde la oscuridad baja el cuerpo de una ballena. Habrá comida para mucho tiempo.', 'caída de ballena'),
    foodfall: () => line('Cae un bocado raro desde arriba y los yetis se ponen en camino.', 'cae alimento'),
  },
}

// El "día" es el pulso de la fuente (a 2.500 m no hay sol).
const PHASES = [
  'boca en calma', 'primer latido', 'presión en alza', 'primer hervor',
  'chorro', 'chorro pleno', 'derrame', 'reflujo',
  'enfriamiento', 'goteo mineral', 'silencio tibio', 'víspera del latido',
]

const day = (act, temp, light, gain) => ({ act, temp, light, gain })
const PHASE_DATA = [
  day(0.40, -12, [1.0, 0.42, 0.24], 0.82), // boca en calma
  day(0.52, -7, [1.0, 0.46, 0.26], 0.92),
  day(0.66, -2, [1.0, 0.52, 0.28], 1.05),
  day(0.80, 3, [1.0, 0.58, 0.30], 1.18),
  day(0.90, 8, [1.0, 0.66, 0.36], 1.30),
  day(0.95, 11, [1.0, 0.72, 0.42], 1.38), // chorro pleno
  day(0.82, 7, [1.0, 0.62, 0.34], 1.22),
  day(0.66, 1, [1.0, 0.52, 0.30], 1.06),
  day(0.52, -5, [0.95, 0.44, 0.30], 0.94),
  day(0.44, -9, [0.88, 0.40, 0.32], 0.86),
  day(0.34, -13, [0.80, 0.36, 0.34], 0.78), // silencio tibio
  day(0.42, -10, [0.94, 0.40, 0.28], 0.84),
]

// `rain` = nieve marina; `fog` = humo en suspensión.
const sea = (act, tension, temp, rain, fog) => ({ act, tension, temp, rain, fog })
const WEATHER_DATA = {
  'calma': sea(1.00, 0.05, 0, 0.20, 0.05),
  'corriente': sea(1.08, 0.18, -4, 0.30, 0.05),
  'nevada marina': sea(1.12, 0.10, -2, 0.90, 0.10),
  'pluma densa': sea(0.92, 0.35, 8, 0.15, 0.50),
  'temblor': sea(0.75, 0.75, 5, 0.40, 0.30),
}

export const PROFILE = {
  phases: PHASES, phaseData: PHASE_DATA,
  weathers: Object.keys(WEATHER_DATA), weatherData: WEATHER_DATA,
  // La temperatura que muestra el HUD es la del agua en la boca (~350 °C): una
  // fuente madura se va enfriando.
  seasonTemp: { mid: 350, amp: 14, peak: 0.45 },
}
