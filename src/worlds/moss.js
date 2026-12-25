import * as THREE from 'three'
import { createCages } from '../render/engine/cages.js'
import { createStage } from '../render/stage.js'
import { portraitOrbit } from '../render/stageOptions.js'
import { lensNDC } from '../render/lens.js'
import { createDraw, createPointCloud, createLineBuffer } from '../render/engine/points.js'
import {
  createMoss, stepMoss, scareMoss, slotPosition, slotMood, moodOfType, wetness,
  logAt, cushionAt, groundAt, surfaceAt, sunOf,
} from '../sim/mossField.js'
import { NODES, uncoiled, pinnaOpen, frondLength } from '../sim/frond.js'
import { ageOf } from '../sim/hiveField.js'
import { CONFIG as P, slotClass, liveLexicon } from './moss/definition.js'
import * as G from './moss/geometry.js'
import * as S from './moss/shaders.js'

// MUNDO MUSGO — un bosque valdiviano de milímetros, a contraluz sobre un tronco.
// El protagonista es el agua: cada hoja lee la humedad de su raíz y se abre o se
// cierra con ella. Todo estado y todo suceso salen de sim/ (puro y testeado);
// este archivo solo los dibuja.

const TAU = Math.PI * 2
const SUN_DIR = new THREE.Vector3(-0.52, 0.42, -0.74).normalize()
const HALOS = 130
const DEW = 1500
const RAYS = 7
const CUPS = 15

/** Ruido determinista en 0..1 a partir de un índice. */
const jitter = (i, k = 0) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

