import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch04",
  index: 4,
  title: "Good Sim vs. Bad Sim",
  subtitle: "Motor Spool Lag, Drag & The Sim-to-Real Gap",
  defaultMobileTab: "world",
  visibleControls: [CONTROL_IDS.SIM_PROFILE, CONTROL_IDS.DEPLOY_REALISTIC, CONTROL_IDS.LOAD_CHAMPION],
  defaultOverlays: ["lag", "drag", "sim_gap", "vectors"],
  simPreset: {
    mode: "single_policy",
    profile: "sterile",
    precision: "fp32",
    pruneRatio: 0,
    imuNoise: 0,
    crosswind: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>In a textbook "Sterile Sim," commands become thrust on the very same frame, air offers zero friction, and the drone spawns in the exact same spot every single time. A brain evolved inside that clean fantasy world looks brilliant—our Sterile Champion scores <strong>816.5</strong> with zero crashes and hugs the center ring.</p>
    <p>Real hardware is far messier. Motors suffer <span class="term" data-highlight="lag">Thruster Lag</span>: a requested spike in power spools up gradually (α = 0.18 per tick) instead of jumping instantaneously. Meanwhile, subtle <span class="term" data-highlight="drag">Air Drag &amp; Damping</span> pushes back against linear speed and spinning motion, while random spawn tilts and shifting waypoints force genuine balance instead of memorized timing.</p>
    <p>Watch what happens the moment that Sterile Champion meets reality. This brittle failure is the <span class="term" data-highlight="sim_gap">Sim-to-Real Gap</span>: timing tuned for instant motors arrives late against spool lag, turning gentle corrections into wild oscillations. In our benchmark, the 816.5-point Sterile policy collapses to <strong>242.5</strong> and crashes <strong>16 out of 16</strong> flights inside Realistic Sim.</p>
  `,
  tryThisPrompt: "Load the Sterile Champ inside Sterile Sim, then press Deploy to Realistic to watch lag break its timing.",
};
