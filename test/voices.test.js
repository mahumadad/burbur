import { describe, it, expect, vi, afterEach } from 'vitest'
import { extraVoice } from '../src/audio/voices.js'
import { createAudio } from '../src/audio/engine.js'
import { CONFIG } from '../src/config.js'
import { createIcaro } from '../src/audio/icaro.js'

// Tone necesita un navegador: cada nodo es un doble que anota lo que se le pide tocar.
const played = vi.hoisted(() => [])
const built = vi.hoisted(() => [])
// Los cables: de cada nodo, a cuáles está conectado ahora.
const wires = vi.hoisted(() => new Map())
const clock = vi.hoisted(() => ({ t: 0 }))
vi.mock('tone', () => {
  const node = (kind, opts) => {
    const self = new Proxy(function () {}, {
    get: (own, key) => {
      if (key === 'then') return undefined
      if (key === 'connect') return (to) => { wires.set(self, (wires.get(self) ?? new Set()).add(to)); return self }
      if (key === 'disconnect') return (to) => { if (to) wires.get(self)?.delete(to); else wires.delete(self); return self }
      if (key === 'triggerAttackRelease') return (...args) => { played.push({ kind, opts, args }) }
      if (['start', 'toDestination'].includes(key)) return () => self
      return key in own ? own[key] : node('param')
    },
    set: () => true,
    apply: () => node('param'),
    })
    return self
  }
  const names = ['Limiter', 'Gain', 'Reverb', 'FeedbackDelay', 'AutoPanner', 'Filter', 'LFO', 'FatOscillator', 'Noise',
    'PolySynth', 'Panner', 'AmplitudeEnvelope', 'Synth', 'Oscillator', 'MembraneSynth', 'NoiseSynth']
  return {
    ...Object.fromEntries(names.map((n) => [n, function (opts) {
      const made = node(n, opts)
      built.push({ kind: n, opts, node: made })
      return made
    }])),
    dbToGain: () => 1, now: () => clock.t, start: async () => {},
  }
})
vi.mock('../src/audio/samples.js', () => ({ createFaunaSamples: () => ({ play: () => false }) }))

describe('voz sintética por tipo de individuo', () => {
  it.each([
    ['planet', 'tone'], ['moon', 'tone'], ['comet', 'shimmer'], ['asteroid', 'tick'],
    ['fish', 'bloop'], ['crab', 'tick'], ['shrimp', 'tick'], ['octopus', 'bloop'],
    ['flamingo', 'honk'], ['bird', 'chirp'], ['vicuna', 'step'], ['predator', 'step'],
    ['queen', 'buzz'], ['forager', 'buzz'], ['nurse', 'buzz'], ['drone', 'buzz'],
    ['tardigrade', 'bloop'], ['rotifer', 'bloop'], ['springtail', 'rustle'], ['mite', 'rustle'],
  ])('%s suena como %s', (type, voice) => {
    expect(extraVoice(type)).toBe(voice)
  })
  it('los cazadores de la poza no pisan como el zorro', () => {
    expect(extraVoice('predator', 'zorro Atoq')).toBe('step')
    expect(extraVoice('predator', 'estrella de sol')).toBe(null)
    expect(extraVoice('predator', 'loco')).toBe(null)
  })
  it('una persona o un tipo desconocido conservan su voz de siempre', () => {
    expect(extraVoice('human')).toBe(null)
    expect(extraVoice('flying_animal')).toBe(null)
    expect(extraVoice('constructor')).toBe(null)
  })
})

describe('el motor usa la voz del tipo', () => {
  it('la vicuña pisa (golpe grave) y la reina zumba, y no suenan igual', async () => {
    const audio = await createAudio(CONFIG)
    const sound = (type, name) => { played.length = 0; audio.fauna(type, 'ahead', name); return played.map((p) => p.kind) }
    expect(sound('vicuna', 'vicuña')).toContain('MembraneSynth')
    expect(sound('mite', 'ácaro')).toEqual(['AmplitudeEnvelope']) // un milímetro: roce, no pisada
    expect(sound('queen', 'reina')).toEqual(['AmplitudeEnvelope'])
    expect(sound('predator', 'zorro Atoq')).toContain('MembraneSynth')
    expect(sound('predator', 'loco')).not.toContain('MembraneSynth')
  })
})

