/**
 * Genetic neuroevolution engine: 40-drone population, elitism, Gaussian mutation,
 * decomposed fitness tracking, Sabotage Lab presets, leader selection modes,
 * and non-blocking chunked headless fast-forward.
 */

import {
  EVOLUTION_DEFAULTS,
  PHYSICS_CONSTANTS,
  SABOTAGE_PRESETS,
} from "../contracts.js";
import { MLPPolicy } from "./mlp.js";
import {
  createDroneState,
  fillSensors,
  resetDroneState,
  sampleEpisodeConditions,
  stepDrone,
} from "./physics.js";
import { createPRNG } from "./prng.js";

/**
 * Create an empty decomposed fitness object.
 * @returns {import("../contracts.js").FitnessBreakdown}
 */
export function createFitnessBreakdown() {
  return {
    upright: 0,
    proximity: 0,
    spinPenalty: 0,
    fuelPenalty: 0,
    crashPenalty: 0,
    total: 0,
  };
}

/**
 * Reset a decomposed fitness object in place.
 * @param {import("../contracts.js").FitnessBreakdown} f
 */
export function resetFitnessBreakdown(f) {
  f.upright = 0;
  f.proximity = 0;
  f.spinPenalty = 0;
  f.fuelPenalty = 0;
  f.crashPenalty = 0;
  f.total = 0;
}

/**
 * Accumulate one frame of decomposed fitness for a drone (zero allocations).
 * @param {Object} state
 * @param {{x:number, y:number}} target
 * @param {import("../contracts.js").FitnessBreakdown} out
 * @param {{uprightWeight:number, proximityWeight:number, spinPenaltyWeight:number, fuelPenaltyWeight:number, crashPenalty:number}} weights
 * @param {boolean} justCrashed
 */
export function accumulateFitness(state, target, out, weights, justCrashed) {
  if (justCrashed) {
    out.crashPenalty += weights.crashPenalty;
    out.total += weights.crashPenalty;
    return;
  }
  if (!state.alive) return;

  const dx = target.x - state.x;
  const dy = target.y - state.y;
  const dist = Math.hypot(dx, dy);

  const up = Math.cos(state.theta) * weights.uprightWeight;
  const prox = (1 / (1 + dist)) * weights.proximityWeight;
  const spin = -weights.spinPenaltyWeight * Math.abs(state.omega);
  const fuel = -weights.fuelPenaltyWeight * (state.tL + state.tR);

  out.upright += up;
  out.proximity += prox;
  out.spinPenalty += spin;
  out.fuelPenalty += fuel;
  out.total += up + prox + spin + fuel;
}

/**
 * Population manager driving both live step-by-step episodes and headless fast-forward.
 */
export class EvolutionManager {
  /**
   * @param {Object} [opts]
   * @param {number} [opts.seed]
   * @param {number} [opts.populationSize]
   * @param {number} [opts.hiddenSize]
   */
  constructor(opts = {}) {
    this.seed = opts.seed !== undefined ? opts.seed : EVOLUTION_DEFAULTS.defaultSeed;
    this.rng = createPRNG(this.seed);
    this.populationSize = opts.populationSize || EVOLUTION_DEFAULTS.populationSize;
    this.hiddenSize = opts.hiddenSize || 12;

    this.generation = 1;
    this.frame = 0;
    this.leaderMode = /** @type {"live_best" | "pinned_champion"} */ ("live_best");
    this.sabotage = /** @type {import("../contracts.js").SabotagePresetId} */ ("none");

    this.evoParams = {
      elitismCount: EVOLUTION_DEFAULTS.elitismCount,
      mutationRate: EVOLUTION_DEFAULTS.mutationRate,
      mutationSigma: EVOLUTION_DEFAULTS.mutationSigma,
      uprightWeight: EVOLUTION_DEFAULTS.uprightWeight,
      proximityWeight: EVOLUTION_DEFAULTS.proximityWeight,
      spinPenaltyWeight: EVOLUTION_DEFAULTS.spinPenaltyWeight,
      fuelPenaltyWeight: EVOLUTION_DEFAULTS.fuelPenaltyWeight,
      crashPenalty: EVOLUTION_DEFAULTS.crashPenalty,
      lockOrigin: false,
    };

    /** @type {MLPPolicy[]} */
    this.policies = [];
    /** @type {Object[]} */
    this.states = [];
    /** @type {import("../contracts.js").FitnessBreakdown[]} */
    this.fitness = [];
    /** @type {Float32Array} */
    this._sensorBuf = new Float32Array(6);

    /** @type {{gen:number, best:number, avg:number, worst:number, sabotage:string}[]} */
    this.history = [];
    this.bestEverFitness = -Infinity;
    this.bestEverWeights = null;
    this.bestEverHiddenSize = this.hiddenSize;

    this.episodeTarget = { x: 0, y: 0 };
    this.windPhase = 0;
    this._episodeNoiseRng = this.rng.fork();

    this.currentLeaderIndex = 0;
    this._rebuildPopulation(this.hiddenSize);
  }

