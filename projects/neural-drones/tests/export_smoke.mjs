/**
 * Smoke test for C99 firmware header export (`src/export/cHeader.js`).
 *
 * Run with:
 *   node tests/export_smoke.mjs
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { CHAMPION_META, loadChampionPolicy } from "../src/engine/champion.js";
import { generateCHeader } from "../src/export/cHeader.js";

function getMacro(header, name) {
  const re = new RegExp(`^#define\\s+${name}\\s+([^\\s/]+)`, "m");
  const match = header.match(re);
  assert.ok(match, `Missing macro #define ${name}`);
  return match[1];
}

function getMacroInt(header, name) {
  const raw = getMacro(header, name);
  const val = Number.parseInt(raw, 10);
  assert.ok(Number.isInteger(val), `Macro ${name} is not an integer: ${raw}`);
  return val;
}

function getMacroFloat(header, name) {
  const raw = getMacro(header, name).replace(/f$/i, "");
  const val = Number.parseFloat(raw);
  assert.ok(Number.isFinite(val), `Macro ${name} is not a finite float: ${raw}`);
  return val;
}

function parseArray(header, name, expectedType) {
  const re = new RegExp(
    `static\\s+const\\s+${expectedType}\\s+${name}\\s*\\[(\\d+)\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`
  );
  const match = header.match(re);
  assert.ok(match, `Missing array static const ${expectedType} ${name}[...]`);
  const declaredLen = Number.parseInt(match[1], 10);
  const body = match[2].trim();
  const tokens = body ? body.split(",").map((t) => t.trim()).filter(Boolean) : [];
  assert.equal(tokens.length, declaredLen, `${name} declared [${declaredLen}] but parsed ${tokens.length} elements`);
  const values = tokens.map((tok) => {
    const cleaned = tok.replace(/[uf]$/i, "");
    const num = Number(cleaned);
    assert.ok(Number.isFinite(num), `Invalid element "${tok}" in ${name}`);
    return num;
  });
  return values;
}

function findCompiler() {
  for (const cc of ["gcc", "clang"]) {
    const res = spawnSync(cc, ["--version"], { encoding: "utf8" });
    if (!res.error && res.status === 0) return cc;
  }
  return null;
}

function sigmoid(x) {
  if (x >= 16) return 1;
  if (x <= -16) return 0;
  return 1 / (1 + Math.exp(-x));
}

function runHeaderForward(inputs, isFp32, scale, w1, b1, w2, b2, maskW1, maskW2) {
  const H = 12;
  const I = 6;
  const O = 2;
  const hidden = new Float32Array(H);
  for (let i = 0; i < H; i++) {
    let sum = b1[i];
    const row = i * I;
    for (let j = 0; j < I; j++) {
      if (!maskW1 || maskW1[row + j] !== 0) {
        sum += w1[row + j] * inputs[j];
      }
    }
    hidden[i] = Math.tanh(isFp32 ? sum : sum * scale);
  }
  const outputs = new Float32Array(O);
  for (let o = 0; o < O; o++) {
    let sum = b2[o];
    const row = o * H;
    for (let i = 0; i < H; i++) {
      if (!maskW2 || maskW2[row + i] !== 0) {
        sum += w2[row + i] * hidden[i];
      }
    }
    outputs[o] = sigmoid(isFp32 ? sum : sum * scale);
  }
  return outputs;
}

const CASES = [
  {
    name: "FP32 (0% prune)",
    config: { precision: "fp32", pruneRatio: 0 },
    bits: 32,
    qMax: 0,
    rawBytes: 440,
    expectPruned: false,
    isFp32: true,
  },
  {
    name: "INT8 (0% prune)",
    config: { precision: "int8", pruneRatio: 0 },
    bits: 8,
    qMax: 127,
    rawBytes: 110,
    expectPruned: false,
    isFp32: false,
  },
  {
    name: "INT4 (0% prune)",
    config: { precision: "int4", pruneRatio: 0 },
    bits: 4,
    qMax: 7,
    rawBytes: 55,
    expectPruned: false,
    isFp32: false,
  },
  {
    name: "INT8 (30% prune)",
    config: { precision: "int8", pruneRatio: 0.3 },
    bits: 8,
    qMax: 127,
    rawBytes: 110,
    expectPruned: true,
    isFp32: false,
  },
];

const compiler = findCompiler();
let tempDir = null;
if (compiler) {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "drone-c99-smoke-"));
}

const sampleInputs = new Float32Array([0.4, -0.25, 0.12, -0.08, 0.15, -0.05]);
let passed = 0;

try {
  for (const tc of CASES) {
    const mlp = loadChampionPolicy();

    // Seed an active state with a custom override to confirm generateCHeader is pure
    mlp.prepareEffectiveWeights({ precision: "fp32", pruneRatio: 0, weightOverride: { index: 0, value: 9.25 } });
    const effBefore = new Float32Array(mlp.effectiveWeights);
    const maskBefore = new Uint8Array(mlp.pruneMask);
    const precisionBefore = mlp.lastTelemetry.precision;

    const header = generateCHeader(mlp, tc.config, {
      label: `Champion ${tc.name}`,
      score: CHAMPION_META.fp32Score,
      seed: CHAMPION_META.seed,
      timestamp: "2026-12-31T00:00:00Z",
    });

    // Side-effect purity assertions
    assert.deepEqual(mlp.effectiveWeights, effBefore, `${tc.name}: mutated effectiveWeights`);
    assert.deepEqual(mlp.pruneMask, maskBefore, `${tc.name}: mutated pruneMask`);
    assert.equal(mlp.lastTelemetry.precision, precisionBefore, `${tc.name}: mutated lastTelemetry.precision`);

    // Include guards & standard headers
    assert.match(header, /^#ifndef MODEL_WEIGHTS_H$/m, `${tc.name}: missing #ifndef guard`);
    assert.match(header, /^#define MODEL_WEIGHTS_H$/m, `${tc.name}: missing #define guard`);
    assert.match(header, /^#endif\b.*$/m, `${tc.name}: missing #endif guard`);
    assert.match(header, /^#include <stdint\.h>$/m, `${tc.name}: missing <stdint.h>`);
    assert.match(header, /^#include <math\.h>$/m, `${tc.name}: missing <math.h>`);
    assert.ok(header.includes("static inline void model_forward_q("), `${tc.name}: missing model_forward_q`);
    assert.ok(!header.includes("//"), `${tc.name}: avoid C++ line comments for strict C99 comment hygiene`);

    // Required topology & byte macros
    assert.equal(getMacroInt(header, "MODEL_INPUT_SIZE"), 6, `${tc.name}: MODEL_INPUT_SIZE`);
    assert.equal(getMacroInt(header, "MODEL_HIDDEN_SIZE"), 12, `${tc.name}: MODEL_HIDDEN_SIZE`);
    assert.equal(getMacroInt(header, "MODEL_OUTPUT_SIZE"), 2, `${tc.name}: MODEL_OUTPUT_SIZE`);
    assert.equal(getMacroInt(header, "MODEL_W1_COUNT"), 72, `${tc.name}: MODEL_W1_COUNT`);
    assert.equal(getMacroInt(header, "MODEL_B1_COUNT"), 12, `${tc.name}: MODEL_B1_COUNT`);
    assert.equal(getMacroInt(header, "MODEL_W2_COUNT"), 24, `${tc.name}: MODEL_W2_COUNT`);
    assert.equal(getMacroInt(header, "MODEL_B2_COUNT"), 2, `${tc.name}: MODEL_B2_COUNT`);
    assert.equal(getMacroInt(header, "MODEL_TOTAL_PARAMS"), 110, `${tc.name}: MODEL_TOTAL_PARAMS`);
    assert.equal(getMacroInt(header, "MODEL_RAW_BYTES"), tc.rawBytes, `${tc.name}: MODEL_RAW_BYTES`);
    assert.equal(getMacroInt(header, "MODEL_PRECISION_BITS"), tc.bits, `${tc.name}: MODEL_PRECISION_BITS`);
    assert.equal(getMacroInt(header, "MODEL_QMAX"), tc.qMax, `${tc.name}: MODEL_QMAX`);
    assert.equal(getMacroInt(header, "MODEL_PRUNED"), tc.expectPruned ? 1 : 0, `${tc.name}: MODEL_PRUNED`);

    const activeParams = getMacroInt(header, "MODEL_ACTIVE_PARAMS");
    const prunedCount = getMacroInt(header, "MODEL_PRUNED_COUNT");
    const effectiveBytes = getMacroInt(header, "MODEL_EFFECTIVE_BYTES");
    assert.equal(activeParams + prunedCount, 110, `${tc.name}: active + pruned != 110`);
    assert.ok(effectiveBytes > 0 && effectiveBytes <= tc.rawBytes, `${tc.name}: invalid effectiveBytes`);

    const scale = getMacroFloat(header, "MODEL_SCALE");
    if (tc.isFp32) {
      assert.equal(scale, 0, `${tc.name}: expected MODEL_SCALE == 0 for FP32`);
      assert.equal(getMacroInt(header, "MODEL_IS_FP32"), 1, `${tc.name}: expected MODEL_IS_FP32 == 1`);
    } else {
      assert.ok(scale > 0, `${tc.name}: expected positive MODEL_SCALE`);
    }

    // Parse weight arrays
    const suffix = tc.isFp32 ? "_f32" : "";
    const elemType = tc.isFp32 ? "float" : "int8_t";
    const w1 = parseArray(header, `model_w1${suffix}`, elemType);
    const b1 = parseArray(header, `model_b1${suffix}`, elemType);
    const w2 = parseArray(header, `model_w2${suffix}`, elemType);
    const b2 = parseArray(header, `model_b2${suffix}`, elemType);

    assert.equal(w1.length, 72, `${tc.name}: w1 length`);
    assert.equal(b1.length, 12, `${tc.name}: b1 length`);
    assert.equal(w2.length, 24, `${tc.name}: w2 length`);
    assert.equal(b2.length, 2, `${tc.name}: b2 length`);

    if (!tc.isFp32) {
      const allQ = [...w1, ...b1, ...w2, ...b2];
      for (const v of allQ) {
        assert.ok(Number.isInteger(v), `${tc.name}: non-integer quantized weight ${v}`);
        assert.ok(v >= -tc.qMax && v <= tc.qMax, `${tc.name}: weight ${v} outside [-${tc.qMax}, ${tc.qMax}]`);
      }
    }

    // Prune masks when pruned
    let maskW1 = null;
    let maskW2 = null;
    if (tc.expectPruned) {
      assert.ok(prunedCount > 0, `${tc.name}: expected prunedCount > 0`);
      maskW1 = parseArray(header, "model_prune_mask_w1", "uint8_t");
      maskW2 = parseArray(header, "model_prune_mask_w2", "uint8_t");
      assert.equal(maskW1.length, 72, `${tc.name}: maskW1 length`);
      assert.equal(maskW2.length, 24, `${tc.name}: maskW2 length`);

      let zeroMasks = 0;
      for (let i = 0; i < maskW1.length; i++) {
        assert.ok(maskW1[i] === 0 || maskW1[i] === 1, `${tc.name}: invalid maskW1 value`);
        if (maskW1[i] === 0) {
          zeroMasks++;
          assert.equal(w1[i], 0, `${tc.name}: pruned W1[${i}] must be zero`);
        }
      }
      for (let i = 0; i < maskW2.length; i++) {
        assert.ok(maskW2[i] === 0 || maskW2[i] === 1, `${tc.name}: invalid maskW2 value`);
        if (maskW2[i] === 0) {
          zeroMasks++;
          assert.equal(w2[i], 0, `${tc.name}: pruned W2[${i}] must be zero`);
        }
      }
      assert.equal(zeroMasks, prunedCount, `${tc.name}: mask zeros (${zeroMasks}) != MODEL_PRUNED_COUNT (${prunedCount})`);
    } else {
      assert.equal(prunedCount, 0, `${tc.name}: expected MODEL_PRUNED_COUNT == 0`);
      assert.ok(!header.includes("model_prune_mask_w1"), `${tc.name}: unexpected prune mask`);
    }

    // Numerical equivalence against MLPPolicy.forward()
    const jsOut = Array.from(mlp.forward(sampleInputs, tc.config));
    const cOut = runHeaderForward(sampleInputs, tc.isFp32, scale, w1, b1, w2, b2, maskW1, maskW2);
    for (let o = 0; o < 2; o++) {
      const diff = Math.abs(jsOut[o] - cOut[o]);
      assert.ok(diff < 1e-5, `${tc.name}: output[${o}] mismatch js=${jsOut[o]} c=${cOut[o]} diff=${diff}`);
    }

    // Optional C99 compiler syntax check
    let ccStatus = "skipped (no gcc/clang on PATH)";
    if (compiler && tempDir) {
      const slug = tc.name.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
      const hdrPath = path.join(tempDir, `model_${slug}.h`);
      const srcPath = path.join(tempDir, `wrap_${slug}.c`);
      fs.writeFileSync(hdrPath, header, "utf8");
      fs.writeFileSync(
        srcPath,
        `#include "model_${slug}.h"\nint smoke_entry(void) {\n    float in[MODEL_INPUT_SIZE] = {0.0f};\n    float out[MODEL_OUTPUT_SIZE] = {0.0f};\n    model_forward_q(in, out);\n    return (int)(out[0] + out[1]);\n}\n`,
        "utf8"
      );
      const res = spawnSync(compiler, ["-std=c99", "-Wall", "-Wextra", "-fsyntax-only", srcPath], {
        encoding: "utf8",
      });
      assert.equal(res.status, 0, `${tc.name}: ${compiler} failed:\n${res.stderr}`);
      assert.equal((res.stderr || "").trim(), "", `${tc.name}: ${compiler} emitted warnings:\n${res.stderr}`);
      ccStatus = `${compiler} -std=c99 -Wall -Wextra OK`;
    }

    console.log(
      `PASS ${tc.name} | active=${activeParams}/110 pruned=${prunedCount} raw=${tc.rawBytes}B eff=${effectiveBytes}B scale=${scale} | C99=${ccStatus}`
    );
    passed++;
  }

  console.log(`\nSummary: ${passed}/${CASES.length} C99 export smoke checks passed.`);
  if (!compiler) {
    console.log("Note: C99 compiler syntax check skipped (gcc/clang not found on PATH).");
  }
} finally {
  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
