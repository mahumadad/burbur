// Mundo SALAR: un salar del altiplano chileno a 4.000 m, visto en 3/4.
// Definición pura (sin three): configuración, censo, léxico y perfil del
// "día" y del "clima".
import { phaseES, weatherES } from '../../i18n.js'

// `rain` = lluvia visible; `storm` = rayos; `mist` = camanchaca; `whiteout` =
// sal y nieve en suspensión.
const WEATHERS = {
  'despejado': { wind: 0.4, cloud: 0.0, mist: 0.0, whiteout: 0.0, snow: 0.0, rain: 0.0, storm: 0 },
  'viento blanco': { wind: 3.2, cloud: 0.45, mist: 0.0, whiteout: 1.0, snow: 0.25, rain: 0.0, storm: 0 },
  'camanchaca': { wind: 0.7, cloud: 0.6, mist: 1.0, whiteout: 0.0, snow: 0.0, rain: 0.0, storm: 0 },
  'tormenta eléctrica': { wind: 1.8, cloud: 0.95, mist: 0.0, whiteout: 0.0, snow: 0.0, rain: 0.7, storm: 1 },
  'invierno altiplánico': { wind: 1.0, cloud: 0.75, mist: 0.15, whiteout: 0.0, snow: 0.0, rain: 1.0, storm: 0 },
  'nevada': { wind: 0.6, cloud: 0.7, mist: 0.25, whiteout: 0.15, snow: 1.0, rain: 0.0, storm: 0 },
}

