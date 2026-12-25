import * as THREE from 'three'
import { createCages } from '../render/engine/cages.js'
import { createStage } from '../render/stage.js'
import { portraitOrbit } from '../render/stageOptions.js'
import { lensNDC } from '../render/lens.js'
import { createLineBuffer } from '../render/engine/points.js'
import { createRain, createSnow } from '../render/engine/weather.js'
import { createSalar, stepSalar, scareSalar, strikeBolt, slotPosition, ageOf } from '../sim/salarField.js'
import { CONFIG as P, slotClass } from './salar/definition.js'
import { faceted } from '../render/engine/facets.js'

// MUNDO SALAR — un salar del altiplano a 4.000 m, visto en 3/4. Los
// protagonistas son los flamencos: filtran, marchan, despegan y vuelven. La
// costra, las lagunas, la fauna y todo suceso salen de sim/ (puro y testeado);
// este archivo solo los dibuja.

const TAU = Math.PI * 2
const LAKES = P.lagoons.length
const UP = new THREE.Vector3(0, 1, 0)
// Color del agua: claro en la orilla somera, oscuro hacia el centro.
const TINTS = {
  turquesa: { shallow: [0.36, 0.86, 0.76], deep: [0.01, 0.17, 0.27] },
  rojiza: { shallow: [0.95, 0.55, 0.42], deep: [0.25, 0.05, 0.07] },
}
const SALT = [0.93, 0.915, 0.885]
// [ángulo en grados, distancia, alto, base, línea de nieve]. El primero es el
// gran cono del fondo en el encuadre inicial.
const VOLCANOES = [
  [-97, 165, 50, 66, 0.55], [-58, 195, 30, 70, 0.66], [-140, 180, 37, 74, 0.6], [-12, 185, 27, 60, 0.7],
  [38, 170, 40, 68, 0.58], [88, 190, 29, 76, 0.68], [142, 172, 35, 62, 0.62], [200, 195, 26, 58, 0.66],
]
const FEET = VOLCANOES.length
const onPlain = (deg, dist) => [Math.cos((deg * Math.PI) / 180) * dist, Math.sin((deg * Math.PI) / 180) * dist]
const NO_PHASES = []

// Plumajes y pelajes.
const PINK = [1.0, 0.55, 0.66], PINK_LIGHT = [1.0, 0.70, 0.75], ROSE = [0.95, 0.30, 0.45]
const BLACK = [0.035, 0.025, 0.04], LEG = [0.92, 0.42, 0.34], BILL = [1.0, 0.85, 0.45]
const TAWNY = [0.82, 0.54, 0.27], CREAM = [0.97, 0.93, 0.82], HOOF = [0.25, 0.18, 0.13]
const RUST = [0.90, 0.42, 0.12], GRIZZLE = [0.46, 0.40, 0.36], DARK = [0.10, 0.07, 0.06]
const FLUFF = [0.62, 0.55, 0.40], FEATHER = [0.48, 0.38, 0.28], GULL = [0.95, 0.96, 0.98]
const RIPPLE = [0.55, 0.85, 0.90], BEAT_PINK = [1.0, 0.55, 0.70], BEAT_GOLD = [1.0, 0.80, 0.50], BEAT_RUST = [1.0, 0.55, 0.25]

/** Ruido determinista en 0..1 a partir de un índice. */
const jitter = (i, k = 0) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const lerp = (a, b, t) => a + (b - a) * t
const mix3 = (out, a, b, t) => out.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))
const toward = (v, c, t) => {
  v.x = lerp(v.x, c[0], t); v.y = lerp(v.y, c[1], t); v.z = lerp(v.z, c[2], t)
  return v
}

