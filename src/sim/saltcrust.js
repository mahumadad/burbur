// La costra de sal: polígonos de Voronoi cuyos bordes se levantan al secarse y
// se borran al inundarse. Puro: sin three/tone/DOM.

/** Recorta el polígono con la mediatriz entre `s` y `n`; la arista nueva queda marcada con `j`. */
function clip(poly, s, n, j) {
  const nx = n[0] - s[0], nz = n[1] - s[1]
  const limit = (n[0] * n[0] + n[1] * n[1] - s[0] * s[0] - s[1] * s[1]) / 2
  const out = []
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length]
    const da = a.x * nx + a.z * nz - limit, db = b.x * nx + b.z * nz - limit
    if (da <= 0) out.push(a)
    if ((da <= 0) === (db <= 0)) continue
    const t = da / (da - db)
    // Si la arista sale del semiplano, lo que sigue corre sobre la mediatriz.
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, edge: da <= 0 ? j : a.edge })
  }
  return out
}

function scatter(cfg, rand) {
  const { radius, spacing, jitter } = cfg
  const reach = radius + spacing * 2.5
  const rowH = spacing * 0.866
  const seeds = []
  for (let r = -Math.ceil(reach / rowH); r <= Math.ceil(reach / rowH); r++) {
    const shift = r % 2 ? spacing / 2 : 0
    for (let c = -Math.ceil(reach / spacing); c <= Math.ceil(reach / spacing); c++) {
      const x = c * spacing + shift + (rand() - 0.5) * 2 * jitter * spacing
      const z = r * rowH + (rand() - 0.5) * 2 * jitter * spacing
      if (Math.hypot(x, z) <= reach) seeds.push([x, z])
    }
  }
  return seeds
}

// La cresta de un borde: línea quebrada con alto y ancho variables, cortes
// (alto cero) y algunos cristales.
function ridgeOf(cfg, a, b, rand) {
  const R = cfg.ridge
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz)
  const n = Math.max(2, Math.round(len / R.step))
  const points = []
  for (let k = 0; k <= n; k++) {
    const end = k === 0 || k === n
    const off = end ? 0 : (rand() - 0.5) * 2 * R.wander
    const cut = !end && rand() < R.cutShare
    const grown = rand()
    points.push({
      x: k === n ? b.x : a.x + (dx * k) / n - (dz / len) * off,
      z: k === n ? b.z : a.z + (dz * k) / n + (dx / len) * off,
      h: cut ? 0 : R.minHeight + grown * grown * (R.maxHeight - R.minHeight),
      w: R.minWidth + rand() * (R.maxWidth - R.minWidth),
      crystal: !cut && rand() < R.crystalShare ? 0.3 + rand() * 0.7 : 0,
    })
  }
  return points
}

export function createCrust(cfg, rand = Math.random) {
  const seeds = scatter(cfg, rand)
  const { spacing, radius } = cfg
  const cells = [], edges = [], byPair = new Map()
  const cellOf = new Map()
  seeds.forEach((s, i) => {
    if (Math.hypot(s[0], s[1]) <= radius) cellOf.set(i, cellOf.size)
  })
  for (const [i, index] of cellOf) {
    const s = seeds[i], h = spacing * 2.5
    let poly = [
      { x: s[0] - h, z: s[1] - h, edge: -1 }, { x: s[0] + h, z: s[1] - h, edge: -1 },
      { x: s[0] + h, z: s[1] + h, edge: -1 }, { x: s[0] - h, z: s[1] + h, edge: -1 },
    ]
    for (let j = 0; j < seeds.length; j++) {
      const n = seeds[j]
      if (j === i || Math.abs(n[0] - s[0]) > h * 2 || Math.abs(n[1] - s[1]) > h * 2) continue
      poly = clip(poly, s, n, j)
    }
    const cell = { x: s[0], z: s[1], poly: poly.map((v) => [v.x, v.z]), edges: [] }
    cells.push(cell)
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length]
      if (a.edge < 0 || Math.hypot(b.x - a.x, b.z - a.z) < 0.05) continue
      const key = Math.min(i, a.edge) * seeds.length + Math.max(i, a.edge)
      let at = byPair.get(key)
      if (at === undefined) {
        at = edges.length
        byPair.set(key, at)
        edges.push({
          ax: a.x, az: a.z, bx: b.x, bz: b.z,
          mx: (a.x + b.x) / 2, mz: (a.z + b.z) / 2,
          cells: [],
          crack: 1,                     // el salar parte seco
          speed: 0.5 + rand(),          // unas grietas marcan antes que otras
          low: 0.06 + rand() * 0.86,    // cuánta inundación hace falta para cubrirla
          ridge: ridgeOf(cfg, a, b, rand),
        })
      }
      edges[at].cells.push(index)
      cell.edges.push(at)
    }
  }
  return { radius, cells, edges }
}

/**
 * @param {(edge) => boolean} isWet
 * @returns {boolean} true si alguna grieta cambió (hay que volver a subirlas)
 */
export function stepCrust(crust, cfg, dt, isWet) {
  let changed = false
  for (const e of crust.edges) {
    const next = isWet(e)
      ? Math.max(0, e.crack - cfg.eraseRate * e.speed * dt)
      : Math.min(1, e.crack + cfg.dryRate * e.speed * dt)
    if (next !== e.crack) { e.crack = next; changed = true }
  }
  return changed
}
