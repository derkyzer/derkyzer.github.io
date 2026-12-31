# Project Roadmap — Thruster Drone Neuroevolution & MCU Quantization

## Wave 0 — Core Spine & Contracts (THIS PASS)
**Goal:** Lock architecture, physics math, neural policy, quantization, evolution, pre-evolved Champion, responsive layout shell, and verification tests so Wave 1 can swarm cleanly with zero file conflicts.

- [x] Standalone repo scaffold at `c:\Users\Titan\Desktop\neuraldrones\` (`.gitignore`, `.nojekyll`, `README.md`)
- [x] Frozen design doc contract (`docs/DESIGN_CONTRACT.md`) and roadmap (`docs/ROADMAP.md`)
- [x] `src/contracts.js` — frozen typedefs, defaults, highlight tokens, MCU budgets, control IDs
- [x] `src/engine/prng.js` — deterministic Mulberry32 + Box-Muller Gaussian sampler
- [x] `src/engine/physics.js` — 3DOF rigid body, Sterile vs Realistic profiles, wind, IMU noise, thruster fault, link drop
- [x] `src/engine/mlp.js` — configurable `6 → H → 2` MLP, FP32/INT8/INT4 quantizer, magnitude pruning, zero-GC buffers
- [x] `src/engine/evolution.js` — 40-drone population, decomposed fitness, `live_best` vs `pinned_champion`, 4 Sabotage presets, chunked fast-forward
- [x] `src/engine/champion.js` — pre-evolved, verified `6 → 12 → 2` Champion weights (Realistic + Sterile)
- [x] Responsive shell (`index.html`, `styles/*.css`, `src/ui/shell.js`, `src/ui/termLinks.js`, `src/main.js`)
- [x] Safe minimal stubs for Wave 1 tracks so the app boots cleanly right away
- [x] Verification tests (`tests/convergence.mjs`, `tests/quant.mjs`) + headless math & convergence verification
- [x] Ready-to-paste Wave 1 `/swarm` prompt (`docs/WAVE1_SWARM_PROMPT.md`)

**Wave 0 Exit Gate:**
- Engine math verified: exact byte counts (`440 B` FP32, `110 B` INT8, `55 B` INT4), INT8/INT4 clamp bounds, active weight counts under `0–80%` pruning.
- Champion evolves cleanly and hovers stably inside the target ring in Realistic Sim.
- App boots cleanly over static HTTP with zero console errors, desktop split-screen, and mobile `42dvh` pinned stage.

---

## Wave 1 — Parallel Swarm Fan-Out (4 Disjoint Tracks)
**Goal:** Build all rich visuals, all 9 interactive chapters, full control trays, fitness telemetry, and C99 firmware export in parallel with strict file ownership.

| Track | Strictly Owned Files | Deliverables |
|---|---|---|
| **Track A: World Renderer** | `src/render/worldCanvas.js` | HiDPI scaling, crisp drone vector geometry, dynamic flame plumes, ghost vs. opaque leader + trajectory trail, wind streaks, draggable waypoint visuals, and every world-canvas `data-highlight` overlay (`theta` arc, `omega` arrow, `delta_xy` vectors, `thrust`/`torque`, `lag`/`drag`, `imu_noise`, `leader`/`elites`, decomposed `fitness` badge). |
| **Track B: Brain & Precision Visualizers** | `src/render/brainCanvas.js`, `src/render/quantRuler.js` | Live `6 → H → 2` network graph with signed color-coded weights, pulsing activations, dashed pruned edges, hoverable weight inspection, `sin_theta_edge` spotlight; live FP32 → INT8 (256-step) / INT4 (16-step) number-line snapping ruler + error whiskers + MCU SRAM budget bar. |
| **Track C: 9-Chapter Essay & Controls** | `src/chapters/*.js`, `src/ui/controls.js` | All 9 chapters (150–250 words each, plain-English labels, inline `.term` pills, **Try This** challenge cards), 4 Sabotage Lab cards, Good vs. Bad Sim toggle + transfer button, Chapter 1 multi-touch thumb pads, and full Sandbox control drawer. |
| **Track D: Telemetry & C99 Export** | `src/ui/sparkline.js`, `src/export/cHeader.js`, `tests/export_smoke.mjs` | Live Best vs. Avg Fitness sparkline with event markers (Sabotage/Noise/Sim-gap), non-blocking chunked `+15 Gens` / `+25 Gens` UI trigger, one-click `model_weights.h` download with quantized `int8_t` arrays + scale factors + zero-dep C99 fixed-point forward pass, and `export_smoke.mjs` test. |

---

## Wave 2 — Integration, Tuning & Release Verification (Coordinator Pass)
**Goal:** Connect all tracks end-to-end, audit every linked term, tune feel, verify mobile/desktop UX, and confirm GitHub Pages readiness.

- [x] Integration hookups in `src/main.js` and `src/render/worldCanvas.js` completed (`sparkline` highlight forwarding + noise markers, C99 export metadata, chapter transition hygiene & `ch04` sterile auto-load, swarm leader noisy sensor sync, live top-6 `eliteMask` halos, `pagehide` teardown; `0` remaining `TODO(Wave2)` comments in `src/`).
- [x] Verified `data-highlight` tokens: `30/30` canonical tokens emitted across `ch01`–`ch09`, actively handled in target renderers/`sparkline`, and hovered live in browser with `0` dead pills/errors.
- [x] Quantization numbers verified (`FP32`: `440 B`, `0/10` crashes, `0.03m` avg dist; `INT8`: `110 B`, `0/10` crashes, `0.09m` avg dist; `INT4`: `55 B`, `2/10` crashes, `1.14m` avg dist).
- [x] All 3 Node test suites pass (`tests/convergence.mjs`, `tests/quant.mjs`, `tests/export_smoke.mjs` exit `0`; `gcc`/`clang`/`cl` not installed locally so C99 compiler syntax check skipped).
- [x] Static subpath audit & live `/neuraldrones/` subpath smoke test clean (`.nojekyll` present, `0` external URLs, `0` leading-slash asset paths, `29/29` HTTP `200`, `0` 404s).
- [x] Browser playtest & visual audit at `1440×900`, `412×915`, and `390×844` via built-in browser (`0` console/page errors, `0` `ResizeObserver` warnings, `0` horizontal overflow, all `ch01`–`ch09` interactive flows, all 4 Sabotage Lab cards + `Reset Clean`, Full Sandbox, `model_weights.h` download, mobile `42dvh` sticky stage, `390px` single-line header `23px`, thumb pads, waypoint drag without scroll hijack, tap-to-pin definition bar, `Ch 9` scroll-spy). Fixed 4 bugs caught during playtest: `src/main.js` TDZ `shell` init crash, `overflow-x: clip` sticky stage fix, `390px` header wrapping, and `sparkline.js` height feedback loop / `ResizeObserver` warning + sandbox proportions.

**Wave 2 Exit Gate:** **COMPLETE**

---

## Wave 3 — Release Polish, CI Gate & GitHub Pages Deploy
**Goal:** Final surgical polish, automated C99/test CI gate, Pages workflow, refreshed docs, and clean initial git release commit.

- [x] Sync `docs/DESIGN_CONTRACT.md` `inertia` constant (`0.45` → `0.55`) to match `src/contracts.js` and champion weights.
- [x] Eliminate minor desktop Full Sandbox width bleed (`.stage-column` / `controlsBox` inside `1440px`) via `minmax(0, 1fr)` grid tracks and `min-width: 0; max-width: 100%` flex/panel constraints without relying on `overflow-x: clip` (re-measure in Chrome once remote debugging is enabled).
- [x] Refresh `README.md` with verified FP32/INT8/INT4 metrics, convergence results, controls, local server snippet, C99 build command, CI, and Pages deployment instructions.
- [x] Add `.github/workflows/ci.yml` (static subpath/nojekyll audit, `gcc` C99 syntax gate, `convergence.mjs`, `quant.mjs`, `export_smoke.mjs`) and `.github/workflows/pages.yml` (zero-build static Pages deploy).
- [x] Initialize git repository (`main`), verify `.gitignore`, stage cleanly, and prepare initial commit.
- [ ] Create GitHub remote, push `main`, verify CI green & live GitHub Pages deploy (awaiting GitHub plugin / user approval).

### Optional Wave 3.1 Stretch (Future — Ask Before Building)
- [ ] Simultaneous FP32 ghost vs. active INT8/INT4 drone comparison in `ch08`.
- [ ] Shareable URL hash state (`#ch=ch08&prec=int4&prune=0.6&seed=20260401`) for deep-linking chapters and experiments.
- [ ] Live cycle-count & Flash/SRAM estimate per MCU (`ATtiny85`, `STM32F4`, `ESP32-S3`) in `ch09` / `cHeader.js`.
