// Shaders del mundo MICELIO: un bosque de noche donde casi toda la luz sale de los hongos.
// La madera, la tierra y las hojas leen lo mismo: la luna, las lámparas (los hongos
// abiertos) y una textura con la red viva, que es la que enciende las venas del suelo.

export const LAMPS = 9

const COMMON = `
  uniform float uT, uMistK, uFox, uSpan;
  uniform vec3 uMoonDir, uMoon, uSky, uMist;
  uniform vec4 uLamp[${LAMPS}]; uniform vec3 uLampC[${LAMPS}];
  uniform sampler2D uNet;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec3 orbs(vec2 p, float seed){
    vec2 id = floor(p), f = fract(p) - 0.5;
    float a = hash(id + seed), b = hash(id * 1.7 + seed + 3.1), c = hash(id * 2.3 + seed + 7.7);
    float r = 0.05 + 0.2 * b * b;
    float d = length(f - (vec2(a, c) - 0.5) * (0.96 - 2.0 * r));
    float disc = smoothstep(r, r * 0.55, d) * (0.5 + 0.6 * smoothstep(r * 0.4, r, d));
    vec3 tint = mix(vec3(0.10, 0.85, 0.50), mix(vec3(0.16, 0.42, 1.0), vec3(1.0, 0.55, 0.16), step(0.75, c)), step(0.45, c));
    return tint * disc * step(0.66, a) * (0.55 + 0.45 * sin(uT * (0.3 + b * 0.5) + a * 40.0));
  }
  vec3 envAt(vec3 d){
    float up = d.y, s = max(0.0, dot(d, uMoonDir));
    vec3 c = mix(uMist * 0.55, uSky, smoothstep(-0.7, 0.55, up));
    c += uMoon * (pow(s, 5.0) * 0.16 + pow(s, 40.0) * 0.30);
    float az = atan(d.x, -d.z);
    // Tres filas de troncos: cuanto más lejos, más se los come la bruma.
    float far = smoothstep(0.55, 0.62, noise(vec2(az * 15.0, up * 0.5)));
    float mid = smoothstep(0.60, 0.66, noise(vec2(az * 8.0 + 9.0, up * 0.35)));
    float near = smoothstep(0.66, 0.70, noise(vec2(az * 4.0 + 31.0, up * 0.25)));
    float haze = 0.35 + 0.65 * uMistK;
    c = mix(c, c * 0.62 + uMist * 0.05, far * 0.8);
    c = mix(c, uMist * 0.34 * haze, mid * 0.75);
    c = mix(c, uMist * 0.12, near * 0.9);
    // Rayos de luna que caen entre los troncos.
    float ray = smoothstep(0.55, 0.95, noise(vec2((az + up * 0.55) * 7.0, uT * 0.03)));
    c += uMoon * ray * 0.07 * smoothstep(-0.5, 0.4, up) * (0.4 + s);
    vec2 p = vec2(az, up * 1.1);
    c += (orbs(p * 6.0, 1.0) * 0.30 + orbs(p * 11.0 + 2.7, 9.0) * 0.26) * smoothstep(-0.75, -0.2, up) * smoothstep(0.7, 0.1, up);
    return c;
  }
  vec3 airy(vec3 c, vec3 pos){
    float d = max(0.0, distance(cameraPosition, pos) - 70.0);
    float k = 1.0 - exp(-d * (0.0025 + 0.006 * uMistK));
    return mix(c, uMist * 0.75, k);
  }
  // La red: verde una colonia, azul la otra.
  vec2 netAt(vec2 p){ return texture2D(uNet, p / (2.0 * uSpan) + 0.5).rg; }
  float ridge(vec2 p){ return 1.0 - abs(2.0 * noise(p) - 1.0); }
  // Venas de micelio: crestas de ruido torcidas, finas y ramificadas.
  float veins(vec2 p){
    p += vec2(noise(p * 0.35), noise(p * 0.35 + 17.0)) * 3.2;
    float a = smoothstep(0.90, 1.0, ridge(p * 0.33)), b = smoothstep(0.86, 1.0, ridge(p * 0.85 + 5.0));
    float c = smoothstep(0.80, 1.0, ridge(p * 1.9 + 11.0));
    return a + b * 0.6 + c * 0.3 * (0.4 + b);
  }
  vec3 netGlow(vec2 net, vec2 p, float gain){
    float all = net.r + net.g;
    vec3 tint = (vec3(0.10, 0.95, 0.50) * net.r + vec3(0.16, 0.42, 1.0) * net.g) / max(0.001, all);
    // Un latido recorre la red de adentro hacia afuera.
    float beat = pow(0.5 + 0.5 * sin(noise(p * 0.05) * 22.0 - uT * 0.9), 6.0);
    float dense = smoothstep(0.02, 0.75, all);
    return tint * dense * (veins(p) * (0.55 + 0.9 * beat) + 0.05) * gain * uFox;
  }
  // La luz de los hongos abiertos sobre lo que tienen cerca.
  vec3 lampsOn(vec3 pos, vec3 n, float wrap){
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${LAMPS}; i++) {
      vec3 to = uLamp[i].xyz - pos;
      float r2 = dot(to, to);
      float face = max(0.0, (dot(n, to) / sqrt(r2 + 0.01) + wrap) / (1.0 + wrap));
      sum += uLampC[i] * uLamp[i].w * face * (1.0 / (1.0 + r2 * 0.012)) * smoothstep(3200.0, 200.0, r2);
    }
    return sum * uFox;
  }
  vec3 lit(vec3 base, vec3 n, vec3 v, vec3 pos, float thin, float gloss){
    float d = dot(n, uMoonDir);
    vec3 c = base * (uSky * (0.55 + 0.45 * n.y) + uMoon * max(0.0, (d + 0.25) / 1.25));
    c += base * lampsOn(pos, n, 0.35) * 1.5;
    c += base * uMoon * thin * (max(0.0, -d) * 0.8 + pow(max(0.0, dot(-v, uMoonDir)), 2.0) * 0.6);
    vec3 h = normalize(v + uMoonDir);
    c += uMoon * pow(max(0.0, dot(n, h)), 28.0) * gloss;
    float rim = pow(1.0 - max(0.0, dot(n, v)), 3.0);
    c += (uSky * 0.9 + uMoon * 0.25 * max(0.0, d + 0.5)) * rim * (0.12 + gloss * 0.5);
    return c;
  }`

