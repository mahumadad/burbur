import { describe, it, expect, vi } from 'vitest'
import { PerspectiveCamera, Vector3, Scene } from 'three'
import { CONFIG, CENSUS, LEXICON, PROFILE, slotClass, fitDistance } from '../src/worlds/vent/definition.js'
import { EVENT_KINDS, createField, stepField } from '../src/sim/ventField.js'
import { mouthOf } from '../src/sim/chimney.js'
import { crownOf } from '../src/sim/tubeworms.js'
import { lensNDC } from '../src/render/lens.js'
import { CONFIG as APP } from '../src/config.js'
import { createCensus } from '../src/sim/agents.js'
import { createEcosystem } from '../src/sim/ecosystem.js'
import { createEventEngine } from '../src/sim/events.js'
import { narrate } from '../src/sim/narrator.js'
import { createVentScene } from '../src/worlds/vent.js'

// El escenario real necesita WebGL; este doble conserva escena y cámara de
// three, así el render corre entero (salvo compilar shaders y pintar).
const stages = vi.hoisted(() => [])
vi.mock('../src/render/stage.js', () => ({
  createStage: (_, cfg) => {
    const camera = new PerspectiveCamera(93.2, 1440 / 900, 0.5, 900)
    const target = new Vector3(...cfg.stage.camera.target)
    camera.position.setFromSphericalCoords(cfg.stage.camera.orbR, cfg.stage.camera.phi, 0).add(target)
    const metrics = { w: 1440, h: 900, ox: 0, oy: 0, dpr: 1, proj: 425 }
    const stage = {
      scene: new Scene(), camera, metrics,
      controls: { target, maxDistance: 0 },
      labelEl: { style: {}, textContent: '' },
      setResizeHook: (fn) => { stage.onResize = fn; fn(metrics) },
      flash: () => {}, resize: () => {}, render: () => {}, dispose: () => {},
    }
    stages.push(stage)
    return stage
  },
}))

const TYPES = ['crab', 'shrimp', 'fish', 'octopus', 'vent']

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

describe('censo y slots de FUMAROLA', () => {
  it('cada slot recibe una clase con individuos y un nombre de esa clase', () => {
    const { visible } = createCensus(CENSUS, 18, Math.random, null, slotClass)
    for (let i = 0; i < 18; i++) {
      expect(TYPES.slice(0, 4)).toContain(slotClass(i))
      expect(visible[i].type).toBe(slotClass(i))
    }
  })

  it('usa tipos válidos y el paisaje está marcado static', () => {
    for (const a of CENSUS) expect(TYPES).toContain(a.type)
    for (const a of CENSUS.filter((x) => x.type === 'vent')) expect(a.static).toBe(true)
  })
})

describe('perfil de FUMAROLA', () => {
  it('tiene 12 fases y entre 5 y 7 corrientes, todas con datos finitos', () => {
    expect(PROFILE.phases).toHaveLength(12)
    expect(PROFILE.phaseData).toHaveLength(12)
    expect(PROFILE.weathers).toEqual(Object.keys(CONFIG.weathers))
    expect(PROFILE.weathers.length).toBeGreaterThanOrEqual(5)
    expect(PROFILE.weathers.length).toBeLessThanOrEqual(7)
    for (const p of PROFILE.phaseData) {
      expect(p.light).toHaveLength(3)
      for (const v of [p.act, p.temp, p.gain, ...p.light]) expect(Number.isFinite(v)).toBe(true)
    }
    for (const w of PROFILE.weathers) {
      for (const k of ['act', 'tension', 'temp', 'rain', 'fog']) expect(Number.isFinite(PROFILE.weatherData[w][k])).toBe(true)
      for (const k of ['current', 'snow', 'smoke']) expect(Number.isFinite(CONFIG.weathers[w][k])).toBe(true)
    }
  })

  it('el ecosistema recorre las 12 fases y marca el agua de la fuente cerca de 350 °C', () => {
    const eco = createEcosystem({ dayLengthSec: 120, weatherMinSec: 10, weatherMaxSec: 20, startPhase: 0 })
    eco.setProfile(PROFILE)
    const seen = new Set()
    for (let i = 0; i < 240; i++) {
      const s = eco.update(1)
      seen.add(s.phase)
      expect(s.temperature).toBeGreaterThan(300)
      expect(s.temperature).toBeLessThan(400)
      expect(PROFILE.weathers).toContain(s.weather)
    }
    expect(seen.size).toBe(12)
  })
})

describe('léxico de FUMAROLA', () => {
  const ctx = { phase: PROFILE.phases[0], weather: 'temblor' }

  it('cada suceso que emite la simulación tiene su frase', () => {
    for (const kind of EVENT_KINDS) {
      expect(typeof LEXICON.byKind[kind]).toBe('function')
      const out = narrate({ type: 'moment', kind }, ctx, () => 0.5, LEXICON)
      expect(out.log.length).toBeGreaterThan(0)
      expect(out.short.length).toBeGreaterThan(0)
      expect(out.log).not.toMatch(/undefined/)
    }
  })

  it('narra todos los tipos de evento del motor sin huecos', () => {
    const pop = createCensus(CENSUS, 18, Math.random, null, slotClass)
    for (const a of pop.census) expect(LEXICON.actions[a.type]).toBeDefined()
    const engine = createEventEngine(pop, { baseRate: 40, ambientProb: 0.35, lexicon: LEXICON })
    const types = new Set()
    for (let i = 0; i < 400; i++) {
      for (const e of engine.update(0.5, { time: i, ...ctx, activity: 1, changedTime: i % 40 === 0, changedWeather: false })) {
        types.add(e.type)
        expect(e.log).not.toMatch(/undefined|NaN/)
      }
    }
    expect([...types]).toEqual(expect.arrayContaining(['sound', 'overview', 'shift', 'conflict', 'moment']))
  })
})

