import { describe, it, expect } from 'vitest'
import { CONFIG } from '../src/config.js'
import { createKelp, writeKelp, KELP_SECTIONS } from '../src/sim/kelp.js'
import { bedSpot, wallRadius } from '../src/sim/bowl.js'

const P = CONFIG.tidepool
const CAP = P.surfaceMin - 1.2

function seeded(seed = 1) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

function mata() {
  const rand = seeded(5)
  const bases = Array.from({ length: P.algae }, () => bedSpot(P, rand))
  const kelp = createKelp(bases, rand)
  const pos = new Float32Array(kelp.vertexCount * 3)
  return { kelp, pos }
}

/** Centro y ancho de la sección `k` de la cinta `n`. */
function section(pos, n, k) {
  const i = (n * KELP_SECTIONS + k) * 9   // izquierda, centro, derecha
  return {
    c: [pos[i + 3], pos[i + 4], pos[i + 5]],
    width: Math.hypot(pos[i] - pos[i + 6], pos[i + 1] - pos[i + 7], pos[i + 2] - pos[i + 8]),
  }
}

describe('cochayuyo en cintas', () => {
  it('cada cinta es una malla continua: los triángulos unen secciones vecinas', () => {
    const { kelp } = mata()
    expect(kelp.straps.length).toBeGreaterThan(0)
    expect(kelp.index.length).toBe(kelp.straps.length * (KELP_SECTIONS - 1) * 12)
    for (let i = 0; i < kelp.index.length; i += 3) {
      const t = [kelp.index[i], kelp.index[i + 1], kelp.index[i + 2]].map((v) => Math.floor(v / 3))
      expect(Math.max(...t) - Math.min(...t)).toBe(1)
    }
  })

  it('base anclada, punta más angosta y con vaivén, sin salir del agua ni de la taza', () => {
    const { kelp, pos } = mata()
    const antes = []
    writeKelp(P, kelp, pos, 0, 1, CAP)
    for (let n = 0; n < kelp.straps.length; n++) antes.push(section(pos, n, KELP_SECTIONS - 1).c)
    let movidas = 0, salto = 0, fuera = 0, alto = -Infinity
    for (let t = 0; t < 40; t += 0.7) {
      writeKelp(P, kelp, pos, t, 1, CAP)
      for (let n = 0; n < kelp.straps.length; n++) {
        const base = section(pos, n, 0)
        expect(base.c[0]).toBeCloseTo(kelp.straps[n].base.x, 4)
        expect(base.c[2]).toBeCloseTo(kelp.straps[n].base.z, 4)
        for (let k = 0; k < KELP_SECTIONS; k++) {
          const s = section(pos, n, k)
          if (k) salto = Math.max(salto, Math.hypot(...s.c.map((v, j) => v - section(pos, n, k - 1).c[j])))
          fuera = Math.max(fuera, Math.hypot(s.c[0], s.c[2]) - wallRadius(P, s.c[1]))
          alto = Math.max(alto, s.c[1])
        }
        const punta = section(pos, n, KELP_SECTIONS - 1)
        expect(punta.width).toBeLessThan(section(pos, n, 2).width * 0.6)
        if (Math.hypot(punta.c[0] - antes[n][0], punta.c[2] - antes[n][2]) > 0.3) movidas++
      }
    }
    expect(movidas).toBeGreaterThan(0)
    expect(salto).toBeLessThan(3.5)
    expect(fuera).toBeLessThanOrEqual(1e-3)
    expect(alto).toBeLessThanOrEqual(CAP + 1e-4)
  })

  it('degradado olivo en la base a dorado en la punta', () => {
    const { kelp } = mata()
    const col = (k) => Array.from(kelp.colors.slice(k * 9 + 3, k * 9 + 6))
    const base = col(1), punta = col(KELP_SECTIONS - 1)
    expect(base[1]).toBeGreaterThan(base[0])      // olivo: más verde que rojo
    expect(punta[0]).toBeGreaterThan(punta[1])    // dorado
    expect(punta[0]).toBeGreaterThan(base[0] * 2)
  })
})
