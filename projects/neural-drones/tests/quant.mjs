/**
 * Headless Node unit test: verifies MLP parameter counts, exact quantization byte math,
 * INT8/INT4 clamp bounds, and activeWeights under 0% - 80% magnitude pruning.
 *
 * Run: node tests/quant.mjs
 */

import assert from "node:assert/strict";
import { CHAMPION_WEIGHTS } from "../src/engine/champion.js";
import { MLPPolicy, computeRawBytes, getTopologyMeta } from "../src/engine/mlp.js";

console.log("[quant] Verifying topology parameter counts...");
assert.equal(getTopologyMeta(4).totalParams, 38);
assert.equal(getTopologyMeta(12).totalParams, 110);
assert.equal(getTopologyMeta(32).totalParams, 290);
assert.equal(getTopologyMeta(64).totalParams, 578);

console.log("[quant] Verifying exact byte footprints (H=12)...");
assert.equal(computeRawBytes(110, "fp32"), 440);
assert.equal(computeRawBytes(110, "int8"), 110);
assert.equal(computeRawBytes(110, "int4"), 55);

const mlp = new MLPPolicy(12, CHAMPION_WEIGHTS);

console.log("[quant] Verifying INT8 / INT4 clamp bounds...");
const s8 = mlp.getQuantizedSnapshot("int8", 0);
assert.equal(s8.rawBytes, 110);
assert.equal(s8.activeWeights, 110);
for (const q of s8.ints) {
  assert.ok(q >= -127 && q <= 127, `INT8 out of bounds: ${q}`);
}

const s4 = mlp.getQuantizedSnapshot("int4", 0);
assert.equal(s4.rawBytes, 55);
assert.equal(s4.activeWeights, 110);
for (const q of s4.ints) {
  assert.ok(q >= -7 && q <= 7, `INT4 out of bounds: ${q}`);
}

console.log("[quant] Verifying magnitude pruning (0% -> 80%)...");
let prevActive = 110;
for (const ratio of [0.0, 0.25, 0.5, 0.8]) {
  const tel = mlp.prepareEffectiveWeights({ precision: "int8", pruneRatio: ratio });
  console.log(`  prune=${Math.round(ratio * 100)}% -> active=${tel.activeWeights}/${tel.totalWeights} pruned=${tel.prunedCount} effBytes=${tel.effectiveBytes}`);
  assert.ok(tel.activeWeights <= prevActive, "activeWeights must be non-increasing as pruneRatio increases");
  assert.equal(tel.activeWeights + tel.prunedCount, tel.totalWeights);
  prevActive = tel.activeWeights;
  if (ratio === 0.0) assert.equal(tel.activeWeights, 110);
  if (ratio === 0.8) assert.ok(tel.activeWeights <= 36, `Expected <=36 active weights at 80% prune, got ${tel.activeWeights}`);
}

console.log("[quant] Verifying ATtiny85 / STM32F4 / ESP32-S3 fit badges...");
const badges = mlp.lastTelemetry.mcuBadges;
assert.equal(badges.length, 3);
assert.equal(badges[0].fits, true, "110 B INT8 must fit ATtiny85 (512 B SRAM)");

console.log("[quant] PASS");
