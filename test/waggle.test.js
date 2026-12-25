import { describe, it, expect } from 'vitest'
import {
  wrapAngle, sunAzimuth, danceAngle, headingOf, waggleSeconds, createDance, dancePose,
} from '../src/sim/waggle.js'

const DEG = Math.PI / 180
const flower = { bearing: 90 * DEG, meters: 1500 }
const angleOf = (x, y) => Math.atan2(x, y) // 0 = arriba, positivo hacia la derecha

describe('rumbo al sol', () => {
  it('en el hemisferio sur el sol pasa del este al norte y termina en el oeste', () => {
    expect(sunAzimuth(6)).toBeCloseTo(90 * DEG, 6)
    expect(sunAzimuth(12)).toBeCloseTo(0, 6)
    expect(sunAzimuth(18)).toBeCloseTo(-90 * DEG, 6)
  })

  it.each([
    ['en dirección al sol, hacia arriba', 0, 0],
    ['90° a la derecha del sol, hacia la derecha', 90, 90],
    ['90° a la izquierda, hacia la izquierda', -90, -90],
    ['de espaldas al sol, hacia abajo', 180, 180],
    ['pasando la media vuelta, por el otro lado', 270, -90],
  ])('flor %s', (_, offset, expected) => {
    const sun = sunAzimuth(10)
    const a = danceAngle(sun + offset * DEG, sun)
    expect(Math.abs(wrapAngle(a - expected * DEG))).toBeLessThan(1e-9)
    expect(a).toBeGreaterThan(-Math.PI - 1e-9)
    expect(a).toBeLessThanOrEqual(Math.PI + 1e-9)
  })

  it('para la misma flor el ángulo se corre lo mismo que el sol', () => {
    const early = createDance(0, 0, flower, 9)
    const late = createDance(0, 0, flower, 11)
    expect(wrapAngle(late.angle - early.angle)).toBeCloseTo(30 * DEG, 6)
  })

  it('el vector de salida apunta donde dice el ángulo', () => {
    for (const a of [0, 0.7, -2.1, Math.PI]) {
      const h = headingOf(a)
      expect(Math.hypot(h.x, h.y)).toBeCloseTo(1, 9)
      expect(Math.abs(wrapAngle(angleOf(h.x, h.y) - a))).toBeLessThan(1e-9)
    }
  })
})

describe('duración de la corrida', () => {
  it('es proporcional a la distancia', () => {
    expect(waggleSeconds(1000)).toBeCloseTo(1, 6)
    expect(waggleSeconds(2000)).toBeCloseTo(2 * waggleSeconds(1000), 6)
    expect(waggleSeconds(3000)).toBeCloseTo(3 * waggleSeconds(1000), 6)
  })

  it('tiene un mínimo y un máximo legibles', () => {
    expect(waggleSeconds(10)).toBeCloseTo(0.5, 6)
    expect(waggleSeconds(20000)).toBeCloseTo(4, 6)
  })
})

describe('danza en ocho', () => {
  const dance = createDance(3, -5, flower, 10)
  const period = dance.runSec + dance.returnSec
  const at = (t) => dancePose(dance, t, {})

  it('la corrida dura lo que marca la distancia', () => {
    expect(dance.runSec).toBeCloseTo(waggleSeconds(flower.meters), 6)
    const dt = 0.001
    let waggling = 0
    for (let t = dt / 2; t < period; t += dt) waggling += at(t).waggling ? dt : 0
    expect(waggling).toBeCloseTo(dance.runSec, 2)
  })

  it('avanza en la corrida con el ángulo del rumbo', () => {
    const start = { ...at(0.001) }, end = at(dance.runSec - 0.001)
    // Se promedia el meneo lateral comparando dos instantes de la misma fase.
    const cycles = Math.floor((dance.runSec - 0.1) * dance.waggleHz)
    const a = { ...at(0.05) }, b = at(0.05 + cycles / dance.waggleHz)
    expect(Math.abs(wrapAngle(angleOf(b.x - a.x, b.y - a.y) - dance.angle))).toBeLessThan(1e-6)
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeCloseTo(dance.length, 0)
  })

  it('vuelve alternando un lado y el otro', () => {
    const h = headingOf(dance.angle)
    const side = (t) => {
      const p = at(t)
      return Math.sign((p.x - dance.cx) * h.y - (p.y - dance.cy) * h.x)
    }
    const mid = dance.runSec + dance.returnSec / 2
    expect(side(mid)).not.toBe(0)
    expect(side(mid + period)).toBe(-side(mid))
    expect(side(mid + period * 2)).toBe(side(mid))
  })

  it('el recorrido es continuo: no salta entre la corrida y la vuelta', () => {
    let prev = { ...at(0) }
    for (let t = 0.01; t < period * 3; t += 0.01) {
      const p = at(t)
      expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(0.6)
      expect(Math.hypot(p.hx, p.hy)).toBeCloseTo(1, 6)
      prev = { ...p }
    }
  })
})
