import { describe, it, expect } from 'vitest'
import { tideLevel, isNight, scareImpulse, decayImpulse, surfaceAgitation, noctilucaRate, ambientLight } from '../src/sim/tide.js'
import { createEcosystem, TIDEPOOL_PROFILE } from '../src/sim/ecosystem.js'
import { CONFIG } from '../src/config.js'

describe('tideLevel', () => {
  it('marca dos bajamares (fases 0 y 6) y dos pleamares (fases 3 y 9)', () => {
    expect(tideLevel(0)).toBeCloseTo(0, 6)
    expect(tideLevel(3)).toBeCloseTo(1, 6)
    expect(tideLevel(6)).toBeCloseTo(0, 6)
    expect(tideLevel(9)).toBeCloseTo(1, 6)
  })

  it('siempre devuelve un valor en [0,1]', () => {
    for (let i = 0; i < 12; i++) {
      for (let t = 0; t < 1; t += 0.1) {
        const v = tideLevel(i, t)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })

  it('tiene exactamente 2 máximos y 2 mínimos locales en una vuelta', () => {
    const N = 240
    const s = []
    for (let k = 0; k < N; k++) {
      const x = (k / N) * 12
      s.push(tideLevel(Math.floor(x), x - Math.floor(x)))
    }
    let maxs = 0, mins = 0
    for (let k = 0; k < N; k++) {
      const prev = s[(k - 1 + N) % N], cur = s[k], next = s[(k + 1) % N]
      if (cur > prev && cur >= next) maxs++
      if (cur < prev && cur <= next) mins++
    }
    expect(maxs).toBe(2)
    expect(mins).toBe(2)
  })

  it('es continua en el wrap de la fase 11 a la 0', () => {
    expect(tideLevel(11, 0.999)).toBeCloseTo(tideLevel(0, 0), 2)
  })

  it('normaliza índices fuera de rango (envuelve)', () => {
    expect(tideLevel(12)).toBeCloseTo(tideLevel(0), 6)
    expect(tideLevel(15)).toBeCloseTo(tideLevel(3), 6)
  })
})

describe('isNight (noctiluca)', () => {
  it('con el ecosistema real es de noche en las fases 0, 10 y 11, y no al mediodía', () => {
    const eco = createEcosystem(CONFIG.ecosystem)
    eco.setProfile(TIDEPOOL_PROFILE)
    const vistas = new Map()           // fase → [muestras de noche, muestras]
    const dt = CONFIG.ecosystem.dayLengthSec / 1200
    for (let i = 0; i < 1300; i++) {
      const s = eco.update(dt)
      const v = vistas.get(s.phaseIndex) || [0, 0]
      v[0] += isNight(s.gain) ? 1 : 0
      v[1] += 1
      vistas.set(s.phaseIndex, v)
    }
    expect(vistas.size).toBe(12)
    for (const f of [0, 10, 11]) expect(vistas.get(f)[0], `fase ${f}`).toBe(vistas.get(f)[1])
    for (const f of [3, 4, 5, 6, 7]) expect(vistas.get(f)[0], `fase ${f}`).toBe(0)
  })
})

describe('impulso de la sacudida', () => {
  it('se suma al oleaje en vez de que lo pise el cuadro siguiente', () => {
    const imp = scareImpulse(1)
    expect(surfaceAgitation(0.1, imp)).toBeGreaterThan(surfaceAgitation(0.1, 0) + 0.8)
    expect(surfaceAgitation(1, imp)).toBeLessThanOrEqual(1.6)
  })

  it('decae en unos 3 s, sin depender del tamaño del paso', () => {
    const correr = (segundos, dt) => {
      let v = scareImpulse(1)
      for (let i = 0; i < Math.round(segundos / dt); i++) v = decayImpulse(v, dt)
      return v
    }
    expect(correr(0.5, 1 / 60)).toBeGreaterThan(0.6)
    expect(correr(3, 1 / 60)).toBeLessThan(0.1)
    expect(correr(1, 1 / 60)).toBeCloseTo(correr(1, 1 / 20), 6)
    expect(correr(8, 1 / 60)).toBe(0)
  })
})

describe('noctilucaRate: destellos por segundo de cada mota', () => {
  it('de día no destella ni agitando', () => {
    expect(noctilucaRate(false, 1.5)).toBe(0)
  })
  it('de noche y en calma los destellos son raros', () => {
    expect(noctilucaRate(true, 0)).toBeGreaterThan(0)
    expect(noctilucaRate(true, 0)).toBeLessThan(0.05)
  })
  it('una sacudida enciende la poza: al menos 10 veces más destellos', () => {
    expect(noctilucaRate(true, scareImpulse(1))).toBeGreaterThan(noctilucaRate(true, 0) * 10)
  })
})

describe('ambientLight: luz propia de lo que no recibe sombra', () => {
  it('de noche queda en penumbra y al mediodía a pleno', () => {
    expect(ambientLight(0.55)).toBeLessThan(0.35)
    expect(ambientLight(0.55)).toBeGreaterThan(0.1)
    expect(ambientLight(1.35)).toBe(1)
  })
})
