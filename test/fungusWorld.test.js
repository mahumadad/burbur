import { describe, it, expect, beforeAll } from 'vitest'
import { CONFIG } from '../src/config.js'
import { createFungusSim } from '../src/sim/fungusWorld.js'
import { createEcosystem, FUNGUS_PROFILE } from '../src/sim/ecosystem.js'
import { createFruiting, updateFruiting } from '../src/sim/fruiting.js'
import { networkStats } from '../src/sim/mycelium.js'

const cc = CONFIG.fungus
const DT = 0.2
const MIN20 = Math.round(1200 / DT)
// Una fauna visible sin nematodos: la caza no puede depender del sorteo de nombres.
const NAMES = ['colémbolo', 'ácaro', 'lombriz', 'milpiés', 'babosa', 'tijereta', 'colémbolo', 'ácaro', 'lombriz', 'babosa']

function seeded(seed = 1) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

function world(seed) {
  const rand = seeded(seed)
  const eco = createEcosystem(CONFIG.ecosystem, rand)
  eco.setProfile(FUNGUS_PROFILE)
  const sim = createFungusSim(CONFIG, { names: NAMES, rand })
  return { sim, eco, run: () => sim.step(DT, eco.update(DT)) }
}

/** Celdas de 0.04 ocupadas por la red sobre el disco del mundo. */
function coverage(net) {
  const occ = new Set()
  for (const n of net.nodes) if (n.alive) occ.add(Math.floor(n.x / 0.04) + ',' + Math.floor(n.z / 0.04))
  return occ.size
}

/** Fracción cubierta en cada tercio del ancho del tronco: [flanco, cresta, flanco]. */
function thirds(sim) {
  const { shape, net } = sim
  const C = 0.025, R = shape.logR
  const key = (u, v) => Math.floor((u + shape.halfLen) / C) + ',' + Math.floor((v + R) / C)
  const occ = new Set()
  for (const n of net.nodes) {
    if (!n.alive) continue
    const [u, v] = shape.worldToUV(n.x, n.z)
    if (shape.insideLog(u, v)) occ.add(key(u, v))
  }
  const total = [0, 0, 0], full = [0, 0, 0]
  for (let u = -shape.halfLen; u < shape.halfLen; u += C) {
    for (let v = -R; v < R; v += C) {
      if (!shape.insideLog(u + C / 2, v + C / 2)) continue
      const k = Math.min(2, Math.floor((v + C / 2 + R) / ((2 * R) / 3)))
      total[k]++
      if (occ.has(key(u + C / 2, v + C / 2))) full[k]++
    }
  }
  return full.map((f, k) => f / total[k])
}

describe('el micelio a lo largo de 20 minutos (geometría real)', () => {
  const muestras = []      // una cada 15 s
  let sim, eventos = [], tipsMinuto1 = 0

  beforeAll(() => {
    const w = world(7)
    sim = w.sim
    for (let i = 1; i <= MIN20; i++) {
      const out = w.run()
      for (const e of out.events) eventos.push({ ...e, t: i * DT })
      if (i === Math.round(60 / DT)) tipsMinuto1 = networkStats(sim.net).tips
      if (i % Math.round(15 / DT) === 0) {
        const st = networkStats(sim.net)
        muestras.push({ t: i * DT, cov: coverage(sim.net), tips: st.tips, byColony: st.byColony, thirds: thirds(sim) })
      }
    }
  }, 600000)

  it('toma el tronco de a poco: al minuto 1 usa menos de la mitad del tope de puntas', () => {
    expect(tipsMinuto1).toBeGreaterThan(0)
    expect(tipsMinuto1).toBeLessThan(cc.mycelium.maxTips / 2)
    const alMinuto = muestras.find((m) => Math.abs(m.t - 60) < DT / 2).cov
    expect(Math.max(...muestras.map((m) => m.cov))).toBeGreaterThan(alMinuto * 1.5)
  })

  it('las dos colonias siguen vivas a los 20 minutos', () => {
    const fin = muestras.at(-1).byColony
    expect(fin[0].nodes).toBeGreaterThan(100)
    expect(fin[1].nodes).toBeGreaterThan(100)
  })

  it('entre los minutos 5 y 20 se retira y vuelve a brotar', () => {
    const w = muestras.filter((m) => m.t >= 300).map((m) => m.cov)
    expect((Math.max(...w) - Math.min(...w)) / Math.max(...w)).toBeGreaterThan(0.2)
    for (const c of [0, 1]) {
      const serie = muestras.filter((m) => m.t >= 180).map((m) => m.byColony[c]?.nodes ?? 0)
      let pico = 0, fondo = Infinity, retiradas = 0, rebrotes = 0, bajando = false
      for (const n of serie) {
        if (!bajando) {
          pico = Math.max(pico, n)
          if (n < pico * 0.75) { bajando = true; retiradas++; fondo = n }
        } else {
          fondo = Math.min(fondo, n)
          if (n > fondo * 1.25) { bajando = false; rebrotes++; pico = n }
        }
      }
      expect(retiradas, `retiradas de la colonia ${c}`).toBeGreaterThan(0)
      expect(rebrotes, `rebrotes de la colonia ${c}`).toBeGreaterThan(0)
    }
  })

  it('el frente no se queda pegado al tope: las puntas se apagan y vuelven', () => {
    const puntas = muestras.filter((m) => m.t >= 300).map((m) => m.tips)
    expect(Math.min(...puntas)).toBeLessThan(Math.max(...puntas) * 0.6)
  })

  it('los flancos no quedan pelados frente a la cresta', () => {
    const tarde = muestras.filter((m) => m.t >= 180)
    const media = [0, 1, 2].map((k) => tarde.reduce((a, m) => a + m.thirds[k], 0) / tarde.length)
    expect(media[0]).toBeGreaterThan(media[1] * 0.6)
    expect(media[2]).toBeGreaterThan(media[1] * 0.6)
  })

  it('la caza aporta la mayor parte del nitrógeno', () => {
    const { hunted, absorbed, traps } = sim.nitrogen
    expect(traps).toBeGreaterThan(0)
    expect(hunted / (hunted + absorbed)).toBeGreaterThan(0.6)
  })

  it('el aviso de trampa tiene cadencia mínima, sin perder nitrógeno', () => {
    const avisos = eventos.filter((e) => e.kind === 'trap')
    expect(avisos.length).toBeGreaterThan(1)
    for (let i = 1; i < avisos.length; i++) expect(avisos[i].t - avisos[i - 1].t).toBeGreaterThanOrEqual(30 - DT)
    expect(sim.nitrogen.traps).toBeGreaterThan(avisos.length)
    expect(sim.nitrogen.hunted).toBeCloseTo(sim.nitrogen.traps * cc.fruiting.trapNitrogen, 6)
  })

  it('el tronco se descompone: la corteza empieza a desprenderse', () => {
    expect(sim.decayClass()).toBeGreaterThan(1)
    expect(sim.sub.barkPeel).toBeGreaterThan(0.1)
  })
})

