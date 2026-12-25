// Mundo MUSGO: un bosque valdiviano a escala de milímetros, sobre un tronco
// caído. Definición pura (sin three): configuración, censo, léxico y perfil de
// la luz y del rocío. Una unidad equivale más o menos a medio milímetro.
import { phaseES, weatherES } from '../../i18n.js'

export const CONFIG = {
  // Por dónde andan los bichos: un óvalo delante de los helechos.
  home: { x: 0, z: 5, rx: 17, rz: 9 },
  log: { radius: 42, bark: 0.7 },
  // Cojines de musgo: centro, radio, altura, tono (0 dorado, 1 esmeralda) y tamaño de los tallos.
  // `bare`: sin cápsulas, por estar al borde del cuadro o pegado a la cámara.
  cushions: [
    { x: -12, z: -9, r: 10.5, h: 6.4, tone: 0.55, size: 1.25 },
    { x: 13, z: -10, r: 9.5, h: 5.4, tone: 0.2, size: 1.1 },
    { x: 0.5, z: -17, r: 9, h: 5.2, tone: 0.8, size: 1.2 },
    { x: -22, z: 4, r: 8.5, h: 4.6, tone: 0.25, size: 1.05 },
    { x: 22, z: 2.5, r: 8.5, h: 4.8, tone: 0.65, size: 1.15 },
    { x: 1.5, z: -4.5, r: 4.4, h: 2.4, tone: 0.1, size: 0.85 },
    { x: -13, z: 13.5, r: 5.6, h: 1.9, tone: 0.75, size: 0.8 },
    { x: 13.5, z: 13.5, r: 6, h: 2, tone: 0.35, size: 0.85 },
    { x: -26, z: -15, r: 9, h: 5, tone: 0.7, size: 1.2, bare: true },
    { x: 27, z: -16, r: 9.5, h: 5.4, tone: 0.45, size: 1.2, bare: true },
    { x: 1, z: 19.5, r: 5, h: 1.4, tone: 0.5, size: 0.75, bare: true },
  ],
  shoot: { height: 2.5, shrink: 0.42 },

  moisture: {
    n: 48, half: 32, start: 0.75,
    spread: 5, maxWater: 3, maxStep: 0.025, maxSoaking: 24, soakSec: 2.5,
    openAt: [0.1, 0.5], openSec: 1.4, closeSec: 6,
  },
  // Agua por segundo que da cada fuente, y lo que se lleva el aire seco y el sol.
  air: { rain: 0.12, dew: 0.022, fog: 0.006, dry: 0.017, sun: 0.02, wetSec: 7, drySec: 16 },

  pools: [
    { x: -5.2, z: 4.6, max: 3.7 },
    { x: 7.4, z: 1.2, max: 2.9 },
  ],
  pool: { growSec: 14, drySec: 55 },

  ferns: [
    { x: -19, z: -15, fronds: 5, length: 44, dir: 0.9 },
    { x: 18.5, z: -17, fronds: 5, length: 48, dir: 2.3 },
    { x: 7, z: -9.5, fronds: 2, length: 25, dir: 1.2 },
    { x: -9, z: -1.5, fronds: 1, length: 19, dir: 0.7 },
  ],
  fern: {
    pitch: 0.16, minCurl: 0.4, arch: 0.034, wilt: 0.03, pinnae: 28,
    youngSize: 0.5, matureSec: 420, crozierSec: 14, unrollSec: 60, openSec: [150, 110], ageSec: 45,
  },
  shed: { everySec: 26, glowSec: 5, spores: 18, airMax: 0.78 },
  sporangium: { perFrond: 6, wetAt: 0.8, fireAt: [0.12, 0.4], wetSec: 8, drySec: 11, spores: 14 },
  sporophyte: { count: 34, height: [5, 8.5], growSec: 55, ripeSec: 12, openSec: 28, emptySec: 30, puffSec: 1.3, dryAt: 0.35 },
  spores: { max: 420, fall: 1.3, lifeSec: 26 },
  sprout: { max: 26, chance: 0.3, wetAt: 0.6, growSec: 28, lifeSec: 210, thirstSec: 45 },

  drops: {
    falling: 60, droplets: 150, hangMax: 0.62, hangSec: 24, gravity: 26, small: 3, smallRadius: 0.9,
    firstSec: 7, everySec: [26, 24], big: 2, bigWater: 120, bigRadius: 2, from: 44, push: 7, pushRadius: 8,
    noteSec: 1.6, // segundos mínimos entre notas de gotas chicas
  },

  bear: { speed: 0.75, dryAt: 0.22, wetAt: 0.5, holdSec: 5, curlSec: 5, wakeSec: 6 },
  rotifer: { needs: 1.1, spin: 7 },
  springtail: { extras: 9, speed: 1.3, hop: [15, 5], reach: [4, 5], gravity: 26, everySec: [7, 14], returnSec: 24 },
  mite: { speed: 1.5, stalk: 3.1, pounce: 11, see: 13, near: 2.6, chance: 0.42, eatSec: 9, restSec: [22, 30], firstSec: 14 },

  // Segundos mínimos entre dos avisos del mismo tipo.
  cadence: {
    sporangium: 40, capsule: 40, drop: 38, unfurled: 45, tun: 30, revive: 30, hunt: 30, escape: 30, sprout: 45, shed: 50,
  },

  // La luz de cada clima: color del sol, fuerza, luz pareja, bruma y cuánto rocío cuaja.
  // `power` es solo luz en pantalla; `heat` es cuánto seca el sol en la simulación.
  weathers: {
    'rocío': { sun: [1.0, 0.90, 0.58], power: 1.05, sky: [0.17, 0.27, 0.21], mist: 0.35, dew: 1, heat: 0.85 },
    'llovizna': { sun: [0.72, 0.92, 0.74], power: 0.62, sky: [0.25, 0.36, 0.31], mist: 0.5, dew: 0.5, heat: 0.45 },
    'aguacero': { sun: [0.58, 0.78, 0.76], power: 0.5, sky: [0.25, 0.36, 0.35], mist: 0.6, dew: 0.2, heat: 0.28 },
    'neblina': { sun: [0.88, 0.95, 0.74], power: 0.5, sky: [0.27, 0.36, 0.30], mist: 1, dew: 1, heat: 0.5 },
    'sol filtrado': { sun: [1.0, 0.86, 0.42], power: 1.2, sky: [0.17, 0.25, 0.15], mist: 0.25, dew: 0.6, heat: 1 },
    'sequía': { sun: [1.0, 0.72, 0.36], power: 1.25, sky: [0.24, 0.20, 0.12], mist: 0.08, dew: 0.08, heat: 1 },
  },

  // La estación: cuánto seca, cuánto brota y cuánto esporula.
  ages: [
    { label: 'brotación', dry: 0.9, unroll: 1.5, spores: 0.8, sprout: 1.4 },
    { label: 'sequía estival', dry: 1.4, unroll: 0.8, spores: 1, sprout: 0.7 },
    { label: 'esporas', dry: 1, unroll: 0.8, spores: 1.7, sprout: 1 },
    { label: 'lluvias', dry: 0.75, unroll: 1, spores: 0.7, sprout: 1.2 },
  ],

  stage: {
    camera: { orbR: 33, theta: Math.PI / 2 - 0.05, phi: 1.24, target: [0, 6, 0] },
    orbit: { minDist: 14, maxDist: 60, minPolar: 0.75, maxPolar: 1.42 },
    breathe: { baseY: 6, ampY: 0.4 },
    fog: { color: 0x000000, density: 0.001 },
    background: 0x020503,
  },
  // Los helechos quedan siempre al fondo: la vista se mece sin dar la vuelta.
  view: { maxAzimuth: 0.7, sway: 0.16 },
}

