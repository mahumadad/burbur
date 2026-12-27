// Mundo CLÍNICA: una clínica vegetalista de geometría imposible, vista desde adentro. Los
// espíritus que pasan salen de los relatos que reunió Luna (1984) y de la Biblia. Definición
// pura (sin three): configuración, censo, léxico y perfil del "viaje" y la "geometría".
import { phaseES, weatherES } from '../../i18n.js'

export const CONFIG = {
  // La sala: `doors` puertas-túnel en el muro y una columna entre cada par.
  hall: { radius: 54, wall: 15, height: 46, doors: 8, columns: 33 },
  // La flor con el ojo ocupa medio techo: viene a ratos, y con la luz de la coronilla.
  lamp: { y: 22, size: 9.5, firstAfter: 45, everySec: [90, 140], openSec: 3, staySec: 14, closeSec: 4 },
  // Medita sentado. `low` y `high` son la altura del pecho; `crown`, cuánto más arriba le
  // queda la coronilla; `face`, hacia dónde mira.
  patient: { low: 5.2, high: 9.5, breathSec: 5.5, crown: 3.7, face: 1.4 },
  // Entre una visita y la siguiente la sala queda vacía `after` segundos (`sec` es el
  // mínimo). En cada descanso de los dorados vienen dos: un espíritu y otra cosa.
  calm: { sec: 28, after: [28, 38] },
  // La sala va por oleadas. En cada una (`waveSec`) la tensión crece y las pausas se
  // acortan hasta la parte `pace`; después todos cruzan los portales (`outSec`), él queda
  // solo (`stillSec`) y vuelven (`backSec`).
  tide: { waveSec: [170, 230], pace: 0.5, outSec: 15, stillSec: [38, 50], backSec: 15, y: 14 },
  // Los seres dorados: cada cuánto vienen, cuántos y qué hacen. Segundos reales.
  golden: {
    firstAfter: 14, restSec: [28, 38], gapSec: 1.8,
    enterSec: 10, tendSec: 8, leaveSec: 12, bedside: 8, height: 11,
    // En qué figura se presentan. `fly` = altura en la puerta, sobre la sala y junto a
    // el cojín; `size` escala; `light` cuánto alumbran.
    forms: {
      altos: { group: [1, 3], bedside: 8, size: 1.08, light: 0.8 },
      doctorcitos: { group: [3, 4], bedside: 7.5, size: 0.74, light: 0.5 },
      carruaje: { group: [1, 1], bedside: 16, size: 1, light: 1 },
      fenix: { group: [1, 1], bedside: 13, size: 1, light: 1.2, fly: [9, 20, 9] },
      abeja: { group: [1, 1], bedside: 12, size: 1.2, light: 1, fly: [8, 6, 9.5] },
    },
  },
  // Lo que sale de la persona mientras la atienden, y el pajarito que se come los bichos.
  purge: { shades: 16, everySec: 0.42, speed: [6, 9], bird: 15, refillSec: 60 },
  // A veces un ser dorado deja la sala como un sol. Sube y baja lento, nunca destella.
  sun: { riseSec: 4, holdSec: 5, fallSec: 9, chance: 0.25 },
  // Espíritus que entran en el paciente cuando no hay seres dorados. `y` = altura en la
  // puerta y junto al cojín; `size` escala.
  spirits: {
    comeSec: 9, circleSec: 5, enterSec: 2.4, bedside: 10,
    spell: { riseSec: 2.5, holdSec: 16, fallSec: 6 },
    forms: {
      pantera: { y: [0, 1.5], size: 1.6 }, bufeo: { y: [8, 12], size: 1.6 }, boa: { y: [7, 12], size: 1.5 },
      colibri: { y: [9, 12], size: 1.5 }, ayahuma: { y: [0, 0], size: 1.45 }, flor: { y: [9, 13], size: 1.35 },
    },
  },
  // Ángeles bíblicos: cruzan por el fondo; los cuatro guardianes bajan a las esquinas.
  angels: {
    chance: 0.45, sec: 22, ring: 19, emberSec: 3,
    forms: { serafin: { y: 10.5 }, querubin: { y: 7.2 }, ofanim: { y: 11 }, guardianes: { y: 5, group: 4 } },
  },
  // La luz que a veces le entra por la coronilla: baja, lo llena desde arriba y se va.
  crown: { chance: 0.4, fallSec: 4, fillSec: 5, holdSec: 5, fadeSec: 5 },
  // Las grandes visitas tienen un descanso para ellas solas y cambian el ambiente entero.
  // `rests` = en qué descanso viene la primera, cuántos esperan después como mínimo y como
  // máximo. `weight` cuánto pesa, `vivid` cuánto color trae, `volt` cuánta electricidad.
  grand: {
    rests: [2, 2, 4], chance: 0.4, enterSec: 15, staySec: 20, leaveSec: 14, ring: 21, side: 1.2, easeSec: 5,
    forms: {
      hongo: { weight: 0.75, vivid: 1, volt: 0.25, gives: 'colores' },
      venado: { weight: 0.8, vivid: 0.9, volt: 1, fly: 15, gives: 'colores' }, // el venado y el águila
      ajolote: { weight: 0.3, vivid: 0.45, volt: 0, long: 46, girth: 3.3, speed: 7.5, ring: 20, low: 9, high: 31 },
      sirena: { weight: 0, vivid: 0.6, volt: 0, y: 14.4, gives: 'oro' },
    },
  },
  // La gran boa negra, la primera de las grandes. Con ella adentro el ambiente pesa.
  great: { long: 72, girth: 2.1, speed: 7, ring: 20, low: 8, high: 33, easeSec: 6 },
  // Lo que pasa cuando un ser dorado atiende, si no es una purga: `count` flores o mariposas.
  gifts: { sec: 13, count: 44, flySec: 5 },
  // La sala llena de flores: `climb` = qué parte trepa por las columnas.
  bloom: { chance: 0.4, count: 420, climb: 0.35, spreadSec: 4, openSec: 1.8, holdSec: 9, closeSec: 2.5 },
  // `wide` cuánto se abre el paso, `r` y `y` entre qué radios y alturas.
  smoke: {
    firstAfter: 24, everySec: [22, 44], puffs: 16, puffSec: 15, lagSec: 0.8,
    kinds: {
      tabaco: { wide: 1.3, r: [9, 20], y: [4, 15] },
      copal: { wide: 1.4, r: [11, 24], y: [6, 20] },
      gloria: { wide: 1.9, r: [8, 26], y: [3, 22] },
    },
  },
  doctor: { ring: 14, back: 18.5, turn: 0.035, height: 8.4 },
  eye: { ring: 12.5, y: [12, 17], turn: 0.05, size: 1.25 },
  serpent: { ring: [11, 17.5], y: [20, 27], beads: 34, gapSec: 0.11 },
  // Cada tanto la sala se pliega en caleidoscopio, o todos los ojos te miran a ti.
  fold: { firstAfter: 32, everySec: [38, 64], sec: 9 },
  gaze: { firstAfter: 22, everySec: [34, 58], sec: 6 },
  glyphs: 260,
  // Segundos mínimos entre dos avisos del mismo tipo en el registro.
  cadence: { arrive: 10, tend: 10, depart: 10, fold: 20, gaze: 25, rise: 20, purge: 15, clean: 15, sun: 20, spirit: 10, enter: 1, angel: 10, smoke: 12, gift: 10, bloom: 20, great: 60, grand: 60, crown: 20, umbral: 30, ola: 30 },
  // `flow` velocidad del dibujo, `warp` cuánto ondula, `hue` giro de color,
  // `fold` cuánto se apura el próximo pliegue.
  weathers: {
    'quietud': { flow: 0.5, warp: 0.25, hue: 0.0, fold: 0.7 },
    'marea de color': { flow: 0.9, warp: 0.6, hue: 0.22, fold: 1 },
    'respiración': { flow: 0.7, warp: 1.0, hue: 0.08, fold: 1 },
    'caleidoscopio': { flow: 1.0, warp: 0.5, hue: 0.4, fold: 2.2 },
    'lluvia de glifos': { flow: 0.8, warp: 0.4, hue: 0.6, fold: 1 },
  },
  // La "estación" es el piso en que quedó la clínica.
  floors: [
    { label: 'primer piso', flow: 0.8 },
    { label: 'entrepiso', flow: 1 },
    { label: 'piso imposible', flow: 1.25 },
    { label: 'azotea infinita', flow: 1.1 },
  ],
  stage: {
    // La cámara está DENTRO de la sala, entre las columnas y el cojín.
    camera: { orbR: 24, theta: Math.PI / 2 + 0.2, phi: 1.34, target: [0, 11, 0] },
    orbit: { minDist: 12, maxDist: 29, minPolar: 0.9, maxPolar: 1.75 },
    breathe: { baseY: 11, ampY: 0.7 },
    fog: { color: 0x000000, density: 0.0001 },
    background: 0x05020c,
  },
}

