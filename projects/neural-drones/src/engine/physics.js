/**
 * 2D (3DOF) planar thruster drone rigid-body physics.
 *
 * Coordinate convention:
 *   +x right, +y up, theta = 0 upright, +theta tilts RIGHT (clockwise on screen).
 *   Left thruster sits at -leverArm; firing it pushes left side up -> +omega / +theta.
 *   Right thruster sits at +leverArm; firing it pushes right side up -> -omega / -theta.
 *
 * Zero per-frame allocation in stepDrone / fillSensors.
 */

import { PHYSICS_CONSTANTS, SIM_PROFILES } from "../contracts.js";

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/**
 * Allocate a fresh reusable drone state object.
 * @returns {Object}
 */
export function createDroneState() {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    theta: 0,
    omega: 0,
    tL: 0,
    tR: 0,
    tLCmd: 0,
    tRCmd: 0,
    alive: true,
    crashed: false,
    lastHoldL: 0,
    lastHoldR: 0,
    lastWindAccel: 0,
    lastDropActive: false,
  };
}

/**
 * Reset a drone state in place.
 * @param {Object} state
 * @param {number} [x=0]
 * @param {number} [y=0]
 * @param {number} [theta=0]
 */
export function resetDroneState(state, x = 0, y = 0, theta = 0) {
  state.x = x;
  state.y = y;
  state.vx = 0;
  state.vy = 0;
  state.theta = theta;
  state.omega = 0;
  const hover = PHYSICS_CONSTANTS.gravity / (2 * PHYSICS_CONSTANTS.maxThrust);
  state.tL = hover;
  state.tR = hover;
  state.tLCmd = hover;
  state.tRCmd = hover;
  state.alive = true;
  state.crashed = false;
  state.lastHoldL = hover;
  state.lastHoldR = hover;
  state.lastWindAccel = 0;
  state.lastDropActive = false;
}

/**
 * Apply a named fidelity profile ("sterile" | "realistic") onto a config object.
 * @param {Object} config
 * @param {"sterile"|"realistic"} profileId
 * @returns {Object}
 */
export function applySimProfile(config, profileId) {
  const p = SIM_PROFILES[profileId] || SIM_PROFILES.realistic;
  return {
    ...config,
    profile: p.id,
    linearDrag: p.linearDrag,
    angularDamping: p.angularDamping,
    spoolAlpha: p.spoolAlpha,
    randomSpawn: p.randomSpawn,
    randomTarget: p.randomTarget,
  };
}

/**
 * Sample deterministic crosswind horizontal acceleration for the current frame.
 * @param {number} frame
 * @param {number} strength   0.0 - 1.0
 * @param {number} windPhase  per-episode random phase offset
 * @returns {number}
 */
export function computeCrosswindAccel(frame, strength, windPhase = 0) {
  if (strength <= 0) return 0;
  const t = frame * PHYSICS_CONSTANTS.dt;
  const gust = 0.65 + 0.35 * Math.sin(t * 1.45 + windPhase) + 0.18 * Math.cos(t * 3.1 + windPhase * 0.7);
  return strength * PHYSICS_CONSTANTS.crosswindMaxAccel * gust;
}

/**
 * Write normalized 6-input sensor vector into `out` (zero allocations).
 * Order: [dx, dy, vxNorm, vyNorm, sinTheta, omegaNorm].
 *
 * @param {Object} state
 * @param {{x:number, y:number}} target
 * @param {Float32Array} out
 * @param {number} [noiseStrength=0] 0.0 - 1.0
 * @param {import("./prng.js").PRNG | null} [rng=null]
 * @returns {Float32Array}
 */
export function fillSensors(state, target, out, noiseStrength = 0, rng = null) {
  const ws = PHYSICS_CONSTANTS.worldScale;
  let dx = clamp((target.x - state.x) / ws, -1, 1);
  let dy = clamp((target.y - state.y) / ws, -1, 1);
  let vxNorm = clamp(state.vx / 10, -1, 1);
  let vyNorm = clamp(state.vy / 10, -1, 1);
  let sinTheta = Math.sin(state.theta);
  let omegaNorm = clamp(state.omega / 6, -1, 1);

  if (noiseStrength > 0 && rng) {
    const sigma = noiseStrength * PHYSICS_CONSTANTS.imuNoiseScale;
    dx = clamp(dx + rng.normal(0, sigma * 0.45), -1, 1);
    dy = clamp(dy + rng.normal(0, sigma * 0.45), -1, 1);
    vxNorm = clamp(vxNorm + rng.normal(0, sigma * 0.55), -1, 1);
    vyNorm = clamp(vyNorm + rng.normal(0, sigma * 0.55), -1, 1);
    sinTheta = clamp(sinTheta + rng.normal(0, sigma * 0.65), -1, 1);
    omegaNorm = clamp(omegaNorm + rng.normal(0, sigma * 0.75), -1, 1);
  }

  out[0] = dx;
  out[1] = dy;
  out[2] = vxNorm;
  out[3] = vyNorm;
  out[4] = sinTheta;
  out[5] = omegaNorm;
  return out;
}