/** Clase de cada slot: 0–5 tardígrados, 6–9 rotíferos, 10–15 colémbolos, 16–17 ácaros. */
export const slotClass = (i) => (i < 6 ? 'tardigrade' : i < 10 ? 'rotifer' : i < 16 ? 'springtail' : 'mite')

const named = (type, names) => names.map((name) => ({ name, type }))

export const CENSUS = [
  ...named('tardigrade', [
    'tardígrado Pudú', 'tardígrado Canelo', 'tardígrado Olivillo', 'tardígrado Tepa',
    'tardígrado Mañío', 'tardígrado Luma', 'tardígrado Ulmo', 'tardígrado Coihue',
  ]),
  ...named('rotifer', [
    'rotífero Remolino', 'rotífero Molinillo', 'rotífero Trompo', 'rotífero Espiral', 'rotífero Carrusel',
  ]),
  ...named('springtail', [
    'colémbolo Brinco', 'colémbolo Chispa', 'colémbolo Resorte', 'colémbolo Lenteja',
    'colémbolo Pimienta', 'colémbolo Trébol', 'colémbolo Murta', 'colémbolo Chaura',
  ]),
  ...named('mite', ['ácaro Copihue', 'ácaro Notro', 'ácaro Chilco']),
  // El paisaje no ocupa slot: habla desde el censo.
  ...[
    'el helecho película', 'el musgo pinito', 'los cojines de musgo', 'las cápsulas del musgo',
    'el liquen copa', 'la gota grande', 'el tronco de coihue',
  ].map((name) => ({ name, type: 'moss', static: true })),
]

