// Shaders del mundo MUSGO. Todo lo vivo lee la misma humedad (una textura chica
// que la escena sube cada cuadro) y la misma luz: un sol bajo, detrás del
// bosque, que atraviesa las láminas verdes.

// ─── Luz, aire y fondo: lo comparten todos ─────────────────────────────────
const COMMON = `
  uniform float uT, uMistK;
  uniform vec3 uSunDir, uSun, uSky, uMist;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Discos de luz fuera de foco: el bosque grande, allá atrás.
  vec3 bokeh(vec2 p, float seed){
    vec2 id = floor(p), f = fract(p) - 0.5;
    float a = hash(id + seed), b = hash(id * 1.7 + seed + 3.1), c = hash(id * 2.3 + seed + 7.7);
    float r = 0.16 + 0.2 * b;
    float d = length(f - (vec2(a, c) - 0.5) * (0.96 - 2.0 * r));
    float disc = smoothstep(r, r - 0.05, d) * (0.62 + 0.5 * smoothstep(r * 0.5, r, d));
    vec3 tint = mix(vec3(0.30, 0.62, 0.16), vec3(1.0, 0.78, 0.28), c * c);
    return tint * disc * step(0.42, a) * (0.35 + 0.65 * b) * (0.85 + 0.15 * sin(uT * 0.5 + a * 40.0));
  }
  vec3 envAt(vec3 d){
    float s = max(0.0, dot(d, uSunDir));
    float up = d.y;
    vec3 c = uSky * mix(0.10, 0.62, smoothstep(-0.25, 0.75, up));
    c += uSun * vec3(0.85, 1.0, 0.62) * (pow(s, 3.0) * 0.30 + pow(s, 16.0) * 0.55);
    float az = atan(d.x, -d.z);
    // Troncos lejanos, casi solo sombra.
    float trunks = smoothstep(0.50, 0.72, noise(vec2(az * 4.2 + 3.0, up * 0.35)));
    c *= 1.0 - 0.62 * trunks;
    vec2 p = vec2(az, up * 1.15);
    vec3 spots = bokeh(p * 5.2, 1.0) * 0.55 + bokeh(p * 8.6 + 2.7, 9.0) * 0.5 + bokeh(p * 13.0 + 5.1, 4.0) * 0.35;
    c += spots * (uSun * (0.30 + 0.9 * s * s) + uSky * 0.5) * smoothstep(-0.12, 0.2, up);
    return mix(c, uMist * (0.55 + 0.6 * s), uMistK * 0.55 * smoothstep(0.9, -0.2, up));
  }
  // La distancia se funde con la bruma.
  vec3 airy(vec3 c, vec3 pos){
    float d = max(0.0, distance(cameraPosition, pos) - 24.0);
    float k = 1.0 - exp(-d * (0.008 + 0.03 * uMistK));
    vec3 v = normalize(pos - cameraPosition);
    float s = max(0.0, dot(v, uSunDir));
    return mix(c, uMist * (0.35 + 0.75 * s * s) + uSky * 0.12, k);
  }
  // Manchas de sol que se cuelan entre las hojas de arriba.
  float dapple(vec3 pos){
    vec2 q = pos.xz - uSunDir.xz / max(0.2, uSunDir.y) * pos.y;
    float n = noise(q * 0.13 + vec2(uT * 0.02, 0.0)) * 0.65 + noise(q * 0.31 - vec2(0.0, uT * 0.03)) * 0.35;
    return 0.30 + 0.85 * smoothstep(0.36, 0.62, n);
  }
  // thin: cuánta luz deja pasar la lámina; gloss: brillo de mojado.
  vec3 lit(vec3 base, vec3 n, vec3 v, float thin, float gloss, float sun){
    n = dot(n, v) < 0.0 ? -n : n;
    float d = dot(n, uSunDir);
    float ahead = max(0.0, dot(-v, uSunDir));
    vec3 c = base * (uSky * (0.62 + 0.38 * n.y) + uSun * max(0.0, (d + 0.3) / 1.3) * 0.75 * sun);
    vec3 glow = base * vec3(1.25, 1.2, 0.5) + base.g * vec3(0.10, 0.08, 0.0);
    c += glow * uSun * thin * (max(0.0, 0.25 - d) * 0.75 + ahead * ahead * 0.85) * sun;
    vec3 h = normalize(v + uSunDir);
    c += uSun * pow(max(0.0, dot(n, h)), 36.0) * gloss * sun;
    c += uSky * pow(1.0 - max(0.0, dot(n, v)), 3.0) * gloss * 0.5;
    return c;
  }`

