// Geometría de la taza de la POZA: pared, lecho y dónde cabe cada cosa. La usan
// la malla (render) y la siembra/contención, para que nadie quede detrás de la
// roca. Puro: sin three/DOM. Coordenadas de mundo, con el eje de la taza en x=z=0.
import { fbm } from '../render/noise.js'

// Margen hacia adentro respecto de la pared nominal: el relieve muerde hasta 3.85.
export const WALL_RELIEF = 4

const WALL_FOOT = 0.55   // radio en el fondo, en radios de taza
const WALL_FLARE = 0.95  // cuánto se abre hasta el borde

/** Radio de la pared SIN relieve a la altura `y`. */
export function wallNominal(P, y) {
  const t = Math.max(0, Math.min(1, (y - P.bedY) / (P.wallTop - P.bedY)))
  return P.bowlRadius * (WALL_FOOT + WALL_FLARE * t)
}

/** Radio seguro: dentro de él nada queda detrás de la pared a esa altura. */
export function wallRadius(P, y) {
  return wallNominal(P, y) - WALL_RELIEF
}

/** Relieve radial de la pared en un vértice del cono (y local, centrada). */
export function wallBump(x, y, z) {
  return (fbm(x * 0.09 + 4, z * 0.09 - 2, 3) - 0.5) * 5.5
    + (fbm(x * 0.35 + 21, (z + y) * 0.35, 2) - 0.5) * 2.2
}

/** Cuánto baja la pared en el PORTILLO, el sector por donde entra el mar. */
export function gateDrop(P, ang) {
  let d = Math.abs(Math.atan2(Math.sin(ang - P.portillo.ang), Math.cos(ang - P.portillo.ang)))
  const gate = Math.max(0, 1 - d / P.portillo.width)
  return gate * gate * P.wallTop * 1.4
}

function bumpAt(P, ang, y) {
  const r = wallNominal(P, y)
  return wallBump(Math.cos(ang) * r, y - (P.wallTop + P.bedY) / 2, Math.sin(ang) * r)
}

/** Radio de la pared tal como se ve (con relieve y portillo). */
export function wallSurfaceRadius(P, ang, y) {
  const y0 = y + gateDrop(P, ang)
  return wallNominal(P, y0) + bumpAt(P, ang, y0)
}

export function bedHeight(P, x, z) {
  return P.bedY + (fbm(x * 0.035 + 2, z * 0.035 - 4, 2) - 0.5) * 8.0
    + (fbm(x * 0.11 + 9, z * 0.11 + 5, 3) - 0.5) * 3.0
}

/** Altura de la roca en (x,z): el lecho al centro y la pared que sube en el borde. */
export function rockHeight(P, x, z) {
  const bed = bedHeight(P, x, z)
  const r = Math.hypot(x, z)
  const ang = Math.atan2(z, x)
  const slope = (P.bowlRadius * WALL_FLARE) / (P.wallTop - P.bedY)
  const top = P.bedY + (r - P.bowlRadius * WALL_FOOT) / slope
  // Ajuste amortiguado del relieve: un número fijo de pasos, así queda continua.
  let y = top
  for (let i = 0; i < 4; i++) y += 0.5 * (top - bumpAt(P, ang, y) / slope - y)
  return Math.max(bed, Math.min(P.wallTop, y) - gateDrop(P, ang))
}

/** Un punto al azar apoyado en el lecho, siempre por delante de la pared. */
export function bedSpot(P, rand = Math.random) {
  const max = wallRadius(P, P.bedY + 4)
  for (let i = 0; i < 24; i++) {
    const ang = rand() * Math.PI * 2, r = Math.sqrt(rand()) * max
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r
    const y = bedHeight(P, x, z) + 0.5
    if (r <= wallRadius(P, y)) return { x, y, z, ang }
  }
  return { x: 0, y: bedHeight(P, 0, 0) + 0.5, z: 0, ang: 0 }
}

/** Recorta (x,z) al radio seguro `max`, sin cambiar la dirección. */
function contain(x, y, z, max) {
  const r = Math.hypot(x, z)
  const k = r > max ? (max * (1 - 1e-9)) / r : 1
  return { x: x * k, y, z: z * k }
}

/** Bentos: el disco normalizado de los roamers cabe entero en el fondo. */
export function benthosPoint(P, nx, nz, bound = 0.84) {
  const max = wallRadius(P, P.bedY)
  const p = contain((nx / bound) * max, 0, (nz / bound) * max, max)
  p.y = bedHeight(P, p.x, p.z) + 0.8
  return p
}

/** Pez del cardumen: el banco se abre hacia arriba, igual que la taza. */
export function fishPoint(P, f) {
  const max = wallRadius(P, f.y)
  const k = Math.min(P.bowlRadius * 0.92, max / P.fish.spread)
  return contain(f.x * k, f.y, f.z * k, max)
}

/** ¿El punto queda tapado dentro de uno de los peñascos? (elipsoides girados en y) */
function insideMass(masses, x, y, z) {
  for (const m of masses) {
    const c = Math.cos(m.rot), s = Math.sin(m.rot)
    const dx = x - m.cx, dz = z - m.cz
    const lx = dx * c - dz * s, lz = dx * s + dz * c
    const q = (lx / m.rx) ** 2 + ((y - m.cy) / m.ry) ** 2 + (lz / m.rz) ** 2
    if (q < 1.3) return true   // holgura por el dentado de la masa
  }
  return false
}

/**
 * Bancos de choritos: pegados a la pared (la roca que la estrella puede trepar),
 * siempre bajo la pleamar y a la vista (no dentro de un peñasco).
 */
export function seedMusselPatches(P, count, perPatch, rand = Math.random, masses = []) {
  const lo = P.bedY + 5, hi = P.surfaceMax - 2
  const patches = []
  for (let i = 0; i < count; i++) {
    let spot = null
    for (let t = 0; t < 60 && !spot; t++) {
      const ang = rand() * Math.PI * 2
      const r = wallSurfaceRadius(P, ang, lo + (hi - lo) * Math.sqrt(rand()))
      const x = Math.cos(ang) * r, z = Math.sin(ang) * r
      const y = rockHeight(P, x, z)
      if (y < lo - 1 || y > hi) continue
      // Donde el relieve se pliega, la altura aproximada no cae sobre la malla.
      if (r > wallSurfaceRadius(P, ang, y) + 0.4) continue
      // Tras 40 intentos tapados se acepta igual: mejor un banco semioculto.
      if (t < 40 && insideMass(masses, x, y, z)) continue
      spot = { x, y, z }
    }
    if (!spot) {
      const x = wallNominal(P, lo), z = 0
      spot = { x, y: rockHeight(P, x, z), z }
    }
    patches.push({ ...spot, count: perPatch, max: perPatch, regrow: 0 })
  }
  return patches
}