  /**
   * Re-initialize population cleanly (new seed or hidden size).
   * @param {number} [hiddenSize]
   * @param {number} [seed]
   */
  reset(hiddenSize = this.hiddenSize, seed = this.seed) {
    this.seed = seed;
    this.rng.reseed(seed);
    this.generation = 1;
    this.frame = 0;
    this.history.length = 0;
    this.bestEverFitness = -Infinity;
    this.bestEverWeights = null;
    this.bestEverHiddenSize = hiddenSize;
    this._rebuildPopulation(hiddenSize);
  }

  _rebuildPopulation(hiddenSize) {
    this.hiddenSize = hiddenSize;
    this.policies = new Array(this.populationSize);
    this.states = new Array(this.populationSize);
    this.fitness = new Array(this.populationSize);
    for (let i = 0; i < this.populationSize; i++) {
      const p = new MLPPolicy(hiddenSize);
      p.randomize(this.rng, EVOLUTION_DEFAULTS.initWeightScale);
      this.policies[i] = p;
      this.states[i] = createDroneState();
      this.fitness[i] = createFitnessBreakdown();
    }
    this.currentLeaderIndex = 0;
  }

  /**
   * Seed population around a known weight vector (index 0 exact copy, rest mutated).
   * @param {Float32Array | number[]} weights
   * @param {number} [hiddenSize=12]
   * @param {number} [sigma=0.18]
   */
  seedFromChampion(weights, hiddenSize = 12, sigma = 0.18) {
    if (hiddenSize !== this.hiddenSize) {
      this._rebuildPopulation(hiddenSize);
    }
    this.policies[0].setWeights(weights);
    for (let i = 1; i < this.populationSize; i++) {
      this.policies[i].setWeights(weights);
      this._mutateWeights(this.policies[i].weights, 0.25, sigma);
    }
    this.bestEverWeights = new Float32Array(weights);
    this.bestEverHiddenSize = hiddenSize;
    this.currentLeaderIndex = 0;
  }

  /**
   * Apply a Sabotage Lab preset cleanly.
   * @param {import("../contracts.js").SabotagePresetId} presetId
   */
  setSabotagePreset(presetId) {
    const preset = SABOTAGE_PRESETS[presetId] || SABOTAGE_PRESETS.none;
    this.sabotage = preset.id;
    this.evoParams.uprightWeight = preset.uprightWeight;
    this.evoParams.spinPenaltyWeight = preset.spinPenaltyWeight;
    this.evoParams.mutationRate = preset.mutationRate;
    this.evoParams.mutationSigma = preset.mutationSigma;
    this.evoParams.elitismCount = preset.elitismCount;
    this.evoParams.lockOrigin = preset.lockOrigin;
  }

  /**
   * Prepare all 40 drones for frame 0 of a new episode.
   * @param {Object} simConfig
   * @param {import("../contracts.js").QuantConfig | null} [quantConfig=null]
   */
  startEpisode(simConfig, quantConfig = null) {
    const cond = sampleEpisodeConditions(simConfig, this.rng, {
      lockOrigin: this.evoParams.lockOrigin,
    });
    this.episodeTarget.x = cond.targetX;
    this.episodeTarget.y = cond.targetY;
    this.windPhase = cond.windPhase;
    this.frame = 0;
    this._episodeNoiseRng = this.rng.fork();

    for (let i = 0; i < this.populationSize; i++) {
      resetDroneState(this.states[i], cond.x, cond.y, cond.theta);
      resetFitnessBreakdown(this.fitness[i]);
      this.policies[i].prepareEffectiveWeights(quantConfig);
    }
    this.currentLeaderIndex = 0;
  }

  /**
   * Advance all 40 drones by 1 simulation frame.
   * @param {Object} simConfig
   * @param {{x:number, y:number} | null} [targetOverride=null]
   * @param {boolean} [useTrainNoise=true]
   * @returns {boolean} true if episode is still running, false when complete
   */
  stepFrame(simConfig, targetOverride = null, useTrainNoise = true) {
    if (this.frame >= PHYSICS_CONSTANTS.episodeFrames) {
      return false;
    }

    const target = targetOverride || this.episodeTarget;
    const noiseActive = useTrainNoise
      ? Boolean(simConfig.noiseDuringTrain)
      : Boolean(simConfig.noiseDuringTest);
    const noiseStrength = noiseActive ? simConfig.imuNoise || 0 : 0;

    let bestIdx = 0;
    let bestScore = -Infinity;
    let aliveCount = 0;

    for (let i = 0; i < this.populationSize; i++) {
      const s = this.states[i];
      if (s.alive) {
        fillSensors(s, target, this._sensorBuf, noiseStrength, this._episodeNoiseRng);
        const out = this.policies[i].forward(this._sensorBuf, null, true);
        const wasAlive = s.alive;
        stepDrone(s, out[0], out[1], simConfig, this.frame, this.windPhase, this._episodeNoiseRng);
        const justCrashed = wasAlive && !s.alive;
        accumulateFitness(s, target, this.fitness[i], this.evoParams, justCrashed);
        if (s.alive) aliveCount++;
      }
      if (this.fitness[i].total > bestScore) {
        bestScore = this.fitness[i].total;
        bestIdx = i;
      }
    }

    this.currentLeaderIndex = this.leaderMode === "pinned_champion" ? 0 : bestIdx;
    this.frame++;

    return this.frame < PHYSICS_CONSTANTS.episodeFrames && aliveCount > 0;
  }

