/**
 * Frozen engine, UI, and chapter contracts for the 2D (3DOF) Thruster Drone
 * Neuroevolution & MCU Quantization explorable explanation.
 *
 * Wave 1 swarm workers must treat this file as READ-ONLY.
 */

/** @typedef {"sterile" | "realistic"} SimProfileId */
/** @typedef {"fp32" | "int8" | "int4"} PrecisionMode */
/** @typedef {"live_best" | "pinned_champion"} LeaderMode */
/** @typedef {"none" | "reward_hacking" | "mutation_collapse" | "local_optimum" | "overfitting"} SabotagePresetId */
/** @typedef {"world" | "brain" | "precision"} MobileTabId */
/** @typedef {"manual" | "single_policy" | "swarm"} SimMode */

/**
 * @typedef {Object} Vec2
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} QuantConfig
 * @property {PrecisionMode} precision
 * @property {number} pruneRatio        // 0.0 to 0.8
 * @property {{ index: number, value: number } | null} [weightOverride]
 */

/**
 * @typedef {Object} SimConfig
 * @property {SimMode} mode
 * @property {SimProfileId} profile
 * @property {number} linearDrag
 * @property {number} angularDamping
 * @property {number} spoolAlpha
 * @property {boolean} randomSpawn
 * @property {boolean} randomTarget
 * @property {number} crosswind          // 0.0 to 1.0
 * @property {number} imuNoise           // 0.0 to 1.0
 * @property {boolean} noiseDuringTrain
 * @property {boolean} noiseDuringTest
 * @property {boolean} killLeftThruster
 * @property {number} leftThrusterScale  // 1.0 normal, 0.2 degraded, 0.0 dead
 * @property {number} linkDropRate       // 0.0 to 0.5
 * @property {SabotagePresetId} sabotage
 */

/**
 * @typedef {Object} FitnessBreakdown
 * @property {number} upright
 * @property {number} proximity
 * @property {number} spinPenalty
 * @property {number} fuelPenalty
 * @property {number} crashPenalty
 * @property {number} total
 */

/**
 * @typedef {Object} ChapterSpec
 * @property {string} id                 // "ch01" .. "ch09"
 * @property {number} index              // 1 .. 9
 * @property {string} title              // Plain-English heading
 * @property {string} subtitle           // Engineering concept tag
 * @property {MobileTabId} defaultMobileTab
 * @property {string[]} visibleControls  // Whitelist of control IDs shown in chapter tray
 * @property {string[]} defaultOverlays  // e.g. ["vectors", "theta_arc", "leader_badge"]
 * @property {Object} simPreset          // Applied on enter (mode, profile, sabotage, quant, ...)
 * @property {string} htmlBody           // Narrative prose with <span class="term" data-highlight="...">
 * @property {string} tryThisPrompt      // 1-line highlighted interactive challenge card
 */

/**
 * Frozen physics constants (meters, radians, seconds).
 * Coordinate system: +x right, +y up, theta=0 upright, +theta tilts right (CW on screen).
 */
export const PHYSICS_CONSTANTS = Object.freeze({
  dt: 1 / 60,
  episodeFrames: 420,
  gravity: 9.8,
  maxThrust: 7.5,
  leverArm: 0.6,
  inertia: 0.55,
  worldScale: 5.0,
  arenaHalfW: 5.0,
  arenaHalfH: 4.2,
  targetRadius: 0.55,
  maxSpawnOffset: 0.9,
  maxSpawnTheta: 0.35,
  maxTargetX: 2.6,
  maxTargetY: 2.0,
  crosswindMaxAccel: 3.2,
  imuNoiseScale: 0.45,
});

/**
 * Predefined simulation fidelity profiles.
 */
export const SIM_PROFILES = Object.freeze({
  sterile: Object.freeze({
    id: /** @type {SimProfileId} */ ("sterile"),
    label: "Sterile Sim",
    subtitle: "Bad / Idealized",
    linearDrag: 0.0,
    angularDamping: 0.0,
    spoolAlpha: 1.0,
    randomSpawn: false,
    randomTarget: false,
  }),
  realistic: Object.freeze({
    id: /** @type {SimProfileId} */ ("realistic"),
    label: "Realistic Sim",
    subtitle: "Good / Lag + Drag",
    linearDrag: 0.02,
    angularDamping: 0.05,
    spoolAlpha: 0.18,
    randomSpawn: true,
    randomTarget: true,
  }),
});

