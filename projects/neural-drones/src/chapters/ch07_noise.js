import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch07",
  index: 7,
  title: "Noise: Enemy vs. Vaccine",
  subtitle: "IMU Jitter, Crosswind & Domain Randomization",
  defaultMobileTab: "world",
  visibleControls: [
    CONTROL_IDS.IMU_NOISE,
    CONTROL_IDS.CROSSWIND,
    CONTROL_IDS.TRAIN_WITH_NOISE,
    CONTROL_IDS.EVOLVE_FF15,
  ],
  defaultOverlays: ["imu_noise", "domain_rand", "vectors"],
  simPreset: {
    mode: "single_policy",
    profile: "realistic",
    imuNoise: 0.45,
    crosswind: 0.35,
    precision: "fp32",
    pruneRatio: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>Real sensors lie constantly. Cheap gyroscopes and accelerometers vibrate with motor hum and frame buzz, pouring random jitter straight into every input the brain reads. Engineers call that fuzz <span class="term" data-highlight="imu_noise">IMU Noise</span>. Add shifting crosswind gusts on top, and a pilot trained in calm air suddenly fights phantom tilts sixty times every second.</p>
    <p>In our headless benchmark, cranking IMU noise to 60% knocks the Champion's average score down from <strong>741.2</strong> to <strong>556.5</strong> and multiplies thruster jerk by <strong>22×</strong>. Even when the drone stays airborne, it wastes battery power and rattles bearings chasing imaginary wobbles that never really happened.</p>
    <p>The cure sounds completely backwards: inject the mess <em>during training</em>. This technique is <span class="term" data-highlight="domain_rand">Domain Randomization</span>. When a swarm evolves inside jittery sensors and unpredictable gusts, twitchy high-gain reflexes crash early and get eliminated. Only calmer, smoother policies that trust the underlying trend survive—turning real-world noise from an enemy into a vaccine.</p>
  `,
  tryThisPrompt: "Slide IMU Noise to 70% to watch thruster chatter, then check Train With Noise and run +15 Gens.",
};