const WET = `
  uniform sampler2D uWet; uniform vec2 uGrid;
  // r: cuán abierto está el musgo; g: agua libre; b: por dónde va la onda.
  vec3 wetAt(vec2 p){ return texture2D(uWet, (p / uGrid.x * 0.5 + 0.5) * (1.0 - 1.0 / uGrid.y) + 0.5 / uGrid.y).rgb; }`

const BASIS = `
  mat3 basis(vec3 n){
    vec3 t = normalize(cross(n, vec3(0.0, 0.0, 1.0)));
    return mat3(t, n, cross(t, n));
  }`

// ─── Fondo ─────────────────────────────────────────────────────────────────
export const BACKDROP_VERT = `
  varying vec3 vDir;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0);
    vDir = w.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
export const BACKDROP_FRAG = `
  varying vec3 vDir;
  ${COMMON}
  void main(){ gl_FragColor = vec4(envAt(normalize(vDir)), 1.0); }`

// ─── Tronco y lecho de los cojines ─────────────────────────────────────────
export const GROUND_VERT = `
  attribute float aMoss;
  varying vec3 vPos; varying vec3 vN; varying float vMoss; varying vec3 vWet;
  ${WET}
  void main(){
    vPos = position; vN = normal; vMoss = aMoss; vWet = wetAt(position.xz);
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`
export const GROUND_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying float vMoss; varying vec3 vWet;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos);
    // La corteza: fibras a lo largo del tronco y grietas hondas.
    vec2 q = vec2(vPos.x * 0.22, vPos.z * 1.5);
    float grain = noise(q * 2.0) * 0.6 + noise(q * 5.1 + 7.0) * 0.4;
    float crack = smoothstep(0.17, 0.02, abs(noise(q * vec2(0.8, 1.0) + 3.0) - 0.5));
    float pore = noise(vPos.xz * 3.7);
    vec3 dry = mix(vec3(0.46, 0.34, 0.23), vec3(0.88, 0.70, 0.50), grain);
    // Costras de liquen crustáceo.
    float crust = smoothstep(0.60, 0.68, noise(vPos.xz * 0.42 + 20.0) + 0.12 * pore - 0.05);
    dry = mix(dry, vec3(0.50, 0.58, 0.46) * (0.75 + 0.4 * pore), crust * 0.75);
    vec3 col = mix(dry, dry * vec3(0.62, 0.55, 0.46), vWet.r);
    col *= 1.0 - 0.78 * crack;
    vec3 bed = mix(vec3(0.34, 0.235, 0.11), vec3(0.055, 0.11, 0.022), vWet.r) * (0.6 + 0.6 * pore);
    float moss = smoothstep(0.0, 0.10, vMoss + (pore - 0.5) * 0.06);
    col = mix(col, bed, moss);
    vec3 n = normalize(vN + vec3((pore - 0.5) * 0.35, 0.0, (grain - 0.5) * 0.9 - crack * 0.3) * (1.0 - 0.65 * vWet.g));
    float sun = dapple(vPos);
    vec3 c = lit(col, n, v, 0.0, vWet.r * 0.55 * (1.0 - moss), sun);
    // Película de agua: el tronco mojado refleja la luz de atrás.
    vec3 r = reflect(-v, normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.55)));
    float fres = 0.06 + 0.6 * pow(1.0 - max(0.0, dot(n, v)), 3.0);
    c += envAt(r) * fres * (vWet.g * 1.1 + vWet.r * 0.25) * (1.0 - moss) * (1.0 - 0.6 * crack);
    c += vec3(0.42, 0.62, 0.20) * vWet.b * vWet.b * 0.35 * uSun;
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Tallitos de musgo ─────────────────────────────────────────────────────
// Cada tallo es una instancia; las hojas se abren, se pliegan y se retuercen
// según la humedad que haya en su raíz.
const SHOOT_POSE = `
  attribute vec3 aRoot; attribute vec3 aUp; attribute vec4 aLook; // semilla, tono, tamaño, borde
  uniform float uTall, uShrink, uWind;
  vec3 shootAxis(float h, float tall, float seed){
    vec2 dir = vec2(cos(seed * 44.0), sin(seed * 44.0));
    float sway = sin(uT * 1.1 + aRoot.x * 0.35 + seed * 5.0) * (0.02 + uWind * 0.12);
    vec2 off = dir * (0.12 + 0.22 * fract(seed * 7.0)) * h * h + vec2(sway, sway * 0.5) * h;
    return vec3(off.x, h, off.y) * tall;
  }`
export const SHOOT_VERT = `
  attribute vec3 aLeaf; // altura en el tallo, azimut, 1 hoja / 0 tallo
  varying vec3 vPos; varying vec3 vN; varying vec4 vLeaf; varying vec3 vWet; varying vec2 vTone;
  uniform float uT;
  ${WET} ${BASIS} ${SHOOT_POSE}
  void main(){
    float seed = aLook.x, size = aLook.z;
    vec3 wet = wetAt(aRoot.xz);
    float open = clamp(wet.r * 1.15 - 0.15 * fract(seed * 13.0), 0.0, 1.0);
    float tall = uTall * size * (1.0 - uShrink * (1.0 - open)) * (0.72 + 0.5 * fract(seed * 3.3));
    vec3 p, n;
    float h = aLeaf.x, along = position.y;
    if (aLeaf.z > 0.5) {
      // Más largas al medio; las de la punta quedan paradas y forman la estrella.
      float len = size * (0.62 + 0.62 * sin(3.14159 * min(1.0, h * 0.92 + 0.06))) * mix(0.78, 1.0, open);
      float phi = mix(0.10, 1.28 - 0.72 * h * h, open) + along * mix(-0.12, 0.62, open);
      float az = aLeaf.y + seed * 6.2831 + (1.0 - open) * along * 1.7;
      vec3 o = vec3(cos(az), 0.0, sin(az)), side = vec3(-sin(az), 0.0, cos(az));
      vec3 dir = o * sin(phi) + vec3(0.0, cos(phi), 0.0);
      n = normalize(-o * cos(phi) + vec3(0.0, sin(phi), 0.0) - side * position.x * 3.2);
      p = shootAxis(h, tall, seed) + (dir * along + side * position.x * mix(0.45, 1.0, open) + n * position.z) * len;
    } else {
      vec3 c = vec3(position.x, 0.0, position.z);
      p = shootAxis(h, tall, seed) + c * size;
      n = normalize(c + vec3(0.0, 0.001, 0.0));
    }
    mat3 b = basis(aUp);
    vPos = aRoot + b * p;
    vN = b * n;
    vLeaf = vec4(h, along, aLeaf.z, abs(position.x) * 7.0);
    vWet = vec3(open, wet.gb);
    vTone = vec2(aLook.y, seed);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`
export const SHOOT_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec4 vLeaf; varying vec3 vWet; varying vec2 vTone;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos);
    float open = vWet.x;
    vec3 green = mix(vec3(0.60, 0.68, 0.09), vec3(0.11, 0.50, 0.17), vTone.x);
    green *= 0.72 + 0.55 * fract(vTone.y * 9.0);
    green = mix(green, green * vec3(1.45, 1.3, 0.9), vLeaf.y * vLeaf.x);
    vec3 brown = mix(vec3(0.62, 0.41, 0.17), vec3(0.92, 0.70, 0.34), fract(vTone.y * 17.0));
    vec3 base = mix(brown, green, smoothstep(0.05, 0.85, open));
    base = mix(vec3(0.30, 0.13, 0.05), base, vLeaf.z);
    // El nervio del medio, más oscuro.
    base *= 0.76 + 0.24 * smoothstep(0.0, 0.35, vLeaf.w + (1.0 - vLeaf.z));
    float ao = mix(0.10, 1.0, smoothstep(0.0, 0.85, vLeaf.x + 0.12 * vLeaf.y));
    float sun = dapple(vPos) * ao;
    vec3 c = lit(base * (0.45 + 0.55 * ao), normalize(vN), v, mix(0.40, 0.95, open) * vLeaf.z, open * 0.42 * vLeaf.z, sun);
    // La onda: donde el musgo se está reabriendo, el borde se enciende.
    c += (vec3(0.62, 0.95, 0.24) * uSun + vec3(0.05, 0.10, 0.03)) * vWet.z * vWet.z * ao * 0.85;
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Agua ──────────────────────────────────────────────────────────────────
// Lo que se ve a través de una gota es el bosque dado vuelta, con el filo
// oscuro, un brillo duro del lado del sol y una medialuna de luz al otro lado.
const WATER = `
  vec4 water(vec3 n, vec3 v, float body){
    float facing = clamp(dot(n, v), 0.0, 1.0);
    vec3 through = envAt(normalize(refract(-v, n, 0.75) * vec3(-1.0, -1.0, 1.0)));
    vec3 mirror = envAt(reflect(-v, n));
    float fres = 0.03 + 0.75 * pow(1.0 - facing, 4.0);
    vec3 c = through * (1.2 + 0.9 * facing) + (uSky * 0.55 + uSun * vec3(0.10, 0.15, 0.05)) * (0.35 + 0.65 * max(0.0, -n.y + 0.55));
    // La luz que entra por atrás se junta abajo, del lado contrario al sol.
    float pool = pow(max(0.0, dot(n, normalize(vec3(-uSunDir.x, -0.55 * uSunDir.y - 0.1, -uSunDir.z)))), 2.5);
    c += uSun * vec3(0.85, 1.0, 0.55) * pool * 0.95;
    c = mix(c, mirror * 2.4 + uSun * 0.18 + uSky * 0.5, fres);
    c *= 1.0 - 0.45 * smoothstep(0.55, 0.12, facing) * (1.0 - fres);
    vec3 r = reflect(-v, n);
    float glint = pow(max(0.0, dot(r, normalize(uSunDir + vec3(0.0, 0.35, 1.3)))), 160.0);
    c += (uSun * 0.9 + 0.35) * glint * 2.0;
    float a = mix(body, 1.0, max(smoothstep(0.62, 0.15, facing), min(1.0, glint + pool * 0.6)));
    return vec4(c, a);
  }`
export const POOL_VERT = `
  uniform float uT;
  attribute vec4 aPool; // radio, sacudida, semilla
  varying vec3 vPos; varying vec3 vN;
  void main(){
    vec3 p = position;
    float a = atan(p.z, p.x);
    float wob = sin(uT * 13.0 + a * 3.0) * 0.045 * aPool.y + sin(uT * 0.9 + a * 2.0 + aPool.z) * 0.012;
    p.xz *= 1.0 + wob;
    p.y *= 1.0 - wob * 2.2 + sin(uT * 17.0) * 0.06 * aPool.y;
    vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vPos = w.xyz; vN = normalize(mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
export const POOL_FRAG = `
  varying vec3 vPos; varying vec3 vN;
  ${COMMON} ${WATER}
  void main(){
    vec4 c = water(normalize(vN), normalize(cameraPosition - vPos), 0.20);
    gl_FragColor = vec4(airy(c.rgb, vPos), c.a);
  }`

// Gotas chicas: puntos sombreados como esferas.
const BEAD_POINT = `
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vPos = p;
    gl_PointSize = 2.0 * r * uProj / max(-mv.z, 0.001);
    gl_Position = r < 0.012 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;`
export const DEW_VERT = `
  uniform float uProj, uDew, uT;
  attribute vec3 aSpot; // azimut, altura, tamaño
  varying vec3 vPos;
  ${WET} ${BASIS} ${SHOOT_POSE}
  void main(){
    vec3 wet = wetAt(aRoot.xz);
    float open = wet.r;
    float tall = uTall * aLook.z * (1.0 - uShrink * (1.0 - open)) * (0.72 + 0.5 * fract(aLook.x * 3.3));
    float reach = aLook.z * (0.30 + 0.45 * aSpot.y) * open;
    vec3 q = shootAxis(aSpot.y, tall, aLook.x) + vec3(cos(aSpot.x) * reach, 0.35 * aLook.z, sin(aSpot.x) * reach);
    vec3 p = aRoot + basis(aUp) * q;
    float r = aSpot.z * smoothstep(0.35, 0.9, open) * clamp(uDew + wet.g * 0.6, 0.0, 1.0);
    ${BEAD_POINT}
  }`
export const BEAD_VERT = `
  uniform float uProj;
  attribute float hsize;
  varying vec3 vPos;
  void main(){
    vec3 p = position; float r = hsize;
    ${BEAD_POINT}
  }`
export const BEAD_FRAG = `
  varying vec3 vPos;
  ${COMMON} ${WATER}
  void main(){
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    if (d > 1.0) discard;
    vec3 n = vec3(q.x, -q.y, sqrt(1.0 - d));
    n = normalize((vec4(n, 0.0) * viewMatrix).xyz);
    vec4 c = water(n, normalize(cameraPosition - vPos), 0.42);
    c.a *= smoothstep(1.0, 0.86, d);
    gl_FragColor = vec4(airy(c.rgb, vPos), c.a);
  }`

// ─── Helecho ───────────────────────────────────────────────────────────────
// Los puntos de cada raquis llegan en una textura: una fila por fronda.
const NODE = `
  uniform highp sampler2D uNodes; uniform float uLast;
  vec3 nodeAt(float frond, float s){
    float k = clamp(s, 0.0, 1.0) * uLast;
    float i = min(floor(k), uLast - 1.0);
    vec3 a = texelFetch(uNodes, ivec2(int(i), int(frond)), 0).xyz;
    vec3 b = texelFetch(uNodes, ivec2(int(i) + 1, int(frond)), 0).xyz;
    return mix(a, b, k - i);
  }`
export const RACHIS_VERT = `
  attribute float aFrond; attribute vec4 aLife; // edad, grosor, cuánto está abierta, dirección
  varying vec3 vPos; varying vec3 vN; varying vec2 vK;
  ${NODE}
  void main(){
    float s = position.y;
    vec3 c = nodeAt(aFrond, s);
    vec3 t = normalize(nodeAt(aFrond, s + 0.015) - nodeAt(aFrond, s - 0.015) + vec3(0.0, 1e-5, 0.0));
    vec3 b = vec3(-sin(aLife.w), 0.0, cos(aLife.w));
    vec3 n = normalize(cross(b, t));
    vec3 o = n * position.x + b * position.z;
    float coiled = smoothstep(aLife.z - 0.05, aLife.z + 0.05, s);
    vPos = c + o * aLife.y * mix(mix(1.0, 0.22, s), 0.72 - 0.38 * s, coiled);
    vN = o; vK = vec2(coiled, aLife.x);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`
export const RACHIS_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec2 vK;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos);
    vec3 base = mix(vec3(0.20, 0.15, 0.05), vec3(0.42, 0.62, 0.14), vK.x);
    base = mix(base, vec3(0.30, 0.17, 0.06), vK.y);
    vec3 n = normalize(vN);
    vec3 c = lit(base, n, v, 0.45, 0.25, dapple(vPos));
    // Pelusa dorada de los brotes, encendida a contraluz.
    float rim = pow(1.0 - abs(dot(n, v)), 2.0);
    c += uSun * vec3(0.95, 0.72, 0.30) * rim * (0.22 + 0.7 * vK.x) * (1.0 - vK.y * 0.6);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`
export const PINNA_VERT = `
  attribute vec4 aPin; // fronda, altura, lado, semilla
  attribute vec4 aSize; // largo, ancho, cuánto se abrió, edad
  attribute float aDir;
  uniform float uT;
  varying vec3 vPos; varying vec3 vN; varying vec4 vK; varying float vVein;
  ${NODE}
  void main(){
    float along = position.x, across = position.z, open = aSize.z, age = aSize.w;
    vec3 c = nodeAt(aPin.x, aPin.y);
    vec3 t = normalize(nodeAt(aPin.x, aPin.y + 0.012) - nodeAt(aPin.x, aPin.y - 0.012) + vec3(0.0, 1e-5, 0.0));
    vec3 b = vec3(-sin(aDir), 0.0, cos(aDir)) * aPin.z;
    vec3 n = normalize(cross(b, t)) * aPin.z;
    // Plegada va pegada al raquis y enrollada; abierta sale de costado.
    float spread = mix(0.12, 1.22, open) + (aPin.w - 0.5) * 0.12;
    float curl = (1.0 - open) * 2.6 + age * 1.1;
    vec3 dir = normalize(t * cos(spread) + b * sin(spread));
    vec3 wide = normalize(cross(n, dir));
    float len = aSize.x * mix(0.16, 1.0, open);
    float bend = curl * along;
    vec3 q = c + dir * len * along * (1.0 - 0.32 * bend * bend * 0.4) + n * len * along * bend * 0.35
           + wide * across * aSize.y * mix(0.3, 1.0, open);
    // Cuelga por su peso y se mece.
    q.y -= along * along * len * (0.16 + 0.28 * age);
    q += n * sin(uT * 0.9 + aPin.y * 8.0 + aPin.w * 6.0) * along * along * 0.16;
    vPos = q;
    vN = normalize(n + wide * across * 0.35 + dir * (position.y - 0.5) * 0.3);
    vK = vec4(along, across, open, age);
    vVein = position.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
  }`
export const PINNA_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec4 vK; varying float vVein;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos);
    vec3 base = mix(vec3(0.46, 0.66, 0.10), vec3(0.13, 0.42, 0.09), vK.z);
    base = mix(base, mix(vec3(0.62, 0.44, 0.09), vec3(0.32, 0.17, 0.06), vK.w), smoothstep(0.0, 0.55, vK.w + 0.35 * vK.w * vK.x));
    // Nervios: la lámina se ve encendida entre ellos.
    float vein = smoothstep(0.10, 0.0, abs(vK.y)) + 0.7 * smoothstep(0.16, 0.0, abs(vVein - 0.5));
    float sun = dapple(vPos);
    vec3 c = lit(base, normalize(vN), v, 0.95 * (1.0 - 0.55 * min(1.0, vein)), 0.22, sun);
    c *= 1.0 - 0.28 * min(1.0, vein);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// Esporangios: la mitad de arriba se dobla hacia atrás mientras se seca.
export const SPORANGIUM_VERT = `
  attribute float aLid; attribute vec4 aAt; attribute vec3 aState; // doblez, chasquido, giro
  varying vec3 vPos; varying vec3 vN; varying vec3 vC;
  void main(){
    vec3 p = position, n = normal;
    float a = aLid * (aState.x * 1.9 + aState.y * 0.4);
    float ca = cos(a), sa = sin(a);
    p.x += 1.0; p.xy = mat2(ca, sa, -sa, ca) * p.xy; p.x -= 1.0;
    n.xy = mat2(ca, sa, -sa, ca) * n.xy;
    float cr = cos(aState.z), sr = sin(aState.z);
    p.xz = mat2(cr, sr, -sr, cr) * p.xz; n.xz = mat2(cr, sr, -sr, cr) * n.xz;
    vPos = aAt.xyz + p * aAt.w;
    vN = n; vC = color * mix(vec3(1.0), vec3(1.25, 1.05, 0.7), aState.x);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`
export const SOLID_FRAG = `
  uniform float uThin, uGloss;
  varying vec3 vPos; varying vec3 vN; varying vec3 vC;
  ${COMMON}
  void main(){
    vec3 c = lit(vC, normalize(vN), normalize(cameraPosition - vPos), uThin, uGloss, dapple(vPos));
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Esporofito: seta, cápsula, tapa y dientes en una sola instancia ───────
export const SPOROPHYTE_VERT = `
  attribute float aPart; // 0 seta, 1 cápsula, 2 tapa, 3 dientes
  attribute vec3 aBase; attribute vec3 aTip; attribute vec4 aState; // madurez, tapa, tamaño, semilla
  varying vec3 vPos; varying vec3 vN; varying vec3 vC;
  ${WET} ${BASIS}
  void main(){
    vec3 mid = vec3(aBase.x, mix(aBase.y, aTip.y, 0.75), aBase.z);
    vec3 end = normalize(aTip - mid + vec3(0.0, 0.001, 0.0));
    float open = wetAt(aBase.xz).r;
    vec3 seta = mix(vec3(0.62, 0.20, 0.07), vec3(0.85, 0.42, 0.12), aState.w);
    if (aPart < 0.5) {
      float s = position.y;
      vec3 a = mix(aBase, mid, s), b = mix(mid, aTip, s);
      vec3 t = normalize(b - a);
      vec3 o = basis(t) * vec3(position.x, 0.0, position.z);
      vPos = mix(a, b, s) + o * (0.13 - 0.05 * s);
      vN = o;
      vC = mix(seta, vec3(0.36, 0.50, 0.12), (1.0 - s) * 0.4 + (1.0 - aState.x) * 0.4);
    } else {
      // La cápsula se inclina hacia donde se dobla la seta.
      vec3 nod = normalize(end + vec3(cos(aState.w * 6.28), 0.15, sin(aState.w * 6.28)) * 0.45);
      mat3 m = basis(nod);
      vec3 p = position, n = normal;
      float lid = aState.y;
      vC = mix(vec3(0.42, 0.66, 0.16), mix(vec3(0.80, 0.36, 0.09), vec3(0.62, 0.20, 0.06), aState.w), aState.x);
      if (aPart > 2.5) {
        // Dientes del peristoma: con aire seco se abren hacia afuera.
        float flare = (1.0 - open) * 0.42 * step(0.02, lid);
        p.xz *= 1.0 + flare * (p.y - 1.55) * 4.0;
        p *= step(0.02, lid);
        vC = vec3(1.0, 0.72, 0.30);
      } else if (aPart > 1.5) {
        // La tapa salta, cae y se pierde.
        p = (p - vec3(0.0, 1.6, 0.0)) * (1.0 - smoothstep(0.6, 1.0, lid)) + vec3(0.0, 1.6, 0.0);
        vC = vec3(0.92, 0.42, 0.12);
      }
      vPos = aTip + m * (p * 0.82 * aState.z);
      if (aPart > 1.5 && aPart < 2.5) vPos += nod * lid * 2.4 + vec3(lid * 0.8, -lid * lid * 2.6, 0.0);
      vN = m * n;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`

// ─── Bichos ────────────────────────────────────────────────────────────────
// aAnim: fase de la marcha, cuánto camina, cuánto se encoge (o abre la furca), destello.
export const CRITTER_VERT = `
  attribute vec3 aHip; attribute vec3 aLeg; attribute vec4 aAnim; // aLeg: fase, peso, tipo
  uniform float uStride;
  varying vec3 vPos; varying vec3 vN; varying vec3 vC; varying float vGlow;
  void main(){
    vec3 p = position, n = normal;
    float curl = aAnim.z, w = aLeg.y;
    vC = color; vGlow = aAnim.w;
    if (aLeg.z > 0.5 && aLeg.z < 1.5) {
      #ifdef TUN
        p = mix(p, aHip, curl * 0.92);
      #endif
      p.x += sin(aAnim.x + aLeg.x) * w * uStride * aAnim.y;
      p.y += max(0.0, cos(aAnim.x + aLeg.x)) * w * uStride * 0.6 * aAnim.y;
    }
    #ifdef TUN
      // La bolita: un barril corto y arrugado, color de tierra seca.
      float wrinkle = sin(position.x * 15.0) * 0.06 * curl;
      p.x *= 1.0 - 0.46 * curl;
      p.yz *= 1.0 + 0.10 * curl + wrinkle;
      n.x += cos(position.x * 15.0) * 0.8 * curl;
      vC = mix(vC, vec3(0.66, 0.42, 0.20) * (0.8 + 4.0 * wrinkle), curl * 0.85);
    #endif
    #ifdef FURCA
      if (aLeg.z > 1.5) {
        float a = curl * 2.3;
        vec2 q = p.xy - aHip.xy;
        p.xy = aHip.xy + mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
      }
    #endif
    #ifdef CROWN
      // Contraído: la corona se guarda y el cuerpo se achata.
      if (aLeg.z > 1.5) {
        // Los cilios baten uno tras otro, y así la corona parece girar.
        float beat = sin(aLeg.x * 9.0 - aAnim.x);
        p.y += beat * 0.08 * w;
        vC *= 0.55 + 0.75 * smoothstep(-0.2, 0.7, beat);
        p = mix(p, aHip, curl);
      }
      p.y *= 1.0 - 0.62 * curl;
      p.xz *= 1.0 + 0.35 * curl;
    #endif
    vec4 world = instanceMatrix * vec4(p, 1.0);
    vPos = world.xyz;
    vN = mat3(instanceMatrix) * n;
    #ifdef USE_INSTANCING_COLOR
      vC *= instanceColor;
    #endif
    gl_Position = projectionMatrix * viewMatrix * world;
  }`
export const CRITTER_FRAG = `
  uniform float uThin, uGloss, uFuzz;
  varying vec3 vPos; varying vec3 vN; varying vec3 vC; varying float vGlow;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos), n = normalize(vN);
    // Siempre algo iluminados: son chicos y hay que encontrarlos entre el musgo.
    vec3 c = lit(vC, n, v, uThin, uGloss, 0.55 + 0.45 * dapple(vPos));
    c += vC * (uSky * 0.35 + dot(uSun, vec3(0.05))) * (0.6 + max(0.0, dot(n, v)));
    // El vientre y las patas quedan en su propia sombra: eso les da bulto.
    c *= mix(0.34, 1.0, smoothstep(-0.75, 0.65, n.y));
    float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.2);
    c += (uSun * 0.55 + uSky * 0.6) * mix(vec3(1.0), vC * 1.6, uFuzz) * rim * (0.45 + 0.5 * uFuzz);
    c += vec3(0.75, 0.85, 0.45) * vGlow * (0.25 + 0.6 * rim);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Manchas suaves, rayos y anillos ───────────────────────────────────────
export const SOFT_VERT = `
  varying vec2 vUv; varying vec3 vC;
  void main(){
    vUv = uv * 2.0 - 1.0;
    vC = instanceColor;
    gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
  }`
export const GLOW_FRAG = `
  varying vec2 vUv; varying vec3 vC;
  void main(){ gl_FragColor = vec4(vC, pow(max(0.0, 1.0 - length(vUv)), 2.0)); }`
export const SHADOW_FRAG = `
  varying vec2 vUv; varying vec3 vC;
  void main(){ gl_FragColor = vec4(0.0, 0.004, 0.0, smoothstep(1.0, 0.1, length(vUv)) * vC.r); }`
export const RING_FRAG = `
  varying vec2 vUv; varying vec3 vC;
  void main(){
    float d = length(vUv);
    float a = smoothstep(0.62, 0.92, d) * smoothstep(1.0, 0.93, d);
    gl_FragColor = vec4(vC, a);
  }`
export const RAY_VERT = `
  varying vec2 vUv; varying float vSeed;
  attribute float aSeed;
  void main(){
    vUv = uv; vSeed = aSeed;
    gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
  }`
export const RAY_FRAG = `
  uniform float uPower;
  varying vec2 vUv; varying float vSeed;
  ${COMMON}
  void main(){
    float across = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
    float along = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
    float dust = 0.6 + 0.4 * noise(vec2(vUv.x * 5.0 + vSeed * 9.0, vUv.y * 3.0 - uT * 0.06));
    float breath = 0.65 + 0.35 * sin(uT * 0.21 + vSeed * 20.0);
    gl_FragColor = vec4(uSun * vec3(0.9, 1.0, 0.62), across * across * along * dust * breath * uPower);
  }`
