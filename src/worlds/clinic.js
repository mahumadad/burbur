import * as THREE from 'three'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { createStage } from '../render/stage.js'
import { portraitOrbit } from '../render/stageOptions.js'
import { lensNDC } from '../render/lens.js'
import { createDraw, createPointCloud } from '../render/engine/points.js'
import { createCages } from '../render/engine/cages.js'
import { createClinic, stepClinic, scareClinic, slotPosition, serpentAt, floorOf, doorAngle } from '../sim/clinicField.js'
import { grandAt, hushAt, smooth, spineAt } from '../sim/clinicSpirits.js'
import { CONFIG as P, slotClass } from './clinic/definition.js'
import * as G from './clinic/geometry.js'
import * as S from './clinic/shaders.js'
import * as C from './clinic/chariot.js'
import { createGrandVisits } from './clinic/grandVisits.js'
import { createGreatBoa } from './clinic/greatBoa.js'
import { APPARITION_POINTS, createApparitions } from './clinic/apparitions.js'

// MUNDO CLÍNICA — una sala redonda que respira, vista desde adentro. Al centro, un
// paciente medita, y a ratos se le abre arriba una flor con un ojo; alrededor, doctores
// tótem, ojos y serpientes de cuentas. Cada tanto pasan seres dorados. Quién viene
// y cuándo lo decide sim/clinicField.js; este archivo solo lo dibuja. Espíritus,
// ángeles, humos y flores se dibujan en clinic/apparitions.js.

const TAU = Math.PI * 2
const SPARKS = 46 // chispas por ser dorado
const ROPES = 26

