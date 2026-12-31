import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch08",
  index: 8,
  title: "Precision: FP32 → INT8 → INT4",
  subtitle: "Symmetric Uniform Quantization · 440B → 110B → 55B",
  defaultMobileTab: "precision",
  visibleControls: [CONTROL_IDS.PRECISION, CONTROL_IDS.LOAD_CHAMPION],
  defaultOverlays: ["precision", "scale_factor", "quant_error"],
  simPreset: {
    mode: "single_policy",
    profile: "realistic",
    precision: "int8",
    pruneRatio: 0,
    imuNoise: 0,
    crosswind: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>Cheap microcontrollers rarely carry roomy memory or fast floating-point hardware. Storing 110 full-precision weights takes <strong>440 bytes</strong> in FP32. Lowering <span class="term" data-highlight="precision">Decimal Resolution (Precision)</span> shrinks each stored weight from 32 bits down to 8 bits (<strong>110 B</strong>) or just 4 bits (<strong>55 B</strong>)—an 8× footprint cut without removing a single neuron or connection.</p>
    <p>To pack smooth decimals onto whole integers, we compute one shared <span class="term" data-highlight="scale_factor">Scale Factor</span>: the largest weight magnitude divided by the grid limit (<strong>127</strong> for INT8, <strong>7</strong> for INT4). Every weight divides by that scale factor and snaps straight to its nearest tick mark on the quantization ruler below.</p>
    <p>That tiny rounding gap is <span class="term" data-highlight="quant_error">Quantization Error</span>, drawn as orange whiskers linking raw dots to snapped ticks. With 256 grid levels, INT8 loses almost nothing: our Champion scores <strong>733.0</strong> versus <strong>741.2</strong> in FP32, with 0/16 crashes. At INT4 (only 16 levels), coarse steps inject visible jitter and score drops to <strong>685.9</strong> (1/16 crashes)—yet the 55-byte brain still hovers.</p>
  `,
  tryThisPrompt: "Switch between FP32, INT8, and INT4 while watching the orange error whiskers snap onto the 16-tick INT4 grid.",
};
