// Shaders de la CLÍNICA. Todo el ornamento sale de la misma idea: una celda con
// anillos concéntricos, repetida con simetría de ocho.

const COMMON = `
  precision highp float;
  uniform float uT, uHue, uWarp, uGain, uMurk, uClock;   // uMurk: lo que carga la persona, 1..0
  uniform vec4 uSpell;   // x: cuánto brilla el paciente, y: de oro (1) o de colores (0), z: su altura
  uniform vec4 uAura;    // xyz del espíritu o ángel que pasa, w cuánto alumbra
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
    if (uAura.w > 0.0) {
      vec3 d = w - uAura.xyz;
      float k = uAura.w / (1.0 + dot(d, d) * 0.020);
      col = mix(col, vec3(1.0, 0.86, 0.62) * (0.2 + lum * 1.6), min(0.7, k));
    }
    if (uSpell.x > 0.0) {
      vec3 d = w - vec3(0.0, uSpell.z, 0.0);
      float k = uSpell.x / (1.0 + dot(d, d) * 0.016);
      vec3 tint = mix(pal(uClock * 0.045 - length(d) * 0.035), GOLD, uSpell.y);
      col = mix(col, tint * (0.25 + lum * 1.6), min(0.75, k)) + tint * k * 0.12;
    }
    return col;
  }
  // Kené: caminos de ángulo recto que doblan de celda en celda, con su línea fina al lado.
  float kene(vec2 p){
    vec2 c = floor(p), f = fract(p) - 0.5;
    if (hash(c) > 0.5) f.x = -f.x;
    f = f.x + f.y > 0.0 ? f : -f;
    float d = abs(max(abs(f.x - 0.5), abs(f.y - 0.5)) - 0.5);
    return max(1.0 - smoothstep(0.07, 0.11, d), 0.7 * (1.0 - smoothstep(0.015, 0.04, abs(d - 0.21))));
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
  #ifdef STRIDE
    attribute float aWing; uniform float uClock;
  #endif
  #ifdef SWIM
    uniform float uClock; uniform vec4 uSwim;   // largo de onda, cadencia, amplitud en y, en z
  #endif
  #ifdef DRIFT
    uniform float uClock;
  #endif
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vP; varying float vPart; varying float vSeed;
  void main(){
    vUv = uv; vPart = aPart; vSeed = aSeed; vP = position;
    vec3 p = position;
    #ifdef STRIDE
      // Las patas marchan en diagonal; el lomo sube y baja con ellas.
      float low = 1.0 - smoothstep(0.2, 3.4, p.y);
      p.x += aWing * sin(uClock * 4.2) * 1.15 * low;
      p.y += abs(aWing) * max(0.0, aWing * cos(uClock * 4.2)) * 0.7 * low + 0.14 * sin(uClock * 8.4) * (1.0 - low);
      if (p.x < -3.2) p.z += sin(uClock * 1.7 + p.x) * (-3.2 - p.x) * 0.35;
    #endif
    #ifdef SWIM
      float wave = sin(p.x * uSwim.x + uClock * uSwim.y) * smoothstep(3.0, -6.0, p.x);
      p.y += wave * uSwim.z; p.z += wave * uSwim.w;
    #endif
    #ifdef DRIFT
      // Cuelga en el agua: cuanto más abajo, más se mece.
      float hang = max(0.0, 5.0 - p.y);
      p.z += sin(p.y * 0.42 + uClock * 1.3) * hang * 0.075;
      p.x += cos(p.y * 0.36 + uClock * 0.9) * hang * 0.050;
    #endif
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
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vP; varying float vPart; varying float vSeed;
  void main(){
    vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    float rim = pow(1.0 - abs(dot(n, V)), 3.0);
    vec3 col;
    if (vPart > 13.5) {
      float face = 0.40 + 0.60 * max(0.0, dot(n, V));
      if (vPart > 20.5) {
        // Madera oscura, con la savia de color corriéndole por dentro.
        float grain = 0.6 + 0.4 * sin(vP.y * 5.0 + sin(vP.z * 4.0 + vP.x * 3.0) * 1.6);
        col = mix(vec3(0.10, 0.045, 0.06), vec3(0.30, 0.14, 0.12), grain) * (0.5 + face) + pal(vP.y * 0.05 - uClock * 0.06 + 0.45) * (rim * 0.9 + 0.22 * pow(0.5 + 0.5 * sin(vP.y * 1.3 - uClock * 1.8), 8.0));
      } else if (vPart > 19.5) {
        // Pétalo de ayahuma: rosado hondo en la base, amarillo en la punta.
        col = mix(vec3(0.95, 0.06, 0.30), vec3(1.0, 0.42, 0.40), smoothstep(0.15, 0.55, vUv.y));
        col = mix(col, vec3(1.0, 0.80, 0.28), smoothstep(0.62, 0.95, vUv.y)) * (0.60 + 0.50 * face);
      } else if (vPart > 18.5) {
        // Azul de cuentas: hileras de puntos de colores, como puestos a mano.
        vec2 p = vec2(vP.x * 2.6, atan(vP.z, vP.y - 4.3) * 3.2 + vP.y * 0.6); p.x += 0.5 * mod(floor(p.y), 2.0);
        vec2 c = floor(p); float d = length(fract(p) - 0.5);
        float path = 0.5 + 0.5 * sin(c.x * 0.55 + sin(c.y * 0.8) * 1.6 - uClock * 0.7);
        vec3 bead = mix(vec3(0.05, 0.42, 1.0), pal(floor(path * 5.0) / 5.0 + 0.12), step(0.52, path));
        col = vec3(0.01, 0.07, 0.30) * face + bead * smoothstep(0.42, 0.26, d) * (0.45 + 0.65 * face) + vec3(0.25, 0.75, 1.0) * rim * 0.9;
      } else if (vPart > 17.5) {
        // Escamas de agua: medias lunas de turquesa a violeta.
        vec2 p = vec2(atan(vP.z, vP.x) * 4.5, vP.y * 2.2); p.x += 0.5 * mod(floor(p.y), 2.0);
        vec2 f = fract(p) - vec2(0.5, 1.0); float d = length(f * vec2(1.0, 0.9));
        vec3 a = pal(0.10 + 0.10 * sin(vP.y * 0.5 - uClock * 0.6) + 0.05 * dot(n, V)), b = mix(a, vec3(0.75, 0.40, 1.0), 0.6);
        col = mix(a, b, smoothstep(0.2, 0.9, d)) * (0.35 + 0.65 * face) * (0.55 + 0.45 * smoothstep(1.02, 0.85, d)) + vec3(0.80, 1.0, 0.95) * (rim * 0.8 + 0.35 * smoothstep(0.10, 0.02, abs(d - 0.86)));
      } else if (vPart > 16.5) {
        col = mix(vec3(1.0, 1.0, 0.92), vec3(0.20, 0.95, 0.90), rim) * (0.85 + 0.25 * face); // luz sola
      } else if (vPart > 15.5) {
        // Relámpago: corazón blanco y un arcoíris en la orilla. Corre, no parpadea.
        float run = 0.75 + 0.25 * sin(vP.y * 2.2 + abs(vP.z) * 1.7 - uClock * 5.0);
        col = mix(vec3(0.80, 1.0, 1.0) * run, pal(rim * 0.8 + 0.12 + vP.y * 0.03 - uClock * 0.10) * 1.2, smoothstep(0.02, 0.35, rim));
      } else if (vPart > 14.5) {
        // Sombrero de hongo: vetas en espiral, de rojo a amarillo, con filo claro.
        float r = 1.0 - vUv.y, s = sin(vUv.x * 6.28318 + r * 34.0 - uClock * 0.8);
        col = mix(vec3(0.92, 0.07, 0.10), vec3(1.0, 0.55, 0.05), smoothstep(-0.2, 0.3, s));
        col = mix(col, vec3(1.0, 0.92, 0.45), smoothstep(0.80, 0.97, s) + smoothstep(0.46, 0.55, r)) * (0.55 + 0.55 * face) + vec3(1.0, 0.45, 0.85) * rim * 0.7;
      } else {
        // Red violeta: rombos con una cruz de luz en cada uno.
        vec2 p = vec2(vP.y + vP.z, vP.y - vP.z) * 1.25, f = abs(fract(p) - 0.5);
        float net = smoothstep(0.40, 0.46, max(f.x, f.y)), arm = min(f.x, f.y), x = (1.0 - smoothstep(0.02, 0.05, arm)) * step(max(f.x, f.y), 0.17);
        float wave = 0.5 + 0.5 * sin(vP.y * 0.9 - uClock * 1.6);
        col = mix(vec3(0.20, 0.03, 0.20), vec3(0.42, 0.07, 0.30), face) + mix(vec3(0.10, 0.80, 0.95), vec3(1.0, 0.45, 0.20), wave) * net * 0.75;
        col += vec3(0.35, 1.0, 1.0) * x * (0.5 + 0.7 * wave) + pal(0.72 + vP.y * 0.04) * rim * 1.1;
      }
      gl_FragColor = vec4(col * uGain, 1.0);
      return;
    }
    if (vPart > 6.5) {
      float face = 0.45 + 0.55 * max(0.0, dot(n, V));
      if (vPart > 12.5) {
        // Pétalo: un color por flor, más claro al centro y con nervaduras.
        float r = length(vP.xz);
        col = mix(vec3(1.0, 0.93, 0.70), pal(vSeed), smoothstep(0.10, 0.55, r));
        col = mix(col, pal(vSeed + 0.18), smoothstep(0.65, 1.05, r) * 0.7) * (0.72 + 0.45 * face);
        col = deepen(col, dist * 0.35);
      } else if (vPart > 11.5) {
        // Tornasol: el color depende de cómo le pega la mirada.
        float t = vSeed + 0.13 * dot(n, V) + 0.035 * sin(vP.x * 1.3 + uT * 0.6);
        float barb = 0.82 + 0.18 * sin(vP.x * 9.0 + vP.y * 7.0);
        col = pal(t) * barb * (0.45 + 0.65 * face) + pal(t + 0.3) * rim * 0.9 + pow(max(0.0, dot(n, normalize(V + vec3(0.0, 0.8, 0.0)))), 22.0) * 0.6;
      } else if (vPart > 10.5) {
        // Noche con rosetas encendidas: aros partidos y estrellas.
        vec2 p = vec2(vP.x * 1.05, atan(vP.z, vP.y - 3.4) * 1.7); vec2 c = floor(p), f = fract(p) - 0.5;
        f += (vec2(hash(c), hash(c + 9.0)) - 0.5) * 0.25;
        float d = length(f), broken = smoothstep(-0.55, -0.2, sin(atan(f.y, f.x) * 3.0 + hash(c + 3.0) * 6.28));
        float ring = (1.0 - smoothstep(0.045, 0.085, abs(d - 0.27))) * broken + (1.0 - smoothstep(0.03, 0.07, d));
        vec3 lit = mix(vec3(1.0, 0.62, 0.12), pal(hash(c) + uT * 0.05), 0.45);
        col = vec3(0.030, 0.016, 0.060) * (0.6 + face) + lit * ring * (0.65 + 0.35 * sin(uClock * 0.9 + hash(c) * 6.28)) + vec3(0.30, 0.45, 1.0) * rim * 0.9;
      } else if (vPart > 9.5) {
        float d = (1.0 - vUv.y) * 3.14159;
        col = mix(vec3(1.0, 0.98, 0.93), vec3(0.96, 0.72, 0.30), smoothstep(1.1, 1.7, d));
        col = mix(mix(vec3(0.02, 0.62, 0.86), vec3(0.05, 0.20, 0.85), smoothstep(0.35, 0.85, d)), col, smoothstep(0.86, 0.92, d));
        col = mix(INK, col, smoothstep(0.40, 0.46, d)) * (0.7 + 0.3 * face);
      } else if (vPart > 8.5) {
        // Fuego: lenguas que suben por la figura.
        float lick = sin(vP.y * 1.6 - uClock * 3.2 + sin(vP.x * 2.1 + vP.z * 2.6 + uClock * 1.3) * 1.4);
        col = mix(vec3(0.92, 0.16, 0.02), vec3(1.0, 0.62, 0.08), smoothstep(-0.6, 0.7, lick));
        col = mix(col, vec3(1.0, 0.94, 0.66), smoothstep(0.55, 1.0, lick) * 0.85 + rim * 0.35);
      } else if (vPart > 7.5) {
        // Pluma de nácar, con las barbas marcadas y un borde de color.
        float barb = 0.86 + 0.14 * sin(vUv.y * 46.0 + abs(vUv.x - 0.5) * 95.0);
        col = mix(vec3(0.60, 0.50, 0.66), vec3(1.0, 0.95, 0.84), face) * barb;
        col = mix(col, pal(0.55 + vUv.y * 0.5 + uT * 0.05 + vP.y * 0.05), 0.14 + 0.45 * rim);
        col += vec3(1.0, 0.72, 0.28) * (1.0 - smoothstep(0.0, 0.45, vUv.y)) * 0.35;
      } else {
        vec2 q = vec2(vP.x + vP.z * 0.35, atan(vP.z, vP.y + 0.0001) * 1.6);
        if (abs(n.y) < 0.5 && uCells.x < 1.5) q = vec2(atan(vP.z, vP.x) * 2.0, vP.y);
        float k = kene(q * uCells.y);
        vec3 lit = pal(vSeed + q.x * 0.045 - uT * 0.10);
        col = vec3(0.10, 0.02, 0.07) * face + lit * k * (0.75 + 0.35 * sin(q.x * 0.6 - uClock * 1.6)) + pal(vSeed + 0.4) * rim * 0.8;
      }
      gl_FragColor = vec4(col * uGain, 1.0);
      return;
    }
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
    // Sombra de la tarima.
    if (uSpan <= 0.0) lit *= 0.35 + 0.65 * smoothstep(0.6, 1.5, length(vW.xz) / 4.4);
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
  varying vec2 vUv; varying vec3 vW; varying float vK; varying float vSeed;
  attribute float aK; attribute float aSeed;
  void main(){
    vUv = uv * 2.0 - 1.0; vK = aK; vSeed = aSeed;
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
  uniform float uBeat; uniform float uOpen;
  varying vec2 vUv; varying vec3 vW;
  void main(){
    float r = length(vUv), a = atan(vUv.y, vUv.x);
    vec3 col = vec3(0.0); float alpha = 0.0;
    for (int i = 0; i < 6; i++) {
      float l = float(i), n = 16.0 - l * 2.0;
      float turn = uT * 0.06 * (mod(l, 2.0) * 2.0 - 1.0);
      float lobe = abs(cos((a + turn) * n * 0.5));
      float edge = (0.98 - l * 0.145 + uBeat * 0.02 * sin(uT * 1.14 + l)) * (0.84 + 0.16 * pow(lobe, 0.6));
      edge *= smoothstep(0.0, 1.0, uOpen * 1.6 - (5.0 - l) * 0.12); // se abre de adentro hacia afuera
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
  uniform vec3 uGlow;
  varying vec2 vUv; varying float vK;
  void main(){
    float r = length(vUv), a = atan(vUv.y, vUv.x);
    float ray = 0.55 + 0.45 * sin(a * 24.0 + uT * 0.25) * sin(a * 9.0 - uT * 0.17);
    float g = exp(-r * 3.6) * (0.55 + 0.75 * ray) + 0.45 * smoothstep(0.035, 0.0, abs(r - 0.52)) * ray;
    g *= (1.0 - smoothstep(0.7, 1.0, r)) * vK;
    gl_FragColor = vec4(uGlow * g, 1.0);
  }`

