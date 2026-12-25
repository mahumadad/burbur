import { describe, it, expect } from 'vitest'
import { lensNDC } from '../src/render/lens.js'

// Mapeo DIRECTO del shader de stage.js: el píxel visual `v` muestra la imagen
// lógica en `0.5 + cc * f`. Copiado del fragment shader, no del módulo.
function shader(vx, vy, strength) {
  const ccx = vx * 0.5, ccy = vy * 0.5            // vUv - 0.5
  const rn = Math.hypot(ccx, ccy) / 0.7071
  const k = Math.min(strength, 0.62)
  const f = (1 - k) * (1 - rn * rn) + rn * rn      // mix(1 - k, 1, rn²)
  return [ccx * f * 2, ccy * f * 2]
}

const PUNTOS = [
  [0, 0], [0.3, 0.1], [-0.6, 0.4], [1, 0], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1], [0.95, -0.9],
]

describe('lensNDC', () => {
  it('es la inversa del mapeo del shader, incluidas las esquinas', () => {
    for (const strength of [0.3, 0.6, 0.9]) {
      for (const [vx, vy] of PUNTOS) {
        const [px, py] = shader(vx, vy, strength)
        const [x, y] = lensNDC(px, py, strength)
        expect(x, `x de (${vx},${vy}) con ${strength}`).toBeCloseTo(vx, 3)
        expect(y, `y de (${vx},${vy}) con ${strength}`).toBeCloseTo(vy, 3)
      }
    }
  })
})
