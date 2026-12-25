// Shaders de la CLÍNICA. Todo el ornamento sale de la misma idea: una celda con
// anillos concéntricos, repetida con simetría de ocho.

const COMMON = `
  precision highp float;
  uniform float uT, uHue, uWarp, uGain, uMurk;   // uMurk: lo que carga la persona, 1..0
  uniform vec4 uGold[4];   // xyz del ser dorado, w cuánto alumbra
  const vec3 INK = vec3(0.020, 0.010, 0.050);
  const vec3 GOLD = vec3(1.00, 0.68, 0.16);
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Paleta en círculo: ultramar, turquesa, oro, naranja, magenta, verde.
  vec3 pal(float t){
    vec3 c[6] = vec3[6](vec3(0.05,0.16,0.92), vec3(0.00,0.76,0.88), vec3(1.00,0.72,0.08),
                        vec3(0.98,0.26,0.06), vec3(0.92,0.05,0.62), vec3(0.08,0.72,0.28));
    float x = fract(t) * 6.0; int i = int(x);
    return mix(c[i % 6], c[(i + 1) % 6], smoothstep(0.25, 0.75, fract(x)));
  }
  // Una escama: anillos alrededor del centro de la celda. aa ensancha el borde a lo lejos.
  vec3 scale(vec2 p, float id, float aa){
    vec2 c = fract(p) - 0.5;
    float d = length(c);
    float ring = sin(d * 17.0 - uT * 0.7 + id * 6.28);
    vec3 a = pal(id * 0.34 + uHue), b = pal(id * 0.34 + 0.42 + uHue);
    vec3 col = mix(a, b, smoothstep(-aa, aa, ring));
    col *= 0.45 + 0.55 * smoothstep(0.0, 0.25 + aa * 0.5, abs(ring));  // filete oscuro
    col = mix(col, INK, 0.75 * smoothstep(0.47, 0.60, d));
    return mix(col, vec3(1.0, 0.95, 0.80), 0.8 * (1.0 - smoothstep(0.03, 0.06 + aa * 0.05, d)));
  }
  // Hoja de oro con la estrella negra de cuatro puntas.
  vec3 leaf(vec2 p){
    vec2 q = abs(fract(p) - 0.5);
    float star = (1.0 - smoothstep(0.010, 0.022, q.x * q.y)) * (1.0 - smoothstep(0.24, 0.36, q.x + q.y));
    vec3 col = mix(vec3(1.0, 0.76, 0.14), vec3(0.95, 0.38, 0.04), smoothstep(0.15, 0.62, length(q)));
    return mix(col, INK, star);
  }
  vec3 bathe(vec3 col, vec3 w){
    float lum = dot(col, vec3(0.35, 0.5, 0.15));
    for (int i = 0; i < 4; i++) {
      vec3 d = w - uGold[i].xyz;
      float k = uGold[i].w / (1.0 + dot(d, d) * 0.022);
      col = mix(col, GOLD * (0.25 + lum * 1.5), min(0.85, k)) + GOLD * k * 0.10;
    }
    return col;
  }
  vec3 deepen(vec3 col, float dist){
    return mix(col, vec3(0.035, 0.012, 0.085), 1.0 - exp(-dist * 0.011)) * (1.0 - 0.24 * uMurk);
  }
`