/** Clase de cada slot: 0–5 doctores, 6–9 ojos, 10–13 serpientes, 14–17 seres dorados. */
export const slotClass = (i) => (i < 6 ? 'doctor' : i < 10 ? 'eye' : i < 14 ? 'serpent' : 'golden')

const named = (type, names) => names.map((name) => ({ name, type }))

export const CENSUS = [
  ...named('doctor', [
    'doctor Sietecolores', 'princesa Rocío', 'doctorcito Trueno', 'doctora Medianoche',
    'princesa Espejo', 'doctorcito Cascabel', 'doctor Remolino', 'doctorcita Lucero',
  ]),
  ...named('eye', ['ojo Vigía', 'ojo Farol', 'ojo Espiral', 'ojo Abismo', 'ojo Cometa']),
  ...named('serpent', ['serpiente Yacumama', 'serpiente Sachamama', 'serpiente Arcoíris', 'serpiente Collar', 'anguila Blanca']),
  ...named('golden', ['ser dorado Fulgor', 'ser dorado Ámbar', 'ser dorado Cénit', 'ser dorado Oriflama', 'ser dorado Alba']),
  ...['el paciente', 'la lámpara mandala', 'el pasillo largo', 'la liana madre', 'la bóveda', 'la sala de espera']
    .map((name) => ({ name, type: 'hall', static: true })),
]

