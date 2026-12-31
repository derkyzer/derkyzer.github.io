/**
 * Strict standard C99 firmware header exporter (model_weights.h).
 * Zero external dependencies. Generated headers compile cleanly under:
 *   gcc -std=c99 -Wall -Wextra -fsyntax-only
 *
 * Exports:
 *   generateCHeader(mlp, quantConfig, meta) -> string
 *   downloadCHeader(mlp, quantConfig, filename = "model_weights.h", meta = {})
 */

function sanitizeComment(value) {
  return String(value ?? "").replace(/\*\//g, "* /").replace(/[\r\n]+/g, " ").trim();
}

function formatFloatC(val, decimals = 7) {
  const num = Number.isFinite(val) ? val : 0;
  let s = num.toFixed(decimals);
  if (/^-0\.0+$/.test(s)) s = s.slice(1);
  return `${s}f`;
}

function formatInt8Array(name, values, offset, count, perLine = 12) {
  const lines = [];
  lines.push(`static const int8_t ${name}[${count}] = {`);
  for (let i = 0; i < count; i += perLine) {
    const end = Math.min(count, i + perLine);
    const items = [];
    for (let j = i; j < end; j++) {
      items.push(String(values[offset + j]).padStart(4, " "));
    }
    const comma = end < count ? "," : "";
    lines.push(`    ${items.join(", ")}${comma}`);
  }
  lines.push(`};`);
  return lines.join("\n");
}

function formatFloatArray(name, values, offset, count, perLine = 6) {
  const lines = [];
  lines.push(`static const float ${name}[${count}] = {`);
  for (let i = 0; i < count; i += perLine) {
    const end = Math.min(count, i + perLine);
    const items = [];
    for (let j = i; j < end; j++) {
      items.push(formatFloatC(values[offset + j], 7));
    }
    const comma = end < count ? "," : "";
    lines.push(`    ${items.join(", ")}${comma}`);
  }
  lines.push(`};`);
  return lines.join("\n");
}

function formatMaskArray(name, values, offset, count, perLine = 12) {
  const lines = [];
  lines.push(`static const uint8_t ${name}[${count}] = {`);
  for (let i = 0; i < count; i += perLine) {
    const end = Math.min(count, i + perLine);
    const items = [];
    for (let j = i; j < end; j++) {
      items.push(`${values[offset + j] ? 1 : 0}u`);
    }
    const comma = end < count ? "," : "";
    lines.push(`    ${items.join(", ")}${comma}`);
  }
  lines.push(`};`);
  return lines.join("\n");
}

/**
 * Snapshot `mlp` using `quantConfig` without leaving side effects on `mlp`.
 */
function captureSnapshotPure(mlp, precision, pruneRatio) {
  const prevEffective = new Float32Array(mlp.effectiveWeights);
  const prevMask = new Uint8Array(mlp.pruneMask);
  const prevTelemetry = {
    ...mlp.lastTelemetry,
    mcuBadges: Array.isArray(mlp.lastTelemetry.mcuBadges)
      ? mlp.lastTelemetry.mcuBadges.map((b) => ({ ...b }))
      : [],
  };

  try {
    return mlp.getQuantizedSnapshot(precision, pruneRatio);
  } finally {
    mlp.effectiveWeights.set(prevEffective);
    mlp.pruneMask.set(prevMask);
    mlp.lastTelemetry = prevTelemetry;
  }
}

/**
 * Generate a self-contained C99 firmware header (`model_weights.h`) for an MLPPolicy.
 *
 * @param {import("../engine/mlp.js").MLPPolicy} mlp
 * @param {import("../contracts.js").QuantConfig} [quantConfig]
 * @param {Object} [meta]
 * @returns {string}
 */
export function generateCHeader(
  mlp,
  quantConfig = { precision: "int8", pruneRatio: 0 },
  meta = {}
) {
  const rawPrecision = quantConfig && quantConfig.precision ? quantConfig.precision : "int8";
  const precision = rawPrecision === "fp32" || rawPrecision === "int4" ? rawPrecision : "int8";
  const pruneRatio =
    quantConfig && typeof quantConfig.pruneRatio === "number"
      ? Math.max(0, Math.min(0.8, quantConfig.pruneRatio))
      : 0;

  const snap = captureSnapshotPure(mlp, precision, pruneRatio);
  const m = mlp.meta;

  const isFp32 = precision === "fp32";
  const precisionBits = isFp32 ? 32 : precision === "int4" ? 4 : 8;
  const qMax = snap.qMax === null ? 0 : snap.qMax;
  const isPruned = snap.prunedCount > 0;
  const sparsityPct = (snap.sparsity * 100).toFixed(2);
  const scaleLit = formatFloatC(isFp32 ? 0 : snap.scale, 8);

  // Clamp integer arrays defensively to [-qMax, qMax] and zero out pruned weights
  const qValues = new Int8Array(m.totalParams);
  if (!isFp32) {
    for (let i = 0; i < m.totalParams; i++) {
      if (snap.pruneMask[i] === 0) {
        qValues[i] = 0;
      } else {
        let q = snap.ints[i];
        if (q > qMax) q = qMax;
        if (q < -qMax) q = -qMax;
        qValues[i] = q;
      }
    }
  }

  // Zero out pruned weights in FP32 copy as well
  const f32Values = new Float32Array(m.totalParams);
  for (let i = 0; i < m.totalParams; i++) {
    f32Values[i] = snap.pruneMask[i] === 0 ? 0 : snap.rawFloats[i];
  }

  const lines = [];
  lines.push(`/*`);
  lines.push(` * model_weights.h - Auto-generated C99 TinyML policy header`);
  lines.push(` *`);
  lines.push(` * Topology        : ${m.inputSize} -> ${m.hiddenSize} -> ${m.outputSize} (tanh hidden, sigmoid output)`);
  lines.push(` * Precision       : ${precision.toUpperCase()} (${precisionBits}-bit${isFp32 ? " floating point" : " symmetric uniform"})`);
  lines.push(` * Params (Active) : ${snap.activeWeights} / ${m.totalParams} (${snap.prunedCount} pruned, ${sparsityPct}% sparsity)`);
  lines.push(` * Memory Footprint: ${snap.rawBytes} B raw / ${snap.effectiveBytes} B effective`);
  lines.push(` * Scale Factor    : ${isFp32 ? "N/A (FP32)" : formatFloatC(snap.scale, 8)}`);
  if (meta && meta.label !== undefined) {
    lines.push(` * Label           : ${sanitizeComment(meta.label)}`);
  }
  if (meta && meta.score !== undefined) {
    lines.push(` * Score           : ${sanitizeComment(meta.score)}`);
  }
  if (meta && meta.seed !== undefined) {
    lines.push(` * Seed            : ${sanitizeComment(meta.seed)}`);
  }
  if (meta && meta.timestamp !== undefined) {
    lines.push(` * Timestamp       : ${sanitizeComment(meta.timestamp)}`);
  }
  lines.push(` *`);
  lines.push(` * Layout: [W1 (${m.hiddenSize}x${m.inputSize} row-major), b1 (${m.hiddenSize}), W2 (${m.outputSize}x${m.hiddenSize} row-major), b2 (${m.outputSize})]`);
  lines.push(` * Standard: strict C99 (-std=c99 -Wall -Wextra)`);
  lines.push(` */`);
  lines.push(``);
  lines.push(`#ifndef MODEL_WEIGHTS_H`);
  lines.push(`#define MODEL_WEIGHTS_H`);
  lines.push(``);
  lines.push(`#include <stdint.h>`);
  lines.push(`#include <math.h>`);
  lines.push(``);
  lines.push(`/* Topology & telemetry macros */`);
  lines.push(`#define MODEL_INPUT_SIZE      ${m.inputSize}`);
  lines.push(`#define MODEL_HIDDEN_SIZE     ${m.hiddenSize}`);
  lines.push(`#define MODEL_OUTPUT_SIZE     ${m.outputSize}`);
  lines.push(`#define MODEL_W1_COUNT        ${m.w1Count}`);
  lines.push(`#define MODEL_B1_COUNT        ${m.b1Count}`);
  lines.push(`#define MODEL_W2_COUNT        ${m.w2Count}`);
  lines.push(`#define MODEL_B2_COUNT        ${m.b2Count}`);
  lines.push(`#define MODEL_TOTAL_PARAMS    ${m.totalParams}`);
  lines.push(`#define MODEL_ACTIVE_PARAMS   ${snap.activeWeights}`);
  lines.push(`#define MODEL_PRUNED_COUNT    ${snap.prunedCount}`);
  lines.push(`#define MODEL_RAW_BYTES       ${snap.rawBytes}`);
  lines.push(`#define MODEL_EFFECTIVE_BYTES ${snap.effectiveBytes}`);
  lines.push(`#define MODEL_PRECISION_BITS  ${precisionBits}`);
  lines.push(`#define MODEL_QMAX            ${qMax}`);
  lines.push(`#define MODEL_PRUNED          ${isPruned ? 1 : 0}`);
  if (isFp32) {
    lines.push(`#define MODEL_IS_FP32         1`);
  }
  lines.push(``);
  lines.push(`/* Symmetric quantization scale factor (maxAbs / MODEL_QMAX; 0.0f for FP32) */`);
  lines.push(`#define MODEL_SCALE           ${scaleLit}`);
  lines.push(``);

  if (isFp32) {
    lines.push(`/* FP32 parameter arrays */`);
    lines.push(formatFloatArray("model_w1_f32", f32Values, m.w1Offset, m.w1Count));
    lines.push(``);
    lines.push(formatFloatArray("model_b1_f32", f32Values, m.b1Offset, m.b1Count));
    lines.push(``);
    lines.push(formatFloatArray("model_w2_f32", f32Values, m.w2Offset, m.w2Count));
    lines.push(``);
    lines.push(formatFloatArray("model_b2_f32", f32Values, m.b2Offset, m.b2Count));
    lines.push(``);
  } else {
    lines.push(`/* Quantized ${precision.toUpperCase()} parameter arrays (range [-${qMax}, ${qMax}]) */`);
    lines.push(formatInt8Array("model_w1", qValues, m.w1Offset, m.w1Count));
    lines.push(``);
    lines.push(formatInt8Array("model_b1", qValues, m.b1Offset, m.b1Count));
    lines.push(``);
    lines.push(formatInt8Array("model_w2", qValues, m.w2Offset, m.w2Count));
    lines.push(``);
    lines.push(formatInt8Array("model_b2", qValues, m.b2Offset, m.b2Count));
    lines.push(``);
  }

  if (isPruned) {
    lines.push(`/* Magnitude pruning masks (1 = active, 0 = pruned) */`);
    lines.push(formatMaskArray("model_prune_mask_w1", snap.pruneMask, m.w1Offset, m.w1Count));
    lines.push(``);
    lines.push(formatMaskArray("model_prune_mask_w2", snap.pruneMask, m.w2Offset, m.w2Count));
    lines.push(``);
  }

  lines.push(`/* Overflow-guarded sigmoid activation */`);
  lines.push(`static inline float model_sigmoid(float x) {`);
  lines.push(`    if (x >= 16.0f) {`);
  lines.push(`        return 1.0f;`);
  lines.push(`    }`);
  lines.push(`    if (x <= -16.0f) {`);
  lines.push(`        return 0.0f;`);
  lines.push(`    }`);
  lines.push(`    return 1.0f / (1.0f + expf(-x));`);
  lines.push(`}`);
  lines.push(``);
  lines.push(`/*`);
  lines.push(` * Forward inference pass suitable for MCU control loops.`);
  lines.push(` * inputs : [dx, dy, vx, vy, sin(theta), omega]`);
  lines.push(` * outputs: [left_thrust, right_thrust] in [0.0f, 1.0f]`);
  lines.push(` */`);
  lines.push(`static inline void model_forward_q(const float inputs[MODEL_INPUT_SIZE], float outputs[MODEL_OUTPUT_SIZE]) {`);
  lines.push(`    float hidden[MODEL_HIDDEN_SIZE];`);
  lines.push(`    int i;`);
  lines.push(`    int j;`);
  lines.push(`    int o;`);
  lines.push(``);
  lines.push(`    /* Hidden layer: tanh(W1 * inputs + b1) */`);
  lines.push(`    for (i = 0; i < MODEL_HIDDEN_SIZE; i++) {`);
  if (isFp32) {
    lines.push(`        float sum = model_b1_f32[i];`);
    lines.push(`        int row = i * MODEL_INPUT_SIZE;`);
    lines.push(`        for (j = 0; j < MODEL_INPUT_SIZE; j++) {`);
    if (isPruned) {
      lines.push(`            if (model_prune_mask_w1[row + j] != 0u) {`);
      lines.push(`                sum += model_w1_f32[row + j] * inputs[j];`);
      lines.push(`            }`);
    } else {
      lines.push(`            sum += model_w1_f32[row + j] * inputs[j];`);
    }
    lines.push(`        }`);
    lines.push(`        hidden[i] = tanhf(sum);`);
  } else {
    lines.push(`        float sum = (float)model_b1[i];`);
    lines.push(`        int row = i * MODEL_INPUT_SIZE;`);
    lines.push(`        for (j = 0; j < MODEL_INPUT_SIZE; j++) {`);
    if (isPruned) {
      lines.push(`            if (model_prune_mask_w1[row + j] != 0u) {`);
      lines.push(`                sum += (float)model_w1[row + j] * inputs[j];`);
      lines.push(`            }`);
    } else {
      lines.push(`            sum += (float)model_w1[row + j] * inputs[j];`);
    }
    lines.push(`        }`);
    lines.push(`        hidden[i] = tanhf(sum * MODEL_SCALE);`);
  }
  lines.push(`    }`);
  lines.push(``);
  lines.push(`    /* Output layer: sigmoid(W2 * hidden + b2) */`);
  lines.push(`    for (o = 0; o < MODEL_OUTPUT_SIZE; o++) {`);
  if (isFp32) {
    lines.push(`        float sum = model_b2_f32[o];`);
    lines.push(`        int row = o * MODEL_HIDDEN_SIZE;`);
    lines.push(`        for (i = 0; i < MODEL_HIDDEN_SIZE; i++) {`);
    if (isPruned) {
      lines.push(`            if (model_prune_mask_w2[row + i] != 0u) {`);
      lines.push(`                sum += model_w2_f32[row + i] * hidden[i];`);
      lines.push(`            }`);
    } else {
      lines.push(`            sum += model_w2_f32[row + i] * hidden[i];`);
    }
    lines.push(`        }`);
    lines.push(`        outputs[o] = model_sigmoid(sum);`);
  } else {
    lines.push(`        float sum = (float)model_b2[o];`);
    lines.push(`        int row = o * MODEL_HIDDEN_SIZE;`);
    lines.push(`        for (i = 0; i < MODEL_HIDDEN_SIZE; i++) {`);
    if (isPruned) {
      lines.push(`            if (model_prune_mask_w2[row + i] != 0u) {`);
      lines.push(`                sum += (float)model_w2[row + i] * hidden[i];`);
      lines.push(`            }`);
    } else {
      lines.push(`            sum += (float)model_w2[row + i] * hidden[i];`);
    }
    lines.push(`        }`);
    lines.push(`        outputs[o] = model_sigmoid(sum * MODEL_SCALE);`);
  }
  lines.push(`    }`);
  lines.push(`}`);
  lines.push(``);
  lines.push(`#endif /* MODEL_WEIGHTS_H */`);
  lines.push(``);

  return lines.join("\n");
}

/**
 * Trigger browser file download of the generated C99 header.
 *
 * @param {import("../engine/mlp.js").MLPPolicy} mlp
 * @param {import("../contracts.js").QuantConfig} [quantConfig]
 * @param {string} [filename="model_weights.h"]
 * @param {Object} [meta]
 */
export function downloadCHeader(
  mlp,
  quantConfig = { precision: "int8", pruneRatio: 0 },
  filename = "model_weights.h",
  meta = {}
) {
  const content = generateCHeader(mlp, quantConfig, meta);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
