import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch09",
  index: 9,
  title: "Pruning, Hardware Budget & Stress Test",
  subtitle: "Magnitude Pruning, SRAM Limits & C99 Firmware Export",
  defaultMobileTab: "precision",
  visibleControls: [
    CONTROL_IDS.PRUNE_RATIO,
    CONTROL_IDS.KILL_LEFT,
    CONTROL_IDS.CROSSWIND,
    CONTROL_IDS.LINK_DROP,
    CONTROL_IDS.PRECISION,
    CONTROL_IDS.EXPORT_HEADER,
  ],
  defaultOverlays: ["sparsity", "sram_budget", "vectors"],
  simPreset: {
    mode: "single_policy",
    profile: "realistic",
    precision: "int8",
    pruneRatio: 0.25,
    crosswind: 0.25,
    killLeftThruster: false,
    linkDropRate: 0,
    imuNoise: 0,
  },
  htmlBody: `
    <p>Quantization shrinks every number; magnitude pruning deletes the weakest connections altogether. Zeroing out the smallest-magnitude weights raises <span class="term" data-highlight="sparsity">Sparsity</span>—meaning fewer multiply-adds per control tick and fewer surviving connections (active weights) to store. At INT8 with <strong>30% pruned</strong>, our Champion still scores <strong>695.3</strong> (1/16 crashes). Push past <strong>50%</strong> and performance falls off a cliff: <strong>144.3</strong> with 16/16 crashes.</p>
    <p>Now inspect the <span class="term" data-highlight="sram_budget">SRAM Budget</span> bar below. An ATtiny85 offers only <strong>512 bytes</strong> of RAM total; STM32F4 gives <strong>128 KB</strong>; ESP32-S3 carries <strong>512 KB</strong>. At 110 B (INT8) or 55 B (INT4), this entire flight controller fits comfortably inside even the smallest hobby chip, leaving plenty of headroom for timers, sensors, and radio buffers.</p>
    <p>Before flashing real silicon, torture-test the policy: crank crosswind gusts, drop radio packets, or kill the left thruster outright. When you trust the trade-off between footprint and resilience, hit <strong>Export model_weights.h</strong> to download a standalone C99 header ready to drop directly into your microcontroller loop.</p>
  `,
  tryThisPrompt: "Drag Prune Ratio past 50% to find the collapse cliff, test Kill Left Thruster, then export model_weights.h.",
};