/**
 * Default runtime simulation config.
 * @type {Readonly<SimConfig>}
 */
export const DEFAULT_SIM_CONFIG = Object.freeze({
  mode: "single_policy",
  profile: "realistic",
  linearDrag: 0.02,
  angularDamping: 0.05,
  spoolAlpha: 0.18,
  randomSpawn: true,
  randomTarget: true,
  crosswind: 0.0,
  imuNoise: 0.0,
  noiseDuringTrain: false,
  noiseDuringTest: true,
  killLeftThruster: false,
  leftThrusterScale: 1.0,
  linkDropRate: 0.0,
  sabotage: "none",
});

/**
 * MLP topology and quantization constants.
 */
export const MLP_CONSTANTS = Object.freeze({
  inputSize: 6,
  outputSize: 2,
  defaultHiddenSize: 12,
  allowedHiddenSizes: Object.freeze([4, 12, 32, 64]),
  inputLabels: Object.freeze(["dx", "dy", "vx", "vy", "sin(θ)", "ω"]),
  inputPlainLabels: Object.freeze([
    "Target X",
    "Target Y",
    "Speed X",
    "Speed Y",
    "Tilt sin(θ)",
    "Spin ω",
  ]),
  outputLabels: Object.freeze(["tL", "tR"]),
  outputPlainLabels: Object.freeze(["Left Thrust", "Right Thrust"]),
  precisionSpecs: Object.freeze({
    fp32: Object.freeze({ id: "fp32", label: "FP32", bytesPerParam: 4, qMax: null, levels: Infinity }),
    int8: Object.freeze({ id: "int8", label: "INT8", bytesPerParam: 1, qMax: 127, levels: 256 }),
    int4: Object.freeze({ id: "int4", label: "INT4", bytesPerParam: 0.5, qMax: 7, levels: 16 }),
  }),
});

/**
 * MCU SRAM budget targets for Chapter 9 & Precision Visualizer.
 */
export const MCU_TARGETS = Object.freeze([
  Object.freeze({ id: "attiny85", name: "ATtiny85", sramBytes: 512, label: "512 B SRAM" }),
  Object.freeze({ id: "stm32f4", name: "STM32F4", sramBytes: 131072, label: "128 KB SRAM" }),
  Object.freeze({ id: "esp32s3", name: "ESP32-S3", sramBytes: 524288, label: "512 KB SRAM" }),
]);

/**
 * Evolution & population defaults.
 */
export const EVOLUTION_DEFAULTS = Object.freeze({
  populationSize: 40,
  elitismCount: 6, // 15% of 40
  mutationRate: 0.2,
  mutationSigma: 0.25,
  initWeightScale: 0.75,
  uprightWeight: 1.0,
  proximityWeight: 1.0,
  spinPenaltyWeight: 0.15,
  fuelPenaltyWeight: 0.02,
  crashPenalty: -50,
  defaultSeed: 20260401,
});

/**
 * Sabotage Lab presets (Chapter 5).
 */
export const SABOTAGE_PRESETS = Object.freeze({
  none: Object.freeze({
    id: "none",
    label: "Clean Training",
    subtitle: "Balanced fitness & mutation",
    uprightWeight: 1.0,
    spinPenaltyWeight: 0.15,
    mutationRate: 0.2,
    mutationSigma: 0.25,
    elitismCount: 6,
    lockOrigin: false,
  }),
  reward_hacking: Object.freeze({
    id: "reward_hacking",
    label: "Reward Hack",
    subtitle: "Zero upright & spin penalties",
    uprightWeight: 0.0,
    spinPenaltyWeight: 0.0,
    mutationRate: 0.2,
    mutationSigma: 0.25,
    elitismCount: 6,
    lockOrigin: false,
  }),
  mutation_collapse: Object.freeze({
    id: "mutation_collapse",
    label: "100% Mutation",
    subtitle: "No elites, massive noise",
    uprightWeight: 1.0,
    spinPenaltyWeight: 0.15,
    mutationRate: 1.0,
    mutationSigma: 1.8,
    elitismCount: 0,
    lockOrigin: false,
  }),
  local_optimum: Object.freeze({
    id: "local_optimum",
    label: "0.5% Mutation",
    subtitle: "Timid steps, stuck plateau",
    uprightWeight: 1.0,
    spinPenaltyWeight: 0.15,
    mutationRate: 0.02,
    mutationSigma: 0.02,
    elitismCount: 6,
    lockOrigin: false,
  }),
  overfitting: Object.freeze({
    id: "overfitting",
    label: "Lock Target",
    subtitle: "Fixed spawn & center target",
    uprightWeight: 1.0,
    spinPenaltyWeight: 0.15,
    mutationRate: 0.2,
    mutationSigma: 0.25,
    elitismCount: 6,
    lockOrigin: true,
  }),
});