/** El haz que baja de la lámpara al paciente. */
export const BEAM_FRAG = `
  ${COMMON}
  uniform float uLift; uniform float uOpen;
  varying vec2 vUv; varying vec3 vW;
  void main(){
    vec2 q = vUv * 0.5 + 0.5;
    float line = pow(0.5 + 0.5 * sin(q.x * 6.28318 * 16.0 + uT * 0.3), 6.0);
    float run = 0.6 + 0.4 * sin(q.y * 26.0 + uT * 1.6);
    float k = (0.04 + line * 0.16 * run) * smoothstep(0.0, 0.2, q.y) * (1.0 - smoothstep(0.8, 1.0, q.y));
    gl_FragColor = vec4(mix(pal(q.x * 2.0 + uHue), vec3(1.0, 0.72, 0.28), uLift) * k * (0.6 + uLift) * uOpen, 1.0);
  }`

/** El paciente: una silueta negra; el color solo le corre por el borde. */
export const PATIENT_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vSeed;
  uniform float uLift;
  uniform vec4 uCrown;   // x: cuánto brilla la luz, y: hasta qué altura lo ha llenado
  void main(){
    vec3 V = normalize(cameraPosition - vW);
    float rim = pow(1.0 - abs(dot(normalize(vN), V)), 2.2);
    vec3 col = INK + mix(pal(vW.y * 0.09 + uT * 0.06 + uHue), GOLD, uLift * 0.7) * rim * 1.15;
    // Cargada, se le mueven sombras por dentro; limpia, da su propia luz.
    float worm = smoothstep(0.55, 0.95, sin(vW.y * 2.3 + sin((vW.x + vW.z) * 2.2 + uT * 1.3) * 1.6 - uT * 0.9));
    col += vec3(0.16, 0.34, 0.07) * worm * uMurk * 0.8;
    col += mix(GOLD, vec3(0.62, 0.95, 1.0), 0.55) * (0.34 + 0.75 * rim) * (1.0 - uMurk) * (1.0 - uMurk);
    if (uSpell.x > 0.0) {
      // Con un espíritu adentro: franjas de color que viajan por el cuerpo, u oro que corre.
      float along = vW.y * 0.13 - uClock * 0.11;
      vec3 n = normalize(vN);
      float run = 0.5 + 0.5 * sin(vW.y * 2.0 + n.x * 2.5 - uClock * 1.7);
      vec3 hues = mix(pal(along + n.y * 0.10), pal(along + 0.34), run * 0.6);
      vec3 gold = mix(vec3(0.85, 0.40, 0.03), vec3(1.0, 0.86, 0.42), run);
      vec3 lit = mix(hues, gold, uSpell.y) * (0.70 + 0.30 * n.y) + vec3(1.0, 0.95, 0.80) * rim * 0.55;
      lit += kene(vec2(vW.y, atan(n.z, n.x + 0.001)) * 1.7) * vec3(1.0, 0.96, 0.82) * 0.45;
      col = mix(col, lit, uSpell.x);
    }
    if (uCrown.x > 0.0) {
      // La luz lo llena de la coronilla hacia abajo, con un borde vivo donde va llegando.
      float in01 = smoothstep(uCrown.y - 0.5, uCrown.y + 0.5, vW.y), edge = exp(-abs(vW.y - uCrown.y) * 2.2);
      vec3 n = normalize(vN);
      float face = abs(dot(n, V)), wave = 0.5 + 0.5 * sin(vW.y * 3.2 + uClock * 2.0);
      vec3 pearl = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.95, 0.72), 0.35 * wave + 0.65 * smoothstep(-0.5, 0.9, n.y));
      pearl = mix(pearl, pal(vW.y * 0.11 - uClock * 0.05), 0.30 * (1.0 - face)) * 1.25 + vec3(1.0, 0.95, 0.85) * rim * 0.8;
      col = mix(col, pearl, in01 * uCrown.x * 0.9) + vec3(1.0, 0.92, 0.72) * edge * uCrown.x * 0.5;
    }
    gl_FragColor = vec4(col * uGain, 1.0);
  }`

/** La luz que baja de la lámpara a la coronilla. `q.y` va de 0 abajo a 1 arriba. */
export const CROWN_FRAG = `
  ${COMMON}
  uniform vec4 uCrown;
  varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){
    vec2 q = vUv * 0.5 + 0.5;
    float thread = 0.5 + 0.5 * sin(q.x * 6.28318 * 9.0 + sin(q.y * 7.0 + uClock) * 0.8);
    float run = 0.7 + 0.3 * sin(q.y * 20.0 + uClock * 3.0);
    float k = (0.35 + 0.65 * thread * run) * (1.0 - smoothstep(0.85, 1.0, q.y));
    gl_FragColor = vec4(mix(vec3(1.0, 0.80, 0.45), vec3(1.0, 0.98, 0.95), thread) * k * uCrown.x, 1.0);
  }`

/** El loto que se abre sobre la coronilla: tres coronas de pétalos de luz. */
export const LOTUS_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vW;
  uniform vec4 uCrown;
  void main(){
    float r = length(vUv), a = atan(vUv.y, vUv.x), g = exp(-r * 6.0) * 1.2;
    for (int i = 0; i < 3; i++) {
      float f = float(i), n = 8.0 + f * 6.0, turn = a * n * 0.5 + uClock * (0.10 - f * 0.07) * n * 0.5;
      float edge = (0.40 + f * 0.24) * uCrown.z * (0.55 + 0.45 * abs(cos(turn)));
      g += smoothstep(0.045, 0.0, abs(r - edge)) * (1.1 - f * 0.2) + 0.16 * step(r, edge);
    }
    g *= 1.0 - smoothstep(0.85, 1.0, r);
    gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85), pal(a * 0.159 + r * 0.6), 0.45) * g * uCrown.x, 1.0);
  }`

