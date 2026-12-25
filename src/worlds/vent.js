import * as THREE from 'three'
import { createCages } from '../render/engine/cages.js'
import { createStage } from '../render/stage.js'
import { lensNDC } from '../render/lens.js'
import { createDraw, createPointCloud, createLineBuffer } from '../render/engine/points.js'
import { createField, stepField, scareField, slotPosition, ageOf } from '../sim/ventField.js'
import { axisX, axisZ, chimneyRadius, mouthOf } from '../sim/chimney.js'
import { crownOf } from '../sim/tubeworms.js'
import { floorAt } from '../sim/ventLife.js'
import { CONFIG as P, fitDistance, slotClass } from './vent/definition.js'

// MUNDO FUMAROLA — una fuente hidrotermal a 2.500 m. No hay sol: toda la luz
// sale del agua a 350 °C (bocas y grietas) y de la bioluminiscencia. La
// protagonista es la chimenea grande y su humo negro. Toda la simulación y todo
// suceso salen de sim/ (puro y testeado); este archivo solo los dibuja.

const TAU = Math.PI * 2
const LIGHTS = 6          // 3 bocas + 3 resplandores de grietas al pie
const RINGS = 24, SIDES = 20, SPURS = 11, CRACKS = 9, CRACK_SEGS = 10
const WORM_RAYS = 9
const SNOW = 1500, DUST = 600
const C_RED = [1.0, 0.11, 0.07], C_RED_DEEP = [0.45, 0.02, 0.04]
const CREATURE = {
  crab: { col: [0.95, 0.90, 0.76], bio: [0.45, 1.0, 0.85] },
  shrimp: { col: [1.0, 0.62, 0.48], bio: [0.35, 0.85, 1.0] },
  fish: { col: [0.66, 0.72, 0.86], bio: [0.30, 0.60, 1.0] },
  octopus: { col: [0.98, 0.84, 0.86], bio: [0.75, 0.55, 1.0] },
}

/** Ruido determinista en 0..1 a partir de un índice. */
const jitter = (i, k = 0) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

// ─── Luz de la fuente: cae con la distancia; la usan mallas, puntos y JS ────
const LIGHT_GLSL = `
  uniform vec3 uLamp[${LIGHTS}]; uniform float uPow[${LIGHTS}]; uniform vec3 uTint;
  float lamp(vec3 p){
    float l = 0.0;
    for (int i = 0; i < ${LIGHTS}; i++) {
      vec3 d = uLamp[i] - p;
      l += uPow[i] / (1.0 + dot(d, d) * 0.028);
    }
    return l;
  }`

const ROCK_VERT = `
  varying vec3 vPos; varying vec3 vC;
  void main(){
    vC = color;
    vec4 local = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
    #endif
    vec4 world = modelMatrix * local;
    vPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`

const ROCK_FRAG = `
  varying vec3 vPos; varying vec3 vC;
  uniform float uWhite;
  ${LIGHT_GLSL}
  void main(){
    // Normal por derivadas: roca facetada sin calcular nada en la CPU.
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    vec3 v = normalize(cameraPosition - vPos);
    float lit = 0.0;
    for (int i = 0; i < ${LIGHTS}; i++) {
      vec3 d = uLamp[i] - vPos;
      float fall = uPow[i] / (1.0 + dot(d, d) * 0.028);
      lit += fall * (0.3 + 0.7 * max(0.0, dot(n, normalize(d))));
    }
    float rim = pow(1.0 - abs(dot(n, v)), 2.0);
    // uWhite deja que lo blanco (tubos, conchas) siga leyéndose blanco.
    vec3 col = vC * mix(uTint, vec3(1.0), uWhite) * lit;
    // Contraluz tibio y un filo frío: la silueta negra se recorta del negro.
    col += uTint * rim * min(lit, 1.0) * 0.16 + vec3(0.010, 0.016, 0.034) * (0.35 + rim * 2.2);
    gl_FragColor = vec4(col, 1.0);
  }`

const LITPOINT_VERT = `
  attribute vec3 aCol; attribute float aSize; attribute float aSeed;
  uniform float uProj, uT, uGain;
  varying vec3 vC;
  ${LIGHT_GLSL}
  void main(){
    vec4 world = modelMatrix * vec4(position, 1.0);
    float l = min(1.3, lamp(world.xyz));
    vC = aCol * (0.05 + l) * uGain * (0.85 + 0.15 * sin(uT * (0.6 + aSeed) + aSeed * 40.0));
    vec4 mv = viewMatrix * world;
    gl_PointSize = clamp(aSize * uProj / max(-mv.z, 0.001), 1.0, 40.0);
    gl_Position = projectionMatrix * mv;
  }`

const DOT_FRAG = `
  precision mediump float;
  varying vec3 vC; uniform float uAlpha;
  void main(){
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vC, (1.0 - d * d) * uAlpha);
  }`

// Nieve marina: cae y deriva entera en el shader, dentro de una caja que se repite.
const SNOW_VERT = `
  attribute float aSize; attribute float aSeed;
  uniform float uProj, uFall, uDensity, uT, uFloor; uniform vec2 uDrift;
  varying vec3 vC;
  ${LIGHT_GLSL}
  void main(){
    vec3 p = position;
    p.x = mod(p.x + uDrift.x * (0.7 + aSeed * 0.6) + 30.0, 60.0) - 30.0;
    p.z = mod(p.z + uDrift.y * (0.7 + aSeed * 0.6) + 30.0, 60.0) - 30.0;
    p.y = mod(p.y - uFall * (0.6 + aSeed * 0.8), 46.0) + uFloor;
    p.x += sin(uT * 0.5 + aSeed * 50.0) * 0.4;
    float l = min(1.0, lamp(p));
    float show = step(fract(aSeed * 17.0), uDensity);
    vC = (vec3(0.09, 0.12, 0.20) + uTint * l * 0.9) * show;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = show > 0.0 ? clamp(aSize * uProj / max(-mv.z, 0.001), 1.0, 12.0) : 0.0;
    gl_Position = projectionMatrix * mv;
  }`

// Humo: manchas blandas con grumos propios, para que la columna se vea turbulenta.
const SMOKE_VERT = `
  attribute vec4 aCol; attribute float aSize; attribute float aSeed;
  uniform float uProj; varying vec4 vC; varying float vSeed;
  void main(){
    vC = aCol; vSeed = aSeed;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uProj / max(-mv.z, 0.001), 0.0, 220.0);
    gl_Position = projectionMatrix * mv;
  }`
const SMOKE_FRAG = `
  precision mediump float;
  varying vec4 vC; varying float vSeed;
  void main(){
    vec2 uv = gl_PointCoord - 0.5;
    float a = vSeed * 6.2831;
    uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * uv;
    float lump = sin(uv.x * 13.0 + vSeed * 31.0) * sin(uv.y * 11.0 + vSeed * 47.0);
    float d = length(uv) * 2.0 + lump * 0.24;
    float alpha = smoothstep(1.0, 0.25, d) * vC.a;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vC.rgb * (1.0 + lump * 0.45), alpha);
  }`

