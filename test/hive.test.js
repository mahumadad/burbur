import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PerspectiveCamera, Vector3, Scene, Matrix4 } from 'three'
import { CONFIG, CELL_CODE, CENSUS, LEXICON, PROFILE, slotClass } from '../src/worlds/hive/definition.js'
import { EVENT_KINDS, createHive, stepHive } from '../src/sim/hiveField.js'
import { CELL } from '../src/sim/comb.js'
import { createDance, dancePose } from '../src/sim/waggle.js'
import { lensNDC } from '../src/render/lens.js'
import { portraitOrbit } from '../src/render/stageOptions.js'
import { CONFIG as APP } from '../src/config.js'
import { createCensus } from '../src/sim/agents.js'
import { createEcosystem } from '../src/sim/ecosystem.js'
import { createEventEngine } from '../src/sim/events.js'
import { narrate } from '../src/sim/narrator.js'
import { createHiveScene } from '../src/worlds/hive.js'
import { facets } from './helpers/facets.js'

// El escenario real necesita WebGL; este doble conserva escena y cámara de
// three, así el render corre entero (salvo compilar shaders y pintar).
const stages = vi.hoisted(() => [])
const hives = vi.hoisted(() => [])
vi.mock('../src/sim/hiveField.js', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, createHive: (...args) => { const s = real.createHive(...args); hives.push(s); return s } }
})
vi.mock('../src/render/stage.js', () => ({
  createStage: (container, cfg) => {
    const aspect = container.clientWidth / container.clientHeight
    const camera = new PerspectiveCamera(93.2, aspect, 0.5, 900)
    const target = new Vector3(...cfg.stage.camera.target)
    const { orbR, phi, theta } = cfg.stage.camera
    camera.position.set(orbR * Math.sin(phi) * Math.cos(theta), orbR * Math.cos(phi), orbR * Math.sin(phi) * Math.sin(theta)).add(target)
    camera.lookAt(target)
    const metrics = { w: container.clientWidth, h: container.clientHeight, ox: 0, oy: 0, dpr: 1, proj: 425 }
    const stage = {
      scene: new Scene(), camera, metrics, rendered: 0,
      controls: { target, maxDistance: 0, autoRotate: true },
      labelEl: { style: {}, textContent: '' },
      setResizeHook: (fn) => { stage.onResize = fn; fn(metrics) },
      flash: () => {}, resize: () => {}, render: () => { stage.rendered++ }, dispose: () => {},
    }
    stages.push(stage)
    return stage
  },
}))

const TYPES = ['queen', 'forager', 'nurse', 'drone', 'hive']

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

describe('censo y slots de COLMENA', () => {
  it('el slot 0 es la reina y cada slot recibe un nombre de su clase', () => {
    expect(slotClass(0)).toBe('queen')
    const { visible } = createCensus(CENSUS, 18, seeded(1), null, slotClass)
    for (let i = 0; i < 18; i++) {
      expect(TYPES.slice(0, 4)).toContain(slotClass(i))
      expect(visible[i].type).toBe(slotClass(i))
    }
    expect([...Array(18).keys()].filter((i) => slotClass(i) === 'queen')).toEqual([0])
    for (const type of ['forager', 'nurse', 'drone']) {
      expect([...Array(18).keys()].filter((i) => slotClass(i) === type).length).toBeGreaterThanOrEqual(3)
    }
  })

  it('usa tipos válidos y el paisaje está marcado static', () => {
    for (const a of CENSUS) expect(TYPES).toContain(a.type)
    for (const a of CENSUS.filter((x) => x.type === 'hive')) expect(a.static).toBe(true)
  })
})

