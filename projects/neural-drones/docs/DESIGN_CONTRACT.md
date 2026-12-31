# Design Doc & Frozen Engineering Contract

**Project:** 2D (3DOF) Thruster Drone Neuroevolution & MCU Quantization — An Explorable Explanation  
**Deployment:** Zero-backend, zero-build static site (GitHub Pages compatible, pure HTML5/CSS3/ES6 modules + Canvas 2D)  
**Visual Direction:** Standalone dark engineering notebook / tactical workbench (high-contrast graphite canvas, crisp cyan/amber/magenta/lime data accents, clean geometric sans + monospace readouts). Independent from any external site template.  
**Status:** Wave 0 (Phase 1 Core Spine) — **LOCKED**

---

## 1. Non-Negotiable Constraints

1. **Zero Backend, Zero Framework Bloat, Zero CDN Dependencies:** Pure HTML5, CSS3, ES6 `type="module"`, Canvas 2D. No React, no TensorFlow.js, no external fonts/CDNs, no build step required.
2. **Relative Paths Only:** All ES module imports, stylesheets, and assets use relative paths (`./...`) so GitHub Pages subpath hosting (`/repo-name/`) works with zero configuration. Include `.nojekyll` at repo root.
3. **Zero-Friction Entry:** Ships with a pre-evolved, verified `6 -> 12 -> 2` (110-parameter) Champion weight array in `src/engine/champion.js`. Every chapter and stress test works instantaneously on load.
4. **Dual-Audience Pathing:** Beginners scroll through the 9-chapter interactive essay; engineers/recruiters can click **Skip to Full Sandbox** in the sticky header to collapse prose and unlock all controls, charts, and fault toggles immediately.
5. **Deterministic Reproducibility:** Seeded `Mulberry32` PRNG + `Box-Muller` Gaussian sampler drives initialization, mutations, wind gusts, spawn offsets, and IMU noise.
6. **Zero Per-Frame GC in Hot Loops:** Pre-allocated `Float32Array` scratch buffers inside `src/engine/mlp.js` and `src/engine/physics.js`. Target: 60 FPS × 40 drones under 3 ms JS frame time.
7. **Mobile-First Parity:** Designed simultaneously for desktop split-screen (`>= 900px`) and mobile (`390×844` / `412×915`) with a `42dvh` sticky top stage, segmented stage tabs (`World | Brain | Precision`), `PointerEvents` with `touch-action: none` on the canvas only, and multi-touch flight pads in Chapter 1.

---

## 2. Pedagogy & Jargon-Elimination Contract

- **Experience First, Symbol Second:** Chapter 1 puts the user in manual flight before introducing Tilt (`θ`) or Spin Speed (`ω`).
- **Plain-English Primary Labels + Engineering Subtitles:**
  - Score (*Fitness*)
  - Round (*Generation*)
  - Surviving Connections (*Active Weights*)
  - Decimal Resolution (*Precision*)
  - Tilt (`θ`) / Spin Speed (`ω`) / Target Offset (`Δx, Δy`)
- **Linked Representations (Prose ↔ Canvas):**
  - Inline terms use `<span class="term" data-highlight="<token>">...</span>`.
  - Desktop hover illuminates the matching overlay on the active canvas.
  - Mobile tap pins the highlight and shows a compact one-line definition bar at the base of the pinned stage.
- **Tight Prose:** Each chapter targets 150–250 words of concrete, punchy copy paired with a 1-line **Try This** interactive challenge card.

### Canonical `data-highlight` Tokens (Frozen in `src/contracts.js`)

