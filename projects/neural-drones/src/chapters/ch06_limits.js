import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch06",
  index: 6,
  title: "Why Neuroevolution Hits a Wall",
  subtitle: "Parameter Explosion & Sample Efficiency",
  defaultMobileTab: "brain",
  visibleControls: [CONTROL_IDS.HIDDEN_SIZE, CONTROL_IDS.EVOLVE_FF25, CONTROL_IDS.RESET_SIM],
  defaultOverlays: ["params", "param_explosion", "weights"],
  simPreset: {
    mode: "swarm",
    profile: "realistic",
    precision: "fp32",
    pruneRatio: 0,
    imuNoise: 0,
    crosswind: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>If 12 hidden neurons can fly a drone this cleanly, why not scale up to 64? Flip the network toggle below and watch the brain diagram jump from <strong>110</strong> weights to <strong>578</strong>. That five-fold expansion is <span class="term" data-highlight="param_explosion">Parameter Explosion</span>—and it reveals both the charm and the hard ceiling of neuroevolution.</p>
    <p>Unlike gradient descent, evolution has no compass. It never asks which individual connection caused a crash; it simply tosses random mutations into all 578 dimensions at once and keeps whichever whole brain survived longest. In 110 dimensions, lucky guesses still point uphill often enough for a 40-drone swarm to learn stable hover within a few dozen rounds.</p>
    <p>In 578 dimensions—or millions, like a modern vision model—almost every random nudge wanders sideways into useless space. That crushes <span class="term" data-highlight="sample_efficiency">Sample Efficiency</span>: you burn vastly more simulated flights just to rediscover what a tiny network learns quickly. That is why engineers pair evolution with compact control brains, while reserving gradient-based back-propagation for giant neural networks.</p>
  `,
  tryThisPrompt: "Toggle H=64, hit Reset, and run +25 Gens—then compare its Score per generation against H=12.",
};
