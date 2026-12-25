import { describe, it, expect } from 'vitest'
import { extraVoice } from '../src/audio/voices.js'

describe('voz sintética por tipo de individuo', () => {
  it.each([
    ['planet', 'tone'], ['moon', 'tone'], ['comet', 'shimmer'], ['asteroid', 'tick'],
    ['fish', 'bloop'], ['crab', 'tick'], ['shrimp', 'tick'], ['octopus', 'bloop'],
    ['flamingo', 'honk'], ['bird', 'chirp'], ['vicuna', 'step'], ['predator', 'step'],
    ['queen', 'buzz'], ['forager', 'buzz'], ['nurse', 'buzz'], ['drone', 'buzz'],
  ])('%s suena como %s', (type, voice) => {
    expect(extraVoice(type)).toBe(voice)
  })
  it('una persona o un tipo desconocido conservan su voz de siempre', () => {
    expect(extraVoice('human')).toBe(null)
    expect(extraVoice('flying_animal')).toBe(null)
    expect(extraVoice('constructor')).toBe(null)
  })
})