const say = (l, s) => ({ l, s })

// Lo que hace cada bicho según su estado en la simulación.
const DOING = {
  tardigrade: {
    walk: [
      say('avanza torpe sobre sus ocho patas', 'avanza torpe'),
      say('se agarra del musgo con las garras', 'se agarra del musgo'),
      say('camina despacio hacia lo más húmedo', 'busca humedad'),
    ],
    tun: [
      say('sigue hecho bolita, a la espera del agua', 'espera hecho bolita'),
      say('no se mueve: está seco y encogido', 'está encogido'),
    ],
    waking: [say('se estira de a poco con el agua', 'se estira')],
  },
  rotifer: {
    feed: [
      say('gira su corona dentro de la gota', 'gira la corona'),
      say('atrae comida con su remolino', 'arma un remolino'),
      say('se balancea agarrado de su pie', 'se balancea'),
    ],
    tun: [say('quedó contraído al secarse su gota', 'está contraído')],
  },
  springtail: {
    walk: [
      say('camina con la furca plegada bajo el cuerpo', 'camina'),
      say('tantea el suelo con las antenas', 'tantea el suelo'),
    ],
    air: [say('va por el aire, lanzado por su furca', 'va por el aire')],
  },
  mite: {
    roam: [say('recorre el tronco con su terciopelo rojo', 'recorre el tronco')],
    stalk: [say('sigue de cerca a un colémbolo', 'acecha a un colémbolo')],
    eat: [say('come lo que cazó', 'come')],
    rest: [say('descansa quieto entre una caza y otra', 'descansa')],
  },
}
DOING.mite.pounce = DOING.mite.stalk

// El paisaje, según esté mojado o seco. Lo primero vale siempre.
const LAND = {
  'el helecho película': {
    any: [say('deja pasar la luz por sus láminas delgadas', 'deja pasar la luz')],
  },
  'el musgo pinito': {
    wet: [say('abre sus hojitas en estrella', 'se abre en estrella')],
    dry: [say('pliega las hojitas contra el tallo', 'pliega sus hojitas')],
  },
  'los cojines de musgo': {
    wet: [say('guardan agua como una esponja', 'guardan agua')],
    dry: [say('se encogen y se ponen pardos', 'se encogen')],
  },
  'las cápsulas del musgo': {
    any: [say('se asoman sobre sus setas finas', 'se asoman')],
  },
  'el liquen copa': {
    any: [say('levanta sus copitas pálidas', 'levanta sus copitas')],
  },
  'la gota grande': {
    wet: [say('brilla redonda sobre el tronco', 'brilla')],
    dry: [say('se achica con el aire seco', 'se achica')],
  },
  'el tronco de coihue': {
    wet: [say('oscurece, empapado', 'está empapado')],
    dry: [say('se aclara a medida que se seca', 'se seca')],
  },
}
const MOSS = {
  any: [say('sostiene todo un bosque en miniatura', 'sostiene su bosque')],
  wet: [say('se ve verde y lleno de agua', 'está verde')],
  dry: [say('espera la próxima gota', 'espera agua')],
}
const AMBIENT = {
  any: [
    say('La luz entra de costado entre los tallos', 'luz rasante'),
    say('El tronco huele a tierra y a madera vieja', 'olor a madera'),
  ],
  wet: [
    say('El agua corre por dentro del musgo', 'agua en el musgo'),
    say('Las hojitas mojadas brillan', 'brillan las hojitas'),
  ],
  dry: [
    say('El musgo seco cruje apenas', 'cruje el musgo'),
    say('El agua se retira de los cojines', 'se va el agua'),
  ],
}
/** Las frases que valen siempre más las de lo mojado o lo seco (`wet` en 0..1). */
const byWater = (table, wet) => [
  ...(table.any ?? []),
  ...(wet > 0.55 ? table.wet ?? [] : wet < 0.3 ? table.dry ?? [] : []),
]
const orAny = (list, fallback) => (list.length ? list : fallback)

