import { describe, it, expect } from 'vitest'
import { createComets, updateComets, ionTail, dustPoint, perturbInward } from '../src/sim/comets.js'
import { createOrbit, orbitState, periapsis } from '../src/sim/orbits.js'
import { CONFIG } from '../src/worlds/cosmos/definition.js'

const C = CONFIG.comets
const MU = CONFIG.mu
const CALM = CONFIG.winds.calma
const NO_GIANT = { x: 1e6, z: 1e6, radius: 4 }

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

// Pone un cometa en una órbita conocida y recalcula su estado.
function place(comet, over, t = 0) {
  comet.orbit = createOrbit({ a: 40, e: 0.8, arg: 0, M0: 0, mu: MU, ...over })
  comet.state = 'orbit'
  orbitState(comet.orbit, t, comet)
  return comet
}
const one = () => createComets(C, 1, MU, seeded(1))

describe('createComets', () => {
  it('nacen con excentricidad alta y varios ya cerca de la estrella', () => {
    const { comets } = createComets(C, 6, MU, seeded(4))
    expect(comets).toHaveLength(6)
    for (const c of comets) expect(c.orbit.e).toBeGreaterThan(0.6)
    expect(comets.filter((c) => c.r < C.tailOn).length).toBeGreaterThanOrEqual(3)
  })
})

describe('colas', () => {
  const near = () => place(one().comets[0], { M0: 0.15 })
  const far = () => place(one().comets[0], { M0: 2.6 })

  it('la cola de iones es recta y opuesta a la estrella', () => {
    const c = near()
    const ion = ionTail(c, C, CALM)
    expect(ion.len).toBeGreaterThan(0)
    expect(ion.dx * (c.x / c.r) + ion.dz * (c.z / c.r)).toBeCloseTo(1, 9)
  })

  it('la cola de polvo se aleja de la estrella, se curva y va retrasada', () => {
    for (const dir of [1, -1]) {
      const c = place(one().comets[0], { M0: 0.15, dir })
      const mid = { ...dustPoint(c, C, CALM, 0.5) }
      const tip = { ...dustPoint(c, C, CALM, 1) }
      const tx = tip.x - c.x, tz = tip.z - c.z
      expect(tx * c.x + tz * c.z).toBeGreaterThan(0)
      expect(tx * c.vx + tz * c.vz).toBeLessThan((tx * c.x + tz * c.z) / c.r * (c.vx * c.x + c.vz * c.z) / c.r)
      expect(Math.abs((mid.x - c.x) * tz - (mid.z - c.z) * tx)).toBeGreaterThan(0.5)
    }
  })

  it('ambas colas crecen al acercarse a la estrella', () => {
    const a = near(), b = far()
    expect(a.r).toBeLessThan(b.r)
    expect(ionTail(a, C, CALM).len).toBeGreaterThan(ionTail(b, C, CALM).len)
    const len = (c) => { const p = dustPoint(c, C, CALM, 1); return Math.hypot(p.x - c.x, p.z - c.z) }
    expect(len(a)).toBeGreaterThan(len(b))
  })

  it('la llamarada estira la cola de iones', () => {
    const c = near()
    expect(ionTail(c, C, CONFIG.winds.llamarada).len).toBeGreaterThan(ionTail(c, C, CALM).len)
  })
})

