// Mundo COSMOS: un sistema solar joven visto desde arriba. Definición pura (sin
// three): configuración, censo, léxico y perfil del "día" y del "clima".
import { phaseES, weatherES } from '../../i18n.js'

export const CONFIG = {
  mu: 600,          // gravedad de la estrella (unidades de mundo³/s²)
  moonMu: 430,      // gravedad del gigante sobre sus lunas
  starRadius: 4.5,
  eclipseSlack: 1,
  // `look` elige la superficie en el render. El gigante es el de mayor radio.
  // Nada es concéntrico ni coplanar: `e`/`arg` corren cada elipse hacia un lado,
  // `inc`/`node` inclinan su plano y `axis` es la inclinación del eje de giro.
  planets: [
    { look: 'rock', a: 13, e: 0.20, arg: 0, inc: 0.30, node: 0.8, axis: 0.03, radius: 1.5, moons: [] },
    { look: 'veil', a: 20, e: 0.06, arg: 0.8, inc: 0.12, node: 2.6, axis: 3.09, radius: 2.1, moons: [] },
    { look: 'ocean', a: 27, e: 0.08, arg: 1.2, inc: 0.05, node: 4.4, axis: 0.41, radius: 2.3, moons: [] },
    {
      look: 'giant', a: 45, e: 0.08, arg: 5.6, inc: 0.08, node: 1.5, axis: 0.05, radius: 4.6,
      moons: [
        { a: 7, radius: 0.75, inc: 0.10, node: 0.3 },
        { a: 9, radius: 0.95, inc: 0.45, node: 2.0 },
        { a: 11.2, radius: 0.7, inc: 0.80, node: 4.1 },
      ],
    },
    { look: 'ringed', a: 58, e: 0.10, arg: 5.2, inc: 0.16, node: 5.2, axis: 0.47, radius: 3.1, moons: [] },
    { look: 'ice', a: 71, e: 0.12, arg: 4.4, inc: 0.27, node: 3.3, axis: 1.71, radius: 2.5, moons: [] },
  ],
  asteroids: [
    { a: 32.5, e: 0.06, inc: 0.10, node: 1.0, radius: 0.9 },
    { a: 34, e: 0.03, inc: 0.16, node: 3.0, radius: 1.1 },
    { a: 35.5, e: 0.08, inc: 0.07, node: 5.0, radius: 0.8 },
  ],
  belt: { inner: 31, outer: 37, count: 1400 },
  dustDisk: { inner: 8, outer: 80, count: 4200 },
  comets: {
    count: 6, incMax: 0.55,
    qMin: 9, qMax: 13, apoMin: 58, apoMax: 88,
    grazeMin: 4.5, grazeMax: 6.5, grazeChance: 0.18,
    destroyRadius: 7, shatterSec: 3.5,
    captureRadius: 11, captureChance: 0.55, captureSec: 6, captureSpin: 2.6,
    tailOn: 55, tailFull: 14, ionMax: 24, dustMax: 16, dustCurve: 0.65,
    scareMaxA: 52,
  },
  sky: {
    meteorPool: 90,
    showerMinSec: 45, showerMaxSec: 100, showerSec: 8, showerRate: 14,
    meteorSpeedMin: 30, meteorSpeedMax: 50, meteorLifeMin: 0.8, meteorLifeMax: 1.5,
    novaMinSec: 240, novaMeanSec: 600, novaSec: 9, novaFlashSec: 2,
    passageSec: 5,
  },
  // Segundos mínimos entre dos avisos del mismo tipo en el registro.
  cadence: { eclipse: 40, meteors: 30, captured: 8, destroyed: 8, supernova: 120, passage: 8 },
  // Viento estelar: largo de las colas, corona, ondulación de iones y polvo.
  winds: {
    'calma': { ion: 0.8, dust: 0.9, corona: 1.0, kink: 0, grain: 1 },
    'brisa estelar': { ion: 1.15, dust: 1.0, corona: 1.15, kink: 0.15, grain: 1 },
    'llamarada': { ion: 1.7, dust: 1.25, corona: 1.8, kink: 0.3, grain: 1 },
    'tormenta magnética': { ion: 1.4, dust: 1.0, corona: 1.35, kink: 1, grain: 1 },
    'nube de polvo': { ion: 0.7, dust: 1.5, corona: 0.9, kink: 0, grain: 1.8 },
  },
  // La "estación" es la edad del sistema.
  ages: [
    { label: 'disco protoplanetario', disk: 1.6, bombard: 1.3 },
    { label: 'planetas en formación', disk: 1.2, bombard: 1.0 },
    { label: 'gran bombardeo', disk: 0.9, bombard: 1.8 },
    { label: 'sistema asentado', disk: 0.55, bombard: 0.6 },
  ],
  stage: {
    camera: { orbR: 102, theta: Math.PI / 2, phi: 0.65, target: [0, -16, 0] },
    orbit: { minDist: 35, maxDist: 220, minPolar: 0.12, maxPolar: Math.PI * 0.44 },
    breathe: { baseY: -16, ampY: 0.8 },
    fog: { color: 0x000000, density: 0.0002 },
    background: 0x000000,
  },
}

