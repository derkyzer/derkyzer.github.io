# Wave 1 `/swarm` Launch Prompt

Copy and paste the block below directly into Antigravity to execute Wave 1 in parallel across 4 disjoint tracks:

---

```text
/swarm Read docs/DESIGN_CONTRACT.md, docs/ROADMAP.md, and src/contracts.js first.
Wave 0 is complete and frozen: src/contracts.js and src/engine/* (prng.js, physics.js, mlp.js, evolution.js, champion.js) are LOCKED READ-ONLY.

Run Wave 1 as 4 strictly disjoint parallel workers with zero shared writes:

Track A — World Renderer (owns ONLY src/render/worldCanvas.js):
- Preserve the exported factory createWorldRenderer(canvas) returning { render(snapshot), resize(), hitTestTarget(clientX, clientY), getTargetWorldCoords(clientX, clientY) }.
- HiDPI (devicePixelRatio capped at 2) vector arena with crisp subtle grid, boundary glow on crash, animated wind streaks when crosswind > 0, and draggable target waypoint ring with hover/active feedback.
- Crisp vector drone geometry (chassis, landing skids, nozzle bells, dynamic flame plumes scaled to tL/tR, visible spool-lag command vs actual bars when lag overlay/highlight is active, left thruster fault sparks/smoke when killLeftThruster is true).
- Translucent ghost swarm vs high-contrast opaque leader with fading trajectory trail (using snapshot.trailX/trailY/trailHead/trailCount/trailCap) and pinned-champion/live-leader badge.
- Implement every world-canvas data-highlight overlay from docs/DESIGN_CONTRACT.md:
  thrust, torque, theta (protractor arc from vertical), omega (curved angular velocity arrow), delta_xy (dashed offset vectors), generation (subtle batch-reset flash), fitness (floating decomposed score card next to leader: upright/prox/spin/fuel/crash), elites (top-6 indicator), leader (spotlight ring), lag, drag, sim_gap, reward_hack, mutation, overfit (locked-origin marker), imu_noise (jittered noisy sensor crosshair vs true pose), domain_rand.
- Zero per-frame array/object allocations inside hot loops. Zero external dependencies.

Track B — Brain & Precision Visualizers (owns ONLY src/render/brainCanvas.js, src/render/quantRuler.js):
- Preserve createBrainRenderer(canvas) -> { render(snapshot), resize() } and createQuantRuler(canvas) -> { render(snapshot), resize() }.
- brainCanvas.js: Live 6 -> H -> 2 network graph with HiDPI scaling, signed color-coded edges (lime positive, magenta negative, width by |w|), faded/dashed pruned edges (pruneMask === 0), real-time pulsing node activations using lastInputs/lastHidden/lastOutputs, clean labels for inputs (dx, dy, vx, vy, sin(θ), ω) and outputs (tL, tR), compact layout scaling cleanly for H in {4, 12, 32, 64}, hoverable weight inspection readout, and data-highlight responses for: weights, biases, activations, params, sin_theta_edge, param_explosion, sparsity.
- quantRuler.js: Live interactive-looking number-line ruler showing raw FP32 weight dots snapping onto 256 (INT8) or 16 (INT4) discrete tick marks, vertical error whiskers when quant_error is highlighted, scale bracket (scale = maxAbs / qMax) when scale_factor is highlighted, plus clean MCU SRAM budget bar comparing rawBytes/effectiveBytes against ATtiny85 (512 B), STM32F4 (128 KB), and ESP32-S3 (512 KB) with fit badges. Respond to precision, scale_factor, quant_error, sparsity, sram_budget.
- Zero external dependencies.

Track C — 9-Chapter Essay & Controls (owns ONLY src/chapters/*.js, src/ui/controls.js):
- Replace src/chapters/index.js and author ch01_physics.js through ch09_pruning.js implementing the full 9-chapter curriculum in docs/DESIGN_CONTRACT.md:
  ch01 Fly It Yourself (manual flight, world tab)
  ch02 Anatomy of a Tiny Brain (6->12->2, brain tab, weight override slider)
  ch03 Evolution & The Opaque Drone (40-drone swarm, +15 Gens, live_best vs pinned_champion)
  ch04 Good Sim vs. Bad Sim (Sterile vs Realistic + Deploy to Realistic button using loadSterileChampion / deployToRealistic)
  ch05 Sabotage Your Own Training (4 Sabotage Lab cards: reward_hacking, mutation_collapse, local_optimum, overfitting + Reset Clean)
  ch06 Why Neuroevolution Hits a Wall (H=12 vs H=64 toggle + live param counter + +25 Gens comparison)
  ch07 Noise: Enemy vs. Vaccine (IMU noise 0-100%, crosswind 0-100%, Train With Noise checkbox)
  ch08 Precision: FP32 -> INT8 -> INT4 (precision tab, precision selector)
  ch09 Pruning, Hardware Budget & Stress Test (0-80% prune slider, Kill Left Thruster, Crosswind, Link Drop Rate, Export model_weights.h)
- Each chapter: 150-250 words of punchy, jargon-free prose (experience first, symbol second, plain-English primary labels), inline <span class="term" data-highlight="<token>"> using ONLY canonical tokens from src/contracts.js, and a crisp 1-line tryThisPrompt.
- src/ui/controls.js: Implement createControlsTray(container, api) returning { setChapter(chapterSpec, sandboxMode), update(snapshot) } rendering context-aware controls from chapter.visibleControls when in Lesson mode and ALL controls when sandboxMode === true. Wire every button/slider to api.* cleanly (including single-weight override for sin(θ) -> hidden -> left thruster index, sabotage cards, hidden-size toggle, noise/wind/link-drop sliders, precision buttons, prune slider, kill left thruster toggle, and Export model_weights.h).
- Keep mobile 42dvh controls tray compact and scrollable with zero horizontal overflow at 390px width.

Track D — Telemetry & C99 Firmware Export (owns ONLY src/ui/sparkline.js, src/export/cHeader.js, tests/export_smoke.mjs):
- sparkline.js: Preserve createSparkline(container) -> { render(history, markers, highlight), addMarker(label, kind), clear() }. Render a crisp HiDPI Canvas (or clean SVG) live Best vs. Avg Fitness sparkline across generations with subtle horizontal zero line, vertical labeled event markers (Sabotage / Noise / Sim deploy), min/max labels, and highlight responses for generation, mutation, local_opt, sample_efficiency, reward_hack.
- cHeader.js: Preserve generateCHeader(mlp, quantConfig, meta) and downloadCHeader(mlp, quantConfig, filename). Emit a clean, zero-dependency, standard C99 header (model_weights.h) containing topology macros, metadata comment (precision, sparsity, raw/active params, scale factor), int8_t weight/bias arrays for W1/b1/W2/b2 (properly clamped for INT8 [-127,127] and INT4 [-7,7]), scale factors, prune mask if pruned, and a self-contained static inline float model_forward_q(...) C99 inference function that compiles cleanly under -std=c99 -Wall -Wextra.
- tests/export_smoke.mjs: Node test script importing Champion weights, generating FP32/INT8/INT4 + pruned headers, verifying #ifndef/#define/#endif guards, array element counts, int8_t bounds, macro consistency, and printing a clean pass summary.

Strict rules for ALL workers:
- NEVER edit index.html, styles/*, src/contracts.js, src/main.js, src/ui/shell.js, src/ui/termLinks.js, or src/engine/*.
- Log any missing telemetry field or desired main.js hookup in your final message under "TODO(Wave2)" instead of editing shared files.
- Keep all paths relative and zero external CDN dependencies.
```
