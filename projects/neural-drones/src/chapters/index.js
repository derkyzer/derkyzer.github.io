/**
 * Complete 9-chapter curriculum registry.
 */

import ch01 from "./ch01_physics.js";
import ch02 from "./ch02_brain.js";
import ch03 from "./ch03_evolution.js";
import ch04 from "./ch04_sim_gap.js";
import ch05 from "./ch05_sabotage.js";
import ch06 from "./ch06_limits.js";
import ch07 from "./ch07_noise.js";
import ch08 from "./ch08_precision.js";
import ch09 from "./ch09_pruning.js";

/** @type {import("../contracts.js").ChapterSpec[]} */
export const CHAPTERS = [ch01, ch02, ch03, ch04, ch05, ch06, ch07, ch08, ch09];

/**
 * Look up a chapter by its ID (e.g. "ch01" .. "ch09").
 * Falls back to Chapter 1 if an unknown ID is supplied.
 * @param {string} id
 * @returns {import("../contracts.js").ChapterSpec}
 */
export function getChapterById(id) {
  return CHAPTERS.find((c) => c.id === id) || CHAPTERS[0];
}