export const ORNATE_VERT = `
  attribute float aPart; attribute float aSeed;
  uniform float uT, uSwell;
  #ifdef WINGED
    attribute float aWing; attribute float aSpread;
    uniform float uClock; uniform vec3 uFlap;   // cadencia, amplitud, altura del hombro
  #endif
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vSeed;
  void main(){
    vUv = uv; vPart = aPart; vSeed = aSeed;
    vec3 p = position;
    p.xz *= 1.0 + uSwell * sin(p.y * 0.42 - uT * 1.05 + aSeed * 6.28);
    #ifdef WINGED
      if (aWing > 0.5) {
        // Plegada va pegada al cuerpo y hacia atrás; abierta, bate con la punta atrasada.
        float side = sign(p.z), z = abs(p.z);
        p.x -= (1.0 - aSpread) * z * 0.75;
        z *= mix(0.22, 1.0, aSpread);
        float a = aSpread * uFlap.y * (sin(uClock * uFlap.x - z * 0.16) + 0.25);
        float y = p.y - uFlap.z;
        p.y = uFlap.z + y * cos(a) + z * sin(a);
        p.z = side * (z * cos(a) - y * sin(a));
      }
    #endif
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vec4 w = m * vec4(p, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(m) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

export const ORNATE_FRAG = `
  ${COMMON}
  uniform vec2 uCells; uniform vec3 uLamp;
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vSeed;
  void main(){
    vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    float rim = pow(1.0 - abs(dot(n, V)), 3.0);
    vec3 col;
    if (vPart > 4.5) {
      col = mix(vec3(1.0, 0.97, 0.90), vec3(0.95, 0.07, 0.05), step(5.5, vPart));
      gl_FragColor = vec4(col * (0.62 + 0.38 * n.y + rim * 0.5) * uGain, 1.0);
      return;
    }
    if (vPart > 3.5) {
      // Planta viva: corteza verde y savia de color que sube.
      float sap = pow(0.5 + 0.5 * sin(vW.y * 0.55 - uT * 1.5 + vSeed * 6.28), 7.0);
      col = mix(vec3(0.02, 0.17, 0.09), vec3(0.16, 0.62, 0.22), 0.5 + 0.5 * sin(vUv.x * 18.85 + vUv.y * 30.0));
      col *= 0.55 + 0.45 * n.y + 0.35 * max(0.0, dot(n, V));
      col += pal(uHue + 0.25 + vSeed) * sap * 0.75 + vec3(0.35, 1.0, 0.55) * rim * 0.5;
      gl_FragColor = vec4(deepen(bathe(col, vW), dist) * uGain, 1.0);
      return;
    }
    if (vPart > 1.5) {
      // Oro pulido y grabado: refleja una sala inventada de franjas.
      vec3 r = reflect(-V, n);
      float e = 0.5 + 0.5 * sin(r.y * 5.0 + r.x * 3.2 + r.z * 2.1 + uT * 0.5);
      col = mix(vec3(0.42, 0.17, 0.02), vec3(1.0, 0.70, 0.17), e);
      float cut = sin(vUv.y * 90.0 + sin(vUv.x * 50.26) * 2.2);
      col *= 0.78 + 0.22 * smoothstep(-0.3, 0.3, cut);
      if (vPart > 2.5) col = mix(col, vec3(0.16, 0.035, 0.01), 0.88 * smoothstep(0.05, 0.25, sin(vUv.y * 44.0)));
      col += vec3(1.0, 0.90, 0.60) * (pow(e, 9.0) * 0.55 + rim * 0.9);
      gl_FragColor = vec4(col * uGain, 1.0);
      return;
    }
    if (vPart > 0.5) {
      float s = sin(vUv.x * 62.83 - uT * 0.9);
      col = mix(pal(vSeed + uHue + 0.65), vec3(1.0, 0.96, 0.88), smoothstep(-0.12, 0.12, s));
    } else {
      vec2 p = vUv * uCells + vec2(0.0, -uT * 0.05);
      float id = hash(vec2(mod(floor(p.x), 3.0), floor(p.y)) + floor(vSeed * 7.0));
      col = scale(p, id, clamp(dist * 0.02, 0.15, 0.9));
      col = mix(col, leaf(p), step(0.72, hash(vec2(floor(p.y), 3.0 + floor(vSeed * 5.0)))));
    }
    float lit = 0.38 + 0.62 * max(0.0, dot(n, normalize(uLamp - vW)));
    col = col * lit + pal(uHue + vW.y * 0.03 + uT * 0.02) * rim * 0.7;
    col = bathe(col, vW);
    gl_FragColor = vec4(deepen(col, dist) * uGain, 1.0);
  }`

export const HALL_VERT = `
  varying vec3 vW; varying vec2 vUv;
  void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`

/** Piso y bóveda: el mismo tejido, en anillos que giran en sentidos opuestos. */
export const HALL_FRAG = `
  ${COMMON}
  uniform float uSpan;   // largo del perfil en celdas (0 en el piso: usa el radio)
  uniform float uDim;
  varying vec3 vW; varying vec2 vUv;
  void main(){
    float dist = distance(cameraPosition, vW);
    float turn = atan(vW.z, vW.x) / 6.28318;
    float r = length(vW.xz);
    float s = uSpan > 0.0 ? vUv.y * uSpan : r / 2.7;
    float wave = sin(turn * 6.28318 * 8.0);
    s += uWarp * 0.35 * sin(turn * 6.28318 * 8.0 + uT * 0.35) * smoothstep(1.0, 4.0, s) + uWarp * 0.2 * sin(uT * 0.4 - s * 0.6);
    float ring = floor(s);
    float around = uSpan > 0.0 ? floor(1.0 + r * 6.28318 / 24.0) : floor(1.0 + ring * 0.85);
    if (uSpan > 0.0) around = max(1.0, floor(cos(clamp(vUv.y * 1.25 - 0.30, 0.0, 1.0) * 1.5708) * 15.0));
    float n = 8.0 * around;
    float way = mod(ring, 2.0) * 2.0 - 1.0;
    vec2 p = vec2(turn * n + way * uT * 0.045, s);
    float id = hash(vec2(mod(floor(p.x), around), ring));
    float aa = clamp(dist * 0.022, 0.15, 1.0);
    vec3 col = scale(p, id, aa);
    float band = smoothstep(0.0, 0.12, sin(s * 0.80 + wave * 0.9 - uT * 0.12) - 0.62);
    col = mix(col, leaf(p), band);
    // La luz cae desde la lámpara: el centro claro, los bordes hondos.
    float lit = uSpan > 0.0 ? 0.55 : 0.30 + 0.75 * exp(-r * r / 700.0);
    // Sombra de la camilla.
    if (uSpan <= 0.0) lit *= 0.35 + 0.65 * smoothstep(0.6, 1.5, length(vW.xz / vec2(5.4, 2.6)));
    col *= lit * uDim;
    if (uSpan <= 0.0) {
      // La mancha de lo que trae la persona: raíces de tinta que se retiran con la purga.
      float root = 2.6 * sin(turn * 6.28318 * 5.0 + sin(r * 0.5) + uT * 0.10) + 1.7 * sin(turn * 6.28318 * 13.0 - r * 0.35 - uT * 0.07);
      float edge = uMurk * (12.0 + root * 1.3) - r;
      float ink = smoothstep(-0.6, 2.5, edge) * smoothstep(0.0, 0.08, uMurk);
      col = mix(col, vec3(0.012, 0.016, 0.012) + col * 0.10, ink * 0.92);
      col += vec3(0.22, 0.50, 0.10) * exp(-abs(edge) * 1.4) * 0.45 * smoothstep(0.0, 0.08, uMurk);
    }
    col = bathe(col, vW);
    gl_FragColor = vec4(deepen(col, dist * 1.1) * uGain, 1.0);
  }`

export const DOOR_VERT = `
  attribute float aSeed; attribute float aOpen;
  varying vec2 vUv; varying vec3 vW; varying float vSeed; varying float vOpen;
  void main(){
    vUv = uv; vSeed = aSeed; vOpen = aOpen;
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

/** Puerta: arcos dentro de arcos que se alejan sin fin. Abierta, se llena de oro. */
export const DOOR_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vW; varying float vSeed; varying float vOpen;
  void main(){
    vec2 q = vec2(abs(vUv.x - 0.5) * 2.0, vUv.y);
    float y0 = 0.52;
    float m = q.y > y0 ? length(vec2(q.x, (q.y - y0) / (1.0 - y0))) : max(q.x, (y0 - q.y) / y0);
    if (m > 1.0) discard;
    vec3 col;
    if (m > 0.86) {
      col = leaf(vec2(q.x * 3.0, q.y * 9.0)) * (0.8 + vOpen * 0.5);
    } else {
      float z = -log(max(m, 0.004) / 0.86);
      float k = z * 2.6 - uT * (0.10 + vOpen * 0.35);
      float id = floor(k), f = fract(k);
      col = pal(id * 0.19 + vSeed + uHue);
      col *= 0.35 + 0.65 * smoothstep(0.0, 0.18, f);
      col = mix(col, vec3(1.0, 0.95, 0.85), 0.7 * smoothstep(0.86, 0.92, f) * (1.0 - smoothstep(0.96, 1.0, f)));
      col *= exp(-z * 0.42);
      float glow = exp(-m * mix(9.0, 2.2, vOpen));
      col = mix(col, vec3(1.0, 0.80, 0.34), min(1.0, glow * vOpen * 1.5));
    }
    gl_FragColor = vec4(bathe(col, vW) * uGain, 1.0);
  }`

export const EYE_VERT = `
  attribute vec3 aGaze; attribute vec3 aLook;   // aLook: color, apertura, destello
  varying vec3 vN; varying vec3 vW; varying vec3 vGaze; varying vec3 vLook;
  void main(){
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normalize(mat3(instanceMatrix) * position); vGaze = aGaze; vLook = aLook;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

export const EYE_FRAG = `
  ${COMMON}
  varying vec3 vN; varying vec3 vW; varying vec3 vGaze; varying vec3 vLook;
  void main(){
    vec3 n = normalize(vN), g = normalize(vGaze);
    vec3 V = normalize(cameraPosition - vW);
    float d = acos(clamp(dot(n, g), -1.0, 1.0));
    vec3 side = normalize(cross(g, vec3(0.0, 1.0, 0.001)));
    float a = atan(dot(n, cross(side, g)), dot(n, side));
    vec3 col = mix(vec3(1.0, 0.98, 0.94), vec3(0.95, 0.62, 0.66), smoothstep(0.7, 1.7, d));
    // Por detrás no es un globo pelado: lleva la piel de rayas del dueño.
    vec3 hide = mix(pal(vLook.x + 0.45 + uHue), pal(vLook.x + 0.80 + uHue), smoothstep(-0.15, 0.15, sin(d * 15.0 + sin(a * 8.0) * 1.3)));
    hide = mix(hide, INK, 0.8 * (1.0 - smoothstep(0.03, 0.09, abs(d - 1.36))));
    col = mix(col, hide, smoothstep(1.32, 1.36, d));
    float iris = 1.0 - smoothstep(0.60, 0.64, d);
    float ray = 0.5 + 0.5 * sin(a * 24.0 + sin(d * 20.0) * 1.5);
    vec3 ic = mix(pal(vLook.x + uHue), pal(vLook.x + 0.30 + uHue), smoothstep(0.25, 0.60, d)) * (0.65 + 0.5 * ray);
    col = mix(col, ic, iris);
    col = mix(col, INK, smoothstep(0.55, 0.60, d) * (1.0 - smoothstep(0.64, 0.68, d)));
    float pupil = 0.26 + 0.05 * sin(uT * 0.8 + vLook.x * 40.0) + vLook.z * 0.12;
    col = mix(col, INK, 1.0 - smoothstep(pupil - 0.03, pupil, d));
    col += vec3(1.0) * (1.0 - smoothstep(0.10, 0.15, distance(n, normalize(g + side * 0.22 + vec3(0.0, 0.24, 0.0)))));
    // Párpados de rayas: se cierran desde arriba y abajo.
    float lid = smoothstep(vLook.y - 0.02, vLook.y + 0.02, abs(n.y));
    vec3 skin = mix(pal(vLook.x + 0.55 + uHue), pal(vLook.x + 0.75 + uHue), step(0.0, sin(n.y * 34.0)));
    col = mix(col, skin * 0.8, lid);
    col *= 0.62 + 0.38 * max(0.0, dot(n, normalize(V + vec3(0.0, 0.7, 0.0))));
    col = bathe(col, vW) + pal(vLook.x) * vLook.z * 0.4;
    gl_FragColor = vec4(col * uGain, 1.0);
  }`

const QUAD_VERT = `
  varying vec2 vUv; varying vec3 vW; varying float vK;
  attribute float aK;
  void main(){
    vUv = uv * 2.0 - 1.0; vK = aK;
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vec4 w = m * vec4(position, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
export { QUAD_VERT }

/** La lámpara: una flor de pétalos dentro de pétalos. */
export const LAMP_FRAG = `
  ${COMMON}
  uniform float uBeat;
  varying vec2 vUv; varying vec3 vW;
  void main(){
    float r = length(vUv), a = atan(vUv.y, vUv.x);
    vec3 col = vec3(0.0); float alpha = 0.0;
    for (int i = 0; i < 6; i++) {
      float l = float(i), n = 16.0 - l * 2.0;
      float turn = uT * 0.06 * (mod(l, 2.0) * 2.0 - 1.0);
      float lobe = abs(cos((a + turn) * n * 0.5));
      float edge = (0.98 - l * 0.145 + uBeat * 0.02 * sin(uT * 1.14 + l)) * (0.84 + 0.16 * pow(lobe, 0.6));
      float in_ = edge - r;
      float cover = smoothstep(0.0, 0.008, in_);
      vec3 c = mix(pal(l * 0.23 + uHue + 0.35), pal(l * 0.23 + uHue + 0.55), smoothstep(0.0, 0.16, in_));
      c = mix(c, vec3(1.0, 0.93, 0.76), 0.75 * smoothstep(0.55, 0.75, sin(in_ * 120.0)) * (1.0 - smoothstep(0.03, 0.10, in_)));
      c = mix(c, INK, 0.85 * (1.0 - smoothstep(0.006, 0.016, in_)));
      // Una perla en cada pétalo.
      float cell = fract((a + turn) * n / 6.28318) - 0.5;
      float pearl = length(vec2(cell * 6.28318 / n * r, r - edge + 0.075));
      c = mix(c, vec3(1.0, 0.88, 0.45), 1.0 - smoothstep(0.014, 0.020, pearl));
      col = mix(col, c, cover);
      alpha = max(alpha, cover);
    }
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(bathe(col, vW) * uGain * 1.05, alpha);
  }`

/** Resplandor de los seres dorados: rayos finos detrás de la figura. */
export const HALO_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying float vK;
  void main(){
    float r = length(vUv), a = atan(vUv.y, vUv.x);
    float ray = 0.55 + 0.45 * sin(a * 24.0 + uT * 0.25) * sin(a * 9.0 - uT * 0.17);
    float g = exp(-r * 3.6) * (0.55 + 0.75 * ray) + 0.45 * smoothstep(0.035, 0.0, abs(r - 0.52)) * ray;
    g *= (1.0 - smoothstep(0.7, 1.0, r)) * vK;
    gl_FragColor = vec4(vec3(1.0, 0.64, 0.18) * g, 1.0);
  }`

/** El haz que baja de la lámpara al paciente. */
export const BEAM_FRAG = `
  ${COMMON}
  uniform float uLift;
  varying vec2 vUv; varying vec3 vW;
  void main(){
    vec2 q = vUv * 0.5 + 0.5;
    float line = pow(0.5 + 0.5 * sin(q.x * 6.28318 * 16.0 + uT * 0.3), 6.0);
    float run = 0.6 + 0.4 * sin(q.y * 26.0 + uT * 1.6);
    float k = (0.04 + line * 0.16 * run) * smoothstep(0.0, 0.2, q.y) * (1.0 - smoothstep(0.8, 1.0, q.y));
    gl_FragColor = vec4(mix(pal(q.x * 2.0 + uHue), vec3(1.0, 0.72, 0.28), uLift) * k * (0.6 + uLift), 1.0);
  }`

/** El paciente: una silueta negra; el color solo le corre por el borde. */
export const PATIENT_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vSeed;
  uniform float uLift;
  void main(){
    vec3 V = normalize(cameraPosition - vW);
    float rim = pow(1.0 - abs(dot(normalize(vN), V)), 2.2);
    vec3 col = INK + mix(pal(vW.x * 0.09 + uT * 0.06 + uHue), GOLD, uLift * 0.7) * rim * 1.15;
    // Cargada, se le mueven sombras por dentro; limpia, da su propia luz.
    float worm = smoothstep(0.55, 0.95, sin(vW.x * 2.3 + sin(vW.z * 3.1 + uT * 1.3) * 1.6 - uT * 0.9));
    col += vec3(0.16, 0.34, 0.07) * worm * uMurk * 0.8;
    col += mix(GOLD, vec3(0.62, 0.95, 1.0), 0.55) * (0.34 + 0.75 * rim) * (1.0 - uMurk) * (1.0 - uMurk);
    gl_FragColor = vec4(col * uGain, 1.0);
  }`

// Lo que sale en la purga: tinta espesa, con un borde enfermo que la recorta del piso.
export const SHADE_VERT = `
  attribute float aSeed; uniform float uClock; uniform vec2 uCrawl;   // borboteo, ondulación
  varying vec3 vN; varying vec3 vW; varying float vSeed;
  void main(){
    vec3 p = position; vSeed = aSeed;
    p += normal * uCrawl.x * sin(p.x * 4.0 + p.y * 5.0 + uClock * 5.0 + aSeed * 40.0);
    p.z += uCrawl.y * sin(p.x * 2.6 + uClock * 11.0 + aSeed * 40.0);
    mat4 m = modelMatrix * instanceMatrix;
    vec4 w = m * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(m) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
export const SHADE_FRAG = `
  ${COMMON}
  varying vec3 vN; varying vec3 vW; varying float vSeed;
  void main(){
    vec3 n = normalize(vN), V = normalize(cameraPosition - vW);
    float rim = pow(1.0 - abs(dot(n, V)), 2.0);
    vec3 sick = mix(vec3(0.42, 0.72, 0.10), vec3(0.50, 0.10, 0.62), 0.5 + 0.5 * sin(vSeed * 30.0 + vW.y));
    vec3 col = vec3(0.014, 0.010, 0.020) + sick * (0.10 + rim * 1.7);
    col += vec3(0.75, 0.85, 0.60) * pow(max(0.0, dot(reflect(-V, n), vec3(0.0, 1.0, 0.0))), 18.0) * 0.35;
    gl_FragColor = vec4(col, 1.0);
  }`

/** Filtro de pantalla. Pliegue: la imagen se espeja en ocho gajos, desde el borde hacia
 * el centro. Sol: todo se vuelve oro y solo quedan siluetas. */
export const FOLD_SHADER = {
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D tDiffuse; uniform float uFold, uAspect, uT, uSun;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (uFold < 0.003 && uSun < 0.003) { gl_FragColor = base; return; }
      vec2 c = (vUv - 0.5) * vec2(uAspect, 1.0);
      float r = length(c), seg = 6.28318 / 8.0;
      float a = mod(atan(c.y, c.x) + uT * 0.05, seg);
      a = abs(a - seg * 0.5) + 1.5708 - seg * 0.25;
      vec2 q = vec2(cos(a), sin(a)) * r / vec2(uAspect, 1.0) + 0.5;
      q = abs(q); q = 1.0 - abs(1.0 - q);   // fuera de cuadro, se espeja
      vec3 folded = texture2D(tDiffuse, q).rgb;
      float k = uFold * smoothstep(0.62 - uFold * 0.55, 0.80 - uFold * 0.45, r);
      vec3 col = mix(base.rgb, folded, k);
      float lum = dot(col, vec3(0.35, 0.5, 0.15));
      float ray = 0.5 + 0.5 * sin(atan(c.y, c.x) * 18.0 + uT * 0.12) * sin(atan(c.y, c.x) * 7.0 - uT * 0.09);
      vec3 gold = mix(vec3(0.93, 0.50, 0.08), vec3(1.0, 0.90, 0.56), exp(-r * 1.7) * 0.85 + 0.12 * ray);
      gold *= 0.80 + 0.26 * smoothstep(0.02, 0.55, lum);
      // La luz crece desde el centro.
      float s = uSun * (0.93 + 0.07 * uSun) * mix(smoothstep(1.3, 0.2, r - uSun * 1.6), 1.0, uSun);
      gl_FragColor = vec4(mix(col, gold, s * 0.94), 1.0);
    }`,
}