/**
 * Advance one drone by a single fixed physics timestep (`dt = 1/60`).
 * Mutates `state` in place (zero allocations).
 *
 * @param {Object} state
 * @param {number} cmdL   desired left throttle [0, 1]
 * @param {number} cmdR   desired right throttle [0, 1]
 * @param {Object} simConfig
 * @param {number} frame
 * @param {number} windPhase
 * @param {import("./prng.js").PRNG | null} [rng=null]
 */
export function stepDrone(state, cmdL, cmdR, simConfig, frame = 0, windPhase = 0, rng = null) {
  if (!state.alive) return;

  const { dt, gravity, maxThrust, leverArm, inertia, arenaHalfW, arenaHalfH } = PHYSICS_CONSTANTS;

  // Optional RF telemetry packet drop (holds stale command frame)
  const dropRate = simConfig.linkDropRate || 0;
  let heldL = clamp(cmdL, 0, 1);
  let heldR = clamp(cmdR, 0, 1);
  if (dropRate > 0 && rng && rng.next() < dropRate) {
    heldL = state.lastHoldL;
    heldR = state.lastHoldR;
    state.lastDropActive = true;
  } else {
    state.lastHoldL = heldL;
    state.lastHoldR = heldR;
    state.lastDropActive = false;
  }

  state.tLCmd = heldL;
  state.tRCmd = heldR;

  // First-order thruster spool lag (alpha = 1.0 is instant in Sterile Sim)
  const alpha = simConfig.spoolAlpha !== undefined ? simConfig.spoolAlpha : 0.18;
  state.tL += alpha * (heldL - state.tL);
  state.tR += alpha * (heldR - state.tR);

  // Fault injection: dead or degraded left thruster
  const leftScale = simConfig.killLeftThruster
    ? 0.0
    : simConfig.leftThrusterScale !== undefined
      ? simConfig.leftThrusterScale
      : 1.0;

  const effL = state.tL * leftScale;
  const effR = state.tR;

  const totalThrust = (effL + effR) * maxThrust;
  const torque = (effL - effR) * maxThrust * leverArm;

  const windAccel = computeCrosswindAccel(frame, simConfig.crosswind || 0, windPhase);
  state.lastWindAccel = windAccel;

  const drag = simConfig.linearDrag || 0;
  const angDamp = simConfig.angularDamping || 0;

  const ax = totalThrust * Math.sin(state.theta) + windAccel - drag * state.vx;
  const ay = totalThrust * Math.cos(state.theta) - gravity - drag * state.vy;
  const alphaAng = torque / inertia - angDamp * state.omega;

  // Semi-implicit Euler integration (stable and deterministic at 60 Hz)
  state.vx += ax * dt;
  state.vy += ay * dt;
  state.omega += alphaAng * dt;

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.theta += state.omega * dt;

  // Wrap theta to [-PI, PI] for clean angle readouts
  if (state.theta > Math.PI) state.theta -= 2 * Math.PI;
  if (state.theta < -Math.PI) state.theta += 2 * Math.PI;

  // Arena boundary collision check
  if (Math.abs(state.x) > arenaHalfW || Math.abs(state.y) > arenaHalfH) {
    state.x = clamp(state.x, -arenaHalfW, arenaHalfW);
    state.y = clamp(state.y, -arenaHalfH, arenaHalfH);
    state.alive = false;
    state.crashed = true;
  }
}

/**
 * Sample an initial spawn pose & target according to simulation config.
 *
 * @param {Object} simConfig
 * @param {import("./prng.js").PRNG} rng
 * @param {{lockOrigin?: boolean}} [opts]
 * @returns {{x:number, y:number, theta:number, targetX:number, targetY:number, windPhase:number}}
 */
export function sampleEpisodeConditions(simConfig, rng, opts = {}) {
  const locked = Boolean(opts.lockOrigin);
  const randSpawn = !locked && Boolean(simConfig.randomSpawn);
  const randTarget = !locked && Boolean(simConfig.randomTarget);

  return {
    x: randSpawn ? rng.range(-PHYSICS_CONSTANTS.maxSpawnOffset, PHYSICS_CONSTANTS.maxSpawnOffset) : 0,
    y: randSpawn ? rng.range(-PHYSICS_CONSTANTS.maxSpawnOffset * 0.7, PHYSICS_CONSTANTS.maxSpawnOffset * 0.7) : 0,
    theta: randSpawn ? rng.range(-PHYSICS_CONSTANTS.maxSpawnTheta, PHYSICS_CONSTANTS.maxSpawnTheta) : 0,
    targetX: randTarget ? rng.range(-PHYSICS_CONSTANTS.maxTargetX, PHYSICS_CONSTANTS.maxTargetX) : 0,
    targetY: randTarget ? rng.range(-PHYSICS_CONSTANTS.maxTargetY * 0.65, PHYSICS_CONSTANTS.maxTargetY * 0.65) : 0,
    windPhase: rng.range(0, Math.PI * 2),
  };
}