const SKY = {
  'rocío': 'con rocío',
  'llovizna': 'bajo la llovizna',
  'aguacero': 'bajo el aguacero',
  'neblina': 'entre la neblina',
  'sol filtrado': 'con sol entre las hojas',
  'sequía': 'en plena sequía',
}
const sky = (w) => SKY[w] ?? weatherES(w)
const hour = (p) => phaseES(p)
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pick = (arr, rand) => arr[(rand() * arr.length) | 0]
const line = (log, short) => ({ log, short })

/**
 * El léxico atado a lo que está pasando: cada frase sale del estado del bicho o
 * del agua en ese momento.
 * @param {{wet:()=>number, mood:(who:string)=>string|undefined}} view
 *   `mood` recibe un nombre del censo o un tipo.
 */
export function liveLexicon(view) {
  const actions = {}
  const live = (key, get) => Object.defineProperty(actions, key, { enumerable: true, get })
  for (const type of Object.keys(DOING)) {
    const calm = Object.keys(DOING[type])[0]
    live(type, () => DOING[type][view.mood(type)] ?? DOING[type][calm])
    for (const a of CENSUS) {
      if (a.type === type) live(a.name, () => DOING[type][view.mood(a.name) ?? view.mood(type)] ?? DOING[type][calm])
    }
  }
  live('moss', () => orAny(byWater(MOSS, view.wet()), MOSS.any))
  for (const name of Object.keys(LAND)) live(name, () => orAny(byWater(LAND[name], view.wet()), MOSS.any))
  const doing = (ev, rand) => pick(actions[ev.agent] ?? actions[ev.agentType] ?? actions.moss, rand)

  return {
    actions,
    get ambient() { return byWater(AMBIENT, view.wet()) },
    fallbackType: 'moss',
    place: 'el musgo',
    moment: (ctx) => {
      const wet = view.wet()
      const how = wet > 0.55 ? 'está abierto y verde' : wet < 0.3 ? 'está encogido y pardo' : 'está a medio secar'
      return line(`El musgo ${how} ${sky(ctx.weather)}.`, 'el musgo')
    },
    overview: (ctx) => line(`El tronco sigue en lo suyo: ${hour(ctx.phase)}, ${sky(ctx.weather)}.`, 'panorama'),
    shift: (ctx) => line(`Cambia la luz sobre el musgo: ${hour(ctx.phase)}, ${sky(ctx.weather)}.`, `hora · ${hour(ctx.phase)}`),
    interaction: (ctx, ev, rand) => {
      const a = doing(ev, rand)
      return line(`${cap(ev.agent)} ${a.l}, ${sky(ctx.weather)}.`, `${ev.agent} ${a.s}`)
    },
    residue: (ctx, ev, rand) => {
      const a = doing(ev, rand)
      return line(`${ev.agent ? cap(ev.agent) : 'El musgo'} ${a.l}, igual que recién.`, `${ev.agent ?? 'el musgo'} ${a.s}`)
    },
    conflict: (ctx, ev, rand) => {
      const a = doing(ev, rand)
      return line(`Entre los tallos, ${ev.agent} ${a.l}.`, `${ev.agent} ${a.s}`)
    },
    byKind: {
      sporangium: () => line('Un esporangio del helecho se seca, se dobla hacia atrás y lanza sus esporas como una catapulta.', 'catapulta de esporas'),
      shed: () => line('Una fronda madura suelta su nube de esporas doradas, y el aire se las lleva.', 'esporulan los helechos'),
      capsule: () => line('Una cápsula del musgo suelta su tapa y deja salir las esporas.', 'se abre una cápsula'),
      drop: () => line('Una gota enorme cae sobre el tronco: salpica y empuja a los bichos.', 'cae una gota enorme'),
      unfurled: () => line('Una fronda de helecho termina de desenrollarse.', 'se abre una fronda'),
      tun: (ctx, ev) => {
        const who = ev.agent ?? 'un tardígrado'
        return line(`${cap(who)} se queda sin agua, recoge las patas y se hace bolita.`, `${who} se hace bolita`)
      },
      revive: (ctx, ev) => {
        const who = ev.agent ?? 'un tardígrado'
        return line(`${cap(who)} se hincha con el agua, estira las patas y vuelve a caminar.`, `${who} revive`)
      },
      hunt: (ctx, ev) => {
        const who = ev.agent ?? 'un ácaro'
        return line(`${cap(who)} alcanza a un colémbolo y se lo come.`, `${who} caza`)
      },
      escape: (ctx, ev) => {
        const who = ev.agent ?? 'un ácaro'
        return line(`${cap(who)} se lanza sobre un colémbolo, que suelta la furca y se le escapa de un salto.`, `${who} falla`)
      },
      sprout: () => line('Una espora germina en lo húmedo y asoma un brote nuevo.', 'germina una espora'),
    },
  }
}

