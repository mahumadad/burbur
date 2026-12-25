import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PerspectiveCamera, Vector3, Scene, Matrix4 } from 'three'
import { CONFIG, CENSUS, LEXICON, PROFILE, slotClass, liveLexicon } from '../src/worlds/moss/definition.js'
import { EVENT_KINDS, dropBig, surfaceAt } from '../src/sim/mossField.js'
import { NODES } from '../src/sim/frond.js'
import { lensNDC } from '../src/render/lens.js'
import { portraitOrbit } from '../src/render/stageOptions.js'
import { CONFIG as APP } from '../src/config.js'
import { createCensus, castOf } from '../src/sim/agents.js'
import { createEcosystem } from '../src/sim/ecosystem.js'
import { createEventEngine } from '../src/sim/events.js'
import { narrate } from '../src/sim/narrator.js'
import { extraVoice } from '../src/audio/voices.js'
import { worldById } from '../src/worlds/registry.js'
import { createMossScene } from '../src/worlds/moss.js'
import { facets } from './helpers/facets.js'
import * as G from '../src/worlds/moss/geometry.js'

// El escenario real necesita WebGL; este doble conserva escena y cámara de
// three, así el render corre entero (salvo compilar shaders y pintar).
const stages = vi.hoisted(() => [])
const worlds = vi.hoisted(() => [])
vi.mock('../src/sim/mossField.js', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, createMoss: (...args) => { const s = real.createMoss(...args); worlds.push(s); return s } }
})
vi.mock('../src/render/stage.js', () => ({
  createStage: (container, cfg) => {
    const camera = new PerspectiveCamera(93.2, container.clientWidth / container.clientHeight, 0.5, 900)
    const target = new Vector3(...cfg.stage.camera.target)
    const { orbR, phi, theta } = cfg.stage.camera
    camera.position.set(orbR * Math.sin(phi) * Math.cos(theta), orbR * Math.cos(phi), orbR * Math.sin(phi) * Math.sin(theta))
    camera.lookAt(target)
    const metrics = { w: container.clientWidth, h: container.clientHeight, ox: 0, oy: 0, dpr: 1, proj: 425 }
    const stage = {
      scene: new Scene(), camera, metrics, rendered: 0, disposed: 0,
      controls: { target, maxDistance: 0, autoRotate: true },
      labelEl: { style: {}, textContent: '' },
      setResizeHook: (fn) => { stage.onResize = fn; fn(metrics) },
      flash: () => {}, resize: () => {}, render: () => { stage.rendered++ }, dispose: () => { stage.disposed++ },
    }
    stages.push(stage)
    return stage
  },
}))

const TYPES = ['tardigrade', 'rotifer', 'springtail', 'mite', 'moss']
function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

describe('censo y slots de MUSGO', () => {
  it('cada slot recibe un nombre de su clase', () => {
    const { visible } = createCensus(CENSUS, 18, seeded(1), null, slotClass)
    visible.forEach((v, i) => expect(v.type).toBe(slotClass(i)))
    const count = (t) => [...Array(18).keys()].filter((i) => slotClass(i) === t).length
    expect(TYPES.slice(0, 4).map(count)).toEqual([6, 4, 6, 2])
  })
  it('nadie en escena repite nombre', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { visible } = createCensus(CENSUS, 18, seeded(seed), null, slotClass, true)
      expect(new Set(visible.map((v) => v.name)).size).toBe(18)
      visible.forEach((v, i) => expect(v.type).toBe(slotClass(i)))
    }
    expect(worldById('moss').uniqueNames).toBe(true)
  })
  it('el registro solo nombra a los que están en escena, y al paisaje', () => {
    const pop = createCensus(CENSUS, 18, seeded(2), null, slotClass, true)
    const cast = castOf(pop).census
    const land = CENSUS.filter((a) => a.type === 'moss').map((a) => a.name)
    expect(cast.map((a) => a.name).sort()).toEqual([...pop.visible.map((v) => v.name), ...land].sort())
    expect(castOf(pop).visible).toBe(pop.visible)
  })
  it('usa tipos válidos, nombres únicos y el paisaje es estático', () => {
    for (const a of CENSUS) expect(TYPES).toContain(a.type)
    expect(new Set(CENSUS.map((a) => a.name)).size).toBe(CENSUS.length)
    for (const a of CENSUS.filter((x) => x.type === 'moss')) expect(a.static).toBe(true)
  })
  it.each(TYPES)('%s tiene voz propia', (type) => expect(extraVoice(type)).not.toBe(null))
})