describe('perfil de COLMENA', () => {
  it('tiene 12 horas y los cinco climas, todos con datos finitos', () => {
    expect(PROFILE.phases).toHaveLength(12)
    expect(PROFILE.phaseData).toHaveLength(12)
    expect(PROFILE.weathers).toEqual(['soleado', 'nublado', 'lluvia', 'ola de calor', 'frío'])
    expect(PROFILE.weathers).toEqual(Object.keys(CONFIG.weathers))
    for (const p of PROFILE.phaseData) {
      expect(p.light).toHaveLength(3)
      for (const v of [p.act, p.temp, p.gain, ...p.light]) expect(Number.isFinite(v)).toBe(true)
    }
    for (const w of PROFILE.weathers) {
      for (const k of ['act', 'tension', 'temp', 'rain', 'fog']) expect(Number.isFinite(PROFILE.weatherData[w][k])).toBe(true)
      for (const v of [...CONFIG.weathers[w].back, CONFIG.weathers[w].power]) expect(Number.isFinite(v)).toBe(true)
    }
    for (const a of CONFIG.ages) {
      expect(a.label.length).toBeGreaterThan(0)
      expect(a.flow).toBeGreaterThan(0)
    }
    for (const kind of EVENT_KINDS) expect(CONFIG.cadence[kind]).toBeGreaterThan(0)
  })

  it('el ecosistema recorre las 12 horas con temperaturas de exterior', () => {
    const eco = createEcosystem({ dayLengthSec: 120, weatherMinSec: 10, weatherMaxSec: 20, startPhase: 0 }, seeded(2))
    eco.setProfile(PROFILE)
    const seen = new Set()
    for (let i = 0; i < 240; i++) {
      const s = eco.update(1)
      seen.add(s.phase)
      expect(s.temperature).toBeGreaterThan(-15)
      expect(s.temperature).toBeLessThan(48)
      expect(PROFILE.weathers).toContain(s.weather)
    }
    expect(seen.size).toBe(12)
  })
})

describe('léxico de COLMENA', () => {
  const ctx = { phase: PROFILE.phases[6], weather: 'ola de calor' }

  it('cada suceso que emite la simulación tiene su frase', () => {
    expect(EVENT_KINDS).toEqual(['dance', 'birth', 'capped', 'wasp', 'heatball', 'waspdown', 'waspleft', 'swarm'])
    for (const kind of EVENT_KINDS) {
      expect(typeof LEXICON.byKind[kind]).toBe('function')
      for (const agent of ['pecoreadora Azahar', undefined]) {
        const out = narrate({ type: 'moment', kind, agent, dir: 'left' }, ctx, () => 0.5, LEXICON)
        expect(out.log.length).toBeGreaterThan(0)
        expect(out.short.length).toBeGreaterThan(0)
        expect(out.log + out.short).not.toMatch(/undefined/)
      }
    }
  })

  it('la danza se cuenta con el nombre de quien baila y hacia qué lado del sol', () => {
    const left = narrate({ type: 'moment', kind: 'dance', agent: 'pecoreadora Azahar', dir: 'left' }, ctx, () => 0, LEXICON)
    const right = narrate({ type: 'moment', kind: 'dance', agent: 'pecoreadora Azahar', dir: 'right' }, ctx, () => 0, LEXICON)
    expect(left.log).toMatch(/Azahar/)
    expect(left.log).toMatch(/izquierda/)
    expect(right.log).toMatch(/derecha/)
  })

  it('narra todos los tipos de evento del motor sin huecos', () => {
    const rand = seeded(3)
    const pop = createCensus(CENSUS, 18, rand, null, slotClass)
    for (const a of pop.census) expect(LEXICON.actions[a.type]).toBeDefined()
    const engine = createEventEngine(pop, { baseRate: 40, ambientProb: 0.35, lexicon: LEXICON }, rand)
    const types = new Set()
    for (let i = 0; i < 400; i++) {
      for (const e of engine.update(0.5, { time: i, ...ctx, activity: 1, changedTime: i % 40 === 0, changedWeather: false })) {
        types.add(e.type)
        expect(e.log).not.toMatch(/undefined|NaN/)
      }
    }
    expect([...types]).toEqual(expect.arrayContaining(['sound', 'overview', 'shift', 'conflict', 'moment', 'interaction']))
  })
})

