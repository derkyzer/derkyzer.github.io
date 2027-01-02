/**
 * Application bootstrap: wires frozen engine, chapter router, highlight bus,
 * renderers, controls tray, sparkline, C99 export, keyboard/touch flight,
 * pointer-capture waypoint dragging, and the 60 Hz RAF loop.
 */

import {
  DEFAULT_SIM_CONFIG,
  EVOLUTION_DEFAULTS,
  PHYSICS_CONSTANTS,
  SABOTAGE_PRESETS,
} from "./contracts.js";
import { CHAPTERS } from "./chapters/index.js";
import {
  CHAMPION_WEIGHTS,
  STERILE_CHAMPION_WEIGHTS,
  loadChampionPolicy,
  loadSterileChampionPolicy,
} from "./engine/champion.js";
import {
  EvolutionManager,
  accumulateFitness,
  createFitnessBreakdown,
  resetFitnessBreakdown,
} from "./engine/evolution.js";
import {
  applySimProfile,
  createDroneState,
  fillSensors,
  resetDroneState,
  stepDrone,
} from "./engine/physics.js";
import { createPRNG } from "./engine/prng.js";
import { downloadCHeader } from "./export/cHeader.js";
import { createBrainRenderer } from "./render/brainCanvas.js";
import { createQuantRuler } from "./render/quantRuler.js";
import { createWorldRenderer } from "./render/worldCanvas.js";
import { createControlsTray } from "./ui/controls.js";
import { createShell } from "./ui/shell.js";
import { createSparkline } from "./ui/sparkline.js";
import { createTermLinks } from "./ui/termLinks.js";

// --- Core Runtime State ---
let simConfig = { ...DEFAULT_SIM_CONFIG };
/** @type {import("./contracts.js").QuantConfig} */
let quantConfig = { precision: "fp32", pruneRatio: 0.0, weightOverride: null };

const simRng = createPRNG(EVOLUTION_DEFAULTS.defaultSeed);
const evo = new EvolutionManager({ seed: EVOLUTION_DEFAULTS.defaultSeed, hiddenSize: 12 });
evo.seedFromChampion(CHAMPION_WEIGHTS, 12, 0.16);

let singlePolicy = loadChampionPolicy();
const singleState = createDroneState();
const singleFitness = createFitnessBreakdown();
const sensorBuf = new Float32Array(6);

const target = { x: 0, y: 0 };
let singleFrame = 0;
let windPhase = 0;
let fastForwarding = false;
let usingSterileChampion = false;
let activeOverlays = [];
let activeHighlight = null;

// Zero-GC swarm ranking buffers for live top-K elites
let rankOrder = new Int16Array(evo.populationSize);
let eliteMask = new Uint8Array(evo.populationSize);

function updateSwarmRanks() {
  const n = evo.populationSize;
  if (rankOrder.length !== n) {
    rankOrder = new Int16Array(n);
    eliteMask = new Uint8Array(n);
  }
  for (let i = 0; i < n; i++) {
    rankOrder[i] = i;
    eliteMask[i] = 0;
  }
  const eliteCount = Math.max(0, Math.min(n, evo.evoParams.elitismCount));
  if (evo.leaderMode === "pinned_champion") {
    // Indices 0..eliteCount-1 hold last generation's preserved elites
    for (let i = 0; i < eliteCount; i++) {
      eliteMask[i] = 1;
    }
    return;
  }
  // Stable insertion sort descending by live fitness (zero GC, fast for N=40)
  const fit = evo.fitness;
  for (let i = 1; i < n; i++) {
    const idx = rankOrder[i];
    const score = fit[idx].total;
    let j = i - 1;
    while (j >= 0 && fit[rankOrder[j]].total < score) {
      rankOrder[j + 1] = rankOrder[j];
      j--;
    }
    rankOrder[j + 1] = idx;
  }
  for (let i = 0; i < eliteCount; i++) {
    eliteMask[rankOrder[i]] = 1;
  }
}

// Manual inputs (keyboard + multi-touch thumb pads)
const input = {
  keyLeft: false,
  keyRight: false,
  keyUp: false,
  padLeft: false,
  padRight: false,
};

// Trajectory ring buffer for leader trail (zero GC)
const TRAIL_CAP = 90;
const trailX = new Float32Array(TRAIL_CAP);
const trailY = new Float32Array(TRAIL_CAP);
let trailHead = 0;
let trailCount = 0;

