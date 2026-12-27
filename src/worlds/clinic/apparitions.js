import * as THREE from 'three'
import { angelAt, angelCount, flowerAt, giftAt, smokeAt } from '../../sim/clinicSpirits.js'
import { CONFIG as P } from './definition.js'
import * as S from './shaders.js'
import * as B from './spirits.js'

// Dibuja lo que pasa por la clínica además de los seres dorados: espíritus, ángeles,
// humos y flores. Quién, cuándo y dónde lo decide sim/clinicSpirits.js.

const TRAIL = 54 // chispas de cada uno
export const APPARITION_POINTS = TRAIL * 4

const SMOKE_TINT = {
  tabaco: [[0.26, 0.34, 0.72], [0.80, 0.90, 1.0]],
  copal: [[0.80, 0.42, 0.12], [1.0, 0.90, 0.62]],
  gloria: [[0.86, 0.42, 0.62], [1.0, 0.94, 0.80]],
}

/** `kit` trae lo que la escena ya sabe hacer: mallas, materiales, puntos y poses. */
export function createApparitions({ state, shared, add, many, perInstance, pose, ornate, flier, shader, glow, point, camera, from }) {
  const steady = (mesh) => { perInstance(mesh, 'aSpread', 1).array.fill(1); return mesh }
  const moving = (mat, define, uniforms = {}) => {
    mat.defines = { [define]: 1 }
    for (const key in uniforms) mat.uniforms[key] = { value: uniforms[key] }
    return mat
  }
  const swim = (cells, wave) => moving(ornate(cells), 'SWIM', { uSwim: new THREE.Vector4(...wave) })
  const one = (seed) => () => seed

  const SPIRIT = {
    pantera: many('espiritu-pantera', B.pantherGeometry(), moving(ornate([1, 1]), 'STRIDE'), 1, one(0.1)),
    bufeo: many('espiritu-bufeo', B.dolphinGeometry(), swim([1, 1], [0.45, 2.6, 0.75, 0]), 1, one(0.60)),
    boa: many('espiritu-boa', B.boaGeometry(), swim([5, 1.25], [0.52, 2.2, 0.55, 1.7]), 1, one(0.3)),
    colibri: steady(many('espiritu-colibri', B.hummingbirdGeometry(), flier([24, 0.65, 1.0]), 1, one(0.12))),
    ayahuma: many('espiritu-ayahuma', B.ayahumaGeometry(), ornate([1, 1.5], 0.012), 1, one(0.55)),
    flor: many('espiritu-flor', B.flowerGeometry(), ornate([1, 1.6], 0.03), 1, one(0.5)),
  }
  // Altura del centro de la figura sobre su punto de apoyo.
  const MID = { pantera: 3.8, ayahuma: 5 }
  const ANGEL = {
    serafin: steady(many('serafin', B.seraphGeometry(), flier([1.9, 0.34, 0.8]), 1)),
    querubin: steady(many('querubin', B.cherubGeometry(), flier([1.3, 0.16, 1.6]), 1)),
    ofanim: many('ofanim', B.ophanGeometry(), ornate([64, 4]), 3),
    guardianes: steady(many('guardianes', B.guardianGeometry(), flier([1.5, 0.16, 6.4]), angelCount(P, 'guardianes'))),
  }
  const SIZE = { serafin: 1.15, querubin: 1.25, ofanim: 1.3, guardianes: 0.85 }
  const HALO = { serafin: 0.55, querubin: 0.3, ofanim: 0.25, guardianes: 0.35 }
  const core = many('ofanim-centro', B.ophanCoreGeometry(), ornate([1, 1]), 1)
  const ember = many('brasa', new THREE.IcosahedronGeometry(0.55, 2), shader({}, `
    uniform float uClock; varying vec3 vN;
    void main(){ vN = normal; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * (1.0 + 0.12 * sin(uClock * 9.0)), 1.0); }`,
  'varying vec3 vN; void main(){ gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.95, 0.72), 0.5 + 0.5 * vN.y), 1.0); }'), 1)

  const { gifts, bloom, smoke } = P
  const flowers = many('flores', B.blossomGeometry(), ornate([1, 1]), gifts.count + bloom.count, (i) => (i * 0.618) % 1)
  const flutter = steady(many('mariposas', B.butterflyGeometry(), flier([13, 0.85, 0]), gifts.count))

  // Resplandores: uno por espíritu, cuatro para ángeles y uno para el paciente.
  const halos = many('halos-visita', new THREE.PlaneGeometry(30, 30), shader({ uGlow: { value: new THREE.Vector3(0.95, 0.70, 0.42) } }, S.QUAD_VERT, S.HALO_FRAG, glow), 6)
  const haloK = perInstance(halos, 'aK', 1)
  halos.renderOrder = 4
  const tint = { uThin: { value: new THREE.Vector3() }, uThick: { value: new THREE.Vector3() } }
  const smokes = many('humos', new THREE.PlaneGeometry(2, 2), shader(tint, S.QUAD_VERT, S.SMOKE_FRAG, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), smoke.puffs)
  const smokeK = perInstance(smokes, 'aK', 1)
  smokes.renderOrder = 6

  // La luz que entra por la coronilla: un rayo, un loto que se abre y chispas que bajan.
  const ray = add('luz-coronilla', new THREE.CylinderGeometry(1.5, 0.22, 1, 40, 1, true), shader({}, S.QUAD_VERT, S.CROWN_FRAG, glow))
  const lotus = add('loto-coronilla', new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), shader({}, S.QUAD_VERT, S.LOTUS_FRAG, glow))
  ray.renderOrder = lotus.renderOrder = 5

  const dummy = new THREE.Object3D(), lay = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3()
  /** Un plano que siempre mira a la cámara. */
  function board(mesh, i, x, y, z, size) {
    dummy.position.set(x, y, z)
    dummy.quaternion.copy(camera.quaternion)
    dummy.scale.setScalar(size)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  function halo(i, x, y, z, k, size) { board(halos, i, x, y, z, size); haloK.setX(i, k) }
  const hide = (mesh) => { for (let i = 0; i < mesh.count; i++) pose(mesh, i, 0, -50, 0, 0, 0, 0) }
  function trail(slot, x, y, z, k, color, clock, wide, tall) {
    for (let j = 0; j < TRAIL; j++) {
      const u = (j / TRAIL + clock * 0.09 * (1 + (j % 3) * 0.3)) % 1, a = j * 2.4 + clock * 0.6
      const r = wide * (0.4 + 0.6 * Math.sin(u * Math.PI))
      point(from + slot * TRAIL + j, x + Math.cos(a) * r, y + (u - 0.5) * tall, z + Math.sin(a) * r, color(j), k * Math.sin(u * Math.PI), k > 0.01 ? 0.10 + 0.08 * (j % 3) : 0)
    }
  }
  const HUE = [[0.2, 0.6, 1], [0, 0.95, 0.85], [1, 0.8, 0.25], [1, 0.35, 0.7], [0.5, 1, 0.4]]
  const many5 = (j) => HUE[j % 5], pale = () => [1, 0.88, 0.62]

  function drawSpirit(clock) {
    const { spirit: s } = state, form = s.active ? s.form : null
    for (const key in SPIRIT) {
      const on = key === form
      // La flor gira sobre sí; los demás van hacia donde avanzan.
      pose(SPIRIT[key], 0, on ? s.x : 0, on ? s.y : -50, on ? s.z : 0, key === 'flor' ? clock * 0.4 : s.heading, key === 'flor' ? 0.4 : 0, on ? s.k * P.spirits.forms[key].size : 0)
      SPIRIT[key].instanceMatrix.needsUpdate = true
    }
    const k = form ? s.k : 0, mid = s.y + (MID[form] ?? 0) * s.k * (P.spirits.forms[form]?.size ?? 1)
    halo(0, s.x, mid, s.z, k * 0.55, 1.1)
    trail(0, s.x, mid, s.z, k, many5, clock, 4.5, 8)
    return { k: k * 0.8, x: s.x, y: mid, z: s.z }
  }

  const _at = {}
  function drawAngel(clock) {
    const { angel } = state, form = angel.active ? angel.form : null
    for (const key in ANGEL) if (key !== form) hide(ANGEL[key])
    if (form !== 'ofanim') hide(core)
    for (let i = 1; i < 5; i++) haloK.setX(i, 0)
    let lit = 0
    if (form) {
      for (let i = 0; i < angelCount(P, form); i++) {
        const p = angelAt(P, angel, i, _at), sway = Math.sin(clock * 0.8 + i) * 0.4
        const mid = p.y + sway + (form === 'guardianes' ? 7 : 0)
        if (form === 'ofanim') {
          // Una rueda dentro de otra: cada una con su propio eje.
          ANGEL.ofanim.setMatrixAt(0, wheel(p, sway, 1, 0.35, clock * 0.22, p.heading))
          ANGEL.ofanim.setMatrixAt(1, wheel(p, sway, 0.8, 1.45, -clock * 0.30, p.heading + 1.1))
          ANGEL.ofanim.setMatrixAt(2, wheel(p, sway, 0.62, -0.7, clock * 0.42, p.heading + 2.2))
          pose(core, 0, p.x, p.y + sway, p.z, p.heading, 0, p.k * 1.5)
        } else pose(ANGEL[form], i, p.x, p.y + sway, p.z, p.heading, 0, Math.max(1e-4, p.k) * SIZE[form])
        halo(1 + i, p.x, mid, p.z, p.k * HALO[form], form === 'guardianes' ? 0.8 : 1.9)
        lit = p.k
      }
      trail(1, _at.x, _at.y, _at.z, lit, pale, clock, 7, 14)
    } else trail(1, 0, -50, 0, 0, pale, clock, 0, 0)
    for (const key in ANGEL) ANGEL[key].instanceMatrix.needsUpdate = true
    core.instanceMatrix.needsUpdate = true
    const { ember: e } = state
    pose(ember, 0, e.x, e.y, e.z, 0, 0, e.k)
    ember.instanceMatrix.needsUpdate = true
    // Cuatro repartidos no alumbran desde un solo punto.
    return form === 'guardianes' ? { k: 0 } : { k: lit * 0.55, x: _at.x, y: _at.y, z: _at.z }
  }
  function wheel(p, sway, size, lean, spin, turn) {
    dummy.position.set(p.x, p.y + sway, p.z)
    dummy.rotation.set(lean, -turn + Math.PI / 2, spin, 'YXZ')
    dummy.scale.setScalar(Math.max(1e-4, p.k) * size * SIZE.ofanim)
    dummy.updateMatrix()
    return dummy.matrix
  }

  function drawGifts() {
    const { gift } = state, gold = gift.kind === 'oro'
    for (let i = 0; i < gifts.count; i++) {
      const g = giftAt(P, state, i, _at)
      pose(flutter, i, g.x, g.y, g.z, g.turn, 0.35, gold ? g.k * 1.1 : 0)
      pose(flowers, i, g.x, g.y, g.z, g.turn, 0.5 * Math.sin(g.turn), gold ? 0 : g.k * 1.15)
    }
    for (let i = 0; i < bloom.count; i++) {
      const f = flowerAt(P, state, i, _at)
      dummy.position.set(f.x, f.y, f.z)
      if (f.face === null) dummy.rotation.set(0.45 * Math.sin(f.turn * 5), f.turn, 0.45 * Math.cos(f.turn * 3))
      else dummy.quaternion.setFromUnitVectors(up, dir.set(Math.cos(f.face), 0.35, Math.sin(f.face)).normalize()).multiply(lay.setFromAxisAngle(up, f.turn))
      dummy.scale.setScalar(f.k * f.size * 1.9)
      dummy.updateMatrix()
      flowers.setMatrixAt(gifts.count + i, dummy.matrix)
    }
    flutter.instanceMatrix.needsUpdate = flowers.instanceMatrix.needsUpdate = true
  }

  function drawSmoke() {
    const [thin, thick] = SMOKE_TINT[state.smoke.kind] ?? SMOKE_TINT.copal
    tint.uThin.value.set(...thin)
    tint.uThick.value.set(...thick)
    for (let i = 0; i < smoke.puffs; i++) {
      const p = smokeAt(P, state, i, _at)
      smokeK.setX(i, p.k)
      board(smokes, i, p.x ?? 0, p.y ?? 0, p.z ?? 0, p.k > 0 ? p.size : 0)
    }
    smokes.visible = state.smoke.active
    smokes.instanceMatrix.needsUpdate = smokeK.needsUpdate = true
  }

  function drawCrown(clock) {
    const { crown: c, patient } = state, top = patient.y + P.patient.crown, high = P.lamp.y - top
    ray.visible = lotus.visible = c.active
    // Llena desde la coronilla hasta las rodillas.
    shared.uCrown.value.set(c.k, top + 0.6 - c.fill * 8.4, 0.25 + 0.75 * c.fill, 0)
    ray.scale.y = Math.max(0.01, high * c.down)
    ray.position.y = P.lamp.y - (high * c.down) / 2
    lotus.position.y = top + 0.15
    lotus.scale.setScalar(Math.max(0.01, c.fill))
    for (let j = 0; j < TRAIL; j++) {
      const u = (j / TRAIL + clock * 0.22 * (1 + (j % 3) * 0.25)) % 1, a = j * 2.4 + u * 5, r = 0.25 + 2.6 * (1 - u) ** 2
      const on = c.k * Math.sin(u * Math.PI) * (u < c.down ? 1 : 0)
      point(from + 3 * TRAIL + j, Math.cos(a) * r, P.lamp.y - high * u, Math.sin(a) * r, pale(), on, on > 0.01 ? 0.10 + 0.08 * (j % 3) : 0)
    }
    return { k: c.k * c.fill * 0.7, x: 0, y: top, z: 0 }
  }

  let gold = 1
  return function draw(clock, step) {
    const s = drawSpirit(clock), a = drawAngel(clock), c = drawCrown(clock)
    const top = [a, c].reduce((best, one) => (one.k > best.k ? one : best), s)
    shared.uAura.value.set(top.x ?? 0, top.y ?? 0, top.z ?? 0, top.k)
    drawGifts()
    drawSmoke()
    const { spell, patient } = state
    // Si cambia de modo con la luz encendida, pasa de uno a otro sin corte.
    const want = spell.mode === 'oro' ? 1 : 0
    gold = spell.k > 0 ? gold + (want - gold) * (1 - Math.exp(-1.5 * step)) : want
    const k = spell.k * spell.k * (3 - 2 * spell.k)
    shared.uSpell.value.set(k, gold, patient.y, 0)
    // Un solo resplandor para el cuerpo: el del espíritu o el de la luz.
    const shine = state.crown.k * state.crown.fill * 0.55
    halo(5, 0, patient.y + (shine > k * 0.5 ? 2 : 0), 0, Math.max(k * 0.5, shine), 0.95)
    trail(2, 0, patient.y + 1.5, 0, k, gold > 0.5 ? pale : many5, clock, 4.5, 9)
    halos.instanceMatrix.needsUpdate = haloK.needsUpdate = true
  }
}