describe('perfil de MUSGO', () => {
  it('tiene 12 fases y seis climas con todos sus datos', () => {
    expect(PROFILE.phases).toHaveLength(12)
    expect(new Set(PROFILE.phases).size).toBe(12)
    expect(PROFILE.phaseData).toHaveLength(12)
    expect(PROFILE.weathers).toEqual(['rocío', 'llovizna', 'aguacero', 'neblina', 'sol filtrado', 'sequía'])
    expect(PROFILE.weathers).toEqual(Object.keys(CONFIG.weathers))
    for (const p of PROFILE.phaseData) for (const v of [p.act, p.temp, p.gain, ...p.light]) expect(Number.isFinite(v)).toBe(true)
    for (const w of PROFILE.weathers) {
      const look = CONFIG.weathers[w]
      for (const v of [...Object.values(PROFILE.weatherData[w]), ...look.sun, ...look.sky, look.power, look.mist, look.dew]) {
        expect(Number.isFinite(v)).toBe(true)
      }
    }
    expect(CONFIG.ages.map((a) => a.label)).toEqual(['brotación', 'sequía estival', 'esporas', 'lluvias'])
  })
  it('el ecosistema recorre las 12 fases con temperaturas de bosque templado', () => {
    const eco = createEcosystem({ dayLengthSec: 120, weatherMinSec: 10, weatherMaxSec: 20, startPhase: 0 }, seeded(2))
    eco.setProfile(PROFILE)
    const seen = new Set()
    for (let i = 0; i < 240; i++) {
      const s = eco.update(1)
      seen.add(s.phase)
      expect(s.temperature).toBeGreaterThan(-4)
      expect(s.temperature).toBeLessThan(30)
    }
    expect(seen.size).toBe(12)
  })
})

