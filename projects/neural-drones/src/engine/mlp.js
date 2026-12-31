/**
 * Configurable 6 -> H -> 2 MLP with symmetric uniform quantization (FP32/INT8/INT4),
 * magnitude pruning, MCU SRAM budget telemetry, and zero-GC live inspection buffers.
 *
 * Flat parameter layout:
 *   [W1 (H * 6 row-major), b1 (H), W2 (2 * H row-major), b2 (2)]
 *
 * At H = 12: 72 + 12 + 24 + 2 = 110 total parameters (440 B FP32, 110 B INT8, 55 B INT4).
 * At H = 64: 384 + 64 + 128 + 2 = 578 total parameters.
 */

import { MCU_TARGETS, MLP_CONSTANTS } from "../contracts.js";

/**
 * Compute total parameter count and slice offsets for a given hidden size.
 * @param {number} hiddenSize
 */
export function getTopologyMeta(hiddenSize = MLP_CONSTANTS.defaultHiddenSize) {
  const inputSize = MLP_CONSTANTS.inputSize;
  const outputSize = MLP_CONSTANTS.outputSize;
  const w1Count = hiddenSize * inputSize;
  const b1Count = hiddenSize;
  const w2Count = outputSize * hiddenSize;
  const b2Count = outputSize;
  const w1Offset = 0;
  const b1Offset = w1Count;
  const w2Offset = b1Offset + b1Count;
  const b2Offset = w2Offset + w2Count;
  const totalParams = b2Offset + b2Count;
  return {
    inputSize,
    hiddenSize,
    outputSize,
    w1Count,
    b1Count,
    w2Count,
    b2Count,
    w1Offset,
    b1Offset,
    w2Offset,
    b2Offset,
    totalParams,
  };
}

/**
 * Fast sigmoid with overflow guard.
 * @param {number} x
 * @returns {number}
 */
function sigmoid(x) {
  if (x >= 16) return 1;
  if (x <= -16) return 0;
  return 1 / (1 + Math.exp(-x));
}

/**
 * Return exact raw byte footprint for a given parameter count and precision.
 * @param {number} paramCount
 * @param {"fp32"|"int8"|"int4"} precision
 * @returns {number}
 */
export function computeRawBytes(paramCount, precision) {
  const spec = MLP_CONSTANTS.precisionSpecs[precision] || MLP_CONSTANTS.precisionSpecs.fp32;
  return Math.ceil(paramCount * spec.bytesPerParam);
}

/**
 * Compute MCU fit badge list for an effective byte count.
 * @param {number} bytes
 */
export function computeMcuBadges(bytes) {
  return MCU_TARGETS.map((mcu) => ({
    id: mcu.id,
    name: mcu.name,
    label: mcu.label,
    sramBytes: mcu.sramBytes,
    ratio: bytes / mcu.sramBytes,
    fits: bytes <= mcu.sramBytes,
  }));
}

/**
 * Reusable MLP policy instance with pre-allocated scratch Float32Arrays.
 */
export class MLPPolicy {
  /**
   * @param {number} [hiddenSize=12]
   * @param {Float32Array | number[] | null} [initialWeights=null]
   */
  constructor(hiddenSize = MLP_CONSTANTS.defaultHiddenSize, initialWeights = null) {
    this.meta = getTopologyMeta(hiddenSize);
    this.hiddenSize = hiddenSize;

    // Master FP32 parameters
    this.weights = new Float32Array(this.meta.totalParams);

    // Pre-allocated zero-GC buffers for effective (quantized+pruned) weights & live inspection
    this.effectiveWeights = new Float32Array(this.meta.totalParams);
    this.pruneMask = new Uint8Array(this.meta.totalParams); // 1 = active, 0 = pruned
    this.lastInputs = new Float32Array(this.meta.inputSize);
    this.lastHidden = new Float32Array(this.meta.hiddenSize);
    this.lastOutputs = new Float32Array(this.meta.outputSize);

    // Scratch array for sorting weight magnitudes during pruning (weight matrices only)
    this._magScratch = new Float32Array(this.meta.w1Count + this.meta.w2Count);

    // Last computed quantization / pruning telemetry
    this.lastTelemetry = {
      precision: "fp32",
      pruneRatio: 0,
      scale: 0,
      maxAbs: 0,
      threshold: 0,
      qMax: null,
      totalWeights: this.meta.totalParams,
      activeWeights: this.meta.totalParams,
      prunedCount: 0,
      sparsity: 0,
      rawBytes: computeRawBytes(this.meta.totalParams, "fp32"),
      effectiveBytes: computeRawBytes(this.meta.totalParams, "fp32"),
      maxQuantError: 0,
      meanAbsQuantError: 0,
      mcuBadges: computeMcuBadges(computeRawBytes(this.meta.totalParams, "fp32")),
    };

    if (initialWeights) {
      this.setWeights(initialWeights);
    } else {
      this.pruneMask.fill(1);
    }
  }

