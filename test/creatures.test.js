import { describe, it, expect } from 'vitest'
import { sunStar, fish, crab, urchin, snail, otter, shapeFor, heading } from '../src/sim/creatures.js'

/** Todos los vértices de una silueta como [x,y,z]. */
function verts(shape) {
  const out = []
  for (const part of [...shape.tris, ...shape.lines]) {
    for (let i = 0; i < part.pos.length; i += 3) out.push(part.pos.slice(i, i + 3))
  }
  return out
}
function size(pts, axis) {
  const v = pts.map((p) => p[axis])
  return Math.max(...v) - Math.min(...v)
}

describe('siluetas de la poza', () => {
  it('estrella de sol: muchos brazos y aplastada', () => {
    const s = sunStar()
    const pts = verts(s)
    const rMax = Math.max(...pts.map((p) => Math.hypot(p[0], p[2])))
    // puntas de brazo: ángulos distintos entre los vértices más alejados
    const puntas = new Set(pts.filter((p) => Math.hypot(p[0], p[2]) > rMax * 0.85)
      .map((p) => Math.round(Math.atan2(p[2], p[0]) * 40)))
    expect(puntas.size).toBeGreaterThanOrEqual(20)
    expect(size(pts, 1)).toBeLessThan(0.35 * size(pts, 0))
  })

  it('pez: alargado hacia +z y con cola abierta atrás', () => {
    const pts = verts(fish())
    expect(size(pts, 2)).toBeGreaterThan(2.5 * size(pts, 0))
    const zMin = Math.min(...pts.map((p) => p[2]))
    const cola = pts.filter((p) => p[2] < zMin + 0.15)
    const pedunculo = pts.filter((p) => Math.abs(p[2] - (zMin + 0.55)) < 0.15)
    expect(pedunculo.length).toBeGreaterThan(0)
    expect(size(cola, 1)).toBeGreaterThan(1.8 * size(pedunculo, 1))
  })

  it('jaiba: caparazón ancho, patas a los lados y pinzas delante', () => {
    const c = crab()
    const pts = verts(c)
    expect(size(pts, 0)).toBeGreaterThan(size(pts, 2))
    expect(Math.max(...pts.map((p) => p[2]))).toBeGreaterThan(1)
    expect(size(pts, 1)).toBeLessThan(0.5 * size(pts, 0))
  })

  it('erizo: púas en todas direcciones, mucho más largas que el cuerpo', () => {
    const u = urchin()
    const cuerpo = Math.max(...u.tris.flatMap((t) => {
      const r = []
      for (let i = 0; i < t.pos.length; i += 3) r.push(Math.hypot(t.pos[i], t.pos[i + 2]))
      return r
    }))
    const pts = verts(u)
    expect(Math.max(...pts.map((p) => Math.hypot(p[0], p[2])))).toBeGreaterThan(2 * cuerpo)
  })

  it('caracol: concha enrollada más alta por detrás que por delante', () => {
    const pts = verts(snail())
    const atras = pts.filter((p) => p[2] < 0), delante = pts.filter((p) => p[2] > 0.6)
    expect(Math.max(...atras.map((p) => p[1]))).toBeGreaterThan(Math.max(...delante.map((p) => p[1])))
  })

  it('chungungo: cuerpo alargado con cola delgada', () => {
    const pts = verts(otter())
    expect(size(pts, 2)).toBeGreaterThan(3 * size(pts, 0))
    const zMin = Math.min(...pts.map((p) => p[2])), largo = size(pts, 2)
    const cola = pts.filter((p) => p[2] < zMin + largo * 0.3)
    expect(size(cola, 0)).toBeLessThan(0.5 * size(pts, 0))
  })

  it('cada habitante tiene su silueta según el nombre del censo', () => {
    expect(shapeFor('predator', 'estrella de sol')).toBe(sunStar)
    expect(shapeFor('predator', 'loco')).toBe(snail)
    expect(shapeFor('fish', 'baunco')).toBe(fish)
    expect(shapeFor('benthos', 'jaiba')).toBe(crab)
    expect(shapeFor('benthos', 'pancora')).toBe(crab)
    expect(shapeFor('benthos', 'erizo')).toBe(urchin)
    expect(shapeFor('benthos', 'caracol negro')).toBe(snail)
  })

  it('heading orienta el frente (+z) según la velocidad', () => {
    for (const [vx, vy, vz] of [[1, 0, 0], [0, 0, -1], [1, 1, 1], [-2, -1, 0.5]]) {
      const { yaw, pitch } = heading(vx, vy, vz)
      // Euler 'YXZ': primero cabeceo sobre x, después guiñada sobre y.
      const y = -Math.sin(pitch), h = Math.cos(pitch)
      const n = Math.hypot(vx, vy, vz)
      expect(Math.sin(yaw) * h).toBeCloseTo(vx / n, 6)
      expect(y).toBeCloseTo(vy / n, 6)
      expect(Math.cos(yaw) * h).toBeCloseTo(vz / n, 6)
    }
  })
})