  /**
   * Score current generation, record history, and breed the next generation.
   * @returns {{gen:number, best:number, avg:number, worst:number, sabotage:string}}
   */
  evolveNextGeneration() {
    const n = this.populationSize;
    const order = new Array(n);
    let sum = 0;
    let worst = Infinity;
    for (let i = 0; i < n; i++) {
      order[i] = i;
      const t = this.fitness[i].total;
      sum += t;
      if (t < worst) worst = t;
    }
    order.sort((a, b) => this.fitness[b].total - this.fitness[a].total);

    const bestIdx = order[0];
    const best = this.fitness[bestIdx].total;
    const avg = sum / n;

    if (best > this.bestEverFitness) {
      this.bestEverFitness = best;
      this.bestEverWeights = new Float32Array(this.policies[bestIdx].weights);
      this.bestEverHiddenSize = this.hiddenSize;
    }

    const record = {
      gen: this.generation,
      best,
      avg,
      worst,
      sabotage: this.sabotage,
    };
    this.history.push(record);

    // Build next generation weight arrays
    const paramCount = this.policies[0].meta.totalParams;
    const eliteCount = Math.max(0, Math.min(n, this.evoParams.elitismCount));
    const nextWeights = new Array(n);

    // Keep elites intact (index 0 is always last round's #1 winner for pinned_champion)
    for (let i = 0; i < eliteCount; i++) {
      nextWeights[i] = new Float32Array(this.policies[order[i]].weights);
    }

    // Clone & mutate offspring from top pool (or random parent if elitism = 0)
    const parentPool = eliteCount > 0 ? eliteCount : Math.min(6, n);
    for (let i = eliteCount; i < n; i++) {
      const parentRank = eliteCount > 0 ? i % parentPool : Math.floor(this.rng.next() * n);
      const child = new Float32Array(this.policies[order[parentRank]].weights);
      this._mutateWeights(child, this.evoParams.mutationRate, this.evoParams.mutationSigma);
      nextWeights[i] = child;
    }

    for (let i = 0; i < n; i++) {
      this.policies[i].weights.set(nextWeights[i]);
      if (nextWeights[i].length !== paramCount) {
        throw new Error("Internal parameter count mismatch");
      }
    }

    this.generation++;
    this.currentLeaderIndex = 0;
    return record;
  }

  /**
   * Run one full episode synchronously without rendering and breed next generation.
   * @param {Object} simConfig
   * @param {import("../contracts.js").QuantConfig | null} [quantConfig=null]
   */
  runGenerationSync(simConfig, quantConfig = null) {
    this.startEpisode(simConfig, quantConfig);
    while (this.stepFrame(simConfig, null, true)) {
      // tight headless loop
    }
    return this.evolveNextGeneration();
  }

  /**
   * Non-blocking chunked headless fast-forward (~12 ms time slices).
   * @param {number} count
   * @param {Object} simConfig
   * @param {((info:{done:number, total:number, record:Object}) => void) | null} [onProgress=null]
   * @param {import("../contracts.js").QuantConfig | null} [quantConfig=null]
   * @returns {Promise<Object[]>}
   */
  stepGenerations(count, simConfig, onProgress = null, quantConfig = null) {
    return new Promise((resolve) => {
      const records = [];
      let done = 0;
      const runChunk = () => {
        const start = typeof performance !== "undefined" ? performance.now() : Date.now();
        while (done < count) {
          const rec = this.runGenerationSync(simConfig, quantConfig);
          records.push(rec);
          done++;
          if (onProgress) onProgress({ done, total: count, record: rec });
          const now = typeof performance !== "undefined" ? performance.now() : Date.now();
          if (now - start >= 12) break;
        }
        if (done < count) {
          setTimeout(runChunk, 0);
        } else {
          resolve(records);
        }
      };
      runChunk();
    });
  }

  _mutateWeights(arr, rate, sigma) {
    for (let i = 0; i < arr.length; i++) {
      if (this.rng.next() < rate) {
        arr[i] += this.rng.normal(0, sigma);
      }
    }
  }

  /**
   * Convenience getter for the active leader policy & state.
   */
  getLeader() {
    const idx = Math.max(0, Math.min(this.populationSize - 1, this.currentLeaderIndex));
    return {
      index: idx,
      policy: this.policies[idx],
      state: this.states[idx],
      fitness: this.fitness[idx],
    };
  }
}
