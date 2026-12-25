import { describe, it, expect } from 'vitest'
import { WORLDS, worldById } from '../src/worlds/registry.js'
import { createCensus } from '../src/sim/agents.js'

describe('registro de mundos', () => {
  it.each(['cosmos', 'vent', 'salar', 'hive', 'moss', 'clinic'])('%s está registrado', (id) => {
    expect(worldById(id).id).toBe(id)
  })
  it('ids y acentos no se repiten', () => {
    expect(new Set(WORLDS.map((w) => w.id)).size).toBe(WORLDS.length)
    expect(new Set(WORLDS.map((w) => w.accent)).size).toBe(WORLDS.length)
  })
  it.each(WORLDS.filter((w) => w.slotClass).map((w) => [w.id, w]))(
    '%s da a cada slot un individuo de su clase', (_id, w) => {
      const { visible } = createCensus(w.census, 18, () => 0.5, null, w.slotClass)
      expect(visible.map((v) => v.type)).toEqual(visible.map((_, i) => w.slotClass(i)))
    })
})

describe('sonido de Musgo', () => {
  it('no trae grillos y solo truena con aguacero', () => {
    const { audio, ecosystem } = worldById('moss')
    expect(audio.insects).toBe(false)
    const loud = ecosystem.weathers.filter((w) => ecosystem.weatherData[w].rain > audio.thunderFrom)
    expect(loud).toEqual(['aguacero'])
  })
})
