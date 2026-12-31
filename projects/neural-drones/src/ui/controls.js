/**
 * Context-aware controls tray:
 *   - Lesson mode: renders strictly `chapterSpec.visibleControls`.
 *   - Sandbox mode: renders all controls organized cleanly for free exploration.
 *   - Zero innerHTML thrashing in `update(snapshot)`: updates cached DOM refs only on change.
 */

import { CONTROL_IDS, MLP_CONSTANTS, SABOTAGE_PRESETS } from "../contracts.js";
import { computeRawBytes, getTopologyMeta } from "../engine/mlp.js";

const SABOTAGE_ORDER = [
  "reward_hacking",
  "mutation_collapse",
  "local_optimum",
  "overfitting",
];

// High-impact sin(θ) → hidden unit 5 → tL connection for default H=12
// W1 row 5, input 4 (sin θ): flat index 5 * 6 + 4 = 34 (W1=-1.375, W2[0,5]=1.269)
const OVERRIDE_INDEX = 5 * MLP_CONSTANTS.inputSize + 4;
const DEFAULT_OVERRIDE_VAL = -1.375;

const SANDBOX_LAYOUT = [
  {
    label: "Evolution",
    ids: [
      CONTROL_IDS.EVOLVE_NEXT,
      CONTROL_IDS.EVOLVE_FF15,
      CONTROL_IDS.EVOLVE_FF25,
      CONTROL_IDS.LEADER_MODE,
      CONTROL_IDS.RESET_SIM,
    ],
  },
  {
    label: "Physics",
    ids: [
      CONTROL_IDS.SIM_PROFILE,
      CONTROL_IDS.DEPLOY_REALISTIC,
      CONTROL_IDS.LOAD_CHAMPION,
      CONTROL_IDS.MANUAL_HINTS,
    ],
  },
  {
    label: "Noise & Faults",
    ids: [
      CONTROL_IDS.IMU_NOISE,
      CONTROL_IDS.CROSSWIND,
      CONTROL_IDS.TRAIN_WITH_NOISE,
      CONTROL_IDS.LINK_DROP,
      CONTROL_IDS.KILL_LEFT,
    ],
  },
  {
    label: "Brain & MCU",
    ids: [
      CONTROL_IDS.HIDDEN_SIZE,
      CONTROL_IDS.WEIGHT_OVERRIDE,
      CONTROL_IDS.PRECISION,
      CONTROL_IDS.PRUNE_RATIO,
      CONTROL_IDS.EXPORT_HEADER,
    ],
  },
  {
    label: "Sabotage Lab",
    ids: [CONTROL_IDS.SABOTAGE_CARDS],
  },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeKeyBadge(keys, desc) {
  const wrap = el("span", "control-group");
  wrap.style.gap = "4px";
  const kbd = el("kbd", "", keys);
  kbd.style.cssText =
    "font-family:var(--font-mono);font-size:0.68rem;font-weight:700;padding:1px 5px;border-radius:4px;background:var(--bg-elevated);border:1px solid var(--border-strong);color:var(--accent-cyan);white-space:nowrap;";
  wrap.appendChild(kbd);
  if (desc) {
    const lbl = el("span", "", desc);
    lbl.style.cssText = "font-size:0.7rem;color:var(--text-secondary);white-space:nowrap;";
    wrap.appendChild(lbl);
  }
  return wrap;
}

/**
 * Create the interactive controls tray controller.
 * @param {HTMLElement} container
 * @param {Object} api
 */
export function createControlsTray(container, api) {
  let currentChapter = null;
  let isSandbox = false;
  let ffActiveLabel = null;
  let refs = {};
  let lastState = {};

  function resetRefs() {
    refs = {
      ffButtons: [],
      precisionBtns: [],
      leaderBtns: [],
      profileBtns: [],
      hiddenBtns: [],
      sabotageCards: [],
    };
    lastState = {};
  }

  function runFastForward(count, btn, defaultLabel) {
    if (api.isFastForwarding()) return;
    ffActiveLabel = `Gen 0/${count}`;
    syncFastForwardButtons(true, ffActiveLabel);
    Promise.resolve(
      api.fastForward(count, (info) => {
        if (info && typeof info.done === "number" && typeof info.total === "number") {
          ffActiveLabel = `Gen ${info.done}/${info.total}`;
          syncFastForwardButtons(true, ffActiveLabel);
        }
      })
    ).finally(() => {
      ffActiveLabel = null;
      syncFastForwardButtons(false, null);
      if (btn && !api.isFastForwarding()) btn.textContent = defaultLabel;
    });
  }

  function syncFastForwardButtons(busy, progressText) {
    for (const item of refs.ffButtons) {
      item.btn.disabled = busy;
      item.btn.textContent = busy && progressText ? progressText : item.label;
    }
    if (refs.evolveNextBtn) {
      refs.evolveNextBtn.disabled = busy;
    }
  }

  function makeSliderGroup({ id, label, min, max, step, value, fmt, onInput }) {
    const group = el("div", "control-group");
    group.style.maxWidth = "100%";
    const lbl = el("label", "", label);
    lbl.htmlFor = id;
    const input = document.createElement("input");
    input.type = "range";
    input.id = id;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.style.maxWidth = "96px";
    const val = el("span", "control-val", fmt(value));
    input.addEventListener("input", () => {
      const num = parseFloat(input.value);
      val.textContent = fmt(num);
      onInput(num);
    });
    group.append(lbl, input, val);
    return { group, input, val };
  }

  function buildControl(controlId) {
    const sim = api.getSimConfig();
    const quant = api.getQuantConfig();

    switch (controlId) {
      case CONTROL_IDS.MANUAL_HINTS: {
        const wrap = el("div", "control-group");
        wrap.style.cssText = "flex-wrap:wrap;gap:6px 10px;";
        wrap.append(
          makeKeyBadge("A/←", "Left"),
          makeKeyBadge("D/→", "Right"),
          makeKeyBadge("W/Space", "Both"),
          makeKeyBadge("R", "Reset")
        );
        const touchNote = el("span", "meta-chip", "Mobile: hold L/R pads");
        touchNote.style.fontSize = "0.66rem";
        wrap.appendChild(touchNote);
        return wrap;
      }

      case CONTROL_IDS.WEIGHT_OVERRIDE: {
        const initialVal =
          quant.weightOverride && typeof quant.weightOverride.value === "number"
            ? quant.weightOverride.value
            : DEFAULT_OVERRIDE_VAL;
        const wrap = el("div", "control-group");
        wrap.style.cssText = "flex-wrap:wrap;gap:6px;max-width:100%;";
        const { group, input, val } = makeSliderGroup({
          id: "ctrl-weight-override",
          label: "Tilt→tL w[34]",
          min: -3.0,
          max: 3.0,
          step: 0.05,
          value: initialVal,
          fmt: (v) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2)),
          onInput: (num) => {
            api.setQuantConfig({ weightOverride: { index: OVERRIDE_INDEX, value: num } });
          },
        });
        const resetBtn = el("button", "btn btn-sm btn-ghost", "Reset Override");
        resetBtn.type = "button";
        resetBtn.addEventListener("click", () => {
          api.setQuantConfig({ weightOverride: null });
          input.value = String(DEFAULT_OVERRIDE_VAL);
          val.textContent = DEFAULT_OVERRIDE_VAL.toFixed(2);
        });
        wrap.append(group, resetBtn);
        refs.weightInput = input;
        refs.weightVal = val;
        refs.weightResetBtn = resetBtn;
        return wrap;
      }

      case CONTROL_IDS.EVOLVE_NEXT: {
        const btn = el("button", "btn btn-sm", "Next Gen");
        btn.type = "button";
        btn.addEventListener("click", () => {
          if (!api.isFastForwarding()) api.nextGeneration();
        });
        refs.evolveNextBtn = btn;
        return btn;
      }

      case CONTROL_IDS.EVOLVE_FF15: {
        const label = "+15 Gens";
        const btn = el("button", "btn btn-sm btn-accent", label);
        btn.type = "button";
        btn.addEventListener("click", () => runFastForward(15, btn, label));
        refs.ffButtons.push({ btn, label });
        return btn;
      }

      case CONTROL_IDS.EVOLVE_FF25: {
        const label = "+25 Gens";
        const btn = el("button", "btn btn-sm btn-accent", label);
        btn.type = "button";
        btn.addEventListener("click", () => runFastForward(25, btn, label));
        refs.ffButtons.push({ btn, label });
        return btn;
      }

      case CONTROL_IDS.LEADER_MODE: {
        const wrap = el("div", "control-group");
        const lbl = el("label", "", "Leader");
        const seg = el("div", "seg-group");
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", "Leader display mode");
        const modes = [
          { id: "live_best", label: "Live Best" },
          { id: "pinned_champion", label: "Pinned Champ" },
        ];
        for (const m of modes) {
          const b = el("button", "seg-btn", m.label);
          b.type = "button";
          b.dataset.mode = m.id;
          b.addEventListener("click", () => api.setLeaderMode(m.id));
          seg.appendChild(b);
          refs.leaderBtns.push(b);
        }
        wrap.append(lbl, seg);
        return wrap;
      }

      case CONTROL_IDS.SIM_PROFILE: {
        const wrap = el("div", "control-group");
        wrap.style.cssText = "flex-wrap:wrap;gap:6px;";
        const seg = el("div", "seg-group");
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", "Simulation physics profile");
        const profiles = [
          { id: "sterile", label: "Sterile" },
          { id: "realistic", label: "Realistic" },
        ];
        for (const p of profiles) {
          const b = el("button", "seg-btn", p.label);
          b.type = "button";
          b.dataset.profile = p.id;
          b.addEventListener("click", () => {
            api.setSimConfig({ profile: p.id }, true);
          });
          seg.appendChild(b);
          refs.profileBtns.push(b);
        }
        const sterileBtn = el("button", "btn btn-sm btn-amber", "Load Sterile Champ");
        sterileBtn.type = "button";
        sterileBtn.title = "Load policy trained strictly in Sterile Sim";
        sterileBtn.addEventListener("click", () => {
          api.loadSterileChampion();
        });
        wrap.append(seg, sterileBtn);
        return wrap;
      }

      case CONTROL_IDS.DEPLOY_REALISTIC: {
        const btn = el("button", "btn btn-sm btn-lime", "Deploy to Realistic →");
        btn.type = "button";
        btn.addEventListener("click", () => api.deployToRealistic());
        return btn;
      }

      case CONTROL_IDS.SABOTAGE_CARDS: {
        const wrap = el("div", "");
        wrap.style.cssText = "display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;";
        const grid = el("div", "sabotage-grid");
        for (const id of SABOTAGE_ORDER) {
          const preset = SABOTAGE_PRESETS[id];
          if (!preset) continue;
          const card = el("button", "sabotage-card");
          card.type = "button";
          card.dataset.sabotage = id;
          card.append(el("strong", "", preset.label), el("span", "", preset.subtitle));
          card.addEventListener("click", () => {
            api.setSimConfig({ sabotage: id, mode: "swarm" }, true);
          });
          grid.appendChild(card);
          refs.sabotageCards.push(card);
        }
        const footer = el("div", "control-group");
        footer.style.justifyContent = "space-between";
        const resetClean = el("button", "btn btn-sm btn-lime", "Reset Clean");
        resetClean.type = "button";
        resetClean.addEventListener("click", () => {
          api.setSimConfig({ sabotage: "none" }, false);
          api.resetEvolution();
        });
        const statusChip = el("span", "meta-chip", "Clean Training");
        statusChip.style.fontSize = "0.66rem";
        refs.sabotageChip = statusChip;
        footer.append(statusChip, resetClean);
        wrap.append(grid, footer);
        return wrap;
      }

      case CONTROL_IDS.HIDDEN_SIZE: {
        const wrap = el("div", "control-group");
        wrap.style.cssText = "flex-wrap:wrap;gap:6px;";
        const lbl = el("label", "", "Hidden H");
        const seg = el("div", "seg-group");
        const sizes = isSandbox ? [4, 12, 32, 64] : [12, 64];
        for (const h of sizes) {
          const b = el("button", "seg-btn", `H=${h}`);
          b.type = "button";
          b.dataset.h = String(h);
          b.addEventListener("click", () => api.setHiddenSize(h));
          seg.appendChild(b);
          refs.hiddenBtns.push(b);
        }
        const chip = el("span", "meta-chip", "110 params");
        refs.paramCountChip = chip;
        wrap.append(lbl, seg, chip);
        return wrap;
      }

      case CONTROL_IDS.IMU_NOISE: {
        const initPct = Math.round((sim.imuNoise || 0) * 100);
        const { group, input, val } = makeSliderGroup({
          id: "ctrl-imu-noise",
          label: "IMU Noise",
          min: 0,
          max: 100,
          step: 5,
          value: initPct,
          fmt: (v) => `${Math.round(v)}%`,
          onInput: (num) => api.setSimConfig({ imuNoise: num / 100 }, false),
        });
        refs.imuInput = input;
        refs.imuVal = val;
        return group;
      }

      case CONTROL_IDS.CROSSWIND: {
        const initPct = Math.round((sim.crosswind || 0) * 100);
        const { group, input, val } = makeSliderGroup({
          id: "ctrl-crosswind",
          label: "Crosswind",
          min: 0,
          max: 100,
          step: 5,
          value: initPct,
          fmt: (v) => `${Math.round(v)}%`,
          onInput: (num) => api.setSimConfig({ crosswind: num / 100 }, false),
        });
        refs.windInput = input;
        refs.windVal = val;
        return group;
      }

      case CONTROL_IDS.TRAIN_WITH_NOISE: {
        const wrap = el("label", "control-group");
        wrap.style.cssText = "cursor:pointer;gap:5px;white-space:nowrap;";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.id = "ctrl-train-noise";
        cb.checked = Boolean(sim.noiseDuringTrain);
        cb.style.accentColor = "var(--accent-cyan)";
        cb.addEventListener("change", () => {
          api.setSimConfig({ noiseDuringTrain: cb.checked }, false);
        });
        const txt = el("span", "", "Train With Noise");
        txt.style.cssText = "font-family:var(--font-mono);font-size:0.71rem;color:var(--text-primary);";
        wrap.append(cb, txt);
        refs.trainNoiseCb = cb;
        return wrap;
      }

      case CONTROL_IDS.PRECISION: {
        const wrap = el("div", "control-group");
        wrap.style.cssText = "flex-wrap:wrap;gap:6px;";
        const seg = el("div", "seg-group");
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", "Weight precision");
        for (const id of ["fp32", "int8", "int4"]) {
          const spec = MLP_CONSTANTS.precisionSpecs[id];
          const b = el("button", "seg-btn", spec.label);
          b.type = "button";
          b.dataset.precision = id;
          b.addEventListener("click", () => api.setQuantConfig({ precision: id }));
          seg.appendChild(b);
          refs.precisionBtns.push(b);
        }
        const byteChip = el("span", "meta-chip", `${computeRawBytes(110, quant.precision)} B`);
        refs.precisionByteChip = byteChip;
        wrap.append(seg, byteChip);
        return wrap;
      }

      case CONTROL_IDS.PRUNE_RATIO: {
        const initPct = Math.round((quant.pruneRatio || 0) * 100);
        const { group, input, val } = makeSliderGroup({
          id: "ctrl-prune-ratio",
          label: "Prune",
          min: 0,
          max: 80,
          step: 5,
          value: initPct,
          fmt: (v) => `${Math.round(v)}%`,
          onInput: (num) => api.setQuantConfig({ pruneRatio: num / 100 }),
        });
        refs.pruneInput = input;
        refs.pruneVal = val;
        return group;
      }

      case CONTROL_IDS.KILL_LEFT: {
        const btn = el("button", "btn btn-sm", "Kill Left Thruster");
        btn.type = "button";
        btn.setAttribute("aria-pressed", sim.killLeftThruster ? "true" : "false");
        btn.addEventListener("click", () => {
          const cur = api.getSimConfig().killLeftThruster;
          api.setSimConfig({ killLeftThruster: !cur }, false);
        });
        refs.killLeftBtn = btn;
        return btn;
      }

      case CONTROL_IDS.LINK_DROP: {
        const initPct = Math.round((sim.linkDropRate || 0) * 100);
        const { group, input, val } = makeSliderGroup({
          id: "ctrl-link-drop",
          label: "Link Drop",
          min: 0,
          max: 50,
          step: 5,
          value: initPct,
          fmt: (v) => `${Math.round(v)}%`,
          onInput: (num) => api.setSimConfig({ linkDropRate: num / 100 }, false),
        });
        refs.linkDropInput = input;
        refs.linkDropVal = val;
        return group;
      }

      case CONTROL_IDS.EXPORT_HEADER: {
        const btn = el("button", "btn btn-sm btn-accent", "Export model_weights.h");
        btn.type = "button";
        btn.addEventListener("click", () => api.exportCHeader());
        return btn;
      }

      case CONTROL_IDS.LOAD_CHAMPION: {
        const btn = el("button", "btn btn-sm btn-ghost", "Load Champion");
        btn.type = "button";
        btn.addEventListener("click", () => api.loadChampion());
        return btn;
      }

      case CONTROL_IDS.RESET_SIM: {
        const btn = el("button", "btn btn-sm btn-ghost", "Reset Flight");
        btn.type = "button";
        btn.addEventListener("click", () => api.resetEpisode());
        return btn;
      }

      default:
        return null;
    }
  }

  function setChapter(chapterSpec, sandboxMode = false) {
    currentChapter = chapterSpec;
    isSandbox = Boolean(sandboxMode);
    resetRefs();

    container.innerHTML = "";

    if (isSandbox) {
      const stack = el("div", "");
      stack.style.cssText = "display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;";
      for (const section of SANDBOX_LAYOUT) {
        const row = el("div", "controls-grid");
        row.style.cssText = "padding-bottom:6px;border-bottom:1px solid var(--border-subtle);";
        const tag = el("span", "meta-chip", section.label);
        tag.style.cssText =
          "font-size:0.64rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--accent-cyan);border-color:rgba(34,211,238,0.35);";
        row.appendChild(tag);
        for (const cid of section.ids) {
          const node = buildControl(cid);
          if (node) row.appendChild(node);
        }
        stack.appendChild(row);
      }
      container.appendChild(stack);
    } else {
      const grid = el("div", "controls-grid");
      const ids = chapterSpec && Array.isArray(chapterSpec.visibleControls)
        ? chapterSpec.visibleControls
        : [];
      for (const cid of ids) {
        const node = buildControl(cid);
        if (node) grid.appendChild(node);
      }
      container.appendChild(grid);
    }

    syncFastForwardButtons(api.isFastForwarding(), ffActiveLabel);
  }

  function update(snapshot) {
    if (!snapshot) return;
    const sim = snapshot.simConfig || {};
    const quant = snapshot.quantConfig || {};
    const policy = snapshot.leaderPolicy;
    const tel = policy && policy.lastTelemetry ? policy.lastTelemetry : null;
    const hiddenSize = policy ? policy.hiddenSize : 12;

    // Leader mode buttons
    if (refs.leaderBtns.length && lastState.leaderMode !== snapshot.leaderMode) {
      lastState.leaderMode = snapshot.leaderMode;
      for (const b of refs.leaderBtns) {
        b.classList.toggle("is-active", b.dataset.mode === snapshot.leaderMode);
      }
    }

    // Sim profile buttons
    if (refs.profileBtns.length && lastState.profile !== sim.profile) {
      lastState.profile = sim.profile;
      for (const b of refs.profileBtns) {
        b.classList.toggle("is-active", b.dataset.profile === sim.profile);
      }
    }

    // Sabotage cards
    if (refs.sabotageCards.length && lastState.sabotage !== sim.sabotage) {
      lastState.sabotage = sim.sabotage;
      for (const c of refs.sabotageCards) {
        c.classList.toggle("is-active", c.dataset.sabotage === sim.sabotage);
      }
      if (refs.sabotageChip) {
        const preset = SABOTAGE_PRESETS[sim.sabotage] || SABOTAGE_PRESETS.none;
        refs.sabotageChip.textContent = preset ? preset.label : "Clean Training";
      }
    }

    // Hidden size toggle & param counter chip
    if (refs.hiddenBtns.length && lastState.hiddenSize !== hiddenSize) {
      lastState.hiddenSize = hiddenSize;
      for (const b of refs.hiddenBtns) {
        b.classList.toggle("is-active", Number(b.dataset.h) === hiddenSize);
      }
      if (refs.paramCountChip) {
        const meta = getTopologyMeta(hiddenSize);
        refs.paramCountChip.textContent = `${meta.totalParams} params`;
      }
    }

    // Precision buttons & live byte footprint chip
    if (refs.precisionBtns.length) {
      if (lastState.precision !== quant.precision) {
        lastState.precision = quant.precision;
        for (const b of refs.precisionBtns) {
          b.classList.toggle("is-active", b.dataset.precision === quant.precision);
        }
      }
      if (refs.precisionByteChip) {
        const bytes = tel
          ? tel.rawBytes
          : computeRawBytes(getTopologyMeta(hiddenSize).totalParams, quant.precision || "fp32");
        if (lastState.rawBytes !== bytes) {
          lastState.rawBytes = bytes;
          refs.precisionByteChip.textContent = `${bytes} B`;
        }
      }
    }

    // Weight override slider (avoid fighting active pointer drag)
    if (refs.weightInput && document.activeElement !== refs.weightInput) {
      const hasOverride =
        quant.weightOverride && typeof quant.weightOverride.value === "number";
      const val = hasOverride
        ? quant.weightOverride.value
        : policy && policy.weights && policy.weights.length > OVERRIDE_INDEX
          ? policy.weights[OVERRIDE_INDEX]
          : DEFAULT_OVERRIDE_VAL;
      const key = `${hasOverride ? "o" : "w"}:${val.toFixed(2)}`;
      if (lastState.weightKey !== key) {
        lastState.weightKey = key;
        refs.weightInput.value = String(val);
        refs.weightVal.textContent = val >= 0 ? `+${val.toFixed(2)}` : val.toFixed(2);
      }
    }
    if (refs.weightResetBtn) {
      const active = Boolean(quant.weightOverride);
      if (lastState.weightOverrideActive !== active) {
        lastState.weightOverrideActive = active;
        refs.weightResetBtn.classList.toggle("btn-amber", active);
        refs.weightResetBtn.classList.toggle("btn-ghost", !active);
      }
    }

    // IMU Noise slider
    if (refs.imuInput && document.activeElement !== refs.imuInput) {
      const pct = Math.round((sim.imuNoise || 0) * 100);
      if (lastState.imuPct !== pct) {
        lastState.imuPct = pct;
        refs.imuInput.value = String(pct);
        refs.imuVal.textContent = `${pct}%`;
      }
    }

    // Crosswind slider
    if (refs.windInput && document.activeElement !== refs.windInput) {
      const pct = Math.round((sim.crosswind || 0) * 100);
      if (lastState.windPct !== pct) {
        lastState.windPct = pct;
        refs.windInput.value = String(pct);
        refs.windVal.textContent = `${pct}%`;
      }
    }

    // Link drop slider
    if (refs.linkDropInput && document.activeElement !== refs.linkDropInput) {
      const pct = Math.round((sim.linkDropRate || 0) * 100);
      if (lastState.linkDropPct !== pct) {
        lastState.linkDropPct = pct;
        refs.linkDropInput.value = String(pct);
        refs.linkDropVal.textContent = `${pct}%`;
      }
    }

    // Prune ratio slider
    if (refs.pruneInput && document.activeElement !== refs.pruneInput) {
      const pct = Math.round((quant.pruneRatio || 0) * 100);
      if (lastState.prunePct !== pct) {
        lastState.prunePct = pct;
        refs.pruneInput.value = String(pct);
        refs.pruneVal.textContent = `${pct}%`;
      }
    }

    // Train with noise checkbox
    if (refs.trainNoiseCb) {
      const checked = Boolean(sim.noiseDuringTrain);
      if (lastState.trainNoise !== checked) {
        lastState.trainNoise = checked;
        refs.trainNoiseCb.checked = checked;
      }
    }

    // Kill left thruster toggle
    if (refs.killLeftBtn) {
      const killed = Boolean(sim.killLeftThruster);
      if (lastState.killLeft !== killed) {
        lastState.killLeft = killed;
        refs.killLeftBtn.setAttribute("aria-pressed", killed ? "true" : "false");
        refs.killLeftBtn.classList.toggle("btn-danger", killed);
        refs.killLeftBtn.textContent = killed ? "Left Thruster: DEAD" : "Kill Left Thruster";
      }
    }

    // Sync fast-forward disabled state if changed externally
    const busy = api.isFastForwarding();
    if (lastState.ffBusy !== busy) {
      lastState.ffBusy = busy;
      syncFastForwardButtons(busy, ffActiveLabel);
    }
  }

  return {
    setChapter,
    update,
  };
}
