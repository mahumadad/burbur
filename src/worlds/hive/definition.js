// Mundo COLMENA: el interior de una colmena, un panal vertical a contraluz.
// Definición pura (sin three): configuración, censo, léxico y perfil de la hora
// del día y del clima de afuera.
import { phaseES, weatherES } from '../../i18n.js'

export const CONFIG = {
  comb: { size: 1.15, rx: 27, ry: 20, top: 17, power: 2.4 },
  entrance: { x: 0, y: -21 },          // la piquera
  // El nido es ovalado: la reina no pasa de ese ancho ni de esa altura.
  brood: { q: -1, r: 2, rings: 4, pollenRings: 6, halfWidth: 6.5, top: 9 },
  workers: 150,
  // Cuántos obreros de fondo cumplen cada papel (el resto camina).
  crews: { court: 9, followers: 6, thermo: 40, ball: 28, swarm: 90 },

  timing: { eggSec: 20, larvaSec: 50, sealedSec: 60, ripenSec: 14, capSec: 20 },
  queen: { speed: 2.6, laySec: 1.5, clear: 5.2 },
  stores: { eatSec: 6, load: 0.6 },
  dance: { at: [4, -8], clear: 7, cycles: 4, firstSec: 1.5, restSec: 8, nearMeters: 500, farMeters: 3600 },
  flight: { speed: 11, height: 5 },
  thermo: { target: 35, leak: 0.03, metabolic: 0.05, shiverHeat: 1.8, fanCool: 1.1, kp: 0.35, ki: 0.04 },
  wasp: {
    firstSec: 120, minSec: 300, spreadSec: 240,
    gate: [-2, -21], spot: [-7.5, -8.5], speed: 2.4, stayMaxSec: 26,
    ballSize: 22, minBall: 12, ballHeat: 46.5, lethal: 45, holdSec: 4, heatRate: 0.45, fallSpeed: 9,
    // El ataque: segundos que tarda la guardia en reaccionar, y a qué ritmo mata.
    guardSec: [2, 13], reach: 4.5, biteSec: 0.45, maxKills: 32,
  },
  swarm: { minSec: 900, spreadSec: 900, at: [7, 4], gatherSec: 7, outSec: 15, awaySec: 16 },
  alarm: { speed: 24, fade: 0.55, width: 3.5 },
  // Segundos mínimos entre dos avisos del mismo tipo.
  cadence: { dance: 20, birth: 24, capped: 30, wasp: 60, heatball: 45, waspdown: 45, waspleft: 45, swarm: 600 },

  // Por debajo de esta temperatura, o fuera de este horario, nadie vuela.
  flying: { minTemp: 10, from: 6, to: 20 },

  // El contraluz que deja pasar cada clima: color y fuerza.
  weathers: {
    'soleado': { back: [1.0, 0.63, 0.17], power: 1.0 },
    'nublado': { back: [0.82, 0.62, 0.34], power: 0.74 },
    'lluvia': { back: [0.58, 0.48, 0.36], power: 0.56 },
    'ola de calor': { back: [1.0, 0.44, 0.09], power: 1.15 },
    'frío': { back: [0.68, 0.58, 0.60], power: 0.66 },
  },

  // La "estación" es la floración: manda cuánto néctar entra.
  ages: [
    { label: 'almendro en flor', flow: 0.9 },
    { label: 'quillay en flor', flow: 1.4 },
    { label: 'últimas flores', flow: 0.65 },
    { label: 'poca flor', flow: 0.3 },
  ],

  stage: {
    camera: { orbR: 30, theta: Math.PI / 2 + 0.16, phi: 1.52, target: [0, -1, 0] },
    orbit: { minDist: 14, maxDist: 70, minPolar: 1.15, maxPolar: 1.95 },
    breathe: { baseY: -1, ampY: 0.35 },
    fog: { color: 0x000000, density: 0.001 },
    background: 0x070301,
  },
  // Cuánto puede girar la vista hacia los lados sin ver el panal de canto.
  view: { maxAzimuth: 0.6, sway: 0.12 },
}

/** Código de cada estado de celda, tal como lo lee el shader. */
export const CELL_CODE = {
  empty: 0, egg: 1, larva: 2, sealed: 3, pollen: 4, nectar: 5, honey: 6, capped: 7,
}

/** Clase de cada slot: 0 la reina, 1–8 pecoreadoras, 9–14 nodrizas, 15–17 zánganos. */
export const slotClass = (i) => (i < 1 ? 'queen' : i < 9 ? 'forager' : i < 15 ? 'nurse' : 'drone')

const named = (type, names) => names.map((name) => ({ name, type }))