function resetTrail() {
  trailHead = 0;
  trailCount = 0;
}

function pushTrail(x, y) {
  trailX[trailHead] = x;
  trailY[trailHead] = y;
  trailHead = (trailHead + 1) % TRAIL_CAP;
  if (trailCount < TRAIL_CAP) trailCount++;
}

// --- DOM Mounts ---
const worldCanvas = document.getElementById("world-canvas");
const brainCanvas = document.getElementById("brain-canvas");
const quantCanvas = document.getElementById("quant-canvas");
const panelWorld = document.getElementById("panel-world");
const controlsMount = document.getElementById("controls-mount");
const sparklineMount = document.getElementById("sparkline-mount");
const resetBtn = document.getElementById("btn-reset-sim");
const padLeft = document.getElementById("pad-left");
const padRight = document.getElementById("pad-right");

const hudModeBadge = document.getElementById("hud-mode-badge");
const hudSimBadge = document.getElementById("hud-sim-badge");
const hudSabotageBadge = document.getElementById("hud-sabotage-badge");
const telGen = document.getElementById("tel-gen");
const telFit = document.getElementById("tel-fit");
const telRam = document.getElementById("tel-ram");
const brainHLabel = document.getElementById("brain-h-label");
const brainParamsStat = document.getElementById("brain-params-stat");
const precisionStat = document.getElementById("precision-stat");

const worldRenderer = createWorldRenderer(worldCanvas);
const brainRenderer = createBrainRenderer(brainCanvas);
const quantRenderer = createQuantRuler(quantCanvas);
const sparkline = createSparkline(sparklineMount);

function resetSingleEpisode(keepTarget = true) {
  const locked = simConfig.sabotage === "overfitting";
  const spawnX = simConfig.mode === "manual" ? 0 : locked ? 0 : simRng.range(-0.45, 0.45);
  const spawnY = simConfig.mode === "manual" ? -0.2 : locked ? 0 : simRng.range(-0.35, 0.35);
  const spawnTheta = simConfig.mode === "manual" ? 0 : locked ? 0 : simRng.range(-0.22, 0.22);
  resetDroneState(singleState, spawnX, spawnY, spawnTheta);
  resetFitnessBreakdown(singleFitness);
  singleFrame = 0;
  windPhase = simRng.range(0, Math.PI * 2);
  if (!keepTarget) {
    target.x = 0;
    target.y = 0;
  }
  singlePolicy.prepareEffectiveWeights(quantConfig);
  resetTrail();
}

function restartCurrentMode() {
  if (simConfig.mode === "swarm") {
    evo.startEpisode(simConfig, quantConfig);
    if (simConfig.sabotage !== "overfitting") {
      target.x = evo.episodeTarget.x;
      target.y = evo.episodeTarget.y;
    } else {
      target.x = 0;
      target.y = 0;
    }
    resetTrail();
  } else {
    resetSingleEpisode(true);
  }
}

function syncHud() {
  const leaderPolicy = simConfig.mode === "swarm" ? evo.getLeader().policy : singlePolicy;
  const leaderFitness = simConfig.mode === "swarm" ? evo.getLeader().fitness : singleFitness;
  const tel = leaderPolicy.lastTelemetry;

  if (panelWorld) panelWorld.classList.toggle("is-manual", simConfig.mode === "manual");
  if (hudModeBadge) {
    hudModeBadge.textContent =
      simConfig.mode === "manual"
        ? "Manual Flight"
        : simConfig.mode === "swarm"
          ? `Swarm (40) · ${evo.leaderMode === "pinned_champion" ? "Pinned" : "Live Leader"}`
          : "Single Policy";
  }
  if (hudSimBadge) {
    const isSterile = simConfig.profile === "sterile";
    hudSimBadge.textContent = isSterile ? "Sterile Sim" : "Realistic Sim";
    hudSimBadge.classList.toggle("is-sterile", isSterile);
  }
  if (hudSabotageBadge) {
    const sab = SABOTAGE_PRESETS[simConfig.sabotage];
    if (simConfig.sabotage !== "none" && sab) {
      hudSabotageBadge.textContent = `Sabotage: ${sab.label}`;
      hudSabotageBadge.classList.remove("is-hidden");
    } else {
      hudSabotageBadge.classList.add("is-hidden");
    }
  }

  if (telGen) telGen.textContent = String(evo.generation);
  if (telFit) telFit.textContent = leaderFitness.total.toFixed(1);
  if (telRam) telRam.textContent = `${tel.rawBytes} B`;
  if (brainHLabel) brainHLabel.textContent = String(leaderPolicy.hiddenSize);
  if (brainParamsStat) brainParamsStat.textContent = `${leaderPolicy.meta.totalParams} params`;
  if (precisionStat) {
    precisionStat.textContent = `${tel.precision.toUpperCase()} · ${tel.rawBytes} B`;
  }
}