  /**
   * Copy weights from another array/Float32Array.
   * @param {Float32Array | number[]} src
   */
  setWeights(src) {
    if (src.length !== this.meta.totalParams) {
      throw new Error(
        `Weight length mismatch: expected ${this.meta.totalParams} for H=${this.hiddenSize}, got ${src.length}`
      );
    }
    this.weights.set(src);
    this.effectiveWeights.set(src);
    this.pruneMask.fill(1);
  }

  /**
   * Clone this policy (independent master weights buffer).
   * @returns {MLPPolicy}
   */
  clone() {
    return new MLPPolicy(this.hiddenSize, this.weights);
  }

  /**
   * Deterministically initialize weights using a PRNG (biases near hover equilibrium).
   * @param {import("./prng.js").PRNG} rng
   * @param {number} [scale=0.75]
   */
  randomize(rng, scale = 0.75) {
    const m = this.meta;
    for (let i = 0; i < m.totalParams; i++) {
      this.weights[i] = rng.normal(0, scale);
    }
    // Slight positive bias on output neurons so early generations don't instantly plummet
    for (let o = 0; o < m.outputSize; o++) {
      this.weights[m.b2Offset + o] = rng.normal(0.55, 0.25);
    }
    this.effectiveWeights.set(this.weights);
    this.pruneMask.fill(1);
  }

  /**
   * Apply single-weight override, magnitude pruning, and symmetric uniform quantization
   * into `this.effectiveWeights` (zero allocations).
   *
   * @param {import("../contracts.js").QuantConfig | null | undefined} quantConfig
   * @returns {typeof this.lastTelemetry}
   */
  prepareEffectiveWeights(quantConfig) {
    const m = this.meta;
    const total = m.totalParams;
    const precision = quantConfig && quantConfig.precision ? quantConfig.precision : "fp32";
    const pruneRatio =
      quantConfig && typeof quantConfig.pruneRatio === "number"
        ? Math.max(0, Math.min(0.8, quantConfig.pruneRatio))
        : 0;
    const override = quantConfig && quantConfig.weightOverride ? quantConfig.weightOverride : null;

    // 1. Copy master weights (+ optional single-weight override for Chapter 2)
    const eff = this.effectiveWeights;
    const w = this.weights;
    for (let i = 0; i < total; i++) {
      eff[i] = w[i];
    }
    if (override && override.index >= 0 && override.index < total) {
      eff[override.index] = override.value;
    }

    // 2. Compute magnitude threshold across weight matrices (W1 & W2) for pruning
    let threshold = 0;
    const weightMatrixCount = m.w1Count + m.w2Count;
    if (pruneRatio > 0) {
      const scratch = this._magScratch;
      let k = 0;
      for (let i = m.w1Offset; i < m.w1Offset + m.w1Count; i++) {
        scratch[k++] = Math.abs(eff[i]);
      }
      for (let i = m.w2Offset; i < m.w2Offset + m.w2Count; i++) {
        scratch[k++] = Math.abs(eff[i]);
      }
      scratch.sort();
      const cutIdx = Math.min(
        weightMatrixCount - 1,
        Math.max(0, Math.floor(pruneRatio * weightMatrixCount))
      );
      // Use the exact value at cutIdx so pruned count tracks pruneRatio cleanly
      threshold = cutIdx > 0 ? scratch[cutIdx] : 0;
    }

    // 3. Build prune mask and find maxAbs for symmetric quantization
    let activeWeights = 0;
    let prunedCount = 0;
    let maxAbs = 0;
    const targetPruneCount = pruneRatio > 0 ? Math.round(pruneRatio * weightMatrixCount) : 0;

    for (let i = 0; i < total; i++) {
      const isBias = (i >= m.b1Offset && i < m.w2Offset) || i >= m.b2Offset;
      let keep = true;
      if (!isBias && pruneRatio > 0 && prunedCount < targetPruneCount) {
        const mag = Math.abs(eff[i]);
        if (mag <= threshold) {
          keep = false;
        }
      }
      if (keep) {
        this.pruneMask[i] = 1;
        activeWeights++;
        const a = Math.abs(eff[i]);
        if (a > maxAbs) maxAbs = a;
      } else {
        this.pruneMask[i] = 0;
        eff[i] = 0;
        prunedCount++;
      }
    }

    // 4. Symmetric uniform quantization (FP32 / INT8 / INT4)
    const spec = MLP_CONSTANTS.precisionSpecs[precision] || MLP_CONSTANTS.precisionSpecs.fp32;
    const qMax = spec.qMax;
    const scale = qMax !== null && maxAbs > 0 ? maxAbs / qMax : 0;

    let maxErr = 0;
    let sumErr = 0;

    if (qMax !== null && scale > 0) {
      for (let i = 0; i < total; i++) {
        if (this.pruneMask[i] === 0) continue;
        const raw = eff[i];
        let q = Math.round(raw / scale);
        if (q > qMax) q = qMax;
        if (q < -qMax) q = -qMax;
        const dequant = q * scale;
        const err = Math.abs(raw - dequant);
        if (err > maxErr) maxErr = err;
        sumErr += err;
        eff[i] = dequant;
      }
    }

    const rawBytes = computeRawBytes(total, precision);
    const effectiveBytes = Math.ceil(activeWeights * spec.bytesPerParam);

    const t = this.lastTelemetry;
    t.precision = spec.id;
    t.pruneRatio = pruneRatio;
    t.scale = scale;
    t.maxAbs = maxAbs;
    t.threshold = threshold;
    t.qMax = qMax;
    t.totalWeights = total;
    t.activeWeights = activeWeights;
    t.prunedCount = prunedCount;
    t.sparsity = prunedCount / total;
    t.rawBytes = rawBytes;
    t.effectiveBytes = effectiveBytes;
    t.maxQuantError = maxErr;
    t.meanAbsQuantError = activeWeights > 0 ? sumErr / activeWeights : 0;
    t.mcuBadges = computeMcuBadges(rawBytes);

    return t;
  }