const say = (l, s) => ({ l, s })
const ACTIONS = {
  doctor: [
    say('se inclina a revisar el pulso de la sala', 'toma el pulso'),
    say('anota algo en un idioma de colores', 'anota'),
    say('gira sobre sí con una reverencia', 'hace una reverencia'),
    say('receta dieta, silencio y tres espirales', 'receta dieta'),
    say('silba un ícaro muy bajito', 'silba un ícaro'),
    say('sopla humo de tabaco sobre la coronilla del paciente', 'sopla tabaco'),
  ],
  eye: [
    say('recorre los pasillos sin parpadear', 'vigila'),
    say('se dilata al reconocer un color', 'se dilata'),
    say('mira hacia adentro', 'mira adentro'),
  ],
  serpent: [
    say('se enrosca en el aire alrededor de la lámpara', 'se enrosca'),
    say('ordena sus cuentas de mayor a menor', 'ordena sus cuentas'),
    say('dibuja un ocho que no termina', 'dibuja un ocho'),
  ],
  // Valen también cuando no hay ninguno en la sala.
  golden: [
    say('se adivina detrás de un pliegue', 'se adivina'),
    say('deja un resplandor en algún pasillo', 'deja un resplandor'),
    say('tararea del otro lado del muro', 'tararea'),
  ],
  hall: [
    say('se multiplica al mirarlo de reojo', 'se multiplica'),
    say('cambia de dibujo sin moverse', 'cambia de dibujo'),
    say('respira con todos los demás', 'respira'),
  ],
  'el paciente': [
    say('flota un poco más liviano que antes', 'flota'),
    say('respira hondo y la sala respira con él', 'respira hondo'),
    say('deja pasar un pensamiento con forma de pez', 'deja pasar un pensamiento'),
  ],
}

