import { CONTROL_IDS } from "../contracts.js";

/** @type {import("../contracts.js").ChapterSpec} */
export default {
  id: "ch02",
  index: 2,
  title: "Anatomy of a Tiny Brain",
  subtitle: "6 → 12 → 2 Policy · 110 Parameters",
  defaultMobileTab: "brain",
  visibleControls: [CONTROL_IDS.WEIGHT_OVERRIDE, CONTROL_IDS.LOAD_CHAMPION],
  defaultOverlays: ["weights", "biases", "activations", "sin_theta_edge"],
  simPreset: {
    mode: "single_policy",
    profile: "realistic",
    precision: "fp32",
    pruneRatio: 0,
    imuNoise: 0,
    crosswind: 0,
    killLeftThruster: false,
    linkDropRate: 0,
  },
  htmlBody: `
    <p>The pilot hovering cleanly right now is not running a flight manual or a physics solver. It is a tiny <strong>6 → 12 → 2</strong> neural network holding just <span class="term" data-highlight="params">110 numbers (Parameters)</span>. Six sensor values enter on the left: offset (Δx, Δy), speed (vx, vy), tilt sin(θ), and spin ω.</p>
    <p>Those signals travel across lime-green (positive) and magenta (negative) <span class="term" data-highlight="weights">Connection Multipliers (Weights)</span>, where each hidden neuron adds its own resting <span class="term" data-highlight="biases">Offset (Bias)</span> and passes the result through a smooth curve. The glowing brightness of every circle shows its live <span class="term" data-highlight="activations">Signal Strength (Activations)</span> updating sixty times per second.</p>
    <p>Two output neurons at the far right turn all that mixing into left and right nozzle commands. Even one link matters: the highlighted <span class="term" data-highlight="sin_theta_edge">Tilt-to-Left-Thruster Edge</span> passes tilt through hidden unit 5 straight into the left motor (W1 = −1.375, W2 = +1.269). Flip its sign and the drone stops catching itself and actively drives every wobble into a crash.</p>
  `,
  tryThisPrompt: "Drag the Tilt → tL weight slider toward +2.0 to break the self-righting reflex, then hit Reset Override or Load Champion.",
};
