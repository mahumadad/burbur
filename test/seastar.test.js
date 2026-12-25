import { describe, it, expect } from 'vitest'
import { createSeastar, updateSeastar, regrowMussels, SEASTAR_CFG } from '../src/sim/seastar.js'
import { rockHeight, seedMusselPatches } from '../src/sim/bowl.js'
import { CONFIG } from '../src/config.js'

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function seeded(seed = 1) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

describe('updateSeastar', () => {
  it('se acerca al parche de choritos (quimiotaxis)', () => {
    const star = createSeastar(0, 0)
    const patches = [{ x: 20, z: 0, count: 5 }]
    const d0 = dist(star, patches[0])
    for (let i = 0; i < 20; i++) updateSeastar(star, patches, 0.1, SEASTAR_CFG)
    expect(dist(star, patches[0])).toBeLessThan(d0)
  })

  it('prefiere el parche más denso aunque esté algo más lejos', () => {
    const star = createSeastar(0, 0)
    const patches = [{ x: 10, z: 0, count: 1 }, { x: -14, z: 0, count: 40 }]
    for (let i = 0; i < 20; i++) updateSeastar(star, patches, 0.1, SEASTAR_CFG)
    expect(star.x).toBeLessThan(0) // se fue hacia el parche denso (−x)
  })

  it('come al llegar y consume una unidad del parche', () => {
    const star = createSeastar(0, 0)
    const patches = [{ x: 3, z: 0, count: 5 }]
    let ate = -1
    for (let i = 0; i < 200 && ate < 0; i++) ate = updateSeastar(star, patches, 0.1, SEASTAR_CFG)
    expect(ate).toBe(0)
    expect(patches[0].count).toBe(4)
  })

  it('tras comer respeta el refractario antes de volver a comer', () => {
    const star = createSeastar(0, 0)
    const patches = [{ x: 1, z: 0, count: 9 }]
    let ate = -1
    for (let i = 0; i < 200 && ate < 0; i++) ate = updateSeastar(star, patches, 0.1, SEASTAR_CFG)
    expect(ate).toBe(0)
    // Justo después NO puede comer de nuevo aunque esté encima.
    let second = -1
    for (let i = 0; i < 50; i++) {
      const r = updateSeastar(star, patches, 0.1, SEASTAR_CFG)
      if (r >= 0) second = r
    }
    expect(second).toBe(-1)
    expect(patches[0].count).toBe(8)
  })

  it('ignora parches vacíos y los que están fuera del radio de olfato', () => {
    const star = createSeastar(0, 0)
    const patches = [{ x: 5, z: 0, count: 0 }, { x: 500, z: 0, count: 30 }]
    const before = { x: star.x, z: star.z }
    for (let i = 0; i < 30; i++) updateSeastar(star, patches, 0.1, SEASTAR_CFG)
    expect(star.x).toBeCloseTo(before.x, 6)
    expect(star.z).toBeCloseTo(before.z, 6)
  })
})

describe('updateSeastar sobre la roca', () => {
  const rampa = (x) => Math.max(0, x - 5)   // plano y luego pendiente de 45°

  it('no come a una presa que está muy por encima aunque coincida en planta', () => {
    const star = createSeastar(3, 0)
    const patches = [{ x: 3, y: 18, z: 0, count: 5 }]
    let comidas = 0
    for (let i = 0; i < 600; i++) if (updateSeastar(star, patches, 0.1, SEASTAR_CFG, () => 0) >= 0) comidas++
    expect(comidas).toBe(0)
    expect(patches[0].count).toBe(5)
  })

  it('trepa la roca, siempre apoyada, y al comer está a eatRadius en 3D', () => {
    const star = createSeastar(0, 0, 0)
    const patches = [{ x: 20, y: 15, z: 0, count: 5 }]
    let ate = -1, despegue = 0, avance = 0
    for (let i = 0; i < 600 && ate < 0; i++) {
      const antes = { x: star.x, y: star.y, z: star.z }
      ate = updateSeastar(star, patches, 0.1, SEASTAR_CFG, rampa)
      despegue = Math.max(despegue, Math.abs(star.y - rampa(star.x, star.z)))
      avance = Math.max(avance, dist3(star, antes))
    }
    expect(ate).toBe(0)
    expect(dist3(star, patches[0])).toBeLessThanOrEqual(SEASTAR_CFG.eatRadius)
    expect(despegue).toBeLessThan(1e-6)
    expect(avance).toBeLessThanOrEqual(SEASTAR_CFG.crawlSpeed * 0.1 * 1.05)
  })

  it('con la geometría real de la poza, al menos 95% de 200 pozas comen en 10 min', () => {
    const P = CONFIG.tidepool
    const ground = (x, z) => rockHeight(P, x, z)
    const rand = seeded(11)
    let comieron = 0, lejos = 0
    for (let poza = 0; poza < 200; poza++) {
      const patches = seedMusselPatches(P, P.mussels.patches, P.mussels.perPatch, rand)
      const stars = [0, 1].map(() => {
        const a = rand() * Math.PI * 2, r = rand() * P.bowlRadius * 0.45
        const x = Math.cos(a) * r, z = Math.sin(a) * r
        return createSeastar(x, z, ground(x, z))
      })
      let comio = false
      for (let t = 0; t < 600 && !comio; t += 0.1) {
        for (const s of stars) {
          const i = updateSeastar(s, patches, 0.1, SEASTAR_CFG, ground)
          if (i < 0) continue
          comio = true
          lejos = Math.max(lejos, dist3(s, patches[i]))
        }
      }
      if (comio) comieron++
    }
    expect(comieron).toBeGreaterThanOrEqual(190)
    expect(lejos).toBeLessThanOrEqual(SEASTAR_CFG.eatRadius)
  })
})

describe('regrowMussels', () => {
  it('el banco comido se repuebla lento y no pasa de su tamaño original', () => {
    const patches = [{ x: 0, y: 0, z: 0, count: 20, max: 26, regrow: 0 }]
    for (let i = 0; i < 100; i++) regrowMussels(patches, 0.1, SEASTAR_CFG)   // 10 s
    expect(patches[0].count).toBe(20)
    for (let i = 0; i < 1100; i++) regrowMussels(patches, 0.1, SEASTAR_CFG)  // 2 min en total
    expect(patches[0].count).toBe(21)
    for (let i = 0; i < 20000; i++) regrowMussels(patches, 0.1, SEASTAR_CFG)
    expect(patches[0].count).toBe(26)
  })
})
