import { describe, it, expect } from 'vitest'
import { createCluster, mushroomGeometry, createSpore, updateSpores } from '../src/sim/pleurotus.js'

function seeded(seed = 3) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const puntos = (tris) => tris.flatMap((t) => t.p)
const alcance = (pts) => Math.max(...pts.map((p) => Math.hypot(p[0], p[1], p[2])))
/** Geometría de un hongo maduro del racimo, sin giro propio. */
const maduro = (deformed = false, grow = 1) => mushroomGeometry({ size: 1, yaw: 0, tilt: 0, delay: 0 }, grow, deformed)

describe('racimo de Pleurotus', () => {
  it('es un racimo: varios hongos de tamaños y momentos distintos', () => {
    const c = createCluster(seeded())
    expect(c.length).toBeGreaterThanOrEqual(5)
    expect(new Set(c.map((m) => m.size.toFixed(2))).size).toBeGreaterThan(3)
    expect(new Set(c.map((m) => m.delay.toFixed(2))).size).toBeGreaterThan(3)
    for (const m of c) expect(m.delay).toBeLessThan(0.5)
  })

  it('sombrero en abanico con volumen y pie corto y excéntrico', () => {
    const g = maduro()
    expect(g.stemLength).toBeLessThan(g.capRadius * 0.6)
    const [sx, , sz] = g.stemTop
    const borde = g.margin
    // El sombrero se abre hacia un lado del pie, no lo rodea entero.
    const angulos = borde.map((p) => Math.atan2(p[2] - sz, p[0] - sx))
    const arco = Math.max(...angulos) - Math.min(...angulos)
    expect(arco).toBeGreaterThan(Math.PI)
    expect(arco).toBeLessThan(Math.PI * 1.7)
    const centro = borde.reduce((a, p) => a + p[0], 0) / borde.length
    expect(centro - sx).toBeGreaterThan(g.capRadius * 0.25)
    const tapa = puntos(g.top), abajo = puntos(g.under)
    const media = (l) => l.reduce((a, p) => a + p[1], 0) / l.length
    expect(media(tapa) - media(abajo)).toBeGreaterThan(g.capRadius * 0.08)
  })

  it('láminas por debajo del sombrero, desde el pie hasta el borde', () => {
    const g = maduro()
    expect(g.gills.length).toBeGreaterThan(8)
    const techo = Math.max(...puntos(g.top).map((p) => p[1]))
    for (const [a, b] of g.gills) {
      expect(a[1]).toBeLessThan(techo)
      expect(b[1]).toBeLessThan(techo)
      expect(Math.hypot(b[0] - g.stemTop[0], b[2] - g.stemTop[2])).toBeGreaterThan(g.capRadius * 0.6)
    }
  })

  it('crece por etapas: de primordio a abanico abierto', () => {
    const tam = [0.1, 0.35, 0.6, 1].map((grow) => alcance(puntos(maduro(false, grow).top)))
    for (let i = 1; i < tam.length; i++) expect(tam[i]).toBeGreaterThan(tam[i - 1])
    expect(maduro(false, 0.1).capRadius).toBeLessThan(maduro(false, 1).capRadius * 0.3)
    expect(maduro(false, 0).top.length).toBe(0)
  })

  it('el deforme es pie largo sin sombrero', () => {
    const normal = maduro(), deforme = maduro(true)
    expect(deforme.stemLength).toBeGreaterThan(normal.stemLength * 3)
    expect(deforme.capRadius).toBeLessThan(normal.capRadius * 0.2)
    expect(deforme.gills.length).toBe(0)
  })
})

describe('esporas', () => {
  it('derivan con el viento mientras caen', () => {
    const rand = seeded(9)
    for (const windDir of [0, Math.PI / 2, 4]) {
      const list = Array.from({ length: 60 }, () => createSpore([0, 30, 0], rand))
      for (let i = 0; i < 40; i++) updateSpores(list, 0.05, windDir, rand)
      expect(list.length).toBe(60)
      const media = list.reduce((a, s) => [a[0] + s.x / 60, a[1] + s.y / 60, a[2] + s.z / 60], [0, 0, 0])
      expect(media[0] * Math.cos(windDir) + media[2] * Math.sin(windDir)).toBeGreaterThan(4)
      expect(media[1]).toBeLessThan(30)
    }
  })

  it('desaparecen al envejecer o tocar el suelo', () => {
    const rand = seeded(2)
    const list = [createSpore([0, 1, 0], rand), createSpore([0, 500, 0], rand)]
    for (let i = 0; i < 200; i++) updateSpores(list, 0.05, 0, rand)
    expect(list.length).toBe(0)
  })
})