describe('léxico de MUSGO', () => {
  const ctx = { phase: PROFILE.phases[6], weather: 'sequía' }
  it('cada suceso tiene cadencia y frase, con y sin nombre', () => {
    for (const kind of EVENT_KINDS) {
      expect(CONFIG.cadence[kind]).toBeGreaterThan(0)
      expect(typeof LEXICON.byKind[kind]).toBe('function')
      for (const agent of ['ácaro Notro', undefined]) {
        const out = narrate({ type: 'moment', kind, agent, dir: 'left' }, ctx, () => 0.5, LEXICON)
        expect(out.log.length).toBeGreaterThan(10)
        expect(out.short.length).toBeGreaterThan(3)
        expect(out.log + out.short).not.toMatch(/undefined/)
      }
    }
    expect(Object.keys(LEXICON.byKind).sort()).toEqual([...EVENT_KINDS].sort())
  })
  it('cuenta lo que el bicho está haciendo, no otra cosa', () => {
    const lex = (mood, wet = 0.45) => liveLexicon({ wet: () => wet, mood: () => mood })
    const told = (l, agent, agentType) => [0, 0.4, 0.8].map((r) => narrate({ type: 'sound', agent, agentType }, ctx, () => r, l).log).join()
    expect(told(lex('walk'), 'tardígrado Pudú', 'tardigrade')).toMatch(/patas/)
    expect(told(lex('tun'), 'tardígrado Pudú', 'tardigrade')).toMatch(/bolita|encogido/)
    expect(told(lex('tun'), 'tardígrado Pudú', 'tardigrade')).not.toMatch(/camina|avanza/)
    expect(told(lex('tun'), 'rotífero Trompo', 'rotifer')).not.toMatch(/gira/)
    expect(told(lex('air'), 'colémbolo Chispa', 'springtail')).toMatch(/por el aire/)
    expect(told(lex('', 0.9), 'los cojines de musgo', 'moss')).toMatch(/guardan agua/)
    expect(told(lex('', 0.1), 'los cojines de musgo', 'moss')).toMatch(/se encogen/)
    expect(narrate({ type: 'moment' }, ctx, () => 0, lex('', 0.9)).log).toMatch(/verde/)
    expect(narrate({ type: 'moment' }, ctx, () => 0, lex('', 0.1)).log).toMatch(/pardo/)
  })
  it.each([0.1, 0.45, 0.9])('narra todos los tipos de evento sin huecos con humedad %s', (wet) => {
    const rand = seeded(3)
    const pop = createCensus(CENSUS, 18, rand, null, slotClass)
    const lexicon = liveLexicon({ wet: () => wet, mood: () => undefined })
    const engine = createEventEngine(pop, { baseRate: 40, ambientProb: 0.35, lexicon }, rand)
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
describe.each([['escritorio', 1440 / 900], ['móvil vertical', 375 / 812]])('encuadre en %s', (_, aspect) => {
  const { camera: cam } = CONFIG.stage
  const d = portraitOrbit(cam.orbR, aspect)
  const c = new PerspectiveCamera(50 + APP.render.fisheye * 72, aspect, 0.5, 900)
  c.position.set(d * Math.sin(cam.phi) * Math.cos(cam.theta), d * Math.cos(cam.phi), d * Math.sin(cam.phi) * Math.sin(cam.theta))
  c.lookAt(new Vector3(...cam.target))
  c.updateMatrixWorld()
  const project = (x, y, z) => {
    const v = new Vector3(x, y, z).project(c)
    return lensNDC(v.x, v.y, APP.render.fisheye)
  }
  it('las dos gotas posadas quedan enteras y al centro', () => {
    for (const p of CONFIG.pools) {
      for (const s of [-1, 1]) {
        const [x, y] = project(p.x + p.max * s, 0, p.z)
        expect(Math.abs(x)).toBeLessThan(0.95)
        expect(Math.abs(y)).toBeLessThan(0.6)
      }
    }
  })
  it('los helechos se levantan hasta el tercio de arriba', () => {
    const [, y] = project(-6, 30, -10)
    expect(y).toBeGreaterThan(0.55)
  })
})

describe('escena de MUSGO', () => {
  const names = Array.from({ length: 18 }, (_, i) => `individuo ${i}`)
  const swarm = { flash: new Float32Array(18) }
  const ecoFor = (weather, over = {}) => ({
    weather, seasonT: 0.35, activity: 0.7, windDir: 1, wind: 0.2, gain: 1.1, light: [1, 0.9, 0.8],
    phaseIndex: 6, phaseT: 0, temperature: 14,
    rain: PROFILE.weatherData[weather].rain, fog: PROFILE.weatherData[weather].fog, ...over,
  })
  beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(seeded(91)) })
  afterEach(() => { vi.restoreAllMocks() })
  const make = () => {
    const world = createMossScene({ clientWidth: 1440, clientHeight: 900 }, APP, names)
    return { world, stage: stages.at(-1), state: worlds.at(-1) }
  }
  const run = (world, sec, weather = 'rocío', over, sw = swarm) => {
    const events = []
    for (let i = 0; i < Math.round(sec / 0.05); i++) events.push(...world.update(sw, 0.05, ecoFor(weather, over)))
    return events
  }
  const named = (scene, name) => {
    const found = scene.getObjectByName(name)
    expect(found, `falta ${name} en la escena`).toBeDefined()
    return found
  }
  /** Cuántos valores no finitos quedan en lo que se sube a la GPU. */
  const broken = (scene) => {
    let bad = 0
    scene.traverse((o) => {
      const lists = [...Object.values(o.geometry?.attributes ?? {}).map((a) => a.array), o.instanceMatrix?.array ?? [], o.instanceColor?.array ?? []]
      for (const u of Object.values(o.material?.uniforms ?? {})) {
        if (typeof u.value === 'number') lists.push([u.value])
        else if (u.value?.isVector3) lists.push(u.value.toArray())
        else if (u.value?.isDataTexture) lists.push(u.value.image.data)
      }
      for (const l of lists) for (const v of l) if (!Number.isFinite(v)) bad++
    })
    return bad
  }

  it('dibuja todos los climas, la noche y agitar sin NaN', () => {
    const { world, stage } = make()
    for (const weather of PROFILE.weathers) {
      const eco = ecoFor(weather)
      world.update(swarm, 0.05, eco)
      expect(CONFIG.ages.map((a) => a.label)).toContain(eco.seasonLabel)
      run(world, 12, weather)
    }
    run(world, 5, 'rocío', { phaseIndex: 0 })
    world.scare(1)
    world.setPointer(0, 0)
    run(world, 3)
    expect(broken(stage.scene)).toBe(0)
    expect(stage.controls.autoRotate).toBe(false)
    expect(stage.rendered).toBeGreaterThan(1000)
  }, 20000)

  it('la textura de humedad muestra la del musgo: seca, mojada y con su onda', () => {
    const { world, stage, state } = make()
    const data = () => named(stage.scene, 'musgo').material.uniforms.uWet.value.image.data
    run(world, 70, 'sequía')
    const n = CONFIG.moisture.n
    const at = (x, z) => Math.round((z + 32) / state.wet.cell) * n + Math.round((x + 32) / state.wet.cell)
    expect(data()[at(24, -24) * 4]).toBeLessThan(30)
    state.bigWait = 1e9
    dropBig(state, CONFIG, 0, 5)
    let wave = 0
    for (let i = 0; i < 100; i++) { run(world, 0.05, 'sequía'); wave = Math.max(wave, data()[at(5, 5) * 4 + 2]) }
    expect(data()[at(0, 5) * 4]).toBeGreaterThan(180)
    expect(wave).toBeGreaterThan(60)
    state.wet.open.forEach((v, i) => expect(Math.abs(data()[i * 4] - v * 255)).toBeLessThanOrEqual(1))
  })

  it('cada bicho se dibuja donde la simulación lo puso', () => {
    const { world, stage, state } = make()
    run(world, 10)
    const m = new Matrix4(), p = new Vector3()
    for (const [name, list] of [['tardigrados', state.bears], ['rotiferos', state.rotifers], ['colembolos', state.springtails], ['acaros', state.mites]]) {
      const mesh = named(stage.scene, name)
      expect(mesh.count).toBe(list.length)
      list.forEach((b, i) => {
        mesh.getMatrixAt(i, m)
        p.setFromMatrixPosition(m)
        expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(0.01)
      })
    }
  })

  it('la bolita del tardígrado, el salto y la corona llegan al dibujo', () => {
    const { world, stage, state } = make()
    const anim = (name) => named(stage.scene, name).geometry.attributes.aAnim
    run(world, 2, 'aguacero')
    expect(anim('tardigrados').getZ(0)).toBe(0)
    const spin = anim('rotiferos').getX(0)
    world.scare(1)
    run(world, 0.2, 'aguacero')
    expect(state.springtails.some((s) => s.air)).toBe(true)
    state.springtails.forEach((s, i) => expect(anim('colembolos').getZ(i)).toBe(s.air ? 1 : 0))
    expect(anim('rotiferos').getX(0)).toBeGreaterThan(spin + 0.5)
    state.bears[0].curl = 1; state.bears[0].mode = 'tun'
    run(world, 0.05, 'aguacero')
    expect(anim('tardigrados').getZ(0)).toBe(1)
  })

  it('las frondas llegan a su textura y las hojuelas siguen a la espiral', () => {
    const { world, stage, state } = make()
    Object.assign(state.fronds[0], { stage: 'unrolling', unroll: 0.4, age: 0, grow: 1 })
    run(world, 0.1)
    const nodes = named(stage.scene, 'raquis').material.uniforms.uNodes.value.image.data
    for (const k of [0, 30, NODES - 1]) {
      for (let c = 0; c < 3; c++) expect(nodes[k * 4 + c]).toBeCloseTo(state.curves[k * 3 + c], 4)
    }
    const size = named(stage.scene, 'hojuelas').geometry.attributes.aSize
    expect(size.getZ(4)).toBe(1)
    expect(size.getZ((CONFIG.fern.pinnae - 2) * 2)).toBe(0)
  })

  it('se ven los brotes, las gotas que caen y la lluvia solo cuando existen', () => {
    const { world, stage, state } = make()
    for (const s of state.sprouts) s.active = false
    state.bigWait = 1e9
    run(world, 0.1, 'sol filtrado')
    expect(named(stage.scene, 'brotes').geometry.instanceCount).toBe(0)
    expect(named(stage.scene, 'lluvia').visible).toBe(false)
    Object.assign(state.sprouts[3], { active: true, x: 2, y: 0, z: 8, t: 0, dry: 0, grow: 0.5, seed: 0.3 })
    const before = named(stage.scene, 'gotas').geometry.drawRange.count
    dropBig(state, CONFIG, 0, 5)
    run(world, 0.1, 'sol filtrado')
    expect(named(stage.scene, 'brotes').geometry.instanceCount).toBe(1)
    expect(named(stage.scene, 'gotas').geometry.drawRange.count).toBeGreaterThan(before)
    run(world, 3, 'aguacero')
    expect(named(stage.scene, 'lluvia').visible).toBe(true)
  })

  it('el registro de la escena habla del estado real de cada individuo', () => {
    const real = createCensus(CENSUS, 18, seeded(4), null, slotClass).visible.map((v) => v.name)
    const world = createMossScene({ clientWidth: 1440, clientHeight: 900 }, APP, real)
    const state = worlds.at(-1)
    const said = (agent = real[0]) => narrate({ type: 'sound', agent, agentType: 'tardigrade' }, { phase: '', weather: 'rocío' }, () => 0, world.lexicon).log
    expect(said()).toMatch(/patas/)
    // Uno solo se seca: el registro lo distingue de los demás.
    const other = real.findIndex((n, i) => slotClass(i) === 'tardigrade' && n !== real[0])
    state.slots[real.indexOf(real[other])].mode = 'tun'
    expect(said(real[other])).toMatch(/bolita/)
    expect(said()).toMatch(/patas/)
  })

  it('solo dibuja los esporangios que se ven', () => {
    const { world, stage, state } = make()
    run(world, 0.1)
    const shown = state.sporangia.filter((s) => s.shown)
    const geo = named(stage.scene, 'esporangios').geometry
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.length).toBeLessThan(state.sporangia.length)
    expect(geo.instanceCount).toBe(shown.length)
    shown.forEach((s, i) => {
      expect(geo.attributes.aAt.getX(i)).toBeCloseTo(s.x, 3)
      expect(geo.attributes.aAt.getW(i)).toBeGreaterThan(0)
    })
  })

  it('el destello cae en el bicho de ese slot y en ningún otro', () => {
    const { world, stage, state } = make()
    const lit = state.slots.indexOf(state.mites[1])
    world.update({ ...swarm, flash: Array.from({ length: 18 }, (_, i) => (i === lit ? 1 : 0)) }, 0.05, ecoFor('rocío'))
    const flash = (name, n) => Array.from({ length: n }, (_, i) => named(stage.scene, name).geometry.attributes.aAnim.getW(i))
    expect(flash('acaros', 2)).toEqual([0, 1])
    expect(flash('tardigrados', 6)).toEqual([0, 0, 0, 0, 0, 0])
    expect(flash('colembolos', state.springtails.length).every((f) => f === 0)).toBe(true)
  })

  it('la etiqueta muestra el nombre al pasar por encima', () => {
    const { world, stage, state } = make()
    run(world, 0.1)
    stage.camera.updateMatrixWorld()
    // Uno solo adelante, para que no haya dudas de a quién se apunta.
    const b = state.mites[0]
    const v = new Vector3(b.x, b.y + 0.8, b.z).project(stage.camera)
    world.setPointer(...lensNDC(v.x, v.y, APP.render.fisheye))
    world.update(swarm, 0.001, ecoFor('rocío'))
    expect(stage.labelEl.textContent).toBe('individuo 16')
    expect(stage.labelEl.style.opacity).toBe('1')
    world.setPointer(null, null)
    world.update(swarm, 0.001, ecoFor('rocío'))
    expect(stage.labelEl.style.opacity).toBe('0')
  })

  it('en vertical aleja la cámara, y al cerrar libera también sus texturas', () => {
    const { world, stage } = make()
    const { camera, controls } = stage
    const base = camera.position.distanceTo(controls.target)
    camera.aspect = 375 / 812
    stage.onResize(stage.metrics)
    const k = portraitOrbit(1, 375 / 812)
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(base * k, 3)
    const { uWet } = named(stage.scene, 'musgo').material.uniforms
    const { uNodes } = named(stage.scene, 'raquis').material.uniforms
    const freed = []
    uWet.value.addEventListener('dispose', () => freed.push('humedad'))
    uNodes.value.addEventListener('dispose', () => freed.push('frondas'))
    world.dispose()
    expect(stage.disposed).toBe(1)
    expect(freed.sort()).toEqual(['frondas', 'humedad'])
  })

  it('los que caminan pisan el musgo, no flotan ni se hunden', () => {
    const { world, state } = make()
    run(world, 12)
    for (const b of state.bears) expect(Math.abs(b.y - surfaceAt(state, CONFIG, b.x, b.z))).toBeLessThan(0.6)
  })
})

describe('los bichos del MUSGO son figuras', () => {
  it.each([['tardigrados', 360], ['rotiferos', 420], ['colembolos', 420], ['acaros', 520]])('%s: pocas caras, todas planas, y con patas que se mueven', (name, most) => {
    const geo = { tardigrados: G.bearGeometry, rotiferos: G.rotiferGeometry, colembolos: G.springtailGeometry, acaros: () => G.miteGeometry(() => 0.37) }[name]()
    const { faces, flat } = facets(geo)
    expect(flat).toBe(faces)
    expect(faces).toBeLessThan(most)
    expect(geo.attributes.aLeg.count).toBe(geo.attributes.position.count)
    expect(geo.attributes.aLeg.array.some((v, i) => i % 3 === 2 && v > 0)).toBe(true)
  })
})