// --- Public Control API passed to Track C controls.js ---
const api = {
  getSimConfig: () => ({ ...simConfig }),
  setSimConfig: (patch, shouldRestart = false) => {
    const prevNoiseTrain = Boolean(simConfig.noiseDuringTrain);
    const prevNoiseTest = Boolean(simConfig.noiseDuringTest);
    const prevImuActive = (simConfig.imuNoise || 0) > 0.01;
    simConfig = { ...simConfig, ...patch };
    if (patch.profile) {
      simConfig = applySimProfile(simConfig, patch.profile);
    }
    if (patch.sabotage) {
      evo.setSabotagePreset(patch.sabotage);
      const sab = SABOTAGE_PRESETS[patch.sabotage];
      if (sab && sparkline.addMarker) {
        sparkline.addMarker(sab.label, patch.sabotage === "none" ? "clean" : "sabotage");
      }
    }
    if (sparkline.addMarker) {
      const nextImuActive = (simConfig.imuNoise || 0) > 0.01;
      if (patch.noiseDuringTrain !== undefined && Boolean(patch.noiseDuringTrain) !== prevNoiseTrain) {
        sparkline.addMarker(
          simConfig.noiseDuringTrain ? "IMU Noise" : "Clean Train",
          simConfig.noiseDuringTrain ? "noise" : "clean"
        );
      } else if (patch.imuNoise !== undefined && nextImuActive !== prevImuActive) {
        sparkline.addMarker(
          nextImuActive ? "IMU Noise" : "Noise Off",
          nextImuActive ? "noise" : "clean"
        );
      } else if (patch.noiseDuringTest !== undefined && Boolean(patch.noiseDuringTest) !== prevNoiseTest) {
        sparkline.addMarker(
          simConfig.noiseDuringTest ? "IMU Noise" : "Noise Off",
          simConfig.noiseDuringTest ? "noise" : "clean"
        );
      }
    }
    if (shouldRestart) restartCurrentMode();
    syncHud();
  },
  getQuantConfig: () => ({ ...quantConfig }),
  setQuantConfig: (patch) => {
    quantConfig = { ...quantConfig, ...patch };
    singlePolicy.prepareEffectiveWeights(quantConfig);
    if (simConfig.mode === "swarm") {
      for (const p of evo.policies) p.prepareEffectiveWeights(quantConfig);
    }
    syncHud();
  },
  setHiddenSize: (h) => {
    evo.reset(h, EVOLUTION_DEFAULTS.defaultSeed);
    sparkline.clear();
    simConfig.mode = "swarm";
    singlePolicy = evo.policies[0].clone();
    restartCurrentMode();
    syncHud();
  },
  setLeaderMode: (mode) => {
    evo.leaderMode = mode;
    syncHud();
  },
  setTarget: (x, y) => {
    target.x = x;
    target.y = y;
  },
  loadChampion: () => {
    singlePolicy = loadChampionPolicy();
    usingSterileChampion = false;
    singlePolicy.prepareEffectiveWeights(quantConfig);
    evo.seedFromChampion(CHAMPION_WEIGHTS, 12, 0.16);
    resetSingleEpisode(true);
    syncHud();
  },
  loadSterileChampion: () => {
    singlePolicy = loadSterileChampionPolicy();
    usingSterileChampion = true;
    singlePolicy.prepareEffectiveWeights(quantConfig);
    evo.seedFromChampion(STERILE_CHAMPION_WEIGHTS, 12, 0.14);
    resetSingleEpisode(true);
    syncHud();
  },
  deployToRealistic: () => {
    // Carry the currently active policy into Realistic Sim and watch lag/drag take effect
    simConfig = applySimProfile({ ...simConfig, mode: "single_policy" }, "realistic");
    if (sparkline.addMarker) sparkline.addMarker("Deploy→Real", "sim");
    resetSingleEpisode(false);
    syncHud();
  },
  resetEpisode: () => restartCurrentMode(),
  resetEvolution: () => {
    evo.reset(evo.hiddenSize, EVOLUTION_DEFAULTS.defaultSeed);
    evo.setSabotagePreset(simConfig.sabotage);
    sparkline.clear();
    restartCurrentMode();
    syncHud();
  },
  nextGeneration: () => {
    if (simConfig.mode !== "swarm") simConfig.mode = "swarm";
    const rec = evo.runGenerationSync(simConfig, quantConfig);
    sparkline.render(evo.history, undefined, activeHighlight);
    restartCurrentMode();
    syncHud();
    return rec;
  },
  fastForward: async (count = 15, onProgress = null) => {
    if (fastForwarding) return;
    fastForwarding = true;
    if (simConfig.mode !== "swarm") simConfig.mode = "swarm";
    try {
      await evo.stepGenerations(
        count,
        simConfig,
        (info) => {
          sparkline.render(evo.history, undefined, activeHighlight);
          if (telGen) telGen.textContent = String(evo.generation);
          if (onProgress) onProgress(info);
        },
        quantConfig
      );
      if (evo.bestEverWeights && evo.bestEverHiddenSize === 12) {
        singlePolicy.setWeights(evo.bestEverWeights);
        usingSterileChampion = false;
        singlePolicy.prepareEffectiveWeights(quantConfig);
      }
      restartCurrentMode();
      syncHud();
    } finally {
      fastForwarding = false;
    }
  },
  exportCHeader: () => {
    const isSwarm = simConfig.mode === "swarm";
    const leader = isSwarm ? evo.getLeader() : null;
    const active = isSwarm ? leader.policy : singlePolicy;
    const fitness = isSwarm ? leader.fitness : singleFitness;
    const label = isSwarm
      ? `Gen ${evo.generation} ${evo.leaderMode === "pinned_champion" ? "Pinned #1" : "Live Leader"}`
      : simConfig.profile === "sterile"
        ? "Sterile Policy"
        : "Realistic Policy";
    const meta = {
      label,
      score: Number.isFinite(fitness.total) ? fitness.total.toFixed(2) : "0.00",
      seed: evo.seed,
      timestamp: new Date().toISOString(),
    };
    downloadCHeader(active, quantConfig, "model_weights.h", meta);
  },
  getEvolution: () => evo,
  isFastForwarding: () => fastForwarding,
};