const AMBIENT = [
  say('Un zumbido sube por las columnas', 'zumbido'),
  say('Un azulejo se convierte en otro azulejo', 'cambia un azulejo'),
  say('Alguien ríe en un pasillo que ya no está', 'risa lejana'),
  say('El piso late bajo el cojín', 'late el piso'),
  say('Una liana saca una hoja nueva', 'brota una hoja'),
  say('Un atado de hojas marca el compás', 'suena la shacapa'),
  say('Un timbre suena en color violeta', 'timbre violeta'),
]

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pick = (arr, rand) => arr[(rand() * arr.length) | 0]
const line = (log, short) => ({ log, short })
const COMES = {
  altos: (n) => `entra ${n}, alto y con seis brazos`,
  doctorcitos: () => 'entran los doctorcitos: gente pequeña, fuerte, coronada de hojas',
  carruaje: (n) => `entra un carruaje dorado: un templo con alas sobre ruedas llenas de ojos, tirado por siete caballos; lo conduce ${n}`,
  fenix: () => 'entra un fénix gigante y abre las alas bajo la bóveda',
  abeja: () => 'entra zumbando una abeja dorada, enorme y coronada',
}
const SPIRITS = {
  pantera: 'entra una pantera negra con estrellas en el lomo',
  bufeo: 'entra nadando por el aire un bufeo del río',
  boa: 'entra una boa inmensa, dibujada de punta a cabo',
  colibri: 'entra un colibrí del porte de una persona',
  ayahuma: 'entra el espíritu del ayahuma, el hombre sin cabeza',
  flor: 'entra una flor de geometría que se abre sin terminar',
}
const INTO = {
  pantera: 'La pantera salta y cae dentro del paciente', bufeo: 'El bufeo se zambulle en el pecho del paciente',
  boa: 'La boa se enrolla y se mete en el paciente', colibri: 'El colibrí entra por el corazón del paciente',
  ayahuma: 'El ayahuma se sienta dentro del paciente, en la misma postura', flor: 'La flor se cierra dentro del paciente',
  flores: 'Las flores echan raíz dentro del paciente',
  brasa: 'El serafín deja una brasa en la boca del paciente',
}
const GIFTS = {
  oro: 'Del paciente salen mariposas de oro, una tras otra',
  siembra: 'Le ponen flores de colores en el cuerpo, una por una',
  florece: 'Al paciente le brotan flores: una bendición',
}
const ANGELS = {
  serafin: 'Pasa un serafín en llamas: dos alas le cubren la cara, dos los pies y con dos vuela',
  querubin: 'Pasa un querubín con cuatro caras: hombre, león, toro y águila',
  ofanim: 'Pasan las ruedas: una dentro de otra, con los aros llenos de ojos',
  guardianes: 'Bajan cuatro ángeles con espada, uno a cada esquina de la sala',
}
const GRAND = {
  hongo: 'Crece desde el suelo el hombre hongo con cabeza de abeja: le brotan hongos por los brazos y las astas son relámpagos',
  venado: 'Entran juntos un venado azul con astas de rayo y un águila enorme; el aire se carga y todo zumba de color',
  ajolote: 'Entra nadando por el aire un ajolote gigante de oro, con branquias como plumas y ojos azules',
  sirena: 'Entra nadando la sirena del ayahuma: el pelo son ramas en flor, y la cara no se le alcanza a ver',
}
const SMOKES = {
  tabaco: 'Pasa un humo de tabaco azul, lento, que limpia lo que toca',
  copal: 'Pasa un humo dorado de resina y la sala huele a monte',
  gloria: 'La sala se llena de humo, y el humo brilla',
}
const who = (ev) => cap(ev.agent ?? 'un ser dorado')

