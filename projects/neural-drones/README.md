# Thruster Drone Neuroevolution & MCU Quantization

A standalone, zero-backend, zero-framework 9-chapter explorable explanation teaching 2D (3DOF) rigid-body thruster physics, tiny neural policies (`6 → 12 → 2`), genetic neuroevolution, sim-to-real failure modes, domain randomization, integer quantization (`FP32 → INT8 → INT4`), magnitude pruning, and one-click C99 firmware export (`model_weights.h`).

## Run Locally

No build step or `npm install` required — serve the repository root over HTTP so ES6 modules load cleanly:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080/` (or click **Skip to Full Sandbox** in the sticky header to collapse prose and unlock all controls immediately).

## Controls (Manual Flight & Arena)

| Input | Action |
|---|---|
| `A` / `←` | Fire left nozzle (tilts right, `+θ`) |
| `D` / `→` | Fire right nozzle (tilts left, `-θ`) |
| `W` / `↑` / `Space` | Fire both nozzles |
| `R` | Reset episode (manual mode) |
| **L** / **R** thumb pads | Multi-touch manual flight on mobile (Chapter 1) |
| Pointer drag on waypoint | Move the target directly inside the arena (`touch-action: none`) |
| Hover / tap `.term` pills | Highlight linked physics, brain, sparkline, or ruler overlays (tap pins definition bar on mobile) |

## Verified Metrics (`6 → 12 → 2`, 110 Parameters)

Memory footprints (and supported topologies: `H=4` → `38`, `H=12` → `110`, `H=32` → `290`, `H=64` → `578` params):

| Precision | Bytes (`H=12`) | Crashes (10 ep) | Avg Final Dist | MCU Fit (`ATtiny85` 512 B) |
|---|---:|---:|---:|---|
| **FP32** | `440 B` | `0 / 10` | `0.03 m` | Fits (`86%` SRAM) |
| **INT8** | `110 B` | `0 / 10` | `0.09 m` | Fits (`21%` SRAM) |
| **INT4** | `55 B` | `2 / 10` | `1.14 m` | Fits (`11%` SRAM) |

*MCU targets tracked in the Quantization Ruler: `ATtiny85` (`512 B` SRAM), `STM32F4` (`128 KB`), and `ESP32-S3` (`512 KB`).*

Deterministic evolution check (`tests/convergence.mjs`, 25 generations, `H=12`, Realistic Sim, seed `20260401`):
- `Gen 1 best = 187.66` → `Gen 25 best = 303.69` (`avg = 160.65`)
- `first5AvgBest = 283.17` → `last5AvgBest = 525.95`, `bestEver = 615.39`

Magnitude pruning (`tests/quant.mjs`, `INT8`, `H=12`):
- `0%` → `110/110` active (`110 B`) · `25%` → `86/110` (`86 B`) · `50%` → `62/110` (`62 B`) · `80%` → `33/110` (`33 B`)

## Using Exported `model_weights.h` (C99 MCU Firmware)

Click **Export model_weights.h** in Chapter 9 or Full Sandbox to download a self-contained, strict C99 header (`<stdint.h>` and `<math.h>` only, no heap allocation). Include it in your flight controller loop:

```c
#include "model_weights.h"

void control_step(const float sensors[MODEL_INPUT_SIZE], float thrust[MODEL_OUTPUT_SIZE]) {
    /* sensors: [dx, dy, vx, vy, sin(theta), omega] */
    /* thrust : [left_throttle, right_throttle] in [0.0f, 1.0f] */
    model_forward_q(sensors, thrust);
}
```

Syntax check and build commands:

```bash
# Strict C99 syntax check (run automatically in CI)
gcc -std=c99 -Wall -Wextra -fsyntax-only flight_loop.c

# Compile executable (link libm for tanhf/expf)
gcc -std=c99 -Wall -Wextra -O2 flight_loop.c -lm -o drone_policy
```

## Verification Tests & CI

Run all three headless verification suites locally (Node.js required):

```bash
node tests/convergence.mjs
node tests/quant.mjs
node tests/export_smoke.mjs
```

`tests/export_smoke.mjs` verifies export purity, macro/array bounds, pruning masks, numerical equivalence against `MLPPolicy.forward()`, and automatically runs `gcc -std=c99 -Wall -Wextra -fsyntax-only` when `gcc` or `clang` is on `PATH`.

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main` and pull request:
- Confirms `.nojekyll` exists and zero external URLs or leading-slash asset paths appear in `index.html`, `styles/`, or `src/`.
- Runs all three Node test suites with `gcc` C99 syntax checking enabled.

## Deploy to GitHub Pages

All imports, stylesheets, and assets use relative paths (`./...`) with `.nojekyll` at root, so subpath hosting (`/neuraldrones/`) works with zero build step. Two options:

1. **GitHub Actions (recommended):** In **Settings → Pages**, set **Source** to **GitHub Actions**. Pushes to `main` trigger [`.github/workflows/pages.yml`](.github/workflows/pages.yml).
2. **Branch deploy:** In **Settings → Pages**, set **Source** to **Deploy from a branch** → `main` / `(root)`.

## Project Docs

- [Design Doc & Frozen Contract](docs/DESIGN_CONTRACT.md)
- [Roadmap (Wave 0 → Wave 3)](docs/ROADMAP.md)
- [Wave 1 Swarm Prompt](docs/WAVE1_SWARM_PROMPT.md)