// El encuadre se prueba con la misma cámara y el mismo lente que usa stage.js.
describe.each([
  ['escritorio', 1440 / 900, 0.7],
  ['móvil vertical', 390 / 844, 0.45],
])('encuadre en %s', (_, aspect, minChimney) => {
  const { camera: cam } = CONFIG.stage
  const dist = fitDistance(aspect)
  const target = new Vector3(...cam.target)
  const view = (azimuth) => {
    const c = new PerspectiveCamera(50 + APP.render.fisheye * 72, aspect, 0.5, 900)
    c.position.setFromSphericalCoords(dist, cam.phi, azimuth).add(target)
    c.lookAt(target)
    c.updateMatrixWorld()
    return (p) => {
      const v = new Vector3(p.x, p.y, p.z).project(c)
      return lensNDC(v.x, v.y, APP.render.fisheye)
    }
  }
  const azimuths = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2)
  const rand = seeded(51)
  const state = createField(CONFIG, slotClass, rand)
  const eco = { weather: 'calma', seasonT: 0.6, activity: 0.7, windDir: 0, wind: 0 }

  it('caben chimeneas, jardín y los 18 individuos en toda la vuelta', () => {
    const points = []
    for (let k = 0; k < 40; k++) {
      for (let i = 0; i < 40; i++) stepField(state, CONFIG, 0.1, eco, rand)
      for (const c of state.life) points.push({ x: c.x, y: c.y, z: c.z })
    }
    for (const w of state.worms) points.push(crownOf(w))
    for (const ch of state.chimneys) {
      points.push(mouthOf({ ...ch, height: ch.spec.maxH[1] }), { x: ch.x, y: CONFIG.floorY, z: ch.z })
    }
    let worst = 0
    for (const az of azimuths) {
      const project = view(az)
      for (const p of points) {
        const [x, y] = project(p)
        worst = Math.max(worst, Math.abs(x), Math.abs(y))
      }
    }
    expect(worst).toBeLessThanOrEqual(1)
  })

  it('la chimenea grande se lee como protagonista', () => {
    const main = createField(CONFIG, slotClass, seeded(52)).chimneys[0]
    for (const az of azimuths) {
      const project = view(az)
      const [, top] = project(mouthOf(main))
      const [, base] = project({ x: main.x, y: CONFIG.floorY, z: main.z })
      expect(top - base).toBeGreaterThan(minChimney)
    }
  })
})

describe('escena de FUMAROLA', () => {
  const swarm = { flash: new Float32Array(18).fill(0.5) }
  const names = Array.from({ length: 18 }, (_, i) => `individuo ${i}`)
  const ecoFor = (weather) => ({
    weather, seasonT: 0.6, activity: 0.7, windDir: 1, wind: 0.2, gain: 1.1, light: [1, 0.5, 0.3],
  })
  /** Cuántos valores no finitos quedan en los buffers que se suben a la GPU. */
  const broken = (scene) => {
    let bad = 0
    scene.traverse((o) => {
      for (const attr of Object.values(o.geometry?.attributes ?? {})) {
        for (const v of attr.array) if (!Number.isFinite(v)) bad++
      }
      for (const v of o.instanceMatrix?.array ?? []) if (!Number.isFinite(v)) bad++
    })
    return bad
  }

  it('dibuja todos los climas, el derrumbe y agitar sin errores ni NaN', () => {
    const world = createVentScene({}, APP, names)
    const stage = stages.at(-1)
    const kinds = new Set()
    for (const weather of Object.keys(CONFIG.weathers)) {
      for (let i = 0; i < 600; i++) {
        const eco = ecoFor(weather)
        for (const e of world.update(swarm, 0.05, eco)) kinds.add(e.kind ?? e.type)
        expect(eco.seasonLabel).toBe('comunidad madura')
      }
    }
    world.scare(1)
    world.setPointer(0, 0)
    for (let i = 0; i < 40; i++) world.update(swarm, 0.05, ecoFor('calma'))
    expect([...kinds]).toEqual(expect.arrayContaining(['pulse', 'collapse', 'wave', 'quake']))
    expect(broken(stage.scene)).toBe(0)
  })

  it('al pasar a pantalla vertical aleja la cámara', () => {
    const world = createVentScene({}, APP, names)
    const stage = stages.at(-1)
    const { camera, controls } = stage
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(fitDistance(1440 / 900), 4)
    camera.aspect = 390 / 844
    stage.onResize(stage.metrics)
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(fitDistance(390 / 844), 4)
    expect(controls.maxDistance).toBeGreaterThan(fitDistance(390 / 844))
    world.update(swarm, 0.016, ecoFor('calma'))
  })
})
