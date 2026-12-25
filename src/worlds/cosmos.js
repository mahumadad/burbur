import * as THREE from 'three'
import { createStage } from '../render/stage.js'
import { portraitOrbit } from '../render/stageOptions.js'
import { lensNDC } from '../render/lens.js'
import { createDraw, createPointCloud, createLineBuffer } from '../render/engine/points.js'
import { createSystem, stepSystem, scareSystem, slotPosition, ageOf } from '../sim/solarSystem.js'
import { ionTail, dustPoint, cometHeat } from '../sim/comets.js'
import { orbitPoint } from '../sim/orbits.js'
import { CONFIG as P } from './cosmos/definition.js'

// MUNDO COSMOS — un sistema solar joven visto desde arriba en 3/4. Los
// protagonistas son los cometas: caen, despliegan dos colas, el gigante atrapa
// alguno y la estrella deshace al que la roza. Toda la física y todo suceso
// salen de sim/ (puro y testeado); este archivo solo los dibuja.

const TAU = Math.PI * 2
const LOOKS = { rock: 0, veil: 1, ocean: 2, giant: 3, ringed: 4, ice: 5, moon: 6 }
const ATMOSPHERE = {
  rock: [0.35, 0.18, 0.10], veil: [0.90, 0.75, 0.40], ocean: [0.20, 0.55, 1.00],
  giant: [0.70, 0.45, 0.25], ringed: [0.75, 0.62, 0.35], ice: [0.45, 0.85, 1.00],
  moon: [0.20, 0.22, 0.30],
}
const C_ORBIT = [0.10, 0.11, 0.23]
const C_ION = [0.30, 0.68, 1.00]
const C_DUST = [1.00, 0.80, 0.50]
const C_HEAD = [0.85, 0.97, 1.00]
const C_SHADOW = [0.56, 0.60, 1.00] // acento #8f9bff
const C_PATH = [0.10, 0.17, 0.26]
const C_BLACK = [0, 0, 0]
const C_RAY_IN = [0.85, 0.46, 0.14], C_RAY_OUT = [0.14, 0.04, 0.01]
const C_PROM = [1.0, 0.42, 0.20]
// Temporales: el buffer de líneas copia los valores, así que se reutilizan.
const _c0 = [0, 0, 0], _c1 = [0, 0, 0]
const shade = (out, col, k) => { out[0] = col[0] * k; out[1] = col[1] * k; out[2] = col[2] * k; return out }

// Partículas por cometa dentro de la nube única.
const COMA = 36, ION = 90, DUST = 200
const PER_COMET = 1 + COMA + ION + DUST
const ION_RAYS = 5, ION_SEGS = 12, ORBIT_SEGS = 96, CAPTURE_SEGS = 40

const PLANET_VERT = `
  varying vec3 vObj; varying vec3 vNrm; varying vec3 vPos;
  void main(){
    vObj = normalize(position);
    vNrm = normalize(mat3(modelMatrix) * normal);
    vPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`

const NOISE = `
  float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ return noise(p) * 0.6 + noise(p * 2.3) * 0.28 + noise(p * 5.1) * 0.12; }`

const PLANET_FRAG = `
  varying vec3 vObj; varying vec3 vNrm; varying vec3 vPos;
  uniform int uLook; uniform float uShade; uniform vec3 uAtm;
  ${NOISE}
  void main(){
    vec3 p = vObj; float n = fbm(p * 3.0); vec3 col;
    if (uLook == 0) {            // roca: cráteres cobrizos
      col = mix(vec3(0.30,0.14,0.08), vec3(0.85,0.46,0.24), n);
      col *= 1.0 - 0.55 * smoothstep(0.62, 0.70, noise(p * 6.0));
    } else if (uLook == 1) {     // velo: remolinos de nubes
      float s = sin(p.y * 7.0 + fbm(p * 2.2) * 6.0);
      col = mix(vec3(0.72,0.58,0.32), vec3(1.0,0.93,0.70), 0.5 + 0.5 * s);
    } else if (uLook == 2) {     // océano: continentes y casquetes
      float land = smoothstep(0.52, 0.56, fbm(p * 2.4));
      col = mix(vec3(0.04,0.22,0.62), vec3(0.22,0.62,0.30), land);
      col = mix(col, vec3(0.92,0.96,1.0), smoothstep(0.76, 0.86, abs(p.y)));
      col = mix(col, vec3(0.95), 0.6 * smoothstep(0.62, 0.78, fbm(p * 4.0 + 9.0)));
    } else if (uLook == 3) {     // gigante: bandas y gran mancha
      float b = sin(p.y * 17.0 + (fbm(p * 4.0) - 0.5) * 2.6);
      col = mix(vec3(0.62,0.30,0.16), vec3(0.96,0.80,0.56), smoothstep(-0.5, 0.5, b));
      float spot = length((p - normalize(vec3(0.55,-0.32,0.77))) * vec3(1.0, 1.9, 1.0));
      col = mix(vec3(0.82,0.22,0.12), col, smoothstep(0.20, 0.34, spot));
    } else if (uLook == 4) {     // anillado: bandas suaves de oro
      col = mix(vec3(0.66,0.50,0.24), vec3(0.98,0.88,0.58), 0.5 + 0.5 * sin(p.y * 11.0 + n));
    } else if (uLook == 5) {     // hielo: grietas
      col = mix(vec3(0.46,0.74,0.92), vec3(0.93,0.99,1.0), n);
      col *= 0.55 + 0.45 * smoothstep(0.0, 0.07, abs(fbm(p * 4.5) - 0.5));
    } else {                     // luna
      col = vec3(0.34, 0.35, 0.42) + vec3(0.45) * n;
    }
    vec3 nrm = normalize(vNrm);
    float lit = smoothstep(-0.15, 0.85, dot(nrm, normalize(-vPos)));
    float rim = pow(1.0 - abs(dot(nrm, normalize(cameraPosition - vPos))), 2.5);
    col = col * (0.14 + 0.96 * lit) + uAtm * rim * (0.25 + 0.75 * lit);
    gl_FragColor = vec4(col * uShade, 1.0);
  }`

