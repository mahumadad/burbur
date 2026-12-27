import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Box3, PerspectiveCamera, Vector3, Scene, Matrix4 } from 'three'
import { CONFIG, CENSUS, LEXICON, PROFILE, slotClass } from '../src/worlds/clinic/definition.js'
import { EVENT_KINDS, createClinic, stepClinic } from '../src/sim/clinicField.js'
import { lensNDC } from '../src/render/lens.js'
import { CONFIG as APP } from '../src/config.js'
import { createCensus } from '../src/sim/agents.js'
import { createEventEngine } from '../src/sim/events.js'
import { narrate } from '../src/sim/narrator.js'
import { extraVoice } from '../src/audio/voices.js'
import { createClinicScene } from '../src/worlds/clinic.js'

// El escenario real necesita WebGL; este doble conserva escena y cámara de three.
const stages = vi.hoisted(() => [])
const worlds = vi.hoisted(() => [])
vi.mock('../src/sim/clinicField.js', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, createClinic: (...args) => { const s = real.createClinic(...args); worlds.push(s); return s } }
})
vi.mock('../src/render/stage.js', () => ({
  createStage: (container, cfg) => {
    const { orbR, phi, theta, target: at } = cfg.stage.camera
    const camera = new PerspectiveCamera(93.2, container.clientWidth / container.clientHeight, 0.5, 900)
    const target = new Vector3(...at)
    camera.position.set(orbR * Math.sin(phi) * Math.cos(theta), orbR * Math.cos(phi), orbR * Math.sin(phi) * Math.sin(theta))
    camera.lookAt(target)
    const passes = []
    cfg.stage.addPass({ addPass: (p) => passes.push(p) })
    const stage = {
      scene: new Scene(), camera, passes, disposed: 0,
      metrics: { w: container.clientWidth, h: container.clientHeight, ox: 0, oy: 0, dpr: 1, proj: 425 },
      controls: { target }, labelEl: { style: {}, textContent: '' },
      setResizeHook: (fn) => { stage.onResize = fn; fn(stage.metrics) },
      flash: () => {}, resize: () => {}, render: () => {}, dispose: () => { stage.disposed++ },
    }
    stages.push(stage)
    return stage
  },
}))

function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const ecoFor = (weather = 'quietud') => ({
  weather, seasonT: 0.3, activity: 0.7, gain: 1.1, light: [1, 1, 1], phaseIndex: 6, phaseT: 0, temperature: 34,
  rain: PROFILE.weatherData[weather].rain, fog: PROFILE.weatherData[weather].fog,
})

