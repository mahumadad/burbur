// Temperatura de la cría: la colmena la mantiene cerca de 35 °C temblando los
// músculos del vuelo (calienta) o ventilando con las alas (enfría). `shiver` y
// `fan` son la fracción de la cuadrilla dedicada a cada cosa; nunca las dos.

export function createThermo(cfg) {
  return { brood: cfg.target, drive: 0, shiver: 0, fan: 0 }
}

export function stepThermo(st, dt, outside, cfg) {
  const err = cfg.target - st.brood
  // Control proporcional e integral: la parte acumulada sostiene el esfuerzo
  // que compensa la pérdida constante hacia afuera.
  st.drive = Math.min(1, Math.max(-1, st.drive + cfg.ki * err * dt))
  const effort = Math.min(1, Math.max(-1, cfg.kp * err + st.drive))
  st.shiver = Math.max(0, effort)
  st.fan = Math.max(0, -effort)
  st.brood += dt * (cfg.leak * (outside - st.brood) + cfg.metabolic
    + cfg.shiverHeat * st.shiver - cfg.fanCool * st.fan)
  return st
}
