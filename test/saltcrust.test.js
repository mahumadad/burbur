import { describe, it, expect } from 'vitest'
import { createCrust, stepCrust } from '../src/sim/saltcrust.js'
import { CONFIG } from '../src/worlds/salar/definition.js'

const P = CONFIG.crust

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const build = (seed = 7) => createCrust(P, seeded(seed))

function inside(poly, x, z) {
  let odd = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j]
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd
  }
  return odd
}

const dry = () => false
const wet = () => true
const setAll = (crust, v) => { for (const e of crust.edges) e.crack = v }

describe('costra de sal: polígonos', () => {
  const crust = build()

  it('cada punto del disco cae en un solo polígono, el de la semilla más cercana', () => {
    const r = seeded(3)
    for (let k = 0; k < 500; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * P.radius * 0.85
      const x = Math.cos(a) * d, z = Math.sin(a) * d
      const holders = crust.cells.filter((c) => inside(c.poly, x, z))
      expect(holders).toHaveLength(1)
      const nearest = crust.cells.reduce((best, c) => (
        Math.hypot(c.x - x, c.z - z) < Math.hypot(best.x - x, best.z - z) ? c : best))
      expect(holders[0]).toBe(nearest)
    }
  })

  it('son irregulares: cambian la cantidad de lados y el largo de los bordes', () => {
    const sides = new Set(crust.cells.map((c) => c.poly.length))
    expect(sides.size).toBeGreaterThanOrEqual(3)
    const lens = crust.edges.map((e) => Math.hypot(e.bx - e.ax, e.bz - e.az))
    const mean = lens.reduce((a, b) => a + b, 0) / lens.length
    const dev = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length)
    expect(dev / mean).toBeGreaterThan(0.25)
  })

  it('cada borde interior aparece una sola vez y lo comparten dos celdas', () => {
    const keys = new Set(crust.edges.map((e) => `${e.mx.toFixed(3)},${e.mz.toFixed(3)}`))
    expect(keys.size).toBe(crust.edges.length)
    const interior = crust.edges.filter((e) => Math.hypot(e.mx, e.mz) < P.radius * 0.8)
    expect(interior.length).toBeGreaterThan(200)
    for (const e of interior) expect(e.cells).toHaveLength(2)
  })

  it('es determinista con el mismo azar', () => {
    const a = build(11), b = build(11)
    expect(a.edges.map((e) => [e.ax, e.az, e.bx, e.bz])).toEqual(b.edges.map((e) => [e.ax, e.az, e.bx, e.bz]))
  })
})

describe('crestas de sal', () => {
  const crust = build()
  const points = crust.edges.flatMap((e) => e.ridge)
  const inner = crust.edges.flatMap((e) => e.ridge.slice(1, -1))
  const raised = points.filter((p) => p.h > 0)

  it('cada borde es una línea quebrada que une sus dos esquinas', () => {
    for (const e of crust.edges) {
      expect(e.ridge.length).toBeGreaterThanOrEqual(3)
      const first = e.ridge[0], last = e.ridge.at(-1)
      expect([first.x, first.z]).toEqual([e.ax, e.az])
      expect([last.x, last.z]).toEqual([e.bx, e.bz])
    }
    const off = (e, p) => Math.abs((e.bx - e.ax) * (p.z - e.az) - (e.bz - e.az) * (p.x - e.ax)) / Math.hypot(e.bx - e.ax, e.bz - e.az)
    const worst = Math.max(...crust.edges.flatMap((e) => e.ridge.map((p) => off(e, p))))
    expect(worst).toBeGreaterThan(0.1)
    expect(worst).toBeLessThanOrEqual(P.ridge.wander + 1e-9)
  })

  it('son bajas, de alto y ancho muy variables', () => {
    const hs = raised.map((p) => p.h), ws = raised.map((p) => p.w)
    expect(Math.max(...hs)).toBeLessThanOrEqual(0.45)
    expect(Math.max(...hs) / Math.min(...hs)).toBeGreaterThan(2)
    expect(Math.max(...ws) / Math.min(...ws)).toBeGreaterThan(2)
  })

  it('tienen cortes y cristales', () => {
    const cuts = inner.filter((p) => p.h === 0).length / inner.length
    expect(cuts).toBeGreaterThan(0.05)
    expect(cuts).toBeLessThan(0.3)
    const crystals = points.filter((p) => p.crystal > 0)
    expect(crystals.length).toBeGreaterThan(points.length * 0.08)
    expect(crystals.length).toBeLessThan(points.length * 0.4)
  })
})

describe('grietas', () => {
  it('el salar parte seco y agrietado', () => {
    for (const e of build().edges) expect(e.crack).toBe(1)
  })

  it('se marca al secarse, cada borde a su ritmo', () => {
    const c = build()
    setAll(c, 0)
    stepCrust(c, P, 2, dry)
    for (const e of c.edges) {
      expect(e.crack).toBeGreaterThan(0)
      expect(e.crack).toBeLessThan(1)
    }
    expect(new Set(c.edges.map((e) => e.crack.toFixed(3))).size).toBeGreaterThan(20)
    stepCrust(c, P, 1000, dry)
    for (const e of c.edges) expect(e.crack).toBe(1)
  })

  it('se borra al inundarse', () => {
    const c = build()
    stepCrust(c, P, 1, wet)
    for (const e of c.edges) expect(e.crack).toBeLessThan(1)
    stepCrust(c, P, 1000, wet)
    for (const e of c.edges) expect(e.crack).toBe(0)
  })

  it('solo se borra donde hay agua', () => {
    const c = build()
    stepCrust(c, P, 1000, (e) => e.mx > 0)
    for (const e of c.edges) expect(e.crack).toBe(e.mx > 0 ? 0 : 1)
  })

  it('avanza según dt, no por cuadro', () => {
    const a = build(), b = build()
    setAll(a, 0); setAll(b, 0)
    stepCrust(a, P, 2, dry)
    for (let i = 0; i < 20; i++) stepCrust(b, P, 0.1, dry)
    for (let i = 0; i < a.edges.length; i++) expect(b.edges[i].crack).toBeCloseTo(a.edges[i].crack, 6)
  })

  it('avisa solo cuando algo cambió', () => {
    const c = build()
    expect(stepCrust(c, P, 0.1, dry)).toBe(false)
    expect(stepCrust(c, P, 0.1, wet)).toBe(true)
  })
})
