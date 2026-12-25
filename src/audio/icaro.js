// La música de la CLÍNICA: alguien canta un ícaro en la oscuridad. Puro: arma frases,
// no sabe de Web Audio.
//
// Los ícaros son cantos o silbidos con que el vegetalista llama y cura. Luna (1984)
// encontró en ellos escalas pentatónicas, frases que se repiten con pequeños cambios y un
// ritmo que sigue a las sílabas y no a un compás. De ahí esto: una voz que baja por la
// escala, el atado de hojas (shacapa) que la acompaña a mano, un soplo, y silencio.

const PENTA = [0, 3, 5, 7, 10]
const lerp = (a, b, k) => a + (b - a) * k
/** Grado `d` de la pentatónica menor; pasa de octava solo. */
const degree = (d) => PENTA[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5)
// Lugar de cada voz sobre la nota grave del fondo, en semitonos.
const PITCH = { voz: 24, silbido: 48 }
// Vocales de "na-na-rai-na": dónde resuena la garganta.
const VOWELS = [[700, 1150], [420, 1900], [560, 900], [330, 760]]

export function createIcaro(rootHz, rand = Math.random) {
  let motif = null, times = 0
  const near = (v, spread) => v * (1 + (rand() - 0.5) * 2 * spread)
  const hz = (semi) => rootHz * 2 ** (semi / 12)

  /** Una frase nueva: arranca arriba, insiste en algunas notas y se deja caer. */
  function invent(k) {
    const count = Math.round(5 + rand() * 3 + k * 6)
    let d = 6 + Math.floor(rand() * 3)
    const low = Math.floor(rand() * 2)
    return Array.from({ length: count }, (_, i) => {
      const left = count - 1 - i
      if (i && rand() > 0.38) d += rand() < 0.2 && left > 2 ? 1 : -1
      d = Math.max(low, Math.min(d, low + left + 1, 9))
      return { d: left ? d : low, long: rand() < 0.22 ? 1.7 : 1, vowel: VOWELS[Math.floor(rand() * 4)] }
    })
  }

  return {
    /** La frase que sigue: `notes` con su `at` en segundos, y `span`, cuándo toca la próxima. */
    next(intensity) {
      const k = Math.min(1, Math.max(0, intensity))
      // Cada frase vuelve dos o tres veces antes de cambiar, como en un canto de verdad.
      if (!motif || times-- <= 0) { motif = invent(k); times = 1 + Math.floor(rand() * 2) }
      const notes = []
      const lead = rand() < lerp(0.62, 0.4, k) ? 'silbido' : 'voz'
      const beat = lerp(0.46, 0.25, k), start = 1.3 + rand() * 0.4
      notes.push({ voice: 'aliento', at: 0, len: 1.05, vel: 0.35 + 0.2 * k })

      const sing = (voice, from, line, vel, late) => {
        let t = from
        line.forEach((s, i) => {
          const last = i === line.length - 1
          const len = last ? 1.3 + rand() * 0.8 : near(beat * s.long, 0.16)
          notes.push({
            voice, at: t, len: len * 0.94, hz: hz(degree(s.d) + PITCH[voice] + (rand() - 0.5) * 0.34),
            vel: vel * near(last ? 0.8 : 1, 0.15), vowel: s.vowel,
            fall: last ? 0.94 : 1, // la última se deja caer sin afinar
          })
          t += len + (late && i % 3 === 2 ? 0.05 : 0)
        })
        return t
      }
      let end = sing(lead, start, motif, 0.55 + 0.25 * k, false)
      // Con la sala llena responde otra voz: la cola de la misma frase, un poco después.
      if (k > 0.55) {
        const tail = motif.slice(-Math.ceil(motif.length * 0.6))
        end = Math.max(end, sing(lead === 'voz' ? 'silbido' : 'voz', start + beat * (motif.length - tail.length) + 0.2, tail, 0.4 + 0.2 * k, true))
      }

      // La shacapa: hojas agitadas a mano, con un golpe más cargado cada tres.
      if (rand() < 0.45 + k) {
        const stop = lerp(start + (end - start) * 0.6, end, k)
        for (let t = start - 0.2, i = 0; t < stop; i++) {
          notes.push({ voice: 'shacapa', at: t, len: near(0.10, 0.3), vel: (i % 3 ? 0.26 : 0.5) * near(0.7 + 0.5 * k, 0.2) })
          t += near(lerp(0.52, 0.31, k), 0.14)
        }
      }
      // El soplo que cierra el canto.
      if (rand() < 0.6) notes.push({ voice: 'aliento', at: end + 0.25, len: 1.1, vel: 0.5 + 0.25 * k, blow: true })

      const span = end + lerp(5.2, 2.0, k) + rand() * lerp(4, 1.2, k)
      // Debajo, algo grande que se dobla: a un semitono de la nota del fondo, sin resolver.
      if (rand() < 0.65) {
        const at = rand() * 1.5
        notes.push({ voice: 'hondo', at, len: span - at - 0.6, hz: hz(12 + [1, 6, -1][Math.floor(rand() * 3)]), fall: rand() < 0.5 ? 0.944 : 1.059, vel: 0.4 + 0.3 * k })
      }
      return { notes: notes.sort((a, b) => a.at - b.at), span }
    },
  }
}