const controlsTray = createControlsTray(controlsMount, api);

let shell = null;
shell = createShell({
  chapters: CHAPTERS,
  onChapterChange: (chapter) => {
    activeOverlays = chapter.defaultOverlays || [];
    const preset = chapter.simPreset || {};
    if (preset.profile) {
      simConfig = applySimProfile(simConfig, preset.profile);
    }
    if (preset.mode) simConfig.mode = preset.mode;
    if (preset.sabotage !== undefined) {
      simConfig.sabotage = preset.sabotage;
      evo.setSabotagePreset(preset.sabotage);
    } else {
      simConfig.sabotage = "none";
      evo.setSabotagePreset("none");
    }
    if (preset.crosswind !== undefined) simConfig.crosswind = preset.crosswind;
    if (preset.imuNoise !== undefined) simConfig.imuNoise = preset.imuNoise;
    simConfig.noiseDuringTrain =
      preset.noiseDuringTrain !== undefined ? Boolean(preset.noiseDuringTrain) : false;
    if (preset.killLeftThruster !== undefined) simConfig.killLeftThruster = preset.killLeftThruster;
    if (preset.linkDropRate !== undefined) simConfig.linkDropRate = preset.linkDropRate;
    if (preset.precision !== undefined) quantConfig.precision = preset.precision;
    if (preset.pruneRatio !== undefined) quantConfig.pruneRatio = preset.pruneRatio;
    quantConfig.weightOverride = preset.weightOverride !== undefined ? preset.weightOverride : null;

    if (chapter.id === "ch04") {
      singlePolicy = loadSterileChampionPolicy();
      usingSterileChampion = true;
      target.x = 0;
      target.y = 0;
    } else if (usingSterileChampion) {
      singlePolicy = loadChampionPolicy();
      usingSterileChampion = false;
    }

    controlsTray.setChapter(chapter, shell ? shell.isSandboxMode() : false);
    restartCurrentMode();
    resizeAll();
    syncHud();
  },
  onSandboxChange: (sandboxActive) => {
    const activeChapter = shell ? shell.getActiveChapter() : CHAPTERS[0];
    controlsTray.setChapter(activeChapter, sandboxActive);
    resizeAll();
    syncHud();
  },
  onTabChange: () => {
    resizeAll();
  },
});

