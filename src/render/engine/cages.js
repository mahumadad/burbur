import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { CAGES, writeCage } from '../../sim/cages.js'

/**
 * Las jaulas de todos los animales de un mundo en una sola malla de líneas gruesas:
 * se reescribe en cada cuadro con `begin` / `put` / `commit`.
 */
export function createCages(scene, { max = 40, width = 1.1, opacity = 1 } = {}) {
  const size = max * CAGES.ico.length
  const pos = new Float32Array(size), col = new Float32Array(size)
  const geo = new LineSegmentsGeometry()
  geo.setPositions(pos)
  geo.setColors(col)
  const at = geo.attributes.instanceStart.data, tint = geo.attributes.instanceColorStart.data
  at.setUsage(THREE.DynamicDrawUsage)
  tint.setUsage(THREE.DynamicDrawUsage)
  const mat = new LineMaterial({
    vertexColors: true, linewidth: width, transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
  })
  const mesh = new LineSegments2(geo, mat)
  mesh.name = 'jaulas'
  mesh.frustumCulled = false
  scene.add(mesh)
  let n = 0
  return {
    begin() { n = 0 },
    /** @param {number[]} color rgb 0..1  @param {number} k cuánto brilla */
    put(kind, place, color, k = 1) {
      const next = writeCage(at.array, n, kind, place)
      for (let i = n; i < next; i++) tint.array[i] = Math.min(1, color[i % 3] * k)
      n = next
    },
    commit() {
      geo.instanceCount = n / 6
      at.needsUpdate = true
      tint.needsUpdate = true
    },
    setResolution(w, h) { mat.resolution.set(w, h) },
  }
}