// ─── Cielo: la misma función pinta la bóveda y lo que refleja el agua ───────
const NOISE_GLSL = `
  float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

const SKY_GLSL = `
  uniform vec3 uZenith, uHorizon, uGlow, uSunDir;
  uniform float uStars, uCloud, uDay, uTime;
  ${NOISE_GLSL}
  vec3 starField(vec3 d){
    vec3 p = d * 64.0, c = floor(p);
    float r = hash(c);
    if (r <= 0.88) return vec3(0.0);
    vec3 o = vec3(hash(c + 1.3), hash(c + 2.7), hash(c + 4.1)) * 0.5 + 0.25;
    float k = smoothstep(0.30, 0.0, length(fract(p) - o));
    return vec3(0.85, 0.90, 1.0) * k * (0.7 + 0.3 * sin(uTime * 2.0 + r * 90.0)) * uStars * (0.6 + (r - 0.88) * 12.0);
  }
  vec3 skyColor(vec3 d){
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
    vec2 flatDir = normalize(d.xz + vec2(0.00001));
    float facing = max(0.0, dot(flatDir, normalize(uSunDir.xz + vec2(0.00001))));
    col += uGlow * (0.25 + 0.75 * facing * facing) * pow(1.0 - h, 5.0);
    float s = max(0.0, dot(d, uSunDir));
    col += vec3(1.0, 0.92, 0.75) * (pow(s, 700.0) * 1.2 + pow(s, 24.0) * 0.12) * uDay * (1.0 - uCloud);
    if (uStars > 0.01) {
      col += starField(d);
      float band = exp(-pow(dot(d, normalize(vec3(0.55, 0.45, -0.70))) * 4.2, 2.0));
      col += vec3(0.15, 0.14, 0.24) * band * (0.25 + noise(d * 13.0)) * uStars;
    }
    if (uCloud > 0.01) {
      float n = noise(vec3(d.x, d.y * 3.0, d.z) * 3.2 + vec3(uTime * 0.04, 0.0, 0.0));
      col = mix(col, uHorizon * 0.75 + vec3(0.05), smoothstep(0.35, 0.75, n) * uCloud);
      col *= 1.0 - 0.3 * uCloud;
    }
    return col;
  }`

const DOME_VERT = `
  varying vec3 vDir;
  void main(){
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const DOME_FRAG = `
  varying vec3 vDir;
  ${SKY_GLSL}
  void main(){
    vec3 d = normalize(vDir);
    vec3 col = skyColor(d);
    if (d.y < 0.0) col *= mix(1.0, 0.3, smoothstep(0.0, 0.12, -d.y));
    gl_FragColor = vec4(col, 1.0);
  }`

const GROUND_VERT = `
  varying vec3 vPos;
  void main(){
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`

// La orilla repite la fórmula de shoreRadius (sim/lagoons.js).
const GROUND_FRAG = `
  #define LAKES ${LAKES}
  #define FEET ${FEET}
  varying vec3 vPos;
  uniform vec4 uLake[LAKES]; uniform vec4 uWob[LAKES];
  uniform vec3 uWater[LAKES]; uniform vec3 uShallow[LAKES]; uniform vec3 uFoot[FEET];
  uniform float uSpread, uFlood, uSnow, uFog, uRipple, uWet;
  uniform vec3 uLight, uHaze, uSalt, uSaltLight;
  ${SKY_GLSL}
  void main(){
    vec2 p = vPos.xz;
    vec3 view = normalize(vPos - cameraPosition);
    float far = smoothstep(50.0, 130.0, length(vPos - cameraPosition));

    // Sal blanca con relieve suave: la pendiente del ruido contra el sol.
    float patchy = noise(vec3(p * 0.07, 1.0));
    float fine = mix(noise(vec3(p * 1.3, 3.0)), 0.5, far);
    float relief = mix(1.2, 0.4, uWet) * (1.0 - far);
    float n0 = noise(vec3(p * 0.34, 2.0));
    float nx = noise(vec3((p + vec2(0.7, 0.0)) * 0.34, 2.0)), nz = noise(vec3((p + vec2(0.0, 0.7)) * 0.34, 2.0));
    vec3 nrm = normalize(vec3((n0 - nx) * relief, 1.0, (n0 - nz) * relief));
    float shade = dot(nrm, uSunDir) - uSunDir.y;
    vec3 salt = uSalt * uSaltLight * (0.95 + 0.07 * patchy + 0.08 * (fine - 0.5));
    salt *= 1.0 + shade * 0.22;
    salt = mix(salt, salt * vec3(0.86, 0.91, 1.0), clamp(-shade * 1.6, 0.0, 1.0));

    // Barro solo al pie de los volcanes...
    float ragged = noise(vec3(p * 0.06, 13.0)) - 0.5;
    float foot = 0.0;
    for (int i = 0; i < FEET; i++) {
      float d = length(p - uFoot[i].xy) / uFoot[i].z;
      foot = max(foot, smoothstep(1.45, 0.95, d + ragged * 0.55));
    }
    salt = mix(salt, vec3(0.46, 0.33, 0.25) * uSaltLight * (0.8 + 0.4 * fine), foot * 0.92);

    float water = 0.0, deep = 0.0, shore = -10.0, mud = 0.0, rim = 0.0;
    vec3 tint = vec3(0.0), shallow = vec3(0.0);
    for (int i = 0; i < LAKES; i++) {
      vec2 d = p - uLake[i].xy;
      float a = atan(d.y, d.x);
      float r = uLake[i].z * uSpread * (1.0 + uWob[i].x * sin(2.0 * a + uWob[i].y) + uWob[i].z * sin(3.0 * a + uWob[i].w));
      float edge = r - length(d);
      float m = smoothstep(-0.25, 0.45, edge);
      if (m > water) {
        water = m; tint = uWater[i]; shallow = uShallow[i]; shore = edge;
        deep = smoothstep(0.02, 0.72, edge / r);
      }
      mud = max(mud, smoothstep(-3.8, -0.9, edge) * (1.0 - m));
      rim = max(rim, smoothstep(-1.1, -0.2, edge) * (1.0 - m));
    }
    // ...y en manchas junto a la orilla, con un filo de sal viva contra el agua.
    float blot = smoothstep(0.36, 0.72, noise(vec3(p * 0.45, 17.0)));
    salt = mix(salt, vec3(0.58, 0.43, 0.29) * uSaltLight, mud * blot * 0.8);
    salt = mix(salt, uSalt * uSaltLight * 1.06, rim * 0.85);

    // En estación húmeda quedan paños mojados que devuelven el cielo.
    vec3 bounce = reflect(view, nrm);
    float graze = pow(1.0 - clamp(-view.y, 0.0, 1.0), 3.0);
    float gloss = smoothstep(0.42, 0.66, noise(vec3(p * 0.13, 19.0))) * uWet * (1.0 - foot);
    if (gloss > 0.001) {
      salt = mix(salt, skyColor(normalize(vec3(bounce.x, abs(bounce.y), bounce.z))), gloss * (0.14 + 0.34 * graze));
    }
    salt += vec3(1.0, 0.94, 0.82) * pow(max(0.0, dot(bounce, uSunDir)), 28.0) * 0.3 * uWet * uDay * (1.0 - uCloud);

    float low = noise(vec3(p * 0.085, 7.0));
    float film = smoothstep(-0.05, 0.05, uFlood * 1.2 - low - 0.1);
    film = max(film, smoothstep(0.85, 1.0, uFlood)) * step(0.001, uFlood);

    float calm = 1.0 - 0.6 * film;
    vec2 wave = vec2(noise(vec3(p * 0.9 + uTime * 0.3, uTime * 0.25)), noise(vec3(p * 0.9 - uTime * 0.27, 5.0))) - 0.5;
    wave *= uRipple * calm;
    vec3 mirrorDir = normalize(vec3(view.x + wave.x, max(0.02, -view.y + wave.y * 0.5), view.z + wave.y));
    vec3 refl = skyColor(mirrorDir) * (1.0 + 0.6 * uStars);
    float fres = 0.3 + 0.7 * pow(1.0 - abs(view.y), 2.0);

    vec3 pool = mix(shallow, tint, deep) * (0.25 + 0.75 * uLight);
    pool = mix(pool, refl, fres * (0.08 + 0.42 * deep)) + refl * 0.05;
    // En la orilla se ve el fondo blanco.
    pool = mix(salt * vec3(0.72, 0.98, 0.93), pool, smoothstep(0.0, 1.4, shore));
    vec3 sheet = mix(salt * 0.3, refl * 1.15, 0.8);
    vec3 col = mix(salt, sheet, film);
    col = mix(col, pool, water);
    // Las estrellas reflejadas se leen más que el resto del cielo.
    if (uStars > 0.01) {
      vec3 starDir = normalize(vec3(view.x + wave.x * 0.2, max(0.02, -view.y + wave.y * 0.1), view.z + wave.y * 0.2));
      col += starField(starDir * 0.72) * max(water, film) * 1.3; // algo más grandes que arriba
    }
    // Donde hay agua se trasluce lo que se refleja debajo.
    float alpha = 1.0 - max(water * (0.14 + 0.38 * deep), film * (1.0 - water) * 0.48);

    float cover = uSnow * smoothstep(0.30, 0.72, noise(vec3(p * 0.27, 11.0))) * (1.0 - water) * (1.0 - film);
    col = mix(col, vec3(1.0, 1.02, 1.08) * uSaltLight, cover);

    float dist = length(vPos - cameraPosition);
    float haze = 1.0 - exp(-pow(dist * uFog, 2.0));
    col = mix(col, uHaze, haze);
    gl_FragColor = vec4(col, mix(alpha, 1.0, haze));
  }`

// Crestas de sal: casi del color de la costra; se leen por su cara en sombra y
// por la sombra que tiran al suelo, que sigue al sol.
const CRUST_VERT = `
  attribute float aRise; attribute float aCrack; attribute float aShadow; attribute vec2 aSide; attribute vec2 aCast;
  uniform vec3 uSunDir, uSalt, uSaltLight; uniform float uRadius, uWet;
  varying vec4 vColor;
  void main(){
    float fade = 1.0 - smoothstep(uRadius * 0.55, uRadius * 0.95, length(position.xz));
    float grown = aCrack * (1.0 - 0.3 * uWet);
    vec2 sun = normalize(uSunDir.xz + vec2(0.00001));
    vec3 p = position;
    p.y = 0.02 + aRise * grown;
    p.xz -= sun * (aCast.x * 1.2 + aCast.y * min(4.0, 1.8 / max(uSunDir.y, 0.2))) * grown;

    float lit = dot(aSide, sun);
    vec3 base = uSalt * uSaltLight;
    float top = step(0.001, aRise);
    vec3 dim = base * vec3(0.62, 0.71, 0.92);
    vec3 bright = base * mix(1.0, 1.1, top);
    vec3 col = mix(bright, dim, clamp(-lit * 1.4, 0.0, 1.0) * mix(0.55, 1.0, top));
    float alpha = aCrack * fade;
    if (aShadow > 0.5) {
      col = base * vec3(0.52, 0.62, 0.86);
      alpha *= 0.85 * (1.0 - 0.25 * uWet) * (aShadow > 1.5 ? 0.15 : 1.0);
    }
    vColor = vec4(col, alpha);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`
const CRUST_FRAG = `
  varying vec4 vColor;
  void main(){
    if (vColor.a < 0.02) discard;
    gl_FragColor = vColor;
  }`

// Material iluminado de animales, rocas y volcanes (sin luces de three).
const LIT_VERT = `
  varying vec3 vC; varying vec3 vN; varying vec3 vPos;
  void main(){
    vec4 local = vec4(position, 1.0);
    vec3 n = normal;
    vC = vec3(1.0);
    #ifdef USE_COLOR
      vC *= color;
    #endif
    #ifdef USE_INSTANCING
      mat3 m = mat3(instanceMatrix);
      n = m * (normal / max(vec3(0.000001), vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))));
      local = instanceMatrix * local;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vC *= instanceColor;
    #endif
    vec4 world = modelMatrix * local;
    vPos = world.xyz;
    vN = n;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
const LIT_FRAG = `
  uniform vec3 uSunDir, uSun, uAmb, uHaze; uniform float uFog, uDim, uHazeK;
  varying vec3 vC; varying vec3 vN; varying vec3 vPos;
  void main(){
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    float lit = max(0.0, dot(n, uSunDir));
    vec3 col = vC * (uAmb * (0.8 + 0.2 * n.y) + uSun * lit) * uDim;
    float dist = length(vPos - cameraPosition);
    col = mix(col, uHaze, (1.0 - exp(-pow(dist * uFog, 2.0))) * uHazeK);
    gl_FragColor = vec4(col, 1.0);
  }`

// Manchas blandas para vapor y camanchaca.
const PUFF_VERT = `
  attribute float aSize; attribute float aAlpha; attribute float aSeed;
  uniform float uProj; varying float vA; varying float vSeed;
  void main(){
    vA = aAlpha; vSeed = aSeed;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uProj / max(-mv.z, 0.001), 0.0, 480.0);
    gl_Position = projectionMatrix * mv;
  }`
const PUFF_FRAG = `
  precision mediump float;
  uniform vec3 uColor; varying float vA; varying float vSeed;
  void main(){
    vec2 uv = gl_PointCoord - 0.5;
    float lump = sin(uv.x * 12.0 + vSeed * 31.0) * sin(uv.y * 10.0 + vSeed * 47.0);
    float d = length(uv) * 2.0 + lump * 0.16;
    float a = smoothstep(1.0, 0.15, d) * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor * (1.0 + lump * 0.18), a);
  }`

const GRASS_VERT = `
  attribute float aTip; uniform float uTime; uniform vec2 uWind;
  varying float vTip;
  void main(){
    vTip = aTip;
    vec3 p = position;
    float sway = 0.12 + 0.07 * sin(uTime * 2.3 + position.x * 0.7 + position.z * 0.9);
    p.xz += uWind * sway * aTip;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`
const GRASS_FRAG = `
  uniform vec3 uLight; varying float vTip;
  void main(){
    gl_FragColor = vec4(mix(vec3(0.34, 0.24, 0.08), vec3(0.95, 0.76, 0.32), vTip) * uLight, 1.0);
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

export function createSalarScene(container, cfg, agentNames = []) {
  const rc = cfg.render
  const q = Math.random
  const baseOrbit = P.stage.camera.orbR
  let fitted = portraitOrbit(baseOrbit, container.clientWidth / container.clientHeight)

  const stage = createStage(container, {
    ...cfg,
    stage: { ...P.stage, camera: { ...P.stage.camera, orbR: fitted } },
  })
  const { scene, camera, controls } = stage

  const state = createSalar(P, slotClass, q)

  // ─── Uniforms compartidos ─────────────────────────────────────────────────
  const vec = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) })
  const sky = {
    uZenith: vec(), uHorizon: vec(), uGlow: vec(), uSunDir: vec(0.3, 0.8, -0.5),
    uStars: { value: 0 }, uCloud: { value: 0 }, uDay: { value: 1 }, uTime: { value: 0 },
  }
  const uLight = vec(1, 1, 1), uHaze = vec()
  const uSalt = vec(...SALT), uSaltLight = vec(1, 1, 1), uWet = { value: 1 }
  const lit = { uSunDir: sky.uSunDir, uSun: vec(0.7, 0.66, 0.6), uAmb: vec(0.6, 0.6, 0.66), uHaze, uFog: { value: 0.0022 } }
  const uProj = { value: 1000 }

  const litMaterial = (vertexColors, dim = 1, haze = 1) => new THREE.ShaderMaterial({
    uniforms: { ...lit, uDim: { value: dim }, uHazeK: { value: haze } },
    vertexShader: LIT_VERT, fragmentShader: LIT_FRAG, vertexColors, side: THREE.DoubleSide,
  })
  const instMat = litMaterial(false, 1, 0), instMirrorMat = litMaterial(false, 0.75, 0)
  const meshMat = litMaterial(true), meshMirrorMat = litMaterial(true, 0.75)
  const additiveLines = () => new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  })

  // Lo que se refleja: la misma geometría, cabeza abajo, bajo el agua.
  const mirror = new THREE.Group()
  mirror.name = 'reflejos'
  mirror.scale.y = -1
  scene.add(mirror)

  // ─── CIELO ────────────────────────────────────────────────────────────────
  const dome = new THREE.Mesh(new THREE.SphereGeometry(760, 32, 20), new THREE.ShaderMaterial({
    uniforms: sky, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
    side: THREE.BackSide, depthWrite: false, depthTest: false,
  }))
  dome.renderOrder = -10
  dome.frustumCulled = false
  scene.add(dome)

  // ─── SUELO: sal, lagunas y lámina de inundación ───────────────────────────
  const groundUniforms = {
    ...sky, uLight, uHaze,
    uLake: { value: P.lagoons.map((l) => new THREE.Vector4(l.x, l.z, l.r, 0)) },
    uWob: { value: P.lagoons.map((l) => new THREE.Vector4(l.w1, l.p1, l.w2, l.p2)) },
    uWater: { value: P.lagoons.map((l) => new THREE.Vector3(...TINTS[l.tint].deep)) },
    uShallow: { value: P.lagoons.map((l) => new THREE.Vector3(...TINTS[l.tint].shallow)) },
    uFoot: { value: VOLCANOES.map(([deg, dist, , base]) => new THREE.Vector3(...onPlain(deg, dist), base)) },
    uSalt, uSaltLight, uWet,
    uSpread: { value: 1 }, uFlood: { value: 0 }, uSnow: { value: 0 }, uFog: { value: 0.0022 }, uRipple: { value: 0.05 },
  }
  const ground = new THREE.Mesh(new THREE.CircleGeometry(540, 96), new THREE.ShaderMaterial({
    uniforms: groundUniforms, vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, transparent: true,
  }))
  ground.name = 'suelo'
  ground.rotation.x = -Math.PI / 2
  ground.renderOrder = 0
  ground.frustumCulled = false
  scene.add(ground)

  // ─── COSTRA: las crestas de los bordes y sus cristales ────────────────────
  const edges = state.crust.edges
  const cPos = [], cRise = [], cShadow = [], cSide = [], cCast = []
  const faces = [], shades = []
  const spans = []
  const vertex = (x, z, rise, sx, sz, shadow = 0, castW = 0, castH = 0) => {
    cPos.push(x, 0, z); cRise.push(rise); cSide.push(sx, sz); cShadow.push(shadow); cCast.push(castW, castH)
    return cRise.length - 1
  }
  const quad = (list, a, b, c, d) => list.push(a, b, c, a, c, d)
  edges.forEach((e, k) => {
    const from = cRise.length
    for (let j = 0; j + 1 < e.ridge.length; j++) {
      const a = e.ridge[j], b = e.ridge[j + 1]
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len
      // En un corte la cresta se hunde y se angosta hasta casi nada.
      const wa = a.h ? a.w : 0.03, wb = b.h ? b.w : 0.03
      for (const side of [-1, 1]) {
        const sx = nx * side, sz = nz * side
        quad(faces,
          vertex(a.x + sx * wa, a.z + sz * wa, 0, sx, sz), vertex(b.x + sx * wb, b.z + sz * wb, 0, sx, sz),
          vertex(b.x, b.z, b.h, sx, sz), vertex(a.x, a.z, a.h, sx, sz))
      }
      // Sombra: del pie de la cresta hacia el lado contrario al sol.
      quad(shades,
        vertex(a.x, a.z, 0, 0, 0, 1), vertex(b.x, b.z, 0, 0, 0, 1),
        vertex(b.x, b.z, 0, 0, 0, 2, b.h ? wb : 0, b.h), vertex(a.x, a.z, 0, 0, 0, 2, a.h ? wa : 0, a.h))
    }
    e.ridge.forEach((pt, j) => {
      if (!pt.crystal) return
      const turn = jitter(k, j) * TAU, r = 0.12 + pt.crystal * 0.26
      const cx = pt.x + (jitter(j, k) - 0.5) * pt.w, cz = pt.z + (jitter(k + 7, j) - 0.5) * pt.w
      const tipX = cx + (jitter(k, j + 3) - 0.5) * r, tipZ = cz + (jitter(k + 3, j) - 0.5) * r
      for (let f = 0; f < 3; f++) {
        const a0 = turn + (f / 3) * TAU, a1 = turn + ((f + 1) / 3) * TAU, mid = (a0 + a1) / 2
        const sx = Math.cos(mid), sz = Math.sin(mid)
        faces.push(
          vertex(cx + Math.cos(a0) * r, cz + Math.sin(a0) * r, 0, sx, sz),
          vertex(cx + Math.cos(a1) * r, cz + Math.sin(a1) * r, 0, sx, sz),
          vertex(tipX, tipZ, pt.h + pt.crystal * 0.38, sx, sz))
      }
    })
    spans.push(from, cRise.length)
  })
  const crack = new Float32Array(cRise.length)
  const crustGeo = new THREE.BufferGeometry()
  crustGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3))
  crustGeo.setAttribute('aRise', new THREE.Float32BufferAttribute(cRise, 1))
  crustGeo.setAttribute('aShadow', new THREE.Float32BufferAttribute(cShadow, 1))
  crustGeo.setAttribute('aSide', new THREE.Float32BufferAttribute(cSide, 2))
  crustGeo.setAttribute('aCast', new THREE.Float32BufferAttribute(cCast, 2))
  crustGeo.setAttribute('aCrack', new THREE.BufferAttribute(crack, 1))
  crustGeo.setIndex(shades.concat(faces)) // las sombras primero, debajo
  const crust = new THREE.Mesh(crustGeo, new THREE.ShaderMaterial({
    uniforms: { uSunDir: sky.uSunDir, uSalt, uSaltLight, uWet, uRadius: { value: P.crust.radius } },
    vertexShader: CRUST_VERT, fragmentShader: CRUST_FRAG, transparent: true, side: THREE.DoubleSide,
  }))
  crust.name = 'costra'
  crust.renderOrder = 1
  crust.frustumCulled = false
  scene.add(crust)
  function drawCrust() {
    for (let k = 0; k < edges.length; k++) crack.fill(edges[k].crack, spans[k * 2], spans[k * 2 + 1])
    crustGeo.attributes.aCrack.needsUpdate = true
  }

  // ─── VOLCANES nevados, con su reflejo ─────────────────────────────────────
  function volcanoGeometry(height, base, seed, snowline) {
    const SEG = 46, RINGS = 14
    const pos = [], col = []
    const ridge = (i) => jitter(i % SEG, seed) - 0.5 + 0.6 * Math.sin((i / SEG) * TAU * 5 + seed)
    const vertex = (i, j) => {
      const t = j / RINGS, a = (i / SEG) * TAU
      const r = lerp(base, base * 0.11, Math.pow(t, 0.72)) * (1 + ridge(i) * 0.14 * (1 - t))
      const y = height * Math.pow(t, 1.12) * (1 + (jitter((i % SEG) * 31 + j, seed) - 0.5) * 0.05)
      const snow = t > snowline + ridge(i) * 0.14 + (jitter((i % SEG) + j * 57, seed + 1) - 0.5) * 0.12
      const shade = 0.75 + 0.5 * jitter((i % SEG) * 13 + j * 7, seed + 2)
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r)
      if (snow) col.push(0.90, 0.93, 1.0)
      else col.push((0.26 + 0.10 * t) * shade, (0.15 + 0.05 * t) * shade, (0.15 + 0.07 * t) * shade)
    }
    for (let j = 0; j < RINGS; j++) {
      for (let i = 0; i < SEG; i++) {
        vertex(i, j); vertex(i, j + 1); vertex(i + 1, j + 1)
        vertex(i, j); vertex(i + 1, j + 1); vertex(i + 1, j)
      }
    }
    for (let i = 0; i < SEG; i++) { // cráter
      vertex(i, RINGS)
      pos.push(0, height * 0.93, 0); col.push(0.14, 0.09, 0.09)
      vertex(i + 1, RINGS)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.computeVertexNormals()
    return geo
  }
  VOLCANOES.forEach(([deg, dist, height, base, snowline], i) => {
    const geo = volcanoGeometry(height, base, i + 3, snowline)
    const [vx, vz] = onPlain(deg, dist)
    for (const [parent, material, name] of [[scene, meshMat, 'volcan'], [mirror, meshMirrorMat, 'reflejo-volcan']]) {
      const mesh = new THREE.Mesh(geo, material)
      mesh.name = name
      mesh.position.set(vx, 0, vz)
      parent.add(mesh)
    }
  })

  // ─── ROQUERÍO, llaretas, paja brava y bocas de géiser ─────────────────────
  const paint = (geo, color, spread, seed) => {
    const n = geo.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const k = 1 - spread / 2 + spread * jitter((i / 3) | 0, seed)
      col.set([color[0] * k, color[1] * k, color[2] * k], i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geo.computeVertexNormals()
    return geo
  }
  function lumpy(detail, amount, seed) {
    const geo = new THREE.IcosahedronGeometry(1, detail)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      // Mismo vértice, mismo factor: la malla no se abre.
      const k = 1 + amount * (jitter(Math.round(x * 97) + Math.round(y * 89) * 3 + Math.round(z * 83) * 7, seed) - 0.5)
      pos.setXYZ(i, x * k, y * k, z * k)
    }
    return geo
  }
  const place = (geo, x, y, z, sx, sy, sz, turn = 0) => {
    const mesh = new THREE.Mesh(geo, meshMat)
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sz)
    mesh.rotation.y = turn
    scene.add(mesh)
    return mesh
  }
  const rocks = [0, 1, 2].map((i) => paint(lumpy(1, 0.55, i + 11), [0.46, 0.30, 0.20], 0.6, i))
  P.fauna.vizcacha.rocks.forEach(([x, z], i) => {
    place(rocks[i % 3], x, 0.4, z, 2.1, 1.3, 2.1, i * 1.7)
    place(rocks[(i + 1) % 3], x - 1.9, 0.3, z + 1.4, 1.3, 1.0, 1.3, i * 2.3)
    place(rocks[(i + 2) % 3], x - 2.2, 0.2, z - 1.2, 0.9, 0.7, 0.9, i * 0.9)
  })
  const onDry = (x, z) => P.lagoons.every((l) => Math.hypot(x - l.x, z - l.z) > l.r * P.water.spreadWet * 1.25)
  const yareta = paint(lumpy(3, 0.22, 21), [0.34, 0.62, 0.14], 0.55, 5)
  for (let i = 0, placed = 0; i < 200 && placed < 18; i++) {
    const a = jitter(i, 31) * TAU, r = 23 + jitter(i, 32) * 34
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (!onDry(x, z)) continue
    placed++
    const s = 0.8 + jitter(i, 33) * 1.6
    place(yareta, x, 0, z, s * 1.25, s * 0.72, s, a)
  }

  const blades = [], tips = []
  for (let i = 0, tufts = 0; i < 1400 && tufts < 300; i++) {
    // Más tupida cerca de las praderas de las vicuñas.
    const home = P.fauna.vicunas.pastures[i % P.fauna.vicunas.pastures.length]
    const nearPasture = i % 2 === 0
    const a = jitter(i, 41) * TAU
    const r = nearPasture ? jitter(i, 42) * 11 : 22 + jitter(i, 42) * 40
    const x = (nearPasture ? home[0] : 0) + Math.cos(a) * r
    const z = (nearPasture ? home[1] : 0) + Math.sin(a) * r
    if (!onDry(x, z)) continue
    tufts++
    const tall = 0.8 + jitter(i, 43) * 1.3
    for (let b = 0; b < 13; b++) {
      const ang = (b / 13) * TAU + jitter(i, b), lean = 0.25 + jitter(b, i) * 0.75
      const bx = x + Math.cos(ang) * 0.25, bz = z + Math.sin(ang) * 0.25
      blades.push(bx, 0, bz, bx + Math.cos(ang) * lean, tall * (0.6 + 0.4 * jitter(i + b, 7)), bz + Math.sin(ang) * lean)
      tips.push(0, 1)
    }
  }
  const grassGeo = new THREE.BufferGeometry()
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3))
  grassGeo.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1))
  const grassUniforms = { uTime: sky.uTime, uWind: { value: new THREE.Vector2() }, uLight }
  const grass = new THREE.LineSegments(grassGeo, new THREE.ShaderMaterial({
    uniforms: grassUniforms, vertexShader: GRASS_VERT, fragmentShader: GRASS_FRAG,
  }))
  grass.frustumCulled = false
  scene.add(grass)

  const mound = paint(new THREE.CylinderGeometry(0.75, 2.3, 0.9, 18, 2, true).toNonIndexed(), [0.80, 0.70, 0.55], 0.35, 9)
  const vent = paint(new THREE.CircleGeometry(0.75, 18).toNonIndexed(), [0.20, 0.70, 0.68], 0.2, 10)
  for (const [x, z] of P.geysers.spots) {
    place(mound, x, 0.45, z, 1, 1, 1)
    place(vent, x, 0.82, z, 1, 1, 1).rotation.x = -Math.PI / 2
  }

  // ─── ANIMALES: cada uno es un puñado de figuras de caras planas. Lo que lo hace
  // reconocible no es el detalle sino la silueta: el cuello del flamenco, las orejas
  // de la vicuña, la cola del zorro.
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler()
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3()

  function puppets(name, geometry, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, instMat, capacity)
    const white = new THREE.Color(1, 1, 1)
    for (let i = 0; i < capacity; i++) mesh.setColorAt(i, white)
    const copy = new THREE.InstancedMesh(geometry, instMirrorMat, capacity)
    copy.instanceMatrix = mesh.instanceMatrix
    copy.instanceColor = mesh.instanceColor
    mesh.name = name
    copy.name = `reflejo-${name}`
    mesh.frustumCulled = copy.frustumCulled = false
    scene.add(mesh)
    mirror.add(copy)
    let n = 0
    return {
      begin() { n = 0 },
      put(x, y, z, quat, sx, sy, sz, color, k) {
        if (n >= capacity) return
        mesh.setMatrixAt(n, _m.compose(_p.set(x, y, z), quat, _s.set(sx, sy, sz)))
        const c = mesh.instanceColor.array, j = n * 3
        c[j] = color[0] * k; c[j + 1] = color[1] * k; c[j + 2] = color[2] * k
        n++
      },
      commit() {
        mesh.count = copy.count = n
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor.needsUpdate = true
      },
    }
  }
  const rods = puppets('animales-palos', faceted(new THREE.CylinderGeometry(0.85, 1, 1, 4, 1).translate(0, 0.5, 0)), 760)
  const cones = puppets('animales-conos', faceted(new THREE.ConeGeometry(1, 1, 4).translate(0, 0.5, 0)), 260)
  const gems = puppets('animales-gemas', faceted(new THREE.OctahedronGeometry(1)), 380)
  const cubes = puppets('animales-cubos', faceted(new THREE.BoxGeometry(2, 2, 2)), 80)
  const crystals = puppets('animales-cristales', faceted(new THREE.IcosahedronGeometry(1)), 40)
  const batches = [rods, cones, gems, cubes, crystals]

  // Alas: triángulos sueltos, reescritos en cada cuadro.
  const WING_MAX = 420
  const wingPos = new Float32Array(WING_MAX * 9), wingNrm = new Float32Array(WING_MAX * 9), wingCol = new Float32Array(WING_MAX * 9)
  const wingGeo = new THREE.BufferGeometry()
  wingGeo.setAttribute('position', new THREE.BufferAttribute(wingPos, 3))
  wingGeo.setAttribute('normal', new THREE.BufferAttribute(wingNrm, 3))
  wingGeo.setAttribute('color', new THREE.BufferAttribute(wingCol, 3))
  for (const [parent, material] of [[scene, meshMat], [mirror, meshMirrorMat]]) {
    const mesh = new THREE.Mesh(wingGeo, material)
    mesh.frustumCulled = false
    parent.add(mesh)
  }
  let wings = 0

  // La pose del animal que se está dibujando: origen, rumbo y tamaño.
  let ox = 0, oy = 0, oz = 0, sh = 0, ch = 1, size = 1, yaw = 0, glow = 1
  function pose(x, y, z, heading, scale, flash) {
    ox = x; oy = y; oz = z
    yaw = heading; sh = Math.sin(heading); ch = Math.cos(heading)
    size = scale; glow = 1 + flash * 0.75
  }
  // De coordenadas del animal (adelante, arriba, costado) a las del mundo.
  const wx = (f, s) => ox + (sh * f + ch * s) * size
  const wy = (u) => oy + u * size
  const wz = (f, s) => oz + (ch * f - sh * s) * size

  function bar(batch, color, r, f1, u1, s1, f2, u2, s2) {
    const ax = wx(f1, s1), ay = wy(u1), az = wz(f1, s1)
    _d.set(wx(f2, s2) - ax, wy(u2) - ay, wz(f2, s2) - az)
    const len = _d.length()
    if (len < 1e-5) return
    _q.setFromUnitVectors(UP, _d.divideScalar(len))
    batch.put(ax, ay, az, _q, r * size, len, r * size, color, glow)
  }
  const rod = (color, r, f1, u1, s1, f2, u2, s2) => bar(rods, color, r, f1, u1, s1, f2, u2, s2)
  const cone = (color, r, f1, u1, s1, f2, u2, s2) => bar(cones, color, r, f1, u1, s1, f2, u2, s2)
  const solid = (batch) => (color, f, u, s, across, high, long, pitch = 0) => {
    _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'))
    batch.put(wx(f, s), wy(u), wz(f, s), _q, across * size, high * size, long * size, color, glow)
  }
  const gem = solid(gems), cube = solid(cubes), crystal = solid(crystals)
  function corner(v, x, y, z, color) {
    const j = wings * 9 + v * 3
    wingPos[j] = x; wingPos[j + 1] = y; wingPos[j + 2] = z
    wingNrm[j] = _d.x; wingNrm[j + 1] = _d.y; wingNrm[j + 2] = _d.z
    wingCol[j] = color[0] * glow; wingCol[j + 1] = color[1] * glow; wingCol[j + 2] = color[2] * glow
  }
  function tri(color, f1, u1, s1, f2, u2, s2, f3, u3, s3) {
    if (wings >= WING_MAX) return
    const ax = wx(f1, s1), ay = wy(u1), az = wz(f1, s1)
    const bx = wx(f2, s2), by = wy(u2), bz = wz(f2, s2)
    const cx = wx(f3, s3), cy = wy(u3), cz = wz(f3, s3)
    _d.set(bx - ax, by - ay, bz - az).cross(_p.set(cx - ax, cy - ay, cz - az)).normalize()
    // La cara de arriba es la del frente: si el triángulo venía al revés, se voltea.
    const flipped = _d.y < 0
    if (flipped) _d.negate()
    corner(0, ax, ay, az, color)
    corner(flipped ? 2 : 1, bx, by, bz, color)
    corner(flipped ? 1 : 2, cx, cy, cz, color)
    wings++
  }

  // El cuello del flamenco es una curva: se mezclan tres posturas.
  const NECK_UP = [1.0, 3.6, 2.0, 4.0, 0.2, 5.2, 1.25, 5.95]
  const NECK_DOWN = [1.0, 3.5, 2.5, 3.9, 2.7, 2.1, 2.0, 0.55]
  const NECK_FLY = [1.0, 3.45, 1.9, 3.6, 2.6, 3.8, 3.6, 3.75]
  const neckPose = new Float32Array(8)
  const bez = (a, b, c, d, t) => {
    const u = 1 - t
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
  }

  function drawFlamingo(b, walking, flash) {
    const fly = b.open
    pose(b.x, b.y, b.z, b.heading, lerp(1, 0.78, fly), flash)
    for (let k = 0; k < 8; k++) neckPose[k] = lerp(lerp(NECK_UP[k], NECK_DOWN[k], b.neck), NECK_FLY[k], fly)

    // Patas largas, con la articulación hacia atrás; en vuelo van estiradas.
    for (let l = 0; l < 2; l++) {
      const s = l ? 0.27 : -0.27
      const step = b.stride + l * Math.PI
      const swing = Math.sin(step) * 0.6 * walking, lift = Math.max(0, Math.cos(step)) * 0.45 * walking
      const kf = lerp(-0.55 + swing * 0.4, -2.0, fly), ku = lerp(1.6 + lift * 0.5, 3.0, fly)
      const ff = lerp(0.05 + swing, -3.6, fly), fu = lerp(0.06 + lift, 2.95, fly)
      rod(LEG, 0.095, -0.15, 2.95, s, kf, ku, s)
      gem(ROSE, kf, ku, s, 0.24, 0.24, 0.24)
      rod(LEG, 0.08, kf, ku, s, ff, fu, s)
      rod(LEG, 0.07, ff, fu, s, ff + lerp(0.5, -0.4, fly), fu, s)
    }

    // El cuerpo es un rombo grande y otro claro en el pecho.
    gem(PINK, -0.25, 3.35, 0, 0.95, 1.0, 1.75, -0.08)
    gem(PINK_LIGHT, 0.75, 3.4, 0, 0.55, 0.62, 0.75)
    cone(BLACK, 0.42, -1.35, 3.4, 0, -2.6, 3.05, 0)
    const folded = 1 - fly
    if (folded > 0.2) {
      for (let l = 0; l < 2; l++) {
        const s = l ? 1 : -1
        // Ala plegada: dos triángulos sobre el costado.
        const w = 1.02 * s
        tri(ROSE, 0.7, 3.75, 0.55 * s, -0.5, 4.05 - 0.5 * fly, 0.7 * s, -0.4, 3.0, w)
        tri(PINK_LIGHT, -0.5, 4.05 - 0.5 * fly, 0.7 * s, -1.5, 3.6, 0.6 * s, -0.4, 3.0, w)
        tri(BLACK, -1.2, 3.75, 0.6 * s, -2.3, 3.35, 0.3 * s, -1.0, 3.2, 0.8 * s)
      }
    }

    // Cuello y cabeza: al filtrar barre de lado; en la marcha gira la cabeza.
    let pf = neckPose[0], pu = neckPose[1], ps = 0
    for (let k = 1; k <= 7; k++) {
      const t = k / 7
      const f = bez(neckPose[0], neckPose[2], neckPose[4], neckPose[6], t)
      const u = bez(neckPose[1], neckPose[3], neckPose[5], neckPose[7], t)
      const s = b.head * t * t * 0.9
      // Un collar de rombos: el hilo apenas los une y la curva la dibujan ellos.
      rod(ROSE, 0.06, pf, pu, ps, f, u, s)
      const bead = 0.42 - 0.17 * t
      if (k < 7) gem(k % 2 ? PINK : PINK_LIGHT, f, u, s, bead, bead, bead)
      pf = f; pu = u; ps = s
    }
    gem(PINK_LIGHT, pf, pu, ps, 0.40, 0.40, 0.52)
    // Pico quebrado: pálido en la base y negro en la punta; al filtrar va invertido.
    const down = b.neck * folded
    const turn = Math.sin(b.head) * 0.5 * (1 - down)
    const mf = pf + lerp(0.5, -0.42, down), mu = pu + lerp(-0.14, -0.16, down), ms = ps + turn
    rod(BILL, 0.2, pf + lerp(0.2, -0.05, down), pu - 0.04, ps, mf, mu, ms)
    cone(BLACK, 0.2, mf, mu, ms, mf + lerp(0.26, -0.34, down), mu + lerp(-0.42, 0.04, down), ms + turn * 0.5)

    if (fly > 0.05) {
      const flap = Math.sin(b.flap) * fly
      for (let l = 0; l < 2; l++) {
        const s = l ? 1 : -1
        const mid = 2.0 * fly * s, end = 3.4 * fly * s
        const mu2 = 3.55 + flap * 1.2, tu = 3.5 + flap * 2.3
        tri(PINK, 0.6, 3.6, 0.45 * s, -0.7, 3.5, 0.45 * s, 0.25, mu2, mid)
        tri(ROSE, -0.7, 3.5, 0.45 * s, -0.85, mu2, mid, 0.25, mu2, mid)
        tri(BLACK, -0.7, 3.5, 0.45 * s, -1.35, mu2 - 0.1, mid, -0.85, mu2, mid)
        tri(PINK_LIGHT, 0.25, mu2, mid, -0.85, mu2, mid, -0.1, (mu2 + tu) / 2, (mid + end) / 2)
        tri(BLACK, -0.85, mu2, mid, -1.2, tu, end, -0.1, (mu2 + tu) / 2, (mid + end) / 2)
      }
    }
  }

  function drawVicuna(v, walking, flash) {
    pose(v.x, 0, v.z, v.heading, 0.95, flash)
    for (let l = 0; l < 4; l++) {
      const front = l < 2, s = l % 2 ? 0.38 : -0.38
      const swing = Math.sin(v.stride + (front ? 0 : Math.PI) + (l % 2) * Math.PI) * 0.55 * walking
      const hip = front ? 0.85 : -0.95
      // Muslo en punta y caña recta.
      cone(TAWNY, 0.3, hip, 2.2, s, hip + swing * 0.4, 0.95, s)
      rod(CREAM, 0.12, hip + swing * 0.4, 1.15, s, hip + swing, 0.08, s)
      gem(HOOF, hip + swing, 0.12, s, 0.17, 0.14, 0.2)
    }
    // Un bloque canela sobre otro crema.
    cube(TAWNY, -0.05, 2.5, 0, 0.55, 0.42, 1.25)
    cube(CREAM, -0.05, 1.95, 0, 0.46, 0.16, 1.05)
    cone(CREAM, 0.36, 1.05, 2.5, 0, 1.25, 1.25, 0) // el mechón del pecho
    cone(CREAM, 0.24, -1.25, 2.75, 0, -1.75, 2.1, 0)
    // Cuello largo: abajo para pastar, erguido para vigilar.
    const hf = lerp(1.6, 2.15, v.graze), hu = lerp(4.7, 0.75, v.graze)
    cone(TAWNY, 0.5, 0.85, 2.45, 0, hf + 0.05, hu + 0.35, 0)
    cone(TAWNY, 0.36, hf - 0.2, hu + 0.12, 0, hf + 0.95, hu - lerp(0.12, 0.3, v.graze), 0)
    for (let l = 0; l < 2; l++) {
      const s = l ? 0.18 : -0.18
      cone(TAWNY, 0.13, hf - 0.05, hu + 0.15, s, hf - 0.2, hu + 1.05, s * 2)
    }
  }

  function drawFox(fox, walking, flash) {
    const leap = fox.mode === 'pounce' ? Math.sin(Math.min(1, 1 - fox.timer / P.fauna.fox.pounceMax) * Math.PI) * 1.6 : 0
    pose(fox.x, leap, fox.z, fox.heading, 1.25, flash)
    const low = fox.crouch * 0.55
    for (let l = 0; l < 4; l++) {
      const front = l < 2, s = l % 2 ? 0.27 : -0.27
      const swing = Math.sin(fox.stride * 1.3 + (front ? 0 : Math.PI) + (l % 2) * Math.PI) * 0.5 * walking
      const hip = front ? 0.65 : -0.65
      cone(RUST, 0.24, hip, 1.2 - low, s, hip + swing * 0.5, 0.45 - low * 0.4, s)
      rod(GRIZZLE, 0.1, hip + swing * 0.5, 0.62 - low * 0.5, s, hip + swing, 0.03, s)
    }
    // Todo él son puntas: el cuerpo, una cuña hacia adelante.
    cone(RUST, 0.62, -1.05, 1.25 - low, 0, 1.35, 1.45 - low, 0)
    cone(CREAM, 0.4, 0.35, 1.05 - low, 0, 1.15, 1.75 - low * 1.4, 0)
    const hu = 1.95 - low * 1.7
    cone(RUST, 0.52, 0.95, hu + 0.05, 0, 2.3, hu - 0.18, 0)
    gem(DARK, 2.28, hu - 0.17, 0, 0.12, 0.12, 0.12)
    for (let l = 0; l < 2; l++) {
      const s = l ? 0.26 : -0.26
      cone(RUST, 0.22, 1.12, hu + 0.2, s, 1.0, hu + 1.15, s * 1.5)
    }
    // La cola, un rombo largo de punta negra, casi tan grande como el cuerpo.
    const wag = Math.sin(sky.uTime.value * 3) * 0.25
    gem(RUST, -1.75, 1.15 - low * 0.8, wag * 0.5, 0.42, 0.42, 1.05)
    cone(DARK, 0.3, -2.3, 1.12 - low * 0.8, wag * 0.8, -3.2, 1.25 - low * 0.8, wag * 1.4)
    if (fox.carry) { // la presa en el hocico
      crystal(FLUFF, 2.15, hu - 0.45, 0, 0.55, 0.28, 0.3)
      rod(FLUFF, 0.08, 2.15, hu - 0.45, -0.45, 2.1, hu - 1.25, -0.7)
    }
  }

  function drawVizcacha(v) {
    if (v.mode === 'hidden' || v.mode === 'gone') return
    // Sobre la roca; al saltar describe un arco.
    const hop = v.mode === 'hop' ? Math.sin(v.hop * Math.PI) * 1.8 : 0
    pose(v.x, 1.55 + hop, v.z, v.heading, 1.35, 0)
    crystal(FLUFF, -0.1, 0.5, 0, 0.56, 0.56, 0.68)
    gem(FLUFF, 0.5, 0.95, 0, 0.42, 0.42, 0.5)
    for (let l = 0; l < 2; l++) {
      const s = l ? 0.18 : -0.18
      gem(CREAM, 0.3, 1.65, s * 1.5, 0.13, 0.62, 0.17)
    }
    // Cola enroscada, en tres tramos.
    rod(GRIZZLE, 0.13, -0.6, 0.35, 0, -1.25, 0.5, 0)
    rod(DARK, 0.12, -1.25, 0.5, 0, -1.4, 1.2, 0)
    rod(DARK, 0.1, -1.4, 1.2, 0, -0.95, 1.45, 0)
  }

  function drawSuri(s) {
    const running = s.mode === 'run' ? 1 : s.mode === 'walk' ? 0.45 : 0
    const bob = Math.abs(Math.sin(s.stride)) * 0.25 * running
    pose(s.x, bob, s.z, s.heading, 1, 0)
    for (let l = 0; l < 2; l++) {
      const side2 = l ? 0.28 : -0.28
      const swing = Math.sin(s.stride + l * Math.PI) * running
      cone(FEATHER, 0.3, -0.1, 2.3, side2, -0.4 + swing * 0.6, 1.1, side2)
      rod(BILL, 0.09, -0.4 + swing * 0.6, 1.1, side2, swing * 1.3, 0.05, side2)
    }
    // Un cristal de plumas, con la falda clara atrás.
    crystal(FEATHER, -0.15, 2.5, 0, 0.92, 0.9, 1.3, 0.05)
    cone(CREAM, 0.7, -0.9, 2.65, 0, -2.3, 1.9, 0)
    const hf = lerp(1.3, 2.2, running), hu = lerp(4.6, 3.7, running)
    cone(FEATHER, 0.34, 0.6, 2.7, 0, hf, hu + 0.2, 0)
    gem(FEATHER, hf + 0.1, hu + 0.1, 0, 0.32, 0.3, 0.44)
    cone(BILL, 0.16, hf + 0.35, hu + 0.05, 0, hf + 0.95, hu - 0.08, 0)
  }

  function drawGull(g, flash) {
    pose(g.x, g.y, g.z, g.heading, 1.15, flash)
    gem(GULL, 0, 0, 0, 0.36, 0.36, 0.95)
    gem(DARK, 0.75, 0.14, 0, 0.27, 0.27, 0.32)
    cone(LEG, 0.1, 0.9, 0.12, 0, 1.25, 0.04, 0)
    cone(GULL, 0.2, -0.55, 0, 0, -1.25, 0.05, 0)
    const flap = Math.sin(g.flap) * 0.7
    for (let l = 0; l < 2; l++) {
      const s = l ? 1 : -1
      tri(GULL, 0.3, 0.05, 0.2 * s, -0.35, 0.05, 0.2 * s, 0.1, flap * 0.7, 1.4 * s)
      tri(GULL, -0.35, 0.05, 0.2 * s, -0.4, flap * 0.7, 1.4 * s, 0.1, flap * 0.7, 1.4 * s)
      tri(BLACK, 0.1, flap * 0.7, 1.4 * s, -0.4, flap * 0.7, 1.4 * s, -0.45, flap * 1.3, 2.5 * s)
    }
  }

  // Cuánto camina cada uno, medido por lo que de verdad se movió.
  const gait = new Map()
  function walking(c, dt) {
    let g = gait.get(c)
    if (!g) gait.set(c, (g = { x: c.x, z: c.z, amp: 0 }))
    const speed = Math.hypot(c.x - g.x, c.z - g.z) / dt
    g.x = c.x; g.z = c.z
    g.amp += (Math.min(1, speed / 0.6) - g.amp) * (1 - Math.exp(-6 * dt))
    return g.amp
  }

  // ─── ONDAS en el agua y pulso de cada individuo ───────────────────────────
  const ripples = createLineBuffer(1400, additiveLines())
  ripples.mesh.renderOrder = 2
  scene.add(ripples.mesh)
  const _c = [0, 0, 0]
  function ring(x, z, y, r, color, k, segs = 16) {
    _c[0] = color[0] * k; _c[1] = color[1] * k; _c[2] = color[2] * k
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU
      ripples.push(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r, _c, _c)
    }
  }

  const flashOf = []
  const slotsOf = (kind) => state.slots.flatMap((s, i) => (s.kind === kind ? [i] : []))
  const flamingoSlots = state.flamingoSlots, vicunaSlots = slotsOf('vicuna'), birdSlots = slotsOf('bird')
  const beat = (slots, k) => (k < slots.length ? flashOf[slots[k]] || 0 : 0)

  // La figura ciñe solo el CUERPO: cuello, patas, orejas y cola salen de ella, que es
  // lo que deja reconocer al animal. Se llama justo después de dibujarlo, así que usa
  // su misma pose. Medidas en unidades del animal.
  const cages = createCages(scene, { max: 40, width: 1.2 })
  function encase(kind, color, f, u, across, high, long, k, spin = 0) {
    cages.put(kind, {
      x: wx(f, 0), y: wy(u), z: wz(f, 0), fx: sh, fy: 0, fz: ch,
      across: across * size, high: high * size, long: long * size, spin,
    }, color, k)
  }
  const WRAP_PINK = [1.0, 0.80, 0.88], WRAP_GOLD = [1.0, 0.86, 0.50], WRAP_SKY = [0.70, 0.95, 1.0]

  function drawAnimals(dt, clock) {
    cages.begin()
    for (const b of batches) b.begin()
    ripples.begin()
    wings = 0
    const { birds } = state.flock
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i], flash = beat(flamingoSlots, i)
      const moving = walking(b, dt)
      drawFlamingo(b, state.flock.mode === 'march' ? 1 : moving, flash)
      encase('octa', WRAP_PINK, -0.35, 3.35, 1.25, 1.35, 2.3, 0.75 + flash * 0.5)
      if (b.y > 0) continue
      const t = (clock * 0.5 + jitter(i, 6)) % 1
      ring(b.x, b.z, 0.07, 0.5 + t * 1.5, RIPPLE, 0.20 * (1 - t))
      if (flash > 0.03) ring(b.x, b.z, 0.09, 1 + (1 - flash) * 2.4, BEAT_PINK, flash * 0.75)
    }
    const f = state.fauna
    for (let i = 0; i < f.vicunas.length; i++) {
      const v = f.vicunas[i], flash = beat(vicunaSlots, i)
      drawVicuna(v, walking(v, dt), flash)
      encase('box', WRAP_GOLD, -0.1, 2.3, 0.85, 0.95, 1.6, 0.8 + flash * 0.5)
      if (flash > 0.03) ring(v.x, v.z, 0.1, 1 + (1 - flash) * 2.2, BEAT_GOLD, flash * 0.6)
    }
    const foxBeat = flashOf[state.foxSlot] || 0
    drawFox(f.fox, walking(f.fox, dt), foxBeat)
    encase('wedge', BEAT_RUST, 0.05, 1.3 - f.fox.crouch * 0.55, 0.8, 0.75, 1.45, 0.9 + foxBeat * 0.5)
    if (foxBeat > 0.03) ring(f.fox.x, f.fox.z, 0.1, 1 + (1 - foxBeat) * 2.2, BEAT_RUST, foxBeat * 0.7)
    drawVizcacha(f.vizcacha)
    if (f.vizcacha.mode !== 'hidden' && f.vizcacha.mode !== 'gone') encase('octa', WRAP_GOLD, 0.05, 0.6, 0.85, 0.95, 1.15, 0.7)
    drawSuri(f.suri)
    encase('ico', WRAP_SKY, -0.25, 2.45, 1.15, 1.1, 1.65, 0.7, clock * 0.15)
    for (let i = 0; i < f.gulls.length; i++) {
      drawGull(f.gulls[i], beat(birdSlots, i))
      encase('octa', WRAP_SKY, 0, 0.05, 0.6, 0.6, 1.5, 0.8)
    }
    cages.commit()
    for (const b of batches) b.commit()
    ripples.commit()
    wingGeo.setDrawRange(0, wings * 3)
    wingGeo.attributes.position.needsUpdate = true
    wingGeo.attributes.normal.needsUpdate = true
    wingGeo.attributes.color.needsUpdate = true
  }

  // ─── VAPOR y CAMANCHACA ───────────────────────────────────────────────────
  function puffs(name, count, order) {
    const pos = new Float32Array(count * 3), psize = new Float32Array(count)
    const alpha = new Float32Array(count), seed = new Float32Array(count)
    for (let i = 0; i < count; i++) seed[i] = jitter(i, 51)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(psize, 1))
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    const uColor = vec(1, 1, 1)
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uProj, uColor }, vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG,
      transparent: true, depthWrite: false,
    }))
    points.name = name
    points.renderOrder = order
    points.frustumCulled = false
    scene.add(points)
    const commit = () => {
      for (const k of ['position', 'aSize', 'aAlpha']) geo.attributes[k].needsUpdate = true
    }
    return { points, pos, size: psize, alpha, uColor, commit }
  }

  const steam = puffs('vapor', state.geysers.capacity, 3)
  function drawSteam() {
    const g = state.geysers
    for (let i = 0; i < g.capacity; i++) {
      const alive = g.age[i] < g.life[i]
      const t = alive ? g.age[i] / g.life[i] : 1
      steam.pos[i * 3] = g.x[i]; steam.pos[i * 3 + 1] = g.y[i] + 0.6; steam.pos[i * 3 + 2] = g.z[i]
      steam.size[i] = alive ? 1.0 + t * 4.2 : 0
      steam.alpha[i] = alive ? (1 - t) * 0.34 : 0
    }
    steam.commit()
  }

  const MIST = 110
  const mist = puffs('camanchaca', MIST, 4)
  let driftX = 0, driftZ = 0
  const wrap = (v, half) => ((((v + half) % (half * 2)) + half * 2) % (half * 2)) - half
  function drawMist(amount) {
    mist.points.visible = amount > 0.02
    if (!mist.points.visible) return
    for (let i = 0; i < MIST; i++) {
      mist.pos[i * 3] = wrap(jitter(i, 52) * 140 - 70 + driftX * (0.6 + jitter(i, 55) * 0.6), 70)
      mist.pos[i * 3 + 1] = 1 + jitter(i, 54) * 7
      mist.pos[i * 3 + 2] = wrap(jitter(i, 53) * 140 - 70 + driftZ * (0.6 + jitter(i, 56) * 0.6), 70)
      mist.size[i] = 10 + jitter(i, 57) * 16
      mist.alpha[i] = amount * 0.085
    }
    mist.commit()
  }

  // ─── VIENTO BLANCO: sal y nieve barridas a ras de suelo ───────────────────
  const STREAKS = 700
  const gale = createLineBuffer(STREAKS, additiveLines())
  gale.mesh.name = 'ventisca'
  gale.mesh.renderOrder = 5
  scene.add(gale.mesh)
  const _c2 = [0, 0, 0], _black = [0, 0, 0]
  function drawGale(amount) {
    gale.begin()
    if (amount > 0.02) {
      const n = Math.floor(STREAKS * Math.min(1, amount))
      const w = state.wind
      const len = 0.55
      for (let i = 0; i < n; i++) {
        const k = 1.4 + jitter(i, 62) * 1.6
        const x = wrap(jitter(i, 60) * 120 - 60 + driftX * k * 3, 60)
        const z = wrap(jitter(i, 61) * 120 - 60 + driftZ * k * 3, 60)
        const y = 0.3 + Math.pow(jitter(i, 63), 2) * 11
        const b = (0.18 + jitter(i, 64) * 0.4) * amount
        _c2[0] = b; _c2[1] = b * 1.02; _c2[2] = b * 1.1
        gale.push(x, y, z, x - w.x * len * k, y, z - w.z * len * k, _c2, _black)
      }
    }
    gale.commit()
  }

  // ─── LLUVIA, NIEVE y RAYOS ────────────────────────────────────────────────
  const rain = createRain(scene, 70, 0, { height: 46, count: 1600 })
  const snow = createSnow(scene, 70, 0, uProj)
  rain.mesh.renderOrder = snow.mesh.renderOrder = 5
  rain.mesh.name = 'lluvia'
  snow.mesh.name = 'nieve'

  const bolt = new THREE.Group()
  bolt.name = 'rayo'
  bolt.visible = false
  scene.add(bolt)
  const boltLines = createLineBuffer(80, additiveLines())
  bolt.add(boltLines.mesh)
  const glowUniforms = { uColor: vec(0.65, 0.72, 1.0), uPower: { value: 0 } }
  const boltGlow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: glowUniforms, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  boltGlow.scale.setScalar(16)
  bolt.add(boltGlow)
  const BOLT_TOP = 58
  function drawBolt() {
    const b = state.bolt
    bolt.visible = b.age < P.storm.boltSec
    if (!bolt.visible) return
    const k = 1 - b.age / P.storm.boltSec
    boltLines.begin()
    _c2[0] = 0.8 * k; _c2[1] = 0.86 * k; _c2[2] = k
    let x = b.x + (jitter(b.seed, 1) - 0.5) * 14, y = BOLT_TOP, z = b.z + (jitter(b.seed, 2) - 0.5) * 14
    for (let i = 1; i <= 16; i++) {
      const t = i / 16
      const nx = i === 16 ? b.x : lerp(x, b.x, 0.25) + (jitter(b.seed + i, 3) - 0.5) * 6
      const nz = i === 16 ? b.z : lerp(z, b.z, 0.25) + (jitter(b.seed + i, 4) - 0.5) * 6
      const ny = BOLT_TOP * (1 - t)
      for (let o = -1; o <= 1; o++) boltLines.push(x + o * 0.18, y, z, nx + o * 0.18, ny, nz, _c2, _c2)
      if (i % 4 === 2) boltLines.push(nx, ny, nz, nx + (jitter(b.seed + i, 5) - 0.5) * 16, ny - 8, nz + (jitter(b.seed + i, 6) - 0.5) * 16, _c2, _black)
      x = nx; y = ny; z = nz
    }
    boltLines.commit()
    boltGlow.position.set(b.x, 1.5, b.z)
    boltGlow.quaternion.copy(camera.quaternion)
    glowUniforms.uPower.value = k * 0.9
  }

  // ─── Luz y clima, que cambian de a poco ───────────────────────────────────
  const air = { ...P.weathers.despejado }
  let snowCover = 0
  function updateSky(eco, step) {
    const s = state.sky
    const hour = (eco.phaseIndex ?? 6) + (eco.phaseT ?? 0)
    // El sol sale por el fondo y cruza; de noche, la misma dirección es la luna.
    const az = -Math.PI / 2 + (hour - 5) * 0.42
    const el = Math.max(0.16, Math.abs(s.el) * 1.05)
    sky.uSunDir.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize()

    const overcast = air.cloud
    mix3(sky.uZenith.value, [0.006, 0.010, 0.035], [0.025, 0.10, 0.28], s.day)
    const horizon = sky.uHorizon.value
    mix3(horizon, [0.030, 0.040, 0.095], [0.24, 0.42, 0.58], s.day)
    toward(horizon, [0.46, 0.24, 0.32], s.dawn * 0.65)
    toward(horizon, [0.52, 0.22, 0.14], s.dusk * 0.65)
    toward(horizon, [0.36, 0.39, 0.45], Math.max(air.whiteout, air.mist * 0.8) * (0.25 + 0.75 * s.day))
    mix3(sky.uGlow.value, [1.0, 0.42, 0.40], [1.0, 0.36, 0.10], s.dusk > s.dawn ? 1 : 0)
      .multiplyScalar(Math.max(s.dawn, s.dusk) * (1 - overcast * 0.7) * 0.55)
    sky.uStars.value = s.stars * Math.max(0, 1 - overcast * 1.1)
    sky.uCloud.value = overcast
    sky.uDay.value = s.day

    const tint = eco.light ?? [1, 1, 1]
    const gain = 0.82 + 0.18 * (eco.gain ?? 1)
    const dim = (1 - overcast * 0.28) * gain
    mix3(uLight.value, [0.27, 0.31, 0.50], [1.02, 0.98, 0.92], s.day)
    toward(uLight.value, [tint[0], tint[1], tint[2]], 0.3 * Math.max(s.dawn, s.dusk)).multiplyScalar(dim)
    mix3(lit.uAmb.value, [0.34, 0.38, 0.58], [0.56, 0.58, 0.68], s.day).multiplyScalar(dim)
    mix3(lit.uSun.value, [0.22, 0.27, 0.42], [0.72, 0.68, 0.60], s.day)
    toward(lit.uSun.value, [0.85, 0.42, 0.30], Math.max(s.dawn, s.dusk) * 0.6).multiplyScalar(dim)
    uHaze.value.copy(horizon).multiplyScalar(0.92)

    mix3(uSaltLight.value, [0.24, 0.31, 0.52], [1.03, 1.01, 0.98], s.day)
    toward(uSaltLight.value, [1.04, 0.83, 0.82], s.dawn * 0.75)
    toward(uSaltLight.value, [1.06, 0.87, 0.73], s.dusk * 0.85)
    uSaltLight.value.multiplyScalar(1 - overcast * 0.28 - air.whiteout * 0.2)

    const fog = 0.0022 + air.whiteout * 0.008 + air.mist * 0.006
    lit.uFog.value = groundUniforms.uFog.value = fog

    // La nevada va quedando sobre la sal y el sol se la lleva despacio.
    const target = P.weathers[eco.weather]?.snow > 0.5 ? 0.85 : 0
    snowCover += Math.sign(target - snowCover) * Math.min(Math.abs(target - snowCover), step / (target ? 14 : 30))
    groundUniforms.uSnow.value = snowCover

    steam.uColor.value.copy(uLight.value).multiplyScalar(1.15)
    mist.uColor.value.copy(horizon).multiplyScalar(0.6).addScalar(0.18 + 0.2 * s.day)
  }

  // ─── Encuadre por formato: en vertical la cámara se aleja ─────────────────
  stage.setResizeHook((m) => {
    uProj.value = m.proj
    cages.setResolution(m.w * m.dpr, m.h * m.dpr)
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
      for (let i = 0; i < cfg.fireflies.count; i++) {
        const p = slotPosition(state, i, _slot)
        _proj.set(p.x, p.y, p.z).project(camera)
        if (_proj.z > 1) continue
        const [sx, sy] = lensNDC(_proj.x, _proj.y, rc.fisheye)
        const d = Math.hypot(sx - ptrX, sy - ptrY)
        if (d < bestD) { bestD = d; best = i; labelX = sx; labelY = sy }
      }
    }
    if (best >= 0 && agentNames[best]) {
      const { w, h, ox: left, oy: top } = stage.metrics
      stage.labelEl.style.left = left + (labelX * 0.5 + 0.5) * w + 'px'
      stage.labelEl.style.top = top + (-labelY * 0.5 + 0.5) * h - 18 + 'px'
      stage.labelEl.textContent = agentNames[best]
      stage.labelEl.style.opacity = '1'
    } else {
      stage.labelEl.style.opacity = '0'
    }
  }

  const phases = new Array(flamingoSlots.length)
  let clock = 0
  function update(swarm, dt, eco) {
    const step = dt || 0.016
    clock += step
    sky.uTime.value = clock
    if (swarm.phases) for (let i = 0; i < phases.length; i++) phases[i] = swarm.phases[flamingoSlots[i]]
    const events = stepSalar(state, P, step, eco, swarm.phases ? phases : NO_PHASES, q)
    const season = ageOf(P, eco.seasonT)
    eco.seasonLabel = season.label
    for (let i = 0; i < cfg.fireflies.count; i++) flashOf[i] = swarm.flash[i]

    const sea = P.weathers[eco.weather] ?? P.weathers.despejado
    const ease = 1 - Math.exp(-0.9 * step)
    for (const key in air) air[key] += (sea[key] - air[key]) * ease
    driftX += state.wind.x * step
    driftZ += state.wind.z * step

    updateSky(eco, step)
    uWet.value += ((season.wet ? 1 : 0) - uWet.value) * ease
    groundUniforms.uFlood.value = state.water.flood
    groundUniforms.uSpread.value = state.water.spread
    groundUniforms.uRipple.value = 0.02 + air.wind * 0.03 + air.rain * 0.06
    grassUniforms.uWind.value.set(state.wind.x, state.wind.z)
    dome.position.copy(camera.position)

    if (state.crustChanged) { drawCrust(); state.crustChanged = false }
    drawAnimals(step, clock)
    drawSteam()
    drawMist(Math.max(air.mist, air.whiteout * 0.8))
    drawGale(air.whiteout)
    rain.update(step, air.rain)
    snow.update(step, clock, air.snow)
    drawBolt()
    updateLabel()
    stage.render(step)
    return events
  }

  // AGITAR: la bandada despega, las vicuñas corren y la vizcacha se esconde.
  function scare() {
    scareSalar(state, P)
  }

  // El relámpago del host trae su rayo.
  function flash(v) {
    if (state.bolt.age > P.storm.boltSec) strikeBolt(state, q)
    stage.flash(v)
  }

  drawCrust()

  return {
    update, scare, setPointer, flash,
    resize: stage.resize, dispose: stage.dispose,
    camera, controls,
  }
}
