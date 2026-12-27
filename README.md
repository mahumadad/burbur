# burbur

**Living aerial-view worlds, entirely procedural, in the browser.**
Thirteen little worlds that breathe — a forest, a lagoon, a city, a cell, a fungal
colony, a cortical network, a tide pool, a planetary system, a hydrothermal vent,
a high-Andean salt flat, a beehive, a
millimetre-scale moss forest and a vegetalista clinic — each with its own day, weather,
fauna, events and synthesized soundscape. Nothing is a pre-made model or
texture: every blade of grass, every ripple, every call and every drone is
generated from math at runtime.

▶ **Live:** https://burbur.cl · Tap the breathing seed to enter.

> **A homage, not a copy.** burbur is an independent, open-source tribute to the
> feeling of [murmur.living](https://murmur.living). It is **not affiliated with
> murmur** and contains **none of its code or assets** — everything here was
> written from scratch. The name, the thirteen worlds, the Chilean fauna, the cell /
> fungus / neuron worlds and all the sound are original to this project.

---

## The thirteen worlds

| | World | What lives there |
|---|---|---|
| 🔺 | **Bosque** (forest) | Chilean sclerophyll: zorzal, chincol, zorro, degú, a stream, horseflies |
| 💧 | **Laguna** (lagoon) | Wetland: herons that dive for fish, black-necked swans, coipo, the Chilean frog |
| 🟧 | **Ciudad** (city) | Streets, glowing towers, pigeons, strays, sakura, streetlights that wake at night |
| ⬡ | **Célula** (cell) | A macrophage crawling on a substrate: organelles on rails, mitosis, phagocytosis |
| 🍄 | **Micelio** (mycelium) | Two fungal colonies at war over a rotting log, lit by their own mushrooms: glowing bells, amber lanterns, red parasols and ink caps that fruit, shed spores and wither |
| ⚛️ | **Neurona** (neuron) | A cortical microcircuit: pyramidal cells, interneurons, spikes and slow waves |
| 🌊 | **Poza** (tidepool) | A Chilean rocky-shore tide pool seen from *underwater*: sea stars stalking mussels, anemones opening with the tide, a diving otter |
| ☄️ | **Cosmos** (cosmos) | A young planetary system: tilted, off-centre orbits, comets with ion and dust tails, eclipses, captures, the Southern Cross |
| 🌋 | **Fumarola** (vent) | Black smokers 2,500 m down: tubeworms, yeti crabs, chimneys that grow and collapse |
| 🦩 | **Salar** (salar) | An Atacama salt flat: flamingos marching in step, vicuñas, a hunting fox, geysers |
| 🐝 | **Colmena** (hive) | A comb seen face-on: the queen laying, larvae growing cell by cell, waggle dances that point at the flowers, wasp raids that cost lives |
| 🌿 | **Musgo** (moss) | A Valdivian rainforest at millimetre scale: moss that browns and reopens with each drop, tardigrades drying into tuns, fern sporangia firing like catapults |
| 👁️ | **Clínica** (clinic) | A visionary clinic after Amazonian *vegetalismo*: golden healers, chariots, phoenixes and bees pass through, spirits step one at a time into a patient who sits in meditation, light sometimes pours in through the crown of the head, biblical angels cross the hall, flowers or dark things come out, giant visitors cross the hall and change its whole mood (a black boa that bends light and sound, a mushroom man with the head of a bee, a deer and an eagle charged with color, a golden axolotl, a mermaid with cannonball-tree flowers in her hair), everything comes in waves until they all step back through the portals and leave the patient alone in silence, and an ícaro is sung in the dark |

Each world runs the **same clock** but reads it differently: in the forest the
clock is the hour of the day; in the cell it is the cell cycle; in the neuron it
is the brain state (attention, sleep spindles…). Weather becomes the growth
medium, the neuromodulator, the season.

## How it works

burbur is a small, dependency-light engine (Three.js + Tone.js + Vite) built
around three ideas: **a shared stage**, **pure simulation modules**, and
**world adapters** that glue them together.

### 1. A shared stage (`src/render/stage.js`)

Every world is drawn on one reusable engine: an aerial ¾ orbit camera that
"breathes", a scene rendered as **points and lines** (the "matrix" look — no
meshes for the living things), and a post-process **lens** written as a GLSL
shader — barrel *fisheye*, chromatic aberration and vignette in one pass. A
world only supplies its own content plus a per-frame `update(swarm, dt, eco)`
that ends in `stage.render()`. Switching worlds disposes the old GL context
explicitly (`forceContextLoss`) so contexts never leak.

### 2. Pure simulation modules (`src/sim/*`) — the real math

All behaviour lives in small, side-effect-free modules (no Three, no DOM, no
Tone) so it can be unit-tested. The interesting ones:

- **Synchronization — Kuramoto oscillators** (`fireflies.js`): the pulsing
  "fireflies" are coupled phase oscillators, `θ̇ᵢ = ωᵢ + (K/N)·Σ sin(θⱼ−θᵢ)`.
  Left alone they fall into sync; the spacebar perturbs the phases and you watch
  them re-synchronize. The same phases drive the light *and* the audio flashes.
- **Wandering & flocking** (`wander.js`, `fish.js`, `behaviors.js`): agents roam
  a disc with a slow coherent **flow field** plus mutual **separation**; fish
  move as **boids** (separation / alignment / cohesion); birds perch and cross
  the sky (`perch.js`).
- **Noise & terrain** (`render/noise.js`, `noise.js`): **fractal Brownian
  motion** (unnormalized value-noise fBm) shapes the ground, scatters grass and
  flowers, and drives wind, foam and rain.
- **The cell**: a deforming **membrane** from summed harmonics + filopodia and
  blebs (`membrane.js`), **crawling motility** with an ATP floor (`motility.js`),
  a **gated cell cycle** and real **mitosis** — metaphase plate, anaphase,
  cytokinesis (`cellCycle.js`, `mitosis.js`), **molecular motors** walking
  microtubules with **directional traffic** (`motors.js`, `rails.js`,
  `traffic.js`), an **ATP economy** (`atp.js`), and invaders doing
  **run-and-tumble chemotaxis** (`invaders.js`).
- **The fungus**: a growing **mycelial network** of tips and cords
  (`mycelium.js`) that **consumes** the substrate as it forages (`decay.js`), so
  exhausted ground is abandoned; nematode traps feed **fruiting** phenology
  (`fruiting.js`); colonies that meet draw **demarcation lines** instead of
  fusing.
- **The neuron**: **spiking** units (`spikes.js`), **synaptic** transmission
  (`synapse.js`), a **brain-state** driver with neuromodulators and slow-wave /
  spindle dynamics (`brainstate.js`), wired by `netwire.js`.
- **The moss**: water spreads by **capillarity** — nonlinear diffusion, so every
  drop advances as a front (`moisture.js`) — and everything hangs from it: fronds
  uncoiling from an Archimedean spiral (`frond.js`), sporangia that fire **only
  while drying** (`sporangium.js`), and tardigrades, rotifers, springtails and
  velvet mites (`mossFauna.js`).
- **The mushrooms of Micelio**: troops sprout from living hyphae or bare soil, open,
  shed spores and wither, faster when it is wet (`flush.js`).
- **The clinic**: golden visitors who purge, bless or plant flowers, and a sun that
  floods the room (`clinicField.js`); spirits that step into the patient, crown light, biblical
  angels, drifting smoke and rooms full of blossom (`clinicSpirits.js`); its music is
  composed phrase by phrase (`audio/icaro.js`).
- **Trees**: seasonal **phenology** (`phenology.js`, `treeLife.js`) — buds, leaf
  and blossom growth, autumn colour, and leaf-fall driven by rain and wind.

### 3. World adapters (`src/worlds/registry.js`)

The registry is where a generic engine becomes thirteen specific worlds. Each entry
is an **adapter**: it declares the world's `build()` function, its **census**
(who lives there, `src/sim/agents.js`), its **ecosystem profile** (how the
shared clock and weather are re-interpreted — `src/sim/ecosystem.js`), its audio
traits (which weather sounds play), its HUD labels, and an *aerial* predicate
(which slots may fly). Add an object to the array and a new world appears in the
selector.

Two more adapters sit on top:

- **`ecosystem.js`** maps one clock onto every domain: a forest phase, a cell-
  cycle checkpoint, a brain state — plus a seasonal temperature model tuned for
  central Chile, and behaviour weighting by hour **and** weather (small birds go
  quiet in the rain; animals peak at dawn and dusk).
- **`events.js` + `narrator.js`** turn the state into a stream of narrated
  events, each world with its own Spanish lexicon.

### 4. Sound — all synthesized (`src/audio/*`)

There are no music files. `engine.js` builds the whole soundscape live with
**Tone.js**: a deep, slow **drone** (detuned `FatOscillator`s → resonant LFO
filter → long reverb, with a hypnotic tremolo), procedural **fauna voices**
(frequency-swept chirps, hoots, caws, wet cellular "bloops", neuron spike
clicks), rain, wind and thunder. The mix is split into three faders — **FONDO**
(drone), **MUNDO** (weather) and **ACTIVIDAD** (life) — so each layer is
independent. On top of the synthesis, real **Creative-Commons field recordings**
of Chilean fauna (from iNaturalist) play when an agent has one, falling back to
the synth otherwise (`samples.js`).

## Tech

Three.js · Tone.js · Vite · Vitest. No build-time assets — a `<canvas>`, some
shaders, and math. Runs on phones and iPad (with an iOS audio-unlock and adaptive
UI). Deployed on Vercel with a custom domain and auto-deploy on every push.

## Run it

```bash
npm install
npm run dev      # dev server
npm run build    # production build → dist/
npm test         # vitest (the pure sim modules)
```

### URL overrides

Any ecosystem variable can be **pinned from the URL** to stage a specific
scenario without waiting for the world clock to come around. They compose, and
English or Spanish aliases both work:

| Param (aliases) | Range | Effect |
|---|---|---|
| `temperature` (`temp`, `temperatura`) | °C | Air temperature; ≤ −3 makes it snow |
| `rain` (`lluvia`, `agua`, `water`) | 0–1 | Rain / water intensity |
| `snow` (`nieve`) | 0–1 | Convenience: sets a below-freezing temperature and snowfall |
| `wind` (`viento`) | 0+ | Wind strength (sway, drift, gusts) |
| `fog` (`niebla`) | 0–1 | Fog density |
| `activity` (`actividad`, `act`) | 0–1 | How much life is out and about |
| `tension` (`tensión`) | 0–1 | Unease (drives the audio mood) |
| `season` (`estación`, `seasonT`) | 0–1 | Point in the year (0.35 ≈ summer) |
| `gain` (`brillo`) | 0+ | Ambient brightness |
| `weather` (`clima`) | name | Force a weather state of the active world, e.g. `heavy rain` |
| `phase` (`hora`, `fase`) | name or index | Force a time-of-day / cycle phase, e.g. `midday` |

`weather` and `phase` are forced *at the source*, so everything derived from
them stays consistent. The numeric knobs pin the final value and win over
whatever the clock computed. Examples: `?snow=1`, `?rain=1&wind=1`,
`?weather=heavy%20rain`, `?season=0.6&temperatura=-5`, `?phase=midday`.

`?grown` (read per-world) additionally starts the trees adult — handy with a
pinned season, since the year no longer turns to grow them.

## License

**[PolyForm Noncommercial License 1.0.0](LICENSE).** Use, study, modify and
share it freely for **any noncommercial purpose** — personal projects,
research, teaching, art. **Commercial use is not granted** by this license: if
you want to use burbur (or a derivative) to make money, please ask for a
commercial license (open an issue).

The **fauna recordings** in `public/audio/fauna/` are third-party and keep their
own Creative-Commons licenses — every species, author and license is credited in
**[CREDITS.md](CREDITS.md)**. Thanks to the iNaturalist community for them, and
to murmur.living for the inspiration.