| Token | Target Renderer | Visual Meaning |
|---|---|---|
| `thrust` | `worldCanvas` | Highlight left/right thruster nozzle vectors & flame plumes |
| `torque` | `worldCanvas` | Rotational lever-arm (`leverArm = 0.6`) arrows around CoM |
| `theta` | `worldCanvas` | Protractor arc showing Tilt (`θ`) relative to vertical |
| `omega` | `worldCanvas` | Curved angular velocity arrow showing Spin Speed (`ω`) |
| `delta_xy` | `worldCanvas` | Dashed target offset vectors (`Δx`, `Δy`) from drone to waypoint |
| `weights` | `brainCanvas` | Pulse all weighted connection edges |
| `biases` | `brainCanvas` | Highlight hidden/output node bias rings |
| `activations` | `brainCanvas` | Emphasize live node activation magnitudes |
| `params` | `brainCanvas` | Highlight topology/parameter counter readout (`6 → H → 2`) |
| `sin_theta_edge` | `brainCanvas` | Spotlight the `sin(θ) → Hidden → Left Thruster` pathway |
| `generation` | `sparkline` / `worldCanvas` | Emphasize Round counter and batch reset flash |
| `fitness` | `worldCanvas` | Show floating decomposed score breakdown next to leader |
| `elites` | `worldCanvas` | Outline elite survivors / top-6 badge |
| `leader` | `worldCanvas` | Ring/spotlight around the opaque leader drone |
| `lag` | `worldCanvas` | Show command vs. actual thruster spool bar difference |
| `drag` | `worldCanvas` | Show velocity damping vector opposing motion |
| `sim_gap` | `worldCanvas` | Highlight active sim profile badge (Sterile vs. Realistic) |
| `reward_hack` | `worldCanvas` / `sparkline` | Highlight disabled `upright`/`spinPenalty` terms |
| `mutation` | `sparkline` / `worldCanvas` | Highlight mutation rate/sigma effect on ghosts |
| `local_opt` | `sparkline` | Highlight flat plateau region on fitness sparkline |
| `overfit` | `worldCanvas` | Highlight locked spawn/target marker & ghost tether |
| `param_explosion` | `brainCanvas` | Highlight `H=12 (110)` vs `H=64 (578)` parameter count |
| `sample_efficiency` | `sparkline` | Compare convergence slope across generations |
| `imu_noise` | `worldCanvas` | Show jittered noisy ghost sensor crosshair vs. true pose |
| `domain_rand` | `worldCanvas` | Highlight active randomized disturbances envelope |
| `precision` | `quantRuler` | Highlight active FP32/INT8/INT4 tick marks |
| `scale_factor` | `quantRuler` | Highlight `scale = maxAbs / qMax` span bracket |
| `quant_error` | `quantRuler` | Draw delta whiskers from raw FP32 dot to snapped tick |
| `sparsity` | `brainCanvas` / `quantRuler` | Emphasize dashed zeroed pruned edges & active ratio |
| `sram_budget` | `quantRuler` | Spotlight ATtiny85 / STM32F4 / ESP32-S3 fit bar |

---

## 3. Repository Layout & Ownership Map

```text
neuraldrones/
├── .gitignore
├── .nojekyll
├── README.md
├── index.html                        # Wave 0 spine (Wave 1 must NOT rewrite layout IDs)
├── docs/
│   ├── DESIGN_CONTRACT.md            # This frozen contract
│   ├── ROADMAP.md                    # Wave 0 -> Wave 1 -> Wave 2 roadmap
│   └── WAVE1_SWARM_PROMPT.md         # Copy-paste-ready /swarm launch prompt
├── styles/
│   ├── tokens.css                    # Wave 0 design tokens
│   ├── layout.css                    # Wave 0 desktop 42/58 + mobile 42dvh layout
│   └── components.css                # Wave 0 shared controls, pills, pads, cards
├── src/
│   ├── contracts.js                  # FROZEN (Wave 0)
│   ├── main.js                       # Wave 0 bootstrap (Wave 2 integration hookups)
│   ├── engine/                       # FROZEN (Wave 0)
│   │   ├── prng.js
│   │   ├── physics.js
│   │   ├── mlp.js
│   │   ├── evolution.js
│   │   └── champion.js
│   ├── ui/
│   │   ├── shell.js                  # Wave 0 state machine, sandbox toggle, mobile tabs
│   │   ├── termLinks.js              # Wave 0 hover/tap-to-pin highlight bus
│   │   ├── controls.js               # TRACK C (Wave 1)
│   │   └── sparkline.js              # TRACK D (Wave 1)
│   ├── render/
│   │   ├── worldCanvas.js            # TRACK A (Wave 1)
│   │   ├── brainCanvas.js            # TRACK B (Wave 1)
│   │   └── quantRuler.js             # TRACK B (Wave 1)
│   ├── chapters/                     # TRACK C (Wave 1)
│   │   ├── index.js
│   │   ├── ch01_physics.js
│   │   ├── ch02_brain.js
│   │   ├── ch03_evolution.js
│   │   ├── ch04_sim_gap.js
│   │   ├── ch05_sabotage.js
│   │   ├── ch06_limits.js
│   │   ├── ch07_noise.js
│   │   ├── ch08_precision.js
│   │   └── ch09_pruning.js
│   └── export/
│       └── cHeader.js                # TRACK D (Wave 1)
└── tests/
    ├── convergence.mjs               # Wave 0 Node test
    ├── quant.mjs                     # Wave 0 Node test
    └── export_smoke.mjs              # TRACK D (Wave 1)
```

---

## 4. Frozen Engine Contracts

### 4.1 Physics (`src/engine/physics.js`)

