import * as THREE from 'three'
import { createStage } from '../render/stage.js'
import { portraitOrbit } from '../render/stageOptions.js'
import { lensNDC } from '../render/lens.js'
import { createDraw, createPointCloud, createLineBuffer } from '../render/engine/points.js'
import { createHive, stepHive, scareHive, slotPosition, ageOf } from '../sim/hiveField.js'
import { CELL, larvaSize } from '../sim/comb.js'
import { dancePose } from '../sim/waggle.js'
import { CONFIG as P, CELL_CODE, slotClass } from './hive/definition.js'

// MUNDO COLMENA — un panal vertical a contraluz. La protagonista es la reina con
// su corte; lo que se mueve al centro es la danza en ocho. Todo estado y todo
// suceso salen de sim/ (puro y testeado); este archivo solo los dibuja.

const TAU = Math.PI * 2
const HALOS = 220

/** Ruido determinista en 0..1 a partir de un índice. */
const jitter = (i, k = 0) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ─── La luz de afuera: la comparten el fondo y el panal ────────────────────
const BACK_GLSL = `
  uniform float uT, uPower, uRain;
  uniform vec3 uBack;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float backAt(vec2 p){
    vec2 d = (p - vec2(0.0, 2.0)) / vec2(31.0, 25.0);
    float g = exp(-dot(d, d) * 1.2);
    // Sombras de hojas de afuera que se mecen despacio.
    g *= 0.88 + 0.12 * sin(p.x * 0.23 + uT * 0.31) * sin(p.y * 0.19 - uT * 0.23);
    // Con lluvia, el agua corre por delante de la luz.
    float lane = hash(vec2(floor(p.x * 0.9), 7.0));
    float drop = smoothstep(0.82, 1.0, fract(p.y * 0.075 + uT * (0.6 + lane * 0.6) + lane * 9.0));
    g *= 1.0 - uRain * drop * 0.6;
    return g * uPower;
  }`

const COMB_GLSL = `
  uniform vec4 uAlarm; uniform vec3 uFloor;
  // La onda de alarma: un anillo que recorre la cera.
  vec3 alarmRing(vec2 p){
    float d = distance(p, uAlarm.xy) - uAlarm.z;
    return vec3(1.0, 0.45, 0.12) * exp(-d * d * 0.16) * uAlarm.w;
  }
  // Bajo quien baila la cera se oscurece, para que la figura se lea.
  float floorShade(vec2 p){
    vec2 d = p - uFloor.xy;
    return 1.0 - uFloor.z * 0.74 * exp(-dot(d, d) * 0.018);
  }`