const termLinks = createTermLinks((token) => {
  activeHighlight = token;
  sparkline.render(evo.history, undefined, activeHighlight);
});

// Expose lightweight debug handle for automated inspection (no side effects)
window.__DRONE_APP__ = { api, shell, termLinks, evo };

// --- Waypoint Dragging (PointerEvents + touch-action: none on canvas) ---
let draggingTarget = false;
worldCanvas.addEventListener("pointerdown", (e) => {
  if (simConfig.mode === "manual") return;
  if (worldRenderer.hitTestTarget(e.clientX, e.clientY, target)) {
    draggingTarget = true;
    worldCanvas.setPointerCapture(e.pointerId);
    const w = worldRenderer.getTargetWorldCoords(e.clientX, e.clientY);
    target.x = w.x;
    target.y = w.y;
    if (simConfig.mode === "swarm") {
      evo.episodeTarget.x = w.x;
      evo.episodeTarget.y = w.y;
    }
  }
});

worldCanvas.addEventListener("pointermove", (e) => {
  if (!draggingTarget) return;
  const w = worldRenderer.getTargetWorldCoords(e.clientX, e.clientY);
  target.x = w.x;
  target.y = w.y;
  if (simConfig.mode === "swarm") {
    evo.episodeTarget.x = w.x;
    evo.episodeTarget.y = w.y;
  }
});

function endDrag(e) {
  if (!draggingTarget) return;
  draggingTarget = false;
  try {
    worldCanvas.releasePointerCapture(e.pointerId);
  } catch {
    // ignore if capture already released
  }
}
worldCanvas.addEventListener("pointerup", endDrag);
worldCanvas.addEventListener("pointercancel", endDrag);

// --- Manual Flight Inputs (Keyboard + Multi-Touch Pads) ---
function isTypingTarget(el) {
  return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
}

window.addEventListener("keydown", (e) => {
  if (isTypingTarget(e.target)) return;
  if (e.code === "KeyA" || e.code === "ArrowLeft") input.keyLeft = true;
  if (e.code === "KeyD" || e.code === "ArrowRight") input.keyRight = true;
  if (e.code === "KeyW" || e.code === "ArrowUp" || e.code === "Space") {
    input.keyUp = true;
    if (simConfig.mode === "manual") e.preventDefault();
  }
  if (e.code === "KeyR" && simConfig.mode === "manual") {
    resetSingleEpisode(true);
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "KeyA" || e.code === "ArrowLeft") input.keyLeft = false;
  if (e.code === "KeyD" || e.code === "ArrowRight") input.keyRight = false;
  if (e.code === "KeyW" || e.code === "ArrowUp" || e.code === "Space") input.keyUp = false;
});

function bindTouchPad(el, key) {
  if (!el) return;
  const activePointers = new Set();
  const update = () => {
    const down = activePointers.size > 0;
    input[key] = down;
    el.classList.toggle("is-pressed", down);
  };
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    activePointers.add(e.pointerId);
    try { el.setPointerCapture(e.pointerId); } catch {}
    update();
  });
  const release = (e) => {
    activePointers.delete(e.pointerId);
    update();
  };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("lostpointercapture", release);
}
bindTouchPad(padLeft, "padLeft");
bindTouchPad(padRight, "padRight");

if (resetBtn) {
  resetBtn.addEventListener("click", () => restartCurrentMode());
}

// --- Resize Handling ---
function resizeAll() {
  worldRenderer.resize();
  brainRenderer.resize();
  quantRenderer.resize();
}

let resizeObserver = null;
let resizeRafId = 0;
function scheduleResizeAll() {
  if (resizeRafId) return;
  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = 0;
    resizeAll();
  });
}

if (typeof ResizeObserver !== "undefined") {
  resizeObserver = new ResizeObserver(() => scheduleResizeAll());
  resizeObserver.observe(worldCanvas);
  resizeObserver.observe(brainCanvas);
  resizeObserver.observe(quantCanvas);
} else {
  window.addEventListener("resize", scheduleResizeAll);
}

// --- Main 60 Hz Fixed-Timestep Loop ---
let lastTime = performance.now();
let accum = 0;
let hudTick = 0;
let crashedHoldFrames = 0;
let rafId = 0;

