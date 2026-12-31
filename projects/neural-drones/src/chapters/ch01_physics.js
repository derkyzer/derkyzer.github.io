import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch01",
  index: 1,
  title: "Fly It Yourself",
  subtitle: "3DOF Rigid-Body Physics · Manual Hover",
  defaultMobileTab: "world",
  visibleControls: [CONTROL_IDS.MANUAL_HINTS, CONTROL_IDS.RESET_SIM],
  defaultOverlays: ["vectors", "theta_arc", "omega", "delta_xy"],
  simPreset: {
    mode: "manual",
    profile: "realistic",
    precision: "fp32",
    pruneRatio: 0,
    imuNoise: 0,
    crosswind: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>Before we hand the controls to a neural network, try hovering this drone yourself. Hold <strong>A</strong> or <strong>D</strong> (or tap the thumb pads on mobile) to fire the left and right nozzles. Notice how fast things go sideways: gravity pulls you straight down, while every push from <span class="term" data-highlight="thrust">Thrust</span> only aims along the body axis.</p>
    <p>Firing one side harder than the other creates <span class="term" data-highlight="torque">Torque</span>, twisting the airframe because each nozzle sits out on a 0.6 m lever arm. You cannot simply shove the drone left. First you have to tip left, let part of your upward push aim sideways, then counter-fire before you flip upside down.</p>
    <p>Only after fighting that wobble do engineers bother naming the numbers underneath it: <span class="term" data-highlight="theta">Tilt (θ)</span> measures your angle from straight up, <span class="term" data-highlight="omega">Spin Speed (ω)</span> tracks how fast you are rotating, and <span class="term" data-highlight="delta_xy">Target Offset (Δx, Δy)</span> measures how far you still sit from the dashed waypoint. Together with velocity, those six numbers describe the entire flight problem.</p>
  `,
  tryThisPrompt: "Tap alternating pulses of A and D to keep the drone upright inside the dashed waypoint ring for 3 seconds.",
};