const BACKDROP_VERT = `
  varying vec2 vP;
  void main(){
    vec4 world = modelMatrix * vec4(position, 1.0);
    vP = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
const BACKDROP_FRAG = `
  varying vec2 vP;
  ${BACK_GLSL}
  void main(){
    float g = backAt(vP * 0.82);
    vec3 col = uBack * (0.018 + g * 0.72) + vec3(0.25, 0.16, 0.04) * g * g;
    gl_FragColor = vec4(col, 1.0);
  }`

const WALL_VERT = `
  attribute float aDepth;
  varying vec2 vP; varying float vDepth; varying vec3 vN;
  void main(){
    vec4 local = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
    #endif
    vec4 world = modelMatrix * local;
    vP = world.xy; vDepth = aDepth; vN = normal;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
const WALL_FRAG = `
  varying vec2 vP; varying float vDepth; varying vec3 vN;
  ${BACK_GLSL}
  ${COMB_GLSL}
  void main(){
    float light = backAt(vP);
    // La cera vieja del centro es más oscura que la nueva de los bordes.
    float age = smoothstep(4.0, 22.0, length(vP - vec2(0.0, 2.0)));
    vec3 wax = mix(vec3(0.62, 0.34, 0.07), vec3(0.92, 0.66, 0.24), age);
    wax *= 0.86 + 0.28 * noise(vP * 1.7);
    float side = max(0.0, dot(vN, normalize(vec3(-0.35, 0.6, 0.72))));
    vec3 col = wax * mix(vec3(1.0), uBack, 0.4) * (0.16 + 0.78 * light);
    col *= mix(1.0, 0.45 + 0.8 * side, step(vN.z, 0.5)) * (1.0 - vDepth * 0.6);
    col *= floorShade(vP);
    col += alarmRing(vP);
    gl_FragColor = vec4(col, 1.0);
  }`

const CELL_VERT = `
  attribute vec4 aCell;
  uniform float uRadius;
  varying vec2 vL; varying vec2 vP; varying vec4 vCell;
  void main(){
    vec4 local = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
    #endif
    vec4 world = modelMatrix * local;
    vL = position.xy / uRadius; vP = world.xy; vCell = aCell;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
const CELL_FRAG = `
  varying vec2 vL; varying vec2 vP; varying vec4 vCell;
  ${BACK_GLSL}
  ${COMB_GLSL}
  void main(){
    float kind = floor(vCell.x + 0.5);
    float level = vCell.y, seed = vCell.z, glow = vCell.w;
    float r = length(vL);
    float light = backAt(vP);
    vec3 tint = mix(vec3(1.0), uBack, 0.35);
    // Celda vacía: un pozo de cera por el que se cuela algo de luz.
    float well = smoothstep(0.05, 1.05, length(vL - vec2(0.0, -0.22)));
    vec3 col = vec3(0.30, 0.135, 0.028) * tint * (0.14 + 0.95 * light) * (0.35 + 0.8 * well);

    if (kind == 1.0) {
      // Huevo: un granito de arroz parado en el fondo.
      vec2 a = vec2(-0.10, -0.24), b = vec2(0.14, 0.30);
      float h = clamp(dot(vL - a, b - a) / dot(b - a, b - a), 0.0, 1.0);
      float d = length(vL - a - (b - a) * h) - 0.10;
      col = mix(col, vec3(1.0, 0.95, 0.82) * (0.6 + 0.4 * light), smoothstep(0.04, -0.03, d));
    } else if (kind == 2.0) {
      // Larva: una C blanca y anillada que va engordando.
      // level ya trae el tamaño: recién nacida es una coma en un charco de jalea.
      float grow = level;
      col = mix(col, vec3(0.95, 0.86, 0.62) * (0.35 + 0.35 * light), 0.75 * smoothstep(0.62, 0.30, r));
      float turn = seed * 6.2831;
      vec2 c = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vL;
      float ang = atan(c.y, c.x);
      float rad = 0.05 + 0.42 * grow, thick = 0.035 + 0.155 * grow;
      float d = abs(length(c) - rad) - thick;
      d = max(d, (0.6 - abs(ang)) * rad);
      vec3 milk = vec3(1.0, 0.91, 0.68) * (0.55 + 0.45 * light) * (0.91 + 0.09 * sin(ang * 11.0));
      col = mix(col, milk, smoothstep(0.05, -0.03, d));
    } else if (kind == 3.0) {
      // Cría sellada: opérculo abombado y mate, que no deja pasar la luz.
      vec3 n = normalize(vec3(vL * 0.85, sqrt(max(0.05, 1.0 - r * r * 0.8))));
      float lit = max(0.0, dot(n, normalize(vec3(-0.35, 0.55, 0.75))));
      float grain = noise(vL * 6.0 + seed * 31.0);
      col = vec3(0.56, 0.30, 0.085) * tint * (0.25 + 0.6 * lit) * (0.82 + 0.36 * grain) * (0.55 + 0.55 * light);
    } else if (kind == 4.0) {
      // Polen: grumos del color de cada flor.
      float g = noise(vL * 5.0 + seed * 17.0);
      float pick = fract(seed * 7.31);
      vec3 pollen = pick < 0.35 ? vec3(0.98, 0.72, 0.06) : pick < 0.62 ? vec3(0.94, 0.38, 0.03)
                  : pick < 0.82 ? vec3(0.62, 0.56, 0.07) : vec3(0.70, 0.20, 0.05);
      float fill = 0.42 + 0.56 * level;
      float m = smoothstep(fill, fill - 0.12, r + (g - 0.5) * 0.3);
      col = mix(col, pollen * (0.35 + 0.8 * g) * (0.42 + 0.55 * light), m);
    } else if (kind == 5.0) {
      // Néctar: líquido delgado, más lleno cuanto más se junta.
      float fill = 0.34 + 0.62 * level;
      float edge = fill + 0.035 * sin(atan(vL.y, vL.x) * 3.0 + uT * 1.6 + seed * 9.0);
      float m = smoothstep(edge, edge - 0.08, r);
      vec3 syrup = vec3(0.92, 0.55, 0.05) * (0.2 + 0.85 * light) * (0.85 - 0.25 * vL.y);
      col = mix(col, syrup, m * 0.9);
      col += vec3(1.0, 0.95, 0.8) * m * smoothstep(0.17, 0.03, length(vL - vec2(-0.3, 0.32) * fill)) * 0.6;
    } else if (kind == 6.0) {
      // Miel: oro traslúcido.
      float core = smoothstep(1.15, 0.0, length(vL - vec2(0.0, -0.2)));
      col = mix(vec3(0.62, 0.22, 0.01), vec3(1.0, 0.70, 0.11), core) * (0.18 + 0.9 * light);
      col += vec3(1.0, 0.95, 0.75) * smoothstep(0.2, 0.04, length(vL - vec2(-0.34, 0.38))) * 0.45;
    } else if (kind == 7.0) {
      // Miel sellada: tapa de cera clara y grumosa.
      float bump = noise(vL * 3.6 + seed * 13.0);
      col = vec3(0.90, 0.64, 0.26) * tint * (0.2 + 0.72 * light) * (0.74 + 0.4 * bump);
      col *= 1.0 - 0.3 * smoothstep(0.55, 1.0, r);
    } else if (glow > 0.0) {
      // Recién desocupada: quedan los bordes de la tapa rota.
      float shard = smoothstep(0.45, 0.8, r) * step(0.45, noise(vL * 6.0 + seed * 5.0));
      col = mix(col, vec3(0.85, 0.55, 0.18), shard * glow);
    }

    // Destello al sellarse o al nacer.
    col += vec3(1.0, 0.85, 0.5) * glow * glow * (0.3 + 0.7 * smoothstep(1.0, 0.1, r)) * 0.7;
    col *= floorShade(vP);
    col += alarmRing(vP) * 0.75;
    gl_FragColor = vec4(col, 1.0);
  }`

const BEE_VERT = `
  attribute vec2 aLeg; attribute vec4 aAnim;
  uniform float uT;
  varying vec3 vC; varying vec3 vN; varying vec3 vPos;
  void main(){
    vec3 p = position;
    // aAnim: fase de la marcha, cuánto camina, cuánto zumban las alas, temblor.
    p.x += sin(aAnim.x + aLeg.y) * aLeg.x * 0.3 * aAnim.y;
    p.z += max(0.0, cos(aAnim.x + aLeg.y)) * aLeg.x * 0.18 * aAnim.y;
    p.y += sin(uT * 61.0 + aAnim.x * 3.0) * 0.07 * aAnim.w;
    p.x += sin(uT * 47.0 + aAnim.x * 5.0) * 0.05 * aAnim.w;
    vC = color;
    vec3 n = normal;
    vec4 local = vec4(p, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vC *= instanceColor;
    #endif
    vec4 world = modelMatrix * local;
    vPos = world.xyz;
    vN = mat3(modelMatrix) * n;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
const BEE_FRAG = `
  uniform vec3 uBack; uniform float uPower;
  varying vec3 vC; varying vec3 vN; varying vec3 vPos;
  void main(){
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vPos);
    float key = max(0.0, dot(n, normalize(vec3(-0.35, 0.55, 0.75))));
    float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.4);
    vec3 col = vC * (0.3 + 0.85 * key);
    // El contraluz dibuja el filo de cada cuerpo.
    col += uBack * rim * (0.18 + 0.55 * uPower);
    gl_FragColor = vec4(col, 1.0);
  }`

const WING_VERT = `
  attribute float aWing; attribute vec4 aAnim;
  uniform float uT;
  varying vec3 vC; varying float vA;
  void main(){
    vec3 p = position;
    float buzz = aAnim.z;
    p.y += sign(p.y) * aWing * buzz * (0.8 + 0.45 * sin(uT * 53.0 + aAnim.x));
    p.z += aWing * buzz * 0.6 * abs(cos(uT * 67.0 + aAnim.x * 2.0));
    p.x += aWing * buzz * 0.4;
    vC = color;
    vA = 1.0 - buzz * 0.3;
    vec4 local = vec4(p, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * local;
  }`
const WING_FRAG = `
  varying vec3 vC; varying float vA;
  void main(){ gl_FragColor = vec4(vC, 0.26 * vA); }`

// Manchas de borde suave: resplandores (aditivos) y sombras sobre la cera.
const SOFT_VERT = `
  varying vec2 vUv; varying vec3 vC;
  void main(){
    vUv = uv * 2.0 - 1.0;
    vC = vec3(1.0);
    vec4 local = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * local;
  }`
const GLOW_FRAG = `
  varying vec2 vUv; varying vec3 vC;
  void main(){
    float a = pow(max(0.0, 1.0 - length(vUv)), 2.0);
    gl_FragColor = vec4(vC, a);
  }`
const SHADOW_FRAG = `
  varying vec2 vUv; varying vec3 vC;
  void main(){
    float a = smoothstep(1.0, 0.2, length(vUv)) * 0.6;
    gl_FragColor = vec4(0.04, 0.012, 0.0, a);
  }`

// ─── LAS ABEJAS: cabeza, tórax, abdomen a bandas, patas, antenas y alas ────
const AMBER = [0.98, 0.64, 0.10], DARK = [0.11, 0.06, 0.025], FUR = [0.66, 0.46, 0.17]
const LEG = [0.24, 0.14, 0.05], EYE = [0.03, 0.02, 0.05], WING = [0.96, 0.88, 0.68]

function beeGeometry(look) {
  const pos = [], nrm = [], col = [], leg = []
  const vertex = (p, n, c, l) => { pos.push(...p); nrm.push(...n); col.push(...c); leg.push(...l) }
  const still = [0, 0]

  /** Elipsoide con el eje en x, pintado por anillos. `taper` afila la cola. */
  function body([cx, cy, cz], [rx, ry, rz], nu, nv, paint, taper = 0) {
    const at = (i, j) => {
      const phi = (i / nv) * Math.PI, th = (j / nu) * TAU
      const k = 1 - taper * (1 - i / nv)
      const s = Math.sin(phi), c = Math.cos(phi)
      const n = [-c / rx, (s * Math.cos(th)) / ry, (s * Math.sin(th)) / rz]
      const len = Math.hypot(...n)
      return {
        p: [cx - rx * c, cy + ry * s * Math.cos(th) * k, cz + rz * s * Math.sin(th) * k],
        n: n.map((v) => v / len),
      }
    }
    for (let i = 0; i < nv; i++) {
      for (let j = 0; j < nu; j++) {
        const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)]
        const c = paint(i, j)
        for (const v of quad) vertex(v.p, v.n, c, still)
      }
    }
  }

  /** Abdomen de anillos sueltos: prismas de seis lados, uno oscuro y uno claro, con aire entre ellos. */
  function rings([cx, cy, cz], [rx, ry, rz], paint, taper = 0, count = 6) {
    const light = (c) => c[0] + c[1] + c[2]
    const tones = [...paint].sort((a, b) => light(a) - light(b))
    const dark = tones[0], bright = tones.at(-1) === FUR ? tones.findLast((c) => c !== FUR) : tones.at(-1)
    const wide = (u) => Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) * (1 - taper * (1 - u))
    for (let i = 0; i < count; i++) {
      const u0 = i / count, u1 = (i + 0.84) / count
      const at = (u, j) => {
        const th = (j / 6) * TAU, k = Math.max(0.12, wide(u))
        return [cx - rx + 2 * rx * u, cy + ry * k * Math.cos(th), cz + rz * k * Math.sin(th)]
      }
      const c = i % 2 ? bright : dark
      const a = [cx - rx + 2 * rx * u0, cy, cz], b = [cx - rx + 2 * rx * u1, cy, cz]
      for (let j = 0; j < 6; j++) {
        const p00 = at(u0, j), p01 = at(u0, j + 1), p10 = at(u1, j), p11 = at(u1, j + 1)
        const out = [0, Math.cos(((j + 0.5) / 6) * TAU), Math.sin(((j + 0.5) / 6) * TAU)]
        for (const [face, n] of [[[p00, p10, p11], out], [[p00, p11, p01], out], [[a, p00, p01], [-1, 0, 0]], [[b, p10, p11], [1, 0, 0]]]) {
          for (const v of face) vertex(v, n, c, still)
        }
      }
    }
  }

  /** Cinta plana por una cadena de puntos `[x, y, z, peso]` (patas y antenas). */
  function limb(points, width, color, phase = 0) {
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1], b = points[k]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const ox = (-(b[1] - a[1]) / len) * width / 2, oy = ((b[0] - a[0]) / len) * width / 2
      const corner = (p, s) => [[p[0] + ox * s, p[1] + oy * s, p[2]], [p[3] ?? 0, phase]]
      for (const [p, l] of [corner(a, 1), corner(b, 1), corner(b, -1), corner(a, 1), corner(b, -1), corner(a, -1)]) {
        vertex(p, [0, 0, 1], color, l)
      }
    }
  }

  const { abdomen, thorax, head, eye } = look
  rings(abdomen.at, abdomen.r, look.bands, look.taper ?? 0)
  body(thorax.at, thorax.r, 6, 4, (i, j) => look.fur.map((v) => v * (0.72 + jitter(i * 11 + j, 3) * 0.6)))
  body(head.at, head.r, 6, 2, () => look.face)
  for (const s of [-1, 1]) {
    body([eye.at[0], eye.at[1] * s, eye.at[2]], eye.r, 4, 2, () => EYE)
    // Antena acodada.
    limb([[head.at[0] + 0.18, 0.12 * s, 0.62], [head.at[0] + 0.52, 0.38 * s, 0.76], [head.at[0] + 0.86, 0.34 * s, 0.52]], 0.07, DARK)
    for (let k = 0; k < 3; k++) {
      // Trípodes alternados.
      const phase = ((k + (s > 0 ? 0 : 1)) % 2) * Math.PI
      limb([
        [0.55 - k * 0.24, 0.24 * s, 0.32, 0],
        [0.90 - k * 0.66, (0.86 + k * 0.06) * s, 0.44, 0.45],
        [1.22 - k * 1.08, (1.06 + k * 0.06) * s, 0.04, 1],
      ], 0.11, look.leg ?? LEG, phase)
    }
  }
  if (look.waist) limb([[abdomen.at[0] + abdomen.r[0] - 0.05, 0, 0.55], [thorax.at[0] - thorax.r[0] + 0.05, 0, 0.55]], 0.14, DARK)

  // Talla de gema: una normal por cara, del lado que ya apuntaba la superficie.
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < pos.length; i += 9) {
    a.fromArray(pos, i); b.fromArray(pos, i + 3).sub(a); c.fromArray(pos, i + 6).sub(a)
    b.cross(c)
    if (b.lengthSq() < 1e-14) continue
    b.normalize()
    if (b.dot(c.set(nrm[i] + nrm[i + 3] + nrm[i + 6], nrm[i + 1] + nrm[i + 4] + nrm[i + 7], nrm[i + 2] + nrm[i + 5] + nrm[i + 8])) < 0) b.negate()
    for (let k = 0; k < 3; k++) b.toArray(nrm, i + k * 3)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('aLeg', new THREE.Float32BufferAttribute(leg, 2))
  return geo
}

