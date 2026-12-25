import { describe, it, expect } from 'vitest'
import {
  createLife, stepLife, fleeLife, floorAt, createFall, stepFall, startFall, threatsOf,
} from '../src/sim/ventLife.js'
import { CONFIG, slotClass } from '../src/worlds/vent/definition.js'

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const make = (seed = 21) => createLife(CONFIG, slotClass, seeded(seed))
const noFood = () => createFall(CONFIG, seeded(1))
function run(life, seconds, dt, fall = noFood(), rand = seeded(22)) {
  for (let i = 0; i < Math.round(seconds / dt); i++) stepLife(life, CONFIG, dt, fall, rand)
}
const radial = (c) => Math.hypot(c.x, c.z)

describe('fauna de la fumarola', () => {
  it('crea los 18 individuos con la clase de su slot', () => {
    const life = make()
    expect(life).toHaveLength(18)
    life.forEach((c, i) => expect(c.type).toBe(slotClass(i)))
  })

  it('tras varios minutos sigue dentro del campo y sobre el fondo', () => {
    const life = make()
    const rand = seeded(23)
    for (let k = 0; k < 3000; k++) {
      stepLife(life, CONFIG, 0.1, noFood(), rand)
      for (const c of life) {
        expect(radial(c)).toBeLessThanOrEqual(CONFIG.field.radius + 0.5)
        expect(c.y).toBeGreaterThanOrEqual(floorAt(CONFIG, c.x, c.z) - 1e-6)
        expect(c.y).toBeLessThanOrEqual(CONFIG.floorY + 24)
      }
    }
  })

  it('cada clase se mueve', () => {
    const life = make()
    const before = life.map((c) => [c.x, c.y, c.z])
    run(life, 60, 0.05)
    for (const type of ['crab', 'shrimp', 'fish', 'octopus']) {
      const moved = life.map((c, i) => (c.type === type
        ? Math.hypot(c.x - before[i][0], c.y - before[i][1], c.z - before[i][2]) : 0))
      expect(Math.max(...moved)).toBeGreaterThan(0.5)
    }
  })

  it('nadie se mete dentro de una chimenea, ni huyendo ni yendo a comer', () => {
    const life = make()
    const rand = seeded(24)
    const fall = noFood()
    let inside = 0
    for (let k = 0; k < 6000; k++) {
      if (k % 900 === 0) {
        startFall(fall, CONFIG, 'foodfall', rand)
        fall.landed = true
        fall.y = floorAt(CONFIG, fall.x, fall.z)
      }
      if (k % 700 === 0) fleeLife(life, 1)
      stepLife(life, CONFIG, 0.1, fall, rand)
      for (const c of life) {
        for (const ch of CONFIG.chimneys) if (Math.hypot(c.x - ch.x, c.z - ch.z) < ch.baseR) inside++
      }
    }
    expect(inside).toBe(0)
  })

  it('el pulpo posado no deja ningún penacho escondido', () => {
    for (const [x, z] of CONFIG.life.perches) {
      for (const cluster of CONFIG.worms.clusters) {
        expect(Math.hypot(x - cluster.x, z - cluster.z) - cluster.r).toBeGreaterThan(CONFIG.worms.octopusScare)
      }
    }
  })

  it('peces y camarones avanzan según dt', () => {
    const a = make(), b = make()
    run(a, 5, 1 / 120); run(b, 5, 1 / 30)
    for (let i = 0; i < 18; i++) {
      const moving = a[i].type === 'fish' || a[i].type === 'shrimp'
      const gap = moving ? Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y, a[i].z - b[i].z) : 0
      expect(gap).toBeLessThan(0.2)
    }
  })

  it('al asustarse se abren hacia afuera y después vuelven', () => {
    const calm = make(), scared = make()
    fleeLife(scared, 1)
    run(calm, 1, 0.05); run(scared, 1, 0.05)
    const fish = calm.findIndex((c) => c.type === 'fish')
    expect(radial(scared[fish])).toBeGreaterThan(radial(calm[fish]) + 0.5)
    run(calm, 30, 0.05); run(scared, 30, 0.05)
    expect(Math.abs(radial(scared[fish]) - radial(calm[fish]))).toBeLessThan(0.1)
  })

  it('las amenazas para los gusanos son los animales grandes', () => {
    const life = make()
    const big = life.filter((c) => c.type === 'fish' || c.type === 'octopus')
    expect(threatsOf(life, CONFIG)).toHaveLength(big.length)
  })
})

describe('caída de alimento', () => {
  it('es muy rara: el primer minuto no cae nada', () => {
    const rand = seeded(31)
    const fall = createFall(CONFIG, rand)
    let started = 0
    for (let i = 0; i < 600; i++) if (stepFall(fall, CONFIG, 0.1, rand)) started++
    expect(started).toBe(0)
  })

  it('entra desde arriba, se hunde hasta el fondo y la consumen', () => {
    const rand = seeded(32)
    const fall = createFall(CONFIG, rand)
    startFall(fall, CONFIG, 'whalefall', rand)
    expect(fall.active).toBe(true)
    const top = fall.y
    expect(top).toBeGreaterThan(CONFIG.floorY + 15)
    for (let i = 0; i < 100; i++) stepFall(fall, CONFIG, 0.1, rand)
    expect(fall.y).toBeLessThan(top)
    for (let i = 0; i < 600; i++) stepFall(fall, CONFIG, 0.1, rand)
    expect(fall.landed).toBe(true)
    expect(fall.y).toBeCloseTo(floorAt(CONFIG, fall.x, fall.z), 5)
    let consumed = false
    for (let i = 0; i < 2000; i++) {
      stepFall(fall, CONFIG, 0.1, rand)
      consumed ||= !fall.active
    }
    expect(consumed).toBe(true)
  })

  it('los cangrejos caminan hacia lo que cayó', () => {
    const life = make()
    const fall = noFood()
    startFall(fall, CONFIG, 'foodfall', seeded(33))
    fall.landed = true
    fall.y = floorAt(CONFIG, fall.x, fall.z)
    const gap = () => life.filter((c) => c.type === 'crab')
      .reduce((n, c) => n + Math.hypot(c.x - fall.x, c.z - fall.z), 0)
    const before = gap()
    run(life, 20, 0.05, fall)
    expect(gap()).toBeLessThan(before * 0.6)
  })
})
