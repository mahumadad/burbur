import { describe, it, expect, vi, afterEach } from 'vitest'
import { extraVoice } from '../src/audio/voices.js'
import { createAudio } from '../src/audio/engine.js'
import { CONFIG } from '../src/config.js'

// Tone necesita un navegador: cada nodo es un doble que anota lo que se le pide tocar.
const played = vi.hoisted(() => [])
const built = vi.hoisted(() => [])
// Los cables: de cada nodo, a cuáles está conectado ahora.
const wires = vi.hoisted(() => new Map())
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
    dbToGain: () => 1, now: () => 0, start: async () => {},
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
