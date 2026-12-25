import { describe, it, expect } from 'vitest'
import { TAU, solveKepler, createOrbit, period, periapsis, apoapsis, orbitState, periapsisPassages, orbitFromState, orbitPoint } from '../src/sim/orbits.js'

const MU = 600
const orbit = (over = {}) => createOrbit({ a: 30, e: 0.8, arg: 0.7, M0: 0, mu: MU, ...over })

describe('solveKepler', () => {
  it('cumple E - e·sin E = M incluso con excentricidad casi parabólica', () => {
    for (const e of [0, 0.3, 0.75, 0.93, 0.98]) {
      for (let M = -9; M <= 9; M += 0.173) {
        const E = solveKepler(M, e)
        const err = E - e * Math.sin(E) - M
        expect(Math.abs(Math.atan2(Math.sin(err), Math.cos(err)))).toBeLessThan(1e-8)
      }
    }
  })
})

describe('leyes de Kepler', () => {
  it('foco en la estrella: periastro a(1-e) y apoastro a(1+e)', () => {
    const o = orbit()
    expect(orbitState(o, 0).r).toBeCloseTo(30 * 0.2, 6)
    expect(orbitState(o, period(o) / 2).r).toBeCloseTo(30 * 1.8, 6)
    expect(periapsis(o)).toBeCloseTo(6, 9)
    expect(apoapsis(o)).toBeCloseTo(54, 9)
  })

  it('el período al cuadrado es proporcional a a³', () => {
    for (const a of [10, 25, 45, 70]) {
      const T = period(orbit({ a }))
      expect((T * T) / (a * a * a)).toBeCloseTo((TAU * TAU) / MU, 9)
      const p0 = orbitState(orbit({ a }), 3)
      const p1 = orbitState(orbit({ a }), 3 + T)
      expect(p1.x).toBeCloseTo(p0.x, 6)
      expect(p1.z).toBeCloseTo(p0.z, 6)
    }
  })

  it('barre áreas iguales en tiempos iguales', () => {
    const o = orbit()
    const span = period(o) / 12
    const areas = []
    for (let k = 0; k < 12; k++) {
      let area = 0
      let prev = orbitState(o, k * span)
      for (let s = 1; s <= 400; s++) {
        const cur = orbitState(o, k * span + (s / 400) * span)
        area += Math.abs(prev.x * cur.z - prev.z * cur.x) / 2
        prev = cur
      }
      areas.push(area)
    }
    for (const a of areas) expect(a / areas[0]).toBeCloseTo(1, 3)
  })

  it('va más rápido en el periastro y respeta vis-viva', () => {
    const o = orbit()
    const near = orbitState(o, 0)
    const far = orbitState(o, period(o) / 2)
    expect(Math.hypot(near.vx, near.vz)).toBeGreaterThan(5 * Math.hypot(far.vx, far.vz))
    for (const t of [0.3, 4, 11, 19]) {
      const s = orbitState(o, t)
      expect(s.vx * s.vx + s.vz * s.vz).toBeCloseTo(MU * (2 / s.r - 1 / o.a), 6)
    }
  })

  it('la velocidad es la derivada de la posición, en ambos sentidos de giro', () => {
    for (const dir of [1, -1]) {
      const o = orbit({ dir })
      const h = 1e-5
      const a = orbitState(o, 5 - h), b = orbitState(o, 5 + h), s = orbitState(o, 5)
      expect(s.vx).toBeCloseTo((b.x - a.x) / (2 * h), 4)
      expect(s.vz).toBeCloseTo((b.z - a.z) / (2 * h), 4)
      expect(Math.sign(s.x * s.vz - s.z * s.vx)).toBe(dir)
    }
  })
})

describe('periapsisPassages', () => {
  it('cuenta un paso por cada vuelta, sin repetirlo entre pasos contiguos', () => {
    const o = orbit({ M0: 1.3 })
    const T = period(o)
    let total = 0
    for (let k = 0; k < 3000; k++) total += periapsisPassages(o, (k * 3 * T) / 3000, ((k + 1) * 3 * T) / 3000)
    expect(total).toBe(3)
  })
})

describe('orbitFromState', () => {
  it('reconstruye la órbita desde posición y velocidad', () => {
    for (const dir of [1, -1]) {
      const o = orbit({ dir, M0: 2.1 })
      const s = orbitState(o, 7)
      const back = orbitFromState(s.x, s.z, s.vx, s.vz, MU, 7)
      expect(back.a).toBeCloseTo(o.a, 6)
      expect(back.e).toBeCloseTo(o.e, 6)
      expect(back.dir).toBe(dir)
      const p = orbitState(o, 23), q = orbitState(back, 23)
      expect(q.x).toBeCloseTo(p.x, 5)
      expect(q.z).toBeCloseTo(p.z, 5)
    }
  })
})

describe('planos inclinados', () => {
  it('sin inclinación todo queda en el plano y=0', () => {
    expect(orbitState(orbit(), 4).y).toBeCloseTo(0, 12)
  })

  it('la inclinación levanta un lado y hunde el opuesto, sin cambiar la distancia a la estrella', () => {
    const flat = orbit({ e: 0.2 }), tilted = orbit({ e: 0.2, inc: 0.4, node: 1.1 })
    let lo = 0, hi = 0
    for (let k = 0; k < 200; k++) {
      const t = (k / 200) * period(flat)
      const p = orbitState(tilted, t, {}), q = orbitState(flat, t, {})
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(q.r, 9)
      expect(p.r).toBeCloseTo(q.r, 9)
      lo = Math.min(lo, p.y); hi = Math.max(hi, p.y)
    }
    expect(hi).toBeGreaterThan(8)
    expect(lo).toBeLessThan(-8)
  })

  it('la velocidad vertical es la derivada de la altura', () => {
    const o = orbit({ e: 0.3, inc: 0.5, node: 0.6 }), h = 1e-5
    const v = orbitState(o, 2, {}).vy
    expect(v).toBeCloseTo((orbitState(o, 2 + h, {}).y - orbitState(o, 2 - h, {}).y) / (2 * h), 4)
  })

  it('orbitPoint recorre la misma elipse que el cuerpo', () => {
    const o = orbit({ e: 0.3, inc: 0.5, node: 0.6, dir: -1 })
    const body = orbitState(o, 0, {})      // M0 = 0: está en el periastro
    const drawn = orbitPoint(o, 0, {})
    for (const k of ['x', 'y', 'z']) expect(drawn[k]).toBeCloseTo(body[k], 9)
  })
})