const PLAIN_VERT = `
  varying vec3 vPos; varying vec3 vN; varying vec3 vC;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = w.xyz; vN = mat3(modelMatrix) * normal; vC = color;
    gl_Position = projectionMatrix * viewMatrix * w;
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

// ─── Madera ────────────────────────────────────────────────────────────────
export const WOOD_VERT = PLAIN_VERT
export const WOOD_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec3 vC;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos);
    vec3 n = normalize(vN);
    n = dot(n, v) < 0.0 ? -n : n;
    float fine = noise(vPos.xz * 1.9 + vPos.y * 1.3), big = noise(vPos.xz * 0.11 + 4.0);
    vec3 base = vC * vec3(1.55, 1.30, 1.12) * (0.75 + 0.5 * fine);
    // Musgo en los lomos húmedos y liquen en costras.
    float moss = smoothstep(0.50, 0.66, big + 0.22 * (fine - 0.5)) * smoothstep(0.05, 0.65, n.y);
    base = mix(base, vec3(0.10, 0.24, 0.06) * (0.6 + 0.8 * fine), moss * 0.85);
    float crust = smoothstep(0.70, 0.76, noise(vPos.xz * 0.36 + vPos.y * 0.3 + 40.0) + 0.10 * fine) * (1.0 - moss);
    base = mix(base, vec3(0.42, 0.52, 0.46) * (0.7 + 0.5 * fine), crust * 0.7);
    vec3 c = lit(base, n, v, vPos, 0.0, 0.10 + 0.22 * uMistK);
    vec2 net = netAt(vPos.xz);
    // Por el flanco las venas siguen bajando: la altura también corre el dibujo.
    c += netGlow(net, vPos.xz + vPos.y * vec2(0.6, 0.8), 0.75) * smoothstep(-0.35, 0.25, n.y);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── La isla de tierra ─────────────────────────────────────────────────────
export const SOIL_VERT = `
  attribute float aCut; // 0 arriba, 1 en el corte
  varying vec3 vPos; varying vec3 vN; varying float vCut;
  void main(){
    vPos = position; vN = normal; vCut = aCut;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`
export const SOIL_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying float vCut;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos), n = normalize(vN);
    float az = atan(vPos.x, vPos.z);
    vec2 side = vec2(az * 90.0, vPos.y * 1.1);
    vec2 q = mix(vPos.xz, side, vCut);
    float a = noise(q * 0.5), b = noise(q * 1.7 + 3.0), g = noise(q * 4.6 + 9.0);
    vec3 humus = mix(vec3(0.10, 0.065, 0.040), vec3(0.27, 0.17, 0.085), a * 0.6 + b * 0.4) * (0.6 + 0.8 * g);
    float moss = smoothstep(0.52, 0.70, noise(vPos.xz * 0.06 + 11.0) + 0.2 * (b - 0.5)) * (1.0 - vCut);
    humus = mix(humus, vec3(0.07, 0.17, 0.05) * (0.5 + g), moss * 0.8);
    // En el corte se ven las capas y las piedras.
    float layer = 0.55 + 0.45 * noise(vec2(az * 5.0, vPos.y * 0.55 + noise(vec2(az * 14.0, 2.0)) * 1.8));
    humus *= mix(1.0, layer * 1.25, vCut);
    float stone = smoothstep(0.74, 0.79, noise(side * vec2(0.22, 0.42) + 30.0)) * vCut;
    humus = mix(humus, vec3(0.26, 0.27, 0.29) * (0.6 + 0.5 * g), stone);
    n = normalize(n + vec3(a - 0.5, 0.0, b - 0.5) * 0.9);
    vec3 c = lit(humus, n, v, vPos, 0.0, 0.16 + 0.25 * uMistK * b);
    vec2 net = netAt(vPos.xz * mix(1.0, 0.86, vCut));
    c += netGlow(net, q, mix(0.95, 1.35, vCut)) * (1.0 - stone);
    // Abajo la tierra es toda de la red, aunque arriba todavía no asome.
    float deep = vCut * smoothstep(-34.0, -4.0, vPos.y);
    c += mix(vec3(0.10, 0.95, 0.50), vec3(0.16, 0.42, 1.0), smoothstep(0.35, 0.65, noise(vec2(az * 1.3 + 5.0, 1.0)))) * veins(side * 0.8) * deep * 0.34 * uFox;
    c = mix(c, uMist * 0.35, vCut * smoothstep(-8.0, -40.0, vPos.y));
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Hojas caídas ──────────────────────────────────────────────────────────
export const LEAF_VERT = `
  attribute vec4 aAt;   // xyz, giro
  attribute vec4 aLook; // tamaño, enrosque, ladeo, tono
  varying vec3 vPos; varying vec3 vN; varying vec3 vK;
  vec3 pose(vec2 p){
    float L = aLook.x;
    vec3 q = vec3(p.x * L * 0.42, (p.x * p.x * 0.35 + p.y * p.y * 0.4) * aLook.y * L, p.y * L);
    float a = aLook.z; q.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xy;
    a = aAt.w; q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz;
    return q;
  }
  void main(){
    vec2 p = position.xy;
    vPos = aAt.xyz + pose(p);
    vN = normalize(cross(pose(p + vec2(0.0, 0.05)) - pose(p - vec2(0.0, 0.05)), pose(p + vec2(0.05, 0.0)) - pose(p - vec2(0.05, 0.0))));
    vK = vec3(p, aLook.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`
export const LEAF_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec3 vK;
  ${COMMON}
  void main(){
    float edge = 1.0 - vK.y * vK.y;
    if (abs(vK.x) > edge * (0.92 + 0.08 * sin(vK.y * 40.0))) discard;
    vec3 v = normalize(cameraPosition - vPos), n = normalize(vN);
    n = dot(n, v) < 0.0 ? -n : n;
    vec3 base = mix(vec3(0.30, 0.15, 0.055), vec3(0.62, 0.32, 0.09), fract(vK.z * 7.0));
    base = mix(base, vec3(0.46, 0.11, 0.06), step(0.8, fract(vK.z * 13.0)));
    float rib = smoothstep(0.07, 0.0, abs(vK.x)) + 0.5 * smoothstep(0.12, 0.0, abs(fract((vK.y - abs(vK.x) * 0.7) * 5.0) - 0.5));
    base *= 0.72 + 0.5 * noise(vK.xy * 6.0 + vK.z * 50.0) + 0.35 * min(1.0, rib);
    vec3 c = lit(base, n, v, vPos, 0.35, 0.14);
    c += netGlow(netAt(vPos.xz), vPos.xz, 0.16);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Musguito de la corteza ────────────────────────────────────────────────
export const TUFT_VERT = `
  attribute vec3 aLeaf;
  attribute vec4 aAt; attribute vec4 aUp; // aUp.w: semilla
  uniform float uT;
  varying vec3 vPos; varying vec3 vN; varying vec2 vK;
  void main(){
    float h = aLeaf.x, along = position.y, size = aAt.w, seed = aUp.w;
    vec3 up = aUp.xyz, t = normalize(cross(up, vec3(0.0, 0.0, 1.0))), b = cross(t, up);
    vec3 q;
    vN = up;
    if (aLeaf.z > 0.5) {
      float az = aLeaf.y + seed * 6.28, phi = 1.15 - 0.7 * h * h + along * 0.5;
      vec3 o = t * cos(az) + b * sin(az), s = -t * sin(az) + b * cos(az);
      q = up * h * 1.7 + (o * sin(phi) + up * cos(phi)) * along * 0.8 + s * position.x * 0.8;
      vN = normalize(up * sin(phi) - o * cos(phi));
    } else q = up * h * 1.7 + (t * position.x + b * position.z);
    q += t * sin(uT * 0.8 + seed * 9.0) * 0.05 * h;
    vPos = aAt.xyz + q * size;
    vK = vec2(h, seed);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`
export const TUFT_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec2 vK;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos), n = normalize(vN);
    vec3 base = mix(vec3(0.10, 0.27, 0.05), vec3(0.36, 0.52, 0.10), fract(vK.y * 7.0)) * (0.25 + 0.95 * vK.x);
    vec3 c = lit(base, n, v, vPos, 0.7, 0.18 * vK.x);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Hongos ────────────────────────────────────────────────────────────────
// Una sola malla para todos: el vértice trae (ángulo, avance) y la parte; la forma sale
// de las medidas de cada uno y de cuánto creció, se abrió y se marchitó.
export const SHROOM_VERT = `
  attribute vec3 aPart;  // 0 pie, 1 sombrero, 2 láminas; y: lado de la lámina
  attribute vec3 aRoot; attribute vec3 aUp;
  attribute vec4 aForm;  // alto, radio, alto del sombrero, radio del pie
  attribute vec4 aLook;  // semilla, giro, ladeo, forma
  attribute vec3 aLife;  // crece, abre, marchita
  uniform float uT;
  varying vec3 vPos; varying vec3 vN; varying vec4 vK; varying vec4 vLook; varying vec3 vLife;
  vec3 axis(float s){
    float H = aForm.x * (0.12 + 0.88 * aLife.x) * step(0.001, aLife.x);
    vec3 o = vec3(cos(aLook.y), 0.0, sin(aLook.y));
    float sway = sin(uT * 0.7 + aLook.x * 30.0) * 0.02;
    float lean = aLook.z * 0.5 + sway + aLife.z * 0.45;
    // Sale siguiendo la madera y se endereza hacia arriba.
    vec3 p = mix(aUp, vec3(0.0, 1.0, 0.0), 0.35 + 0.65 * s) * s + o * lean * s * s;
    p.y -= aLife.z * 0.30 * s * s;
    return p * H;
  }
  vec3 shape(float a, float t){
    float k = aLook.w, open = aLife.y, wilt = aLife.z;
    float g = 0.22 + 0.78 * aLife.x;
    if (aPart.x < 0.5) {
      float bulb = 1.0 + 0.8 * pow(1.0 - t, 4.0) - 0.25 * t;
      vec3 w = axis(t);
      float r = aForm.w * bulb * g * (1.0 - 0.3 * wilt);
      return w + vec3(cos(a), 0.0, sin(a)) * r;
    }
    float R = aForm.y * mix(0.30, 1.0, open) * g * (1.0 - 0.18 * wilt);
    float H = aForm.z * mix(1.5, 1.0, open) * g;
    float pleat = cos(a * 22.0);
    float r = R * pow(sin(t * 1.5708), 0.85);
    r *= 1.0 + pleat * 0.035 * t * t * step(2.5, k) + (0.05 * sin(a * 3.0 + aLook.x * 20.0) + 0.03 * sin(a * 7.0 + aLook.x * 50.0)) * t * t * (0.4 + wilt * 2.0);
    float y = -H * pow(t, mix(2.6, k < 0.5 ? 1.35 : 2.1, open));
    // El de linterna termina en embudo; el de tinta se da vuelta al marchitarse.
    if (k > 0.5 && k < 1.5) y += H * 0.75 * open * (t * t - 0.9 * exp(-t * t * 9.0));
    if (k > 2.5) y += wilt * H * 1.25 * t * t * t;
    if (k < 0.5) y += 0.22 * H * exp(-t * t * 40.0);
    if (aPart.x > 1.5) {
      float thick = 0.20 * H * (1.0 - t) + 0.02 * R;
      y -= thick + aPart.y * 0.11 * R * sin(3.1416 * min(1.0, t * 1.02)) * (0.3 + 0.7 * open);
      r *= 0.985;
    }
    vec3 top = axis(1.0);
    // El sombrero se ladea junto con el pie.
    vec3 lean = normalize(axis(1.0) - axis(0.86) + vec3(0.0, 0.0001, 0.0));
    vec3 q = vec3(cos(a) * r, y + H * 0.62, sin(a) * r);
    vec3 u = normalize(mix(vec3(0.0, 1.0, 0.0), lean, 0.75)), e = normalize(cross(u, vec3(0.0, 0.0, 1.0)));
    return top + e * q.x + u * q.y + cross(e, u) * q.z;
  }
  void main(){
    float a = position.x, t = position.y;
    vec3 p = shape(a, t);
    float e = 0.03, t0 = max(0.0, t - e), t1 = min(1.0, t + e);
    vec3 n = cross(shape(a, t1) - shape(a, t0), shape(a + e, max(t, 0.02)) - shape(a - e, max(t, 0.02)));
    vN = length(n) > 1e-7 ? normalize(n) : vec3(0.0, 1.0, 0.0);
    if (aPart.x > 1.5) vN = -vN;
    vPos = aRoot + p;
    vK = vec4(a, t, aPart.xy); vLook = aLook; vLife = aLife;
    gl_Position = aLife.x < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`
export const SHROOM_FRAG = `
  varying vec3 vPos; varying vec3 vN; varying vec4 vK; varying vec4 vLook; varying vec3 vLife;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos), n = normalize(vN);
    n = dot(n, v) < 0.0 ? -n : n;
    float a = vK.x, t = vK.y, part = vK.z, k = vLook.w, seed = vLook.x;
    float on = vLife.y * (1.0 - vLife.z), grain = noise(vec2(a * 9.0, t * 7.0) + seed * 60.0);
    float lines = 0.5 + 0.5 * cos(a * 44.0);
    vec3 cap, stem, gill, glow;
    if (k < 0.5) {        // campana: vidrio verde
      cap = mix(vec3(0.62, 0.86, 0.74), vec3(0.16, 0.50, 0.38), t); stem = vec3(0.50, 0.75, 0.66);
      gill = vec3(0.70, 1.0, 0.82); glow = vec3(0.16, 1.0, 0.56);
    } else if (k < 1.5) { // linterna: brasa
      cap = mix(vec3(0.95, 0.42, 0.08), vec3(0.72, 0.18, 0.03), t * t); stem = vec3(0.80, 0.48, 0.20);
      gill = vec3(1.0, 0.70, 0.26); glow = vec3(1.0, 0.46, 0.10);
    } else if (k < 2.5) { // parasol: rojo con costras claras
      cap = mix(vec3(0.86, 0.07, 0.04), vec3(0.90, 0.24, 0.05), t * t); stem = vec3(0.86, 0.82, 0.72);
      gill = vec3(0.95, 0.88, 0.76); glow = vec3(1.0, 0.36, 0.20);
      // Costras en anillos: un número entero por anillo, así no hay costura.
      float ring = floor(t * 6.0), many = 1.0 + ring * 4.0;
      vec2 w = vec2(a / 6.28319 * many + hash(vec2(ring, seed)), t * 6.0), id = vec2(mod(floor(w.x), many), ring), f = fract(w) - 0.5;
      f.x *= mix(1.0, 1.25, t);
      float wart = smoothstep(0.34, 0.24, length(f + (vec2(hash(id + seed), hash(id + seed + 5.0)) - 0.5) * 0.4)) * step(0.35, hash(id * 1.3 + seed));
      cap = mix(cap, vec3(0.96, 0.92, 0.80), wart * (1.0 - smoothstep(0.86, 0.95, t)));
    } else {              // tinta: violeta pálido que se vuelve negro
      cap = mix(vec3(0.72, 0.62, 0.92), vec3(0.34, 0.26, 0.56), t); stem = vec3(0.80, 0.78, 0.88);
      gill = vec3(0.42, 0.30, 0.62); glow = vec3(0.55, 0.32, 1.0);
      cap = mix(cap, vec3(0.03, 0.02, 0.05), smoothstep(1.0 - vLife.z * 1.1, 1.25 - vLife.z * 1.1, t));
    }
    vec3 base; float thin, shine, emit;
    if (part < 0.5) {
      base = stem * (0.55 + 0.45 * t) * (0.8 + 0.3 * noise(vec2(a * 5.0, t * 1.5) + seed * 9.0)); thin = 0.4; shine = 0.10;
      emit = 0.10 * smoothstep(0.5, 1.0, t);
      // Lo que baja de las láminas alumbra la parte alta del pie.
      base += glow * 0.12 * on * smoothstep(0.45, 1.0, t);
    } else if (part < 1.5) {
      float stria = smoothstep(0.35, 1.0, t) * (k < 0.5 || k > 2.5 ? 0.55 : 0.12);
      base = cap * (0.80 + 0.35 * grain) * (1.0 - stria * lines * 0.7); thin = 0.8; shine = k > 2.5 ? 0.12 : 0.5;
      // La luz de las láminas atraviesa el borde, que es más delgado.
      emit = (k < 0.5 ? 0.30 : 0.13) * (0.25 + 0.75 * t * t) * (1.0 - 0.45 * lines * stria);
    } else {
      base = gill * (0.55 + 0.45 * vK.w); thin = 0.6; shine = 0.0;
      emit = (k < 1.5 ? 0.85 : 0.22) * (0.55 + 0.45 * vK.w);
    }
    base = mix(base, base * vec3(0.42, 0.33, 0.24), vLife.z * 0.8);
    vec3 c = lit(base, n, v, vPos, thin, shine);
    float breath = 0.82 + 0.18 * sin(uT * 1.1 + seed * 12.0 + vPos.x * 0.06);
    c += glow * emit * on * breath * uFox;
    c += glow * pow(1.0 - max(0.0, dot(n, v)), 2.5) * 0.22 * on * step(part, 1.5) * step(k, 1.5) * uFox;
    // La base se hunde en la sombra de la madera.
    if (part < 0.5) c *= 0.35 + 0.65 * smoothstep(0.0, 0.22, t);
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Gírgola: malla que la escena rehace; la normal sale de la cara misma ──
export const OYSTER_VERT = `
  varying vec3 vPos; varying vec3 vC;
  void main(){ vPos = position; vC = color; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`
export const OYSTER_FRAG = `
  varying vec3 vPos; varying vec3 vC;
  ${COMMON}
  void main(){
    vec3 v = normalize(cameraPosition - vPos), n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    n = dot(n, v) < 0.0 ? -n : n;
    vec3 base = vC * (0.85 + 0.25 * noise(vPos.xz * 1.6 + vPos.y));
    vec3 c = lit(base, n, v, vPos, 0.7, 0.3) + vC * vec3(0.05, 0.20, 0.13) * uFox;
    gl_FragColor = vec4(airy(c, vPos), 1.0);
  }`

// ─── Halos: el aire húmedo alrededor de cada lámpara ───────────────────────
export const HALO_VERT = `
  attribute vec4 aTint; uniform float uProj;
  varying vec3 vT;
  void main(){
    vec4 mv = viewMatrix * vec4(position, 1.0);
    vT = aTint.rgb;
    gl_PointSize = 2.0 * aTint.a * uProj / max(-mv.z, 0.001);
    gl_Position = projectionMatrix * mv;
  }`
export const HALO_FRAG = `
  varying vec3 vT;
  void main(){
    float d = length(gl_PointCoord * 2.0 - 1.0);
    float k = max(0.0, 1.0 - d);
    gl_FragColor = vec4(vT * k * k * k, 1.0);
  }`
