// Forma del Pleurotus (gírgola): racimos que brotan del flanco del tronco, cada
// hongo con pie corto y excéntrico, sombrero en abanico y láminas por debajo.
// El "deforme" (mucho CO2) es lo contrario: pie largo, sin sombrero.
// Puro: sin three/DOM. Marco local: origen en la corteza, +x hacia afuera del
// tronco, +y arriba, +z a lo largo.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)

const CAP_R = 6          // radio del sombrero adulto (mundo)
const STEM_LEN = 3.3
const FAN = Math.PI * 1.3 // abertura del abanico
const NA = 34            // gajos del sombrero
const NT = 7             // anillos del sombrero
const GILLS = 29
const STEM_SIDES = 10
const STEM_SEGS = 5

/** Los hongos de un racimo: tamaño, giro, inclinación, atraso y punto de arranque. */
export function createCluster(rand = Math.random) {
  const n = 6 + Math.floor(rand() * 3)
  return Array.from({ length: n }, (_, i) => {
    const spread = i / (n - 1) - 0.5
    return {
      size: 0.55 + rand() * 0.65,
      yaw: -spread * 1.9 + (rand() - 0.5) * 0.4,
      tilt: (rand() - 0.6) * 0.3,
      delay: rand() * 0.35,
      // arranque: casi el mismo punto, escalonado en altura y a lo largo
      at: [0, (rand() - 0.5) * 5, spread * 9 + (rand() - 0.5) * 2],
    }
  })
}

/** Radio del borde según el ángulo del abanico (más largo al frente, ondulado). */
const rim = (a, R) => R * (0.74 + 0.26 * Math.cos(a * 0.75) + 0.05 * Math.sin(a * 6))

/**
 * Geometría de UN hongo.
 * @param {{size:number,yaw:number,tilt:number,delay:number}} m
 * @param {number} grow 0..1 del racimo
 */
export function mushroomGeometry(m, grow, deformed = false) {
  const g = clamp01((grow - m.delay) / (1 - m.delay))
  const out = { top: [], under: [], stem: [], gills: [], margin: [], stemTop: [0, 0, 0], stemLength: 0, capRadius: 0 }
  if (g <= 0) return out
  const cy = Math.cos(m.yaw), sy = Math.sin(m.yaw)
  const turn = (x, y, z) => [x * cy - z * sy, y, x * sy + z * cy]

  // ── Pie ──────────────────────────────────────────────────────────────────
  const len = STEM_LEN * m.size * (deformed ? 4.5 : 1) * (0.35 + 0.65 * clamp01(g * (deformed ? 1 : 2)))
  // El normal sale hacia afuera y se levanta apenas; el deforme se estira hacia arriba.
  const rise = deformed ? 0.75 : 0.45
  const axis = (s) => [len * s * (1 - rise * 0.45 * s), len * s * s * rise, Math.sin(s * 3 + m.size * 7) * (deformed ? 0.9 : 0.15) * s]
  const radius = (s) => m.size * (deformed ? 0.5 : 1.15) * (1 - 0.3 * s) * (0.4 + 0.6 * smooth(g))
  for (let i = 0; i < STEM_SEGS; i++) {
    const s0 = i / STEM_SEGS, s1 = (i + 1) / STEM_SEGS
    const a = axis(s0), b = axis(s1)
    for (let k = 0; k < STEM_SIDES; k++) {
      const q = (s, c, th) => turn(c[0], c[1] + Math.cos(th) * radius(s), c[2] + Math.sin(th) * radius(s))
      const t0 = (k / STEM_SIDES) * Math.PI * 2, t1 = ((k + 1) / STEM_SIDES) * Math.PI * 2
      const shade = 0.55 + 0.35 * Math.cos(t0)
      out.stem.push({ p: [q(s0, a, t0), q(s1, b, t0), q(s1, b, t1)], shade })
      out.stem.push({ p: [q(s0, a, t0), q(s1, b, t1), q(s0, a, t1)], shade })
    }
  }
  const tip = axis(1)
  out.stemTop = turn(tip[0], tip[1], tip[2])
  out.stemLength = len

  // ── Sombrero: abanico que nace en la punta del pie ───────────────────────
  const R = CAP_R * m.size * (0.04 + 0.96 * Math.pow(g, 1.6)) * (deformed ? 0.12 : 1)
  out.capRadius = R
  /** Punto del sombrero: a = ángulo del abanico, t = 0 (pie) … 1 (borde). */
  const cap = (a, t, upper, drop = 0) => {
    const r = rim(a, R) * t
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const h = upper
      ? R * (0.04 + 0.22 * Math.sin(Math.PI * t * 0.85))   // domo
      : R * (-0.04 + 0.12 * t)                             // embudo
    return turn(tip[0] + x, tip[1] + h + m.tilt * x - drop, tip[2] + z)
  }
  const a0 = -FAN / 2, da = FAN / NA
  for (let i = 0; i < NA; i++) {
    const a = a0 + i * da, b = a + da
    for (let j = 0; j < NT; j++) {
      const t0 = j / NT, t1 = (j + 1) / NT
      for (const upper of [true, false]) {
        const list = upper ? out.top : out.under
        const shade = upper ? 0.55 + 0.45 * t1 : 0.35 + 0.2 * t1
        list.push({ p: [cap(a, t0, upper), cap(a, t1, upper), cap(b, t1, upper)], shade })
        if (j > 0) list.push({ p: [cap(a, t0, upper), cap(b, t1, upper), cap(b, t0, upper)], shade })
      }
    }
  }
  for (let i = 0; i <= NA; i++) out.margin.push(cap(a0 + i * da, 1, true))
  if (!deformed) {
    for (let i = 0; i < GILLS; i++) {
      const a = a0 + (FAN * (i + 0.5)) / GILLS
      // Por debajo de la cara inferior, para que no las tape.
      out.gills.push([cap(a, 0.06, false, R * 0.03), cap(a, 0.95, false, R * 0.04)])
    }
  }
  return out
}

/** Una espora recién soltada en `origin` (mundo). */
export function createSpore(origin, rand = Math.random) {
  return {
    x: origin[0] + (rand() - 0.5) * 3, y: origin[1], z: origin[2] + (rand() - 0.5) * 3,
    vx: 0, vy: -(1.2 + rand() * 2), vz: 0,
    age: 0, ttl: 5 + rand() * 4,
  }
}

const WIND_SPEED = 6     // u/s a la que termina derivando una espora

/** Las esporas caen despacio y el aire se las lleva. MUTA y depura `list`. */
export function updateSpores(list, dt, windDir, rand = Math.random) {
  const wx = Math.cos(windDir) * WIND_SPEED, wz = Math.sin(windDir) * WIND_SPEED
  const k = Math.min(1, 2.5 * dt)
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i]
    s.age += dt
    s.vx += (wx - s.vx) * k + (rand() - 0.5) * 6 * dt
    s.vz += (wz - s.vz) * k + (rand() - 0.5) * 6 * dt
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt
    if (s.age > s.ttl || s.y < 0) list.splice(i, 1)
  }
}