describe('costo del motor de sonido', () => {
  it('las reverberaciones son cortas: con 25 s de cola el audio se entrecortaba', async () => {
    built.length = 0
    await createAudio(CONFIG)
    const decays = built.filter((b) => b.kind === 'Reverb').map((b) => b.opts.decay)
    expect(decays).toHaveLength(2)
    expect(decays.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(6)
  })

  // Fuentes que nunca callan (ruido, osciladores) y que hoy llegan a la salida.
  const sounding = () => {
    const out = built.find((b) => b.kind === 'Limiter').node
    const reaches = (n, seen = new Set()) => n === out || (!seen.has(n) && !!seen.add(n) &&
      [...(wires.get(n) ?? [])].some((to) => reaches(to, seen)))
    return built.filter((b) => ['Noise', 'Oscillator', 'NoiseSynth'].includes(b.kind) && reaches(b.node)).length
  }
  const start = async () => {
    vi.useFakeTimers()
    built.length = 0
    wires.clear()
    return createAudio(CONFIG)
  }
  afterEach(() => vi.useRealTimers())

  it('en reposo solo suena la cama: ninguna voz muda queda conectada', async () => {
    await start()
    expect(sounding()).toBe(1)
  })
  it.each([
    ['grillo', (a) => a.cricket()], ['trueno', (a) => a.thunder(1)], ['gota', (a) => a.drip()],
    ['disparo', (a) => a.spike(0, 1)], ['insecto', (a) => a.insect('left')],
    ['canto', (a) => a.fauna('flying_animal', 'left', 'chincol')], ['búho', (a) => a.fauna('flying_animal', 'left', 'owl')],
    ['cuervo', (a) => a.fauna('flying_animal', 'left', 'crow')], ['pisada', (a) => a.fauna('walking_animal', 'left')],
    ['burbuja celular', (a) => a.fauna('organelle', 'left')], ['neurona', (a) => a.fauna('neuron', 'left')],
    ['roce', (a) => a.fauna('mite', 'left')],
  ])('%s: se conecta para sonar y se desconecta al terminar', async (_, play) => {
    const audio = await start()
    play(audio)
    expect(sounding()).toBeGreaterThan(1)
    vi.advanceTimersByTime(8000)
    expect(sounding()).toBe(1)
  })
  it('un sonido corto no le corta la cola al largo que ya venía', async () => {
    const audio = await start()
    audio.thunder(1)
    vi.advanceTimersByTime(3000)
    audio.thunder(0)
    vi.advanceTimersByTime(1500)
    expect(sounding()).toBeGreaterThan(1)
  })
  it.each([['lluvia', 'setRain'], ['oleaje', 'surge']])('%s: conectada mientras dura y suelta cuando para', async (_, call) => {
    const audio = await start()
    for (let i = 0; i < 40; i++) { audio[call](0.5); vi.advanceTimersByTime(250) }
    expect(sounding()).toBe(2)
    for (let i = 0; i < 40; i++) { audio[call](0); vi.advanceTimersByTime(250) }
    expect(sounding()).toBe(1)
  })
  it('sin clima (célula, cosmos) también descansa la cama', async () => {
    const audio = await start()
    audio.setWeatherBed(false)
    vi.advanceTimersByTime(3000)
    expect(sounding()).toBe(0)
    audio.setWeatherBed(true)
    expect(sounding()).toBe(1)
  })
})

describe('el ícaro de la clínica', () => {
  const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
  const ROOT = 55
  const SUNG = ['voz', 'silbido']
  /** `n` frases seguidas, con el tiempo de cada nota contado desde el comienzo. */
  const sing = (n, intensity, seed = 3) => {
    const icaro = createIcaro(ROOT, seeded(seed))
    let t = 0
    const phrases = Array.from({ length: n }, () => {
      const p = icaro.next(intensity), at = t
      t += p.span
      return { ...p, notes: p.notes.map((x) => ({ ...x, at: at + x.at })) }
    })
    return { phrases, notes: phrases.flatMap((p) => p.notes), sec: t }
  }
  /** Parte del tiempo en que nadie canta. */
  const hush = ({ notes, sec }) => {
    let quiet = 0
    for (let t = 0; t < sec; t += 0.05) if (!notes.some((n) => SUNG.includes(n.voice) && n.at <= t && t < n.at + n.len)) quiet++
    return quiet * 0.05 / sec
  }

  it('todo es aliento, hojas y garganta: nada de bombo, bajo ni arpegio', () => {
    expect(new Set(sing(30, 1).notes.map((n) => n.voice))).toEqual(new Set(['voz', 'silbido', 'shacapa', 'aliento', 'hondo']))
  })
  it('hay harto silencio, también cuando crece, y cada frase termina respirando', () => {
    const calm = sing(30, 0), high = sing(30, 1)
    expect(hush(calm)).toBeGreaterThan(0.5)
    expect(hush(high)).toBeGreaterThan(0.25)
    for (const p of [...calm.phrases, ...high.phrases]) {
      const base = p.notes.filter((n) => SUNG.includes(n.voice))
      expect(base.length).toBeGreaterThan(0)
    }
    for (const { phrases } of [calm, high]) {
      let t = 0
      for (const p of phrases) {
        t += p.span
        const end = Math.max(...p.notes.filter((n) => SUNG.includes(n.voice)).map((n) => n.at + n.len))
        expect(t - end).toBeGreaterThan(1)
      }
    }
  })
  it('crece con la intensidad: más sílabas por minuto', () => {
    const rate = (k) => { const s = sing(30, k); return s.notes.filter((n) => SUNG.includes(n.voice)).length / s.sec }
    expect(rate(1)).toBeGreaterThan(rate(0) * 1.6)
  })
  it('canta en una pentatónica menor, y las frases bajan', () => {
    const { phrases } = sing(40, 0.6)
    let down = 0
    for (const p of phrases) {
      const line = p.notes.filter((n) => SUNG.includes(n.voice))
      for (const n of line) {
        const semi = 12 * Math.log2(n.hz / ROOT)
        expect(Math.abs(semi - Math.round(semi))).toBeLessThan(0.3) // una garganta, no un teclado
        expect([0, 3, 5, 7, 10]).toContain(((Math.round(semi) % 12) + 12) % 12)
      }
      const lead = line.filter((n) => n.voice === line[0].voice)
      if (lead.at(-1).hz < lead[0].hz) down++
    }
    expect(down).toBeGreaterThan(30)
  })
  it('el pulso es de mano: la shacapa nunca cae pareja', () => {
    const hits = sing(20, 0.7).notes.filter((n) => n.voice === 'shacapa').map((n) => n.at)
    const gaps = hits.slice(1).map((t, i) => t - hits[i]).filter((g) => g < 1)
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    const dev = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length)
    expect(gaps.length).toBeGreaterThan(40)
    expect(dev / mean).toBeGreaterThan(0.04)
  })
  it('ninguna voz se pisa a sí misma', () => {
    const { notes } = sing(40, 1)
    for (const voice of ['voz', 'silbido', 'aliento', 'hondo']) {
      const own = notes.filter((n) => n.voice === voice).sort((a, b) => a.at - b.at)
      for (let i = 1; i < own.length; i++) expect(own[i].at, voice).toBeGreaterThanOrEqual(own[i - 1].at + own[i - 1].len - 1e-6)
    }
  })
})

