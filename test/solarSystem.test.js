import { describe, it, expect } from 'vitest'
import {
  createSystem, stepSystem, scareSystem, shadowDepth, slotPosition, ageOf, EVENT_KINDS,
} from '../src/sim/solarSystem.js'
import { period, orbitPoint } from '../src/sim/orbits.js'
import { CONFIG } from '../src/worlds/cosmos/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const ECO = { weather: 'calma', seasonT: 0.35 }

// Dos planetas en órbitas circulares con el ángulo de partida que se pida.
function twoPlanets(angleA, angleB) {
  const base = CONFIG.planets[0]
  const cfg = {
    ...CONFIG,
    planets: [
      { ...base, a: 15, e: 0, arg: angleA, M0: 0, radius: 2, moons: [] },
      { ...base, a: 30, e: 0, arg: angleB, M0: 0, radius: 2, moons: [] },
    ],
  }
  return { cfg, state: createSystem(cfg, seeded(1)) }
}

describe('shadowDepth', () => {
  it('solo hay sombra con el ocultador entre la estrella y el otro cuerpo', () => {
    expect(shadowDepth(10, 0, 2, 30, 0, 2, 1)).toBeCloseTo(1, 9)
    expect(shadowDepth(10, 0, 2, 30, 3.9, 2, 1)).toBeGreaterThan(0)
    expect(shadowDepth(10, 0, 2, 30, 4.1, 2, 1)).toBe(0)
    expect(shadowDepth(30, 0, 2, 10, 0, 2, 1)).toBe(0)
    expect(shadowDepth(10, 0, 2, -30, 0, 2, 1)).toBe(0)
  })
})

describe('eclipses', () => {
  it('avisa una vez cuando los planetas se alinean de verdad', () => {
    const { cfg, state } = twoPlanets(0.4, 0.4)
    const events = []
    for (let k = 0; k < 4; k++) events.push(...stepSystem(state, cfg, 0.02, ECO, () => 0.5))
    const eclipses = events.filter((e) => e.kind === 'eclipse')
    expect(eclipses).toEqual([{ type: 'moment', kind: 'eclipse', agentIdx: 1 }])
    expect(state.shadow[0 * 2 + 1]).toBeGreaterThan(0.8)
  })

  it('mientras dura la alineación no se repite, aunque la cadencia ya lo permita', () => {
    const { cfg, state } = twoPlanets(0.4, 0.4)
    const free = { ...cfg, cadence: { ...cfg.cadence, eclipse: 0 } }
    const events = []
    for (let k = 0; k < 6; k++) events.push(...stepSystem(state, free, 0.02, ECO, () => 0.5))
    expect(events.filter((e) => e.kind === 'eclipse')).toHaveLength(1)
  })

  it('no avisa si no están alineados', () => {
    const { cfg, state } = twoPlanets(0, Math.PI / 2)
    const events = stepSystem(state, cfg, 0.02, ECO, () => 0.5)
    expect(events.filter((e) => e.kind === 'eclipse')).toEqual([])
    expect(state.shadow[0 * 2 + 1]).toBe(0)
  })
})

describe('periastro', () => {
  it('cada planeta emite un pulso por vuelta, más agudo cuanto más interior', () => {
    const cfg = { ...CONFIG, planets: CONFIG.planets.map((p) => ({ ...p, M0: 1, moons: [] })) }
    const state = createSystem(cfg, seeded(2))
    const longest = period(state.planets[cfg.planets.length - 1].orbit)
    const heard = []
    for (let t = 0; t < longest; t += 0.05) {
      heard.push(...stepSystem(state, cfg, 0.05, ECO, () => 0.5).filter((e) => e.type === 'pulse'))
    }
    const ys = [...new Set(heard.map((e) => e.y))]
    expect(ys).toHaveLength(cfg.planets.length)
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(1)
    }
    state.planets.forEach((p, i) => {
      const turns = Math.floor((p.orbit.M0 + Math.sqrt(p.orbit.mu / p.orbit.a ** 3) * state.t) / (Math.PI * 2))
      expect(heard.filter((e) => e.planet === i)).toHaveLength(turns)
    })
    const inner = heard.find((e) => e.planet === 0).y
    const outer = heard.find((e) => e.planet === cfg.planets.length - 1).y
    expect(inner).toBeGreaterThan(outer)
  })
})

describe('slots', () => {
  it('los 18 individuos tienen posición finita y las lunas rodean a su planeta', () => {
    const state = createSystem(CONFIG, seeded(3))
    stepSystem(state, CONFIG, 0.05, ECO, seeded(4))
    for (let i = 0; i < 18; i++) {
      const p = slotPosition(state, i)
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true)
    }
    const giant = state.planets[state.giant]
    expect(giant.moons.length).toBeGreaterThanOrEqual(3)
    for (let i = state.slots.moon; i < state.slots.asteroid; i++) {
      const p = slotPosition(state, i)
      const d = Math.hypot(p.x - giant.x, p.z - giant.z)
      expect(d).toBeGreaterThan(giant.radius)
      expect(d).toBeLessThan(14)
    }
  })

  it('un cometa destruido no se muestra', () => {
    const state = createSystem(CONFIG, seeded(3))
    stepSystem(state, CONFIG, 0.05, ECO, seeded(4))
    state.comets.comets[0].state = 'shattered'
    expect(slotPosition(state, state.slots.comet).visible).toBe(false)
  })
})

