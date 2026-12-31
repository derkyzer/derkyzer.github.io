import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch05",
  index: 5,
  title: "Sabotage Your Own Training",
  subtitle: "Failure Modes · Sabotage Lab",
  defaultMobileTab: "world",
  visibleControls: [CONTROL_IDS.SABOTAGE_CARDS, CONTROL_IDS.EVOLVE_FF15, CONTROL_IDS.RESET_SIM],
  defaultOverlays: ["reward_hack", "mutation", "overfit", "fitness"],
  simPreset: {
    mode: "swarm",
    profile: "realistic",
    sabotage: "none",
    precision: "fp32",
    pruneRatio: 0,
    imuNoise: 0,
    crosswind: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>Evolution is relentlessly honest: it optimizes whatever score and search rules you actually wrote, not the tidy hover behavior you pictured in your head. Pick any card below to deliberately break the training loop and watch the swarm uncover a classic engineering failure mode in real time.</p>
    <p>With <strong>Reward Hack</strong>, zeroing upright and spin penalties causes <span class="term" data-highlight="reward_hack">Reward Hacking</span>: drones discover ugly flips or wild dives near the ring that still rack up cheap proximity points. With <strong>100% Mutation</strong>, zero elites survive and massive <span class="term" data-highlight="mutation">Mutation</span> noise erases every promising brain before its useful reflexes can spread through the swarm.</p>
    <p><strong>0.5% Mutation</strong> swings to the opposite extreme, trapping the population in a <span class="term" data-highlight="local_opt">Local Optimum</span>—taking steps far too timid to climb off a mediocre plateau. Finally, <strong>Lock Target</strong> triggers <span class="term" data-highlight="overfit">Overfitting</span>: memorizing one fixed spawn and center waypoint looks impressive on the fitness chart, right until you drag the dashed ring sideways and watch it crash.</p>
  `,
  tryThisPrompt: "Trigger Lock Target, run +15 Gens, then drag the dashed waypoint to the corner to expose overfitting.",
};
