import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch03",
  index: 3,
  title: "Evolution & The Opaque Drone",
  subtitle: "40-Drone Neuroevolution · Elitism & Selection",
  defaultMobileTab: "world",
  visibleControls: [CONTROL_IDS.EVOLVE_NEXT, CONTROL_IDS.EVOLVE_FF15, CONTROL_IDS.LEADER_MODE],
  defaultOverlays: ["leader", "elites", "fitness"],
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
    <p>How do we discover 110 useful numbers without calculus or back-propagation? We breed them. Every <span class="term" data-highlight="generation">Round (Generation)</span> launches 40 drones simultaneously with slightly different brains. Thirty-nine fly as translucent ghosts so you can watch the whole population experiment at once without turning the screen into visual soup.</p>
    <p>One high-contrast <span class="term" data-highlight="leader">Opaque Leader</span> cuts cleanly through the cloud. Switch between <em>Live Best</em> (whoever holds the highest score right now) and <em>Pinned Champion</em> (the top carryover brain from the previous round) to inspect either active discovery or proven, repeatable consistency.</p>
    <p>When a round ends, every flight receives a <span class="term" data-highlight="fitness">Score (Fitness)</span> rewarding upright posture and closeness to the waypoint while subtracting spin, fuel burn, and a −50 crash penalty. The top six <span class="term" data-highlight="elites">Survivors (Elites)</span>—15% of the swarm—advance untouched into the next round. The remaining 34 slots are cloned from those elites and nudged with small random changes to test fresh reflexes over time.</p>
  `,
  tryThisPrompt: "Switch Leader Mode between Live Best and Pinned Champ, then press +15 Gens to watch fitness climb.",
};
