import * as THREE from 'three'
import { noise2 } from '../../render/noise.js'
import { bodyOf, FORMS } from '../../sim/flush.js'
import { chance } from '../../sim/glowcap.js'
import { shootGeometry } from '../moss/geometry.js'
import * as S from './shaders.js'

// El BOSQUE donde vive el tronco de Micelio: fondo, isla de tierra, hojas, musgo y las
// tropas de hongos, que son la fuente de luz. La escena principal pone la madera y la red.

const TAU = Math.PI * 2
const KIND = Object.fromEntries(Object.keys(FORMS).map((f, i) => [f, i]))
/** Las que alumbran, y de qué color. */
const LIGHT = { campana: [0.16, 1.0, 0.56], linterna: [1.0, 0.46, 0.10] }
const GLOWCAP = [0.35, 1.0, 0.62]
const NET = 160

const attr = (list, n) => new THREE.Float32BufferAttribute(list, n)

/** Pie, sombrero y láminas en coordenadas (ángulo, avance): el shader les da la forma. */
export function shroomGeometry() {
  const pos = [], part = [], index = []
  const sheet = (kind, sides, steps, fin = 0) => {
    const first = pos.length / 3
    for (let j = 0; j <= steps; j++) for (let i = 0; i <= sides; i++) {
      pos.push((i / sides) * TAU, j / steps, 0)
      part.push(kind, fin ? i % 2 : 0, 0)
    }
    for (let j = 0; j < steps; j++) for (let i = 0; i < sides; i++) {
      const a = first + j * (sides + 1) + i, b = a + sides + 1
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  sheet(0, 9, 8)
  sheet(1, 44, 12)
  sheet(2, 64, 4, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', attr(pos, 3))
  geo.setAttribute('aPart', attr(part, 3))
  geo.setIndex(index)
  return geo
}

/** Isla: la cara de arriba, el borde irregular y el terrón que cuelga hasta la punta. */
export function islandGeometry(R) {
  const SIDES = 180, TOP = 46, DOWN = 22
  const pos = [], cut = [], index = []
  const edge = (a) => R * (1.17 + 0.10 * (noise2(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2) - 0.5) + 0.03 * Math.sin(a * 9))
  for (let j = 0; j <= TOP + DOWN; j++) for (let i = 0; i <= SIDES; i++) {
    const a = ((i % SIDES) / SIDES) * TAU, E = edge(a)
    let r, y
    if (j <= TOP) {
      const k = j / TOP
      r = E * k
      y = -0.7 + noise2(Math.cos(a) * r * 0.09 + 40, Math.sin(a) * r * 0.09) * 0.6 - 2.4 * k ** 14
    } else {
      const k = (j - TOP) / DOWN
      const lump = 1 + 0.16 * (noise2(Math.cos(a) * 4 + 9, k * 5 + Math.sin(a) * 4) - 0.5)
      r = E * (1 - k ** 2.2) ** 0.8 * lump
      y = -2.6 - k * 40 * (0.8 + 0.5 * noise2(Math.cos(a) * 3, Math.sin(a) * 3 + 2))
    }
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r)
    cut.push(j <= TOP - 1 ? 0 : 1)
  }
  for (let j = 0; j < TOP + DOWN; j++) for (let i = 0; i < SIDES; i++) {
    const a = j * (SIDES + 1) + i, b = a + SIDES + 1
    index.push(a, a + 1, b, a + 1, b + 1, b)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', attr(pos, 3))
  geo.setAttribute('aCut', attr(cut, 1))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

export function createForest(scene, sim, cfg) {
  const R = cfg.world.radius, cc = cfg.fungus
  const { shape, net, flush } = sim
  const span = R * 1.3

  // ─── Lo que comparten todos los materiales ────────────────────────────────
  const netData = new Uint8Array(NET * NET * 4), level = new Float32Array(NET * NET * 2), goal = new Float32Array(NET * NET * 2)
  const netTex = new THREE.DataTexture(netData, NET, NET)
  netTex.magFilter = netTex.minFilter = THREE.LinearFilter
  const lamps = Array.from({ length: S.LAMPS }, () => new THREE.Vector4(0, -999, 0, 0))
  const lampC = Array.from({ length: S.LAMPS }, () => new THREE.Vector3())
  const light = {
    uT: { value: 0 }, uMistK: { value: 0.4 }, uFox: { value: 1 }, uSpan: { value: span },
    uMoonDir: { value: new THREE.Vector3(-0.55, 0.50, -0.67).normalize() },
    uMoon: { value: new THREE.Vector3() }, uSky: { value: new THREE.Vector3() }, uMist: { value: new THREE.Vector3() },
    uLamp: { value: lamps }, uLampC: { value: lampC }, uNet: { value: netTex },
  }
  const material = (vertexShader, fragmentShader, extra = {}) =>
    new THREE.ShaderMaterial({ uniforms: light, vertexShader, fragmentShader, side: THREE.DoubleSide, ...extra })
  const wood = material(S.WOOD_VERT, S.WOOD_FRAG, { vertexColors: true })
  const oyster = material(S.OYSTER_VERT, S.OYSTER_FRAG, { vertexColors: true })
  function add(name, geo, mat, order = 0) {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.renderOrder = order
    scene.add(mesh)
    return mesh
  }
  const perInstance = (geo, name, size, count) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
    geo.setAttribute(name, a)
    return a
  }

  add('fondo', new THREE.SphereGeometry(700, 40, 24), material(S.BACKDROP_VERT, S.BACKDROP_FRAG, { side: THREE.BackSide, depthWrite: false }), -10)
  add('isla', islandGeometry(R), material(S.SOIL_VERT, S.SOIL_FRAG))

  // ─── Hojas caídas ─────────────────────────────────────────────────────────
  {
    const flat = new THREE.PlaneGeometry(2, 2, 4, 6), geo = new THREE.InstancedBufferGeometry()
    geo.setAttribute('position', flat.attributes.position)
    geo.setIndex(flat.index)
    const at = perInstance(geo, 'aAt', 4, cc.litter), look = perInstance(geo, 'aLook', 4, cc.litter)
    let n = 0
    for (let k = 0; k < cc.litter * 4 && n < cc.litter; k++) {
      const a = chance(k, 1) * TAU, r = Math.sqrt(chance(k, 2)) * R * 1.13
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      // En montones, no parejas; y nunca encima del tronco.
      if (noise2(x * 0.06 + 9, z * 0.06) < 0.28 + chance(k, 3) * 0.3) continue
      if (shape.surfaceY(x / R, z / R) > 0) continue
      at.setXYZW(n, x, -0.35 + chance(k, 4) * 0.9, z, chance(k, 5) * TAU)
      look.setXYZW(n++, 1.4 + chance(k, 6) * 1.9, 0.15 + chance(k, 7) * 0.55, (chance(k, 8) - 0.5) * 0.9, chance(k, 9))
    }
    geo.instanceCount = n
    add('hojas', geo, material(S.LEAF_VERT, S.LEAF_FRAG))
  }

  // ─── Musgo en el lomo ─────────────────────────────────────────────────────
  {
    const geo = shootGeometry(9), max = cc.tufts
    const at = perInstance(geo, 'aAt', 4, max), up = perInstance(geo, 'aUp', 4, max)
    let n = 0
    for (let k = 0; k < max * 6 && n < max; k++) {
      const u = (chance(k, 11) * 2 - 1) * shape.halfLen, lr = shape.logRAt(u), v = (chance(k, 12) * 2 - 1) * lr * 0.9
      const [x, z] = shape.uvToWorld(u, v)
      // El mismo ruido que pinta el musgo en la madera no está aquí: cojines propios.
      if (noise2(u * 6 + 20, v * 13 + 9) < 0.56 + chance(k, 13) * 0.1) continue
      const s = v / lr, h = Math.sqrt(1 - s * s)
      at.setXYZW(n, x * R, shape.surfaceY(x, z) - 0.15, z * R, 0.7 + chance(k, 14) * 0.9)
      up.setXYZW(n++, shape.perpX(u) * s, h, shape.perpZ(u) * s, chance(k, 15))
    }
    geo.instanceCount = n
    add('musgo', geo, material(S.TUFT_VERT, S.TUFT_FRAG))
  }

  // ─── Hongos ───────────────────────────────────────────────────────────────
  const most = Math.ceil(flush.troops.length / 4) * Object.values(FORMS).reduce((a, f) => a + f.count[1], 0)
  const caps = shroomGeometry()
  const at = {
    root: perInstance(caps, 'aRoot', 3, most), up: perInstance(caps, 'aUp', 3, most),
    form: perInstance(caps, 'aForm', 4, most), look: perInstance(caps, 'aLook', 4, most), life: perInstance(caps, 'aLife', 3, most),
  }
  for (const a of Object.values(at)) a.setUsage(THREE.DynamicDrawUsage)
  add('hongos', caps, material(S.SHROOM_VERT, S.SHROOM_FRAG), 1)
  const ripe = []        // sombreros abiertos, de donde caen las esporas

  function drawShrooms() {
    let n = 0, lit = 1
    ripe.length = 0
    for (const t of flush.troops) {
      const build = FORMS[t.form].build, glow = LIGHT[t.form]
      let best = 0, bx = 0, by = 0, bz = 0
      for (const m of t.members) {
        const b = bodyOf(t, m, cc.flush), s = m.size
        at.root.setXYZ(n, m.x, m.y, m.z)
        at.up.setXYZ(n, ...m.up)
        at.form.setXYZW(n, build[0] * s, build[1] * s, build[2] * s, build[3] * s)
        at.look.setXYZW(n, m.seed, m.turn, m.lean, KIND[t.form])
        at.life.setXYZ(n++, b.grow, b.open, b.wilt)
        const on = b.open * (1 - b.wilt), top = m.y + build[0] * s * b.grow
        if (on > 0.8) ripe.push([m.x, top, m.z])
        best = Math.max(best, on)
        bx += m.x; by += top; bz += m.z
      }
      if (!glow || lit >= S.LAMPS) continue
      const c = Math.max(1, t.members.length)
      lamps[lit].set(bx / c, by / c + 1, bz / c, t.members.length ? best * 1.5 : 0)
      lampC[lit++].set(...glow)
    }
    caps.instanceCount = n
    for (const a of Object.values(at)) a.needsUpdate = true
  }

  // ─── Halos en el aire húmedo ──────────────────────────────────────────────
  const haloGeo = new THREE.BufferGeometry()
  const haloP = attr(new Array(S.LAMPS * 3).fill(0), 3), haloT = attr(new Array(S.LAMPS * 4).fill(0), 4)
  haloGeo.setAttribute('position', haloP)
  haloGeo.setAttribute('aTint', haloT)
  const proj = { value: 1000 }
  const halos = new THREE.Points(haloGeo, new THREE.ShaderMaterial({
    uniforms: { uProj: proj }, vertexShader: S.HALO_VERT, fragmentShader: S.HALO_FRAG,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }))
  halos.frustumCulled = false
  halos.renderOrder = 8
  scene.add(halos)
  function drawHalos() {
    lamps.forEach((l, i) => {
      const k = l.w * (0.055 + 0.07 * light.uMistK.value) * light.uFox.value, c = lampC[i]
      haloP.setXYZ(i, l.x, l.y, l.z)
      haloT.setXYZW(i, c.x * k, c.y * k, c.z * k, 26)
    })
    haloP.needsUpdate = haloT.needsUpdate = true
  }

  // ─── La red, como textura: dos canales, uno por colonia ───────────────────
  let wait = 0
  function drawNet(dt) {
    wait -= dt
    if (wait > 0) return
    const first = wait === 0 || wait < -10
    wait = 0.25
    goal.fill(0)
    for (const n of net.nodes) {
      if (!n.alive) continue
      const i = Math.round((n.x * R / (2 * span) + 0.5) * NET - 0.5), j = Math.round((n.z * R / (2 * span) + 0.5) * NET - 0.5)
      if (i < 1 || j < 1 || i > NET - 2 || j > NET - 2) continue
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) goal[((j + q) * NET + i + p) * 2 + n.colony] += p || q ? 0.09 : 0.3
    }
    for (let i = 0; i < NET * NET; i++) for (let c = 0; c < 2; c++) {
      const k = i * 2 + c, to = Math.min(1, goal[k])
      level[k] += (to - level[k]) * (first ? 1 : 0.14)
      netData[i * 4 + c] = level[k] * 255
    }
    netTex.needsUpdate = true
  }

  const NIGHT = { moon: [0.30, 0.42, 0.66], sky: [0.050, 0.085, 0.115], mist: [0.050, 0.115, 0.120] }
  const DAY = { moon: [0.92, 0.74, 0.46], sky: [0.115, 0.150, 0.130], mist: [0.150, 0.190, 0.130] }
  const blend = (u, a, b, k) => u.value.set(...a.map((v, i) => v + (b[i] - v) * k))

  /** @param {object} s  { clock, day 0..1, mist 0..1, foxfire, crown: [x,y,z], crownLight } */
  function update(dt, s) {
    light.uT.value = s.clock
    light.uMistK.value = s.mist
    light.uFox.value = s.foxfire
    blend(light.uMoon, NIGHT.moon, DAY.moon, s.day)
    blend(light.uSky, NIGHT.sky, DAY.sky, s.day)
    blend(light.uMist, NIGHT.mist, DAY.mist, s.day)
    lamps[0].set(s.crown[0], s.crown[1], s.crown[2], s.crownLight)
    lampC[0].set(...GLOWCAP)
    drawShrooms()
    drawHalos()
    drawNet(dt)
  }

  return { wood, oyster, ripe, update, setProj: (v) => { proj.value = v } }
}