export const CENSUS = [
  ...named('queen', ['reina Ámbar', 'reina Jalea', 'reina Melisa']),
  ...named('forager', [
    'pecoreadora Azahar', 'pecoreadora Tomillo', 'pecoreadora Lavanda', 'pecoreadora Quillay',
    'pecoreadora Maqui', 'pecoreadora Boldo', 'pecoreadora Romero', 'pecoreadora Ulmo',
    'pecoreadora Tevo', 'pecoreadora Arrayán',
  ]),
  ...named('nurse', [
    'nodriza Canela', 'nodriza Avena', 'nodriza Nata', 'nodriza Pelusa',
    'nodriza Brisa', 'nodriza Miga', 'nodriza Lana', 'nodriza Tibia',
  ]),
  ...named('drone', ['zángano Bruno', 'zángano Ocio', 'zángano Siesta', 'zángano Rezongo']),
  // El paisaje no ocupa slot: habla desde el censo.
  ...[
    'el panal', 'la cría', 'la despensa', 'la piquera', 'la cera', 'el propóleo',
    'las celdas de polen', 'la miel sellada',
  ].map((name) => ({ name, type: 'hive', static: true })),
]

const say = (l, s) => ({ l, s })
const ACTIONS = {
  queen: [
    say('avanza despacio y revisa una celda', 'revisa una celda'),
    say('recibe comida de una de su corte', 'come'),
    say('deja su olor por donde pasa', 'deja su olor'),
    say('se detiene mientras la corte la limpia', 'se deja limpiar'),
  ],
  forager: [
    say('camina hacia la pista de baile', 'ronda la pista'),
    say('se sacude el polen de las patas', 'se sacude el polen'),
    say('reparte néctar boca a boca', 'reparte néctar'),
    say('se limpia las antenas antes de salir', 'se limpia'),
    say('tantea el aire cerca de la piquera', 'tantea el aire'),
  ],
  nurse: [
    say('mete la cabeza en una celda con larva', 'alimenta una larva'),
    say('amasa una escama de cera', 'amasa cera'),
    say('limpia una celda recién desocupada', 'limpia una celda'),
    say('se aprieta contra la cría para darle calor', 'abriga la cría'),
  ],
  drone: [
    say('se pasea sin apuro por el borde del panal', 'se pasea'),
    say('pide comida a una obrera', 'pide comida'),
    say('descansa con sus ojos enormes abiertos', 'descansa'),
    say('estorba el paso de las que van cargadas', 'estorba'),
  ],
  hive: [
    say('zumba parejo', 'zumba'),
    say('guarda el calor de miles de cuerpos', 'guarda calor'),
    say('huele a cera tibia', 'huele a cera'),
  ],
  'el panal': [say('cruje apenas bajo tanto peso', 'cruje')],
  'la cría': [say('late a la misma temperatura, haga lo que haga el clima', 'sigue tibia')],
  'la despensa': [say('se va llenando celda por celda', 'se llena')],
  'la piquera': [say('deja entrar un hilo de aire de afuera', 'deja pasar aire')],
  'la cera': [say('brilla dorada contra la luz', 'brilla')],
  'el propóleo': [say('sella una rendija del marco', 'sella una rendija')],
  'las celdas de polen': [say('guardan colores de varias flores', 'guardan colores')],
  'la miel sellada': [say('espera el invierno bajo su tapa', 'espera')],
}

const AMBIENT = [
  say('Un zumbido sube y baja por el panal', 'zumbido'),
  say('Se oye un chasquido de cera', 'cruje la cera'),
  say('Un olor dulce cruza la colmena', 'olor a miel'),
  say('Muchas patas rozan las celdas', 'roce de patas'),
  say('Dos obreras cruzan antenas y siguen', 'antenas'),
]

const SKY = {
  'soleado': 'con sol afuera',
  'nublado': 'con el cielo cubierto',
  'lluvia': 'con lluvia afuera',
  'ola de calor': 'en plena ola de calor',
  'frío': 'con frío afuera',
}
const sky = (w) => SKY[w] ?? weatherES(w)
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pick = (arr, rand) => arr[(rand() * arr.length) | 0]
const line = (log, short) => ({ log, short })
const hour = (p) => phaseES(p)