/** Clase de cada slot: 0–5 planetas, 6–11 cometas, 12–14 lunas, 15–17 asteroides. */
export const slotClass = (i) => (i < 6 ? 'planet' : i < 12 ? 'comet' : i < 15 ? 'moon' : 'asteroid')

const named = (type, names) => names.map((name) => ({ name, type }))

export const CENSUS = [
  ...named('planet', ['Lenga', 'Ulmo', 'Canelo', 'Notro', 'Maitén', 'Arrayán', 'Boldo', 'Coigüe']),
  ...named('comet', [
    'cometa Tololo', 'cometa Paranal', 'cometa Elqui', 'cometa Llaima',
    'cometa Paniri', 'cometa Licancabur', 'cometa Chaitén', 'cometa Aucanquilcha',
  ]),
  ...named('moon', ['Nácar', 'Ceniza', 'Escarcha', 'Pómez', 'Cuarzo']),
  ...named('asteroid', ['roca Chañar', 'roca Tamarugo', 'roca Ñirre', 'roca Algarrobo']),
  // El cielo no ocupa slot: habla desde el censo.
  ...[
    'la estrella', 'el púlsar', 'la Cruz del Sur', 'la Vía Láctea',
    'la Nube Mayor de Magallanes', 'la Nube Menor de Magallanes',
    'el cinturón de asteroides', 'el disco de polvo',
  ].map((name) => ({ name, type: 'sky', static: true })),
]

const say = (l, s) => ({ l, s })
const ACTIONS = {
  planet: [
    say('gira sobre su eje sin apuro', 'gira'),
    say('barre el polvo de su camino', 'barre su órbita'),
    say('asoma su lado de día', 'amanece'),
    say('esconde una mitad en la noche', 'anochece'),
    say('crece tragando escombros', 'acumula'),
  ],
  comet: [
    say('despierta y suelta gas', 'suelta gas'),
    say('arrastra una estela de polvo', 'deja estela'),
    say('apunta su cola lejos de la estrella', 'gira la cola'),
    say('cruja al calentarse y lanza un chorro', 'lanza un chorro'),
    say('cae hacia el centro, cada vez más rápido', 'cae'),
  ],
  moon: [
    say('da otra vuelta al gigante', 'da la vuelta'),
    say('se esconde tras el gigante', 'se esconde'),
    say('levanta una marea en el gigante', 'levanta marea'),
    say('muestra siempre la misma cara', 'vigila'),
  ],
  asteroid: [
    say('rueda entre los escombros', 'rueda'),
    say('choca de refilón y sigue', 'choca'),
    say('se desprende del cinturón por un momento', 'se desvía'),
    say('gira dando tumbos', 'da tumbos'),
  ],
  sky: [
    say('brilla desde muy lejos', 'brilla'),
    say('permanece en su sitio mientras todo gira', 'permanece'),
    say('titila apenas', 'titila'),
  ],
  'la estrella': [
    say('respira y ensancha su corona', 'respira'),
    say('lanza un arco de plasma', 'lanza plasma'),
  ],
  'el púlsar': [say('late con todo el sistema', 'late')],
}

const AMBIENT = [
  say('Un grano de polvo se enciende y se apaga', 'chispa de polvo'),
  say('El viento estelar peina el disco', 'sopla el viento estelar'),
  say('Dos rocas se rozan en el cinturón', 'roce en el cinturón'),
  say('El disco gira en silencio', 'gira el disco'),
  say('Una bocanada de gas cruza el vacío', 'bocanada de gas'),
]

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pick = (arr, rand) => arr[(rand() * arr.length) | 0]
const line = (log, short) => ({ log, short })

