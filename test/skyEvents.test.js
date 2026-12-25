import { describe, it, expect } from 'vitest'
import { createSky, updateSky, triggerPassage } from '../src/sim/skyEvents.js'
import { CONFIG } from '../src/worlds/cosmos/definition.js'

const S = CONFIG.sky
const alive = (sky) => sky.meteors.filter((m) => m.life > 0).length

function run(sky, secs, rand, bombard = 1) {
  const events = []
  for (let k = 0; k < Math.round(secs / 0.05); k++) events.push(...updateSky(sky, S, 0.05, bombard, rand))
  return events
}

describe('lluvia de meteoros', () => {
  it('avisa una sola vez, llena el cielo y se apaga', () => {
    const sky = createSky(S, () => 0.5)
    sky.nextShower = 0.1
    const events = run(sky, 1.5, () => 0.5)
    expect(events).toEqual(['meteors'])
    expect(alive(sky)).toBeGreaterThan(5)
    const m = sky.meteors.find((x) => x.life > 0)
    const x = m.x, z = m.z
    updateSky(sky, S, 0.05, 1, () => 0.5)
    expect(Math.hypot(m.x - x, m.z - z)).toBeGreaterThan(0.1)
    run(sky, S.showerSec + 3, () => 0.5)
    expect(alive(sky)).toBe(0)
  })

  it('un sistema más bombardeado las trae antes', () => {
    const wait = (bombard) => {
      const sky = createSky(S, () => 0.5)
      let t = 0
      while (!updateSky(sky, S, 0.05, bombard, () => 0.5).includes('meteors') && t < 1000) t += 0.05
      return t
    }
    expect(wait(2)).toBeLessThan(wait(0.5))
  })
})

describe('supernova', () => {
  it('no ocurre antes de la espera mínima, deja un destello y se apaga', () => {
    const sky = createSky(S, () => 0.5)
    sky.nextShower = 1e9
    expect(run(sky, S.novaMinSec - 1, () => 0)).toEqual([])
    expect(run(sky, 2, () => 0)).toEqual(['supernova'])
    expect(sky.nova.flash).toBeGreaterThan(0)
    run(sky, S.novaSec + 1, () => 0.999)
    expect(sky.nova.active).toBe(false)
    expect(sky.nova.flash).toBe(0)
  })

  it('es muy rara', () => {
    expect(S.novaMeanSec).toBeGreaterThanOrEqual(400)
  })
})

describe('estrella de paso', () => {
  it('cruza el cielo y desaparece', () => {
    const sky = createSky(S, () => 0.5)
    expect(sky.passage.active).toBe(false)
    triggerPassage(sky, () => 0.2)
    const start = { x: sky.passage.x, z: sky.passage.z }
    run(sky, S.passageSec / 2, () => 0.5)
    expect(sky.passage.active).toBe(true)
    expect(Math.hypot(sky.passage.x - start.x, sky.passage.z - start.z)).toBeGreaterThan(20)
    run(sky, S.passageSec, () => 0.5)
    expect(sky.passage.active).toBe(false)
  })
})