// El encuadre se prueba con la misma cámara y el mismo lente que usa stage.js.
describe.each([
  ['escritorio', 1440 / 900],
  ['móvil vertical', 390 / 844],
])('encuadre en %s', (_, aspect) => {
  const { camera: cam } = CONFIG.stage
  const dist = portraitOrbit(cam.orbR, aspect)
  const target = new Vector3(...cam.target)
  const project = (() => {
    const c = new PerspectiveCamera(50 + APP.render.fisheye * 72, aspect, 0.5, 900)
    c.position.set(
      dist * Math.sin(cam.phi) * Math.cos(cam.theta), dist * Math.cos(cam.phi), dist * Math.sin(cam.phi) * Math.sin(cam.theta),
    ).add(target)
    c.lookAt(target)
    c.updateMatrixWorld()
    return (x, y, z) => {
      const v = new Vector3(x, y, z).project(c)
      return lensNDC(v.x, v.y, APP.render.fisheye)
    }
  })()

  it('la reina se mantiene en el centro', () => {
    const rand = seeded(51)
    const state = createHive(CONFIG, slotClass, rand)
    const eco = { weather: 'soleado', phaseIndex: 6, phaseT: 0, temperature: 24, seasonT: 0.35, activity: 0.7 }
    for (let i = 0; i < 4000; i++) {
      stepHive(state, CONFIG, 0.1, eco, rand)
      const [x, y] = project(state.queen.x, state.queen.y, state.queen.z)
      expect(Math.abs(x)).toBeLessThan(0.65)
      expect(Math.abs(y)).toBeLessThan(0.65)
    }
  })

  it('la danza entera queda al centro, sea cual sea el rumbo', () => {
    let worstX = 0, worstY = 0
    for (let k = 0; k < 16; k++) {
      const dance = createDance(CONFIG.dance.at[0], CONFIG.dance.at[1], { bearing: (k / 16) * Math.PI * 2, meters: 9000 }, 12)
      const period = dance.runSec + dance.returnSec
      for (let t = 0; t < period * 2; t += 0.05) {
        const p = dancePose(dance, t, {})
        const [x, y] = project(p.x, p.y, 0.5)
        worstX = Math.max(worstX, Math.abs(x))
        worstY = Math.max(worstY, Math.abs(y))
      }
    }
    expect(worstX).toBeLessThan(0.8)
    expect(worstY).toBeLessThan(0.75)
  })

  it('el panal llena la pantalla de arriba abajo sin salirse de ella', () => {
    const [, top] = project(0, CONFIG.comb.top, 0)
    const [, bottom] = project(0, -CONFIG.comb.ry, 0)
    expect(top - bottom).toBeGreaterThan(1.1)
    expect(top).toBeLessThan(1)
    expect(bottom).toBeGreaterThan(-1)
  })
})