export function createMossScene(container, cfg, agentNames = []) {
  const rc = cfg.render
  const q = Math.random
  const baseOrbit = P.stage.camera.orbR
  let fitted = portraitOrbit(baseOrbit, container.clientWidth / container.clientHeight)

  const stage = createStage(container, {
    ...cfg,
    stage: { ...P.stage, camera: { ...P.stage.camera, orbR: fitted } },
  })
  const { scene, camera, controls } = stage
  const azimuth = Math.PI / 2 - P.stage.camera.theta
  controls.minAzimuthAngle = azimuth - P.view.maxAzimuth
  controls.maxAzimuthAngle = azimuth + P.view.maxAzimuth

  const state = createMoss(P, slotClass, q)
  const { n: GRID, half: HALF } = P.moisture

  // ─── Uniforms compartidos ─────────────────────────────────────────────────
  const wetData = new Uint8Array(GRID * GRID * 4)
  const wetTex = new THREE.DataTexture(wetData, GRID, GRID)
  wetTex.magFilter = wetTex.minFilter = THREE.LinearFilter
  const nodeData = new Float32Array(NODES * state.fronds.length * 4)
  const nodeTex = new THREE.DataTexture(nodeData, NODES, state.fronds.length, THREE.RGBAFormat, THREE.FloatType)
  const light = {
    uT: { value: 0 }, uMistK: { value: 0.3 },
    uSunDir: { value: SUN_DIR },
    uSun: { value: new THREE.Vector3(1, 0.9, 0.6) },
    uSky: { value: new THREE.Vector3(...P.weathers['rocío'].sky) },
    uMist: { value: new THREE.Vector3(0.2, 0.3, 0.2) },
  }
  const wetU = { uWet: { value: wetTex }, uGrid: { value: new THREE.Vector2(HALF, GRID) } }
  const shootU = {
    ...light, ...wetU, uWind: { value: 0 },
    uTall: { value: P.shoot.height }, uShrink: { value: P.shoot.shrink },
  }
  const nodeU = { ...light, uNodes: { value: nodeTex }, uLast: { value: NODES - 1 } }
  const beadU = { ...shootU, uProj: { value: 1000 }, uDew: { value: 0 } }

  const shader = (uniforms, vertexShader, fragmentShader, extra = {}) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...extra })
  const veil = { transparent: true, depthWrite: false }
  const glowing = { ...veil, blending: THREE.AdditiveBlending }
  const both = { side: THREE.DoubleSide }

  function add(name, geo, mat, order = 0) {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.renderOrder = order
    scene.add(mesh)
    return mesh
  }
  const perInstance = (geo, name, size, count, dynamic = true) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
    if (dynamic) a.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute(name, a)
    return a
  }

  // ─── FONDO desenfocado ────────────────────────────────────────────────────
  add('fondo', new THREE.SphereGeometry(420, 32, 20), shader(light, S.BACKDROP_VERT, S.BACKDROP_FRAG, { side: THREE.BackSide, depthWrite: false }), -10)

  // ─── EL TRONCO y el lecho de los cojines ──────────────────────────────────
  {
    const geo = new THREE.PlaneGeometry(116, 74, 210, 170).rotateX(-Math.PI / 2).translate(0, 0, -2)
    const p = geo.attributes.position
    const moss = new Float32Array(p.count)
    const c = {}
    for (let i = 0; i < p.count; i++) {
      cushionAt(P, p.getX(i), p.getZ(i), c)
      p.setY(i, logAt(P, p.getX(i), p.getZ(i)) + c.h)
      moss[i] = c.index < 0 ? 0 : c.edge
    }
    geo.computeVertexNormals()
    geo.setAttribute('aMoss', new THREE.BufferAttribute(moss, 1))
    add('tronco', geo, shader({ ...light, ...wetU }, S.GROUND_VERT, S.GROUND_FRAG))
  }

  // ─── TALLITOS DE MUSGO ────────────────────────────────────────────────────
  const spots = []
  {
    const c = {}, up = new THREE.Vector3()
    let k = 0
    for (let z = -32; z < 28; z += 0.66) {
      for (let x = -40; x < 40; x += 0.66) {
        k++
        const px = x + (jitter(k, 1) - 0.5) * 0.7, pz = z + (jitter(k, 2) - 0.5) * 0.7
        cushionAt(P, px, pz, c)
        const { index, edge } = c
        // Fuera de los cojines, unos pocos tallos sueltos en las grietas.
        const loose = index < 0 && jitter(Math.floor(px * 0.4), Math.floor(pz * 0.7) + 5) > 0.86 && jitter(k, 3) < 0.3
        if (index < 0 && !loose) continue
        const kind = P.cushions[Math.max(0, index)]
        // Los cojines de tallos grandes van más ralos.
        if (index >= 0 && jitter(k, 4) > 1.12 / (kind.size * kind.size)) continue
        const size = index < 0 ? 0.42 : kind.size * Math.min(1, 0.45 + edge * 2.6)
        const e = 0.6
        up.set(groundAt(P, px - e, pz) - groundAt(P, px + e, pz), 2 * e * 1.35, groundAt(P, px, pz - e) - groundAt(P, px, pz + e)).normalize()
        spots.push({
          x: px, y: groundAt(P, px, pz) - 0.05, z: pz, ux: up.x, uy: up.y, uz: up.z,
          seed: jitter(k, 5), tone: Math.min(1, Math.max(0, (index < 0 ? 0.3 : kind.tone) + (jitter(k, 6) - 0.5) * 0.25)), size,
        })
      }
    }
  }
  function shootAttributes(geo, count, dynamic) {
    return {
      root: perInstance(geo, 'aRoot', 3, count, dynamic),
      up: perInstance(geo, 'aUp', 3, count, dynamic),
      look: perInstance(geo, 'aLook', 4, count, dynamic),
    }
  }
  const setShoot = (a, i, s) => {
    a.root.setXYZ(i, s.x, s.y, s.z)
    a.up.setXYZ(i, s.ux ?? 0, s.uy ?? 1, s.uz ?? 0)
    a.look.setXYZW(i, s.seed, s.tone, s.size, 0)
  }
  const shootMat = shader(shootU, S.SHOOT_VERT, S.SHOOT_FRAG, both)
  {
    const geo = G.shootGeometry()
    const a = shootAttributes(geo, spots.length, false)
    spots.forEach((s, i) => setShoot(a, i, s))
    geo.instanceCount = spots.length
    add('musgo', geo, shootMat)
  }
  // Los brotes que nacen de las esporas.
  const sproutGeo = G.shootGeometry(11)
  const sproutAt = shootAttributes(sproutGeo, state.sprouts.length, true)
  add('brotes', sproutGeo, shootMat)
  function drawSprouts() {
    let n = 0
    for (const s of state.sprouts) {
      if (!s.active || s.grow <= 0.01) continue
      setShoot(sproutAt, n++, { x: s.x, y: s.y, z: s.z, seed: s.seed, tone: 0.05, size: 0.15 + 0.6 * s.grow })
    }
    sproutGeo.instanceCount = n
    for (const a of Object.values(sproutAt)) a.needsUpdate = true
  }

  // ─── ROCÍO sobre las hojitas ──────────────────────────────────────────────
  {
    const geo = new THREE.BufferGeometry()
    const root = [], up = [], look = [], spot = []
    for (let i = 0; i < DEW; i++) {
      const s = spots[Math.floor(jitter(i, 21) * spots.length)]
      root.push(s.x, s.y, s.z); up.push(s.ux, s.uy, s.uz); look.push(s.seed, s.tone, s.size, 0)
      spot.push(jitter(i, 22) * TAU, 0.6 + 0.42 * jitter(i, 23), 0.07 + 0.17 * jitter(i, 24) ** 3)
    }
    const put = (name, list, n) => geo.setAttribute(name, new THREE.Float32BufferAttribute(list, n))
    put('position', root, 3); put('aRoot', root, 3); put('aUp', up, 3); put('aLook', look, 4); put('aSpot', spot, 3)
    const dew = new THREE.Points(geo, shader(beadU, S.DEW_VERT, S.BEAD_FRAG, veil))
    dew.name = 'rocio'
    dew.frustumCulled = false
    dew.renderOrder = 4
    scene.add(dew)
  }

  // ─── LÍQUENES COPA en el claro ────────────────────────────────────────────
  const dummy = new THREE.Object3D()
  {
    const mat = shader({ ...light, uThin: { value: 0.35 }, uGloss: { value: 0.1 } }, `
      varying vec3 vPos; varying vec3 vN; varying vec3 vC;
      void main(){
        vec4 w = instanceMatrix * vec4(position, 1.0);
        vPos = w.xyz; vN = mat3(instanceMatrix) * normal; vC = color;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`, S.SOLID_FRAG, { vertexColors: true, ...both })
    const cups = new THREE.InstancedMesh(G.cupGeometry(), mat, CUPS)
    cups.name = 'liquenes'
    const clumps = [[-10.5, 7.5], [11.5, 6.8], [4.5, -0.6]]
    for (let i = 0; i < CUPS; i++) {
      const [cx, cz] = clumps[i % clumps.length]
      const x = cx + (jitter(i, 41) - 0.5) * 4.4, z = cz + (jitter(i, 42) - 0.5) * 3
      dummy.position.set(x, logAt(P, x, z) - 0.1, z)
      dummy.rotation.set((jitter(i, 43) - 0.5) * 0.5, jitter(i, 44) * TAU, (jitter(i, 45) - 0.5) * 0.5)
      dummy.scale.setScalar(0.55 + jitter(i, 46) * 0.7)
      dummy.updateMatrix()
      cups.setMatrixAt(i, dummy.matrix)
    }
    cups.frustumCulled = false
    scene.add(cups)
  }

  // ─── HELECHOS ─────────────────────────────────────────────────────────────
  const { pinnae } = P.fern
  const rachisGeo = G.rachisGeometry()
  const frondLife = perInstance(rachisGeo, 'aLife', 4, state.fronds.length)
  const frondId = perInstance(rachisGeo, 'aFrond', 1, state.fronds.length, false)
  state.fronds.forEach((_, i) => frondId.setX(i, i))
  rachisGeo.instanceCount = state.fronds.length
  add('raquis', rachisGeo, shader(nodeU, S.RACHIS_VERT, S.RACHIS_FRAG, both))

  const pinnaGeo = G.pinnaGeometry()
  const pinnaCount = state.fronds.length * pinnae * 2
  const pin = perInstance(pinnaGeo, 'aPin', 4, pinnaCount, false)
  const pinDir = perInstance(pinnaGeo, 'aDir', 1, pinnaCount, false)
  const pinSize = perInstance(pinnaGeo, 'aSize', 4, pinnaCount)
  const pinS = (k) => 0.17 + 0.825 * (k / (pinnae - 1))
  state.fronds.forEach((f, i) => {
    for (let k = 0; k < pinnae; k++) {
      for (let side = 0; side < 2; side++) {
        const at = (i * pinnae + k) * 2 + side
        pin.setXYZW(at, i, pinS(k) + side * 0.006, side ? 1 : -1, jitter(at, 51))
        pinDir.setX(at, f.dir)
      }
    }
  })
  pinnaGeo.instanceCount = pinnaCount
  add('hojuelas', pinnaGeo, shader(nodeU, S.PINNA_VERT, S.PINNA_FRAG, both))

  function drawFerns() {
    const { curves, fronds } = state
    for (let i = 0; i < NODES * fronds.length; i++) {
      nodeData[i * 4] = curves[i * 3]; nodeData[i * 4 + 1] = curves[i * 3 + 1]; nodeData[i * 4 + 2] = curves[i * 3 + 2]
    }
    nodeTex.needsUpdate = true
    fronds.forEach((f, i) => {
      frondLife.setXYZW(i, f.age, 0.16 + f.length * 0.0085 * (0.5 + 0.5 * f.grow), f.unroll >= 1 ? 2 : uncoiled(f), f.dir)
      const reach = frondLength(f) * 0.215
      for (let k = 0; k < pinnae; k++) {
        const s = pinS(k), u = (s - 0.17) / 0.825
        // Más largas en el tercio bajo, y en punta hacia arriba.
        const len = reach * Math.pow(Math.sin(Math.PI * (0.12 + 0.86 * Math.pow(u, 0.72))), 0.85)
        const open = pinnaOpen(f, s)
        for (let side = 0; side < 2; side++) pinSize.setXYZW((i * pinnae + k) * 2 + side, len, Math.max(0.12, reach * 0.085), open, f.age)
      }
    })
    frondLife.needsUpdate = true
    pinSize.needsUpdate = true
    // Al esporular, un resplandor recorre la fronda hacia la punta.
    fronds.forEach((f, i) => {
      if (f.shed <= 0) return
      for (let k = 0; k < 4; k++) {
        const at = (i * NODES + Math.round((0.5 + k * 0.15) * (NODES - 1))) * 3
        const g = f.shed * Math.max(0, 1 - Math.abs((1 - f.shed) * 5 - k) * 0.45) * 0.4
        if (g > 0.01) halo(curves[at], curves[at + 1], curves[at + 2], 4.5, g, g * 0.75, g * 0.25)
      }
    })
  }

  // ─── ESPORANGIOS del helecho ──────────────────────────────────────────────
  const sporangiumGeo = G.sporangiumGeometry()
  const sporangiumAt = perInstance(sporangiumGeo, 'aAt', 4, state.sporangia.length)
  const sporangiumState = perInstance(sporangiumGeo, 'aState', 3, state.sporangia.length)
  add('esporangios', sporangiumGeo, shader({ ...light, uThin: { value: 0.5 }, uGloss: { value: 0.4 } },
    S.SPORANGIUM_VERT, S.SOLID_FRAG, { vertexColors: true, ...both }))
  function drawSporangia() {
    let n = 0
    for (const s of state.sporangia) {
      if (!s.shown) continue
      sporangiumAt.setXYZW(n, s.x, s.y, s.z, 0.34)
      sporangiumState.setXYZ(n++, s.bend, s.snap, s.seed * TAU)
      if (s.snap > 0) halo(s.x, s.y, s.z, 2.6 * (1.4 - s.snap * 0.6), 0.8 * s.snap, 0.6 * s.snap, 0.2 * s.snap)
    }
    sporangiumGeo.instanceCount = n
    sporangiumAt.needsUpdate = true
    sporangiumState.needsUpdate = true
  }

  // ─── ESPOROFITOS del musgo ────────────────────────────────────────────────
  const stalkGeo = G.sporophyteGeometry()
  const stalkBase = perInstance(stalkGeo, 'aBase', 3, state.sporophytes.length, false)
  const stalkTip = perInstance(stalkGeo, 'aTip', 3, state.sporophytes.length)
  const stalkState = perInstance(stalkGeo, 'aState', 4, state.sporophytes.length)
  state.sporophytes.forEach((s, i) => stalkBase.setXYZ(i, s.x, s.y, s.z))
  stalkGeo.instanceCount = state.sporophytes.length
  add('esporofitos', stalkGeo, shader({ ...light, ...wetU, uThin: { value: 0.75 }, uGloss: { value: 0.5 } },
    S.SPOROPHYTE_VERT, S.SOLID_FRAG, both))
  function drawSporophytes() {
    state.sporophytes.forEach((s, i) => {
      stalkTip.setXYZ(i, s.tipX, s.tipY, s.tipZ)
      const ripe = s.stage === 'growing' ? Math.max(0, s.t / P.sporophyte.growSec - 0.6) / 0.4 : 1
      stalkState.setXYZW(i, ripe, s.stage === 'empty' ? 1 : s.lid, Math.min(1, 0.15 + s.grow * s.grow), s.seed)
    })
    stalkTip.needsUpdate = true
    stalkState.needsUpdate = true
  }

  // ─── GOTAS POSADAS ────────────────────────────────────────────────────────
  const poolGeo = G.poolGeometry()
  const poolState = perInstance(poolGeo, 'aPool', 4, state.pools.length)
  const pools = new THREE.InstancedMesh(poolGeo, shader(light, S.POOL_VERT, S.POOL_FRAG, veil), state.pools.length)
  pools.name = 'gotas-posadas'
  pools.frustumCulled = false
  pools.renderOrder = 3
  scene.add(pools)
  function drawPools() {
    state.pools.forEach((p, i) => {
      dummy.position.set(p.x, p.y - 0.12, p.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(Math.max(0.001, p.r))
      dummy.updateMatrix()
      pools.setMatrixAt(i, dummy.matrix)
      poolState.setXYZW(i, p.r, p.shake, i * 2.1, 0)
    })
    pools.instanceMatrix.needsUpdate = true
    poolState.needsUpdate = true
  }

  // ─── GOTAS COLGADAS, las que caen y las de la salpicadura ─────────────────
  const beadMat = shader(beadU, S.BEAD_VERT, S.BEAD_FRAG, veil)
  const TRAIL = 5
  const beads = createPointCloud(state.hanging.length + state.falling.length * TRAIL + state.droplets.length, beadMat)
  beads.mesh.name = 'gotas'
  beads.mesh.renderOrder = 5
  scene.add(beads.mesh)
  function drawBeads() {
    let n = 0
    const put = (x, y, z, r) => {
      beads.pos[n * 3] = x; beads.pos[n * 3 + 1] = y; beads.pos[n * 3 + 2] = z
      beads.size[n++] = r
    }
    for (const h of state.hanging) if (h.size > 0.05) put(h.x, h.y - h.size * 0.6, h.z, h.size)
    for (const d of state.falling) {
      if (!d.active) continue
      put(d.x, d.y, d.z, d.r)
      // La cola que se va afinando detrás de la que cae.
      for (let k = 1; k < TRAIL; k++) put(d.x, d.y - d.vy * 0.016 * k + d.r * 0.4 * k, d.z, d.r * (0.62 - k * 0.11))
    }
    for (const d of state.droplets) if (d.active) put(d.x, d.y, d.z, d.r)
    beads.mesh.geometry.setDrawRange(0, n)
    beads.commit()
  }

  // ─── MANCHAS SUAVES: sombras, resplandores y anillos ──────────────────────
  const hue = new THREE.Color()
  function softMesh(name, count, frag, extra, order) {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), shader({}, S.SOFT_VERT, frag, extra), count)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.renderOrder = order
    for (let i = 0; i < count; i++) mesh.setColorAt(i, hue.setRGB(0, 0, 0))
    mesh.count = 0
    scene.add(mesh)
    return mesh
  }
  const decal = { ...veil, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }
  const animals = [...state.slots, ...state.extras]
  const shadows = softMesh('sombras', animals.length + state.pools.length, S.SHADOW_FRAG, decal, 1)
  const halos = softMesh('halos', HALOS, S.GLOW_FRAG, glowing, 6)
  const rings = softMesh('anillos', state.splashes.length, S.RING_FRAG, { ...glowing, depthTest: false }, 6)
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)
  function stamp(mesh, x, y, z, w, h, rotation, r, g, b) {
    if (mesh.count >= mesh.instanceMatrix.count) return
    dummy.position.set(x, y, z)
    dummy.quaternion.copy(rotation)
    dummy.scale.set(w, h, 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count, dummy.matrix)
    mesh.setColorAt(mesh.count, hue.setRGB(r, g, b))
    mesh.count++
  }
  const halo = (x, y, z, size, r, g, b) => stamp(halos, x, y, z, size, size, camera.quaternion, r, g, b)
  function drawSplashes() {
    const { x, y, z } = light.uSun.value
    for (const s of state.splashes) {
      const big = s.size > 1
      const life = big ? 1.1 : 0.5
      if (s.t > life) continue
      const k = s.t / life, fade = (1 - k) * (1 - k)
      const r = s.size * (1 + k * (big ? 5.2 : 4))
      stamp(rings, s.x, s.y + 0.35, s.z, r, r, flat, (x * 0.5 + 0.25) * fade, (y * 0.5 + 0.3) * fade, (z * 0.5 + 0.25) * fade)
      if (big) halo(s.x, s.y + 1, s.z, 7 + k * 5, 0.5 * fade, 0.62 * fade, 0.4 * fade)
    }
  }
  function commitSoft() {
    for (const m of [shadows, halos, rings]) {
      m.instanceMatrix.needsUpdate = true
      m.instanceColor.needsUpdate = true
    }
  }

  // ─── FIGURAS: una jaula tenue alrededor de cada bicho con nombre; los de fondo
  // quedan sueltos. [jaula, medio ancho, medio alto, medio largo, altura del centro]
  const cages = createCages(scene, { max: state.slots.length, width: 1.1, opacity: 0.85 })
  const WRAP = {
    bears: ['ico', 1.35, 1.3, 2.05, 1.0, [0.95, 0.95, 0.75]],
    rotifers: ['frustum', 0.75, 1.25, 0.75, 1.15, [0.55, 1.0, 0.9]],
    springtails: ['octa', 0.95, 1.05, 1.75, 0.6, [0.72, 0.74, 1.0]],
    mites: ['hex', 1.7, 1.15, 1.95, 0.95, [1.0, 0.55, 0.42]],
  }

  // ─── BICHOS ───────────────────────────────────────────────────────────────
  const critterMat = (defines, stride, thin, gloss, fuzz) => shader(
    { ...light, uStride: { value: stride }, uThin: { value: thin }, uGloss: { value: gloss }, uFuzz: { value: fuzz } },
    S.CRITTER_VERT, S.CRITTER_FRAG, { vertexColors: true, defines, ...both })
  function critters(name, geo, mat, members, scale) {
    const mesh = new THREE.InstancedMesh(geo, mat, members.length)
    mesh.name = name
    mesh.frustumCulled = false
    const anim = perInstance(geo, 'aAnim', 4, members.length)
    scene.add(mesh)
    return { mesh, anim, members, scale }
  }
  const herds = {
    bears: critters('tardigrados', G.bearGeometry(), critterMat({ TUN: 1 }, 0.5, 0.55, 0.5, 0), state.bears, 0.95),
    rotifers: critters('rotiferos', G.rotiferGeometry(), critterMat({ CROWN: 1 }, 0, 0.9, 0.4, 0), state.rotifers, 0.98),
    springtails: critters('colembolos', G.springtailGeometry(), critterMat({ FURCA: 1 }, 0.55, 0.2, 0.7, 0), state.springtails, 1.0),
    mites: critters('acaros', G.miteGeometry(q), critterMat({}, 0.5, 0.25, 0.1, 1), state.mites, 1.12),
  }
  // Los bichos con nombre laten con su destello.
  const slotOf = new Map(state.slots.map((b, i) => [b, i]))
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1)
  const _ahead = new THREE.Vector3()
  const _up = new THREE.Vector3(), _q = new THREE.Quaternion(), _turn = new THREE.Quaternion()
  function drawCritters(swarm, clock) {
    cages.begin()
    for (const [kind, herd] of Object.entries(herds)) {
      herd.members.forEach((b, i) => {
        const slot = slotOf.get(b)
        const flash = slot === undefined ? 0 : swarm.flash[slot] || 0
        const { grow } = b
        let k = herd.scale * b.k * (0.92 + b.seed * 0.16) * grow * (1 + flash * 0.08)
        // El suelo bajo sus patas le da la inclinación.
        if (b.air || kind === 'rotifers') _up.copy(Y)
        else {
          const e = 1.5
          _up.set(surfaceAt(state, P, b.x - e, b.z) - surfaceAt(state, P, b.x + e, b.z), 2 * e * 1.4,
            surfaceAt(state, P, b.x, b.z - e) - surfaceAt(state, P, b.x, b.z + e)).normalize()
        }
        dummy.quaternion.setFromUnitVectors(Y, _up).multiply(_turn.setFromAxisAngle(Y, -b.heading))
        let curl = b.curl, lift = 0
        if (kind === 'bears') {
          // Se bambolea al andar, como un oso.
          dummy.quaternion.multiply(_q.setFromAxisAngle(X, Math.sin(b.gait) * 0.11 * b.moving))
          lift = -0.12 * b.curl
        } else if (kind === 'rotifers') {
          dummy.quaternion.multiply(_q.setFromAxisAngle(Z, b.pitch))
          // Nunca más alto que el agua que tiene encima.
          k *= Math.min(1, Math.max(0.45, state.pools[b.pool].r / 3.4))
          curl = b.curl
        } else if (kind === 'springtails') {
          dummy.quaternion.multiply(_q.setFromAxisAngle(Z, b.pitch))
          curl = b.air ? 1 : 0
        } else if (b.mode === 'pounce') lift = 0.5
        dummy.position.set(b.x, b.y + lift, b.z)
        dummy.scale.setScalar(Math.max(0.001, k))
        dummy.updateMatrix()
        herd.mesh.setMatrixAt(i, dummy.matrix)
        herd.anim.setXYZW(i, kind === 'rotifers' ? b.spin : b.gait, b.moving, curl, flash)

        if (slot !== undefined && grow > 0) {
          const [cage, across, high, long, rise, color] = WRAP[kind]
          // Hecho bolita, la figura se encoge con él.
          const s = k * (kind === 'bears' ? 1 - 0.3 * b.curl : 1)
          _ahead.set(1, 0, 0).applyQuaternion(dummy.quaternion)
          if (kind === 'rotifers') _ahead.set(1, 0, 0)
          cages.put(cage, {
            x: b.x + _up.x * rise * s, y: b.y + lift + _up.y * rise * s, z: b.z + _up.z * rise * s,
            fx: _ahead.x, fy: _ahead.y, fz: _ahead.z, across: across * s, high: high * s, long: long * s,
            spin: kind === 'rotifers' ? b.spin * 0.1 : 0,
          }, color, (0.75 + flash * 0.6) * (0.55 + 0.45 * state.sun))
        }
        if (kind !== 'rotifers') {
          const floor = b.air ? surfaceAt(state, P, b.x, b.z) : b.y
          const near = Math.max(0, 1 - (b.y - floor) / 9)
          _q.setFromUnitVectors(Z, _up)
          stamp(shadows, b.x, floor + 0.12, b.z, 1.9 * k, 1.4 * k, _q, 0.6 * near, 0, 0)
        }
        if (flash > 0.02) halo(b.x, b.y + 0.8, b.z, 2.8 * k, 0.30 * flash, 0.36 * flash, 0.16 * flash)
      })
      herd.mesh.instanceMatrix.needsUpdate = true
      herd.anim.needsUpdate = true
    }
    cages.commit()
    for (const p of state.pools) stamp(shadows, p.x + p.r * 0.25, p.y + 0.12, p.z + p.r * 0.3, p.r * 1.35, p.r * 1.3, flat, 0.55, 0, 0)
  }

  // ─── ESPORAS y polvo en la luz ────────────────────────────────────────────
  const dots = createDraw(rc)
  dots.uniforms.uAperture.value = 0
  const MOTES = 170
  const spores = createPointCloud(state.spores.length, dots.pointMaterial)
  const motes = createPointCloud(MOTES, dots.pointMaterial)
  spores.mesh.name = 'esporas'
  for (const c of [spores, motes]) { c.mesh.renderOrder = 7; scene.add(c.mesh) }
  function setPoint(cloud, i, x, y, z, r, g, b, s) {
    const j = i * 3
    cloud.pos[j] = x; cloud.pos[j + 1] = y; cloud.pos[j + 2] = z
    cloud.col[j] = r; cloud.col[j + 1] = g; cloud.col[j + 2] = b
    cloud.size[i] = s
  }
  function drawDots(clock) {
    const { x: sx, y: sy, z: sz } = light.uSun.value
    let n = 0
    for (const s of state.spores) {
      if (!s.active) continue
      const k = Math.min(1, (P.spores.lifeSec - s.t) / 4) * (0.55 + 0.45 * Math.max(sx, sy))
      // Doradas las del helecho, verdosas las del musgo.
      if (s.kind === 2) {
        // La esporada del helecho brilla al salir y se va apagando.
        const g = k * (0.75 + 0.6 * Math.exp(-s.t * 0.5))
        setPoint(spores, n++, s.x, s.y, s.z, 1.0 * g, 0.80 * g, 0.34 * g, 0.21)
      } else if (s.kind) setPoint(spores, n++, s.x, s.y, s.z, 1.0 * k, 0.76 * k, 0.26 * k, 0.19)
      else setPoint(spores, n++, s.x, s.y, s.z, 0.80 * k, 0.95 * k, 0.42 * k, 0.15)
    }
    spores.mesh.geometry.setDrawRange(0, n)
    for (let i = 0; i < MOTES; i++) {
      const x = (jitter(i, 31) - 0.5) * 62 + Math.sin(clock * 0.15 + i) * 2.4
      const y = 1 + ((jitter(i, 32) * 30 + clock * (0.1 + jitter(i, 33) * 0.25)) % 30)
      const z = 14 - jitter(i, 34) * 34
      const k = (0.18 + 0.3 * Math.max(0, Math.sin(clock * 0.7 + i * 3))) * (1 - state.air * 0.5)
      setPoint(motes, i, x, y, z, sx * k, sy * k, sz * k, 0.05 + jitter(i, 35) * 0.07)
    }
    spores.commit(); motes.commit()
  }

  // ─── RAYOS DE SOL ─────────────────────────────────────────────────────────
  const rayU = { ...light, uPower: { value: 0 } }
  {
    const geo = new THREE.PlaneGeometry(1, 1)
    const seed = perInstance(geo, 'aSeed', 1, RAYS, false)
    const rays = new THREE.InstancedMesh(geo, shader(rayU, S.RAY_VERT, S.RAY_FRAG, { ...glowing, ...both }), RAYS)
    const across = new THREE.Vector3().crossVectors(SUN_DIR, Z).normalize()
    const out = new THREE.Vector3().crossVectors(across, SUN_DIR)
    const m = new THREE.Matrix4(), at = new THREE.Vector3()
    for (let i = 0; i < RAYS; i++) {
      seed.setX(i, jitter(i, 71))
      // Cada rayo toca el suelo en un punto y sube hacia el sol.
      at.set(-24 + i * 8 + jitter(i, 72) * 4, 0, -14 + jitter(i, 73) * 18).addScaledVector(SUN_DIR, 30)
      m.makeBasis(across, SUN_DIR, out).scale(new THREE.Vector3(4 + jitter(i, 74) * 6, 74, 1)).setPosition(at)
      rays.setMatrixAt(i, m)
    }
    rays.name = 'rayos'
    rays.frustumCulled = false
    rays.renderOrder = 8
    scene.add(rays)
  }

  // ─── LLUVIA ───────────────────────────────────────────────────────────────
  const DROPS = 420
  const rain = createLineBuffer(DROPS, new THREE.LineBasicMaterial({ vertexColors: true, ...glowing }))
  rain.mesh.name = 'lluvia'
  rain.mesh.visible = false
  rain.mesh.renderOrder = 7
  scene.add(rain.mesh)
  let fall = 0, wetness01 = 0
  const head = [0, 0, 0], tail = [0, 0, 0]
  function drawRain(step, amount) {
    wetness01 += (amount - wetness01) * (1 - Math.exp(-1.2 * step))
    rain.mesh.visible = wetness01 > 0.1
    if (!rain.mesh.visible) return
    fall += step * 46
    const { x, y, z } = light.uSky.value
    head[0] = x * 1.5 + 0.10; head[1] = y * 1.5 + 0.10; head[2] = z * 1.5 + 0.10
    rain.begin()
    const n = DROPS * Math.min(1, 0.15 + wetness01 * 0.85)
    for (let i = 0; i < n; i++) {
      const px = (jitter(i, 61) - 0.5) * 84, pz = 16 - jitter(i, 62) * 52
      const py = 46 - ((jitter(i, 63) * 54 + fall * (0.8 + jitter(i, 64) * 0.5)) % 54)
      const long = 1.4 + 2.4 * wetness01
      rain.push(px, py, pz, px + 0.12, py + long, pz, head, tail)
    }
    rain.commit()
  }

  // ─── LA LUZ según la hora y el clima ──────────────────────────────────────
  const goal = new THREE.Vector3()
  const MOON = [0.50, 0.80, 0.92]
  let settled = false
  function updateLight(step, eco, clock) {
    const sky = P.weathers[eco.weather] ?? P.weathers['rocío']
    const day = Math.min(1, sunOf(eco) * 2.4)
    const gain = eco.gain ?? 1
    // El primer cuadro entra directo con su luz; después todo cambia de a poco.
    const ease = settled ? 1 - Math.exp(-0.9 * step) : 1
    settled = true
    const warm = eco.light ?? [1, 1, 1]
    const mix = (i, power) => (MOON[i] * 0.85 * (1 - day) + sky.sun[i] * warm[i] * day) * power * gain
    const power = 0.45 + 0.55 * sky.power
    light.uSun.value.lerp(goal.set(mix(0, power), mix(1, power), mix(2, power)), ease)
    const dim = 0.92 + 0.08 * day
    light.uSky.value.lerp(goal.set(sky.sky[0] * dim * (0.72 + 0.28 * day), sky.sky[1] * dim, sky.sky[2] * (dim + 0.22 * (1 - day))), ease)
    const s = light.uSun.value, a = light.uSky.value
    light.uMist.value.set(s.x * 0.24 + a.x * 0.5, s.y * 0.26 + a.y * 0.5, s.z * 0.24 + a.z * 0.5)
    light.uMistK.value += (Math.min(1, sky.mist * 0.8 + (eco.fog ?? 0) * 0.3) - light.uMistK.value) * ease
    light.uT.value = clock
    // Los rayos se dibujan mejor con sol y algo de bruma.
    rayU.uPower.value += (day * sky.power * (0.07 + 0.16 * sky.mist) - rayU.uPower.value) * ease
    shootU.uWind.value = Math.min(1, eco.wind ?? 0)
    beadU.uDew.value += (Math.max(0, (state.air - 0.25) / 0.6) - beadU.uDew.value) * ease
  }
  function uploadWet() {
    const { open, water, front } = state.wet
    for (let i = 0; i < open.length; i++) {
      wetData[i * 4] = open[i] * 255
      wetData[i * 4 + 1] = Math.min(1, Math.max(0, water[i] - 0.45) * 0.9) * 255
      wetData[i * 4 + 2] = Math.min(1, front[i] * 1.4) * 255
      wetData[i * 4 + 3] = 255
    }
    wetTex.needsUpdate = true
  }

  // ─── Encuadre por formato: en vertical la cámara se aleja ─────────────────
  stage.setResizeHook((m) => {
    dots.uniforms.uProj.value = m.proj
    beadU.uProj.value = m.proj
    cages.setResolution(m.w * m.dpr, m.h * m.dpr)
    const next = portraitOrbit(baseOrbit, camera.aspect)
    const k = next / fitted
    fitted = next
    controls.maxDistance = Math.max(P.stage.orbit.maxDist, next * 1.5)
    // Se escala la distancia actual, así se respeta el zoom de quien mira.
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
      camera.updateMatrixWorld()
      for (let i = 0; i < state.slots.length; i++) {
        const p = slotPosition(state, i, _slot)
        _proj.set(p.x, p.y + 0.8, p.z).project(camera)
        if (_proj.z > 1) continue
        const [sx, sy] = lensNDC(_proj.x, _proj.y, rc.fisheye)
        const d = Math.hypot(sx - ptrX, sy - ptrY)
        if (d < bestD) { bestD = d; best = i; labelX = sx; labelY = sy }
      }
    }
    if (best >= 0 && agentNames[best]) {
      const { w, h, ox, oy } = stage.metrics
      stage.labelEl.style.left = ox + (labelX * 0.5 + 0.5) * w + 'px'
      stage.labelEl.style.top = oy + (-labelY * 0.5 + 0.5) * h - 18 + 'px'
      stage.labelEl.textContent = agentNames[best]
      stage.labelEl.style.opacity = '1'
    } else {
      stage.labelEl.style.opacity = '0'
    }
  }

  // La vista se mece de lado a lado, con los helechos siempre al fondo.
  let swayed = 0
  function sway(clock) {
    controls.autoRotate = false
    const next = Math.sin(clock * 0.09) * P.view.sway
    camera.position.sub(controls.target).applyAxisAngle(Y, next - swayed).add(controls.target)
    swayed = next
  }

  let clock = 0
  function update(swarm, dt, eco) {
    const step = dt || 0.016
    clock += step
    const events = stepMoss(state, P, step, eco, q)
    eco.seasonLabel = ageOf(P, eco.seasonT).label

    updateLight(step, eco, clock)
    uploadWet()
    shadows.count = halos.count = rings.count = 0
    drawFerns()
    drawSporangia()
    drawSporophytes()
    drawSprouts()
    drawPools()
    drawBeads()
    drawSplashes()
    drawCritters(swarm, clock)
    drawDots(clock)
    drawRain(step, eco.rain ?? 0)
    commitSoft()

    updateLabel()
    sway(clock)
    stage.render(step)
    return events
  }

  // AGITAR: cae el rocío.
  function scare(strength = 1) {
    scareMoss(state, P, strength, q)
  }

  function dispose() {
    stage.dispose()
    wetTex.dispose()
    nodeTex.dispose()
  }

  // El registro cuenta lo que cada uno está haciendo en ese momento.
  const lexicon = liveLexicon({
    wet: () => wetness(state),
    mood: (who) => {
      const i = agentNames.indexOf(who)
      return i >= 0 ? slotMood(state, i) : slotClassHas(who) ? moodOfType(state, who) : undefined
    },
  })

  return {
    update, scare, setPointer, lexicon,
    flash: stage.flash, resize: stage.resize, dispose,
    camera, controls,
  }
}

const TYPES = new Set(Array.from({ length: 18 }, (_, i) => slotClass(i)))
const slotClassHas = (type) => TYPES.has(type)