describe('fructificación en una sesión típica', () => {
  it('la primera llega antes de 10 minutos (mediana de 5 sesiones)', () => {
    const tiempos = []
    for (let seed = 1; seed <= 5; seed++) {
      const w = world(seed * 101)
      let primera = Infinity
      for (let i = 1; i <= MIN20 / 2 && primera === Infinity; i++) {
        if (w.run().events.some((e) => e.type === 'fruiting')) primera = i * DT
      }
      tiempos.push(primera)
    }
    tiempos.sort((a, b) => a - b)
    expect(tiempos[2]).toBeLessThan(600)
  }, 600000)

  it('entre 10 % y 25 % salen deformes, con el clima real', () => {
    let total = 0, deformes = 0
    for (let r = 1; r <= 300; r++) {
      const rand = seeded(r * 7919)
      const eco = createEcosystem(CONFIG.ecosystem, rand)
      eco.setProfile(FUNGUS_PROFILE)
      const fr = createFruiting(cc.fruiting)
      for (let t = 0; t < 1800; t += 0.5) {
        const s = eco.update(0.5), antes = fr.stage
        updateFruiting(fr, cc.fruiting, 0.5, {
          nitrogen: 99, temperature: s.temperature,
          moisture: Math.min(1, s.fog * 0.6 + s.rain * 0.6), co2: 1 - s.activity, light: s.gain,
        })
        if (antes === 'dormant' && fr.stage === 'primordia') { total++; if (fr.deformed) deformes++ }
      }
    }
    expect(total).toBeGreaterThan(300)
    expect(deformes / total).toBeGreaterThanOrEqual(0.1)
    expect(deformes / total).toBeLessThanOrEqual(0.25)
  })
})

describe('caza de nematodos', () => {
  const eco = { fog: 0.5, rain: 0, activity: 0.6, temperature: 30, gain: 1, weather: 'niebla' } // 30 °C: no fructifica
  const small = (trapPerSec) => ({
    ...CONFIG, fungus: { ...cc, worms: { ...cc.worms, trapPerSec } },
  })

  it('cada presa deja su nitrógeno en la reserva', () => {
    const sim = createFungusSim(small(50), { names: NAMES, rand: seeded(3) })
    for (let i = 0; i < 300 && sim.nitrogen.traps < 3; i++) sim.step(DT, eco)
    expect(sim.nitrogen.traps).toBeGreaterThanOrEqual(3)
    expect(sim.nitrogen.stock).toBeCloseTo(sim.nitrogen.hunted + sim.nitrogen.absorbed, 6)
    expect(sim.nitrogen.hunted).toBeCloseTo(sim.nitrogen.traps * cc.fruiting.trapNitrogen, 6)
  })

  it('solo cae la presa que toca la red', () => {
    const sim = createFungusSim(small(50), { names: NAMES, rand: seeded(3) })
    // Al empezar la red es un punto: casi todos los nematodos andan lejos de ella.
    const reach = (w) => Math.min(...sim.net.nodes.filter((n) => n.alive).map((n) => Math.hypot(n.x - w.x, n.z - w.z)))
    const far = sim.worms.filter((w) => reach(w) > cc.trapRadius * 1.5)
    expect(far.length).toBeGreaterThan(0)
    sim.step(DT, eco)
    for (const w of far) expect(w.state).toBe('free')
  })
})