- **Constants:** `dt = 1/60`, `episodeFrames = 420`, `gravity = 9.8`, `maxThrust = 7.5` (per thruster; total max `15.0` vs weight `9.8` → ~1.53 TWR), `leverArm = 0.6`, `inertia = 0.55`, `worldScale = 5.0`, `arenaHalfW = 5.0`, `arenaHalfH = 4.2`.
- **Coordinate System:** Standard math Y-up in simulation space (`+y` is up, `theta = 0` is upright, `+theta` tilts right or CCW — we explicitly lock right-handed convention: **`theta = 0` upright, `+theta` tilts RIGHT (clockwise in screen space) so `+sin(theta)` points along `+x` thrust direction!**).
  - Let's verify torque sign consistency:
    - Left thruster sits at `-leverArm` (left side). Firing left thruster (`tL > 0`) pushes the left side UP, tilting the drone **RIGHT** (`+omega`, `+theta`).
    - Right thruster sits at `+leverArm` (right side). Firing right thruster (`tR > 0`) pushes the right side UP, tilting the drone **LEFT** (`-omega`, `-theta`).
    - Thrust vector in world Y-up: `fx = totalThrust * Math.sin(theta)`, `fy = totalThrust * Math.cos(theta) - gravity`.
    - Torque: `tau = (tL - tR) * maxThrust * leverArm`.
    - Angular accel: `alpha = tau / inertia - angularDamping * omega`.
    - Linear accel: `ax = fx + windAccel - linearDrag * vx`, `ay = fy - linearDrag * vy`.
  - When rendering on Canvas 2D (Y-down), map `screenX = cx + x * pxPerMeter`, `screenY = cy - y * pxPerMeter`, and `ctx.rotate(theta)` (since positive CSS/Canvas rotation is clockwise, tilting the top of the drone toward `+x` matches `+sin(theta)`!).
- **State Vector (per drone):**
  `{ x, y, vx, vy, theta, omega, tL, tR, tLCmd, tRCmd, alive, crashed, lastHoldL, lastHoldR }`
- **Normalized 6-Input Sensor Vector (`Float32Array(6)`):**
  1. `dx = clamp((target.x - x) / worldScale, -1, 1)`
  2. `dy = clamp((target.y - y) / worldScale, -1, 1)`
  3. `vxNorm = clamp(vx / 10, -1, 1)`
  4. `vyNorm = clamp(vy / 10, -1, 1)`
  5. `sinTheta = Math.sin(theta)`
  6. `omegaNorm = clamp(omega / 6, -1, 1)`
- **Profiles:**
  - `sterile` ("Bad" Sim): `linearDrag = 0.0`, `angularDamping = 0.0`, `spoolAlpha = 1.0`, fixed spawn `(0, 0, theta=0)`, fixed target `(0, 0)`.
  - `realistic` ("Good" Sim): `linearDrag = 0.02`, `angularDamping = 0.05`, `spoolAlpha = 0.18`, randomized spawn `x,y ∈ [-0.8, 0.8]`, `theta ∈ [-0.35, 0.35]`, randomized target (or user-draggable).
- **Disturbances & Faults:**
  - `crosswind` (`0.0–1.0`): Horizontal accel with low-frequency gust modulation (`sin`/`cos` harmonics + deterministic phase).
  - `imuNoise` (`0.0–1.0`): Additive Gaussian noise on the 6 sensor readings before MLP forward pass (`noiseDuringTrain`, `noiseDuringTest` flags).
  - `killLeftThruster` (`boolean`): Multiplies effective left thrust by `0.0` (or `leftThrusterScale` for degraded `0.2` mode).
  - `linkDropRate` (`0.0–0.5`): Probability `p` per frame that commanded throttles hold stale previous values.

### 4.2 Neural Policy, Quantization & Pruning (`src/engine/mlp.js`)

- **Topology:** `6 → H → 2`, supported `H ∈ {4, 12, 32, 64}`.
  - At `H = 12`: `72 W1 + 12 b1 + 24 W2 + 2 b2 = 110` params.
  - At `H = 64`: `384 W1 + 64 b1 + 128 W2 + 2 b2 = 578` params.
- **Activations:** `tanh` on hidden layer, `sigmoid` on output layer (`[0, 1]` throttle).
- **Weight Layout (flat `Float32Array`):** `[W1 (H*6 row-major), b1 (H), W2 (2*H row-major), b2 (2)]`.
- **Zero-GC Inspection Hook:** `forward(inputs, quantConfig)` updates reusable `lastInputs`, `lastHidden`, `lastOutputs`, `effectiveWeights`, and `pruneMask` buffers in place.
- **Quantization:**
  - `fp32`: pass-through, `4` bytes/param (`440 B` at `H=12`).
  - `int8`: `qMax = 127`, `scale = maxAbs / 127`, `q = round(clamp(w / scale, -127, 127))`, `wHat = q * scale`, `1` byte/param (`110 B` at `H=12`).
  - `int4`: `qMax = 7`, `scale = maxAbs / 7`, `q = round(clamp(w / scale, -7, 7))`, `wHat = q * scale`, `0.5` bytes/param (`55 B` at `H=12`).