const STAR_FRAG = `
  varying vec3 vObj; varying vec3 vNrm; varying vec3 vPos;
  uniform float uTime;
  ${NOISE}
  void main(){
    float g = fbm(vObj * 5.0 + vec3(0.0, uTime * 0.25, uTime * 0.18));
    vec3 col = mix(vec3(1.0,0.45,0.10), vec3(1.0,0.96,0.78), smoothstep(0.32, 0.72, g));
    float rim = pow(1.0 - abs(dot(normalize(vNrm), normalize(cameraPosition - vPos))), 1.6);
    gl_FragColor = vec4(mix(col, vec3(1.0,0.55,0.18), rim), 1.0);
  }`

const GLOW_VERT = `
  varying vec2 vUv;
  void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const GLOW_FRAG = `
  precision mediump float;
  varying vec2 vUv; uniform vec3 uColor; uniform float uPower;
  void main(){
    float d = length(vUv);
    float a = pow(max(0.0, 1.0 - d), 2.6) * uPower;
    gl_FragColor = vec4(uColor * a, a);
  }`

// Puntos que orbitan en el shader (cinturón y disco de polvo): cero costo de CPU.
const ORBITER_VERT = `
  attribute float aR; attribute float aA; attribute float aN; attribute float aSize; attribute vec3 aCol;
  uniform float uT, uProj; varying vec3 vC;
  void main(){
    float a = aA + aN * uT;
    vec4 mv = modelViewMatrix * vec4(cos(a) * aR, position.y, sin(a) * aR, 1.0);
    vC = aCol;
    gl_PointSize = clamp(aSize * uProj / max(-mv.z, 0.001), 1.0, 24.0);
    gl_Position = projectionMatrix * mv;
  }`
const ORBITER_FRAG = `
  precision mediump float;
  varying vec3 vC; uniform float uAlpha;
  void main(){
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vC, (1.0 - d * d) * uAlpha);
  }`

/** Ruido determinista en 0..1 a partir de un índice. */
const jitter = (i, k = 0) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

export function createCosmosScene(container, cfg, agentNames = []) {
  const rc = cfg.render
  const q = Math.random
  const baseOrbit = P.stage.camera.orbR
  let fitted = portraitOrbit(baseOrbit, container.clientWidth / container.clientHeight)

  const stage = createStage(container, {
    ...cfg,
    stage: { ...P.stage, camera: { ...P.stage.camera, orbR: fitted } },
  })
  const { scene, camera, controls } = stage

  // Dos juegos de puntos: el sistema, y la bóveda de fondo (que sigue el giro).
  const draw = createDraw(rc)
  const backdrop = createDraw(rc)
  for (const d of [draw, backdrop]) {
    d.pointMaterial.blending = THREE.AdditiveBlending
    d.uniforms.uAperture.value = 0 // sin desenfoque: en el vacío todo se ve nítido
  }
  const lineMat = (opacity = 1) => new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  })
  const flatLine = (color, opacity) => new THREE.LineBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  })
  const circleGeo = (segs = 96) => new THREE.BufferGeometry().setFromPoints(
    Array.from({ length: segs }, (_, i) => new THREE.Vector3(Math.cos((i / segs) * TAU), 0, Math.sin((i / segs) * TAU))))

  const state = createSystem(P, q)
  const comets = state.comets.comets
  const nPlanets = state.planets.length
  const giant = state.planets[state.giant]

  // ─── LA BÓVEDA: estrellas, Vía Láctea, Cruz del Sur y Magallanes ──────────
  const sky = new THREE.Group()
  scene.add(sky)
  // Las posiciones se piden en coordenadas de PANTALLA del encuadre inicial,
  // deshaciendo el lente, para que cada cosa quede donde se compuso.
  camera.updateMatrixWorld()
  const skyCam = camera.clone()
  skyCam.updateMatrixWorld()
  const lensK = Math.min(rc.fisheye, 0.62)
  function skyPoint(sx, sy, dist = 420, out = new THREE.Vector3()) {
    const rn = Math.hypot(sx, sy) / 1.4142
    const f = (1 - lensK) + lensK * rn * rn
    out.set(sx * f, sy * f, 0.5).unproject(skyCam).sub(skyCam.position).normalize()
    return out.multiplyScalar(dist).add(skyCam.position)
  }
  const skyDot = (v, col, size, phase = 0) => backdrop.pushPoint(v.x, v.y, v.z, col, size, phase)
  const _s = new THREE.Vector3()
  // Estrellas de campo en toda la esfera.
  for (let i = 0; i < 1800; i++) {
    const u = q() * 2 - 1, a = q() * TAU, h = Math.sqrt(1 - u * u)
    const k = 0.16 + q() * q() * 0.7
    skyDot(_s.set(Math.cos(a) * h, u, Math.sin(a) * h).multiplyScalar(430), [k * 0.85, k * 0.9, k], 0.5 + q() * 0.9, q())
  }
  // Vía Láctea: una banda curva de polvo estelar con su franja oscura.
  for (let i = 0; i < 5200; i++) {
    const t = q()
    const bx = -1.25 + t * 2.5
    const by = 0.34 + Math.sin(t * Math.PI) * 0.46 - t * 0.16
    const across = (q() + q() + q() - 1.5) * 0.17
    const lane = Math.abs(across - Math.sin(t * 17) * 0.03) < 0.022 ? 0.25 : 1
    const k = (0.09 + q() * 0.17) * lane * (1 - Math.abs(across) * 2)
    skyDot(skyPoint(bx + q() * 0.03, by + across, 440, _s), [k, k * 0.92, k * 1.25], 0.9 + q() * 2.4)
  }
  // Cruz del Sur (cinco estrellas) y las dos Punteras.
  {
    const cx = -0.66, cy = -0.44, asp = Math.min(1, 1 / camera.aspect)
    const star = (dx, dy, size, col) => {
      const v = skyPoint(cx + dx * asp, cy + dy, 400)
      skyDot(v, col, size)
      skyDot(v, col.map((c) => c * 0.18), size * 3.2)
      return v
    }
    const gacrux = star(0.00, 0.17, 2.6, [1.0, 0.66, 0.45])
    const acrux = star(0.02, -0.17, 3.2, [0.78, 0.86, 1.0])
    const mimosa = star(-0.13, 0.03, 2.9, [0.72, 0.84, 1.0])
    const delta = star(0.11, 0.06, 2.1, [0.86, 0.90, 1.0])
    star(0.06, -0.05, 1.2, [1.0, 0.82, 0.6])
    star(-0.34, -0.10, 2.8, [1.0, 0.92, 0.7])
    star(-0.25, -0.07, 2.4, [0.8, 0.86, 1.0])
    const faint = [0.13, 0.14, 0.30]
    for (const [a, b] of [[gacrux, acrux], [mimosa, delta]]) {
      backdrop.pushLine(a.x, a.y, a.z, b.x, b.y, b.z, faint, faint)
    }
  }
  // Nubes de Magallanes: dos manchas difusas, la mayor con su barra.
  for (const [cx, cy, rx, ry, count] of [[0.64, -0.50, 0.10, 0.09, 700], [0.46, -0.72, 0.052, 0.05, 280]]) {
    for (let i = 0; i < count; i++) {
      const a = q() * TAU, r = Math.pow(q(), 1.6)
      const bar = i % 3 === 0
      const dx = bar ? (q() - 0.5) * rx * 1.5 : Math.cos(a) * r * rx * 1.4
      const dy = bar ? (q() - 0.5) * ry * 0.3 + dx * 0.4 : Math.sin(a) * r * ry * 1.4
      const k = 0.14 + q() * 0.3
      skyDot(skyPoint(cx + dx, cy + dy, 410, _s), [k * 0.8, k * 0.86, k * 1.2], 0.8 + q() * 1.8)
    }
  }
  backdrop.finalizeLines(sky, lineMat())
  backdrop.finalizePoints(sky)

  // Púlsar lejano: punto y dos haces que giran; late con el enjambre.
  const pulsarPos = skyPoint(0.56, 0.60, 380)
  const beams = createLineBuffer(2, lineMat())
  sky.add(beams.mesh)
  const pulsarCloud = createPointCloud(2, backdrop.pointMaterial)
  sky.add(pulsarCloud.mesh)
  const right = new THREE.Vector3().setFromMatrixColumn(skyCam.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(skyCam.matrixWorld, 1)

  // Supernova: punto que estalla y anillo que se expande.
  const novaCloud = createPointCloud(2, backdrop.pointMaterial)
  const novaRing = new THREE.LineLoop(circleGeo(), flatLine(0xcfd6ff, 0))
  novaRing.geometry.rotateX(Math.PI / 2)
  novaRing.quaternion.copy(skyCam.quaternion)
  novaRing.visible = false
  novaCloud.mesh.visible = false
  sky.add(novaCloud.mesh, novaRing)
  const novaPos = new THREE.Vector3()
  let novaAge = Infinity

  // ─── LA ESTRELLA: superficie que hierve, halo, corona y protuberancias ────
  const R = P.starRadius
  const starUniforms = { uTime: { value: 0 } }
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.ShaderMaterial({
    uniforms: starUniforms, vertexShader: PLANET_VERT, fragmentShader: STAR_FRAG,
  })))
  const glowPlane = (color, size, power) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Vector3(...color) }, uPower: { value: power } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    mesh.scale.setScalar(size)
    scene.add(mesh)
    return mesh
  }
  const halo = glowPlane([1.0, 0.56, 0.20], R * 3.4, 0.95)
  const RAYS = 220
  const rayDir = new Float32Array(RAYS * 3)
  for (let i = 0; i < RAYS; i++) {
    const y = (1 - (2 * (i + 0.5)) / RAYS) * 0.55, h = Math.sqrt(1 - y * y), a = i * 2.39996
    rayDir[i * 3] = Math.cos(a) * h; rayDir[i * 3 + 1] = y; rayDir[i * 3 + 2] = Math.sin(a) * h
  }
  const PROM = 4, PROM_SEGS = 18
  const corona = createLineBuffer(RAYS + PROM * PROM_SEGS, lineMat())
  scene.add(corona.mesh)

  // ─── ÓRBITAS de los planetas: elipses corridas, cada una en su plano ───────
  // El tramo que pasa por encima del plano común va más claro que el de abajo.
  const orbitTone = (y, max) => C_ORBIT.map((v) => v * (1.25 + 1.15 * (y / max)))
  for (const p of state.planets) {
    const max = Math.max(1, p.orbit.a * Math.sin(p.orbit.inc))
    let prev = orbitPoint(p.orbit, 0)
    for (let i = 1; i <= 200; i++) {
      const cur = orbitPoint(p.orbit, (i / 200) * TAU)
      draw.pushLine(prev.x, prev.y, prev.z, cur.x, cur.y, cur.z, orbitTone(prev.y, max), orbitTone(cur.y, max))
      prev = cur
    }
  }
  draw.finalizeLines(scene, lineMat())

  // ─── CINTURÓN de asteroides y DISCO de polvo ──────────────────────────────
  function orbiters(count, pick) {
    const pos = new Float32Array(count * 3), r = new Float32Array(count), a = new Float32Array(count)
    const n = new Float32Array(count), size = new Float32Array(count), col = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const d = pick()
      pos[i * 3 + 1] = d.y
      r[i] = d.r; a[i] = q() * TAU; n[i] = Math.sqrt(P.mu / (d.r * d.r * d.r)); size[i] = d.size
      col.set(d.col, i * 3)
    }
    const geo = new THREE.BufferGeometry()
    const attr = (name, arr, k) => geo.setAttribute(name, new THREE.BufferAttribute(arr, k))
    attr('position', pos, 3); attr('aR', r, 1); attr('aA', a, 1); attr('aN', n, 1); attr('aSize', size, 1); attr('aCol', col, 3)
    const uniforms = { uT: { value: 0 }, uProj: { value: 1000 }, uAlpha: { value: 1 } }
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: ORBITER_VERT, fragmentShader: ORBITER_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    points.frustumCulled = false
    scene.add(points)
    return uniforms
  }
  const belt = orbiters(P.belt.count, () => {
    const k = 0.28 + q() * 0.42
    return {
      r: P.belt.inner + (P.belt.outer - P.belt.inner) * (q() + q()) / 2,
      y: (q() - 0.5) * 1.6, size: 0.14 + q() * q() * 0.55, col: [k, k * 0.84, k * 0.68],
    }
  })
  const disk = orbiters(P.dustDisk.count, () => {
    const t = q()
    const k = 0.10 + q() * 0.14
    return {
      r: P.dustDisk.inner + (P.dustDisk.outer - P.dustDisk.inner) * t,
      y: (q() - 0.5) * (0.6 + t * 3), size: 0.22 + q() * 0.7,
      // Caliente cerca de la estrella, violeta frío afuera.
      col: [k * (1.5 - t), k * 0.8, k * (0.8 + t)],
    }
  })

  // ─── CUERPOS: planetas, lunas y asteroides con nombre ─────────────────────
  function sphere(look, radius) {
    const uniforms = {
      uLook: { value: LOOKS[look] }, uShade: { value: 1 },
      uAtm: { value: new THREE.Vector3(...ATMOSPHERE[look]) },
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 24), new THREE.ShaderMaterial({
      uniforms, vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG,
    }))
    return { mesh, uniforms }
  }
  /** Roca irregular (silueta propia): icosaedro deformado, relleno y aristas. */
  function boulder(radius, fill, edge, seed) {
    const geo = new THREE.IcosahedronGeometry(radius, 1)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      // Mismo vértice, mismo factor: la malla no se abre.
      const k = 0.65 + 0.7 * jitter(Math.round(x * 97) + Math.round(y * 89) * 3 + Math.round(z * 83) * 7, seed)
      pos.setXYZ(i, x * k, y * k * 0.8, z * k)
    }
    const group = new THREE.Group()
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: fill })))
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), flatLine(edge, 0.85)))
    return group
  }
  function ringSystem(radius) {
    const rings = new THREE.Group()
    for (let i = 0; i < 16; i++) {
      if (i === 9 || i === 10) continue // la división
      const line = new THREE.LineLoop(circleGeo(120), flatLine(i < 9 ? 0xe8c981 : 0xa9926a, 0.30 + 0.25 * jitter(i)))
      line.scale.setScalar(radius * (1.45 + i * 0.085))
      rings.add(line)
    }
    return rings
  }
  function iceShards(radius) {
    const seg = []
    for (let i = 0; i < 34; i++) {
      const y = 1 - (2 * (i + 0.5)) / 34, h = Math.sqrt(1 - y * y), a = i * 2.39996
      const len = radius * (1.15 + jitter(i) * 0.55)
      seg.push(Math.cos(a) * h * radius, y * radius, Math.sin(a) * h * radius,
        Math.cos(a) * h * len, y * len, Math.sin(a) * h * len)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3))
    return new THREE.LineSegments(geo, flatLine(0x9fe8ff, 0.8))
  }

  function axisLine(radius) {
    const geo = new THREE.BufferGeometry().setFromPoints(
      [1.05, 1.6, -1.05, -1.6].map((k) => new THREE.Vector3(0, k * radius, 0)))
    return new THREE.LineSegments(geo, flatLine(0xdfe4ff, 0.55))
  }

  const unitRing = circleGeo()
  const planetViews = state.planets.map((p, i) => {
    const group = new THREE.Group()
    const body = sphere(p.spec.look, p.radius)
    const tilt = new THREE.Group()
    // El eje de giro se inclina hacia un lado propio y se ve asomar por los polos.
    tilt.rotation.order = 'YXZ'
    tilt.rotation.set(0, jitter(i, 2) * TAU, p.spec.axis)
    tilt.add(body.mesh, axisLine(p.radius))
    if (p.spec.look === 'ice') tilt.add(iceShards(p.radius))
    group.add(tilt)
    if (p.spec.look === 'ringed') tilt.add(ringSystem(p.radius))
    // Órbitas de las lunas, que viajan con su planeta.
    for (const m of p.moons) {
      const ring = new THREE.LineLoop(unitRing, flatLine(0x8f9bff, 0.16))
      ring.scale.setScalar(m.orbit.a)
      ring.quaternion.setFromAxisAngle(
        new THREE.Vector3(Math.cos(m.orbit.node), 0, Math.sin(m.orbit.node)), -m.orbit.inc)
      group.add(ring)
    }
    const beat = new THREE.LineLoop(unitRing, flatLine(0x8f9bff, 0))
    group.add(beat)
    scene.add(group)
    return { group, body, beat, spin: 0.25 + jitter(i, 5) * 0.6 }
  })
  const moonViews = state.moons.map(({ moon }) => {
    const v = sphere('moon', moon.radius)
    scene.add(v.mesh)
    return v.mesh
  })
  const asteroidViews = state.asteroids.map((a, i) => {
    const g = boulder(a.radius, 0x2a1d14, 0xd9a878, i + 3)
    scene.add(g)
    return g
  })

  // ─── COMETAS: núcleo, coma, cola de iones recta y cola de polvo curva ─────
  const cometCloud = createPointCloud(comets.length * PER_COMET, draw.pointMaterial)
  scene.add(cometCloud.mesh)
  const nuclei = comets.map((_, i) => {
    const g = boulder(0.75, 0x9fd4e6, 0xffffff, i + 20)
    scene.add(g)
    return g
  })
  // Coma: brillo difuso que mira a la cámara. Un punto grande se leía como un
  // disco gris plano, porque el material de puntos tiene el borde duro.
  const comaGlow = comets.map(() => glowPlane([0.55, 0.85, 1.0], 1, 1))
  const ionLines = createLineBuffer(comets.length * ION_RAYS * ION_SEGS, lineMat())
  const orbitDashes = createLineBuffer(comets.length * ORBIT_SEGS / 2, lineMat())
  const captureLines = createLineBuffer(comets.length * CAPTURE_SEGS, lineMat())
  scene.add(ionLines.mesh, orbitDashes.mesh, captureLines.mesh)

  // ─── SUCESOS: sombras de eclipse, meteoros y la estrella de paso ──────────
  const eclipseGlow = new Float32Array(state.shadow.length)
  const planetShade = new Float32Array(nPlanets)
  const CORONET = 40
  const shadows = createLineBuffer(state.shadow.length * (3 + CORONET), lineMat())
  const meteorLines = createLineBuffer(state.sky.meteors.length, lineMat())
  const passLine = createLineBuffer(1, lineMat())
  const passCloud = createPointCloud(2, draw.pointMaterial)
  scene.add(shadows.mesh, meteorLines.mesh, passLine.mesh, passCloud.mesh)
  const passHalo = glowPlane([0.55, 0.70, 1.0], 11, 1)
  passHalo.visible = false

  function setResize(m) {
    draw.uniforms.uProj.value = m.proj
    backdrop.uniforms.uProj.value = m.proj
    belt.uProj.value = m.proj
    disk.uProj.value = m.proj
    const next = portraitOrbit(baseOrbit, camera.aspect)
    const k = next / fitted
    fitted = next
    controls.maxDistance = Math.max(P.stage.orbit.maxDist, next * 1.6)
    // Se escala la distancia actual, así se respeta el zoom de quien mira.
    camera.position.sub(controls.target).multiplyScalar(k).add(controls.target)
  }
  stage.setResizeHook(setResize)

  // ─── Escritura en la nube de cometas ──────────────────────────────────────
  function put(idx, x, y, z, col, k, size) {
    const j = idx * 3
    cometCloud.pos[j] = x; cometCloud.pos[j + 1] = y; cometCloud.pos[j + 2] = z
    cometCloud.col[j] = col[0] * k; cometCloud.col[j + 1] = col[1] * k; cometCloud.col[j + 2] = col[2] * k
    cometCloud.size[idx] = size
  }

  const wind = { ...P.winds.calma }
  const _ion = {}, _dust = {}, _p0 = {}, _p1 = {}
  const C_DEBRIS_STAR = [1.0, 0.55, 0.20], C_DEBRIS_GIANT = [0.85, 0.80, 0.75]

  function drawComet(i, c, clock, flash) {
    const base = i * PER_COMET
    const nucleus = nuclei[i]
    nucleus.visible = comaGlow[i].visible = c.state !== 'shattered'
    if (c.state === 'shattered') {
      // Fragmentos que se abren y se apagan donde murió.
      const age = P.comets.shatterSec - c.timer
      const reach = (1 - Math.exp(-age * 1.6)) / 1.6
      const fade = Math.max(0, c.timer / P.comets.shatterSec)
      const col = c.absorbed ? C_DEBRIS_GIANT : C_DEBRIS_STAR
      const start = c.absorbed ? giant.radius : 0
      for (let k = 0; k < PER_COMET; k++) {
        const a = jitter(k, i) * TAU, speed = 2 + jitter(k, i + 40) * 9
        const d = start + speed * reach
        put(base + k, c.x + Math.cos(a) * d, c.y + (jitter(k, i + 80) - 0.5) * speed * reach, c.z + Math.sin(a) * d,
          col, fade * (0.35 + jitter(k, 9) * 0.65), k === 0 ? 9 * fade : 0.2 + jitter(k, 11) * 0.5)
      }
      return
    }
    const heat = cometHeat(c.r, P.comets)
    nucleus.position.set(c.x, c.y, c.z)
    nucleus.rotation.x = clock * 0.7 + i
    nucleus.rotation.y = clock * 0.9
    nucleus.scale.setScalar(1 + flash * 0.6)

    put(base, c.x, c.y, c.z, C_HEAD, 1, 0.8 + flash * 0.4)
    comaGlow[i].position.set(c.x, c.y, c.z)
    comaGlow[i].quaternion.copy(camera.quaternion)
    comaGlow[i].scale.setScalar(4 + heat * 5 + flash * 2)
    for (let k = 0; k < COMA; k++) {
      const a = jitter(k, i) * TAU + clock * (jitter(k, 3) - 0.5)
      const d = jitter(k, i + 7) ** 2 * (0.9 + heat * 2.2)
      put(base + 1 + k, c.x + Math.cos(a) * d, c.y + (jitter(k, 13) - 0.5) * d, c.z + Math.sin(a) * d,
        C_HEAD, 0.25 + 0.5 * (1 - jitter(k, i + 7)), 0.3 + jitter(k, 17) * 0.5)
    }

    // Iones: recta y opuesta a la estrella; con tormenta magnética se ondula.
    const ion = ionTail(c, P.comets, wind, _ion)
    const px = -ion.dz, pz = ion.dx
    const kink = (s, lane) => wind.kink * Math.sin(s * 11 - clock * 7 + lane) * 1.3 * s
    for (let k = 0; k < ION; k++) {
      const s = (jitter(k, i + 2) + clock * (0.5 + jitter(k, 5) * 0.4)) % 1
      const side = (jitter(k, 21) - 0.5) * (0.4 + s * 1.6) + kink(s, i)
      put(base + 1 + COMA + k, c.x + ion.dx * ion.len * s + px * side, c.y + ion.dy * ion.len * s, c.z + ion.dz * ion.len * s + pz * side,
        C_ION, ion.len > 0 ? (1 - s) * 0.9 : 0, ion.len > 0 ? 0.35 + (1 - s) * 0.45 : 0)
    }
    if (ion.len > 0.2) {
      for (let ray = 0; ray < ION_RAYS; ray++) {
        const lane = ray - (ION_RAYS - 1) / 2
        const reach = ion.len * (1 - Math.abs(lane) * 0.14)
        let x0 = c.x, y0 = c.y, z0 = c.z
        for (let g = 1; g <= ION_SEGS; g++) {
          const s = g / ION_SEGS
          const side = lane * 0.45 * s + kink(s, i)
          const x1 = c.x + ion.dx * reach * s + px * side, z1 = c.z + ion.dz * reach * s + pz * side
          const y1 = c.y + ion.dy * reach * s
          const k = (1 - (g - 1) / ION_SEGS) * 0.55 * heat
          ionLines.push(x0, y0, z0, x1, y1, z1, shade(_c0, C_ION, k), shade(_c1, C_ION, k * 0.6))
          x0 = x1; y0 = y1; z0 = z1
        }
      }
    }

    // Polvo: abanico curvo y retrasado.
    const show = heat > 0.01
    for (let k = 0; k < DUST; k++) {
      const s = (jitter(k, i + 30) + clock * 0.11) % 1
      const d = dustPoint(c, P.comets, wind, s, _dust)
      const spread = (jitter(k, 31) - 0.5) * s * P.comets.dustMax * heat * 0.28
      const a = jitter(k, 33) * TAU
      put(base + 1 + COMA + ION + k, d.x + Math.cos(a) * spread, d.y + (jitter(k, 35) - 0.5) * s * 1.6, d.z + Math.sin(a) * spread,
        C_DUST, show ? (1 - s) * 0.55 + 0.08 : 0, show ? 0.3 + jitter(k, 37) * 0.75 : 0)
    }

    // Órbita punteada: se ve hacia dónde va.
    if (c.state === 'orbit') {
      for (let k = 0; k < ORBIT_SEGS; k += 2) {
        orbitPoint(c.orbit, (k / ORBIT_SEGS) * TAU, _p0)
        orbitPoint(c.orbit, ((k + 1) / ORBIT_SEGS) * TAU, _p1)
        orbitDashes.push(_p0.x, _p0.y, _p0.z, _p1.x, _p1.y, _p1.z, C_PATH, C_PATH)
      }
    } else {
      // Capturado: la espiral que va dejando alrededor del gigante.
      const rad = Math.hypot(c.x - giant.x, c.z - giant.z)
      const shrink = (c.captureR - giant.radius) / P.comets.captureSec / P.comets.captureSpin
      let x0 = c.x, y0 = c.y, z0 = c.z
      const fall = c.captureY / P.comets.captureSec / P.comets.captureSpin
      for (let k = 1; k <= CAPTURE_SEGS; k++) {
        const back = Math.min(k * 0.16, c.timer * P.comets.captureSpin)
        const y1 = c.y + fall * back
        const a = c.angle - c.orbit.dir * back
        const rr = Math.min(c.captureR, rad + shrink * back)
        const x1 = giant.x + Math.cos(a) * rr, z1 = giant.z + Math.sin(a) * rr
        const f = 1 - k / (CAPTURE_SEGS + 1)
        const col = shade(_c0, C_HEAD, f)
        captureLines.push(x0, y0, z0, x1, y1, z1, col, col)
        x0 = x1; y0 = y1; z0 = z1
      }
    }
  }

  function drawCorona(clock) {
    corona.begin()
    const power = wind.corona
    for (let i = 0; i < RAYS; i++) {
      const x = rayDir[i * 3], y = rayDir[i * 3 + 1], z = rayDir[i * 3 + 2]
      const wave = 0.5 + 0.5 * Math.sin(clock * (0.8 + jitter(i) * 1.7) + jitter(i, 1) * TAU)
      const r1 = R * (1 + (0.12 + 0.55 * wave * wave * jitter(i, 2)) * power)
      corona.push(x * R, y * R, z * R, x * r1, y * r1, z * r1, C_RAY_IN, C_RAY_OUT)
    }
    // Las protuberancias asoman cuando la corona crece (llamarada, tormenta).
    const flare = Math.max(0.15, wind.corona - 0.7)
    for (let p = 0; p < PROM; p++) {
      const a0 = jitter(p, 41) * TAU + clock * 0.05
      const h = R * flare * (0.55 + 0.45 * Math.sin(clock * 0.9 + p * 2.1))
      let px = Math.cos(a0) * R, pz = Math.sin(a0) * R, py = 0
      for (let g = 1; g <= PROM_SEGS; g++) {
        const s = g / PROM_SEGS
        const a = a0 + s * 0.6, r = R + Math.sin(s * Math.PI) * h
        const nx = Math.cos(a) * r, nz = Math.sin(a) * r, ny = Math.sin(s * Math.PI) * h * 0.35
        corona.push(px, py, pz, nx, ny, nz, C_PROM, C_PROM)
        px = nx; py = ny; pz = nz
      }
    }
    corona.commit()
  }

  function drawEclipses(dt) {
    shadows.begin()
    planetShade.fill(1)
    for (let i = 0; i < nPlanets; i++) {
      for (let j = 0; j < nPlanets; j++) {
        const at = i * nPlanets + j
        eclipseGlow[at] = state.shadow[at] > 0 ? 1 : Math.max(0, eclipseGlow[at] - dt / 2.5)
        const g = eclipseGlow[at]
        if (g <= 0) continue
        const a = state.planets[i], b = state.planets[j]
        planetShade[j] = Math.min(planetShade[j], 1 - 0.7 * g)
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1
        const nx = -dz / d, nz = dx / d
        const near = shade(_c0, C_SHADOW, 0.8 * g)
        const far = shade(_c1, C_SHADOW, 0.35 * g)
        for (let s = -1; s <= 1; s++) {
          shadows.push(a.x + nx * a.radius * s, a.y, a.z + nz * a.radius * s,
            b.x + nx * b.radius * s, b.y, b.z + nz * b.radius * s, near, far)
        }
        // Anillo de luz alrededor del eclipsado.
        const rr = b.radius * 1.45
        for (let s = 0; s < CORONET; s++) {
          const a0 = (s / CORONET) * TAU, a1 = ((s + 1) / CORONET) * TAU
          shadows.push(b.x + Math.cos(a0) * rr, b.y, b.z + Math.sin(a0) * rr,
            b.x + Math.cos(a1) * rr, b.y, b.z + Math.sin(a1) * rr, near, near)
        }
      }
    }
    shadows.commit()
  }

  function drawSkyEvents(dt) {
    meteorLines.begin()
    for (const m of state.sky.meteors) {
      if (m.life <= 0) continue
      const k = Math.min(1, (m.life / m.ttl) * 2)
      _c0[0] = k; _c0[1] = k * 0.95; _c0[2] = k * 0.8
      meteorLines.push(m.x, m.y, m.z, m.x - m.vx * 0.11, m.y, m.z - m.vz * 0.11, _c0, C_BLACK)
    }
    meteorLines.commit()

    const pass = state.sky.passage
    passLine.begin()
    passCloud.mesh.visible = passHalo.visible = pass.active
    if (pass.active) {
      passLine.push(pass.x, pass.y, pass.z, pass.x - pass.vx * 0.6, pass.y, pass.z - pass.vz * 0.6,
        [0.55, 0.70, 1.0], [0, 0, 0])
      passCloud.pos.set([pass.x, pass.y, pass.z, pass.x, pass.y, pass.z])
      passCloud.col.set([1, 1, 1, 0.2, 0.3, 0.6])
      passCloud.size[0] = 3.5; passCloud.size[1] = 9
      passCloud.commit()
      passHalo.position.set(pass.x, pass.y, pass.z)
      passHalo.quaternion.copy(camera.quaternion)
    }
    passLine.commit()

    const nova = state.sky.nova
    novaCloud.mesh.visible = novaRing.visible = nova.active
    if (nova.active) {
      if (nova.age < novaAge) skyPoint(nova.sx, nova.sy, 360, novaPos) // estalla una nueva
      const fade = Math.max(0, 1 - nova.age / P.sky.novaSec)
      novaCloud.pos.set([novaPos.x, novaPos.y, novaPos.z, novaPos.x, novaPos.y, novaPos.z])
      novaCloud.col.set([fade, fade, fade, 0.4 * fade, 0.45 * fade, 0.9 * fade])
      novaCloud.size[0] = 4 + nova.flash * 14
      novaCloud.size[1] = 14 + nova.flash * 20
      novaCloud.commit()
      novaRing.position.copy(novaPos)
      novaRing.scale.setScalar(3 + nova.age * 7)
      novaRing.material.opacity = fade * 0.8
      if (nova.flash > 0) stage.flash(nova.flash * 0.45)
    }
    novaAge = nova.active ? nova.age : Infinity
  }

  function drawPulsar(clock, swarm) {
    let sum = 0
    for (let i = 0; i < swarm.flash.length; i++) sum += swarm.flash[i]
    const beat = Math.min(1, (sum / swarm.flash.length) * 4)
    const a = clock * 1.6
    const len = 9 + beat * 14
    beams.begin()
    const k = 0.18 + beat * 0.8
    for (const s of [1, -1]) {
      const dx = (right.x * Math.cos(a) + up.x * Math.sin(a)) * len * s
      const dy = (right.y * Math.cos(a) + up.y * Math.sin(a)) * len * s
      const dz = (right.z * Math.cos(a) + up.z * Math.sin(a)) * len * s
      beams.push(pulsarPos.x, pulsarPos.y, pulsarPos.z, pulsarPos.x + dx, pulsarPos.y + dy, pulsarPos.z + dz,
        [0.55 * k, 0.60 * k, k], [0, 0, 0])
    }
    beams.commit()
    pulsarCloud.pos.set([pulsarPos.x, pulsarPos.y, pulsarPos.z, pulsarPos.x, pulsarPos.y, pulsarPos.z])
    pulsarCloud.col.set([0.8, 0.85, 1.0, 0.18 * k, 0.2 * k, 0.4 * k])
    pulsarCloud.size[0] = 2 + beat * 3
    pulsarCloud.size[1] = 6 + beat * 9
    pulsarCloud.commit()
  }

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
        if (!p.visible) continue
        _proj.set(p.x, p.y, p.z).project(camera)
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

  let clock = 0
  function update(swarm, dt, eco) {
    const step = dt || 0.016
    clock += step
    const events = stepSystem(state, P, step, eco, q)
    const age = ageOf(P, eco.seasonT)
    eco.seasonLabel = age.label

    // El viento cambia de a poco, no de golpe.
    const target = P.winds[eco.weather]
    const ease = Math.min(1, step * 1.2)
    for (const key in wind) wind[key] += (target[key] - wind[key]) * ease

    draw.uniforms.uT.value = clock
    backdrop.uniforms.uT.value = clock
    starUniforms.uTime.value = clock
    belt.uT.value = disk.uT.value = state.t
    disk.uAlpha.value = Math.min(1, 0.55 * age.disk * wind.grain)
    belt.uAlpha.value = 0.9
    sky.rotation.y = controls.getAzimuthalAngle()
    halo.quaternion.copy(camera.quaternion)
    halo.scale.setScalar(R * (3.1 + 0.6 * wind.corona + Math.sin(clock * 1.3) * 0.12))

    drawCorona(clock)
    drawEclipses(step)

    for (let i = 0; i < nPlanets; i++) {
      const p = state.planets[i], v = planetViews[i]
      const pulse = swarm.flash[state.slots.planet + i]
      v.group.position.set(p.x, p.y, p.z)
      v.body.mesh.rotation.y += v.spin * step
      v.body.mesh.scale.setScalar(1 + pulse * 0.18)
      v.body.uniforms.uShade.value = planetShade[i] * (1 + pulse * 0.35)
      v.beat.scale.setScalar(p.radius * (1.4 + (1 - p.flash) * 2.6))
      v.beat.material.opacity = p.flash * 0.75
    }
    for (let i = 0; i < moonViews.length; i++) {
      const m = state.moons[i].moon
      moonViews[i].position.set(m.x, m.y, m.z)
      moonViews[i].scale.setScalar(1 + swarm.flash[state.slots.moon + i] * 0.5)
    }
    for (let i = 0; i < asteroidViews.length; i++) {
      const a = state.asteroids[i], g = asteroidViews[i]
      g.position.set(a.x, a.y, a.z)
      g.rotation.x += step * 0.8
      g.rotation.y += step * 0.5
      g.scale.setScalar(1 + swarm.flash[state.slots.asteroid + i] * 0.5)
    }

    ionLines.begin(); orbitDashes.begin(); captureLines.begin()
    for (let i = 0; i < comets.length; i++) drawComet(i, comets[i], clock, swarm.flash[state.slots.comet + i])
    ionLines.commit(); orbitDashes.commit(); captureLines.commit()
    cometCloud.commit()

    drawSkyEvents(step)
    drawPulsar(clock, swarm)
    updateLabel()
    stage.render(step)
    return events
  }

  // AGITAR: pasa una estrella cercana y los cometas caen hacia adentro.
  function scare(strength = 1) {
    scareSystem(state, P, strength, q)
    stage.flash(0.2 * strength)
  }

  return {
    update, scare, setPointer,
    flash: stage.flash, resize: stage.resize, dispose: stage.dispose,
    camera, controls,
  }
}