export const CONFIG = {
  field: { radius: 29 }, // ningún animal sale de este disco: de ahí sale el encuadre

  // La primera es la de los flamencos. `w`/`p` deforman la orilla.
  lagoons: [
    { x: 0, z: 0, r: 17, w1: 0.09, p1: 0.6, w2: 0.06, p2: 2.1, tint: 'turquesa' },
    { x: -34, z: -24, r: 10, w1: 0.10, p1: 2.4, w2: 0.07, p2: 0.3, tint: 'rojiza' },
    { x: 30, z: -31, r: 8, w1: 0.08, p1: 4.0, w2: 0.08, p2: 1.2, tint: 'turquesa' },
    { x: -29, z: 34, r: 7, w1: 0.09, p1: 1.1, w2: 0.06, p2: 3.6, tint: 'rojiza' },
  ],

  // `rise`: cuánto sube la inundación por segundo en los climas que llueven.
  water: {
    rise: { 'tormenta eléctrica': 1 / 80, 'invierno altiplánico': 1 / 22 },
    fallSec: 60, mirrorAt: 0.55, spreadWet: 1.1, spreadDry: 0.92, spreadSpeed: 0.006,
  },

  crust: {
    radius: 78, spacing: 6.4, jitter: 0.46, dryRate: 0.1, eraseRate: 0.28,
    ridge: {
      step: 1.1, wander: 0.35, cutShare: 0.15, crystalShare: 0.24,
      minHeight: 0.07, maxHeight: 0.43, minWidth: 0.16, maxWidth: 0.62,
    },
  },

  flock: {
    count: 18,
    height: 6.2,          // de la pata a la cabeza en alto
    groupRadius: 9.9, loose: 0.95, roam: [0.15, 0.35], lookCycle: 14, lookShare: 0.27,       // cuán holgado camina el grupo
    separation: 5.2,
    shoreMargin: 1.6,
    walkSpeed: 0.7,
    anchorSpeed: 0.55,
    marchFirst: 14,       // la primera marcha llega pronto
    marchEvery: 55,
    marchCooldown: 35,
    marchSync: 0.86,      // orden del enjambre que arma la marcha sola
    marchSec: 14,
    marchSpeed: 1.5,
    marchCols: 6,
    rowGap: 3.2,
    headSwing: 0.9,
    flightSec: 11,
    flightHeight: 12,
    flightRadius: 13, flightTrail: 2.8, flightLanes: 7, flightLayers: 6,
    flightTurn: 0.55,     // rad/s del círculo en vuelo
    flySpeed: 13,
    climbRate: 5.5,
  },

  fauna: {
    vicunas: {
      count: 6, herdRadius: 5, walkSpeed: 0.9, fleeSpeed: 6, calmSec: 9,
      pastures: [[24, -6], [23, 10], [-6, -26], [-4, 26]],
      moveMin: 25, moveMax: 45,
    },
    fox: {
      den: [-25.5, 10.5], restSec: 11, stalkMax: 22, stalkSpeed: 1.7, pounceDist: 4.5,
      rushSpeed: 9, pounceMax: 1.4, catchChance: 0.5, flamingoShare: 0.35,
    },
    // La vizcacha salta entre las rocas del roquerío.
    vizcacha: { rocks: [[-25.5, 2], [-26.5, -3.5], [-23.5, -8]], respawnSec: 16, hideSec: 7, sitMin: 5, sitMax: 14 },
    suri: { radius: 27.5, walkSpeed: 1.2, runSpeed: 7.5 },
    gulls: { count: 5 },
  },

  geysers: {
    spots: [[15, -21], [20.5, -16], [9.5, -25]],
    capacity: 520, rate: 46, idleRate: 3, burstSec: 7, every: 9, spread: 7,
    offDawnRate: 0, rise: 6.5, life: 3.2,
  },

  storm: { minSec: 2.5, spreadSec: 5, boltSec: 0.35 },
  pulse: { sec: 2.8 },
  // Segundos mínimos entre dos avisos del mismo tipo.
  cadence: { takeoff: 12, landing: 12, march: 30, catch: 12, miss: 12, geyser: 45, mirror: 90 },

  weathers: WEATHERS,

  // La "estación": el verano altiplánico es el de las lluvias.
  seasons: { wet: { label: 'estación húmeda', wet: true }, dry: { label: 'estación seca', wet: false }, wetFrom: 0.22, wetTo: 0.55 },

  // Altura del sol en cada fase (−1 medianoche, 1 cenit), vapor del alba y arrebol.
  sun: [
    { el: -0.85, dawn: 0, dusk: 0 }, { el: -0.6, dawn: 0.3, dusk: 0 }, { el: -0.05, dawn: 1, dusk: 0 },
    { el: 0.18, dawn: 0.85, dusk: 0 }, { el: 0.5, dawn: 0.25, dusk: 0 }, { el: 0.8, dawn: 0, dusk: 0 },
    { el: 1.0, dawn: 0, dusk: 0 }, { el: 0.85, dawn: 0, dusk: 0 }, { el: 0.55, dawn: 0, dusk: 0.15 },
    { el: 0.12, dawn: 0, dusk: 1 }, { el: -0.2, dawn: 0, dusk: 0.7 }, { el: -0.6, dawn: 0, dusk: 0 },
  ],

  stage: {
    camera: { orbR: 60, theta: Math.PI / 2, phi: 1.1, target: [0, 0, 0] },
    orbit: { minDist: 25, maxDist: 150, minPolar: 0.65, maxPolar: 1.3 },
    breathe: { baseY: 0, ampY: 0.5 },
    fog: { color: 0x000000, density: 0.0008 },
    background: 0x000000,
  },
}

/** Clase de cada slot: 0–9 flamencos, 10–13 vicuñas, 14 el zorro, 15–17 gaviotas. */
export const slotClass = (i) => (i < 10 ? 'flamingo' : i < 14 ? 'vicuna' : i < 15 ? 'predator' : 'bird')

const named = (type, names) => names.map((name) => ({ name, type }))

export const CENSUS = [
  ...named('flamingo', [
    'parina Chaxa', 'parina Miscanti', 'parina Tara', 'parina Pujsa', 'parina Surire', 'parina Tebinquiche',
    'parina Ascotán', 'parina Carcote', 'parina Coposa', 'parina Huasco', 'parina Lejía', 'parina Loyoques',
  ]),
  ...named('vicuna', ['vicuña Wayra', 'vicuña Killa', 'vicuña Sumaj', 'vicuña Illari', 'vicuña Nina', 'vicuña Urpi']),
  ...named('predator', ['zorro Atoq', 'zorro Kunturi', 'zorro Amaru']),
  ...named('bird', ['gaviota Lirima', 'gaviota Isluga', 'gaviota Parinacota', 'gaviota Chungará', 'gaviota Miñiques']),
  // El paisaje y lo que no ocupa slot habla desde el censo.
  ...[
    'la costra de sal', 'la laguna turquesa', 'la laguna rojiza', 'los géiseres', 'el volcán nevado',
    'la paja brava', 'la llareta', 'la vizcacha del roquerío', 'el suri', 'el viento de la puna',
  ].map((name) => ({ name, type: 'salar', static: true })),
]