describe('el motor toca el ícaro', () => {
  const start = async () => {
    vi.useFakeTimers()
    built.length = 0; wires.clear(); clock.t = 0
    const audio = await createAudio(CONFIG)
    played.length = 0
    return audio
  }
  afterEach(() => { vi.useRealTimers(); clock.t = 0 })
  const plugged = () => {
    const out = built.find((b) => b.kind === 'Limiter').node
    const reaches = (n, seen = new Set()) => n === out || (!seen.has(n) && !!seen.add(n) && [...(wires.get(n) ?? [])].some((to) => reaches(to, seen)))
    return built.filter((b) => b.kind === 'NoiseSynth' && reaches(b.node)).length
  }
  const play = (audio, sec, intensity) => {
    for (let i = 0; i < sec * 60; i++) { clock.t += 1 / 60; audio.trance(intensity); vi.advanceTimersByTime(1000 / 60) }
  }
  const times = (kind) => played.filter((p) => p.kind === kind).map((p) => (kind === 'NoiseSynth' ? p.args[1] : p.args[2]))
  it('toca voces y hojas, sin tambor, y cada una avanza en el tiempo', async () => {
    const audio = await start()
    play(audio, 25, 0.8)
    expect(times('Synth').length).toBeGreaterThan(12)
    expect(times('NoiseSynth').length).toBeGreaterThan(8)
    expect(times('MembraneSynth')).toHaveLength(0)
    for (const t of [...times('Synth'), ...times('NoiseSynth')]) expect(Number.isFinite(t)).toBe(true)
  })
  it('si la pestaña se congela, al volver no suelta de golpe lo atrasado', async () => {
    const audio = await start()
    play(audio, 6, 0.8)
    played.length = 0
    clock.t += 30
    audio.trance(0.8)
    expect(played.length).toBeLessThan(6)
    for (const t of [...times('Synth'), ...times('NoiseSynth')]) expect(t).toBeGreaterThanOrEqual(clock.t)
  })
  it('una pausa corta, a mitad de frase, tampoco suelta notas atrasadas', async () => {
    const audio = await start()
    let late = 0
    for (let i = 0; i < 12; i++) {
      play(audio, 2, 0.8)
      played.length = 0
      clock.t += 1.5
      audio.trance(0.8)
      late += [...times('Synth'), ...times('NoiseSynth')].filter((t) => t < clock.t).length
    }
    expect(late).toBe(0)
  })
  it('en los demás mundos no se construye ni gasta; al salir se desconecta', async () => {
    const audio = await start()
    const before = built.length, idle = plugged()
    play(audio, 1, null)
    expect(built.length).toBe(before)
    expect(played).toHaveLength(0)
    play(audio, 2, 0.5)
    expect(plugged()).toBeGreaterThan(idle)
    play(audio, 9, null)
    expect(plugged()).toBe(idle)
  })
})
