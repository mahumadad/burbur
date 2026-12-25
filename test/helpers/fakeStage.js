import { PerspectiveCamera, Vector3, Scene } from 'three'

/** Escenario sin WebGL: escena y cámara reales de three, sin compilar ni pintar. */
export function createFakeStage(container, cfg, stages) {
  const camera = new PerspectiveCamera(93.2, container.clientWidth / container.clientHeight, 0.5, 900)
  const target = new Vector3(...(cfg.stage.camera.target ?? [0, 0, 0]))
  const { orbR, phi = 0.8, theta = 0 } = cfg.stage.camera
  camera.position.setFromSphericalCoords(orbR, phi, theta).add(target)
  camera.lookAt(target)
  const metrics = { w: container.clientWidth, h: container.clientHeight, ox: 0, oy: 0, dpr: 1, proj: 425 }
  const stage = {
    scene: new Scene(), camera, metrics, rendered: 0, disposed: 0,
    controls: { target, maxDistance: 0, autoRotate: true, getAzimuthalAngle: () => theta },
    labelEl: { style: {}, textContent: '' },
    setResizeHook: (fn) => { stage.onResize = fn; fn(metrics) },
    flash: () => {}, resize: () => {},
    render: () => { stage.rendered++ }, dispose: () => { stage.disposed++ },
  }
  stages.push(stage)
  return stage
}
