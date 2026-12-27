import * as THREE from 'three'
import { grandAt, smooth, spineAt } from '../../sim/clinicSpirits.js'
import { CONFIG as P } from './definition.js'
import { createSpineBody } from './greatBoa.js'
import * as B from './grandes.js'
import * as S from './shaders.js'

// Dibuja las grandes visitas. Quién viene, por dónde va y qué ambiente trae lo decide
// sim/clinicSpirits.js.

const FINS = 44, LEGS = [6.5, 6.5, 19, 19] // las patas, a qué distancia de la punta
const SIZE = { hongo: 1.4, venado: 1.45, aguila: 1.05, sirena: 1.1 }

export function createGrandVisits({ state, shared, add, many, perInstance, pose, ornate, flier, shader, glow, camera }) {
  const stride = ornate([1, 1])
  stride.defines = { STRIDE: 1 }
  const drift = ornate([1, 1])
  drift.defines = { DRIFT: 1 }
  const man = many('hombre-hongo', B.mushroomManGeometry(), flier([5, 0.22, 8.4]), 1)
  const deer = many('venado', B.deerGeometry(), stride, 1)
  const eagle = many('aguila', B.eagleGeometry(), flier([1.7, 0.34, 0.6]), 1)
  const mermaid = many('sirena', B.mermaidGeometry(), drift, 1)
  for (const mesh of [man, eagle]) perInstance(mesh, 'aSpread', 1).array.fill(1)
  const figures = [man, deer, eagle, mermaid]

  // Ajolote: tronco parejo y gordo; la cola, larga, se aplana y colea.
  const { ajolote: shape } = P.grand.forms, tail = (s) => smooth((s - 17) / (shape.long - 17))
  const golden = shader({}, S.BOA_VERT, S.AXOLOTL_FRAG, { side: THREE.DoubleSide })
  golden.defines = { GILLS: 1 }
  const ajolote = createSpineBody({ add }, 'ajolote', B.axolotlHeadGeometry(), golden, shape, {
    thick: (s, clock) => shape.girth * (0.80 + 0.20 * smooth(s / 9)) * (1 - 0.97 * tail(s)) * (1 + 0.025 * Math.sin(clock * 1.5 - s * 0.2)),
    flat: (s) => 1.12 - 0.72 * tail(s),
    sway: (s, clock) => Math.sin(s * 0.26 - clock * 2.1) * (0.25 + 2.3 * tail(s)) * smooth(s / 8),
  })
  const plain = shader({}, S.BOA_VERT, S.AXOLOTL_FRAG, { side: THREE.DoubleSide })
  const legs = many('ajolote-patas', B.axolotlLegGeometry(), plain, LEGS.length)
  const fins = many('ajolote-aleta', B.finGeometry(), shader({ uSwell: { value: 0 } }, S.ORNATE_VERT, S.FIN_FRAG, glow), FINS)
  fins.renderOrder = 4

  const halos = many('halos-grandes', new THREE.PlaneGeometry(30, 30), shader({ uGlow: { value: new THREE.Vector3(0.95, 0.62, 0.55) } }, S.QUAD_VERT, S.HALO_FRAG, glow), 2)
  const arcs = many('arcos', new THREE.PlaneGeometry(26, 26), shader({}, S.QUAD_VERT, S.ARC_FRAG, glow), 2)
  const haloK = perInstance(halos, 'aK', 1), arcK = perInstance(arcs, 'aK', 1)
  halos.renderOrder = 4
  arcs.renderOrder = 5

  const dummy = new THREE.Object3D(), basis = new THREE.Matrix4(), v = new THREE.Vector3(), down = new THREE.Vector3()
  function board(mesh, i, x, y, z, size) {
    dummy.position.set(x, y, z)
    dummy.quaternion.copy(camera.quaternion)
    dummy.scale.setScalar(size)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  function light(i, x, y, z, k, size, arc) {
    board(halos, i, x, y, z, size)
    haloK.setX(i, k)
    board(arcs, i, x, y, z, 1)
    arcK.setX(i, k * arc)
  }

  function drawAxolotl(clock) {
    const { grand: g } = state
    ajolote.lay(g, clock)
    for (let i = 0; i < FINS; i++) {
      // Arriba desde el lomo hasta la punta; abajo, solo en la cola.
      const low = i % 3 === 2, u = i / (FINS - 1), s = low ? 23 + u * (shape.long - 24) : 10 + u * (shape.long - 11)
      const { at, ahead, side, up } = ajolote.frame(g, s), r = ajolote.thick(s, clock), high = (low ? 1.5 : 2.5) * Math.sin(Math.PI * (0.12 + 0.8 * u)), h = (low ? -1 : 1) * (r * 0.9 + high * 0.3)
      basis.makeBasis(ahead, up, side).scale(v.set(1.5, low ? -high : high, 1)).setPosition(at.x + up.x * h, at.y + up.y * h, at.z + up.z * h)
      fins.setMatrixAt(i, basis)
    }
    LEGS.forEach((s, i) => {
      const { at, ahead, side, up } = ajolote.frame(g, s), r = ajolote.thick(s, clock), h = i % 2 ? 1 : -1
      // Las patas reman en el agua que no hay.
      down.copy(up).multiplyScalar(0.8).addScaledVector(side, -h * 0.6).normalize()
      const out = side.clone().multiplyScalar(0.8).addScaledVector(up, h * 0.6).normalize(), swing = 0.45 * Math.sin(clock * 1.8 + i * 1.9)
      const fwd = ahead.clone().multiplyScalar(Math.cos(swing)).addScaledVector(down, Math.sin(swing)).normalize(), rise = new THREE.Vector3().crossVectors(out, fwd)
      basis.makeBasis(fwd, rise, out).scale(v.setScalar(1.05)).setPosition(at.x - down.x * r * 0.7, at.y - down.y * r * 0.7, at.z - down.z * r * 0.7)
      legs.setMatrixAt(i, basis)
    })
    for (const m of [fins, legs]) m.instanceMatrix.needsUpdate = true
    const { x, y, z } = ajolote.head.position
    light(0, x, y, z, 0.75, 2, 0)
    spineAt(P, g, 10, v)
    shared.uAura.value.set(v.x, v.y, v.z, 2.6)
  }

  const _at = {}
  return function draw(clock) {
    const { grand: g, mood } = state, form = g.active ? g.form : null
    for (const m of figures) m.visible = false
    for (const m of [ajolote.body, ajolote.head, fins, legs]) m.visible = form === 'ajolote'
    halos.visible = !!form
    arcs.visible = form === 'venado' || form === 'hongo'
    if (!form) return
    light(1, 0, -50, 0, 0, 0, 0)
    if (form === 'ajolote') drawAxolotl(clock)
    else {
      const show = (mesh, who, size, tilt = 0) => {
        const p = grandAt(P, g, who, _at)
        mesh.visible = true
        pose(mesh, 0, p.x, p.y, p.z, p.heading, tilt, Math.max(1e-4, p.k) * size)
        mesh.instanceMatrix.needsUpdate = true
        return p
      }
      if (form === 'hongo') {
        // Se mece sobre los pies, como quien canta.
        const p = show(man, 0, SIZE.hongo, 0.05 * Math.sin(clock * 1.1))
        light(0, p.x, 14.5 * SIZE.hongo * p.k, p.z, p.k * 0.55, 1.5, mood.volt * 2)
        shared.uAura.value.set(p.x, 9, p.z, p.k * 1.6)
      } else if (form === 'venado') {
        const a = show(deer, 0, SIZE.venado)
        light(0, a.x + Math.cos(a.heading) * 5 * a.k, 14 * a.k, a.z + Math.sin(a.heading) * 5 * a.k, a.k * 0.5, 1.3, mood.volt)
        shared.uAura.value.set(a.x, 8, a.z, a.k * 1.4)
        const b = show(eagle, 1, SIZE.aguila, 0.10 * Math.sin(clock * 0.8))
        light(1, b.x, b.y, b.z, b.k * 0.5, 1.3, mood.volt * 0.8)
      } else {
        const p = show(mermaid, 0, SIZE.sirena, 0.08 * Math.sin(clock * 0.6))
        light(0, p.x, p.y + 4.6 * p.k, p.z, p.k * 0.6, 1.3, 0)
        shared.uAura.value.set(p.x, p.y, p.z, p.k * 1.8)
      }
    }
    halos.instanceMatrix.needsUpdate = arcs.instanceMatrix.needsUpdate = haloK.needsUpdate = arcK.needsUpdate = true
  }
}