function tickPhysics() {
  if (fastForwarding) return;

  if (simConfig.mode === "swarm") {
    const running = evo.stepFrame(simConfig, target, false);
    const leader = evo.getLeader();
    if (leader && leader.policy && leader.policy.lastInputs) {
      sensorBuf.set(leader.policy.lastInputs);
    }
    pushTrail(leader.state.x, leader.state.y);
    if (!running) {
      evo.evolveNextGeneration();
      sparkline.render(evo.history, undefined, activeHighlight);
      restartCurrentMode();
    }
    return;
  }

  // Single policy or manual flight
  let cmdL = 0;
  let cmdR = 0;
  if (simConfig.mode === "manual") {
    cmdL = input.keyLeft || input.padLeft || input.keyUp ? 1.0 : 0.0;
    cmdR = input.keyRight || input.padRight || input.keyUp ? 1.0 : 0.0;
    fillSensors(singleState, target, sensorBuf, 0, null);
    singlePolicy.lastInputs.set(sensorBuf);
    singlePolicy.lastOutputs[0] = cmdL;
    singlePolicy.lastOutputs[1] = cmdR;
  } else {
    const noiseStrength = simConfig.noiseDuringTest ? simConfig.imuNoise || 0 : 0;
    fillSensors(singleState, target, sensorBuf, noiseStrength, simRng);
    const out = singlePolicy.forward(sensorBuf, null, true);
    cmdL = out[0];
    cmdR = out[1];
  }

  const wasAlive = singleState.alive;
  stepDrone(singleState, cmdL, cmdR, simConfig, singleFrame, windPhase, simRng);
  const justCrashed = wasAlive && !singleState.alive;
  accumulateFitness(singleState, target, singleFitness, evo.evoParams, justCrashed);
  pushTrail(singleState.x, singleState.y);
  singleFrame++;

  if (!singleState.alive) {
    crashedHoldFrames++;
    if (crashedHoldFrames >= 55) {
      crashedHoldFrames = 0;
      resetSingleEpisode(true);
    }
  } else {
    crashedHoldFrames = 0;
  }
}

function buildSnapshot() {
  const isSwarm = simConfig.mode === "swarm";
  const leader = isSwarm ? evo.getLeader() : null;
  if (isSwarm) updateSwarmRanks();
  const activeSensorBuf =
    isSwarm && leader && leader.policy && leader.policy.lastInputs
      ? leader.policy.lastInputs
      : sensorBuf;
  return {
    simConfig,
    quantConfig,
    target,
    activeHighlight,
    activeOverlays,
    generation: evo.generation,
    frame: isSwarm ? evo.frame : singleFrame,
    states: isSwarm ? evo.states : null,
    leaderIndex: isSwarm ? leader.index : 0,
    leaderState: isSwarm ? leader.state : singleState,
    leaderPolicy: isSwarm ? leader.policy : singlePolicy,
    leaderFitness: isSwarm ? leader.fitness : singleFitness,
    leaderMode: evo.leaderMode,
    elitismCount: evo.evoParams.elitismCount,
    rankOrder: isSwarm ? rankOrder : null,
    eliteMask: isSwarm ? eliteMask : null,
    trailX,
    trailY,
    trailHead,
    trailCount,
    trailCap: TRAIL_CAP,
    history: evo.history,
    sensorBuf: activeSensorBuf,
  };
}

function frameLoop(now) {
  const dtSec = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  accum += dtSec;

  while (accum >= PHYSICS_CONSTANTS.dt) {
    tickPhysics();
    accum -= PHYSICS_CONSTANTS.dt;
  }

  const snapshot = buildSnapshot();
  worldRenderer.render(snapshot);
  brainRenderer.render(snapshot);
  quantRenderer.render(snapshot);
  controlsTray.update(snapshot);

  hudTick++;
  if (hudTick >= 6) {
    hudTick = 0;
    syncHud();
  }

  rafId = requestAnimationFrame(frameLoop);
}

// Kick off initial episode & RAF loop
resetSingleEpisode(false);
resizeAll();
syncHud();
rafId = requestAnimationFrame(frameLoop);

// Clean teardown if ever embedded/reloaded
window.addEventListener("pagehide", () => {
  cancelAnimationFrame(rafId);
  if (resizeRafId) {
    cancelAnimationFrame(resizeRafId);
    resizeRafId = 0;
  }
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  } else {
    window.removeEventListener("resize", scheduleResizeAll);
  }
  if (sparkline && sparkline.destroy) sparkline.destroy();
  if (shell) shell.destroy();
});