export const LEXICON = {
  actions: ACTIONS,
  ambient: AMBIENT,
  fallbackType: 'hall',
  place: 'la clínica',
  moment: (ctx) => line(`Geometría en ${weatherES(ctx.weather)}: por un instante todos los dibujos coinciden.`, 'todo coincide'),
  overview: (ctx) => line(`La clínica sigue atendiendo; ${phaseES(ctx.phase)}, geometría en ${weatherES(ctx.weather)}.`, 'panorama'),
  shift: (ctx) => line(`La sala cambia de piel: ${phaseES(ctx.phase)}, con ${weatherES(ctx.weather)}.`, `viaje · ${phaseES(ctx.phase)}`),
  conflict: (ctx, ev, rand) => {
    const a = pick(ACTIONS[ev.agentType] || ACTIONS.hall, rand)
    return line(`Dos pasillos quieren ocupar el mismo lugar; ${ev.agent} ${a.l}.`, `${ev.agent} ${a.s}`)
  },
  byKind: {
    arrive: (ctx, ev) => line(`Se abre una puerta y ${(COMES[ev.target] ?? COMES.altos)(ev.agent ?? 'un ser dorado')}.`, 'llega un ser dorado'),
    tend: (ctx, ev) => line(`${who(ev)} se inclina sobre el paciente y lo llena de luz.`, 'atiende un ser dorado'),
    depart: (ctx, ev) => line(`${who(ev)} se va por otro pasillo. Queda el resplandor.`, 'se va el resplandor'),
    fold: () => line('Los pasillos se pliegan: la sala entera se vuelve caleidoscopio.', 'se pliega la sala'),
    gaze: () => line('Todos los ojos de la clínica giran y te miran a ti.', 'te miran'),
    purge: () => line('Empieza la purga: del cuerpo salen flema, virotes y bichos, y buscan las puertas.', 'empieza la purga'),
    clean: () => line('Salió lo que tenía que salir. El piso queda limpio y la persona, liviana.', 'queda limpio'),
    sun: () => line('Se vuelve un sol: por un rato todo es dorado y casi no se ve nada.', 'todo dorado'),
    spirit: (ctx, ev) => line(`Se abre una puerta y ${SPIRITS[ev.target] ?? 'entra un espíritu'}.`, 'llega un espíritu'),
    enter: (ctx, ev) => line(`${INTO[ev.target] ?? 'Algo entra en el paciente'}; ${ev.mode === 'colores' ? 'le corren todos los colores' : 'queda de oro'}.`, 'entra en el paciente'),
    gift: (ctx, ev) => line(`${GIFTS[ev.target] ?? 'Algo bueno pasa sobre el cojín'}.`, 'una bendición'),
    great: () => line('Se espesa el aire y los cantos se hunden: entra la gran boa negra, y va a recorrer hasta el cielo.', 'la gran boa negra'),
    grand: (ctx, ev) => line(`${GRAND[ev.target] ?? 'Entra alguien enorme'}.`, 'una gran visita'),
    bloom: () => line('La sala entera se llena de flores, desde el cojín hasta las columnas.', 'todo florece'),
    umbral: () => line('Todos cruzan los portales y se quedan del otro lado. Él sigue sentado, solo, en silencio.', 'umbral'),
    ola: () => line('Los portales se encienden: vuelven todos, de a poco.', 'viene otra oleada'),
    crown: () => line('En lo hondo de la meditación baja una luz y le entra por la coronilla.', 'entra la luz'),
    angel: (ctx, ev) => line(`${ANGELS[ev.target] ?? 'Pasa un ángel'}.`, 'pasa un ángel'),
    smoke: (ctx, ev) => line(`${SMOKES[ev.target] ?? 'Pasa un humo'}.`, 'pasa un humo'),
    rise: () => line('El paciente se despega del cojín y sube sentado hacia la lámpara.', 'sube el paciente'),
  },
}

// El "día" es el viaje: entra, se abre, atiende y devuelve.
const PHASES = [
  'sala de espera', 'primer zumbido', 'umbral', 'crisálida',
  'ruptura', 'pasillos vivos', 'consulta', 'contacto',
  'enseñanza', 'descenso', 'eco', 'regreso',
]
const day = (act, temp, light, gain) => ({ act, temp, light, gain })
const PHASE_DATA = [
  day(0.35, 0, [0.70, 0.75, 1.00], 0.82),
  day(0.45, 1, [0.75, 0.70, 1.00], 0.88),
  day(0.58, 2, [0.90, 0.70, 1.00], 0.95),
  day(0.70, 3, [1.00, 0.70, 0.90], 1.02),
  day(0.90, 5, [1.00, 0.75, 0.75], 1.15),
  day(0.88, 4, [1.00, 0.85, 0.70], 1.12),
  day(0.80, 3, [1.00, 0.92, 0.75], 1.10),
  day(0.95, 5, [1.00, 0.90, 0.60], 1.20),
  day(0.78, 3, [1.00, 0.95, 0.80], 1.10),
  day(0.60, 2, [0.80, 1.00, 0.90], 1.00),
  day(0.48, 1, [0.70, 0.90, 1.00], 0.92),
  day(0.38, 0, [0.70, 0.80, 1.00], 0.86),
]

// `rain` = glifos que caen; `fog` = bruma de color.
const sky = (act, tension, temp, rain, fog) => ({ act, tension, temp, rain, fog })
const WEATHER_DATA = {
  'quietud': sky(0.85, 0.05, 0, 0.00, 0.02),
  'marea de color': sky(1.00, 0.18, 1, 0.10, 0.05),
  'respiración': sky(0.95, 0.10, 0, 0.05, 0.05),
  'caleidoscopio': sky(1.20, 0.50, 3, 0.20, 0.08),
  'lluvia de glifos': sky(1.10, 0.30, 1, 0.90, 0.05),
}

export const PROFILE = {
  phases: PHASES, phaseData: PHASE_DATA,
  weathers: Object.keys(WEATHER_DATA), weatherData: WEATHER_DATA,
  // Adentro siempre está templado, cerca de la temperatura del cuerpo.
  seasonTemp: { mid: 32, amp: 2, peak: 0.6 },
}