const say = (l, s) => ({ l, s })
const ACTIONS = {
  flamingo: [
    say('filtra el barro con el pico al revés', 'filtra'),
    say('se queda en una pata sobre el agua helada', 'descansa en una pata'),
    say('remueve el fondo pisando en el sitio', 'remueve el fondo'),
    say('levanta el cuello y mira la orilla', 'mira la orilla'),
    say('abre las alas y muestra las puntas negras', 'abre las alas'),
  ],
  vicuna: [
    say('arranca un bocado de pasto duro', 'pasta'),
    say('para las orejas y olfatea el aire', 'vigila'),
    say('silba para avisar al grupo', 'silba'),
    say('camina despacio sobre la costra', 'camina'),
    say('se echa a rumiar al reparo', 'rumia'),
  ],
  predator: [
    say('pega el vientre al suelo y espera', 'espera agazapado'),
    say('olfatea un rastro entre las rocas', 'olfatea'),
    say('trota bordeando la laguna', 'ronda la orilla'),
    say('sacude la cola espesa', 'sacude la cola'),
  ],
  bird: [
    say('planea sobre la laguna', 'planea'),
    say('lanza un grito áspero', 'grita'),
    say('se posa un momento en el agua', 'se posa'),
    say('da una vuelta amplia sobre la sal', 'da la vuelta'),
  ],
  salar: [
    say('aguanta el sol y la helada', 'aguanta'),
    say('sigue ahí, igual que hace mil años', 'sigue ahí'),
    say('brilla a lo lejos', 'brilla'),
  ],
  'la costra de sal': [
    say('cruje al enfriarse', 'cruje'),
    say('levanta un poco más sus bordes', 'se agrieta'),
  ],
  'la laguna turquesa': [say('copia el cielo sin una sola arruga', 'refleja el cielo')],
  'la laguna rojiza': [say('se tiñe con sus microalgas', 'se enrojece')],
  'los géiseres': [say('borbotean bajo la costra', 'borbotean')],
  'el volcán nevado': [say('suelta un hilo de humo desde la cumbre', 'humea')],
  'la paja brava': [say('se peina toda hacia el mismo lado', 'se mece')],
  'la llareta': [say('crece un milímetro más', 'crece')],
  'la vizcacha del roquerío': [say('toma sol entre las piedras', 'toma sol')],
  'el suri': [say('cruza la pampa a grandes zancadas', 'corre')],
  'el viento de la puna': [say('arrastra sal por el suelo', 'sopla')],
}

const AMBIENT = [
  say('Un cristal de sal se quiebra en la costra', 'cruje la sal'),
  say('Una burbuja sube desde el fondo de la laguna', 'sube una burbuja'),
  say('El silencio de la puna zumba en los oídos', 'silencio de altura'),
  say('El agua salobre lame la orilla', 'lame la orilla'),
  say('Una ráfaga fría baja de los volcanes', 'baja el viento'),
]

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pick = (arr, rand) => arr[(rand() * arr.length) | 0]
const line = (log, short) => ({ log, short })