describe('destino de un cometa', () => {
  it('se destruye al rozar la estrella y renace lejos', () => {
    const field = one()
    const c = place(field.comets[0], { a: 30, e: 0.86 })
    const rand = seeded(2)
    const first = updateComets(field, C, 0.05, 0, NO_GIANT, rand)
    expect(first).toEqual([{ type: 'destroyed', idx: 0 }])
    expect(c.state).toBe('shattered')
    let reborn = []
    let t = 0
    while (t < C.shatterSec + 0.2) { t += 0.05; reborn = reborn.concat(updateComets(field, C, 0.05, t, NO_GIANT, rand)) }
    expect(reborn).toEqual([{ type: 'reborn', idx: 0 }])
    expect(c.state).toBe('orbit')
    expect(c.r).toBeGreaterThan(C.apoMin - 1)
  })

  it('el gigante puede capturarlo: orbita a su alrededor y termina absorbido', () => {
    const field = one()
    const c = place(field.comets[0], { M0: 1.5 })
    const giant = { x: c.x + 6, z: c.z, radius: 4 }
    const first = updateComets(field, C, 0.05, 0, giant, () => 0)
    expect(first).toEqual([{ type: 'captured', idx: 0 }])
    expect(c.state).toBe('captured')
    let events = []
    let prevDist = Math.hypot(c.x - giant.x, c.z - giant.z)
    for (let t = 0.05; t < C.captureSec - 0.1; t += 0.05) {
      events = events.concat(updateComets(field, C, 0.05, t, giant, () => 0))
      const d = Math.hypot(c.x - giant.x, c.z - giant.z)
      expect(d).toBeLessThanOrEqual(prevDist + 1e-9)
      prevDist = d
    }
    expect(events).toEqual([])
    events = updateComets(field, C, 0.2, C.captureSec, giant, () => 0)
    expect(events).toEqual([{ type: 'absorbed', idx: 0 }])
    expect(c.state).toBe('shattered')
  })

  it('si no lo captura en un encuentro, no vuelve a tirar la suerte hasta alejarse', () => {
    const field = one()
    const c = place(field.comets[0], { M0: 1.5 })
    const giant = { x: c.x + 6, z: c.z, radius: 4 }
    updateComets(field, C, 0.05, 0, giant, () => 0.999)
    expect(updateComets(field, C, 0.05, 0.05, giant, () => 0)).toEqual([])
    expect(c.state).toBe('orbit')
  })
})

describe('perturbInward', () => {
  it('lanza los cometas hacia adentro sin teletransportarlos', () => {
    const field = createComets(C, 6, MU, seeded(9))
    for (let i = 0; i < 6; i++) place(field.comets[i], { M0: 1.8 + i * 0.5, arg: i, dir: i % 2 ? 1 : -1 }, 12)
    const before = field.comets.map((c) => ({ x: c.x, z: c.z, q: periapsis(c.orbit) }))
    perturbInward(field, C, 1, 12, seeded(10))
    field.comets.forEach((c, i) => {
      const s = orbitState(c.orbit, 12)
      expect(s.x).toBeCloseTo(before[i].x, 5)
      expect(s.z).toBeCloseTo(before[i].z, 5)
      expect(s.x * s.vx + s.z * s.vz).toBeLessThan(0)
      expect(periapsis(c.orbit)).toBeLessThan(before[i].q)
      expect(c.orbit.e).toBeLessThan(1)
    })
  })
})

describe('cometas fuera del plano', () => {
  it('llegan desde arriba y desde abajo, y las colas los acompañan', () => {
    const { comets } = createComets(C, 40, MU, seeded(9))
    expect(comets.some((c) => c.orbit.inc > 0.3)).toBe(true)
    for (const c of comets) {
      const ion = ionTail(c, C, CALM)
      expect(ion.dx * ion.dx + ion.dy * ion.dy + ion.dz * ion.dz).toBeCloseTo(1, 6)
      expect(Number.isFinite(dustPoint(c, C, CALM, 1).y)).toBe(true)
    }
  })

  it('al perturbarlo conserva su plano y no salta de lugar', () => {
    const field = createComets(C, 6, MU, seeded(9))
    const before = field.comets.map((c) => ({ ...c, orbit: c.orbit }))
    perturbInward(field, C, 1, 0, seeded(3))
    field.comets.forEach((c, i) => {
      expect(c.orbit.inc).toBe(before[i].orbit.inc)
      expect(Math.hypot(c.x - before[i].x, c.y - before[i].y, c.z - before[i].z)).toBeLessThan(1e-4)
    })
  })
})

describe('sacudidas repetidas', () => {
  const bad = (field) => field.comets.filter((c) => ![c.x, c.y, c.z, c.r].every(Number.isFinite)
    || !(c.orbit.a > 0) || !(c.orbit.e < 1)).length

  it('sacudir sin parar un minuto no rompe ningún cometa', () => {
    let broken = 0
    for (let seed = 1; seed <= 60; seed++) {
      const rand = seeded(seed * 97)
      const field = createComets(C, 6, MU, rand)
      for (let t = 0; t < 60; t += 0.7) perturbInward(field, C, 1, t, rand)
      broken += bad(field)
    }
    expect(broken).toBe(0)
  })

  it('una sola sacudida fuerte deja a todos ligados a la estrella', () => {
    let broken = 0
    for (let seed = 1; seed <= 300; seed++) {
      const rand = seeded(seed * 131)
      const field = createComets(C, 6, MU, rand)
      perturbInward(field, C, 1, 0, rand)
      broken += bad(field)
    }
    expect(broken).toBe(0)
  })
})