describe('léxico y censo de la CLÍNICA', () => {
  const ctx = { phase: PROFILE.phases[6], weather: 'caleidoscopio' }
  it('hay nombres de sobra para que nadie se repita, y todos tienen voz', () => {
    const { visible } = createCensus(CENSUS, 18, seeded(1), null, slotClass, true)
    expect(new Set(visible.map((v) => v.name)).size).toBe(18)
    for (const { type } of CENSUS) expect(extraVoice(type)).not.toBe(null)
  })
  it('cada suceso tiene frase y cadencia, con y sin nombre', () => {
    expect(Object.keys(LEXICON.byKind).sort()).toEqual([...EVENT_KINDS].sort())
    for (const kind of EVENT_KINDS) {
      expect(CONFIG.cadence[kind]).toBeGreaterThan(0)
      for (const agent of ['ser dorado Alba', undefined]) {
        const out = narrate({ type: 'moment', kind, agent }, ctx, () => 0.5, LEXICON)
        expect(out.log.length).toBeGreaterThan(10)
        expect(out.log + out.short).not.toMatch(/undefined/)
      }
    }
  })
  it('la llegada cuenta quién viene: cada forma tiene su frase', () => {
    const lines = Object.keys(CONFIG.golden.forms).map((target) => narrate({ type: 'moment', kind: 'arrive', agent: 'ser dorado Alba', target }, ctx, () => 0.5, LEXICON).log)
    expect(new Set(lines).size).toBe(5)
    expect(lines[2]).toMatch(/carruaje/)
    expect(lines[3]).toMatch(/fénix/)
    expect(lines[4]).toMatch(/abeja/)
  })
  it('cada espíritu, ángel y humo se cuenta con su frase, y el paciente según cómo quedó', () => {
    const say = (kind, target, mode) => narrate({ type: 'moment', kind, target, mode }, ctx, () => 0.5, LEXICON).log
    const lists = [['spirit', Object.keys(CONFIG.spirits.forms)], ['enter', [...Object.keys(CONFIG.spirits.forms), 'brasa', 'flores']], ['gift', ['oro', 'siembra', 'florece']], ['angel', Object.keys(CONFIG.angels.forms)], ['smoke', Object.keys(CONFIG.smoke.kinds)], ['grand', Object.keys(CONFIG.grand.forms)]]
    for (const [kind, targets] of lists) {
      const lines = targets.map((t) => say(kind, t))
      expect(new Set(lines).size, kind).toBe(targets.length)
      for (const l of lines) expect(l).not.toBe(say(kind, 'nadie'))
    }
    expect(say('enter', 'boa', 'oro')).toMatch(/oro/)
    expect(say('enter', 'boa', 'colores')).toMatch(/colores/)
  })
  it('los maestros son doctores, doctorcitos y princesas, sin nombres de plantas', () => {
    const names = CENSUS.filter((c) => c.type === 'doctor').map((c) => c.name)
    for (const n of names) {
      expect(n).toMatch(/^(doctor|doctora|doctorcito|doctorcita|princesa) /)
      expect(n).not.toMatch(/ayahuasca|tabaco|chacruna|ajo|sacha|lupuna|sanango|ayahuma|tangarana|toé|huasca/i)
    }
    for (const title of ['doctor ', 'doctorcito ', 'princesa ']) expect(names.some((n) => n.startsWith(title))).toBe(true)
  })
  it('la persona medita sentada: ya nadie habla de una camilla', () => {
    const all = [...EVENT_KINDS.map((kind) => LEXICON.byKind[kind](ctx, {}).log), JSON.stringify([LEXICON.actions, LEXICON.ambient])].join(' ')
    expect(all).not.toMatch(/camilla|acostad|se acuesta/)
    expect(LEXICON.byKind.crown(ctx, {}).log).toMatch(/coronilla/)
  })
  it('lo que tiene un verbo en singular tiene nombre en singular', () => {
    for (const { name } of CENSUS) expect(name).not.toMatch(/^(los|las) /)
  })
  it('el registro narra todo sin huecos', () => {
    const rand = seeded(3)
    const engine = createEventEngine(createCensus(CENSUS, 18, rand, null, slotClass), { baseRate: 40, ambientProb: 0.35, lexicon: LEXICON }, rand)
    let n = 0
    for (let i = 0; i < 300; i++) {
      for (const e of engine.update(0.5, { time: i, ...ctx, activity: 1, changedTime: i % 40 === 0, changedWeather: false })) {
        n++
        expect(e.log).not.toMatch(/undefined|NaN/)
      }
    }
    expect(n).toBeGreaterThan(500)
  })
})

describe('encuadre de la CLÍNICA', () => {
  it('nadie se cruza pegado a la cámara', () => {
    const rand = seeded(5)
    const state = createClinic(CONFIG, slotClass, rand)
    const { orbR, phi, target } = CONFIG.stage.camera
    const lens = { r: orbR * Math.sin(phi), y: target[1] + orbR * Math.cos(phi) }
    for (let i = 0; i < 2400; i++) {
      stepClinic(state, CONFIG, 0.1, ecoFor(), rand)
      for (const s of [...state.eyes, ...state.serpents]) {
        expect(Math.hypot(Math.hypot(s.x, s.z) - lens.r, s.y - lens.y)).toBeGreaterThan(4)
      }
      for (const d of state.doctors) expect(lens.r - Math.hypot(d.x, d.z)).toBeGreaterThan(4)
    }
  })
  it('la cámara no sale de la sala ni choca con las columnas', () => {
    expect(CONFIG.stage.orbit.maxDist).toBeLessThan(CONFIG.hall.columns - 2)
  })
})