- **Magnitude Pruning (`0.0–0.8`):**
  - Zeros weights with `|w| < threshold` computed from sorted weight magnitudes (biases excluded from pruning unless specified; actually spec says "across weight matrices", so prune `W1` and `W2` and keep biases active, OR document exact count clearly — we prune `W1` and `W2` by magnitude percentile and report `totalWeights`, `activeWeights`, `prunedCount`, `rawBytes`, `effectiveBytes`, `sparsity`, `mcuBadges`).
- **MCU Fit Budgets (`SRAM`):**
  - `ATtiny85`: `512 B`
  - `STM32F4`: `131072 B` (`128 KB`)
  - `ESP32-S3`: `524288 B` (`512 KB`)
- **Single-Weight Override Hook (Chapter 2):** Optional `weightOverride: { index, value }` applied cleanly without mutating the underlying Champion weights.

### 4.3 Evolution & Sabotage (`src/engine/evolution.js`)

- **Population:** `40` drones per generation.
- **Selection:** Top `15%` (`6` elites) survive intact; remaining `34` are cloned from elites (round-robin or random elite) with Gaussian mutation (`mutationRate = 0.2`, `mutationSigma = 0.25`).
- **Decomposed Fitness (per drone, per frame):**
  - `upright`: `+cos(theta)` (disabled in `reward_hacking`)
  - `proximity`: `+1 / (1 + dist)`
  - `spinPenalty`: `-0.15 * Math.abs(omega)` (disabled in `reward_hacking`)
  - `fuelPenalty`: `-0.02 * (tL + tR)`
  - `crashPenalty`: `-50` once on arena boundary collision
- **Leader Selection Mode:**
  - `live_best`: highest cumulative scorer in the current frame is opaque.
  - `pinned_champion`: previous generation's `#1` winner (`index 0`, the top elite) stays opaque throughout the episode.
- **Fast-Forward:** `stepGenerations(n, onProgress, options)` runs headless episodes in time-sliced chunks (~12 ms budget per RAF/timer slice) returning a Promise so `+15 Gens` / `+25 Gens` never blocks UI.
- **Sabotage Presets:**
  - `none`: Clean default config.
  - `reward_hacking`: `uprightWeight = 0`, `spinPenaltyWeight = 0`.
  - `mutation_collapse`: `mutationRate = 1.0`, `mutationSigma = 1.8`, `elitismCount = 0`.
  - `local_optimum`: `mutationRate = 0.02`, `mutationSigma = 0.02`.
  - `overfitting`: Forces `spawn = (0, 0, 0)` and `target = (0, 0)` during training.

### 4.4 Shared Module Interfaces for Wave 1 Renderers & UI

Every Wave 1 track imports exclusively from `src/contracts.js` and receives the shared read-only runtime snapshot object produced by `src/main.js`:

```js
// Renderer factory contract:
// worldCanvas.js  -> export function createWorldRenderer(canvas) { return { render(snapshot), resize(), hitTestTarget(clientX, clientY), getTargetWorldCoords(clientX, clientY) }; }
// brainCanvas.js  -> export function createBrainRenderer(canvas) { return { render(snapshot), resize() }; }
// quantRuler.js   -> export function createQuantRuler(canvas)    { return { render(snapshot), resize() }; }
// sparkline.js    -> export function createSparkline(container)  { return { render(history, markers, highlight), addMarker(label, kind), clear() }; }
// controls.js     -> export function createControlsTray(el, api) { return { update(snapshot), setChapter(chapterSpec, sandboxMode) }; }
// chapters/index.js -> export const CHAPTERS = [ch01, ..., ch09]; export function getChapterById(id) ...
// export/cHeader.js -> export function generateCHeader(mlp, quantConfig, meta) -> string; export function downloadCHeader(...)
```

---

## 5. Rules for Wave 1 Parallel Workers

- **Do NOT edit** `src/contracts.js` or any file inside `src/engine/` during Wave 1.
- **Do NOT edit** sibling tracks' owned files.
- **Zero external URLs or CDN imports.**
- If a missing telemetry field or hook is noticed, add a `// TODO(Wave2): ...` note and summarize it in your final report for the Wave 2 coordinator integration pass.
