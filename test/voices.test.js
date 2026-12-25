import { describe, it, expect, vi } from 'vitest'
import { extraVoice } from '../src/audio/voices.js'
import { createAudio } from '../src/audio/engine.js'
import { CONFIG } from '../src/config.js'

// Tone necesita un navegador: cada nodo es un doble que anota lo que se le pide tocar.
const played = vi.hoisted(() => [])
vi.mock('tone', () => {
  const node = (kind, opts) => new Proxy(function () {}, {
    get: (own, key) => {
      if (key === 'then') return undefined
      if (key === 'triggerAttackRelease') return (...args) => { played.push({ kind, opts, args }) }
      if (['connect', 'start', 'toDestination'].includes(key)) return () => node(kind, opts)
      return key in own ? own[key] : node('param')
    },
    set: () => true,
    apply: () => node('param'),
  })
  const names = ['Limiter', 'Gain', 'Reverb', 'FeedbackDelay', 'AutoPanner', 'Filter', 'LFO', 'FatOscillator', 'Noise',
    'PolySynth', 'Panner', 'AmplitudeEnvelope', 'Synth', 'Oscillator', 'MembraneSynth', 'NoiseSynth']
  return {
    ...Object.fromEntries(names.map((n) => [n, function (opts) { return node(n, opts) }])),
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
    expect(sound('queen', 'reina')).toEqual(['AmplitudeEnvelope'])
    expect(sound('predator', 'zorro Atoq')).toContain('MembraneSynth')
    expect(sound('predator', 'loco')).not.toContain('MembraneSynth')
  })
})