/** Humo: jirones que se tuercen solos. Se ve por dentro, no como una mancha. */
export const SMOKE_FRAG = `
  ${COMMON}
  uniform vec3 uThin, uThick;   // color de la orilla y del corazón
  varying vec2 vUv; varying float vK; varying float vSeed;
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }
  float fbm(vec2 p){ return vnoise(p) * 0.55 + vnoise(p * 2.1 + 7.0) * 0.29 + vnoise(p * 4.3 + 3.0) * 0.16; }
  void main(){
    float r = length(vUv);
    if (vK < 0.004 || r > 1.0) discard;
    vec2 p = vUv * 1.5 + vSeed * 40.0;
    vec2 bend = vec2(fbm(p + uClock * 0.07), fbm(p + 9.0 - uClock * 0.05)) - 0.5;
    float d = fbm(p * vec2(1.0, 0.75) + bend * 3.2 - vec2(0.0, uClock * 0.10));
    // Hebras: crestas del ruido, como el humo que sale de una brasa.
    float strand = 1.0 - smoothstep(0.0, 0.10, abs(d - 0.52));
    float body = smoothstep(0.34, 0.75, d) * 0.55 + strand * 0.55;
    float a = body * (1.0 - smoothstep(0.25, 1.0, r)) * vK * 0.62;
    gl_FragColor = vec4(mix(uThin, uThick, strand * 0.7 + body * 0.3) * (0.75 + 0.35 * strand) * uGain, a);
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

// La gran boa: un negro que se traga la luz. El dibujo de rombos y las escamas solo se
// encienden de a ratos, en una onda que le recorre el lomo.
export const BOA_VERT = `
  attribute float aPart; varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart;
  uniform float uClock;
  void main(){
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vUv = uv; vPart = aPart; vN = normalize(mat3(m) * normal);
    vec3 p = position;
    // Las branquias se abren y se cierran como si respirara.
    #ifdef GILLS
      float free = max(0.0, abs(p.z) - 2.8);
      p.y += sin(uClock * 1.5 + abs(p.z) * 0.35) * free * 0.09; p.x += cos(uClock * 1.5 + p.y * 0.4) * free * 0.10;
    #endif
    vec4 w = m * vec4(p, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
export const BOA_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart;
  void main(){
    vec3 n = normalize(vN), V = normalize(cameraPosition - vW);
    if (vPart > 0.5) {
      gl_FragColor = vec4(mix(vec3(1.0, 0.34, 0.02), vec3(1.0, 0.92, 0.55), 0.5 + 0.5 * sin(uClock * 3.0 + vW.y)), 1.0);
      return;
    }
    float rim = pow(1.0 - abs(dot(n, V)), 2.6);
    // Escamas: filas corridas media celda.
    vec2 p = vec2(vUv.x * 26.0, vUv.y * 2.1); p.x += 0.5 * mod(floor(p.y), 2.0);
    vec2 f = fract(p) - 0.5;
    float edge = smoothstep(0.30, 0.50, length(f * vec2(1.0, 0.85)));
    // Rombos sobre el lomo (uv.x = 0.25 es arriba).
    float back = abs(vUv.x - 0.25) * 4.0;
    float zig = abs(fract(vUv.y / 7.0) - 0.5) * 2.0;
    float line = 1.0 - smoothstep(0.05, 0.10, abs(back - 0.12 - zig * 0.72));
    float inner = 1.0 - smoothstep(0.03, 0.06, abs(back - 0.02 - zig * 0.42));
    float wave = pow(0.5 + 0.5 * sin(vUv.y * 0.20 - uClock * 1.5), 3.0);
    vec3 hue = pal(0.02 + 0.16 * dot(n, V) + vUv.y * 0.012 + uClock * 0.02);
    vec3 col = vec3(0.006, 0.004, 0.014);
    col += hue * edge * (0.10 + 0.40 * rim);
    col += (GOLD * line + hue * inner) * (0.55 + 0.95 * wave) * step(0.001, vUv.y);
    col += mix(vec3(0.35, 0.20, 1.0), hue, 0.4) * rim * 1.5;
    gl_FragColor = vec4(col * uGain, 1.0);
  }`

/** El ajolote: 0 piel de oro del cuerpo, 0.25 de la cabeza, 1 ojos azules, 2 boca, 3 branquias. */
export const AXOLOTL_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vPart;
  void main(){
    vec3 n = normalize(vN), V = normalize(cameraPosition - vW);
    float face = abs(dot(n, V)), rim = pow(1.0 - face, 2.4);
    vec3 col;
    if (vPart > 2.5) {
      // Barbas: oro en la raíz, coral al medio y luz en la punta.
      col = mix(vec3(1.0, 0.66, 0.16), vec3(1.0, 0.30, 0.38), smoothstep(0.1, 0.55, vUv.y));
      col = mix(col, vec3(1.0, 0.90, 0.72), smoothstep(0.65, 1.0, vUv.y)) * (0.75 + 0.25 * sin(uClock * 1.6 - vUv.y * 4.0 + vW.y * 0.4)) + vec3(1.0, 0.7, 0.5) * rim * 0.4;
    } else if (vPart > 1.5) col = vec3(0.30, 0.07, 0.04);
    else if (vPart > 0.5) {
      // Zafiro redondo: pupila chica, un brillo y la orilla de oro.
      float glint = pow(max(0.0, dot(n, normalize(V + vec3(0.25, 0.7, 0.1)))), 40.0);
      col = mix(vec3(0.02, 0.25, 0.95), vec3(0.20, 0.88, 1.0), smoothstep(0.55, 0.85, face)) * (1.05 + 0.15 * sin(uClock * 1.7));
      col = mix(col, vec3(0.01, 0.02, 0.10), smoothstep(0.955, 0.975, face));
      col = mix(GOLD, col, smoothstep(0.22, 0.34, face)) + glint;
    } else {
      // Piel lisa y mojada, con pecas de luz.
      vec2 p = vPart > 0.1 ? vUv * vec2(20.0, 11.0) : vec2(vUv.x * 11.0, vUv.y * 0.62);
      vec2 c = floor(p), f = fract(p) - 0.5 - (vec2(hash(c), hash(c + 7.0)) - 0.5) * 0.5;
      float dotted = smoothstep(0.20, 0.08, length(f) / (0.5 + hash(c + 3.0))) * step(0.35, hash(c + 5.0));
      float sheen = 0.5 + 0.5 * sin(dot(reflect(-V, n), vec3(1.6, 3.4, 1.2)) + uClock * 0.35);
      col = mix(vec3(0.72, 0.30, 0.03), vec3(1.0, 0.76, 0.26), sheen * 0.6 + 0.4 * (0.5 + 0.5 * n.y)) * (0.55 + 0.55 * face);
      col += vec3(1.0, 0.95, 0.70) * dotted * (0.35 + 0.35 * sin(uClock * 1.3 + hash(c) * 6.28));
      col += mix(vec3(1.0, 0.55, 0.45), vec3(1.0, 0.92, 0.66), 0.5 + 0.5 * n.y) * rim * 0.95 + pow(sheen, 14.0) * 0.45;
    }
    gl_FragColor = vec4(col * uGain, 1.0);
  }`
/** Su aleta: un velo que deja ver a través, con nervaduras. */
export const FIN_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vP;
  void main(){
    float edge = length(vP.xy / vec2(1.5, 1.0));
    float vein = 0.6 + 0.4 * sin(vP.x * 16.0 + vP.y * 2.0);
    float k = (0.10 + 0.13 * vein) * (1.0 - smoothstep(0.75, 1.0, edge)) + 0.10 * smoothstep(0.3, 0.9, vP.y);
    gl_FragColor = vec4(mix(vec3(1.0, 0.70, 0.25), vec3(1.0, 0.55, 0.60), smoothstep(0.0, 1.0, vP.y)) * k * uGain, 1.0);
  }`

/** Arcos eléctricos en un plano que mira a la cámara: hilos que se arrastran, sin destellos. */
export const ARC_FRAG = `
  ${COMMON}
  varying vec2 vUv; varying float vK; varying float vSeed;
  float wob(float x, float s){ return sin(x * 3.1 + s + uClock * 0.9) * 0.5 + sin(x * 7.7 - s * 2.0 - uClock * 1.7) * 0.27 + sin(x * 17.0 + s * 5.0 + uClock * 2.9) * 0.13; }
  void main(){
    float r = length(vUv), a = atan(vUv.y, vUv.x);
    if (vK < 0.004 || r > 1.0) discard;
    vec3 col = vec3(0.0);
    for (int i = 0; i < 7; i++) {
      float f = float(i), at = f * 0.8976 + vSeed * 6.0 + 0.25 * sin(uClock * 0.31 + f * 2.0);
      float off = a - at - wob(r * 2.2, f * 4.0 + vSeed * 9.0) * 0.55 * r;
      off = abs(atan(sin(off), cos(off))) * r;
      float life = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(uClock * 0.8 + f * 1.9));
      col += (vec3(0.85, 0.97, 1.0) * 0.010 / (off + 0.010) + pal(f * 0.17 + uClock * 0.05) * 0.030 / (off + 0.035)) * life;
    }
    col *= smoothstep(1.0, 0.45, r) * smoothstep(0.02, 0.14, r) * vK;
    gl_FragColor = vec4(col * 0.8, 1.0);
  }`

/** Filtro de pantalla. Peso: la imagen se hunde y se tuerce, y se va la luz. Pliegue: la imagen se espeja en ocho gajos, desde el borde hacia
 * el centro. Sol: todo se vuelve oro y solo quedan siluetas. */
export const FOLD_SHADER = {
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D tDiffuse; uniform float uFold, uAspect, uT, uSun, uWeight, uVivid, uVolt;
    vec3 wheel(float t){ return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
    // Aire espeso: todo tiembla lento, y más lejos del centro.
    vec2 sag(vec2 uv){
      vec2 c = uv - 0.5; float r = length(c);
      vec2 w = vec2(sin(uv.y * 9.0 + uT * 0.9) + 0.5 * sin(uv.y * 23.0 - uT * 1.4), cos(uv.x * 7.0 - uT * 0.7) + 0.5 * sin(uv.x * 19.0 + uT * 1.1));
      float beat = 0.6 + 0.4 * sin(uT * 1.9);
      return 0.5 + c * (1.0 - uWeight * (0.05 + 0.03 * beat) * (1.0 - r)) + w * uWeight * 0.0075 * (0.35 + r * 1.6);
    }
    vec3 seen(vec2 uv){
      if (uWeight < 0.003) return texture2D(tDiffuse, uv).rgb;
      // Los colores se despegan hacia los bordes.
      vec2 at = sag(uv), off = (at - 0.5) * 0.010 * uWeight;
      return vec3(texture2D(tDiffuse, at + off).r, texture2D(tDiffuse, at).g, texture2D(tDiffuse, at - off).b);
    }
    void main(){
      if (uFold < 0.003 && uSun < 0.003 && uWeight < 0.003 && uVivid < 0.003 && uVolt < 0.003) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec3 base = seen(vUv);
      vec2 c = (vUv - 0.5) * vec2(uAspect, 1.0);
      float r = length(c), seg = 6.28318 / 8.0;
      float a = mod(atan(c.y, c.x) + uT * 0.05, seg);
      a = abs(a - seg * 0.5) + 1.5708 - seg * 0.25;
      vec2 q = vec2(cos(a), sin(a)) * r / vec2(uAspect, 1.0) + 0.5;
      q = abs(q); q = 1.0 - abs(1.0 - q);   // fuera de cuadro, se espeja
      vec3 folded = seen(q);
      float k = uFold * smoothstep(0.62 - uFold * 0.55, 0.80 - uFold * 0.45, r);
      vec3 col = mix(base, folded, k);
      float lum = dot(col, vec3(0.35, 0.5, 0.15));
      // Se va la luz desde los bordes y queda un violeta hondo; lo encendido se salva.
      vec3 deep = mix(vec3(lum) * vec3(0.52, 0.30, 0.95), col, 0.45) * mix(1.0, 0.42, smoothstep(0.2, 1.0, r)) + col * smoothstep(0.55, 1.0, lum) * 0.25;
      // Si trae color, en vez de apagarse la sala se tiñe: olas de color que respiran hondo.
      vec3 tide = wheel(r * 0.7 - uT * 0.045 + 0.10 * sin(atan(c.y, c.x) * 3.0 + uT * 0.2));
      vec3 rich = clamp(mix(vec3(lum), col, 1.0 + 0.75 * uVivid), 0.0, 1.5);
      rich = rich * mix(vec3(1.0), 0.50 + 0.95 * tide, 0.60 * uVivid) + tide * 0.09 * uVivid * smoothstep(0.1, 0.9, r);
      rich *= 1.0 - 0.38 * uWeight * smoothstep(0.45, 1.1, r);
      col = mix(mix(col, deep, uWeight), rich, uVivid);
      if (uVolt > 0.003) {
        // Corriente: los contornos se encienden por franjas que recorren la sala.
        vec2 px = vec2(0.0016 / uAspect, 0.0016);
        float e = length(seen(vUv + px) - seen(vUv - px)) + length(seen(vUv + vec2(px.x, -px.y)) - seen(vUv + vec2(-px.x, px.y)));
        float run = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(r * 9.0 - uT * 1.6 + sin(c.x * 6.0 + uT * 0.5) * 1.2), 3.0);
        col += mix(vec3(0.15, 0.75, 1.0), vec3(1.0, 0.25, 0.95), 0.5 + 0.5 * sin(c.y * 4.0 + uT * 0.6)) * smoothstep(0.12, 0.9, e) * run * uVolt * 0.85;
      }
      float ray = 0.5 + 0.5 * sin(atan(c.y, c.x) * 18.0 + uT * 0.12) * sin(atan(c.y, c.x) * 7.0 - uT * 0.09);
      vec3 gold = mix(vec3(0.93, 0.50, 0.08), vec3(1.0, 0.90, 0.56), exp(-r * 1.7) * 0.85 + 0.12 * ray);
      gold *= 0.80 + 0.26 * smoothstep(0.02, 0.55, lum);
      // La luz crece desde el centro.
      float s = uSun * (0.93 + 0.07 * uSun) * mix(smoothstep(1.3, 0.2, r - uSun * 1.6), 1.0, uSun);
      gl_FragColor = vec4(mix(col, gold, s * 0.94), 1.0);
    }`,
}