describe('sacudida', () => {
  it('pasa una estrella, se narra una vez y los cometas caen hacia adentro', () => {
    const state = createSystem(CONFIG, seeded(5))
    stepSystem(state, CONFIG, 0.05, ECO, () => 0.5)
    scareSystem(state, CONFIG, 1, seeded(6))
    expect(state.sky.passage.active).toBe(true)
    for (const c of state.comets.comets.filter((x) => x.state === 'orbit')) {
      expect(c.x * c.vx + c.z * c.vz).toBeLessThan(0)
    }
    const events = stepSystem(state, CONFIG, 0.05, ECO, () => 0.5)
    expect(events.filter((e) => e.kind === 'passage')).toHaveLength(1)
    expect(stepSystem(state, CONFIG, 0.05, ECO, () => 0.5).filter((e) => e.kind === 'passage')).toEqual([])
  })
})

describe('registro', () => {
  it('en 20 minutos ocurren los sucesos, con cadencia mínima y sin inundar', () => {
    const rand = seeded(11)
    const state = createSystem(CONFIG, rand)
    const seen = []
    for (let k = 0; k < 24000; k++) {
      if (k > 0 && k % 3000 === 0) scareSystem(state, CONFIG, 1, rand)
      for (const e of stepSystem(state, CONFIG, 0.05, ECO, rand)) if (e.kind) seen.push({ ...e, t: state.t })
    }
    const kinds = new Set(seen.map((e) => e.kind))
    for (const k of kinds) expect(EVENT_KINDS).toContain(k)
    for (const k of ['eclipse', 'meteors', 'captured', 'destroyed', 'passage']) expect([...kinds]).toContain(k)
    for (const k of kinds) {
      const times = seen.filter((e) => e.kind === k).map((e) => e.t)
      for (let i = 1; i < times.length; i++) {
        expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(CONFIG.cadence[k] - 1e-6)
      }
    }
    expect(seen.length).toBeLessThan(20 * 8)
  })
})

describe('edad del sistema', () => {
  it('recorre las edades con la estación y cada una tiene nombre', () => {
    const labels = [0, 0.3, 0.55, 0.8].map((t) => ageOf(CONFIG, t).label)
    expect(new Set(labels).size).toBe(4)
    expect(ageOf(CONFIG, 1).label).toBe(labels[0])
  })
})

describe('forma del sistema', () => {
  const planets = createSystem(CONFIG, seeded(5)).planets
  const TURN = Math.PI * 2
  const at = (p, ang) => { // distancia en planta a la estrella, mirando hacia `ang`
    let best = 0, bestD = Infinity
    for (let k = 0; k < 720; k++) {
      const q = orbitPoint(p.orbit, (k / 720) * TURN, {})
      const d = Math.abs(Math.atan2(Math.sin(Math.atan2(q.z, q.x) - ang), Math.cos(Math.atan2(q.z, q.x) - ang)))
      if (d < bestD) { bestD = d; best = Math.hypot(q.x, q.z) }
    }
    return best
  }

  it('las órbitas no son concéntricas: sus centros quedan corridos y hacia lados distintos', () => {
    const shift = planets.map((p) => p.orbit.a * p.orbit.e)
    expect(shift.filter((s) => s > 2).length).toBeGreaterThanOrEqual(4)
    expect(new Set(planets.map((p) => p.orbit.arg.toFixed(1))).size).toBe(planets.length)
  })

  it('cada planeta va en su propio plano y alguno se sale con claridad', () => {
    const inc = planets.map((p) => p.orbit.inc)
    expect(new Set(inc).size).toBe(planets.length)
    expect(Math.max(...inc)).toBeGreaterThan(0.25)
    expect(new Set(planets.map((p) => p.orbit.node.toFixed(1))).size).toBeGreaterThan(3)
  })

  it('cada planeta gira sobre un eje distinto; uno rueda acostado como Urano', () => {
    const axes = CONFIG.planets.map((p) => p.axis)
    expect(new Set(axes).size).toBe(axes.length)
    expect(axes.some((a) => a > 1.4 && a < 1.8)).toBe(true)
  })

  it('aun así las órbitas vecinas nunca se tocan', () => {
    for (let i = 1; i < planets.length; i++) {
      const a = planets[i - 1], b = planets[i]
      for (let k = 0; k < 36; k++) {
        const ang = (k / 36) * TURN
        expect(at(b, ang) - at(a, ang)).toBeGreaterThan(a.radius + b.radius)
      }
    }
  })

  it('un planeta que pasa por encima del plano no eclipsa', () => {
    expect(shadowDepth(10, 0, 2, 30, 0, 2, 1, 0, 0)).toBeCloseTo(1, 9)
    expect(shadowDepth(10, 0, 2, 30, 0, 2, 1, 3, 0)).toBe(0)
  })

  it('los slots informan la altura del cuerpo', () => {
    const state = createSystem(CONFIG, seeded(6))
    const ys = []
    for (let k = 0; k < 40; k++) {
      stepSystem(state, CONFIG, 1, ECO, seeded(7))
      ys.push(Math.abs(slotPosition(state, 5).y))
      expect(slotPosition(state, 5).y).toBe(state.planets[5].y)
    }
    expect(Math.max(...ys)).toBeGreaterThan(3)
  })
})