export const LEXICON = {
  actions: ACTIONS,
  ambient: AMBIENT,
  fallbackType: 'salar',
  place: 'el salar',
  moment: (ctx) => line(`A 4.000 metros, ${weatherES(ctx.weather)} sobre el salar.`, 'puna abierta'),
  overview: (ctx) => line(`El salar sigue su día: ${phaseES(ctx.phase)}, con ${weatherES(ctx.weather)}.`, 'panorama'),
  shift: (ctx) => line(`Cambia la luz de la puna: ${phaseES(ctx.phase)}, con ${weatherES(ctx.weather)}.`, `hora · ${phaseES(ctx.phase)}`),
  conflict: (ctx, ev, rand) => {
    const a = pick(ACTIONS[ev.agentType] || ACTIONS.salar, rand)
    return line(`Algo se mueve en la orilla; ${ev.agent} ${a.l}.`, `${ev.agent} ${a.s}`)
  },
  byKind: {
    takeoff: () => line('La bandada de flamencos levanta vuelo de golpe.', 'despegue en bandada'),
    landing: () => line('Los flamencos bajan en círculos y vuelven a la laguna.', 'regresa la bandada'),
    march: () => line('Los flamencos forman filas con el cuello en alto: empieza la marcha nupcial.', 'marcha nupcial'),
    catch: (ctx, ev) => line(`${cap(ev.agent || 'el zorro')} salta sobre las rocas y atrapa una vizcacha.`, 'el zorro caza'),
    miss: (ctx, ev) => (ev.target === 'flamingo'
      ? line(`${cap(ev.agent || 'el zorro')} se lanza sobre un flamenco y no alcanza más que la orilla.`, 'el zorro falla')
      : line(`${cap(ev.agent || 'el zorro')} salta tarde: la vizcacha ya está en su grieta.`, 'el zorro falla')),
    geyser: () => line('Un géiser revienta y el vapor sube en el aire helado.', 'géiser'),
    mirror: () => line('El agua cubre la costra y el salar entero se vuelve espejo.', 'salar espejo'),
  },
}

const PHASES = [
  'noche helada', 'madrugada', 'alba', 'salida del sol',
  'mañana', 'media mañana', 'mediodía', 'sol de la tarde',
  'tarde ventosa', 'atardecer', 'crepúsculo', 'noche estrellada',
]

const day = (act, temp, light, gain) => ({ act, temp, light, gain })
const PHASE_DATA = [
  day(0.25, -12, [0.30, 0.38, 0.70], 0.70), // noche helada
  day(0.30, -13, [0.34, 0.40, 0.72], 0.72), // madrugada (lo más frío)
  day(0.75, -10, [0.90, 0.62, 0.66], 0.90), // alba
  day(0.85, -5, [1.00, 0.76, 0.55], 1.08),
  day(0.80, 3, [1.00, 0.92, 0.78], 1.20),
  day(0.66, 10, [1.00, 0.98, 0.92], 1.30),
  day(0.55, 15, [1.00, 1.00, 0.98], 1.32), // mediodía
  day(0.55, 14, [1.00, 0.97, 0.90], 1.28),
  day(0.66, 8, [1.00, 0.88, 0.72], 1.18),
  day(0.80, 2, [1.00, 0.60, 0.40], 1.00), // atardecer
  day(0.55, -5, [0.66, 0.46, 0.72], 0.82),
  day(0.30, -10, [0.34, 0.40, 0.74], 0.72),
]

// `rain` alimenta los truenos del host: solo pasa de 0,3 cuando de verdad llueve.
const sky = (act, tension, temp, rain, fog) => ({ act, tension, temp, rain, fog })
const WEATHER_DATA = {
  'despejado': sky(1.00, 0.05, 0, 0.00, 0.02),
  'viento blanco': sky(0.55, 0.55, -2, 0.10, 0.55),
  'camanchaca': sky(0.75, 0.20, -1, 0.02, 0.75),
  'tormenta eléctrica': sky(0.70, 0.65, -1, 0.70, 0.25),
  'invierno altiplánico': sky(0.85, 0.30, 0, 0.90, 0.35),
  'nevada': sky(0.55, 0.35, -2, 0.15, 0.50),
}

export const PROFILE = {
  phases: PHASES, phaseData: PHASE_DATA,
  weathers: Object.keys(WEATHER_DATA), weatherData: WEATHER_DATA,
  // Verano altiplánico apenas más tibio: la amplitud la pone la hora.
  seasonTemp: { mid: 2.5, amp: 2.5, peak: 0.35 },
}
