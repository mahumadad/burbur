import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createPointCloud, createLineBuffer } from '../src/render/engine/points.js'

describe('createLineBuffer', () => {
  it('ajusta drawRange al nº de segmentos empujados', () => {
    const buf = createLineBuffer(10, new THREE.LineBasicMaterial())
    buf.begin()
    buf.push(0,0,0, 1,1,1, [1,0,0], [0,1,0])
    buf.push(1,1,1, 2,2,2, [0,0,1], [1,1,0])
    buf.commit()
    expect(buf.mesh.geometry.drawRange.count).toBe(4) // 2 segmentos * 2 vértices
  })
  it('no desborda por encima de maxSegments', () => {
    const buf = createLineBuffer(1, new THREE.LineBasicMaterial())
    buf.begin(); buf.push(0,0,0,1,1,1,[1,1,1],[1,1,1]); buf.push(0,0,0,1,1,1,[1,1,1],[1,1,1])
    buf.commit()
    expect(buf.mesh.geometry.drawRange.count).toBe(2)
  })
  it('sube a la GPU solo el rango usado en ese cuadro', () => {
    const buf = createLineBuffer(1000, new THREE.LineBasicMaterial())
    const { position, color } = buf.mesh.geometry.attributes
    const cuadro = (n) => {
      buf.begin()
      for (let i = 0; i < n; i++) buf.push(0, 0, 0, 1, 1, 1, [1, 0, 0], [0, 1, 0])
      buf.commit()
    }
    cuadro(3)
    expect(position.updateRanges).toEqual([{ start: 0, count: 18 }])
    expect(color.updateRanges).toEqual([{ start: 0, count: 18 }])
    cuadro(1)   // sin render de por medio: el rango anterior no se acumula
    expect(position.updateRanges).toEqual([{ start: 0, count: 6 }])
    // Vacío: un rango de largo 0 haría que WebGL suba el buffer entero.
    const version = position.version
    cuadro(0)
    expect(position.version).toBe(version)
    expect(buf.mesh.geometry.drawRange.count).toBe(0)
  })
})

describe('createPointCloud', () => {
  it('preasigna buffers del tamaño pedido y commit no lanza', () => {
    const pc = createPointCloud(5, new THREE.PointsMaterial())
    expect(pc.pos).toHaveLength(15)
    expect(pc.size).toHaveLength(5)
    pc.pos[0] = 3; pc.commit()
    expect(pc.mesh.geometry.attributes.position.array[0]).toBe(3)
  })
})