export const LEXICON = {
  actions: ACTIONS,
  ambient: AMBIENT,
  fallbackType: 'sky',
  place: 'el sistema',
  moment: (ctx) => line(`Viento estelar: ${weatherES(ctx.weather)}. El sistema entero contiene el aliento.`, 'silencio orbital'),
  overview: (ctx) => line(`Los mundos siguen su camino; fase ${phaseES(ctx.phase)}, viento en ${weatherES(ctx.weather)}.`, 'panorama'),
  shift: (ctx) => line(`Cambia el reloj orbital: ${phaseES(ctx.phase)}, con ${weatherES(ctx.weather)}.`, `órbita · ${phaseES(ctx.phase)}`),
  conflict: (ctx, ev, rand) => {
    const a = pick(ACTIONS[ev.agentType] || ACTIONS.sky, rand)
    return line(`Un tirón de gravedad recorre el sistema; ${ev.agent} ${a.l}.`, `${ev.agent} ${a.s}`)
  },
  byKind: {
    eclipse: (ctx, ev) => line(`Eclipse sobre ${ev.agent}: un mundo interior le tapa la estrella.`, `eclipse · ${ev.agent}`),
    meteors: () => line('El polvo se enciende: cae una lluvia de meteoros.', 'lluvia de meteoros'),
    captured: (ctx, ev) => line(`${cap(ev.agent)} cae en la gravedad del gigante y empieza a girar a su alrededor.`, `${ev.agent} capturado`),
    destroyed: (ctx, ev) => line(`${cap(ev.agent)} roza la estrella y se deshace en fragmentos.`, `${ev.agent} destruido`),
    supernova: () => line('Muy lejos estalla una estrella y por un momento lo ilumina todo.', 'supernova'),
    passage: () => line('Una estrella cercana pasa rozando y arroja los cometas hacia adentro.', 'estrella de paso'),
  },
}

// El "día" es la fase orbital; el "clima", el viento estelar.
const PHASES = [
  'periastro', 'salida del periastro', 'primera cuadratura', 'alejamiento',
  'arco exterior', 'víspera del apoastro', 'apoastro', 'regreso lento',
  'arco de vuelta', 'segunda cuadratura', 'caída hacia la estrella', 'víspera del periastro',
]

const day = (act, temp, light, gain) => ({ act, temp, light, gain })
const PHASE_DATA = [
  day(0.92, 12, [1.0, 0.92, 0.78], 1.30), // periastro
  day(0.80, 8, [1.0, 0.94, 0.86], 1.22),
  day(0.66, 3, [0.96, 0.95, 0.94], 1.14),
  day(0.56, -2, [0.88, 0.90, 0.98], 1.06),
  day(0.46, -6, [0.80, 0.84, 1.00], 0.98),
  day(0.38, -9, [0.72, 0.76, 1.00], 0.92),
  day(0.34, -11, [0.66, 0.70, 1.00], 0.88), // apoastro
  day(0.40, -9, [0.70, 0.74, 1.00], 0.92),
  day(0.50, -5, [0.80, 0.82, 1.00], 1.00),
  day(0.62, 0, [0.90, 0.90, 0.98], 1.10),
  day(0.76, 5, [1.0, 0.92, 0.88], 1.20),
  day(0.88, 10, [1.0, 0.90, 0.80], 1.27),
]

// `rain` = partículas del viento estelar; `fog` = polvo en suspensión.
const sky = (act, tension, temp, rain, fog) => ({ act, tension, temp, rain, fog })
const WEATHER_DATA = {
  'calma': sky(1.00, 0.05, 0, 0.00, 0.02),
  'brisa estelar': sky(1.08, 0.15, 1, 0.15, 0.03),
  'llamarada': sky(1.20, 0.50, 7, 0.45, 0.03),
  'tormenta magnética': sky(0.95, 0.60, 3, 0.60, 0.04),
  'nube de polvo': sky(0.70, 0.25, -5, 0.10, 0.10),
}

export const PROFILE = {
  phases: PHASES, phaseData: PHASE_DATA,
  weathers: Object.keys(WEATHER_DATA), weatherData: WEATHER_DATA,
  // Un sistema joven está más caliente y se enfría con la edad.
  seasonTemp: { mid: 8, amp: 14, peak: 0.05 },
}