export function createClinicScene(container, cfg, agentNames = []) {
  const rc = cfg.render
  const q = Math.random
  // La cámara vive adentro: en vertical se aleja, pero sin salirse de la sala.
  const fit = () => Math.min(P.stage.orbit.maxDist, portraitOrbit(P.stage.camera.orbR, container.clientWidth / container.clientHeight))
  let fitted = fit()

  const foldPass = new ShaderPass(new THREE.ShaderMaterial({
    ...S.FOLD_SHADER,
    uniforms: { tDiffuse: { value: null }, uFold: { value: 0 }, uSun: { value: 0 }, uAspect: { value: 1 }, uT: { value: 0 }, uWeight: { value: 0 }, uVivid: { value: 0 }, uVolt: { value: 0 } },
  }))
  const foldU = foldPass.uniforms
  const stage = createStage(container, {
    ...cfg,
    stage: {
      ...P.stage, camera: { ...P.stage.camera, orbR: fitted },
      addPass: (composer) => composer.addPass(foldPass),
    },
  })
  const { scene, camera, controls } = stage
  const state = createClinic(P, slotClass, q)
  const { hall, lamp } = P

  // ─── Materiales ───────────────────────────────────────────────────────────
  const shared = {
    uT: { value: 0 }, uHue: { value: 0 }, uWarp: { value: 0.3 }, uGain: { value: 1 }, uMurk: { value: 1 }, uClock: { value: 0 },
    uSpell: { value: new THREE.Vector4() }, uAura: { value: new THREE.Vector4() }, uCrown: { value: new THREE.Vector4() },
    uGold: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  }
  const lampAt = new THREE.Vector3(0, lamp.y, 0)
  const shader = (uniforms, vertexShader, fragmentShader, over) =>
    new THREE.ShaderMaterial({ uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader, ...over })
  const ornate = (cells, swell = 0) => shader(
    { uCells: { value: new THREE.Vector2(...cells) }, uSwell: { value: swell }, uLamp: { value: lampAt } },
    S.ORNATE_VERT, S.ORNATE_FRAG, { side: THREE.DoubleSide })
  /** Cuerpo con alas: `flap` es cadencia, amplitud y altura del hombro. */
  const flier = (flap) => {
    const mat = ornate([5, 6])
    mat.uniforms.uFlap = { value: new THREE.Vector3(...flap) }
    mat.defines = { WINGED: 1 }
    return mat
  }
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }

  function add(name, geo, mat) {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    scene.add(mesh)
    return mesh
  }
  function many(name, geo, mat, count, seed = (i) => i / count) {
    const mesh = new THREE.InstancedMesh(geo, mat, count)
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => seed(i)), 1))
    mesh.name = name
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  }
  const perInstance = (mesh, name, size) => {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * size), size)
    attr.setUsage(THREE.DynamicDrawUsage)
    mesh.geometry.setAttribute(name, attr)
    return attr
  }
  const dummy = new THREE.Object3D()
  function pose(mesh, i, x, y, z, turn = 0, tilt = 0, size = 1) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, -turn, -tilt, 'YXZ') // el frente es +x: inclinarse es girar en z
    dummy.scale.setScalar(size)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }

  // ─── La sala ──────────────────────────────────────────────────────────────
  add('piso', new THREE.CircleGeometry(hall.radius + 0.5, 96).rotateX(-Math.PI / 2),
    shader({ uSpan: { value: 0 }, uDim: { value: 0.95 } }, S.HALL_VERT, S.HALL_FRAG))
  add('boveda', G.vaultGeometry(hall),
    shader({ uSpan: { value: 25 }, uDim: { value: 1.35 } }, S.HALL_VERT, S.HALL_FRAG, { side: THREE.DoubleSide }))

  const columns = many('columnas', G.columnGeometry(41), ornate([12, 26], 0.05), hall.doors)
  const DOOR = [17, 25]
  const doors = many('puertas', new THREE.PlaneGeometry(...DOOR), shader({}, S.DOOR_VERT, S.DOOR_FRAG, { side: THREE.DoubleSide }), hall.doors)
  const doorOpen = perInstance(doors, 'aOpen', 1)
  for (let i = 0; i < hall.doors; i++) {
    const a = doorAngle(P, i), r = hall.radius - 2.2
    dummy.position.set(Math.cos(a) * r, DOOR[1] / 2 - 0.05, Math.sin(a) * r)
    dummy.rotation.set(0, -a - Math.PI / 2, 0)
    dummy.scale.setScalar(1)
    dummy.updateMatrix()
    doors.setMatrixAt(i, dummy.matrix)
  }

  // Lianas: una pareja enroscada en cada columna, y otras que cuelgan de la bóveda.
  const vines = many('lianas', G.lianaGeometry({ height: 41, radius: 4.3, turns: 3, thick: 0.34, leaves: 26, along: 150 }), ornate([1, 1]), hall.doors)
  for (let i = 0; i < hall.doors; i++) {
    const a = doorAngle(P, i + 0.5)
    pose(vines, i, Math.cos(a) * hall.columns, 0, Math.sin(a) * hall.columns, a)
  }
  const ropes = many('cuerdas', G.lianaGeometry({ height: 40, radius: 0.24, turns: 9, thick: 0.17, leaves: 18, along: 110 }), ornate([1, 1]), ROPES, () => q())
  for (let i = 0; i < ROPES; i++) {
    const a = ((i + 0.5) / ROPES) * TAU, r = 40 + q() * 5
    pose(ropes, i, Math.cos(a) * r, -3, Math.sin(a) * r, a, (q() - 0.5) * 0.24)
  }

  // ─── Lámpara, haz, cojín y paciente ───────────────────────────────────────
  const openU = { uOpen: { value: 0 } }, lampU = { uBeat: { value: 0 }, ...openU }, liftU = { uLift: { value: 0 } }
  const flower = add('lampara', new THREE.PlaneGeometry(lamp.size * 2, lamp.size * 2),
    shader(lampU, S.QUAD_VERT, S.LAMP_FRAG, { transparent: true, side: THREE.DoubleSide }))
  flower.position.copy(lampAt)
  const beam = add('haz', new THREE.CylinderGeometry(2.2, 5.2, 1, 48, 1, true), shader({ ...liftU, ...openU }, S.QUAD_VERT, S.BEAM_FRAG, glow))
  beam.renderOrder = 3
  add('tarima', G.daisGeometry(P.patient.low), ornate([10, 3]))
  add('zafu', G.zafuGeometry(P.patient.low), ornate([1, 1]))
  const patient = add('paciente', G.patientGeometry(),
    shader({ ...liftU, uSwell: { value: 0 } }, S.ORNATE_VERT, S.PATIENT_FRAG))

  // ─── Los que atienden ─────────────────────────────────────────────────────
  const doctors = many('doctores', G.doctorGeometry(), ornate([9, 8], 0.03), state.doctors.length)
  const golden = many('dorados', G.goldenGeometry(), ornate([1, 1], 0.015), state.golden.length)
  // Las otras figuras en que se presentan. Van de a una: solo usan el primer lugar.
  const little = many('doctorcitos', G.littleDoctorGeometry(), ornate([1, 1], 0.02), state.golden.length)
  const carriage = many('carruajes', C.carriageGeometry(), ornate([1, 1]), 1)
  const wheels = many('ruedas', C.wheelGeometry(), ornate([1, 1]), C.WHEEL.at.length)
  const trot = ornate([1, 1])
  trot.defines = { STRIDE: 1 }
  const horses = many('caballos', C.horsesGeometry(), trot, 1)
  const phoenix = many('fenix', G.phoenixGeometry(), flier([2.6, 0.42, 0.7]), 1)
  const bee = many('abejas-doradas', G.goldenBeeGeometry(), flier([26, 0.30, 1.6]), 1)
  const bird = many('pajarito', G.birdGeometry(), flier([17, 0.75, 0.2]), 1)
  const spread = new Map([phoenix, bee, bird].map((m) => [m, perInstance(m, 'aSpread', 1)]))
  // `mid` = altura del pecho sobre `g.y`; `cage` = la figura que lo envuelve.
  const BODY = {
    altos: { mesh: golden, mid: 6.2, cage: [5.6, 8.6, 4.4] },
    doctorcitos: { mesh: little, mid: 2.6, cage: [2.6, 3.9, 2.6] },
    carruaje: { mesh: carriage, mid: 8, cage: [8.5, 11.5, 11] },
    fenix: { mesh: phoenix, mid: 0.6, cage: [2.6, 3.0, 5.2] },
    abeja: { mesh: bee, mid: 0, cage: [4.0, 4.6, 7.6] },
  }

  // Lo que sale en la purga.
  const shade = (crawl) => new THREE.ShaderMaterial({
    uniforms: { ...shared, uCrawl: { value: new THREE.Vector2(...crawl) } }, vertexShader: S.SHADE_VERT, fragmentShader: S.SHADE_FRAG,
  })
  const SHADE = {
    flema: many('flemas', G.phlegmGeometry(), shade([0.13, 0]), state.shades.length),
    virote: many('virotes', G.dartGeometry(), shade([0.02, 0]), state.shades.length),
    bicho: many('bichos', G.verminGeometry(), shade([0.02, 0.2]), state.shades.length),
  }
  const { beads } = P.serpent
  const serpents = many('serpientes', (() => {
    const geo = new THREE.SphereGeometry(1, 18, 12)
    const { uv } = geo.attributes
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getY(i) * 0.3)
    geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(uv.count).fill(1), 1))
    return geo
  })(), ornate([1, 1]), state.serpents.length * beads, (i) => Math.floor(i / beads) * 0.21 + ((i % beads) % 6) / 6)

  const haloMesh = many('halos', new THREE.PlaneGeometry(30, 30), shader({ uGlow: { value: new THREE.Vector3(1.0, 0.64, 0.18) } }, S.QUAD_VERT, S.HALO_FRAG, glow), state.golden.length)
  const haloK = perInstance(haloMesh, 'aK', 1)
  haloMesh.renderOrder = 4

  // Todos los ojos en una malla: lámpara, doctores, flotantes, serpientes y columnas.
  const EYES = 1 + state.doctors.length + state.eyes.length + state.serpents.length + hall.doors * 2
  const eyes = many('ojos', new THREE.SphereGeometry(1, 40, 28), shader({}, S.EYE_VERT, S.EYE_FRAG), EYES)
  const gazeAt = perInstance(eyes, 'aGaze', 3), lookAt = perInstance(eyes, 'aLook', 3)
  const cages = createCages(scene, { max: state.eyes.length + state.golden.length, width: 1.4, opacity: 0.9 })

  // ─── Glifos que caen y chispas doradas ────────────────────────────────────
  const draw = createDraw(rc)
  draw.pointMaterial.blending = THREE.AdditiveBlending
  draw.uniforms.uAperture.value = 0
  const dust = createPointCloud(P.glyphs + state.golden.length * SPARKS + APPARITION_POINTS, draw.pointMaterial)
  dust.mesh.name = 'polvo'
  dust.mesh.renderOrder = 5
  scene.add(dust.mesh)
  const glyphs = Array.from({ length: P.glyphs }, () => ({ a: q() * TAU, r: 9 + Math.sqrt(q()) * 36, y: q(), v: 0.5 + q(), c: q() }))
  const HUES = [[0.1, 0.3, 1], [0, 0.85, 0.95], [1, 0.75, 0.15], [1, 0.3, 0.1], [1, 0.1, 0.7], [0.15, 0.85, 0.35]]
  function point(i, x, y, z, c, k, size) {
    dust.pos[i * 3] = x; dust.pos[i * 3 + 1] = y; dust.pos[i * 3 + 2] = z
    dust.col[i * 3] = c[0] * k; dust.col[i * 3 + 1] = c[1] * k; dust.col[i * 3 + 2] = c[2] * k
    dust.size[i] = size
  }

  const drawApparitions = createApparitions({
    state, shared, add, many, perInstance, pose, ornate, flier, shader, glow, point, camera, from: P.glyphs + state.golden.length * SPARKS,
  })

  const drawGreatBoa = createGreatBoa({ state, shared, add, many, perInstance, shader, glow, camera })

  const drawGrand = createGrandVisits({ state, shared, add, many, perInstance, pose, ornate, flier, shader, glow, camera })

  stage.setResizeHook((m) => {
    draw.uniforms.uProj.value = m.proj
    cages.setResolution(m.w * m.dpr, m.h * m.dpr)
    foldU.uAspect.value = m.w / m.h || 1
    // Al girar el teléfono se conserva el acercamiento que eligió la persona.
    const next = fit()
    if (next !== fitted) {
      camera.position.sub(controls.target).multiplyScalar(next / fitted).add(controls.target)
      fitted = next
    }
  })

  // ─── Cuadro a cuadro ──────────────────────────────────────────────────────
  const look = { flow: 0.6, warp: 0.3, hue: 0 }
  let trance = 0.2, flow = 0, drop = 0, clock = 0, glyphK = 0
  const focus = new THREE.Vector3(), dir = new THREE.Vector3(), aim = new THREE.Vector3(), _p = {}
  let nEye = 0, lids = 0
  /** Un ojo que mira al foco de la sala y, cuando toca, a quien está mirando. */
  function eye(x, y, z, size, hue, flash = 0, open = 0.78) {
    open *= 1 - lids // en el umbral hasta los ojos de los muros se cierran
    dir.subVectors(focus, aim.set(x, y, z)).normalize()
    aim.subVectors(camera.position, aim).normalize()
    dir.lerp(aim, state.gaze).normalize()
    if (!(dir.lengthSq() > 0.5)) dir.copy(aim)
    const beat = (clock * 0.11 + hue * 3.7) % 1
    const shut = Math.max(0, 1 - Math.abs(beat - 0.5) * 60)
    pose(eyes, nEye, x, y, z, 0, 0, size)
    gazeAt.setXYZ(nEye, dir.x, dir.y, dir.z)
    lookAt.setXYZ(nEye++, hue, open * (1 - shut), flash)
  }

  function drawGuests(swarm) {
    const slots = swarm.flash
    state.golden.forEach((g, i) => {
      const near = g.visible ? Math.min(1, Math.max(0, (hall.radius - Math.hypot(g.x, g.z)) / 8)) : 0
      const form = P.golden.forms[g.form], own = BODY[g.form]
      for (const key in BODY) if (i < BODY[key].mesh.count) pose(BODY[key].mesh, i, 0, -50, 0, 0, 0, 0)
      // Los que van de pie se inclinan sobre la persona; los demás no.
      const bow = own.mesh === golden || own.mesh === little ? g.tend * 0.3 : 0
      if (g.visible) pose(own.mesh, i, g.x, g.y, g.z, g.heading, bow, form.size)
      spread.get(own.mesh)?.setX(i, g.spread)
      const chest = g.y + own.mid
      shared.uGold.value[i].set(g.x, chest, g.z, near * form.light * (0.69 + g.tend * 0.43))
      dummy.position.set(g.x, chest + 1.8 * form.size, g.z)
      dummy.quaternion.copy(camera.quaternion)
      dummy.scale.setScalar((form.fly ? 1.5 : form.size) * (1 + g.tend * 0.15))
      dummy.updateMatrix()
      haloMesh.setMatrixAt(i, dummy.matrix)
      haloK.setX(i, near * (0.75 + 0.25 * g.tend + 0.3 * slots[g.index]))
      if (near > 0) {
        cages.put('octa', {
          x: g.x, y: chest, z: g.z, fx: Math.cos(g.heading), fy: 0, fz: Math.sin(g.heading),
          across: own.cage[0], high: own.cage[1], long: own.cage[2], spin: form.fly ? 0 : clock * 0.15,
        }, [1, 0.74, 0.24], near * 0.8)
      }
      for (let k = 0; k < SPARKS; k++) {
        const u = (k / SPARKS + clock * 0.07 * (1 + (k % 3) * 0.3)) % 1
        const a = k * 2.4 + clock * 0.5, r = (1.6 + 2.6 * Math.sin(u * Math.PI)) * (form.fly ? 2.2 : 1)
        point(P.glyphs + i * SPARKS + k, g.x + Math.cos(a) * r, chest - own.mid * 0.95 + (u - (form.fly ? 0.6 : 0)) * 13 * form.size, g.z + Math.sin(a) * r, [1, 0.72, 0.25],
          near * Math.sin(u * Math.PI), near > 0 ? 0.10 + 0.08 * (k % 3) : 0)
      }
    })
    drawWheels()
    for (const key in BODY) BODY[key].mesh.instanceMatrix.needsUpdate = true
    for (const attr of spread.values()) attr.needsUpdate = true
    haloMesh.instanceMatrix.needsUpdate = haloK.needsUpdate = true
  }

  let roll = 0, wasX = 0, wasZ = 0
  function drawWheels() {
    const g = state.golden[0], on = g.visible && g.form === 'carruaje'
    const went = Math.hypot(g.x - wasX, g.z - wasZ)
    if (went < 3) roll += went / C.WHEEL.r
    wasX = g.x; wasZ = g.z
    const c = Math.cos(g.heading), s = Math.sin(g.heading)
    C.WHEEL.at.forEach(([f, side], i) => pose(wheels, i, g.x + c * f - s * side, g.y + C.WHEEL.r, g.z + s * f + c * side, g.heading, roll, on ? 1 : 0))
    pose(horses, 0, g.x, g.y, g.z, g.heading, 0, on ? 1 : 0)
    wheels.instanceMatrix.needsUpdate = horses.instanceMatrix.needsUpdate = true
  }

  function drawPurge() {
    state.shades.forEach((s, i) => {
      for (const kind in SHADE) pose(SHADE[kind], i, s.x, s.y, s.z, s.heading, 0, kind === s.kind && s.k > 0 ? s.k * 1.8 : 0)
    })
    for (const kind in SHADE) SHADE[kind].instanceMatrix.needsUpdate = true
    const b = state.bird
    pose(bird, 0, b.x, b.y, b.z, b.heading, 0, b.k * 1.15)
    spread.get(bird).setX(0, 1)
    bird.instanceMatrix.needsUpdate = true
  }

  function drawStaff(swarm) {
    state.doctors.forEach((d, i) => {
      const f = swarm.flash[d.index], tilt = d.bow * 0.28
      pose(doctors, i, d.x, d.y, d.z, d.heading, tilt, 1 + f * 0.05)
      const fwd = Math.sin(tilt) * 7.3, up = Math.cos(tilt) * 7.3
      eye(d.x + Math.cos(d.heading) * fwd, d.y + up, d.z + Math.sin(d.heading) * fwd, 1.32, d.seed, f)
    })
    state.eyes.forEach((e) => {
      const f = swarm.flash[e.index], s = P.eye.size
      eye(e.x, e.y, e.z, s * (1 + f * 0.1), e.seed, f, 0.9)
      cages.put('ico', { x: e.x, y: e.y, z: e.z, fx: Math.cos(clock * 0.3 + e.seed * 9), fy: 0.2, fz: Math.sin(clock * 0.3 + e.seed * 9), across: s * 1.75, high: s * 1.75, long: s * 1.75, spin: clock * 0.2 },
        HUES[(e.index * 2) % 6], 0.75 + f)
    })
    state.serpents.forEach((s, i) => {
      const f = swarm.flash[s.index]
      for (let k = 0; k < beads; k++) {
        serpentAt(P, s, state.t - k * P.serpent.gapSec, _p, state.tide)
        const u = k / beads
        pose(serpents, i * beads + k, _p.x, _p.y, _p.z, k * 0.7, k * 0.4, (0.62 - 0.45 * u) * (1 + 0.14 * Math.sin(k * 0.9 - clock * 3) + f * 0.2))
      }
      eye(s.x, s.y, s.z, 0.85, s.seed, f, 0.88)
    })
    doctors.instanceMatrix.needsUpdate = serpents.instanceMatrix.needsUpdate = true
  }

  function drawDust(step, eco) {
    glyphK += (Math.min(1, eco.rain) - glyphK) * (1 - Math.exp(-0.8 * step))
    drop += step
    glyphs.forEach((g, i) => {
      const u = 1 - ((g.y + drop * 0.035 * g.v) % 1)
      const c = HUES[(g.c * 6) | 0]
      // Siempre flotan algunos; con la lluvia de glifos caen todos.
      const on = Math.min(1, Math.max(0, (0.18 + glyphK - i / P.glyphs) * 6))
      point(i, Math.cos(g.a + clock * 0.02) * g.r, 0.5 + u * 34, Math.sin(g.a + clock * 0.02) * g.r, c,
        on * Math.sin(u * Math.PI) * 0.9, on * (0.10 + 0.10 * g.c))
    })
    dust.commit()
  }

  // ─── Etiqueta flotante (con la corrección del lente) ──────────────────────
  const _proj = new THREE.Vector3(), _slot = {}
  let ptrX = null, ptrY = null
  const rise = (s) => (s.type === 'golden' ? BODY[s.form].mid : s.type === 'doctor' ? 5 : 0)
  function updateLabel() {
    let best = -1, bestD = 0.12, atX = 0, atY = 0
    if (ptrX !== null) {
      for (let i = 0; i < state.slots.length; i++) {
        const p = slotPosition(state, i, _slot)
        if (!p.visible) continue
        _proj.set(p.x, p.y + rise(state.slots[i]), p.z).project(camera)
        if (_proj.z > 1) continue
        const [sx, sy] = lensNDC(_proj.x, _proj.y, rc.fisheye)
        const d = Math.hypot(sx - ptrX, sy - ptrY)
        if (d < bestD) { bestD = d; best = i; atX = sx; atY = sy }
      }
    }
    const { style } = stage.labelEl
    if (best < 0 || !agentNames[best]) { style.opacity = '0'; return }
    const { w, h, ox, oy } = stage.metrics
    style.left = ox + (atX * 0.5 + 0.5) * w + 'px'
    style.top = oy + (-atY * 0.5 + 0.5) * h - 14 + 'px'
    stage.labelEl.textContent = agentNames[best]
    style.opacity = '1'
  }

  function update(swarm, dt, eco) {
    const step = dt || 0.016
    clock += step
    state.viewer = Math.atan2(camera.position.z, camera.position.x)
    const events = stepClinic(state, P, step, eco, q)
    const floor = floorOf(P, eco.seasonT)
    eco.seasonLabel = floor.label
    // La música sigue a la sala: calma en la espera, plena con visita, purga o sol.
    const care = Math.max(...state.golden.map((g) => (g.visible ? 0.45 + 0.3 * g.tend : 0)))
    const heat = Math.min(1, 0.2 + Math.max(care, state.purging ? 0.6 : 0, state.fold * 0.5, state.spell.k * 0.55, state.angel.active ? 0.5 : 0, state.grand.active ? 0.7 : 0) + state.sun * 0.25)
    // La oleada empuja; en el umbral casi no queda música.
    eco.heat = state.tide.heat
    const hush = eco.hush = smooth(hushAt(P, state.tide, state.t))
    const push = Math.min(1, heat + state.tide.heat * 0.2) * (1 - 0.95 * hush)
    trance += (push - trance) * (1 - Math.exp(-0.6 * step))
    eco.trance = trance
    eco.rough = smooth(state.great.weight)
    const weight = eco.weight = Math.max(smooth(state.great.weight), state.mood.weight)
    const vivid = state.mood.vivid, volt = eco.volt = state.mood.volt

    const target = P.weathers[eco.weather], ease = 1 - Math.exp(-0.5 * step)
    for (const key in look) look[key] += (target[key] - look[key]) * ease
    flow += step * look.flow * floor.flow * (1 + 0.5 * state.tide.heat - 0.7 * hush)
    shared.uT.value = flow
    shared.uHue.value = look.hue + clock * 0.004
    shared.uWarp.value = look.warp + weight * 0.7 // hasta los muros ceden
    shared.uGain.value += ((0.55 + 0.42 * eco.gain) * (1 - 0.5 * hush) - shared.uGain.value) * ease
    foldU.uFold.value = state.fold
    foldU.uSun.value = state.sun
    foldU.uWeight.value = weight
    foldU.uVivid.value = vivid
    foldU.uVolt.value = volt
    shared.uMurk.value = state.burden
    shared.uClock.value = clock % 1000
    foldU.uT.value = clock
    lampU.uBeat.value = 1 + state.patient.lift
    liftU.uLift.value = state.patient.lift

    nEye = 0
    lids = hush
    cages.begin()
    // Todos miran al que llegó; si no hay nadie, al paciente.
    const guest = state.golden.find((g) => g.visible), { spirit, great, grand } = state
    if (great.active) spineAt(P, great, 0, aim)
    else if (grand.active && grand.route) spineAt(P, grand, 0, aim)
    else if (grand.active) { grandAt(P, grand, 0, _p); aim.set(_p.x, 12, _p.z) }
    else if (guest) aim.set(guest.x, guest.y + BODY[guest.form].mid, guest.z)
    else if (spirit.active) aim.set(spirit.x, spirit.y + 3, spirit.z)
    else aim.set(0, state.patient.y, 0)
    focus.lerp(aim, 1 - Math.exp(-2 * step))

    const open = openU.uOpen.value = smooth(state.lamp.k)
    flower.visible = beam.visible = open > 0
    flower.quaternion.copy(camera.quaternion)
    dir.subVectors(camera.position, lampAt).normalize()
    eye(dir.x * 0.6, lamp.y + dir.y * 0.6, dir.z * 0.6, Math.max(0.001, (2.1 + 0.1 * Math.sin(clock * 1.14)) * open), 0.14, state.patient.lift * 0.5, 0.92 * open)
    const { y } = state.patient
    patient.position.y = y
    // Sentado apenas se mueve; cuando flota se mece un poco. Respira con la sala.
    const loose = 0.25 + state.patient.lift, chest = 1 + 0.018 * Math.sin(state.breath * TAU)
    patient.rotation.set(Math.sin(clock * 0.4) * 0.03 * loose, -P.patient.face + Math.sin(clock * 0.11) * 0.12 * loose, Math.sin(clock * 0.31) * 0.03 * loose)
    patient.scale.set(chest, 1, chest)
    const crown = y + P.patient.crown
    beam.scale.y = lamp.y - crown
    beam.position.y = (lamp.y + crown) / 2
    beam.rotation.y = clock * 0.05

    for (let i = 0; i < hall.doors; i++) {
      const a = doorAngle(P, i + 0.5)
      const x = Math.cos(a) * hall.columns, z = Math.sin(a) * hall.columns
      pose(columns, i, x, 0, z, clock * 0.05 * (i % 2 ? 1 : -1))
      doorOpen.setX(i, state.doors[i].open)
      for (const [k, h] of [[0, 13.5], [1, 22.5]]) eye(x - Math.cos(a) * 2.5, h, z - Math.sin(a) * 2.5, 1.45, (i * 0.17 + k * 0.4) % 1, 0, 0.72)
    }
    columns.instanceMatrix.needsUpdate = doorOpen.needsUpdate = true

    drawGuests(swarm)
    drawPurge()
    drawApparitions(clock, step)
    drawGreatBoa(clock)
    drawGrand(clock)
    drawStaff(swarm)
    eyes.instanceMatrix.needsUpdate = gazeAt.needsUpdate = lookAt.needsUpdate = true
    cages.commit()
    drawDust(step, eco)
    updateLabel()
    stage.render(step)
    return events
  }

  return {
    update,
    // AGITAR: la sala se pliega y los dorados vienen a ver.
    scare: (strength = 1) => { scareClinic(state, P, strength); stage.flash(0.12 * strength) },
    setPointer: (x, y) => { ptrX = x; ptrY = y },
    flash: stage.flash, resize: stage.resize,
    dispose: () => { foldPass.dispose(); stage.dispose() },
    camera, controls,
  }
}