describe('escena de COLMENA', () => {
  const wide = { clientWidth: 1440, clientHeight: 900 }
  const names = Array.from({ length: 18 }, (_, i) => `individuo ${i}`)
  const swarm = { flash: new Float32Array(18) }
  const ecoFor = (weather, over = {}) => ({
    weather, seasonT: 0.35, activity: 0.7, windDir: 1, wind: 0.2, gain: 1.1, light: [1, 0.9, 0.8],
    phaseIndex: 6, phaseT: 0, temperature: 24,
    rain: PROFILE.weatherData[weather].rain, fog: PROFILE.weatherData[weather].fog, ...over,
  })
  beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(seeded(91)) })
  afterEach(() => { vi.restoreAllMocks() })

  const make = () => {
    const world = createHiveScene(wide, APP, names)
    return { world, stage: stages.at(-1), state: hives.at(-1) }
  }
  const run = (world, sec, weather = 'soleado', over, sw = swarm) => {
    const events = []
    for (let i = 0; i < Math.round(sec / 0.05); i++) events.push(...world.update(sw, 0.05, ecoFor(weather, over)))
    return events
  }
  const named = (scene, name) => {
    const found = scene.getObjectByName(name)
    expect(found, `falta ${name} en la escena`).toBeDefined()
    return found
  }
  /** Cuántos valores no finitos quedan en los buffers que se suben a la GPU. */
  const broken = (scene) => {
    let bad = 0
    scene.traverse((o) => {
      for (const attr of Object.values(o.geometry?.attributes ?? {})) {
        for (const v of attr.array) if (!Number.isFinite(v)) bad++
      }
      for (const v of o.instanceMatrix?.array ?? []) if (!Number.isFinite(v)) bad++
      for (const v of o.instanceColor?.array ?? []) if (!Number.isFinite(v)) bad++
      for (const u of Object.values(o.material?.uniforms ?? {})) {
        if (typeof u.value === 'number' && !Number.isFinite(u.value)) bad++
      }
    })
    return bad
  }

  it('dibuja todos los climas, la noche, la avispa, el enjambre y agitar sin NaN', () => {
    const { world, stage, state } = make()
    const kinds = new Set()
    const collect = (events) => events.forEach((e) => kinds.add(e.kind ?? e.type))
    for (const weather of Object.keys(CONFIG.weathers)) {
      const eco = ecoFor(weather)
      collect(world.update(swarm, 0.05, eco))
      expect(CONFIG.ages.map((a) => a.label)).toContain(eco.seasonLabel)
      collect(run(world, 30, weather))
    }
    collect(run(world, 10, 'soleado', { phaseIndex: 0, temperature: 6 }))
    state.wasp.wait = 0
    collect(run(world, 40))
    state.wasp.wait = 0
    collect(run(world, 1))
    state.wasp.age = 1e3 // se cansa y se va viva
    collect(run(world, 10))
    state.swarm.wait = 0
    collect(run(world, 20))
    world.scare(1)
    world.setPointer(0, 0)
    collect(run(world, 3))
    expect([...kinds]).toEqual(expect.arrayContaining(['pulse', ...EVENT_KINDS]))
    expect(broken(stage.scene)).toBe(0)
    expect(stage.controls.autoRotate).toBe(false)
    expect(stage.rendered).toBeGreaterThan(1000)
  })

  it('las abejas son joyas talladas: pocas caras, todas planas, y cada casta con su cuerpo', () => {
    const { stage } = make()
    const long = {}
    for (const name of ['obreras', 'reina', 'pecoreadoras', 'nodrizas', 'zanganos']) {
      const { geometry } = named(stage.scene, `abejas-${name}`)
      const { faces, flat } = facets(geometry)
      expect(flat, name).toBe(faces)
      expect(faces, name).toBeLessThan(420)
      geometry.computeBoundingBox()
      long[name] = geometry.boundingBox.max.x - geometry.boundingBox.min.x
    }
    expect(long.reina).toBeGreaterThan(long.obreras * 1.25)
    expect(named(stage.scene, 'abejas-obreras-alas').geometry.attributes.position.count / 3).toBeLessThanOrEqual(24)
  })

  it('cada celda muestra el estado que tiene en la simulación', () => {
    const { world, stage, state } = make()
    run(world, 45)
    const data = named(stage.scene, 'celdas').geometry.attributes.aCell
    expect(data.count).toBe(state.comb.cells.length)
    state.comb.cells.forEach((c, i) => expect(data.getX(i)).toBe(CELL_CODE[c.state]))
    expect(Object.keys(CELL_CODE)).toEqual(Object.values(CELL))
  })

  it('cada abeja se dibuja donde la simulación la puso', () => {
    const { world, stage, state } = make()
    run(world, 12)
    const m = new Matrix4(), p = new Vector3()
    const place = (name, i) => {
      named(stage.scene, name).getMatrixAt(i, m)
      return p.setFromMatrixPosition(m)
    }
    const inside = state.workers.map((w, i) => ({ w, i })).filter(({ w }) => w.mode !== 'away')
    expect(inside.length).toBeGreaterThan(100)
    for (const { w, i } of inside) {
      place('abejas-obreras', i)
      expect(Math.hypot(p.x - w.x, p.y - w.y)).toBeLessThan(0.3)
    }
    place('abejas-reina', 0)
    expect(Math.hypot(p.x - state.queen.x, p.y - state.queen.y)).toBeLessThan(0.3)
    expect(named(stage.scene, 'abejas-pecoreadoras').count).toBe(8)
    expect(named(stage.scene, 'abejas-nodrizas').count).toBe(6)
    expect(named(stage.scene, 'abejas-zanganos').count).toBe(3)
  })

  it('la avispa solo se ve mientras la simulación la tiene dentro', () => {
    const { world, stage, state } = make()
    run(world, 1)
    const wasp = named(stage.scene, 'avispa')
    expect(wasp.visible).toBe(false)
    state.wasp.wait = 0
    run(world, 2)
    expect(wasp.visible).toBe(true)
    expect(wasp.position.x).toBeCloseTo(state.wasp.x, 4)
    expect(wasp.position.y).toBeCloseTo(state.wasp.y, 4)
  })

  it('la danza traza su ocho solo mientras alguien baila', () => {
    const { world, stage, state } = make()
    const lines = named(stage.scene, 'danza')
    run(world, 5)
    expect(state.dance).not.toBe(null)
    expect(lines.geometry.drawRange.count).toBeGreaterThan(100)
    run(world, 4, 'lluvia')
    expect(state.dance).toBe(null)
    expect(lines.geometry.drawRange.count).toBe(0)
  })

  it('con lluvia cae agua detrás del panal y con sol no', () => {
    const { world, stage } = make()
    const rain = named(stage.scene, 'lluvia')
    run(world, 1)
    expect(rain.visible).toBe(false)
    run(world, 1, 'lluvia')
    expect(rain.visible).toBe(true)
  })

  it('agitar hace recorrer la onda por el panal', () => {
    const { world, stage } = make()
    const { uAlarm } = named(stage.scene, 'celdas').material.uniforms
    run(world, 0.1)
    expect(uAlarm.value.w).toBe(0)
    world.scare(1)
    run(world, 0.2)
    const first = uAlarm.value.z
    run(world, 0.5)
    expect(uAlarm.value.w).toBeGreaterThan(0.2)
    expect(uAlarm.value.z).toBeGreaterThan(first + 5)
  })

  it('cada individuo late en pantalla con su destello', () => {
    const { world, stage } = make()
    const colors = () => ['abejas-reina', 'abejas-pecoreadoras', 'abejas-nodrizas', 'abejas-zanganos']
      .flatMap((n) => Array.from(named(stage.scene, n).instanceColor.array))
    const dark = new Float32Array(18)
    run(world, 0.05, 'soleado', {}, { flash: dark })
    const before = colors().reduce((a, v) => a + v, 0)
    for (let slot = 0; slot < 18; slot++) {
      const flash = new Float32Array(18)
      flash[slot] = 1
      world.update({ flash }, 0, ecoFor('soleado'))
      expect(colors().reduce((a, v) => a + v, 0), `slot ${slot}`).toBeGreaterThan(before + 0.5)
    }
  })

  it('la etiqueta muestra el nombre de la reina al pasar por encima', () => {
    const { world, stage, state } = make()
    run(world, 0.5)
    stage.camera.updateMatrixWorld()
    const v = new Vector3(state.queen.x, state.queen.y, state.queen.z).project(stage.camera)
    const [x, y] = lensNDC(v.x, v.y, APP.render.fisheye)
    world.setPointer(x, y)
    world.update(swarm, 0.001, ecoFor('soleado'))
    expect(stage.labelEl.textContent).toBe('individuo 0')
    expect(stage.labelEl.style.opacity).toBe('1')
    world.setPointer(null, null)
    world.update(swarm, 0.001, ecoFor('soleado'))
    expect(stage.labelEl.style.opacity).toBe('0')
  })

  it('al pasar a pantalla vertical aleja la cámara', () => {
    const { world, stage } = make()
    const { camera, controls } = stage
    const base = CONFIG.stage.camera.orbR
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(base, 4)
    camera.aspect = 390 / 844
    stage.onResize(stage.metrics)
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(portraitOrbit(base, 390 / 844), 4)
    expect(controls.maxDistance).toBeGreaterThan(portraitOrbit(base, 390 / 844))
    world.update(swarm, 0.016, ecoFor('soleado'))
  })
})