function wingGeometry({ length, width, tint = WING }) {
  const pos = [], col = [], reach = []
  const vertex = (p, c, w) => { pos.push(...p); col.push(...c); reach.push(w) }
  const vein = tint.map((v) => v * 0.45)
  for (const s of [-1, 1]) {
    // Plegadas hacia atrás sobre el abdomen, apenas abiertas.
    const ax = -0.95, ay = 0.31 * s
    const root = [0.36, 0.17 * s, 0.93]
    const at = (u, v) => [root[0] + ax * u - ay * v, root[1] + ay * u + ax * v, root[2] - u * 0.06]
    const mid = at(length * 0.54, 0)
    // Un rombo de cuatro caras: la nervadura es la arista.
    for (let k = 0; k < 4; k++) {
      const rim = (a) => {
        const u = length * (0.5 - 0.5 * Math.cos(a))
        return at(u, width * Math.sin(a) * (0.45 + 0.55 * (u / length)))
      }
      const a = (k / 4) * TAU, b = ((k + 1) / 4) * TAU
      const ua = 0.5 - 0.5 * Math.cos(a), ub = 0.5 - 0.5 * Math.cos(b)
      vertex(mid, tint, 0.54); vertex(rim(a), tint, ua); vertex(rim(b), tint, ub)
    }
    for (const v of [-0.3, 0.12]) {
      const tip = at(length * 0.86, width * v)
      vertex(root, vein, 0); vertex(at(length * 0.45, width * v * 0.5 + 0.04), vein, 0.45); vertex(tip, vein, 0.86)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('aWing', new THREE.Float32BufferAttribute(reach, 1))
  return geo
}

const WORKER = {
  abdomen: { at: [-0.8, 0, 0.44], r: [0.88, 0.56, 0.48] },
  thorax: { at: [0.3, 0, 0.48], r: [0.45, 0.45, 0.43] },
  head: { at: [0.95, 0, 0.43], r: [0.28, 0.37, 0.28] },
  eye: { at: [1.01, 0.26, 0.54], r: [0.18, 0.12, 0.17] },
  // De la cola hacia la cintura.
  bands: [DARK, DARK, DARK, AMBER, DARK, DARK, AMBER, AMBER, DARK, AMBER, AMBER, FUR],
  fur: FUR, face: [0.22, 0.13, 0.05], taper: 0.3,
  wing: { length: 1.8, width: 0.34 },
}
const QUEEN = {
  ...WORKER,
  // Abdomen muy largo y rojizo; las alas no le alcanzan a cubrirlo.
  abdomen: { at: [-1.4, 0, 0.47], r: [1.52, 0.58, 0.5] },
  bands: (() => {
    const red = [1.0, 0.50, 0.08], seam = [0.62, 0.17, 0.05]
    return [seam, red, red, seam, red, red, red, seam, red, red, red, seam, red, FUR]
  })(),
  fur: [0.80, 0.55, 0.18], taper: 0.55, leg: [0.62, 0.32, 0.07],
  wing: { length: 1.7, width: 0.36 },
}
const DRONE = {
  ...WORKER,
  abdomen: { at: [-0.78, 0, 0.48], r: [0.88, 0.68, 0.56] },
  thorax: { at: [0.34, 0, 0.52], r: [0.55, 0.56, 0.5] },
  head: { at: [1.05, 0, 0.46], r: [0.3, 0.45, 0.3] },
  // Ojos enormes que casi se juntan arriba.
  eye: { at: [1.1, 0.22, 0.6], r: [0.26, 0.23, 0.22] },
  bands: [DARK, DARK, [0.52, 0.31, 0.07], DARK, DARK, [0.52, 0.31, 0.07], DARK, [0.52, 0.31, 0.07], DARK, DARK, FUR, FUR],
  fur: [0.56, 0.40, 0.17], taper: 0,
  wing: { length: 2.2, width: 0.42 },
}
const YELLOW = [1.0, 0.87, 0.02], BLACK = [0.025, 0.022, 0.018]
const WASP = {
  ...WORKER,
  abdomen: { at: [-1.05, 0, 0.52], r: [0.98, 0.5, 0.45] },
  thorax: { at: [0.34, 0, 0.55], r: [0.46, 0.37, 0.36] },
  head: { at: [0.98, 0, 0.52], r: [0.27, 0.36, 0.27] },
  eye: { at: [1.02, 0.26, 0.62], r: [0.16, 0.1, 0.16] },
  bands: [BLACK, YELLOW, BLACK, YELLOW, YELLOW, BLACK, YELLOW, YELLOW, BLACK, YELLOW, YELLOW, BLACK],
  fur: [0.14, 0.11, 0.03], face: YELLOW, leg: YELLOW, taper: 0.7, waist: true,
  wing: { length: 2.1, width: 0.3, tint: [0.62, 0.50, 0.38] },
}

export function createHiveScene(container, cfg, agentNames = []) {
  const rc = cfg.render
  const q = Math.random
  const baseOrbit = P.stage.camera.orbR
  let fitted = portraitOrbit(baseOrbit, container.clientWidth / container.clientHeight)

  const stage = createStage(container, {
    ...cfg,
    stage: { ...P.stage, camera: { ...P.stage.camera, orbR: fitted } },
  })
  const { scene, camera, controls } = stage
  // El panal es plano: la vista se mece de frente en vez de dar la vuelta.
  const azimuth = Math.PI / 2 - P.stage.camera.theta
  controls.minAzimuthAngle = azimuth - P.view.maxAzimuth
  controls.maxAzimuthAngle = azimuth + P.view.maxAzimuth

  const state = createHive(P, slotClass, q)
  const { comb } = state

  // ─── Uniforms compartidos ─────────────────────────────────────────────────
  const light = {
    uT: { value: 0 }, uPower: { value: 1 }, uRain: { value: 0 },
    uBack: { value: new THREE.Vector3(...P.weathers.soleado.back) },
  }
  const combUniforms = {
    ...light,
    uAlarm: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFloor: { value: new THREE.Vector3(P.dance.at[0], P.dance.at[1], 0) },
    uRadius: { value: comb.size * 0.87 },
  }
  const shader = (uniforms, vertexShader, fragmentShader, extra = {}) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...extra })
  const veil = { transparent: true, depthWrite: false }
  const glowing = { ...veil, blending: THREE.AdditiveBlending }

  // ─── FONDO: la luz de afuera ──────────────────────────────────────────────
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(420, 300), shader(light, BACKDROP_VERT, BACKDROP_FRAG))
  backdrop.position.z = -9
  scene.add(backdrop)

  // ─── EL PANAL: paredes de cera y lo que guarda cada celda ─────────────────
  const dummy = new THREE.Object3D()
  function wallGeometry() {
    const pos = [], nrm = [], depth = []
    const R = comb.size, r = comb.size * 0.85, deep = -0.85
    const point = (radius, i, z) => {
      const a = Math.PI / 2 + (i * Math.PI) / 3
      return [Math.cos(a) * radius, Math.sin(a) * radius, z]
    }
    const quad = (a, b, c, d, n, da, db) => {
      for (const [p, v] of [[a, da], [b, da], [c, db], [a, da], [c, db], [d, db]]) {
        pos.push(...p); nrm.push(...n); depth.push(v)
      }
    }
    for (let i = 0; i < 6; i++) {
      const mid = Math.PI / 2 + ((i + 0.5) * Math.PI) / 3
      quad(point(R, i, 0), point(R, i + 1, 0), point(r, i + 1, 0), point(r, i, 0), [0, 0, 1], 0, 0)
      quad(point(r, i, 0), point(r, i + 1, 0), point(r, i + 1, deep), point(r, i, deep), [-Math.cos(mid), -Math.sin(mid), 0], 0, 1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1))
    return geo
  }
  function perCell(name, geo, material, z) {
    const mesh = new THREE.InstancedMesh(geo, material, comb.cells.length)
    mesh.name = name
    mesh.frustumCulled = false
    comb.cells.forEach((cell, i) => {
      dummy.position.set(cell.x, cell.y, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    scene.add(mesh)
    return mesh
  }
  perCell('paredes', wallGeometry(), shader(combUniforms, WALL_VERT, WALL_FRAG, { side: THREE.DoubleSide }), 0)
  const wellGeo = new THREE.CircleGeometry(comb.size * 0.87, 6, Math.PI / 2)
  const cellData = new THREE.InstancedBufferAttribute(new Float32Array(comb.cells.length * 4), 4)
  cellData.setUsage(THREE.DynamicDrawUsage)
  wellGeo.setAttribute('aCell', cellData)
  perCell('celdas', wellGeo, shader(combUniforms, CELL_VERT, CELL_FRAG), -0.55)

  function drawCells() {
    const data = cellData.array
    for (let i = 0; i < comb.cells.length; i++) {
      const cell = comb.cells[i]
      data[i * 4] = CELL_CODE[cell.state]
      data[i * 4 + 1] = cell.state === CELL.LARVA ? larvaSize(cell.level) : cell.level
      data[i * 4 + 2] = jitter(i, 9)
      data[i * 4 + 3] = cell.glow
    }
    cellData.needsUpdate = true
  }

  // ─── MADERA: el travesaño de donde cuelga el panal y la piquera ───────────
  const wood = new THREE.MeshBasicMaterial({ color: 0x4a2910 })
  const beam = (w, h, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1.6), wood)
    mesh.position.set(x, y, z)
    scene.add(mesh)
  }
  const barY = P.comb.top + 2.2
  beam(46, 2.6, 0, barY, -0.4)
  for (const s of [-1, 1]) beam(5, 1.2, s * 25.5, barY + 0.7, -0.4)
  const gate = P.entrance
  beam(20, 0.9, gate.x, gate.y - 1.5, 0.2)
  const grain = createLineBuffer(80, new THREE.LineBasicMaterial({ vertexColors: true }))
  grain.begin()
  for (let k = 0; k < 40; k++) {
    const x = -22 + jitter(k, 1) * 40, y = barY - 1.1 + jitter(k, 2) * 2.2
    grain.push(x, y, 0.45, x + 1 + jitter(k, 3) * 5, y + (jitter(k, 4) - 0.5) * 0.3, 0.45, [0.30, 0.15, 0.05], [0.14, 0.07, 0.02])
  }
  grain.push(-23, barY - 1.3, 0.45, 23, barY - 1.3, 0.45, [0.75, 0.45, 0.12], [0.75, 0.45, 0.12])
  grain.push(-10, gate.y - 1.05, 1.05, 10, gate.y - 1.05, 1.05, [0.70, 0.42, 0.12], [0.70, 0.42, 0.12])
  grain.commit()
  scene.add(grain.mesh)
  // La luz que entra por la piquera.
  const doorway = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), shader({}, SOFT_VERT, GLOW_FRAG, glowing), 1)
  doorway.name = 'piquera'
  dummy.position.set(gate.x, gate.y - 0.3, 0.3)
  dummy.rotation.set(0, 0, 0)
  dummy.scale.set(14, 3, 1)
  dummy.updateMatrix()
  doorway.setMatrixAt(0, dummy.matrix)
  doorway.setColorAt(0, new THREE.Color(0, 0, 0))
  scene.add(doorway)

  // ─── MANCHAS SUAVES: sombras y resplandores ───────────────────────────────
  const beeCount = state.bees.length + state.workers.length
  function softMesh(name, count, frag, extra, order) {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), shader({}, SOFT_VERT, frag, extra), count)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.renderOrder = order
    scene.add(mesh)
    return mesh
  }
  const shadows = softMesh('sombras', beeCount + 1, SHADOW_FRAG, veil, 1)
  const halos = softMesh('halos', HALOS, GLOW_FRAG, glowing, 4)
  const hue = new THREE.Color()
  for (let i = 0; i < HALOS; i++) halos.setColorAt(i, hue.setRGB(0, 0, 0))
  let lit = 0
  function halo(x, y, z, size, r, g, b) {
    if (lit >= HALOS) return
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(size, size, 1)
    dummy.updateMatrix()
    halos.setMatrixAt(lit, dummy.matrix)
    halos.setColorAt(lit, hue.setRGB(r, g, b))
    lit++
  }
  let shaded = 0
  function shadow(x, y, heading, long, wide) {
    dummy.position.set(x + 0.25, y - 0.45, 0.06)
    dummy.rotation.set(0, 0, heading)
    dummy.scale.set(long, wide, 1)
    dummy.updateMatrix()
    shadows.setMatrixAt(shaded++, dummy.matrix)
  }

  // ─── ABEJAS ───────────────────────────────────────────────────────────────
  const beeMat = shader(light, BEE_VERT, BEE_FRAG, { vertexColors: true, side: THREE.DoubleSide })
  const wingMat = shader(light, WING_VERT, WING_FRAG, { vertexColors: true, side: THREE.DoubleSide, ...veil })
  function beeMesh(name, look, members, scale, tone) {
    const bodyGeo = beeGeometry(look), wingGeo = wingGeometry(look.wing)
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(members.length * 4), 4)
    anim.setUsage(THREE.DynamicDrawUsage)
    bodyGeo.setAttribute('aAnim', anim)
    wingGeo.setAttribute('aAnim', anim)
    const body = new THREE.InstancedMesh(bodyGeo, beeMat, members.length)
    const wings = new THREE.InstancedMesh(wingGeo, wingMat, members.length)
    // Alas y cuerpo comparten posición.
    wings.instanceMatrix = body.instanceMatrix
    body.name = name
    wings.name = `${name}-alas`
    wings.renderOrder = 3
    for (const m of [body, wings]) { m.frustumCulled = false; scene.add(m) }
    for (let i = 0; i < members.length; i++) body.setColorAt(i, hue.setRGB(...tone))
    return { body, anim, members, scale, tone }
  }
  const slotsOf = (type) => state.bees.map((b, i) => ({ bee: b, slot: i })).filter((e) => e.bee.type === type)
  const hives = [
    beeMesh('abejas-obreras', WORKER, state.workers.map((b) => ({ bee: b, slot: -1 })), 0.86, [0.9, 0.9, 0.9]),
    beeMesh('abejas-reina', QUEEN, slotsOf('queen'), 1.38, [1.15, 1.1, 1.0]),
    beeMesh('abejas-pecoreadoras', WORKER, slotsOf('forager'), 1.06, [1.0, 0.92, 0.84]),
    beeMesh('abejas-nodrizas', WORKER, slotsOf('nurse'), 1.0, [1.14, 1.1, 1.05]),
    beeMesh('abejas-zanganos', DRONE, slotsOf('drone'), 1.16, [1.0, 0.95, 0.9]),
  ]

  const facing = new THREE.Quaternion()
  const zAxis = new THREE.Vector3(0, 0, 1)
  const size = new THREE.Vector3()
  function drawBees(clock, swarm) {
    for (const hive of hives) {
      const anim = hive.anim.array
      for (let i = 0; i < hive.members.length; i++) {
        const { bee: b, slot } = hive.members[i]
        const flash = slot < 0 ? 0 : swarm.flash[slot] || 0
        const away = b.mode === 'away' || b.mode === 'gone'
        const flying = b.mode === 'out' || b.mode === 'swarm' && b.timer >= 0
        const star = b.mode === 'dance' ? 1.25 : 1
        const k = away ? 0 : hive.scale * star * b.grow * (0.93 + b.seed * 0.14) * (1 + flash * 0.14)
        // El meneo de la corrida se exagera para que se vea desde lejos.
        const wag = b.waggling ? Math.sin(clock * TAU * 7) * 0.32 : 0
        dummy.position.set(b.x, b.y, b.z)
        facing.setFromAxisAngle(zAxis, b.heading + wag)
        dummy.matrix.compose(dummy.position, facing, size.set(k, k, k))
        hive.body.setMatrixAt(i, dummy.matrix)

        const shake = b.mode === 'shiver' || b.mode === 'ball' ? 1 : Math.min(1, b.agit * 1.6)
        const buzz = flying || b.mode === 'fan' || b.waggling ? 1 : Math.min(1, b.agit * 1.4)
        anim[i * 4] = b.gait
        anim[i * 4 + 1] = flying ? 0 : b.moving
        anim[i * 4 + 2] = buzz
        anim[i * 4 + 3] = shake

        // Las recién nacidas salen pálidas.
        const pale = b.mode === 'born' ? (1 - b.grow) * 1.6 : 0
        const [r, g, bl] = hive.tone
        hive.body.setColorAt(i, hue.setRGB(r + flash * 0.9 + pale, g + flash * 0.75 + pale, bl + flash * 0.45 + pale))

        // Las que vuelan dejan la sombra atrás.
        const near = Math.max(0, 1 - Math.max(0, b.z - 0.8) / 3)
        shadow(b.x, b.y, b.heading, k * 2.1 * near, k * 1.15 * near)

        if (slot === 0) {
          halo(b.x, b.y, 0.15, 6.4, 0.34 + flash * 0.4, 0.22 + flash * 0.3, 0.05 + flash * 0.1)
        } else if (slot > 0 && !away) {
          halo(b.x, b.y, 0.15, 2.6, 0.08 + flash * 0.75, 0.05 + flash * 0.55, 0.01 + flash * 0.2)
        }
        if (b.mode === 'shiver') {
          const warm = 0.2 + 0.1 * Math.sin(clock * 5 + b.seed * 20)
          halo(b.x, b.y, 0.2, 2.1, warm, warm * 0.28, 0)
        }
      }
      hive.body.instanceMatrix.needsUpdate = true
      hive.body.instanceColor.needsUpdate = true
      hive.anim.needsUpdate = true
    }
  }

  // ─── AVISPA ───────────────────────────────────────────────────────────────
  const waspGroup = new THREE.Group()
  waspGroup.name = 'avispa'
  waspGroup.visible = false
  const waspAnim = new THREE.InstancedBufferAttribute(new Float32Array(4), 4)
  const waspBody = beeGeometry(WASP), waspWings = wingGeometry(WASP.wing)
  waspBody.setAttribute('aAnim', waspAnim)
  waspWings.setAttribute('aAnim', waspAnim)
  dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1)
  dummy.updateMatrix()
  for (const [geo, mat, order] of [[waspBody, beeMat, 0], [waspWings, wingMat, 3]]) {
    const mesh = new THREE.InstancedMesh(geo, mat, 1)
    mesh.setMatrixAt(0, dummy.matrix)
    if (mat === beeMat) mesh.setColorAt(0, hue.setRGB(1.1, 1.1, 1.1))
    mesh.frustumCulled = false
    mesh.renderOrder = order
    waspGroup.add(mesh)
  }
  scene.add(waspGroup)

  function drawWasp(clock) {
    const w = state.wasp
    waspGroup.visible = w.state !== 'away'
    if (!waspGroup.visible) return
    waspGroup.position.set(w.x, w.y, 1.1)
    waspGroup.rotation.z = w.heading
    waspGroup.scale.setScalar(1.55)
    const dead = w.state === 'falling'
    waspAnim.array[0] = clock * (dead ? 0 : 11)
    waspAnim.array[1] = w.state === 'entering' || w.state === 'leaving' ? 1 : 0
    waspAnim.array[2] = dead ? 0 : w.state === 'balled' ? 0.4 : 0.55
    waspAnim.array[3] = w.state === 'balled' ? 1 : 0
    waspAnim.needsUpdate = true
    shadow(w.x, w.y, w.heading, 4, 2.1)
    // La bola se pone roja a medida que sube la temperatura.
    const heat = Math.max(0, (w.heat - 35) / 11.5)
    if (w.state === 'balled') {
      const pulse = 1 + Math.sin(clock * 13) * 0.08
      halo(w.x, w.y, 2.6, 8 * pulse, 0.75 * heat, 0.16 * heat, 0.01)
      halo(w.x, w.y, 2.8, 3.6 * pulse, 0.9 * heat, 0.5 * heat, 0.14 * heat)
    } else if (!dead) {
      // Aviso: la intrusa se distingue entre las amarillas.
      halo(w.x, w.y, 0.3, 4, 0.36, 0.05, 0.02)
    }
  }

  // ─── LA DANZA: el ocho, la vertical que representa al sol y el ángulo ─────
  const additive = () => new THREE.LineBasicMaterial({ vertexColors: true, ...glowing })
  const figure = createLineBuffer(900, additive())
  figure.mesh.material.depthTest = false
  figure.mesh.name = 'danza'
  figure.mesh.renderOrder = 5
  scene.add(figure.mesh)
  const DANCE_Z = 0.95
  const _a = {}, _b = {}
  let outline = null, outlineOf = null, floorK = 0
  const faint = [0.62, 0.5, 0.22], sun = [1.0, 0.86, 0.35], axis = [0.9, 0.95, 1.0]

  function stroke(x0, y0, x1, y1, c0, c1 = c0, z = DANCE_Z) {
    figure.push(x0, y0, z, x1, y1, z, c0, c1)
  }
  const c0 = [0, 0, 0], c1 = [0, 0, 0]
  function drawDance(step) {
    const dance = state.dance?.started ? state.dance : null
    floorK += ((dance ? 1 : 0) - floorK) * (1 - Math.exp(-3 * step))
    combUniforms.uFloor.value.z = floorK
    figure.begin()
    if (!dance) { figure.commit(); return }
    combUniforms.uFloor.value.set(dance.cx, dance.cy, floorK)
    const period = dance.runSec + dance.returnSec
    if (outlineOf !== dance) {
      // El recorrido sin el meneo, para la figura de fondo.
      outline = { ...dance, sway: 0 }
      outlineOf = dance
    }
    for (let k = 0; k < 96; k++) {
      const a = dancePose(outline, (k / 48) * period, _a)
      const ax = a.x, ay = a.y
      const b = dancePose(outline, ((k + 1) / 48) * period, _b)
      stroke(ax, ay, b.x, b.y, faint)
      stroke(ax + 0.07, ay + 0.07, b.x + 0.07, b.y + 0.07, faint)
    }
    // Estela: el último segundo y medio, con su zigzag.
    for (let k = 0; k < 64; k++) {
      const t0 = dance.t - k * 0.025, t1 = dance.t - (k + 1) * 0.025
      if (t1 < 0) break
      const a = dancePose(dance, t0, _a)
      const ax = a.x, ay = a.y, wag = a.waggling
      const b = dancePose(dance, t1, _b)
      const fade = 1 - k / 64
      for (let i = 0; i < 3; i++) {
        const base = (wag ? axis : sun)[i]
        c0[i] = base * fade
        c1[i] = base * (fade - 1 / 64)
      }
      for (const o of [-0.18, -0.09, 0, 0.09, 0.18]) stroke(ax + o, ay + o, b.x + o, b.y + o, c0, c1)
      if (k % 4 === 0) {
        const g = fade * (wag ? 0.6 : 0.26)
        halo(ax, ay, 0.9, wag ? 1.8 : 1.1, g, g * 0.85, g * 0.4)
      }
    }
    const { cx, cy, angle, length } = dance
    const top = length * 0.5 + 3.4
    // La vertical: hacia donde está el sol.
    for (let k = 0; k < 9; k++) stroke(cx, cy + (k / 9) * top, cx, cy + ((k + 0.55) / 9) * top, sun)
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU, b = ((k + 1) / 10) * TAU
      stroke(cx + Math.cos(a) * 0.55, cy + top + 0.7 + Math.sin(a) * 0.55, cx + Math.cos(b) * 0.55, cy + top + 0.7 + Math.sin(b) * 0.55, sun)
      stroke(cx + Math.cos(a) * 0.8, cy + top + 0.7 + Math.sin(a) * 0.8, cx + Math.cos(a) * 1.15, cy + top + 0.7 + Math.sin(a) * 1.15, sun)
    }
    halo(cx, cy + top + 0.7, 0.9, 2.4, 0.5, 0.36, 0.08)
    // El rumbo: el eje de la corrida, prolongado, y el ángulo desde el sol.
    const dx = Math.sin(angle), dy = Math.cos(angle)
    const far = length * 0.5 + 3
    for (let k = 0; k < 8; k++) {
      const s0 = length * 0.5 + (k / 8) * 3, s1 = s0 + 0.22
      stroke(cx + dx * s0, cy + dy * s0, cx + dx * s1, cy + dy * s1, axis)
    }
    for (const s of [-1, 1]) {
      const a = angle + Math.PI - s * 0.45
      stroke(cx + dx * far, cy + dy * far, cx + dx * far + Math.sin(a) * 1.1, cy + dy * far + Math.cos(a) * 1.1, axis)
    }
    for (let k = 0; k < 20; k++) {
      const a = (angle * k) / 20, b = (angle * (k + 1)) / 20
      stroke(cx + Math.sin(a) * 2.2, cy + Math.cos(a) * 2.2, cx + Math.sin(b) * 2.2, cy + Math.cos(b) * 2.2, sun)
    }
    figure.commit()
  }

  // ─── ESTELAS: las que vuelan y el aire que mueven las ventiladoras ────────
  const wakes = createLineBuffer((state.workers.length + 18) * 4, additive())
  wakes.mesh.name = 'estelas'
  scene.add(wakes.mesh)
  function wake(b, clock) {
    const hx = Math.cos(b.heading), hy = Math.sin(b.heading)
    if (b.mode === 'out' || (b.mode === 'swarm' && b.timer >= 0)) {
      for (let k = 0; k < 4; k++) {
        const s0 = 1.6 + k * 1.1, s1 = s0 + 1.1
        const f = (1 - k / 4) * 0.55
        wakes.push(b.x - hx * s0, b.y - hy * s0, b.z, b.x - hx * s1, b.y - hy * s1, b.z,
          [f, f * 0.8, f * 0.35], [f * 0.6, f * 0.45, f * 0.2])
      }
    } else if (b.mode === 'fan') {
      // El aire caliente sale empujado hacia la piquera.
      for (let k = 0; k < 3; k++) {
        const s = (clock * 3.5 + k * 1.3 + b.seed * 5) % 4
        const x = b.x + (k - 1) * 0.55 + Math.sin(clock * 4 + k) * 0.15
        const y = b.y - 1.6 - s
        const f = (1 - s / 4) * 0.45
        wakes.push(x, y, 1, x, y - 0.8, 1, [f * 0.7, f * 0.85, f], [0, 0, 0])
      }
    }
  }
  function drawWakes(clock) {
    wakes.begin()
    for (let i = 0; i < state.bees.length; i++) wake(state.bees[i], clock)
    for (let i = 0; i < state.workers.length; i++) wake(state.workers[i], clock)
    wakes.commit()
  }

  // ─── MOTAS: polvo de cera y polen, escamas y cargas de polen ──────────────
  const dots = createDraw(rc)
  dots.uniforms.uAperture.value = 0
  const MOTES = 200
  const motes = createPointCloud(MOTES, dots.pointMaterial)
  const bits = createPointCloud(240, dots.pointMaterial)
  const loads = createPointCloud(state.bees.length + state.workers.length, dots.pointMaterial)
  for (const c of [motes, bits, loads]) { c.mesh.renderOrder = 6; scene.add(c.mesh) }
  function setPoint(cloud, i, x, y, z, r, g, b, s) {
    const j = i * 3
    cloud.pos[j] = x; cloud.pos[j + 1] = y; cloud.pos[j + 2] = z
    cloud.col[j] = r; cloud.col[j + 1] = g; cloud.col[j + 2] = b
    cloud.size[i] = s
  }
  function drawDots(clock, glow) {
    for (let i = 0; i < MOTES; i++) {
      const x = (jitter(i, 31) - 0.5) * 56 + Math.sin(clock * 0.17 + i) * 2.2
      const y = ((jitter(i, 32) * 44 + clock * (0.25 + jitter(i, 33) * 0.5)) % 44) - 22
      const z = 1.4 + jitter(i, 34) * 5 + Math.sin(clock * 0.3 + i * 2) * 0.5
      const k = glow * (0.45 + 0.4 * Math.sin(clock * 0.8 + i * 3))
      setPoint(motes, i, x, y, z, 1.0 * k, 0.76 * k, 0.3 * k, 0.07 + jitter(i, 35) * 0.11)
    }
    // Escamas de cera que saltan de las celdas que se abren o se sellan.
    let at = 0
    for (let c = 0; c < comb.cells.length && at < 236; c++) {
      const cell = comb.cells[c]
      if (cell.glow <= 0) continue
      halo(cell.x, cell.y, 0.1, 2.6, 0.5 * cell.glow, 0.36 * cell.glow, 0.1 * cell.glow)
      for (let k = 0; k < 5; k++) {
        const a = k * (TAU / 5) + c, out = (1 - cell.glow) * 2.6 + 0.3
        setPoint(bits, at++, cell.x + Math.cos(a) * out, cell.y + Math.sin(a) * out - (1 - cell.glow) ** 2,
          0.7 + (1 - cell.glow) * 1.5, cell.glow, 0.82 * cell.glow, 0.45 * cell.glow, 0.24 * cell.glow)
      }
    }
    bits.mesh.geometry.setDrawRange(0, at)
    let n = 0
    for (const list of [state.bees, state.workers]) {
      for (const b of list) {
        if (b.mode !== 'in' || b.carry !== 'pollen') continue
        // Dos bolitas de polen en las patas traseras.
        const hx = Math.cos(b.heading), hy = Math.sin(b.heading)
        setPoint(loads, n++, b.x - hx * 0.7 + hy * 0.8, b.y - hy * 0.7 - hx * 0.8, b.z + 0.6, 1.0, 0.62, 0.04, 0.55)
      }
    }
    loads.mesh.geometry.setDrawRange(0, n)
    motes.commit(); bits.commit(); loads.commit()
  }

  // ─── LLUVIA afuera, detrás del panal ──────────────────────────────────────
  const DROPS = 500
  const rain = createLineBuffer(DROPS, new THREE.LineBasicMaterial({ vertexColors: true, ...glowing }))
  rain.mesh.name = 'lluvia'
  rain.mesh.visible = false
  scene.add(rain.mesh)
  let fall = 0
  const wet = [0.32, 0.40, 0.52], tail = [0.08, 0.10, 0.14]
  function drawRain(step, amount) {
    rain.mesh.visible = amount > 0.02
    if (!rain.mesh.visible) return
    fall += step * 34
    rain.begin()
    for (let i = 0; i < DROPS * amount; i++) {
      const x = (jitter(i, 61) - 0.5) * 110
      const y = 38 - ((jitter(i, 62) * 76 + fall * (0.8 + jitter(i, 63) * 0.5)) % 76)
      rain.push(x, y, -5, x - 0.3, y - 2.6, -5, tail, wet)
    }
    rain.commit()
  }

  // ─── LA LUZ según la hora y el clima ──────────────────────────────────────
  let power = 1
  const back = new THREE.Vector3()
  const outside = new THREE.Vector3()
  function updateLight(step, eco, clock) {
    const sea = P.weathers[eco.weather] ?? P.weathers.soleado
    const day = smooth(5, 8, state.hour) * (1 - smooth(18, 21, state.hour))
    const ease = 1 - Math.exp(-1.6 * step)
    back.set(0.56, 0.36, 0.34).lerp(outside.set(...sea.back), 0.25 + 0.75 * day)
    light.uBack.value.lerp(back, ease)
    power += (sea.power * (0.58 + 0.42 * day) - power) * ease
    // En la ola de calor el aire de afuera reverbera.
    const shimmer = eco.weather === 'ola de calor' ? Math.sin(clock * 3.1) * 0.045 : 0
    light.uPower.value = power + shimmer
    light.uRain.value += ((eco.rain ?? 0) - light.uRain.value) * ease
    light.uT.value = clock
    // La piquera deja ver la luz que hay afuera.
    const { x, y, z } = light.uBack.value
    doorway.setColorAt(0, hue.setRGB(x * power, y * power, z * power))
    doorway.instanceColor.needsUpdate = true
  }

  // ─── Encuadre por formato: en vertical la cámara se aleja ─────────────────
  stage.setResizeHook((m) => {
    dots.uniforms.uProj.value = m.proj
    const next = portraitOrbit(baseOrbit, camera.aspect)
    const k = next / fitted
    fitted = next
    controls.maxDistance = Math.max(P.stage.orbit.maxDist, next * 1.6)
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
      for (let i = 0; i < state.bees.length; i++) {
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
      stage.labelEl.style.top = oy + (-labelY * 0.5 + 0.5) * h - 18 + 'px'
      stage.labelEl.textContent = agentNames[best]
      stage.labelEl.style.opacity = '1'
    } else {
      stage.labelEl.style.opacity = '0'
    }
  }

  // La vista se mece de lado a lado sin pasar nunca detrás del panal.
  const up = new THREE.Vector3(0, 1, 0)
  let swayed = 0
  function sway(clock) {
    controls.autoRotate = false
    const next = Math.sin(clock * 0.11) * P.view.sway
    camera.position.sub(controls.target).applyAxisAngle(up, next - swayed).add(controls.target)
    swayed = next
  }

  let clock = 0
  function update(swarm, dt, eco) {
    const step = dt || 0.016
    clock += step
    const events = stepHive(state, P, step, eco, q)
    eco.seasonLabel = ageOf(P, eco.seasonT).label

    updateLight(step, eco, clock)
    const { alarm } = state
    combUniforms.uAlarm.value.set(alarm.x, alarm.y, alarm.r, alarm.power)

    lit = 0
    shaded = 0
    drawCells()
    drawBees(clock, swarm)
    drawWasp(clock)
    drawDance(step)
    drawWakes(clock)
    drawDots(clock, 0.4 + light.uPower.value * 0.6)
    drawRain(step, light.uRain.value > 0.02 ? Math.min(1, light.uRain.value) : 0)

    halos.count = lit
    halos.instanceMatrix.needsUpdate = true
    halos.instanceColor.needsUpdate = true
    shadows.count = shaded
    shadows.instanceMatrix.needsUpdate = true

    updateLabel()
    sway(clock)
    stage.render(step)
    return events
  }

  // AGITAR: la alarma sale de la piquera y recorre el panal.
  function scare(strength = 1) {
    scareHive(state, P, strength)
  }

  drawCells()

  return {
    update, scare, setPointer,
    flash: stage.flash, resize: stage.resize, dispose: stage.dispose,
    camera, controls,
  }
}