describe('escena de la CLÍNICA', () => {
  const names = Array.from({ length: 18 }, (_, i) => `individuo ${i}`)
  const swarm = { flash: new Float32Array(18) }
  beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(seeded(91)) })
  afterEach(() => { vi.restoreAllMocks() })
  const make = (w = 1440, h = 900) => {
    const box = { clientWidth: w, clientHeight: h }
    const world = createClinicScene(box, APP, names)
    return { world, box, stage: stages.at(-1), state: worlds.at(-1) }
  }
  const run = (world, sec, weather) => { for (let i = 0; i < Math.round(sec / 0.05); i++) world.update(swarm, 0.05, ecoFor(weather)) }
  const named = (scene, name) => {
    const found = scene.getObjectByName(name)
    expect(found, `falta ${name} en la escena`).toBeDefined()
    return found
  }
  const at = (mesh, i) => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return m }

  it('dibuja todas las geometrías y agitar sin NaN', () => {
    const { world, stage } = make()
    for (const weather of PROFILE.weathers) run(world, 9, weather)
    world.scare(1)
    world.setPointer(0, 0)
    run(world, 4)
    let bad = 0
    stage.scene.traverse((o) => {
      const lists = [...Object.values(o.geometry?.attributes ?? {}).map((a) => a.array), o.instanceMatrix?.array ?? []]
      for (const u of Object.values(o.material?.uniforms ?? {})) if (typeof u.value === 'number') lists.push([u.value])
      for (const l of lists) for (const v of l) if (!Number.isFinite(v)) bad++
    })
    expect(bad).toBe(0)
  }, 20000)

  it('los seres dorados se dibujan, alumbran y abren puertas solo cuando están', () => {
    const { world, stage, state } = make()
    run(world, 1)
    const mesh = named(stage.scene, 'dorados'), light = named(stage.scene, 'piso').material.uniforms.uGold.value
    for (let i = 0; i < 4; i++) { expect(at(mesh, i).determinant()).toBe(0); expect(light[i].w).toBe(0) }
    run(world, 25)
    const g = state.golden[0]
    expect(g.visible).toBe(true)
    const p = new Vector3().setFromMatrixPosition(at(mesh, 0))
    expect(Math.hypot(p.x - g.x, p.z - g.z)).toBeLessThan(0.01)
    expect(at(mesh, 0).determinant()).toBeGreaterThan(0.5)
    expect(light[0].w).toBeGreaterThan(0.4)
    // El frente de la figura mira al paciente.
    const front = new Vector3(1, 0, 0).transformDirection(at(mesh, 0))
    expect(front.x * -g.x + front.z * -g.z).toBeGreaterThan(0)
  })
  it('cada forma se dibuja con su propio cuerpo, y solo con ese', () => {
    const { world, stage, state } = make()
    const meshOf = { altos: 'dorados', doctorcitos: 'doctorcitos', carruaje: 'carruajes', fenix: 'fenix', abeja: 'abejas-doradas' }
    const sizes = new Set()
    for (const [form, name] of Object.entries(meshOf)) {
      Object.assign(state.visit, { active: false, wait: 0, form, count: 1, sun: false, said: 0 })
      for (const g of state.golden) g.visible = false
      run(world, 11)
      expect(state.golden[0].visible).toBe(true)
      for (const [other, mesh] of Object.entries(meshOf)) {
        const on = Math.abs(at(named(stage.scene, mesh), 0).determinant()) > 0.05
        expect(on, `${mesh} durante ${form}`).toBe(other === form)
      }
      const geo = named(stage.scene, name).geometry
      geo.computeBoundingSphere()
      sizes.add(geo.boundingSphere.radius.toFixed(2))
      state.visit.active = false
    }
    expect(sizes.size).toBe(5)
  }, 20000)
  it('el carro es un templo con alas: ruedas dentro de ruedas con ojos y siete caballos que no pisan al paciente', () => {
    const { world, stage, state } = make()
    const has = (name, k) => [...named(stage.scene, name).geometry.attributes.aPart.array].includes(k)
    Object.assign(state.visit, { active: false, wait: 0, form: 'altos', count: 1, sun: false, said: 0 })
    run(world, 11)
    expect(Math.abs(at(named(stage.scene, 'caballos'), 0).determinant())).toBeLessThan(1e-6)
    Object.assign(state.visit, { active: false, wait: 0, form: 'carruaje', count: 1, sun: false, said: 0 })
    run(world, 11)
    const horses = named(stage.scene, 'caballos'), g = state.golden[0]
    expect(at(horses, 0).determinant()).toBeCloseTo(1, 3)
    for (const name of ['ruedas', 'carruajes']) expect(has(name, 10), name).toBe(true) // ojos
    expect(has('carruajes', 8)).toBe(true) // alas
    for (const name of ['carruajes', 'ruedas', 'caballos']) {
      const { geometry } = named(stage.scene, name)
      expect(geometry.attributes.position.array.every(Number.isFinite)).toBe(true)
      geometry.computeBoundingBox()
    }
    const temple = named(stage.scene, 'carruajes').geometry.boundingBox, team = horses.geometry.boundingBox
    expect(temple.max.y).toBeGreaterThan(17)
    expect(temple.max.y).toBeLessThan(24) // cabe por la puerta
    expect(Math.max(temple.max.z, team.max.z)).toBeLessThan(8.5)
    expect(Math.hypot(g.x, g.z) - team.max.x).toBeGreaterThan(4.5) // el borde de la tarima
  }, 20000)
  it('en el umbral la sala se apaga, los ojos se cierran y la escena pide silencio', () => {
    const { world, stage, state } = make(), eco = ecoFor()
    const run = (world, sec) => { for (let i = 0; i < sec * 20; i++) world.update(swarm, 0.05, eco) }
    run(world, 2)
    expect(eco.hush).toBe(0)
    const { uGain } = named(stage.scene, 'columnas').material.uniforms, lit = uGain.value
    state.visit.wait = 500
    state.tide.t = state.tide.len
    run(world, 26)
    expect(eco.hush).toBe(1)
    expect(uGain.value).toBeLessThan(lit * 0.8)
    expect(eco.trance).toBeLessThan(0.12)
    const look = named(stage.scene, 'ojos').geometry.attributes.aLook
    for (let i = 0; i < look.count; i++) expect(look.getY(i)).toBeLessThan(0.05)
  }, 20000)
  it('la purga se ve salir, la mancha del piso se achica y la persona se aclara', () => {
    const { world, stage, state } = make()
    run(world, 1)
    const { uMurk } = named(stage.scene, 'piso').material.uniforms
    const drawn = () => ['flemas', 'virotes', 'bichos'].reduce((n, name) => {
      const mesh = named(stage.scene, name)
      for (let i = 0; i < mesh.count; i++) if (at(mesh, i).determinant() > 1e-6) n++
      return n
    }, 0)
    expect(uMurk.value).toBeCloseTo(1, 1)
    expect(drawn()).toBe(0)
    run(world, 28)
    expect(state.shades.filter((s) => s.k > 0).length).toBeGreaterThan(3)
    expect(drawn()).toBe(state.shades.filter((s) => s.k > 0.01).length)
    run(world, 14)
    expect(uMurk.value).toBeLessThan(0.4)
    expect(named(stage.scene, 'paciente').material.uniforms.uMurk).toBe(uMurk)
  })
  it('el sol llega al filtro de pantalla, y se va del todo', () => {
    const { world, stage, state } = make()
    const { uSun } = stage.passes[0].uniforms
    run(world, 1)
    expect(uSun.value).toBe(0)
    state.sunT = 0
    run(world, 6)
    expect(uSun.value).toBeGreaterThan(0.95)
    run(world, 14)
    expect(uSun.value).toBe(0)
  })
  it('la música crece cuando llega alguien y durante la purga', () => {
    const { world, state } = make()
    const eco = ecoFor()
    world.update(swarm, 0.05, eco)
    const calm = eco.trance
    expect(calm).toBeLessThan(0.45)
    let top = 0
    for (let i = 0; i < 560; i++) { world.update(swarm, 0.05, eco); top = Math.max(top, eco.trance); expect(eco.trance).toBeLessThanOrEqual(1) }
    expect(state.purging).toBe(true)
    expect(top).toBeGreaterThan(calm + 0.4)
  })
  const shown = (scene, name) => {
    const mesh = named(scene, name)
    return Array.from({ length: mesh.count }, (_, i) => Math.abs(at(mesh, i).determinant()) > 0.02).filter(Boolean).length
  }
  it('cada espíritu tiene su cuerpo, y solo se dibuja el que vino', () => {
    const { world, stage, state } = make()
    const forms = Object.keys(CONFIG.spirits.forms), sizes = new Set()
    for (const form of forms) {
      state.visit.wait = 60
      Object.assign(state.spirit, { active: false, wait: 0 })
      state.own.spirits.left = [form]
      run(world, 10)
      expect(state.spirit.form).toBe(form)
      for (const f of forms) expect(shown(stage.scene, `espiritu-${f}`), `${f} durante ${form}`).toBe(f === form ? 1 : 0)
      const p = new Vector3().setFromMatrixPosition(at(named(stage.scene, `espiritu-${form}`), 0))
      expect(p.distanceTo(new Vector3(state.spirit.x, state.spirit.y, state.spirit.z))).toBeLessThan(1)
      const { geometry } = named(stage.scene, `espiritu-${form}`)
      geometry.computeBoundingSphere()
      sizes.add(geometry.boundingSphere.radius.toFixed(2))
      run(world, 8)
      expect(shown(stage.scene, `espiritu-${form}`)).toBe(0)
    }
    expect(sizes.size).toBe(forms.length)
  }, 30000)
  it('los ángeles se dibujan como los describen: seis alas, cuatro caras, ruedas con ojos, cuatro espadas', () => {
    const { world, stage, state } = make()
    const meshes = { serafin: 'serafin', querubin: 'querubin', ofanim: 'ofanim', guardianes: 'guardianes' }
    for (const form of Object.keys(CONFIG.angels.forms)) {
      state.visit.wait = 60
      Object.assign(state.angel, { active: false, next: null, wait: 0 })
      Object.assign(state.smoke, { active: false, wait: 60 })
      state.own.angels.left = [form]
      run(world, 10)
      expect(state.angel.form).toBe(form)
      for (const [f, name] of Object.entries(meshes)) {
        const n = shown(stage.scene, name)
        if (f !== form) expect(n, `${f} durante ${form}`).toBe(0)
        else if (form === 'ofanim') expect(n).toBeGreaterThan(1)
        else expect(n).toBe(form === 'guardianes' ? 4 : 1)
      }
      run(world, 14)
    }
    const eyesOn = (name) => named(stage.scene, name).geometry.userData.eyes
    expect(eyesOn('ofanim')).toBeGreaterThanOrEqual(16)
    expect(eyesOn('querubin')).toBeGreaterThanOrEqual(12)
    expect(named(stage.scene, 'serafin').geometry.userData.wings).toBe(6)
    expect(named(stage.scene, 'querubin').geometry.userData).toMatchObject({ wings: 4, faces: 4 })
  }, 30000)
  it('el paciente se enciende cuando le entra un espíritu: de oro o de colores', () => {
    const { world, stage, state } = make()
    const { uSpell } = named(stage.scene, 'paciente').material.uniforms
    run(world, 1)
    expect(uSpell.value.x).toBe(0)
    for (const mode of ['oro', 'colores']) {
      Object.assign(state.spell, { mode, t: 12 })
      run(world, 8)
      expect(uSpell.value.x).toBeGreaterThan(0.95)
      if (mode === 'oro') expect(uSpell.value.y).toBeGreaterThan(0.9)
      else expect(uSpell.value.y).toBeLessThan(0.1)
    }
    // La luz del cuerpo también alcanza a la sala.
    expect(named(stage.scene, 'piso').material.uniforms.uSpell).toBe(uSpell)
  })
  it('el paciente medita sentado en un zafu, y su coronilla es lo más alto', () => {
    const { world, stage, state } = make()
    run(world, 4)
    expect(stage.scene.getObjectByName('camilla')).toBeUndefined()
    const box = (name) => { const m = named(stage.scene, name); m.updateMatrixWorld(true); return new Box3().setFromObject(m, true) }
    const body = box('paciente'), seat = box('zafu'), size = body.getSize(new Vector3())
    expect(size.y).toBeGreaterThan(size.x)
    expect(size.y).toBeGreaterThan(size.z)
    // Apoyado: ni flotando sobre el cojín ni hundido en él.
    expect(body.min.y).toBeLessThan(seat.max.y)
    expect(body.min.y).toBeGreaterThan(seat.min.y)
    expect(Math.abs(body.max.y - state.patient.y - CONFIG.patient.crown)).toBeLessThan(0.15)
    expect(seat.max.x).toBeLessThan(5.5)
  })
  it('la luz se dibuja solo cuando baja, y termina justo en la coronilla', () => {
    const { world, stage, state } = make()
    const ray = named(stage.scene, 'luz-coronilla')
    const { uCrown } = named(stage.scene, 'paciente').material.uniforms
    run(world, 1)
    expect(ray.visible).toBe(false)
    expect(uCrown.value.x).toBe(0)
    state.visit.wait = 60
    state.crown.wait = 0
    run(world, 9)
    expect(ray.visible).toBe(true)
    expect(uCrown.value.x).toBeGreaterThan(0.9)
    const span = new Box3().setFromObject(ray)
    expect(Math.abs(span.min.y - state.patient.y - CONFIG.patient.crown)).toBeLessThan(0.3)
    expect(span.max.y).toBeGreaterThan(CONFIG.lamp.y - 1)
    run(world, 14)
    expect(ray.visible).toBe(false)
  })
  it('la flor del ojo y su haz solo se dibujan cuando se abre', () => {
    const { world, stage, state } = make()
    const flower = named(stage.scene, 'lampara'), beam = named(stage.scene, 'haz')
    run(world, 1)
    expect([flower.visible, beam.visible]).toEqual([false, false])
    state.lamp.wait = 0
    run(world, 5)
    expect([flower.visible, beam.visible]).toEqual([true, true])
    expect(flower.material.uniforms.uOpen.value).toBe(1)
    expect(beam.material.uniforms.uOpen.value).toBe(1)
  })
  it('la gran boa se dibuja solo cuando pasa; la sala se oscurece y la escena avisa cuánto pesa', () => {
    const { world, stage, state } = make()
    const eco = ecoFor(), body = named(stage.scene, 'gran-boa'), head = named(stage.scene, 'gran-boa-cabeza')
    const { uWeight } = stage.passes[0].uniforms
    world.update(swarm, 0.05, eco)
    expect(body.visible || head.visible).toBe(false)
    expect(eco.weight).toBe(0)
    state.visit.wait = 60
    state.great.wait = 0
    for (let i = 0; i < 360; i++) world.update(swarm, 0.05, eco)
    expect(state.great.active).toBe(true)
    expect(body.visible && head.visible).toBe(true)
    expect(uWeight.value).toBe(1)
    expect(eco.weight).toBe(1)
    expect(eco.rough).toBe(1)
    const { position, normal } = body.geometry.attributes
    for (const v of [...position.array, ...normal.array]) if (!Number.isFinite(v)) throw new Error('NaN en la boa')
    // La cabeza va en la punta del cuerpo, y el cuerpo tiene grosor.
    const mid = new Vector3(), around = 18, ring = 40
    for (let k = 0; k < around; k++) mid.add(new Vector3().fromBufferAttribute(position, ring * (around + 1) + k))
    mid.divideScalar(around)
    expect(new Vector3().fromBufferAttribute(position, ring * (around + 1)).distanceTo(mid)).toBeGreaterThan(1)
    expect(new Vector3().fromBufferAttribute(position, 0).distanceTo(head.position)).toBeLessThan(6)
  })
  it('cada gran visita tiene su cuerpo, sin NaN, y lleva su ambiente al filtro de pantalla y al sonido', () => {
    const { world, stage, state } = make()
    const MESH = { hongo: ['hombre-hongo'], venado: ['venado', 'aguila'], ajolote: ['ajolote', 'ajolote-cabeza'], sirena: ['sirena'] }
    const shown = (name) => { const m = named(stage.scene, name); return m.visible && (m.isInstancedMesh ? at(m, 0).determinant() > 0.05 : true) }
    const { uWeight, uVivid, uVolt } = stage.passes[0].uniforms
    const eco = ecoFor()
    for (const form of Object.keys(MESH)) {
      Object.assign(state.visit, { active: false, wait: 90 })
      state.own.queue = []
      state.own.grands.left = [form]
      Object.assign(state.grand, { active: false, wait: 0 })
      for (let i = 0; i < 360; i++) world.update(swarm, 0.05, eco)
      for (const [other, list] of Object.entries(MESH)) for (const name of list) expect(shown(name), `${name} durante ${form}`).toBe(other === form)
      for (const name of MESH[form]) for (const a of Object.values(named(stage.scene, name).geometry.attributes)) expect(a.array.every(Number.isFinite), name).toBe(true)
      expect(uVivid.value).toBeCloseTo(CONFIG.grand.forms[form].vivid, 2)
      expect(uVolt.value).toBeCloseTo(CONFIG.grand.forms[form].volt, 2)
      expect(eco.volt).toBe(uVolt.value)
      expect(eco.weight).toBe(uWeight.value)
      expect(eco.rough).toBe(0) // la aspereza de parlante es solo de la boa
      expect(eco.weight > 0.5).toBe(form === 'hongo' || form === 'venado')
    }
  }, 40000)
  it('las bendiciones se dibujan: mariposas de oro o flores, y la sala entera cuando toca', () => {
    const { world, stage, state } = make()
    run(world, 1)
    expect(shown(stage.scene, 'mariposas')).toBe(0)
    expect(shown(stage.scene, 'flores')).toBe(0)
    for (const [kind, on, off] of [['oro', 'mariposas', 'flores'], ['florece', 'flores', 'mariposas'], ['siembra', 'flores', 'mariposas']]) {
      Object.assign(state.gift, { kind, active: true, t: 0, from: [{ x: 8, y: 7, z: 0 }] })
      run(world, 4)
      expect(shown(stage.scene, on), kind).toBeGreaterThan(5)
      expect(shown(stage.scene, off), kind).toBe(0)
      state.gift.active = false
    }
    state.bloom.t = 0
    run(world, 9)
    expect(shown(stage.scene, 'flores')).toBeGreaterThan(CONFIG.bloom.count * 0.9)
  })
  it('el humo se dibuja solo mientras pasa', () => {
    const { world, stage, state } = make()
    run(world, 1)
    const alpha = named(stage.scene, 'humos').geometry.attributes.aK.array
    expect(Math.max(...alpha)).toBe(0)
    state.smoke.wait = 0
    run(world, 10)
    expect(alpha.filter((k) => k > 0.2).length).toBeGreaterThan(3)
    state.smoke.t = 1e3
    run(world, 0.2)
    expect(Math.max(...alpha)).toBe(0)
  })
  it('es una clínica de plantas: hay lianas en las columnas', () => {
    expect(named(make().stage.scene, 'lianas').count).toBe(CONFIG.hall.doors)
  })
  it('la puerta que se dibuja abierta es la que cruza el ser dorado', () => {
    const { world, stage, state } = make()
    run(world, 16)
    const open = named(stage.scene, 'puertas').geometry.attributes.aOpen.array
    const i = open.indexOf(Math.max(...open))
    const p = new Vector3().setFromMatrixPosition(at(named(stage.scene, 'puertas'), i)).setY(0).normalize()
    const g = state.golden[0]
    expect(g.visible).toBe(true)
    expect(p.dot(new Vector3(g.x, 0, g.z).normalize())).toBeGreaterThan(0.97)
  })
  it('el pliegue de la sala llega al filtro de pantalla', () => {
    const { world, stage, state } = make()
    const { uFold } = stage.passes[0].uniforms
    run(world, 1)
    expect(uFold.value).toBe(0)
    world.scare(1)
    run(world, 4)
    expect(uFold.value).toBeGreaterThan(0.6)
    expect(uFold.value).toBe(state.fold)
  })
  it('todos los ojos se dibujan, y miran a la cámara cuando toca', () => {
    const { world, stage, state } = make()
    state.lamp.wait = 0 // con la flor abierta, para contar también su ojo
    run(world, 5)
    const eyes = named(stage.scene, 'ojos'), gaze = eyes.geometry.attributes.aGaze
    const facing = () => {
      let sum = 0
      for (let i = 0; i < eyes.count; i++) {
        const p = new Vector3().setFromMatrixPosition(at(eyes, i))
        expect(at(eyes, i).determinant()).toBeGreaterThan(0.1)
        sum += stage.camera.position.clone().sub(p).normalize().dot(new Vector3().fromBufferAttribute(gaze, i))
      }
      return sum / eyes.count
    }
    expect(facing()).toBeLessThan(0.7)
    state.gazeWait = 0
    run(world, 3)
    expect(facing()).toBeGreaterThan(0.98)
  })
  it('la etiqueta nombra al que está bajo el puntero, nunca a un ausente', () => {
    const { world, stage, state } = make()
    run(world, 1)
    stage.camera.updateMatrixWorld()
    const e = state.eyes.map((x) => ({ x, d: new Vector3(x.x, x.y, x.z).project(stage.camera) })).find(({ d }) => d.z < 1 && Math.abs(d.x) < 1)
    world.setPointer(...lensNDC(e.d.x, e.d.y, APP.render.fisheye))
    world.update(swarm, 0.001, ecoFor())
    expect(stage.labelEl.style.opacity).toBe('1')
    expect(stage.labelEl.textContent).toMatch(/^individuo ([0-9]|1[0-3])$/)
    world.setPointer(null, null)
    world.update(swarm, 0.001, ecoFor())
    expect(stage.labelEl.style.opacity).toBe('0')
  })
  it('en vertical se aleja sin salirse de la sala, y al volver recupera su distancia', () => {
    const { world, box, stage } = make()
    const far = () => stage.camera.position.distanceTo(stage.controls.target)
    const base = far()
    Object.assign(box, { clientWidth: 375, clientHeight: 812 })
    stage.onResize(stage.metrics)
    expect(far()).toBeGreaterThan(base * 1.1)
    Object.assign(box, { clientWidth: 1440, clientHeight: 900 })
    stage.onResize(stage.metrics)
    expect(far()).toBeCloseTo(base, 3)
    world.dispose()
    expect(stage.disposed).toBe(1)
  })
})