/**
 * Canonical control IDs referenced by ChapterSpec.visibleControls.
 */
export const CONTROL_IDS = Object.freeze({
  MANUAL_HINTS: "manual_hints",
  WEIGHT_OVERRIDE: "weight_override",
  EVOLVE_NEXT: "evolve_next",
  EVOLVE_FF15: "evolve_ff15",
  EVOLVE_FF25: "evolve_ff25",
  LEADER_MODE: "leader_mode",
  SIM_PROFILE: "sim_profile",
  DEPLOY_REALISTIC: "deploy_realistic",
  SABOTAGE_CARDS: "sabotage_cards",
  HIDDEN_SIZE: "hidden_size",
  IMU_NOISE: "imu_noise",
  CROSSWIND: "crosswind",
  TRAIN_WITH_NOISE: "train_with_noise",
  PRECISION: "precision",
  PRUNE_RATIO: "prune_ratio",
  KILL_LEFT: "kill_left",
  LINK_DROP: "link_drop",
  EXPORT_HEADER: "export_header",
  LOAD_CHAMPION: "load_champion",
  RESET_SIM: "reset_sim",
});

/**
 * Canonical prose <-> canvas highlight tokens and short mobile definitions.
 */
export const HIGHLIGHT_TOKENS = Object.freeze({
  thrust: "Left & right nozzles push along the drone's body axis.",
  torque: "Off-center thrust creates turning force (leverArm = 0.6 m).",
  theta: "Tilt (θ): angle away from straight vertical (0 rad = upright).",
  omega: "Spin Speed (ω): how fast the drone rotates (rad/s).",
  delta_xy: "Target Offset (Δx, Δy): horizontal and vertical distance to the waypoint.",
  weights: "Weights: tuned multipliers on every connection between neurons.",
  biases: "Biases: per-neuron resting offsets added before activation.",
  activations: "Activations: live signal strength flowing through each node.",
  params: "Parameters: total stored weights + biases inside the policy.",
  sin_theta_edge: "Tilt-to-thruster link: how sin(θ) drives the left nozzle.",
  generation: "Round (Generation): one full batch of 40 trial flights.",
  fitness: "Score (Fitness): sum of upright, proximity, spin, fuel, and crash terms.",
  elites: "Elites: top 6 drones (15%) copied intact into the next round.",
  leader: "Opaque Leader: the highlighted drone leading the 39 ghost trials.",
  lag: "Thruster Lag: real motors spool up gradually (α = 0.18) instead of instantly.",
  drag: "Air Drag & Damping: subtle friction resisting linear and spinning motion.",
  sim_gap: "Sim-to-Real Gap: policies over-tuned to sterile sims wobble in realistic physics.",
  reward_hack: "Reward Hacking: removing penalties lets drones exploit unintended shortcuts.",
  mutation: "Mutation: random Gaussian nudges applied to cloned elite weights.",
  local_opt: "Local Optimum: tiny mutations trap the swarm on a mediocre plateau.",
  overfit: "Overfitting: memorizing one fixed target causes crashes when it moves.",
  param_explosion: "Parameter Explosion: H=64 uses 578 weights vs. 110 at H=12.",
  sample_efficiency: "Sample Efficiency: how many generations it takes to converge.",
  imu_noise: "IMU Noise: Gaussian sensor jitter added before the brain reads inputs.",
  domain_rand: "Domain Randomization: training inside noise builds a resilient policy.",
  precision: "Decimal Resolution (Precision): bits allocated per parameter (32/8/4).",
  scale_factor: "Scale Factor: maps max |w| onto the integer grid (maxAbs / qMax).",
  quant_error: "Quantization Error: rounding gap between raw FP32 and snapped integer.",
  sparsity: "Sparsity: fraction of near-zero connections removed by pruning.",
  sram_budget: "SRAM Budget: memory footprint compared against real microcontrollers.",
});