/** Sin escena delante (pruebas): todo despierto y a media humedad. */
export const LEXICON = liveLexicon({ wet: () => 0.45, mood: () => undefined })

// El "día" va por luz y rocío, en tramos de dos horas desde la medianoche.
const PHASES = [
  'noche de rocío', 'madrugada empapada', 'alba con gotas', 'primer rayo',
  'mañana húmeda', 'sol entre hojas', 'mediodía seco', 'siesta del musgo',
  'tarde dorada', 'luz rasante', 'anochecer fresco', 'noche quieta',
]
const day = (act, temp, light, gain) => ({ act, temp, light, gain })
const PHASE_DATA = [
  day(0.45, -5, [0.36, 0.52, 0.72], 0.70), // 00 h
  day(0.50, -6, [0.38, 0.54, 0.72], 0.72),
  day(0.75, -5, [0.72, 0.68, 0.62], 0.84),
  day(0.90, -3, [1.00, 0.78, 0.50], 1.02), // 06 h
  day(0.95, 0, [1.00, 0.92, 0.66], 1.14),
  day(0.85, 3, [1.00, 0.98, 0.78], 1.22),
  day(0.60, 5, [1.00, 1.00, 0.86], 1.26), // 12 h
  day(0.50, 6, [1.00, 0.97, 0.78], 1.22),
  day(0.65, 4, [1.00, 0.86, 0.52], 1.16),
  day(0.80, 1, [1.00, 0.68, 0.36], 1.04), // 18 h
  day(0.65, -2, [0.62, 0.56, 0.68], 0.82),
  day(0.50, -4, [0.40, 0.52, 0.74], 0.72),
]

const sea = (act, tension, temp, rain, fog) => ({ act, tension, temp, rain, fog })
const WEATHER_DATA = {
  'rocío': sea(1.10, 0.05, -1, 0.00, 0.30),
  'llovizna': sea(1.05, 0.12, -2, 0.35, 0.40),
  'aguacero': sea(0.70, 0.40, -3, 1.00, 0.55),
  'neblina': sea(0.95, 0.12, -2, 0.04, 0.90),
  'sol filtrado': sea(1.00, 0.05, 2, 0.00, 0.10),
  'sequía': sea(0.45, 0.45, 6, 0.00, 0.00),
}

export const PROFILE = {
  phases: PHASES, phaseData: PHASE_DATA,
  weathers: Object.keys(WEATHER_DATA), weatherData: WEATHER_DATA,
  // Bosque templado lluvioso: fresco todo el año.
  seasonTemp: { mid: 12, amp: 4, peak: 0.35 },
}