  /**
   * Run forward pass into reusable `lastInputs`, `lastHidden`, `lastOutputs`.
   * Call `prepareEffectiveWeights(quantConfig)` beforehand if quantConfig changed,
   * or pass `quantConfig` directly (passing null skips re-quantization when already prepared).
   *
   * @param {Float32Array | number[]} inputs
   * @param {import("../contracts.js").QuantConfig | null} [quantConfig=null]
   * @param {boolean} [skipPrepare=false]
   * @returns {Float32Array} `this.lastOutputs`
   */
  forward(inputs, quantConfig = null, skipPrepare = false) {
    if (!skipPrepare) {
      this.prepareEffectiveWeights(quantConfig);
    }

    const m = this.meta;
    const eff = this.effectiveWeights;
    const inBuf = this.lastInputs;
    const hBuf = this.lastHidden;
    const outBuf = this.lastOutputs;

    for (let j = 0; j < m.inputSize; j++) {
      inBuf[j] = inputs[j];
    }

    // Hidden layer: tanh(W1 * x + b1)
    const w1Off = m.w1Offset;
    const b1Off = m.b1Offset;
    for (let i = 0; i < m.hiddenSize; i++) {
      let sum = eff[b1Off + i];
      const row = w1Off + i * m.inputSize;
      for (let j = 0; j < m.inputSize; j++) {
        sum += eff[row + j] * inBuf[j];
      }
      hBuf[i] = Math.tanh(sum);
    }

    // Output layer: sigmoid(W2 * h + b2)
    const w2Off = m.w2Offset;
    const b2Off = m.b2Offset;
    for (let o = 0; o < m.outputSize; o++) {
      let sum = eff[b2Off + o];
      const row = w2Off + o * m.hiddenSize;
      for (let i = 0; i < m.hiddenSize; i++) {
        sum += eff[row + i] * hBuf[i];
      }
      outBuf[o] = sigmoid(sum);
    }

    return outBuf;
  }

  /**
   * Return integer quantized copy of weights + scale factor for export / ruler views.
   * @param {"fp32"|"int8"|"int4"} precision
   * @param {number} [pruneRatio=0]
   */
  getQuantizedSnapshot(precision = "int8", pruneRatio = 0) {
    const tel = this.prepareEffectiveWeights({ precision, pruneRatio, weightOverride: null });
    const total = this.meta.totalParams;
    const ints = new Int8Array(total);
    const floats = new Float32Array(total);
    const qMax = tel.qMax;
    const scale = tel.scale;
    for (let i = 0; i < total; i++) {
      const pruned = this.pruneMask[i] === 0;
      const raw = pruned ? 0 : this.weights[i];
      floats[i] = raw;
      if (qMax !== null && scale > 0 && !pruned) {
        let q = Math.round(raw / scale);
        if (q > qMax) q = qMax;
        if (q < -qMax) q = -qMax;
        ints[i] = q;
      } else {
        ints[i] = 0;
      }
    }
    return {
      ...tel,
      ints,
      rawFloats: floats,
      dequantFloats: new Float32Array(this.effectiveWeights),
      pruneMask: new Uint8Array(this.pruneMask),
    };
  }
}