export const LEXICON = {
  actions: ACTIONS,
  ambient: AMBIENT,
  fallbackType: 'hive',
  place: 'la colmena',
  moment: (ctx) => line(`La colmena zumba ${sky(ctx.weather)}.`, 'zumba la colmena'),
  overview: (ctx) => line(`La colmena sigue en lo suyo: ${hour(ctx.phase)}, ${sky(ctx.weather)}.`, 'panorama'),
  shift: (ctx) => line(`Cambia la hora en la colmena: ${hour(ctx.phase)}, ${sky(ctx.weather)}.`, `hora · ${hour(ctx.phase)}`),
  interaction: (ctx, ev) => line(`${cap(ev.agent)} cruza antenas con una compañera, ${sky(ctx.weather)}.`, `${ev.agent} cruza antenas`),
  conflict: (ctx, ev, rand) => {
    const a = pick(ACTIONS[ev.agentType] || ACTIONS.hive, rand)
    return line(`Hay apreturas en el panal; ${ev.agent} ${a.l}.`, `${ev.agent} ${a.s}`)
  },
  byKind: {
    dance: (ctx, ev) => {
      const who = ev.agent ?? 'una pecoreadora'
      const side = ev.dir === 'left' ? 'a la izquierda' : 'a la derecha'
      return line(`${cap(who)} baila en ocho: hay flores ${side} del sol, y las que la siguen salen a buscarlas.`, `danza · ${who}`)
    },
    birth: () => line('Una abeja nueva rompe la tapa de su celda y sale a la luz.', 'nace una abeja'),
    capped: () => line('Una celda queda sellada con cera.', 'celda sellada'),
    wasp: () => line('Una avispa chaqueta amarilla se cuela por la piquera.', 'entra una avispa'),
    heatball: () => line('Las obreras envuelven a la avispa en una bola y tiemblan hasta subir la temperatura.', 'bola de calor'),
    waspdown: (ctx, ev) => line(ev.lost > 0
      ? `La avispa no aguanta el calor y cae del panal. Mató a ${ev.lost} ${ev.lost === 1 ? 'obrera' : 'obreras'}; las que nazcan tomarán su lugar.`
      : 'La avispa no aguanta el calor y cae del panal.', 'cae la avispa'),
    waspleft: (ctx, ev) => line(ev.lost > 0
      ? `La avispa se cansa y sale por la piquera. Deja ${ev.lost} ${ev.lost === 1 ? 'obrera muerta' : 'obreras muertas'}; las que nazcan tomarán su lugar.`
      : 'La avispa no encuentra presa y sale por la piquera.', 'se va la avispa'),
    swarm: () => line('Enjambrazón: media colmena alza el vuelo en busca de un hogar nuevo.', 'enjambrazón'),
  },
}

// El "día" es la hora, en tramos de dos horas desde la medianoche.
const PHASES = [
  'medianoche', 'madrugada', 'antes del alba', 'amanecer',
  'mañana', 'media mañana', 'mediodía', 'primera tarde',
  'media tarde', 'atardecer', 'anochecer', 'noche cerrada',
]

const day = (act, temp, light, gain) => ({ act, temp, light, gain })
const PHASE_DATA = [
  day(0.28, -6, [0.55, 0.55, 0.85], 0.72), // 00 h
  day(0.24, -7, [0.55, 0.55, 0.85], 0.70),
  day(0.30, -8, [0.70, 0.60, 0.80], 0.74),
  day(0.62, -5, [1.00, 0.72, 0.55], 0.90), // 06 h
  day(0.80, -1, [1.00, 0.86, 0.68], 1.05),
  day(0.92, 3, [1.00, 0.95, 0.82], 1.18),
  day(0.90, 6, [1.00, 0.98, 0.90], 1.22), // 12 h
  day(0.86, 7, [1.00, 0.96, 0.86], 1.20),
  day(0.84, 5, [1.00, 0.90, 0.72], 1.12),
  day(0.66, 2, [1.00, 0.70, 0.45], 0.98), // 18 h
  day(0.42, -2, [0.80, 0.58, 0.66], 0.82),
  day(0.32, -4, [0.60, 0.56, 0.82], 0.74),
]

// `rain` es la lluvia de afuera; la tensión sube con los extremos.
const sea = (act, tension, temp, rain, fog) => ({ act, tension, temp, rain, fog })
const WEATHER_DATA = {
  'soleado': sea(1.10, 0.05, 1, 0.00, 0.05),
  'nublado': sea(0.85, 0.12, -2, 0.00, 0.20),
  'lluvia': sea(0.55, 0.28, -4, 1.00, 0.50),
  'ola de calor': sea(0.95, 0.55, 11, 0.00, 0.20),
  'frío': sea(0.50, 0.38, -12, 0.00, 0.30),
}

export const PROFILE = {
  phases: PHASES, phaseData: PHASE_DATA,
  weathers: Object.keys(WEATHER_DATA), weatherData: WEATHER_DATA,
  // La temperatura del HUD es la de afuera; la cría se mantiene sola en 35 °C.
  seasonTemp: { mid: 18, amp: 8, peak: 0.35 },
}
