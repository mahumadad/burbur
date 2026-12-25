import { describe, it, expect } from 'vitest'
import { CONFIG } from '../src/config.js'
import { createSchools, updateSchools } from '../src/sim/fish.js'
import { createRoamers, updateRoamers } from '../src/sim/wander.js'
import {
  wallNominal, wallRadius, wallSurfaceRadius, bedHeight, rockHeight,
  bedSpot, benthosPoint, fishPoint, seedMusselPatches,
} from '../src/sim/bowl.js'

const P = CONFIG.tidepool

function seeded(seed = 1) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

/** Porcentaje de puntos que quedan detrás de la pared (fuera del radio seguro). */
function fuera(puntos) {
  const n = puntos.filter((p) => Math.hypot(p.x, p.z) > wallRadius(P, p.y) + 1e-9).length
  return (100 * n) / puntos.length
}

describe('pared de la taza', () => {
  it('el radio seguro queda por dentro de la pared con relieve, a cualquier altura', () => {
    let peor = Infinity
    for (let i = 0; i <= 360; i++) {
      for (let j = 0; j <= 48; j++) {
        const y = P.bedY + (P.wallTop - P.bedY) * (j / 48)
        peor = Math.min(peor, wallSurfaceRadius(P, (i / 360) * Math.PI * 2, y) - wallRadius(P, y))
      }
    }
    expect(peor).toBeGreaterThanOrEqual(0)
    expect(wallRadius(P, P.wallTop)).toBeLessThan(wallNominal(P, P.wallTop))
  })

  it('la superficie de roca es el lecho al centro y sube por la pared', () => {
    expect(rockHeight(P, 0, 0)).toBeCloseTo(bedHeight(P, 0, 0), 9)
    const r = 50
    expect(rockHeight(P, r, 0)).toBeGreaterThan(bedHeight(P, r, 0) + 10)
  })

  it('la superficie de roca es continua (se puede trepar sin saltos)', () => {
    let salto = 0
    for (let a = 0; a < 6.28; a += 0.05) {
      let prev = rockHeight(P, 0, 0)
      for (let r = 0.25; r <= 55; r += 0.25) {
        const y = rockHeight(P, Math.cos(a) * r, Math.sin(a) * r)
        salto = Math.max(salto, Math.abs(y - prev))
        prev = y
      }
    }
    expect(salto).toBeLessThan(1.5)
  })
})

describe('nada queda detrás de la pared', () => {
  it('lecho: bolones y matas sembradas', () => {
    const rand = seeded(1)
    const puntos = Array.from({ length: 5000 }, () => bedSpot(P, rand))
    expect(fuera(puntos)).toBe(0)
    for (const p of puntos.slice(0, 50)) expect(p.y).toBeCloseTo(bedHeight(P, p.x, p.z) + 0.5, 9)
  })

  it('bentos caminando: dentro y apoyado en el relieve del lecho', () => {
    const rand = seeded(2)
    const rs = createRoamers(CONFIG.wander, 18, rand)
    const puntos = []
    for (let i = 0; i < 6000; i++) {
      updateRoamers(rs, CONFIG.wander, 0.03, rand, i * 0.03)
      if (i % 20 === 0) for (const r of rs) puntos.push(benthosPoint(P, r.x, r.z))
    }
    expect(fuera(puntos)).toBe(0)
    for (const p of puntos) expect(p.y).toBeCloseTo(bedHeight(P, p.x, p.z) + 0.8, 9)
  })

  it('cardumen', () => {
    const rand = seeded(3)
    const sc = createSchools(P.fish, rand)
    const puntos = []
    for (let i = 0; i < 3000; i++) {
      updateSchools(sc, P.fish, 0.03, rand)
      if (i % 20 === 0) for (const f of sc.fish) puntos.push(fishPoint(P, f))
    }
    expect(fuera(puntos)).toBe(0)
  })
})

describe('bancos de choritos', () => {
  it('quedan bajo la pleamar, sobre la roca y por delante de la pared', () => {
    const rand = seeded(4)
    for (let poza = 0; poza < 100; poza++) {
      for (const b of seedMusselPatches(P, P.mussels.patches, P.mussels.perPatch, rand)) {
        expect(b.y).toBeLessThanOrEqual(P.surfaceMax - 1.5)
        expect(b.y).toBeCloseTo(rockHeight(P, b.x, b.z), 6)
        expect(Math.hypot(b.x, b.z)).toBeLessThanOrEqual(wallSurfaceRadius(P, Math.atan2(b.z, b.x), b.y) + 0.5)
      }
    }
  })
})
