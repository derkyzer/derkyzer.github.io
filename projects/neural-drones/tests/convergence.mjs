/**
 * Headless Node verification: verifies deterministic 6 -> 12 -> 2 neuroevolution
 * improves fitness significantly within 25 generations in Realistic Sim and that
 * the pre-evolved Champion hovers stably in Realistic Sim.
 *
 * Run: node tests/convergence.mjs
 */

import assert from "node:assert/strict";
import { DEFAULT_SIM_CONFIG } from "../src/contracts.js";
import { CHAMPION_WEIGHTS, STERILE_CHAMPION_WEIGHTS, loadChampionPolicy } from "../src/engine/champion.js";
import { EvolutionManager } from "../src/engine/evolution.js";
import { createDroneState, fillSensors, resetDroneState, stepDrone } from "../src/engine/physics.js";
import { createPRNG } from "../src/engine/prng.js";

console.log("[convergence] Testing deterministic evolution (25 gens, H=12, Realistic Sim)...");
const evo = new EvolutionManager({ seed: 20260401, hiddenSize: 12, populationSize: 40 });
const simCfg = { ...DEFAULT_SIM_CONFIG, mode: "swarm" };

const records = [];
for (let g = 0; g < 25; g++) {
  records.push(evo.runGenerationSync(simCfg, { precision: "fp32", pruneRatio: 0 }));
}

const gen1Best = records[0].best;
const gen25Best = records[records.length - 1].best;
const first5AvgBest = records.slice(0, 5).reduce((sum, r) => sum + r.best, 0) / 5;
const last5AvgBest = records.slice(-5).reduce((sum, r) => sum + r.best, 0) / 5;
const bestEver = evo.bestEverFitness;
console.log(
  `  Gen 1 best=${gen1Best.toFixed(2)}  Gen 25 best=${gen25Best.toFixed(2)}  avg=${records[24].avg.toFixed(2)}`
);
console.log(
  `  first5AvgBest=${first5AvgBest.toFixed(2)}  last5AvgBest=${last5AvgBest.toFixed(2)}  bestEver=${bestEver.toFixed(2)}`
);
assert.ok(
  bestEver > gen1Best + 200,
  `Expected bestEver improvement over 25 gens (${gen1Best} -> ${bestEver})`
);
assert.ok(
  last5AvgBest > first5AvgBest + 200,
  `Expected windowed best avg improvement over 25 gens (${first5AvgBest} -> ${last5AvgBest})`
);

console.log("[convergence] Testing pre-evolved Champion stability (FP32 / INT8 / INT4)...");
const champ = loadChampionPolicy();
assert.equal(CHAMPION_WEIGHTS.length, 110);
assert.equal(STERILE_CHAMPION_WEIGHTS.length, 110);

function evalChampion(precision) {
  const rng = createPRNG(777);
  const state = createDroneState();
  const sensors = new Float32Array(6);
  champ.prepareEffectiveWeights({ precision, pruneRatio: 0 });
  let crashes = 0;
  let distSum = 0;
  for (let ep = 0; ep < 10; ep++) {
    resetDroneState(state, rng.range(-0.6, 0.6), rng.range(-0.4, 0.4), rng.range(-0.3, 0.3));
    const target = { x: rng.range(-1.8, 1.8), y: rng.range(-1.2, 1.2) };
    for (let f = 0; f < 420 && state.alive; f++) {
      fillSensors(state, target, sensors, 0, null);
      const out = champ.forward(sensors, null, true);
      stepDrone(state, out[0], out[1], DEFAULT_SIM_CONFIG, f, 0, null);
    }
    if (!state.alive) crashes++;
    distSum += Math.hypot(target.x - state.x, target.y - state.y);
  }
  return { crashes, avgDist: distSum / 10 };
}

const fp32 = evalChampion("fp32");
const int8 = evalChampion("int8");
const int4 = evalChampion("int4");
console.log(`  FP32: crashes=${fp32.crashes}/10 avgDist=${fp32.avgDist.toFixed(2)}m`);
console.log(`  INT8: crashes=${int8.crashes}/10 avgDist=${int8.avgDist.toFixed(2)}m`);
console.log(`  INT4: crashes=${int4.crashes}/10 avgDist=${int4.avgDist.toFixed(2)}m`);

assert.equal(fp32.crashes, 0, "FP32 Champion must not crash on validation hover tests");
assert.equal(int8.crashes, 0, "INT8 Champion must not crash on validation hover tests");
assert.ok(fp32.avgDist < 0.35, `Expected FP32 hover dist < 0.35m, got ${fp32.avgDist}`);

console.log("[convergence] PASS");