const GLOW_VERT = `
  varying vec2 vUv;
  void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const GLOW_FRAG = `
  precision mediump float;
  varying vec2 vUv; uniform vec3 uColor; uniform float uPower;
  void main(){
    float a = pow(max(0.0, 1.0 - length(vUv)), 2.6) * uPower;
    gl_FragColor = vec4(uColor * a, a);
  }`

export function createVentScene(container, cfg, agentNames = []) {
  const rc = cfg.render
  const q = Math.random

  const stage = createStage(container, { ...cfg, stage: P.stage })
  const { scene, camera, controls } = stage
  const world = new THREE.Group() // todo cuelga de aquí: el temblor lo sacude
  scene.add(world)

  const state = createField(P, slotClass, q)
  // La fuente ya estaba encendida cuando llegaste: el humo arranca formado.
  const warm = { weather: 'calma', seasonT: 0.6, activity: 0.6, windDir: 0.4, wind: 0 }
  for (let i = 0; i < 90; i++) stepField(state, P, 0.1, warm, q)

  // ─── Uniforms de luz, compartidos por todos los materiales ────────────────
  const light = {
    uLamp: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector3()) },
    uPow: { value: new Array(LIGHTS).fill(0) },
    uTint: { value: new THREE.Vector3(1, 0.55, 0.3) },
  }
  const surface = (white) => new THREE.ShaderMaterial({
    uniforms: { ...light, uWhite: { value: white } },
    vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG,
    vertexColors: true, side: THREE.DoubleSide,
  })
  const rockMat = surface(0), paleMat = surface(0.65)
  /** La misma caída de luz en JS, para lo que se colorea en la CPU. */
  function lightAt(x, y, z) {
    let l = 0
    for (let i = 0; i < LIGHTS; i++) {
      const v = light.uLamp.value[i]
      const d2 = (v.x - x) ** 2 + (v.y - y) ** 2 + (v.z - z) ** 2
      l += light.uPow.value[i] / (1 + d2 * 0.028)
    }
    return Math.min(1.2, l)
  }
  function updateLights(gain, tint, clock) {
    for (let i = 0; i < 3; i++) {
      const ch = state.chimneys[i], m = mouthOf(ch)
      const vigor = ch.spec.vigor
      const surge = ch.state === 'collapsing' ? 1.6 : 1
      light.uLamp.value[i].set(m.x, m.y + 0.8, m.z)
      light.uPow.value[i] = (1.0 + 0.9 * vigor) * (0.82 + state.beat * 0.35) * gain * surge
      // Resplandor de las grietas al pie, hacia el jardín de cada lado.
      const a = [0.6, 2.6, 5.2][i]
      const x = ch.x + Math.cos(a) * (ch.spec.baseR + 1.6), z = ch.z + Math.sin(a) * (ch.spec.baseR + 1.6)
      light.uLamp.value[3 + i].set(x, floorAt(P, x, z) + 2.4, z)
      light.uPow.value[3 + i] = (0.45 + 0.5 * vigor) * (0.9 + 0.1 * Math.sin(clock * 1.7 + i * 2)) * gain
    }
    light.uTint.value.set(tint[0], tint[1], tint[2])
  }

  // Juegos de puntos: cuerpos opacos y destellos aditivos.
  const bodyDraw = createDraw(rc)
  const glowDraw = createDraw(rc)
  glowDraw.pointMaterial.blending = THREE.AdditiveBlending
  for (const d of [bodyDraw, glowDraw]) d.uniforms.uAperture.value = 0
  const lineMat = (additive = false) => new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const projUniforms = [] // todos los shaders con tamaño en unidades de mundo

  // ─── EL FONDO: basalto con un montículo y lavas almohadilladas ────────────
  function paint(geo, pick) {
    const n = geo.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set(pick(i), i * 3)
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return geo
  }
  {
    const geo = new THREE.RingGeometry(0.01, 46, 90, 34)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getY(i)
      pos.setXYZ(i, x, floorAt(P, x, z) + (jitter(i, 1) - 0.5) * 0.3, z)
    }
    paint(geo, (i) => {
      const k = 0.15 + jitter(i, 2) * 0.16
      return [k, k * 0.92, k * 0.95]
    })
    world.add(new THREE.Mesh(geo, rockMat))
  }
  const dummy = new THREE.Object3D()
  function instances(geo, count, place, material = rockMat) {
    const mesh = new THREE.InstancedMesh(geo, material, count)
    mesh.frustumCulled = false
    for (let i = 0; i < count; i++) {
      dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1)
      place(dummy, i)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    world.add(mesh)
    return mesh
  }
  const stone = (geo, k) => paint(geo, (i) => {
    const v = k * (0.7 + jitter(i, 4) * 0.6)
    return [v, v * 0.9, v * 0.92]
  })
  instances(stone(new THREE.IcosahedronGeometry(1, 1), 0.17), 170, (d, i) => {
    const a = i * 2.39996, r = 5 + Math.sqrt(jitter(i, 5)) * 30
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const s = 0.35 + jitter(i, 6) ** 3 * 2.2
    d.position.set(x, floorAt(P, x, z), z)
    d.rotation.set(jitter(i, 7) * 3, jitter(i, 8) * 6, jitter(i, 9) * 3)
    d.scale.set(s, s * 0.45, s * (0.6 + jitter(i, 10) * 0.7))
  })

  // Almejas: dos valvas claras apenas abiertas, en dos bancos.
  const BEDS = [[10.4, 2.6], [-9.6, -2.2]]
  const shell = paint(new THREE.SphereGeometry(1, 10, 6, 0, TAU, 0, Math.PI / 2), (i) => (i % 3 ? [0.92, 0.86, 0.68] : [0.62, 0.55, 0.42]))
  instances(shell, 84, (d, i) => {
    const pair = i >> 1, [cx, cz] = BEDS[pair % 2]
    const x = cx + (jitter(pair, 11) - 0.5) * 4.6, z = cz + (jitter(pair, 12) - 0.5) * 4.6
    const s = 0.34 + jitter(pair, 13) * 0.3
    const open = i % 2 ? 0.34 : -0.34
    d.position.set(x, floorAt(P, x, z) + 0.28, z)
    d.rotation.set(0, jitter(pair, 14) * 6, open + (i % 2 ? 0 : Math.PI))
    d.scale.set(s * 1.5, s * 0.55, s)
  }, paleMat)

  // Tapete de bacterias: costra blanca y amarilla alrededor del calor.
  function litPoints(count, pick) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3)
    const size = new Float32Array(count), seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const d = pick(i)
      pos.set(d.pos, i * 3); col.set(d.col, i * 3); size[i] = d.size; seed[i] = q()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    const uniforms = {
      ...light, uProj: { value: 1000 }, uT: { value: 0 }, uGain: { value: 1 },
      uAlpha: { value: 0.9 },
    }
    projUniforms.push(uniforms)
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: LITPOINT_VERT, fragmentShader: DOT_FRAG, transparent: true, depthWrite: false,
    }))
    points.frustumCulled = false
    world.add(points)
    return uniforms
  }
  const patches = Array.from({ length: 34 }, (_, k) => {
    const host = P.chimneys[k % 3 === 2 ? 1 + (k % 2) : 0]
    const a = jitter(k, 15) * TAU, r = host.baseR + 0.4 + jitter(k, 16) * 6
    return { x: host.x + Math.cos(a) * r, z: host.z + Math.sin(a) * r, r: 0.6 + jitter(k, 17) * 1.7 }
  })
  const mat = litPoints(3400, (i) => {
    const patch = patches[i % patches.length]
    const a = q() * TAU, r = Math.pow(q(), 0.7) * patch.r
    const x = patch.x + Math.cos(a) * r, z = patch.z + Math.sin(a) * r
    const yellow = (i % patches.length) % 3 === 0
    return {
      pos: [x, floorAt(P, x, z) + 0.22, z],
      col: yellow ? [0.95, 0.72, 0.20] : [0.82, 0.86, 0.80],
      size: 0.1 + q() * 0.2,
    }
  })

  // Grietas incandescentes del suelo, que salen del pie de cada chimenea.
  const veins = createLineBuffer(3 * 6 * 9, lineMat(true))
  world.add(veins.mesh)
  const _a = [0, 0, 0], _b = [0, 0, 0]
  const heat = (out, k) => { out[0] = k; out[1] = k * k * 0.42; out[2] = k * k * k * 0.12; return out }
  function drawVeins(clock) {
    veins.begin()
    for (let c = 0; c < 3; c++) {
      const spec = P.chimneys[c]
      for (let v = 0; v < 6; v++) {
        const id = c * 6 + v
        let a = (v / 6) * TAU + jitter(id, 18)
        let r = spec.baseR * 0.9
        let x = spec.x + Math.cos(a) * r, z = spec.z + Math.sin(a) * r
        for (let s = 0; s < 9; s++) {
          a += (jitter(id * 9 + s, 19) - 0.5) * 0.55
          r += 0.35 + jitter(id, 20) * 0.3
          const nx = spec.x + Math.cos(a) * r, nz = spec.z + Math.sin(a) * r
          const flow = 0.55 + 0.45 * Math.sin(clock * 2.1 - s * 0.9 + id)
          const k = (1 - s / 9) * flow * (0.55 + state.beat * 0.45) * spec.vigor
          veins.push(x, floorAt(P, x, z) + 0.3, z, nx, floorAt(P, nx, nz) + 0.3, nz, heat(_a, k), heat(_b, k * 0.8))
          x = nx; z = nz
        }
      }
    }
    veins.commit()
  }

  // ─── CHIMENEAS: malla irregular que sigue la altura, espolones y grietas ──
  const spurGeo = stone(new THREE.ConeGeometry(0.5, 1, 6, 2), 0.2)
  const chimneyViews = state.chimneys.map((ch, c) => {
    const count = (RINGS + 1) * SIDES + SIDES + 1
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    const index = []
    for (let i = 0; i < RINGS + 1; i++) {
      for (let s = 0; s < SIDES; s++) {
        const a = i * SIDES + s, b = i * SIDES + ((s + 1) % SIDES)
        index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES)
      }
    }
    const center = count - 1
    for (let s = 0; s < SIDES; s++) index.push((RINGS + 1) * SIDES + s, (RINGS + 1) * SIDES + ((s + 1) % SIDES), center)
    geo.setIndex(index)
    paint(geo, (i) => {
      const t = Math.floor(i / SIDES) / RINGS, n = jitter(i, 21 + c)
      if (n > 0.90) return [0.56, 0.40 + t * 0.08, 0.12]  // azufre
      if (n > 0.72) return [0.40, 0.19, 0.10]             // óxido
      const k = 0.14 + jitter(i, 22) * 0.16
      return [k * 1.05, k * 0.95, k]
    })
    const mesh = new THREE.Mesh(geo, rockMat)
    mesh.frustumCulled = false
    const spurs = new THREE.InstancedMesh(spurGeo, rockMat, SPURS)
    spurs.frustumCulled = false
    world.add(mesh, spurs)
    return { geo, spurs, height: -1 }
  })

  function shapeChimney(ch, view) {
    if (Math.abs(view.height - ch.height) < 0.02) return
    view.height = ch.height
    const pos = view.geo.attributes.position
    for (let i = 0; i <= RINGS + 1; i++) {
      const rim = i === RINGS + 1
      const h = rim ? ch.height : (i / RINGS) * ch.height
      for (let s = 0; s < SIDES; s++) {
        const a = (s / SIDES) * TAU
        const r = chimneyRadius(ch, h, a) * (rim ? 0.55 : 1 + (jitter(i * SIDES + s, 23) - 0.5) * 0.22)
        // El labio queda roto, dentado.
        const tooth = i >= RINGS ? (jitter(s, 24 + ch.collapses) - 0.45) * 1.1 : 0
        pos.setXYZ(i * SIDES + s,
          axisX(ch, h) + Math.cos(a) * r,
          ch.floorY + h + (rim ? tooth * 0.4 - 0.15 : tooth),
          axisZ(ch, h) + Math.sin(a) * r)
      }
    }
    pos.setXYZ(pos.count - 1, axisX(ch, ch.height), ch.floorY + ch.height - 1.4, axisZ(ch, ch.height))
    pos.needsUpdate = true
    for (let k = 0; k < SPURS; k++) {
      // Cada espolón tiene su altura: aparece al crecer y se pierde en el derrumbe.
      const h = 2 + jitter(k, 25 + ch.spec.baseR) * (ch.spec.maxH[1] - 5)
      const a = k * 2.39996
      const size = h < ch.height - 1.2 ? Math.min(1, (ch.height - 1.2 - h) / 2) * ch.spec.baseR * 0.34 : 0
      const r = chimneyRadius(ch, h, a) * 0.95 + size * 0.2
      dummy.position.set(axisX(ch, h) + Math.cos(a) * r, ch.floorY + h + size * 0.5, axisZ(ch, h) + Math.sin(a) * r)
      dummy.rotation.set(Math.sin(a) * 0.45, a, -Math.cos(a) * 0.45)
      dummy.scale.set(size, size * (1.8 + jitter(k, 26) * 1.6), size)
      dummy.updateMatrix()
      view.spurs.setMatrixAt(k, dummy.matrix)
    }
    view.spurs.instanceMatrix.needsUpdate = true
  }

  const cracks = createLineBuffer(3 * CRACKS * CRACK_SEGS * 2, lineMat(true))
  const embers = createPointCloud(3 * CRACKS * CRACK_SEGS, glowDraw.pointMaterial)
  world.add(cracks.mesh, embers.mesh)

  function setPoint(cloud, i, x, y, z, r, g, b, size) {
    const j = i * 3
    cloud.pos[j] = x; cloud.pos[j + 1] = y; cloud.pos[j + 2] = z
    cloud.col[j] = r; cloud.col[j + 1] = g; cloud.col[j + 2] = b
    cloud.size[i] = size
  }

  function drawCracks(clock) {
    cracks.begin()
    let at = 0
    for (let c = 0; c < 3; c++) {
      const ch = state.chimneys[c]
      for (let k = 0; k < CRACKS; k++) {
        const id = c * CRACKS + k
        let a = k * 2.39996 + jitter(id, 27)
        const top = ch.height * (0.35 + jitter(id, 28) * 0.65)
        const len = ch.height * (0.18 + jitter(id, 29) * 0.22)
        let x0 = 0, y0 = 0, z0 = 0
        for (let s = 0; s <= CRACK_SEGS; s++) {
          const h = Math.max(0.5, top - (s / CRACK_SEGS) * len)
          a += (jitter(id * 11 + s, 30) - 0.5) * 0.5
          const r = chimneyRadius(ch, h, a) * 1.09
          const x = axisX(ch, h) + Math.cos(a) * r, y = ch.floorY + h, z = axisZ(ch, h) + Math.sin(a) * r
          if (s > 0) {
            // Más calientes cerca de la boca; el pulso las recorre hacia abajo.
            const wave = 0.6 + 0.4 * Math.sin(clock * 3 - s * 0.7 + id * 1.9)
            const hot = Math.min(1, (0.35 + 0.65 * (h / ch.height)) * wave * (0.75 + state.beat * 0.6))
            const fade = hot * (1 - (s - 1) / CRACK_SEGS * 0.6)
            cracks.push(x0, y0, z0, x, y, z, heat(_a, fade), heat(_b, fade * 0.85))
            cracks.push(x0, y0 + 0.07, z0, x, y + 0.07, z, _a, _b)
            setPoint(embers, at++, x, y, z, fade * 0.7, fade * fade * 0.28, fade * fade * 0.06, 0.25 + fade * 0.55)
          }
          x0 = x; y0 = y; z0 = z
        }
      }
    }
    cracks.commit()
    embers.commit()
  }

  // ─── LAS BOCAS: halo aditivo y agua hirviente ─────────────────────────────
  function glowPlane(color) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Vector3(...color) }, uPower: { value: 0.5 } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    world.add(mesh)
    return mesh
  }
  const halos = state.chimneys.map(() => [glowPlane([1.0, 0.36, 0.10]), glowPlane([1.0, 0.78, 0.45])])
  function drawHalos(gain) {
    for (let i = 0; i < 3; i++) {
      const ch = state.chimneys[i], m = mouthOf(ch)
      const [wide, core] = halos[i]
      const collapsing = ch.state === 'collapsing'
      for (const mesh of halos[i]) {
        mesh.position.set(m.x, m.y + 0.5, m.z)
        mesh.quaternion.copy(camera.quaternion)
      }
      wide.scale.setScalar(ch.spec.mouthR * (collapsing ? 8 : 4.6 + state.beat * 1.2))
      wide.material.uniforms.uPower.value = (collapsing ? 0.8 : 0.34 + state.beat * 0.2) * gain
      core.scale.setScalar(ch.spec.mouthR * (1.5 + state.beat * 0.5))
      core.material.uniforms.uPower.value = (0.7 + state.beat * 0.3) * gain
    }
  }

  // ─── EL HUMO: la columna oscura y, pegado a la boca, el chorro incandescente ─
  const N = state.plume.n
  function smokeCloud(blending) {
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 4)
    const size = new Float32Array(N), seed = new Float32Array(N)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4))
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    const uniforms = { uProj: { value: 1000 } }
    projUniforms.push(uniforms)
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG,
      transparent: true, depthWrite: false, blending,
    }))
    points.frustumCulled = false
    points.renderOrder = blending === THREE.AdditiveBlending ? 3 : 2
    world.add(points)
    return { geo, pos, col, size, seed }
  }
  const smoke = smokeCloud(THREE.NormalBlending)
  const jet = smokeCloud(THREE.AdditiveBlending)
  function drawPlume(tint) {
    const p = state.plume
    for (let i = 0; i < N; i++) {
      const j = i * 3, c = i * 4
      if (!p.alive[i]) {
        smoke.size[i] = jet.size[i] = 0
        smoke.col[c + 3] = jet.col[c + 3] = 0
        continue
      }
      const x = p.x[i], y = p.y[i], z = p.z[i]
      smoke.pos[j] = jet.pos[j] = x
      smoke.pos[j + 1] = jet.pos[j + 1] = y
      smoke.pos[j + 2] = jet.pos[j + 2] = z
      const left = 1 - p.age[i] / p.life[i]
      const t = p.temp[i] / P.plume.source
      const glow = Math.max(0, t - 0.12) / 0.88
      // Negro por dentro; lo que se ve es el borde que alumbra la boca y, ya
      // arriba, un gris azulado muy tenue contra el fondo.
      const shade = 0.6 + p.seed[i] * 0.8
      smoke.col[c] = (0.130 + glow * 0.55 * tint[0]) * shade
      smoke.col[c + 1] = (0.122 + glow * 0.38 * tint[1]) * shade
      smoke.col[c + 2] = (0.160 + glow * 0.22 * tint[2]) * shade
      smoke.col[c + 3] = 0.58 * Math.min(1, left * 2.2) * Math.min(1, p.age[i] * 5 + 0.3)
      smoke.size[i] = p.radius[i] * 2.3
      smoke.seed[i] = jet.seed[i] = p.seed[i]
      const hot = Math.max(0, t - 0.5) * 2
      jet.col[c] = hot
      jet.col[c + 1] = hot * hot * 0.62
      jet.col[c + 2] = hot * hot * hot * 0.28
      jet.col[c + 3] = hot * 0.6
      jet.size[i] = hot > 0 ? p.radius[i] * 1.5 : 0
    }
    for (const s of [smoke, jet]) for (const name in s.geo.attributes) s.geo.attributes[name].needsUpdate = true
  }

  // ─── GUSANOS TUBÍCOLAS: tubo blanco y penacho rojo que se esconde ─────────
  const tubeGeo = paint(new THREE.CylinderGeometry(0.2, 0.15, 1, 7, 5, true), (i) => {
    const ring = Math.floor(i / 8) % 2
    const k = ring ? 0.96 : 0.66
    return [k, k * 0.97, k * 0.9]
  })
  const worms = state.worms
  const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3()
  instances(tubeGeo, worms.length, (d, i) => {
    const w = worms[i]
    _dir.set(w.leanX, 1, w.leanZ)
    const len = w.len * _dir.length()
    d.position.set(w.x + w.leanX * w.len * 0.5, w.y + w.len * 0.5, w.z + w.leanZ * w.len * 0.5)
    d.quaternion.setFromUnitVectors(_up, _dir.normalize())
    d.scale.set(1, len, 1)
  }, paleMat)
  const plumes = createLineBuffer(worms.length * WORM_RAYS * 2, lineMat())
  const crowns = createPointCloud(worms.length * (WORM_RAYS + 1), glowDraw.pointMaterial)
  world.add(plumes.mesh, crowns.mesh)
  const _crown = {}
  function drawWorms(clock) {
    plumes.begin()
    let at = 0
    for (let i = 0; i < worms.length; i++) {
      const w = worms[i]
      const top = crownOf(w, _crown)
      const lit = 0.55 + Math.min(0.55, lightAt(top.x, top.y, top.z))
      const reach = w.ext * (0.55 + w.len * 0.24)
      _a[0] = C_RED_DEEP[0] * lit; _a[1] = C_RED_DEEP[1] * lit; _a[2] = C_RED_DEEP[2] * lit
      _b[0] = C_RED[0] * lit; _b[1] = C_RED[1] * lit; _b[2] = C_RED[2] * lit
      for (let k = 0; k < WORM_RAYS; k++) {
        const a = (k / WORM_RAYS) * TAU + w.seed * TAU
        const sway = Math.sin(clock * 1.3 + w.seed * 20 + k * 0.6) * 0.12
        const mx = top.x + Math.cos(a) * reach * 0.28 + sway * reach, mz = top.z + Math.sin(a) * reach * 0.28
        const my = top.y + reach * 0.62
        const ex = top.x + Math.cos(a) * reach * 0.58 + sway * reach * 2, ez = top.z + Math.sin(a) * reach * 0.58
        const ey = top.y + reach * (0.95 + jitter(k, i) * 0.3)
        plumes.push(top.x, top.y, top.z, mx, my, mz, _a, _b)
        plumes.push(mx, my, mz, ex, ey, ez, _b, _b)
        setPoint(crowns, at++, mx, my, mz, _b[0] * 0.55, _b[1] * 0.55, _b[2] * 0.55, w.ext * 0.34)
      }
      setPoint(crowns, at++, top.x, top.y + reach * 0.4, top.z, _b[0] * 0.4, _b[1] * 0.4, _b[2] * 0.4, w.ext * reach * 0.85)
    }
    plumes.commit()
    crowns.commit()
  }

  // ─── FAUNA: cada clase con su silueta, dibujada con líneas y puntos ───────
  const skin = createLineBuffer(18 * 150, lineMat())
  const flesh = createPointCloud(18 * 96, bodyDraw.pointMaterial)
  // Una figura tenue alrededor de cada uno, que se enciende con su latido.
  // [jaula, medio ancho, medio alto, medio largo, altura del centro]
  const cages = createCages(world, { max: 18, width: 0.9, opacity: 0.75 })
  const WRAP = {
    crab: ['hex', 1.55, 0.7, 1.75, 0.2],
    shrimp: ['octa', 0.75, 0.95, 1.6, 0.15],
    fish: ['octa', 0.7, 0.85, 2.3, 0],
    octopus: ['ico', 1.55, 1.6, 1.55, 0.3],
  }
  const shine = createPointCloud(18, glowDraw.pointMaterial)
  world.add(skin.mesh, flesh.mesh, shine.mesh)
  let dots = 0
  const col = [0, 0, 0], dim = [0, 0, 0]
  // Marco local del individuo: `fwd` adelante, `side` a la derecha, `up` arriba.
  const frame = { x: 0, y: 0, z: 0, hx: 1, hz: 0, k: 1 }
  const px = (fwd, side) => frame.x + (frame.hx * fwd - frame.hz * side) * frame.k
  const pz = (fwd, side) => frame.z + (frame.hz * fwd + frame.hx * side) * frame.k
  const py = (up) => frame.y + up * frame.k
  function seg(f0, s0, u0, f1, s1, u1, c0 = col, c1 = col) {
    skin.push(px(f0, s0), py(u0), pz(f0, s0), px(f1, s1), py(u1), pz(f1, s1), c0, c1)
  }
  function dot(f, s, u, size, k = 1) {
    setPoint(flesh, dots++, px(f, s), py(u), pz(f, s), col[0] * k, col[1] * k, col[2] * k, size * frame.k)
  }

  function crabShape(c, clock) {
    const step = c.moving * clock * 9
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU, b = ((k + 1) / 14) * TAU
      seg(Math.cos(a) * 0.55, Math.sin(a) * 0.68, 0, Math.cos(b) * 0.55, Math.sin(b) * 0.68, 0)
      if (k % 2 === 0) seg(Math.cos(a) * 0.55, Math.sin(a) * 0.68, 0, 0, 0, 0.45, dim, col)
    }
    for (let k = 0; k < 30; k++) {
      const a = k * 2.39996, r = Math.sqrt((k + 0.5) / 30)
      dot(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.55, 0.38 * (1 - r * r), 0.24, 0.75)
    }
    for (const s of [-1, 1]) {
      // La "danza" del yeti: las pinzas suben y bajan, alternadas.
      const lift = 0.35 + 0.45 * Math.sin(clock * (2.6 + c.seed) + c.seed * 9 + s * 1.3)
      seg(0.4, 0.4 * s, 0.1, 0.75, 1.15 * s, 0.35)
      seg(0.75, 1.15 * s, 0.35, 1.45, 0.75 * s, 0.25 + lift)
      seg(1.45, 0.75 * s, 0.25 + lift, 1.95, 0.9 * s, 0.4 + lift)
      seg(1.45, 0.75 * s, 0.25 + lift, 1.9, 0.5 * s, 0.2 + lift)
      for (let k = 0; k < 11; k++) {
        const t = k / 10
        dot(0.75 + t * 0.95 + (jitter(k, 3) - 0.5) * 0.25, s * (1.15 - t * 0.36 + (jitter(k, 4) - 0.5) * 0.3),
          0.35 + t * lift - 0.1 + (jitter(k, 5) - 0.5) * 0.25, 0.17, 0.9)
      }
      for (let leg = 0; leg < 3; leg++) {
        const f = 0.2 - leg * 0.38
        const gait = Math.sin(step + leg * 2 + (s > 0 ? Math.PI : 0)) * 0.18 * c.moving
        seg(f, 0.5 * s, 0, f + gait * 0.5, 1.1 * s, 0.3)
        seg(f + gait * 0.5, 1.1 * s, 0.3, f - 0.25 + gait, 1.45 * s, -0.5, col, dim)
      }
    }
  }

  function shrimpShape(c, clock) {
    let f0 = 0.75, u0 = 0.12, w0 = 0.12
    for (let k = 1; k <= 7; k++) {
      const t = k / 7
      const f = 0.75 - t * 1.6
      const u = 0.12 + Math.sin(t * Math.PI) * 0.38 - t * t * 0.45
      const w = 0.12 + Math.sin(t * Math.PI * 0.85) * 0.2
      seg(f0, 0, u0 + w0, f, 0, u + w)
      seg(f0, 0, u0 - w0, f, 0, u - w)
      seg(f, 0, u + w, f, 0, u - w, col, dim)
      dot(f, 0, u, w * 1.5, 0.75)
      if (k < 6) {
        const kick = Math.sin(clock * 9 + k + c.seed * 6) * 0.14
        seg(f, 0.08, u - w, f - 0.1 + kick, 0.28, u - w - 0.34, col, dim)
        seg(f, -0.08, u - w, f - 0.1 - kick, -0.28, u - w - 0.34, col, dim)
      }
      f0 = f; u0 = u; w0 = w
    }
    for (const s of [-1, 0, 1]) seg(f0, 0, u0, f0 - 0.42, s * 0.3, u0 - 0.12, col, dim)
    for (const s of [-1, 1]) {
      const sway = Math.sin(clock * 2.3 + c.seed * 8 + s) * 0.3
      seg(0.78, 0.08 * s, 0.2, 1.4, 0.45 * s, 0.55 + sway * 0.4, col, dim)
      seg(1.4, 0.45 * s, 0.55 + sway * 0.4, 1.7, 0.95 * s, 0.3 + sway, dim, dim)
      dot(0.72, 0.13 * s, 0.2, 0.14, 1.6)
    }
  }

  function fishShape(c, clock) {
    let f0 = 1.6, s0 = 0, h0 = 0.06
    for (let k = 1; k <= 12; k++) {
      const t = k / 12
      const f = 1.6 - t * 3.2
      const s = Math.sin(clock * 3.2 - t * 6 + c.seed * 10) * 0.3 * t * t
      const h = k === 12 ? 0.04 : 0.45 * Math.pow(Math.sin(Math.pow(t, 0.55) * Math.PI), 0.8) * (1 - t * 0.35) + 0.04
      seg(f0, s0, h0, f, s, h)
      seg(f0, s0, -h0, f, s, -h)
      if (k % 3 === 0) seg(f, s, h, f, s, -h, dim, dim)
      // Aleta continua de los zoárcidos, arriba y abajo.
      if (k > 3 && k < 12) {
        seg(f, s, h, f - 0.2, s, h + 0.22, col, dim)
        seg(f, s, -h, f - 0.2, s, -h - 0.16, col, dim)
      }
      for (let d = -1; d <= 1; d++) dot(f + 0.1, s, h * d * 0.55, 0.24, 0.55)
      f0 = f; s0 = s; h0 = h
    }
    seg(f0, s0, 0, f0 - 0.45, s0 * 1.3, 0.28, col, dim)
    seg(f0, s0, 0, f0 - 0.45, s0 * 1.3, -0.28, col, dim)
    for (const s of [-1, 1]) {
      seg(0.8, 0.25 * s, -0.05, 0.3, 0.75 * s, -0.35, col, dim)
      seg(0.3, 0.75 * s, -0.35, 0.55, 0.25 * s, -0.2, dim, col)
      dot(1.25, 0.16 * s, 0.12, 0.16, 1.7)
    }
  }

  function octopusShape(c, clock) {
    const glide = c.moving
    const puff = 1 + Math.sin(clock * (glide ? 5 : 1.4)) * 0.08
    // Manto: meridianos y anillos de una bóveda.
    for (let m = 0; m < 6; m++) {
      const a = (m / 6) * Math.PI
      let pf = Math.cos(a) * 0.75 * puff, ps = Math.sin(a) * 0.75 * puff, pu = 0
      for (let k = 1; k <= 8; k++) {
        const t = (k / 8) * Math.PI
        const f = Math.cos(a) * Math.cos(t) * 0.75 * puff, s = Math.sin(a) * Math.cos(t) * 0.75 * puff
        const u = Math.sin(t) * 1.15
        seg(pf, ps, pu, f, s, u, dim, dim)
        pf = f; ps = s; pu = u
      }
    }
    for (let k = 0; k < 40; k++) {
      const u = (k + 0.5) / 40, a = k * 2.39996
      const r = Math.sqrt(1 - u * u) * 0.7 * puff
      dot(Math.cos(a) * r, Math.sin(a) * r, u * 1.1, 0.28, 0.7)
    }
    for (const s of [-1, 1]) {
      // Aletas-oreja.
      const flap = Math.sin(clock * 2.4 + c.seed * 5) * 0.2
      seg(-0.1, 0.5 * s, 0.85, -0.2, 1.25 * s, 1.15 + flap)
      seg(-0.2, 1.25 * s, 1.15 + flap, -0.3, 0.6 * s, 0.6)
      dot(0.68, 0.34 * s, 0.42, 0.26, 0.15)
      dot(0.74, 0.34 * s, 0.46, 0.09, 1.8)
    }
    for (let arm = 0; arm < 8; arm++) {
      const a = (arm / 8) * TAU + 0.2
      let pf = Math.cos(a) * 0.6, ps = Math.sin(a) * 0.6, pu = 0
      for (let k = 1; k <= 8; k++) {
        const t = k / 8
        const curl = Math.sin(clock * 1.2 + arm * 1.7 + t * 4) * 0.35 * t
        const reach = 0.6 + t * (glide ? 0.7 : 1.9)
        // En pleno paseo los brazos quedan atrás, como una estela.
        const f = Math.cos(a + curl) * reach - glide * t * 2.2
        const s = Math.sin(a + curl) * reach
        const u = -Math.sin(t * Math.PI * 0.7) * 0.75 + Math.max(0, t - 0.7) * (0.9 + curl)
        seg(pf, ps, pu, f, s, u, col, k > 5 ? dim : col)
        dot(f, s, u, 0.3 - t * 0.2, 0.9)
        pf = f; ps = s; pu = u
      }
    }
  }

  const SHAPES = { crab: crabShape, shrimp: shrimpShape, fish: fishShape, octopus: octopusShape }
  const SCALE = { crab: 0.95, shrimp: 0.95, fish: 0.9, octopus: 1.15 }
  const headings = state.life.map((c) => ({ x: c.hx, z: c.hz }))

  function drawLife(clock, dt, swarm) {
    skin.begin()
    cages.begin()
    dots = 0
    const turn = 1 - Math.exp(-5 * dt)
    for (let i = 0; i < state.life.length; i++) {
      const c = state.life[i]
      const flash = swarm.flash[i] || 0
      // El cuerpo gira de a poco hacia donde va.
      const h = headings[i]
      h.x += (c.hx - h.x) * turn; h.z += (c.hz - h.z) * turn
      const n = Math.hypot(h.x, h.z) || 1
      frame.x = c.x; frame.y = c.y; frame.z = c.z
      frame.hx = h.x / n; frame.hz = h.z / n
      frame.k = SCALE[c.type] * (0.9 + c.seed * 0.25) * (1 + flash * 0.12)
      const look = CREATURE[c.type]
      const lit = 0.4 + Math.min(0.7, lightAt(c.x, c.y, c.z))
      for (let k = 0; k < 3; k++) {
        col[k] = Math.min(1, look.col[k] * lit + look.bio[k] * flash * 0.9)
        dim[k] = col[k] * 0.45
      }
      SHAPES[c.type](c, clock)
      const [kind, across, high, long, lift] = WRAP[c.type], s = frame.k * (1 + flash * 0.1)
      cages.put(kind, {
        x: c.x, y: c.y + lift * s, z: c.z, fx: frame.hx, fy: 0, fz: frame.hz,
        across: across * s, high: high * s, long: long * s, spin: c.type === 'octopus' ? clock * 0.2 + c.seed * 6 : 0,
      }, look.bio, 0.3 + flash * 0.7)
      // Bioluminiscencia: el latido del enjambre.
      setPoint(shine, i, c.x, c.y + 0.4, c.z,
        look.bio[0] * flash * 0.5, look.bio[1] * flash * 0.5, look.bio[2] * flash * 0.5, 1 + flash * 3.5)
    }
    flesh.mesh.geometry.setDrawRange(0, dots)
    skin.commit()
    cages.commit()
    flesh.commit()
    shine.commit()
  }

  // ─── LO QUE CAE: una ballena (carne y costillar) o un bocado ──────────────
  const bones = createLineBuffer(400, lineMat())
  const meat = createPointCloud(900, bodyDraw.pointMaterial)
  const sparks = createPointCloud(60, glowDraw.pointMaterial)
  world.add(bones.mesh, meat.mesh, sparks.mesh)
  function drawFall(clock) {
    const fall = state.fall
    bones.begin()
    meat.mesh.visible = sparks.mesh.visible = fall.active
    if (!fall.active) { bones.commit(); return }
    const whale = fall.kind === 'whalefall'
    const rock = fall.landed ? 0 : Math.sin(fall.age * 0.8) * 0.18
    frame.x = fall.x; frame.y = fall.y + (whale ? 1.1 : 0.5); frame.z = fall.z
    frame.hx = Math.cos(fall.angle + rock); frame.hz = Math.sin(fall.angle + rock)
    frame.k = whale ? 1 : 0.4
    const fade = Math.min(1, fall.remain * 6)
    const lit = (0.6 + Math.min(0.5, lightAt(fall.x, fall.y, fall.z))) * fade
    const bone = [0.90 * lit, 0.88 * lit, 0.80 * lit]
    const shadow = [bone[0] * 0.5, bone[1] * 0.5, bone[2] * 0.5]
    const spine = (t) => 4.5 - t * 9
    const belly = (t) => 1.7 * Math.pow(Math.sin(Math.pow(t, 0.6) * Math.PI), 0.8) * (1 - t * 0.4) + 0.12
    const tilt = (f) => f * rock * 0.5
    for (let k = 0; k < 24; k++) {
      const t0 = k / 24, t1 = (k + 1) / 24
      seg(spine(t0), 0, tilt(spine(t0)) + 0.4, spine(t1), 0, tilt(spine(t1)) + 0.4, bone, bone)
    }
    for (let k = 0; k < 11; k++) {
      const t = 0.2 + k * 0.05, f = spine(t), r = belly(t)
      for (const s of [-1, 1]) {
        seg(f, 0, tilt(f) + 0.4, f - 0.15, s * r * 0.8, tilt(f) + 0.2, bone, bone)
        seg(f - 0.15, s * r * 0.8, tilt(f) + 0.2, f - 0.4, s * r * 0.55, tilt(f) - r * 0.6, bone, shadow)
      }
    }
    // Cráneo, mandíbulas y aleta caudal.
    for (const s of [-1, 1]) {
      seg(4.5, 0, 0.4 + tilt(4.5), 3.2, s * 1.1, 0.3 + tilt(3.2), bone, bone)
      seg(3.2, s * 1.1, 0.3 + tilt(3.2), 2.4, 0, 0.4 + tilt(2.4), bone, shadow)
      seg(4.6, 0, -0.2 + tilt(4.6), 2.6, s * 0.9, -0.5 + tilt(2.6), bone, shadow)
      seg(-4.5, 0, 0.4 + tilt(-4.5), -5.6, s * 1.8, 0.4 + tilt(-5.6), bone, shadow)
      seg(-5.6, s * 1.8, 0.4 + tilt(-5.6), -5.0, 0, 0.4 + tilt(-5), shadow, bone)
    }
    bones.commit()
    // La carne se va con los carroñeros y deja el costillar.
    let at = 0
    for (let k = 0; k < meat.size.length; k++) {
      const t = jitter(k, 41), r = belly(t), a = jitter(k, 42) * TAU, f = spine(t)
      if (jitter(k, 43) >= fall.remain) continue
      setPoint(meat, at++,
        px(f, Math.cos(a) * r * 0.85), py(tilt(f) + Math.sin(a) * r * 0.75), pz(f, Math.cos(a) * r * 0.85),
        0.30 * lit, 0.27 * lit, 0.36 * lit, 0.34 * frame.k + 0.08)
    }
    meat.mesh.geometry.setDrawRange(0, at)
    // Estela de destellos: se la ve venir en la oscuridad.
    for (let k = 0; k < sparks.size.length; k++) {
      const s = (jitter(k, 44) + clock * 0.18) % 1
      const up = fall.landed ? s * 1.5 : s * 7
      const f = (jitter(k, 45) - 0.5) * 9, side = (jitter(k, 46) - 0.5) * 3
      const k0 = (1 - s) * fade * (fall.landed ? 0.45 : 1)
      setPoint(sparks, k, px(f, side), py(up), pz(f, side), 0.25 * k0, 0.65 * k0, k0, 0.22 + jitter(k, 47) * 0.3)
    }
    meat.commit()
    sparks.commit()
  }

  // ─── ESCOMBROS del derrumbe ───────────────────────────────────────────────
  const debris = state.debris
  const rubble = new THREE.InstancedMesh(stone(new THREE.DodecahedronGeometry(0.75, 0), 0.34), rockMat, debris.n)
  rubble.frustumCulled = false
  const cinders = createPointCloud(debris.n, glowDraw.pointMaterial)
  world.add(rubble, cinders.mesh)
  function drawDebris() {
    for (let i = 0; i < debris.n; i++) {
      const life = debris.life[i]
      const size = life > 0 ? debris.size[i] * Math.min(1, life / 3) : 0
      dummy.position.set(debris.x[i], debris.y[i], debris.z[i])
      dummy.rotation.set(debris.spin[i] * life * 0.4, debris.spin[i] * life, 0)
      if (debris.y[i] <= debris.floor[i]) dummy.rotation.set(debris.spin[i], debris.spin[i] * 2, 0)
      dummy.scale.setScalar(size)
      dummy.updateMatrix()
      rubble.setMatrixAt(i, dummy.matrix)
      // Recién arrancados todavía brillan.
      const glow = size > 0 ? Math.max(0, 1 - (P.debrisLife - life) / 4) : 0
      setPoint(cinders, i, debris.x[i], debris.y[i], debris.z[i], glow, glow * glow * 0.4, glow * glow * 0.08, size * 1.3)
    }
    rubble.instanceMatrix.needsUpdate = true
    cinders.commit()
  }

  // ─── NIEVE MARINA, polvo del temblor y bioluminiscencia lejana ────────────
  function cloudGeo(count, pick) {
    const pos = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const d = pick(i)
      pos.set(d.pos, i * 3); size[i] = d.size; seed[i] = q()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    return geo
  }
  function driftCloud(geo, alpha) {
    const uniforms = {
      ...light, uProj: { value: 1000 }, uFall: { value: 0 }, uDrift: { value: new THREE.Vector2() },
      uDensity: { value: 0.3 }, uT: { value: 0 }, uFloor: { value: P.floorY }, uAlpha: { value: alpha },
    }
    projUniforms.push(uniforms)
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: SNOW_VERT, fragmentShader: DOT_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    points.frustumCulled = false
    points.renderOrder = 4
    world.add(points)
    return { points, uniforms }
  }
  const snow = driftCloud(cloudGeo(SNOW, () => ({
    pos: [(q() - 0.5) * 60, q() * 46, (q() - 0.5) * 60], size: 0.08 + q() * q() * 0.22,
  })), 0.85)
  // El polvo que levanta el temblor: una capa baja que solo aparece al sacudir.
  const dust = driftCloud(cloudGeo(DUST, () => {
    const a = q() * TAU, r = Math.sqrt(q()) * 22
    return { pos: [Math.cos(a) * r, q() * 3.5 + 0.5, Math.sin(a) * r], size: 0.2 + q() * 0.5 }
  }), 0)
  dust.uniforms.uDensity.value = 1

  const biolum = createPointCloud(70, glowDraw.pointMaterial)
  world.add(biolum.mesh)
  const motes = Array.from({ length: 70 }, (_, i) => {
    const a = jitter(i, 51) * TAU, r = 18 + jitter(i, 52) * 30
    return [Math.cos(a) * r, P.floorY + 3 + jitter(i, 53) * 40, Math.sin(a) * r]
  })
  function drawBiolum(clock) {
    for (let i = 0; i < motes.length; i++) {
      const blink = Math.pow(Math.max(0, Math.sin(clock * (0.25 + jitter(i, 54) * 0.5) + jitter(i, 55) * TAU)), 6)
      const [x, y, z] = motes[i]
      setPoint(biolum, i, x + Math.sin(clock * 0.1 + i) * 2, y, z, 0.1 * blink, 0.7 * blink, 0.85 * blink, 0.25 + blink * 0.5)
    }
    biolum.commit()
  }

  // ─── Encuadre por formato: en vertical la cámara se aleja ─────────────────
  let fitted = P.stage.camera.orbR
  stage.setResizeHook((m) => {
    bodyDraw.uniforms.uProj.value = m.proj
    glowDraw.uniforms.uProj.value = m.proj
    cages.setResolution(m.w * m.dpr, m.h * m.dpr)
    for (const u of projUniforms) u.uProj.value = m.proj
    // Se escala la distancia actual, así se respeta el zoom de quien mira.
    const next = fitDistance(camera.aspect)
    const k = next / fitted
    fitted = next
    controls.maxDistance = Math.max(P.stage.orbit.maxDist, next * 1.6)
    camera.position.sub(controls.target).multiplyScalar(k).add(controls.target)
  })

  // ─── Etiqueta flotante (con la corrección del lente) ──────────────────────
  const _proj = new THREE.Vector3()
  const _slot = {}
  let ptrX = null, ptrY = null, labelX = 0, labelY = 0
  function setPointer(x, y) { ptrX = x; ptrY = y }
  function updateLabel() {
    let best = -1
    if (ptrX !== null) {
      let bestD = 0.12
      for (let i = 0; i < cfg.fireflies.count; i++) {
        const p = slotPosition(state, i, _slot)
        _proj.set(p.x, p.y, p.z).add(world.position).project(camera)
        if (_proj.z > 1) continue
        const [sx, sy] = lensNDC(_proj.x, _proj.y, rc.fisheye)
        const d = Math.hypot(sx - ptrX, sy - ptrY)
        if (d < bestD) { bestD = d; best = i; labelX = sx; labelY = sy }
      }
    }
    if (best >= 0 && agentNames[best]) {
      const { w, h, ox, oy } = stage.metrics
      stage.labelEl.style.left = ox + (labelX * 0.5 + 0.5) * w + 'px'
      stage.labelEl.style.top = oy + (-labelY * 0.5 + 0.5) * h - 14 + 'px'
      stage.labelEl.textContent = agentNames[best]
      stage.labelEl.style.opacity = '1'
    } else {
      stage.labelEl.style.opacity = '0'
    }
  }

  let clock = 0, snowFall = 0, driftX = 0, driftZ = 0
  function update(swarm, dt, eco) {
    const step = dt || 0.016
    clock += step
    const events = stepField(state, P, step, eco, q)
    const age = ageOf(P, eco.seasonT)
    eco.seasonLabel = age.label

    const gain = eco.gain ?? 1
    const tint = eco.light
    updateLights(gain, tint, clock)

    // Temblor: el fondo entero se sacude, en función del tiempo.
    const shake = state.shake
    world.position.set(Math.sin(clock * 37) * 0.45 * shake, Math.sin(clock * 53) * 0.3 * shake, Math.sin(clock * 41) * 0.35 * shake)

    for (const d of [bodyDraw, glowDraw]) d.uniforms.uT.value = clock
    mat.uT.value = clock
    mat.uGain.value = age.mat

    const sea = P.weathers[eco.weather] ?? P.weathers.calma
    snowFall += step * 0.7 * sea.snow
    driftX += state.current.x * step * 0.6
    driftZ += state.current.z * step * 0.6
    for (const c of [snow, dust]) {
      c.uniforms.uT.value = clock
      c.uniforms.uDrift.value.set(driftX, driftZ)
    }
    snow.uniforms.uFall.value = snowFall
    snow.uniforms.uDensity.value = Math.min(1, sea.snow * 0.5)
    dust.uniforms.uAlpha.value = shake * 0.8
    dust.points.visible = shake > 0.01

    for (let i = 0; i < 3; i++) shapeChimney(state.chimneys[i], chimneyViews[i])
    drawVeins(clock)
    drawCracks(clock)
    drawHalos(gain)
    drawPlume(tint)
    drawWorms(clock)
    drawLife(clock, step, swarm)
    drawFall(clock)
    drawDebris()
    drawBiolum(clock)
    updateLabel()
    stage.render(step)
    return events
  }

  // AGITAR: los animales huyen y los penachos se esconden en ola.
  function scare(strength = 1) {
    scareField(state, strength)
  }

  return {
    update, scare, setPointer,
    flash: stage.flash, resize: stage.resize, dispose: stage.dispose,
    camera, controls,
  }
}
