// Forma del tronco del mundo MICELIO: eje curvo, silueta, alturas y contacto con
// el suelo. La usan la simulación (dónde termina la madera) y el render (dónde
// se apoya cada cosa). Puro: sin three/DOM. (x,z) normalizadas; alturas en mundo.
import { noise2 } from '../render/noise.js'

// Cuánto se levanta el tronco en Y por unidad de radio (mundo). 1.0 = sección
// semicircular real: la altura del lomo iguala al radio.
const LOG_HEIGHT_SCALE = 1.0

/**
 * @param {object} S  cfg.fungus.substrate
 * @param {number} R  radio del mundo
 */
export function createLogShape(S, R) {
  const logAx = Math.cos(S.logAngle), logAz = Math.sin(S.logAngle)
  const logPx = -logAz, logPz = logAx // perpendicular al eje, en el plano x-z
  const halfLen = S.logHalfLength
  const logR = S.logRadius

  /** Distancia radial de (x,z) al eje del tronco, clipado a ±halfLen — el
   * mismo cálculo (no exportado) que decay.js usa para decidir la capa. */
  function radialToAxis(x, z) {
    const t = Math.max(-halfLen, Math.min(halfLen, x * logAx + z * logAz))
    const cx = logAx * t, cz = logAz * t
    return Math.hypot(x - cx, z - cz)
  }
  /** Perfil de altura del tronco: un semicírculo de radio `logR` sobre la
   * distancia radial al eje — así el borde toca el suelo y la cresta central
   * queda arriba, sea a lo largo del cuerpo o rodeando las puntas redondeadas. */
  function domeHeight(radial) {
    const rr = Math.min(radial, logR)
    return Math.sqrt(Math.max(0, logR * logR - rr * rr)) * R * LOG_HEIGHT_SCALE
  }
  /** Eje CURVO del tronco (arco de círculo): centerline(u) y su perpendicular.
   * En u=0 coincide con el eje recto (logAx/logPx); al alejarse, el tangente
   * rota `k` rad por unidad → tronco curvo tipo banana. */
  const k = S.logCurve || 0
  const baseA = S.logAngle
  const archAmp = S.logArch || 0
  const buryAmp = S.logBury || 0
  const liftAmp = S.logLift || 0
  const sink = S.logSink || 0   // fracción del radio enterrada
  function centerX(u) { return k ? (Math.sin(baseA + k * u) - Math.sin(baseA)) / k : logAx * u }
  function centerZ(u) { return k ? (Math.cos(baseA) - Math.cos(baseA + k * u)) / k : logAz * u }
  /** Arco vertical del eje: el CENTRO se eleva (guata hacia arriba) y las puntas
   * son ASIMÉTRICAS — la punta QUEBRADA (-u) se hunde bajo el suelo (-buryAmp),
   * la punta CORTADA (+u) se LEVANTA (+liftAmp) para que su disco de anillos
   * apoye entero sobre la tierra y se vea. En unidades de MUNDO. */
  function centerY(u) {
    const t = u / halfLen
    const end = t < 0 ? -buryAmp * t * t : liftAmp * t * t
    return (archAmp * (1 - t * t) + end) * R * LOG_HEIGHT_SCALE
  }
  function perpX(u) { return -Math.sin(baseA + k * u) }
  function perpZ(u) { return Math.cos(baseA + k * u) }
  /** El punto más cercano del eje curvo a (x,z): devuelve [u, v] (v = offset
   * perpendicular con signo). Búsqueda numérica gruesa + refinamiento — barata
   * y robusta, evita invertir el arco analíticamente. */
  const lo = -halfLen - logR, hi = halfLen + logR
  const N = 48
  // Los puntos gruesos del eje no cambian: se calculan una vez, no en cada llamada.
  const axisU = [], axisX = [], axisZ = []
  for (let i = 0; i <= N; i++) {
    const u = lo + (hi - lo) * (i / N)
    axisU.push(u); axisX.push(centerX(u)); axisZ.push(centerZ(u))
  }
  function worldToUV(x, z) {
    let bestU = 0, bestD = Infinity
    for (let i = 0; i <= N; i++) {
      const dx = x - axisX[i], dz = z - axisZ[i]
      const d = dx * dx + dz * dz
      if (d < bestD) { bestD = d; bestU = axisU[i] }
    }
    let step = (hi - lo) / N
    for (let it = 0; it < 4; it++) {
      step *= 0.5
      for (const s of [-step, step]) {
        const u = bestU + s
        const dx = x - centerX(u), dz = z - centerZ(u)
        const d = dx * dx + dz * dz
        if (d < bestD) { bestD = d; bestU = u }
      }
    }
    const v = (x - centerX(bestU)) * perpX(bestU) + (z - centerZ(bestU)) * perpZ(bestU)
    return [bestU, v]
  }
  /** Altura de apoyo en (x,z): sobre el tronco sigue su domo; fuera, el suelo.
   * Pasa por (u,v) del eje CURVO y usa `surfaceYUV` — la MISMA superficie que
   * dibuja la corteza. Si no, la red se apoyaría en un tronco que ya no existe. */
  function surfaceY(x, z, side = 1) {
    const [u, v] = worldToUV(x, z)
    return surfaceYUV(u, v, side)
  }
  /** Altura por la que CAMINA la red sobre el tronco — no es la superficie
   * geométrica, es la superficie DESPLEGADA: la que recorre una hifa que baja
   * pegada a la corteza desde el lomo hasta la tierra.
   *
   * La diferencia importa. El tronco es un cilindro hundido: en planta, su
   * borde es el ECUADOR, y ahí la superficie real está a ~15 unidades de altura
   * mientras que un milímetro más afuera ya es suelo. Con la superficie cruda
   * ese acantilado hace que la hifa que cruza el canto se dibuje como una recta
   * cayendo por el aire — el micelio "se caía del árbol". Desplegando la sección
   * (el radio en planta se reparte sobre el ARCO del tubo, del lomo al punto
   * donde toca tierra) la altura baja de forma continua hasta 0 justo en el
   * borde, y el mismo trazo se lee bordeando el flanco. */
  function drapeYUV(u, v, side) {
    if (u > halfLen) return 0
    const uc = Math.max(-halfLen, u)
    const rad = Math.hypot(u - uc, v)
    const lr = logRAt(uc)
    if (rad >= lr) return 0                       // tierra
    const A = lr * (1 - sink) * R * LOG_HEIGHT_SCALE + centerY(u)  // eje sobre el suelo
    const RR = lr * R * LOG_HEIGHT_SCALE
    const t = rad / lr
    // La sección circular REAL, sin trucos: el lomo baja del domo al ecuador, y
    // la panza sube del punto más bajo al mismo ecuador. Las dos caras valen lo
    // mismo en el canto (t=1), así que envolver por el flanco es continuo.
    // Antes esto forzaba un descenso hasta el suelo en la franja exterior: eso
    // era una PARED de ~22 unidades en 2 de ancho, y la hifa que la cruzaba se
    // leía como un hilo colgando. Ya no hay que cruzarla: `soilContactXZ` sólo
    // deja pasar a la tierra donde el tronco la toca de verdad.
    const dome = RR * Math.sqrt(Math.max(0, 1 - t * t))
    // Donde la panza queda enterrada, lo que hay ahí es suelo.
    return Math.max(0, side < 0 ? A - dome : A + dome)
  }

  // ─── MAPA DE ALTURAS (LUT). Evaluar el drape muchas veces por arista exige
  // `worldToUV`, que es una búsqueda numérica (≈57 distancias por llamada) y no
  // se puede pagar por muestra. Se precalcula una grilla —una capa para el LOMO
  // y otra para la PANZA— y se muestrea bilineal.
  const HN = 192, HSPAN = 1.08
  const hTop = new Float32Array(HN * HN)
  const hBot = new Float32Array(HN * HN)
  for (let j = 0; j < HN; j++) {
    const z = -HSPAN + (2 * HSPAN) * (j / (HN - 1))
    for (let i = 0; i < HN; i++) {
      const x = -HSPAN + (2 * HSPAN) * (i / (HN - 1))
      const [u, v] = worldToUV(x, z)
      hTop[j * HN + i] = drapeYUV(u, v, 1)
      hBot[j * HN + i] = drapeYUV(u, v, -1)
    }
  }
  function sampleH(x, z, side) {
    const g = side < 0 ? hBot : hTop
    const fx = ((x + HSPAN) / (2 * HSPAN)) * (HN - 1)
    const fz = ((z + HSPAN) / (2 * HSPAN)) * (HN - 1)
    if (!(fx >= 0 && fz >= 0 && fx <= HN - 1 && fz <= HN - 1)) return 0
    const i0 = Math.floor(fx), j0 = Math.floor(fz)
    const i1 = Math.min(HN - 1, i0 + 1), j1 = Math.min(HN - 1, j0 + 1)
    const tx = fx - i0, tz = fz - j0
    const a = g[j0 * HN + i0], b = g[j0 * HN + i1]
    const c = g[j1 * HN + i0], d = g[j1 * HN + i1]
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
  }
  /** Altura a la que se dibuja un nodo o punta de la red: pegada a la cara del
   * tronco que le toca (lomo o panza) y nunca bajo tierra. Donde la panza está
   * enterrada la altura de apoyo es 0 y la hifa queda a ras del suelo — que es
   * exactamente donde está: comiéndose el tronco por abajo, contra la tierra. */
  function netY(x, z, side) {
    const s = sampleH(x, z, side || 1)
    return s <= 0.01 ? 0.9 : Math.max(0.4, s + 1.3 * (side || 1))
  }

  // Un tronco real no es una cápsula lisa: se AHÚSA (una punta más gruesa que la
  // otra) y tiene bultos, nudos y corteza irregular. `logRAt` da el radio local
  // a lo largo del eje; `bump` el relieve de la corteza.
  function logRAt(u) {
    const s = (u / halfLen) * 0.5 + 0.5           // 0 en un extremo, 1 en el otro
    const taper = 1 - s * 0.35                     // se adelgaza hacia +eje
    const knot = 0.08 * noise2(u * 3.1, 1.7)       // nudos/engrosamientos
    return logR * Math.max(0.4, taper + knot)
  }
  /** Silueta IRREGULAR: el borde no es una cápsula perfecta — se muerde con
   * ruido, como el contorno comido de un tronco podrido de verdad. */
  function logEdgeAt(u, side) {
    return logRAt(u) * (0.82 + 0.3 * noise2(u * 4.7 + (side > 0 ? 31 : 61), side * 2.3))
  }
  /** ¿(u,v) cae dentro del tronco, con su borde irregular? La punta +u está
   * CORTADA (cara plana: más allá de halfLen no hay tronco) y la -u QUEBRADA,
   * que se redondea al hundirse. */
  function insideLog(u, v) {
    if (u > halfLen) return false
    if (u < -halfLen) return Math.hypot(u + halfLen, v) <= logRAt(-halfLen)
    return Math.abs(v) <= logEdgeAt(u, Math.sign(v) || 1)
  }
  function bump(u, v) {
    // Relieve SUTIL: antes era enorme (±4 unidades) y la superficie se plegaba
    // sobre sí misma, dejando huecos negros vistos en ángulo. Ahora es un
    // rugoso leve de corteza, no montañas.
    return (noise2(u * 2.3 + 5, v * 4.1) - 0.5) * logR * 0.09 * R * LOG_HEIGHT_SCALE
  }
  // Altura de apoyo sobre el tronco en (u, v) para el lado `side`: +1 = LOMO
  // (mitad de arriba), -1 = PANZA (mitad de abajo). El tronco es un cilindro
  // completo hundido en el suelo, así que la panza solo asoma donde el arco lo
  // despega de la tierra; donde está enterrada, lo que hay es suelo.
  //
  // FUERA de la huella del tronco devuelve SUELO. Antes devolvía la altura del
  // EJE para cualquier punto fuera del radio, así que todo el terreno alrededor
  // quedaba levantado ~15 unidades siguiendo el arco: la red entera flotaba en
  // el aire con la forma del eje del tronco.
  function surfaceYUV(u, v, side = 1) {
    if (u > halfLen) return 0            // más allá de la cara CORTADA es suelo
    const uc = Math.max(-halfLen, u)
    const overEnd = u - uc               // solo la punta quebrada se redondea
    const rad = Math.hypot(overEnd, v)
    const lr = logRAt(uc)
    if (rad >= lr) return 0              // fuera de la huella: suelo
    const axisY = lr * (1 - sink) * R * LOG_HEIGHT_SCALE   // hundido en el suelo
    const half = Math.sqrt(lr * lr - rad * rad) * R * LOG_HEIGHT_SCALE
    return Math.max(0, axisY + centerY(u) + side * (half + bump(u, v)))
  }
  function uvToWorld(u, v) {
    return [centerX(u) + perpX(u) * v, centerZ(u) + perpZ(u) * v]
  }
  /** ¿(x,z) cae sobre el tronco? Es lo que le dice a la red dónde termina la
   * madera y empieza la tierra. */
  function onLogXZ(x, z) {
    const [u, v] = worldToUV(x, z)
    return insideLog(u, v)
  }
  /** ¿El tronco TOCA la tierra a la altura de (x,z)? El tronco es un cilindro
   * apoyado: sólo donde su panza llega a y=0 hay contacto, y sólo ahí una hifa
   * puede pasar de la madera al suelo. En el resto el flanco es una pared y la
   * hifa no baja: sigue bordeando el tronco por abajo hasta encontrar contacto.
   * (Con el arco actual el centro NO toca; el contacto está hacia las puntas.) */
  function soilContactXZ(x, z) {
    const [u] = worldToUV(x, z)
    const uc = Math.max(-halfLen, Math.min(halfLen, u))
    const lr = logRAt(uc)
    const axisAbove = lr * (1 - sink) * R * LOG_HEIGHT_SCALE + centerY(u)
    return axisAbove <= lr * R * LOG_HEIGHT_SCALE
  }
  /** Dirección (en planta) hacia el CANTO más cercano del tronco: el versor
   * perpendicular al eje, con el signo del lado en que está (x,z). La sim la usa
   * como "gravedad de flanco" para que la hifa baje colonizando el costado en vez
   * de quedarse en la cresta. Devuelve null fuera del tronco y TAMBIÉN donde el
   * tronco toca el suelo: ahí el canto es la salida a la tierra, así que empujar
   * hacia él sólo aceleraría la fuga al suelo y adelgazaría el tronco (medido).
   * Sólo actúa en el MEDIO del tronco, donde el canto lleva a la panza. */
  function flankDirXZ(x, z) {
    const [u, v] = worldToUV(x, z)
    if (!insideLog(u, v) || soilContactXZ(x, z)) return null
    const s = v >= 0 ? 1 : -1
    return [perpX(u) * s, perpZ(u) * s]
  }

  return {
    logAx, logAz, logPx, logPz, halfLen, logR, sink, R, LOG_HEIGHT_SCALE,
    centerX, centerZ, centerY, perpX, perpZ, worldToUV, uvToWorld,
    logRAt, logEdgeAt, insideLog, bump, surfaceYUV, surfaceY, netY,
    onLogXZ, soilContactXZ, flankDirXZ,
  }
}
