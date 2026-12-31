/**
 * Pre-evolved, verified 6 -> 12 -> 2 (110-parameter) Champion weights.
 *
 * Verified headless benchmarks (16 randomized Realistic Sim episodes, 420 frames):
 *   CHAMPION_WEIGHTS (Realistic Sim trained, 120 gens, seed 20260401):
 *     - FP32 clean (440 B): 741.18 avg score, 0/16 crashes, 0.02 m final error
 *     - INT8 clean (110 B): 732.98 avg score, 0/16 crashes, 0.09 m final error
 *     - INT4 clean  (55 B): 685.85 avg score, 1/16 crashes, 0.38 m final error (visible jitter)
 *     - INT8 prune 30%:     695.28 avg score, 1/16 crashes, 0.46 m final error
 *     - INT8 prune 50%:     144.30 avg score, 16/16 crashes (over-pruning boundary demo)
 *     - FP32 imuNoise 0.6:  556.47 avg score, 1/16 crashes, 22x higher thruster jerk
 *
 *   STERILE_CHAMPION_WEIGHTS (Sterile Sim trained, 40 gens, seed 424242):
 *     - Sterile Sim:   816.52 score, 0/1 crashes, 0.12 m final error
 *     - Realistic Sim: 242.50 score, 16/16 crashes (dramatic Chapter 4 Sim-to-Real gap)
 *
 * Flat layout: [W1 (72), b1 (12), W2 (24), b2 (2)].
 */

import { MLPPolicy } from "./mlp.js";

export const CHAMPION_HIDDEN_SIZE = 12;

export const CHAMPION_WEIGHTS = Object.freeze([
  // W1 (12 x 6 = 72)
  1.138778, 0.651862, 1.008858, 1.16784, 0.615561, -1.102544,
  -0.922189, -1.085897, 0.268994, -1.31649, -0.83508, 1.76719,
  -1.247175, -0.209196, 1.229646, -1.023805, 0.809555, 1.446323,
  0.329146, -1.755885, 1.564377, 0.393903, 0.772239, 0.395404,
  1.233681, -0.35608, 2.255994, 1.171766, -0.233643, 0.236833,
  -0.133826, 1.545017, -0.458017, 0.674852, -1.375021, -1.558398,
  -1.021434, 1.731598, 0.003079, -0.76003, -0.743374, -0.882206,
  -0.834934, -1.02146, -0.883837, 1.556768, -0.528856, -1.581606,
  -0.077024, -0.025448, 0.45651, -0.857579, 0.004614, 0.067447,
  -1.672028, -0.197388, 0.338304, 0.264965, 1.061567, 0.62265,
  -0.217476, 0.981704, -0.303241, -1.160564, 0.300091, 3.214278,
  1.644271, -0.733682, -1.649633, -1.64914, -0.653577, -2.181281,
  // b1 (12)
  -0.328214, -0.689044, -0.027203, -0.560016, -0.275313, 0.194032,
  0.085221, 0.273586, 0.452942, -2.840822, -0.128751, -0.156758,
  // W2 (2 x 12 = 24)
  -0.281573, 0.476256, -1.636, -0.331526, -0.74039, 1.269197,
  0.742207, -0.458928, 0.013667, 0.391849, -0.116629, 1.971544,
  0.31988, -0.948722, 0.45063, 0.952049, -0.149106, -1.040917,
  1.610424, -1.458348, 1.73237, 0.520216, 0.659744, -1.348491,
  // b2 (2)
  0.923222, 0.736838,
]);

export const STERILE_CHAMPION_WEIGHTS = Object.freeze([
  // W1 (12 x 6 = 72)
  -0.81212, 0.548365, -0.499558, -1.256665, 0.090526, 0.6781,
  0.050997, 0.816335, 0.681334, -0.230192, -0.622772, -2.407445,
  -0.24176, -0.468496, 0.775671, 0.415362, 0.510635, 0.848686,
  -0.252149, -1.853933, 0.414276, 0.91316, -0.50291, 0.045007,
  0.921881, 0.726106, 0.775266, -1.034377, 1.082067, 0.140038,
  -0.697004, 0.184731, 0.584776, -0.60129, -0.864052, 1.294975,
  -0.866641, 0.621867, -0.409875, 0.319904, -0.853714, 0.613864,
  0.656613, -1.540371, 0.988027, 0.157184, -0.737836, -0.223278,
  -0.991635, -0.732033, 0.066727, 0.003188, 0.679022, -0.535945,
  -0.328236, 0.881525, -0.297936, 0.89658, -1.063695, 0.187836,
  0.116442, -0.665969, 0.181844, 0.164368, -0.071518, -0.969489,
  0.068782, 0.62904, -0.512958, -1.374558, -0.951983, 0.125906,
  // b1 (12)
  -0.367296, -0.010994, 1.057379, 0.596738, 0.648368, -0.770231,
  0.791271, 0.469385, -0.791742, 0.678222, -1.133707, -0.689814,
  // W2 (2 x 12 = 24)
  0.101233, -0.243051, -0.166435, 0.827954, -0.220316, -0.222019,
  -0.497781, -1.270818, -0.203309, 0.505315, -0.581259, 0.778227,
  0.898676, -0.247386, -0.213733, -0.952178, -0.259656, -0.652704,
  1.429216, -0.908403, -0.800633, -0.80912, 0.15591, -1.227016,
  // b2 (2)
  0.782842, 0.151659,
]);

export const CHAMPION_META = Object.freeze({
  hiddenSize: CHAMPION_HIDDEN_SIZE,
  totalParams: 110,
  seed: 20260401,
  trainedGenerations: 120,
  profile: "realistic",
  fp32Score: 741.18,
  int8Score: 732.98,
  int4Score: 685.85,
});

/**
 * Sanity-checked loader returning a fresh MLPPolicy loaded with Realistic Champion weights.
 * @returns {MLPPolicy}
 */
export function loadChampionPolicy() {
  if (CHAMPION_WEIGHTS.length !== 110) {
    throw new Error(`Invalid CHAMPION_WEIGHTS length: ${CHAMPION_WEIGHTS.length}`);
  }
  return new MLPPolicy(CHAMPION_HIDDEN_SIZE, CHAMPION_WEIGHTS);
}

/**
 * Loader returning a fresh MLPPolicy trained strictly in Sterile Sim (Chapter 4).
 * @returns {MLPPolicy}
 */
export function loadSterileChampionPolicy() {
  if (STERILE_CHAMPION_WEIGHTS.length !== 110) {
    throw new Error(`Invalid STERILE_CHAMPION_WEIGHTS length: ${STERILE_CHAMPION_WEIGHTS.length}`);
  }
  return new MLPPolicy(CHAMPION_HIDDEN_SIZE, STERILE_CHAMPION_WEIGHTS);
}
