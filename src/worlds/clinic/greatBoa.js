import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { smooth, spineAt } from '../../sim/clinicSpirits.js'
import { dot, mirror, part, tube } from './geometry.js'
import { CONFIG as P } from './definition.js'
import * as S from './shaders.js'

// La gran boa negra: un solo cuerpo que sigue su camino por la sala y la bóveda. Por dónde
// va y cuánto pesa lo decide sim/clinicSpirits.js; aquí se le pone piel.

const RINGS = 170, AROUND = 18

/** Cabeza ancha y baja, de frente a +x, con el cuello en el origen. `aPart` 1 = brasa (ojos y lengua). */
function headGeometry() {
  const skin = (g) => part(g, 0), ember = (g) => part(g, 1)
  return mergeGeometries([
    skin(dot([1.6, 0.1, 0], 1, [3.0, 1.45, 1.95])), skin(dot([4.0, -0.1, 0], 1, [2.5, 1.0, 1.45])),
    ...mirror((s) => [
      skin(dot([3.2, 0.95, s * 1.05], 0.62, [1.5, 0.6, 0.7])), // ceja
      ember(dot([3.5, 0.62, s * 1.28], 0.6, [1.1, 0.8, 0.7])),
    ]),
    ember(tube([[6.2, -0.35, 0], [7.8, -0.5, 0], [9.0, -0.2, 0.7]], 0.09, 14, 5)),
    ember(tube([[7.8, -0.5, 0], [9.0, -0.2, -0.7]], 0.09, 8, 5)),
  ])
}

function bodyGeometry(long) {
  const geo = new THREE.BufferGeometry(), count = RINGS * (AROUND + 1), index = [], uv = new Float32Array(count * 2)
  for (let i = 0; i < RINGS; i++) {
    for (let k = 0; k <= AROUND; k++) {
      const v = i * (AROUND + 1) + k
      uv[v * 2] = k / AROUND
      uv[v * 2 + 1] = (i / (RINGS - 1)) * long
      if (i < RINGS - 1 && k < AROUND) index.push(v, v + AROUND + 1, v + 1, v + 1, v + AROUND + 1, v + AROUND + 2)
    }
  }
  for (const name of ['position', 'normal']) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(count), 1))
  geo.setIndex(index)
  return geo
}

/** Cuello fino, lomo grueso que respira, cola en punta. */
const snake = (long, girth) => (s, clock) => girth * (0.68 + 0.32 * smooth(s / 12)) * (1 - (s / long) ** 4) ** 0.7 * (1 + 0.05 * Math.sin(s * 0.42 - clock * 1.6))
/** Un cuerpo largo con su cabeza, que se acomoda cada cuadro sobre el camino de `g`.
 * `thick` es el grosor a lo largo, `flat` cuánto se aplana de lado y `sway` cuánto colea. */
export function createSpineBody({ add }, name, head, skin, { long, girth }, { thick = snake(long, girth), flat = () => 1, sway = () => 0 } = {}) {
  const body = add(name, bodyGeometry(long), skin), top = add(`${name}-cabeza`, head, skin)
  body.frustumCulled = top.frustumCulled = false
  body.visible = top.visible = false
  const { position, normal } = body.geometry.attributes
  const at = new THREE.Vector3(), next = new THREE.Vector3(), ahead = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3()
  const basis = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0)
  let now = 0
  /** Deja en `at`, `ahead`, `side` y `up` el marco del cuerpo a `s` unidades de la punta. */
  function frame(g, s) {
    spineAt(P, g, s + 0.8, next)
    spineAt(P, g, s - 0.8, ahead)
    ahead.sub(next).normalize()
    spineAt(P, g, s, at)
    side.crossVectors(ahead, Y).normalize()
    up.crossVectors(side, ahead)
    at.addScaledVector(side, sway(s, now))
    return { at, ahead, side, up }
  }
  function lay(g, clock) {
    now = clock
    for (let i = 0; i < RINGS; i++) {
      const s = (i / (RINGS - 1)) * long, r = thick(s, clock), w = r * flat(s)
      frame(g, s)
      if (i === 0) {
        top.position.copy(at)
        top.quaternion.setFromRotationMatrix(basis.makeBasis(ahead, up, side))
      }
      for (let k = 0; k <= AROUND; k++) {
        const a = (k / AROUND) * Math.PI * 2, c = Math.cos(a), h = Math.sin(a), v = i * (AROUND + 1) + k
        const nx = side.x * c + up.x * h, ny = side.y * c + up.y * h, nz = side.z * c + up.z * h
        normal.setXYZ(v, nx, ny, nz)
        position.setXYZ(v, at.x + side.x * c * w + up.x * h * r, at.y + side.y * c * w + up.y * h * r, at.z + side.z * c * w + up.z * h * r)
      }
    }
    position.needsUpdate = normal.needsUpdate = true
  }
  return { body, head: top, lay, frame, thick }
}

/** Devuelve la función que la dibuja en cada cuadro. */
export function createGreatBoa({ state, shared, add, many, perInstance, shader, glow, camera }) {
  const { body, head, lay } = createSpineBody({ add }, 'gran-boa', headGeometry(), shader({}, S.BOA_VERT, S.BOA_FRAG, { side: THREE.DoubleSide }), P.great)
  // Un sol de rayos finos detrás de la cabeza: contra él se recorta el negro.
  const sun = many('gran-boa-sol', new THREE.PlaneGeometry(30, 30), shader({ uGlow: { value: new THREE.Vector3(1.0, 0.60, 0.16) } }, S.QUAD_VERT, S.HALO_FRAG, glow), 1)
  const sunK = perInstance(sun, 'aK', 1)
  sun.visible = false
  const place = new THREE.Object3D(), at = new THREE.Vector3()
  return function draw(clock) {
    body.visible = head.visible = sun.visible = state.great.active
    if (!state.great.active) return
    lay(state.great, clock)
    place.position.copy(head.position)
    place.quaternion.copy(camera.quaternion)
    place.scale.setScalar(1.35)
    place.updateMatrix()
    sun.setMatrixAt(0, place.matrix)
    sunK.setX(0, 0.8 * state.great.weight)
    sun.instanceMatrix.needsUpdate = sunK.needsUpdate = true
    // Y su luz baña lo que tiene cerca. Con ella adentro no hay nadie más que la use.
    spineAt(P, state.great, 8, at)
    shared.uAura.value.set(at.x, at.y, at.z, 3.5 * state.great.weight)
  }
}
