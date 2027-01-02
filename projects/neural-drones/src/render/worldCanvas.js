/**
 * Track A — 2D (3DOF) Thruster Drone World Canvas Renderer.
 *
 * Coordinate convention (matches src/engine/physics.js):
 *   +x right, +y up, theta = 0 upright, +theta tilts RIGHT (CW on Canvas).
 *   Left nozzle sits at -leverArm; right nozzle sits at +leverArm.
 *
 * Strictly zero per-frame array/object allocations inside hot render loops:
 *   - Pre-allocated particle typed arrays for left-thruster fault sparks/smoke.
 *   - Pre-allocated Canvas dash pattern constants.
 *   - Cached layout geometry recomputed only in resize().
 */

import { PHYSICS_CONSTANTS, SABOTAGE_PRESETS } from "../contracts.js";

// Dark engineering workbench palette (mirrors styles/tokens.css)
const COL = Object.freeze({
  bg: "#0b0f16",
  bgInner: "#0f1520",
  gridMinor: "rgba(29, 38, 54, 0.55)",
  gridMajor: "rgba(45, 58, 82, 0.62)",
  axis: "rgba(108, 126, 153, 0.35)",
  border: "#2d3a52",
  borderStrong: "#3d4f6e",
  cyan: "#22d3ee",
  cyanSoft: "rgba(34, 211, 238, 0.16)",
  cyanMid: "rgba(34, 211, 238, 0.45)",
  amber: "#f59e0b",
  amberSoft: "rgba(245, 158, 11, 0.18)",
  magenta: "#e879f9",
  magentaSoft: "rgba(232, 121, 249, 0.18)",
  lime: "#4ade80",
  limeSoft: "rgba(74, 222, 128, 0.18)",
  red: "#fb7185",
  redSoft: "rgba(251, 113, 133, 0.2)",
  textPrimary: "#edf2f7",
  textSecondary: "#9fb0c7",
  textMuted: "#6c7e99",
  hullLeader: "#e2e8f0",
  hullDark: "#1b2434",
  hullGhost: "rgba(159, 176, 199, 0.22)",
  hullGhostElite: "rgba(74, 222, 128, 0.36)",
});

const FONT_MONO_9 = '600 9px ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';
const FONT_MONO_10 = '600 10px ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';
const FONT_MONO_11 = '700 11px ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';
const FONT_MONO_12 = '700 12px ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';

// Pre-allocated dash patterns (zero allocation inside render)
const DASH_NONE = [];
const DASH_TARGET = [6, 4];
const DASH_FINE = [3, 3];
const DASH_MED = [5, 5];
const DASH_WIDE = [8, 5];
const DASH_THETA = [4, 3];

// Particle pool for left-thruster fault sparks & smoke (zero allocation)
const PARTICLE_CAP = 40;
const PART_SPARK = 0;
const PART_SMOKE = 1;

const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;
const RAD_TO_DEG = 180 / Math.PI;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Linear check for an overlay string inside an array without allocating a Set.
 * @param {string[] | null | undefined} overlays
 * @param {string} name
 * @returns {boolean}
 */
function hasOverlay(overlays, name) {
  if (!overlays) return false;
  for (let i = 0; i < overlays.length; i++) {
    if (overlays[i] === name) return true;
  }
  return false;
}

/**
 * Draw a rounded rectangle path (avoids roundRect compat gaps on older engines).
 */
function pathRoundRect(ctx, x, y, w, h, r) {
  const rad = r < w * 0.5 ? (r < h * 0.5 ? r : h * 0.5) : Math.min(w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draw a small filled arrowhead at (x, y) pointing in direction (ux, uy).
 */
function drawArrowHead(ctx, x, y, ux, uy, size) {
  const px = -uy;
  const py = ux;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - ux * size + px * size * 0.45, y - uy * size + py * size * 0.45);
  ctx.lineTo(x - ux * size - px * size * 0.45, y - uy * size - py * size * 0.45);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draw a compact monospace pill badge clamped inside the arena bounds.
 */
function drawBadge(ctx, text, x, y, bgColor, borderColor, textColor, align, arenaLeft, arenaRight, arenaTop, arenaBottom) {
  ctx.font = FONT_MONO_10;
  const tw = ctx.measureText(text).width;
  const pw = tw + 12;
  const ph = 18;
  let bx = x;
  if (align === "center") bx = x - pw * 0.5;
  else if (align === "right") bx = x - pw;
  let by = y - ph * 0.5;

  if (bx < arenaLeft + 4) bx = arenaLeft + 4;
  if (bx + pw > arenaRight - 4) bx = arenaRight - pw - 4;
  if (by < arenaTop + 4) by = arenaTop + 4;
  if (by + ph > arenaBottom - 4) by = arenaBottom - ph - 4;

  pathRoundRect(ctx, bx, by, pw, ph, 4);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + 6, by + ph * 0.5 + 0.5);
}

/**
 * Create the World Arena Canvas 2D renderer.
 * @param {HTMLCanvasElement} canvas
 */
export function createWorldRenderer(canvas) {
  const ctx = canvas.getContext("2d");

  // Layout cache (recomputed in resize)
  let width = 1;
  let height = 1;
  let dpr = 1;
  let scale = 40;
  let cx = 0;
  let cy = 0;
  let arenaLeft = 0;
  let arenaTop = 0;
  let arenaW = 0;
  let arenaH = 0;
  let arenaRight = 0;
  let arenaBottom = 0;
  let bgGrad = null;

  // Cached target & mode for optional-arg hitTestTarget and hover cursor
  const cachedTarget = { x: 0, y: 0 };
  let cachedMode = "single_policy";
  let hoverTarget = false;
  let activeDrag = false;
  let currentCursor = "";

  // Animation & transient visual feedback state (zero allocation)
  let lastGeneration = -1;
  let genFlashAlpha = 0;
  let edgeFlashAlpha = 0;
  let lastFrameSeen = -1;
  let windDrift = 0;
  let particleSeed = 133791;

  // Pre-allocated fault particle buffers (leader left thruster sparks & smoke)
  const pX = new Float32Array(PARTICLE_CAP);
  const pY = new Float32Array(PARTICLE_CAP);
  const pVx = new Float32Array(PARTICLE_CAP);
  const pVy = new Float32Array(PARTICLE_CAP);
  const pLife = new Float32Array(PARTICLE_CAP);
  const pMaxLife = new Float32Array(PARTICLE_CAP);
  const pKind = new Uint8Array(PARTICLE_CAP);
  let pCursor = 0;

  function nextRand() {
    particleSeed = (Math.imul(particleSeed, 1664525) + 1013904223) >>> 0;
    return particleSeed / 4294967296;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const worldW = PHYSICS_CONSTANTS.arenaHalfW * 2;
    const worldH = PHYSICS_CONSTANTS.arenaHalfH * 2;
    const padX = width < 480 ? 18 : 28;
    const padY = height < 300 ? 14 : 26;
    scale = Math.max(10, Math.min((width - padX) / worldW, (height - padY) / worldH));
    cx = width * 0.5;
    cy = height * 0.5;

    arenaW = worldW * scale;
    arenaH = worldH * scale;
    arenaLeft = cx - arenaW * 0.5;
    arenaTop = cy - arenaH * 0.5;
    arenaRight = arenaLeft + arenaW;
    arenaBottom = arenaTop + arenaH;

    bgGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(width, height) * 0.72);
    bgGrad.addColorStop(0, COL.bgInner);
    bgGrad.addColorStop(1, COL.bg);
  }

  function toScreenX(wx) {
    return cx + wx * scale;
  }

  function toScreenY(wy) {
    return cy - wy * scale;
  }

  function getTargetWorldCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const maxX = PHYSICS_CONSTANTS.arenaHalfW - 0.3;
    const maxY = PHYSICS_CONSTANTS.arenaHalfH - 0.3;
    return {
      x: clamp((sx - cx) / scale, -maxX, maxX),
      y: clamp((cy - sy) / scale, -maxY, maxY),
    };
  }

  function hitTestTarget(clientX, clientY, target) {
    const tgt = target || cachedTarget;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const tx = toScreenX(tgt.x);
    const ty = toScreenY(tgt.y);
    const hitRadius = Math.max(26, PHYSICS_CONSTANTS.targetRadius * scale * 1.35);
    return Math.hypot(sx - tx, sy - ty) <= hitRadius;
  }

  function setCursor(next) {
    if (currentCursor !== next) {
      currentCursor = next;
      canvas.style.cursor = next;
    }
  }

  // Passive pointer tracking for waypoint hover/active visual feedback (never blocks main.js drag)
  function onPointerMove(e) {
    if (cachedMode === "manual") {
      hoverTarget = false;
      setCursor("");
      return;
    }
    const over = hitTestTarget(e.clientX, e.clientY, cachedTarget);
    hoverTarget = over;
    setCursor(activeDrag ? "grabbing" : over ? "grab" : "");
  }

  function onPointerDown(e) {
    if (cachedMode === "manual") return;
    if (hitTestTarget(e.clientX, e.clientY, cachedTarget)) {
      activeDrag = true;
      hoverTarget = true;
      setCursor("grabbing");
    }
  }

  function onPointerUp() {
    if (activeDrag) {
      activeDrag = false;
      setCursor(hoverTarget && cachedMode !== "manual" ? "grab" : "");
    }
  }

  function onPointerLeave() {
    hoverTarget = false;
    if (!activeDrag) setCursor("");
  }

  canvas.addEventListener("pointermove", onPointerMove, { passive: true });
  canvas.addEventListener("pointerdown", onPointerDown, { passive: true });
  canvas.addEventListener("pointerup", onPointerUp, { passive: true });
  canvas.addEventListener("pointercancel", onPointerUp, { passive: true });
  canvas.addEventListener("pointerleave", onPointerLeave, { passive: true });

  // --- Particle emitter & stepper for dead left thruster ---
  function emitFaultParticles(drone, frame, shouldEmit) {
    if (shouldEmit && drone.alive) {
      const cosT = Math.cos(drone.theta);
      const sinT = Math.sin(drone.theta);
      // Left nozzle world position: (-leverArm, -0.08) in body frame rotated CW by theta
      const lx = -PHYSICS_CONSTANTS.leverArm;
      const ly = -0.1;
      const nx = drone.x + lx * cosT + ly * sinT;
      const ny = drone.y - lx * sinT + ly * cosT;

      // Spawn spark frequently when commanded throttle tries to fire dead nozzle
      const emitRate = drone.tLCmd > 0.15 ? 2 : 1;
      if (frame % emitRate === 0) {
        const i = pCursor;
        pCursor = (pCursor + 1) % PARTICLE_CAP;
        pX[i] = nx + (nextRand() - 0.5) * 0.08;
        pY[i] = ny + (nextRand() - 0.5) * 0.08;
        pVx[i] = drone.vx * 0.25 + (nextRand() - 0.5) * 2.1;
        pVy[i] = drone.vy * 0.25 - 0.9 - nextRand() * 1.4;
        pMaxLife[i] = 0.26 + nextRand() * 0.28;
        pLife[i] = pMaxLife[i];
        pKind[i] = nextRand() < 0.58 ? PART_SPARK : PART_SMOKE;
      }
    }

    const dt = PHYSICS_CONSTANTS.dt;
    for (let i = 0; i < PARTICLE_CAP; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) {
        pLife[i] = 0;
        continue;
      }
      pX[i] += pVx[i] * dt;
      pY[i] += pVy[i] * dt;
      if (pKind[i] === PART_SPARK) {
        pVy[i] -= 4.2 * dt;
      } else {
        pVx[i] *= 0.96;
        pVy[i] += 0.9 * dt;
      }
    }
  }

  function drawFaultParticles() {
    for (let i = 0; i < PARTICLE_CAP; i++) {
      if (pLife[i] <= 0) continue;
      const ratio = pLife[i] / pMaxLife[i];
      const sx = toScreenX(pX[i]);
      const sy = toScreenY(pY[i]);
      if (pKind[i] === PART_SPARK) {
        ctx.fillStyle = ratio > 0.5 ? `rgba(251, 191, 36, ${ratio.toFixed(2)})` : `rgba(251, 113, 133, ${ratio.toFixed(2)})`;
        const r = 1.4 + ratio * 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TWO_PI);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(148, 163, 184, ${(ratio * 0.26).toFixed(2)})`;
        const r = 2.6 + (1 - ratio) * 7.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TWO_PI);
        ctx.fill();
      }
    }
  }

  // --- Arena grid, wind streaks, domain randomization envelope ---
  function drawArena(simConfig, frame, windAccel, highlight, overlays, leaderState) {
    // Background fill
    ctx.fillStyle = bgGrad || COL.bg;
    ctx.fillRect(0, 0, width, height);

    // Clip minor/major grid & wind strictly to arena rectangle
    ctx.save();
    ctx.beginPath();
    ctx.rect(arenaLeft, arenaTop, arenaW, arenaH);
    ctx.clip();

    // Minor grid (0.5 m) when there is enough screen room
    if (scale >= 34) {
      ctx.strokeStyle = COL.gridMinor;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let gx = -4.5; gx <= 4.5; gx += 1) {
        const sx = toScreenX(gx);
        ctx.moveTo(sx, arenaTop);
        ctx.lineTo(sx, arenaBottom);
      }
      for (let gy = -3.5; gy <= 3.5; gy += 1) {
        const sy = toScreenY(gy);
        ctx.moveTo(arenaLeft, sy);
        ctx.lineTo(arenaRight, sy);
      }
      ctx.stroke();
    }

    // Major grid (1.0 m)
    ctx.strokeStyle = COL.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = -4; gx <= 4; gx += 1) {
      const sx = toScreenX(gx);
      ctx.moveTo(sx, arenaTop);
      ctx.lineTo(sx, arenaBottom);
    }
    for (let gy = -4; gy <= 4; gy += 1) {
      const sy = toScreenY(gy);
      ctx.moveTo(arenaLeft, sy);
      ctx.lineTo(arenaRight, sy);
    }
    ctx.stroke();

    // Origin axes & tick labels
    ctx.strokeStyle = COL.axis;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(arenaLeft, cy);
    ctx.lineTo(arenaRight, cy);
    ctx.moveTo(cx, arenaTop);
    ctx.lineTo(cx, arenaBottom);
    ctx.stroke();

    // Subtle meter ticks along edges
    if (height >= 180) {
      ctx.font = FONT_MONO_9;
      ctx.fillStyle = "rgba(108, 126, 153, 0.52)";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      for (let gx = -4; gx <= 4; gx += 2) {
        if (gx === 0) continue;
        ctx.fillText(`${gx}m`, toScreenX(gx), arenaBottom - 4);
      }
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (let gy = -2; gy <= 2; gy += 2) {
        if (gy === 0) continue;
        ctx.fillText(`${gy > 0 ? "+" : ""}${gy}`, arenaLeft + 5, toScreenY(gy));
      }
    }

    // Domain randomization disturbance envelope
    const showDomainRand = highlight === "domain_rand" || hasOverlay(overlays, "domain_rand");
    if (showDomainRand) {
      const bright = highlight === "domain_rand";
      const txW = PHYSICS_CONSTANTS.maxTargetX * 2 * scale;
      const txH = PHYSICS_CONSTANTS.maxTargetY * 0.65 * 2 * scale;
      const txL = cx - txW * 0.5;
      const txT = cy - txH * 0.5;

      ctx.fillStyle = bright ? "rgba(34, 211, 238, 0.08)" : "rgba(34, 211, 238, 0.03)";
      ctx.fillRect(txL, txT, txW, txH);
      ctx.strokeStyle = bright ? "rgba(34, 211, 238, 0.72)" : "rgba(34, 211, 238, 0.28)";
      ctx.lineWidth = bright ? 1.5 : 1;
      ctx.setLineDash(DASH_WIDE);
      ctx.strokeRect(txL, txT, txW, txH);

      // Spawn zone envelope
      const spW = PHYSICS_CONSTANTS.maxSpawnOffset * 2 * scale;
      const spH = PHYSICS_CONSTANTS.maxSpawnOffset * 0.7 * 2 * scale;
      ctx.fillStyle = bright ? "rgba(245, 158, 11, 0.1)" : "rgba(245, 158, 11, 0.04)";
      ctx.fillRect(cx - spW * 0.5, cy - spH * 0.5, spW, spH);
      ctx.strokeStyle = bright ? "rgba(245, 158, 11, 0.8)" : "rgba(245, 158, 11, 0.32)";
      ctx.setLineDash(DASH_FINE);
      ctx.strokeRect(cx - spW * 0.5, cy - spH * 0.5, spW, spH);
      ctx.setLineDash(DASH_NONE);

      ctx.font = FONT_MONO_9;
      ctx.fillStyle = bright ? COL.cyan : "rgba(34, 211, 238, 0.65)";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("TARGET ENVELOPE", txL + 5, txT + 4);
      ctx.fillStyle = bright ? COL.amber : "rgba(245, 158, 11, 0.7)";
      ctx.fillText("SPAWN ±0.9m", cx - spW * 0.5 + 4, cy - spH * 0.5 + 4);
    }

    // Animated deterministic crosswind streaks
    const windStrength = simConfig.crosswind || 0;
    if (windStrength > 0.01) {
      const dir = windAccel >= 0 ? 1 : -1;
      const streakCount = 9 + Math.round(windStrength * 10);
      const baseLen = 28 + windStrength * 74;
      const alpha = 0.09 + windStrength * 0.24;
      ctx.strokeStyle = highlight === "domain_rand"
        ? `rgba(245, 158, 11, ${(alpha + 0.16).toFixed(2)})`
        : `rgba(159, 176, 199, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1 + windStrength * 0.65;
      ctx.lineCap = "round";

      ctx.beginPath();
      for (let i = 0; i < streakCount; i++) {
        // Deterministic lane hash without allocation
        const h1 = ((i * 73856093) ^ 19349663) & 1023;
        const h2 = ((i * 83492791) ^ 2971215073) & 1023;
        const laneY = arenaTop + ((h1 / 1023) * 0.88 + 0.06) * arenaH;
        const speedMul = 0.7 + (h2 / 1023) * 0.75;
        const len = baseLen * (0.65 + (h2 / 1023) * 0.6);
        const span = arenaW + len * 2;
        const rawX = (windDrift * speedMul * dir + (h2 / 1023) * span) % span;
        const wrappedX = rawX < 0 ? rawX + span : rawX;
        const x0 = arenaLeft - len + wrappedX;
        ctx.moveTo(x0, laneY);
        ctx.lineTo(x0 + len, laneY);
        // Subtle chevron tip on major streaks
        if (i % 3 === 0) {
          const tipX = dir > 0 ? x0 + len : x0;
          ctx.moveTo(tipX, laneY);
          ctx.lineTo(tipX - dir * 5, laneY - 2.6);
          ctx.moveTo(tipX, laneY);
          ctx.lineTo(tipX - dir * 5, laneY + 2.6);
        }
      }
      ctx.stroke();
      ctx.lineCap = "butt";
    }

    // Batch-reset generation flash wash
    if (genFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(34, 211, 238, ${(genFlashAlpha * 0.14).toFixed(3)})`;
      ctx.fillRect(arenaLeft, arenaTop, arenaW, arenaH);
    }

    // Edge danger glow wash when leader crashes or hits boundary
    if (edgeFlashAlpha > 0.01) {
      const g = Math.round(edgeFlashAlpha * 40);
      ctx.strokeStyle = `rgba(251, 113, 133, ${(edgeFlashAlpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, g * 0.28);
      ctx.strokeRect(arenaLeft, arenaTop, arenaW, arenaH);
    }

    // Generation pulse border when `generation` is highlighted
    if (highlight === "generation") {
      const pulse = 0.45 + 0.35 * Math.sin(frame * 0.18);
      ctx.strokeStyle = `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(arenaLeft + 1.5, arenaTop + 1.5, arenaW - 3, arenaH - 3);
    }

    ctx.restore();

    // Crisp outer arena border
    ctx.strokeStyle = leaderState && leaderState.crashed
      ? "rgba(251, 113, 133, 0.85)"
      : genFlashAlpha > 0.08
        ? COL.cyan
        : COL.border;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(arenaLeft, arenaTop, arenaW, arenaH);

    // Subtle corner L-brackets for workbench aesthetic
    const bLen = Math.min(14, arenaW * 0.06);
    ctx.strokeStyle = edgeFlashAlpha > 0.1 ? COL.red : COL.borderStrong;
    ctx.lineWidth = 2;
    ctx.beginPath();
    // TL
    ctx.moveTo(arenaLeft, arenaTop + bLen); ctx.lineTo(arenaLeft, arenaTop); ctx.lineTo(arenaLeft + bLen, arenaTop);
    // TR
    ctx.moveTo(arenaRight - bLen, arenaTop); ctx.lineTo(arenaRight, arenaTop); ctx.lineTo(arenaRight, arenaTop + bLen);
    // BL
    ctx.moveTo(arenaLeft, arenaBottom - bLen); ctx.lineTo(arenaLeft, arenaBottom); ctx.lineTo(arenaLeft + bLen, arenaBottom);
    // BR
    ctx.moveTo(arenaRight - bLen, arenaBottom); ctx.lineTo(arenaRight, arenaBottom); ctx.lineTo(arenaRight, arenaBottom - bLen);
    ctx.stroke();
  }

  // --- Draggable Target Waypoint Ring ---
  function drawTarget(target, frame, mode, highlight, simConfig) {
    const tx = toScreenX(target.x);
    const ty = toScreenY(target.y);
    const tr = Math.max(11, PHYSICS_CONSTANTS.targetRadius * scale);
    const isManual = mode === "manual";
    const isInteractive = !isManual;
    const isHot = isInteractive && (activeDrag || hoverTarget);
    const isLocked = highlight === "overfit" || simConfig.sabotage === "overfitting";

    // Subtle ambient halo when hovered/dragging
    if (isHot) {
      ctx.fillStyle = activeDrag ? "rgba(34, 211, 238, 0.16)" : "rgba(34, 211, 238, 0.09)";
      ctx.beginPath();
      ctx.arc(tx, ty, tr * 1.48, 0, TWO_PI);
      ctx.fill();
    }

    // Outer rotating dashed ring
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(frame * (activeDrag ? 0.03 : 0.008));
    ctx.strokeStyle = isLocked
      ? COL.magenta
      : isHot
        ? COL.cyan
        : isManual
          ? "rgba(34, 211, 238, 0.25)"
          : "rgba(34, 211, 238, 0.62)";
    ctx.lineWidth = isHot || isLocked ? 2 : 1.4;
    ctx.setLineDash(DASH_TARGET);
    ctx.beginPath();
    ctx.arc(0, 0, tr, 0, TWO_PI);
    ctx.stroke();
    ctx.setLineDash(DASH_NONE);
    ctx.restore();

    // Cardinal reticle ticks
    const tickIn = tr * 0.72;
    const tickOut = tr + (isHot ? 6 : 3.5);
    ctx.strokeStyle = isLocked ? COL.magenta : isHot ? COL.cyan : "rgba(34, 211, 238, 0.55)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(tx - tickOut, ty); ctx.lineTo(tx - tickIn, ty);
    ctx.moveTo(tx + tickIn, ty); ctx.lineTo(tx + tickOut, ty);
    ctx.moveTo(tx, ty - tickOut); ctx.lineTo(tx, ty - tickIn);
    ctx.moveTo(tx, ty + tickIn); ctx.lineTo(tx, ty + tickOut);
    ctx.stroke();

    // Inner waypoint dot
    ctx.fillStyle = isLocked ? COL.magenta : isHot ? COL.textPrimary : COL.cyan;
    ctx.beginPath();
    ctx.arc(tx, ty, isHot ? 4.2 : 3.2, 0, TWO_PI);
    ctx.fill();

    // Locked-origin marker when overfit highlight or sabotage is active
    if (isLocked) {
      const ox = toScreenX(0);
      const oy = toScreenY(0);
      ctx.save();
      ctx.strokeStyle = COL.magenta;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ox, oy - 9);
      ctx.lineTo(ox + 9, oy);
      ctx.lineTo(ox, oy + 9);
      ctx.lineTo(ox - 9, oy);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
      drawBadge(
        ctx,
        "LOCKED (0, 0)",
        ox,
        oy + 24,
        "rgba(232, 121, 249, 0.16)",
        "rgba(232, 121, 249, 0.65)",
        COL.magenta,
        "center",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // Drag coordinate hint pill
    if (isHot) {
      const label = activeDrag
        ? `TARGET (${target.x.toFixed(1)}, ${target.y.toFixed(1)})m`
        : "DRAG TARGET";
      drawBadge(
        ctx,
        label,
        tx,
        ty - tr - 14,
        "rgba(11, 15, 22, 0.88)",
        "rgba(34, 211, 238, 0.65)",
        COL.cyan,
        "center",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }
  }

  // --- Leader Fading Trajectory Trail (ring buffer, zero allocation) ---
  function drawTrail(trailX, trailY, trailHead, trailCount, trailCap, isPinned, crashed) {
    if (!trailX || !trailY || trailCount < 2 || trailCap <= 0) return;
    const start = (trailHead - trailCount + trailCap) % trailCap;
    const baseR = crashed ? 251 : isPinned ? 74 : 34;
    const baseG = crashed ? 113 : isPinned ? 222 : 211;
    const baseB = crashed ? 133 : isPinned ? 128 : 238;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Draw in 4 alpha-stepped batches for smooth fading with very few canvas strokes
    const batches = 4;
    for (let b = 0; b < batches; b++) {
      const i0 = Math.floor((b * (trailCount - 1)) / batches);
      const i1 = Math.floor(((b + 1) * (trailCount - 1)) / batches);
      if (i1 <= i0) continue;
      const frac = (b + 1) / batches;
      ctx.strokeStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${(frac * frac * 0.62).toFixed(3)})`;
      ctx.lineWidth = 1.0 + frac * 1.6;
      ctx.beginPath();
      for (let k = i0; k <= i1; k++) {
        const idx = (start + k) % trailCap;
        const sx = toScreenX(trailX[idx]);
        const sy = toScreenY(trailY[idx]);
        if (k === i0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  // --- Crisp Vector Drone Geometry ---
  function drawDrone(d, isLeader, isElite, simConfig, frame, droneIdx, highlight, overlays, leaderMode) {
    const sx = toScreenX(d.x);
    const sy = toScreenY(d.y);
    const halfW = Math.max(12, PHYSICS_CONSTANTS.leverArm * scale);
    const beamH = Math.max(4, 0.12 * scale);
    const nozzleW = Math.max(4.5, 0.13 * scale);
    const nozzleH = Math.max(5.5, 0.16 * scale);
    const hubR = Math.max(4.2, 0.145 * scale);
    const leftDead = Boolean(simConfig.killLeftThruster) || (simConfig.leftThrusterScale !== undefined && simConfig.leftThrusterScale <= 0.01);
    const leftScale = leftDead
      ? 0.0
      : simConfig.leftThrusterScale !== undefined
        ? simConfig.leftThrusterScale
        : 1.0;

    // Mutation spread halo on ghosts when mutation is highlighted
    if (!isLeader && highlight === "mutation") {
      const spread = 5 + (simConfig.sabotage === "mutation_collapse" ? 13 : simConfig.sabotage === "local_optimum" ? 1.5 : 6);
      ctx.strokeStyle = simConfig.sabotage === "mutation_collapse"
        ? "rgba(232, 121, 249, 0.36)"
        : "rgba(245, 158, 11, 0.32)";
      ctx.lineWidth = 1;
      ctx.setLineDash(DASH_FINE);
      ctx.beginPath();
      ctx.arc(sx, sy, halfW * 0.65 + spread, 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);
    }

    // Elite halo on top-K drones in swarm
    if (isElite && !d.crashed && (highlight === "elites" || hasOverlay(overlays, "elites"))) {
      const bright = highlight === "elites";
      ctx.strokeStyle = bright ? "rgba(74, 222, 128, 0.85)" : "rgba(74, 222, 128, 0.35)";
      ctx.lineWidth = bright ? 1.8 : 1.0;
      ctx.beginPath();
      ctx.arc(sx, sy, halfW + (bright ? 8 : 5), 0, TWO_PI);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(d.theta);

    // Subtle deterministic flame flicker (zero allocation)
    const flickerL = 0.88 + 0.14 * Math.sin(frame * 0.71 + droneIdx * 1.3);
    const flickerR = 0.88 + 0.14 * Math.cos(frame * 0.67 + droneIdx * 1.7);

    // Layered thruster flame plumes
    const drawPlume = (nx, throttle, flicker, dead) => {
      if (dead || throttle <= 0.025) return;
      const thrustBoost = isLeader && highlight === "thrust" ? 1.24 : 1.0;
      const plumeLen = Math.max(4, throttle * scale * 0.88 * flicker * thrustBoost);
      const pw = nozzleW * (isLeader ? 0.78 : 0.6);
      const topY = beamH * 0.3 + nozzleH;

      // Outer plume
      if (isLeader) {
        ctx.fillStyle = highlight === "thrust"
          ? "rgba(34, 211, 238, 0.92)"
          : highlight === "lag"
            ? "rgba(245, 158, 11, 0.78)"
            : "rgba(34, 211, 238, 0.72)";
      } else {
        ctx.fillStyle = isElite && (highlight === "elites" || hasOverlay(overlays, "elites"))
          ? "rgba(74, 222, 128, 0.24)"
          : "rgba(34, 211, 238, 0.13)";
      }
      ctx.beginPath();
      ctx.moveTo(nx - pw, topY);
      ctx.lineTo(nx + pw, topY);
      ctx.lineTo(nx, topY + plumeLen);
      ctx.closePath();
      ctx.fill();

      // Inner hot core plume for leader
      if (isLeader) {
        ctx.fillStyle = highlight === "lag" ? "rgba(254, 243, 199, 0.92)" : "rgba(224, 247, 255, 0.92)";
        ctx.beginPath();
        ctx.moveTo(nx - pw * 0.48, topY);
        ctx.lineTo(nx + pw * 0.48, topY);
        ctx.lineTo(nx, topY + plumeLen * 0.56);
        ctx.closePath();
        ctx.fill();
      }
    };

    const effL = d.tL * leftScale;
    const effR = d.tR;
    drawPlume(-halfW, effL, flickerL, leftDead);
    drawPlume(halfW, effR, flickerR, false);

    // Landing skids (leader crisp, ghost faint)
    const skidX = halfW * 0.56;
    const skidTop = beamH * 0.4;
    const skidY = beamH * 0.5 + Math.max(6, 0.2 * scale);
    ctx.strokeStyle = isLeader
      ? d.crashed ? "rgba(251, 113, 133, 0.75)" : "#64748b"
      : "rgba(108, 126, 153, 0.16)";
    ctx.lineWidth = isLeader ? 1.5 : 0.9;
    ctx.beginPath();
    ctx.moveTo(-skidX * 0.85, skidTop);
    ctx.lineTo(-skidX, skidY);
    ctx.moveTo(skidX * 0.85, skidTop);
    ctx.lineTo(skidX, skidY);
    ctx.moveTo(-skidX - 5, skidY);
    ctx.lineTo(-skidX + 4, skidY);
    ctx.moveTo(skidX - 4, skidY);
    ctx.lineTo(skidX + 5, skidY);
    ctx.stroke();

    // Nozzle bells at ±leverArm
    const drawNozzle = (nx, dead) => {
      const topY = beamH * 0.2;
      const botY = topY + nozzleH;
      ctx.beginPath();
      ctx.moveTo(nx - nozzleW * 0.55, topY);
      ctx.lineTo(nx + nozzleW * 0.55, topY);
      ctx.lineTo(nx + nozzleW * 0.9, botY);
      ctx.lineTo(nx - nozzleW * 0.9, botY);
      ctx.closePath();
      if (isLeader) {
        ctx.fillStyle = dead ? "#4c1d2e" : d.crashed ? "#4c1d2e" : "#243145";
        ctx.fill();
        ctx.strokeStyle = dead ? COL.red : d.crashed ? COL.red : "#94a3b8";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else {
        ctx.fillStyle = dead ? "rgba(251, 113, 133, 0.28)" : "rgba(100, 116, 139, 0.22)";
        ctx.fill();
      }

      // Red X fault marker on dead left thruster
      if (isLeader && dead) {
        ctx.strokeStyle = COL.red;
        ctx.lineWidth = 1.9;
        const xr = nozzleW * 0.95;
        const cyN = (topY + botY) * 0.5 + 1;
        ctx.beginPath();
        ctx.moveTo(nx - xr, cyN - xr);
        ctx.lineTo(nx + xr, cyN + xr);
        ctx.moveTo(nx + xr, cyN - xr);
        ctx.lineTo(nx - xr, cyN + xr);
        ctx.stroke();
      }
    };
    drawNozzle(-halfW, leftDead);
    drawNozzle(halfW, false);

    // Main horizontal chassis beam
    const beamX = -halfW - nozzleW * 0.55;
    const beamW = (halfW + nozzleW * 0.55) * 2;
    if (isLeader) {
      pathRoundRect(ctx, beamX, -beamH * 0.5, beamW, beamH, 2.5);
      ctx.fillStyle = d.crashed ? COL.red : COL.hullLeader;
      ctx.fill();
      ctx.strokeStyle = d.crashed ? "#ffe4e6" : COL.hullDark;
      ctx.lineWidth = 1;
      ctx.stroke();
      // Top cyan/lime orientation stripe (marks "up" clearly)
      ctx.fillStyle = d.crashed
        ? COL.red
        : highlight === "leader" || leaderMode === "pinned_champion"
          ? COL.lime
          : COL.cyan;
      ctx.fillRect(-halfW * 0.65, -beamH * 0.5, halfW * 1.3, Math.max(1.5, beamH * 0.34));
    } else {
      ctx.fillStyle = d.crashed
        ? "rgba(251, 113, 133, 0.22)"
        : isElite && (highlight === "elites" || hasOverlay(overlays, "elites"))
          ? COL.hullGhostElite
          : COL.hullGhost;
      ctx.fillRect(beamX, -beamH * 0.45, beamW, Math.max(2.5, beamH * 0.9));
    }

    // Center avionics hub
    ctx.beginPath();
    ctx.arc(0, 0, isLeader ? hubR : Math.max(2.8, hubR * 0.7), 0, TWO_PI);
    if (isLeader) {
      ctx.fillStyle = COL.hullDark;
      ctx.fill();
      ctx.strokeStyle = d.crashed
        ? COL.red
        : highlight === "leader"
          ? COL.lime
          : leaderMode === "pinned_champion"
            ? COL.lime
            : COL.cyan;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      // Inner status LED
      ctx.fillStyle = d.crashed
        ? COL.red
        : d.lastDropActive
          ? COL.amber
          : highlight === "leader" || leaderMode === "pinned_champion"
            ? COL.lime
            : COL.cyan;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.2, hubR * 0.42), 0, TWO_PI);
      ctx.fill();
    } else {
      ctx.fillStyle = d.crashed
        ? "rgba(251, 113, 133, 0.3)"
        : isElite && (highlight === "elites" || hasOverlay(overlays, "elites"))
          ? "rgba(74, 222, 128, 0.5)"
          : "rgba(34, 211, 238, 0.24)";
      ctx.fill();
    }

    // RF link-drop dashed signal ring on leader
    if (isLeader && d.lastDropActive) {
      ctx.strokeStyle = COL.amber;
      ctx.lineWidth = 1.4;
      ctx.setLineDash(DASH_FINE);
      ctx.beginPath();
      ctx.arc(0, 0, hubR + 6 + (frame % 10) * 0.7, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);
    }

    // Thrust force vector arrows (overlay: vectors / highlight: thrust)
    const showThrust = isLeader && (highlight === "thrust" || hasOverlay(overlays, "vectors"));
    if (showThrust && !d.crashed) {
      const bright = highlight === "thrust";
      const maxVecLen = scale * 1.15;
      const drawThrustVec = (nx, eff, label, dead) => {
        if (dead) return;
        const len = Math.max(8, eff * maxVecLen);
        const y0 = -beamH * 0.6;
        const y1 = y0 - len;
        ctx.strokeStyle = bright ? COL.cyan : "rgba(34, 211, 238, 0.72)";
        ctx.fillStyle = bright ? COL.cyan : "rgba(34, 211, 238, 0.72)";
        ctx.lineWidth = bright ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.moveTo(nx, y0);
        ctx.lineTo(nx, y1);
        ctx.stroke();
        drawArrowHead(ctx, nx, y1, 0, -1, bright ? 8 : 6);
        if (bright) {
          ctx.font = FONT_MONO_9;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(`${label} ${(eff * PHYSICS_CONSTANTS.maxThrust).toFixed(1)}N`, nx, y1 - 3);
        }
      };
      drawThrustVec(-halfW, effL, "FL", leftDead);
      drawThrustVec(halfW, effR, "FR", false);
    }

    // Command vs Actual Spool-Lag Bars beside nozzles (overlay: lag / highlight: lag)
    const showLag = isLeader && (highlight === "lag" || hasOverlay(overlays, "lag"));
    if (showLag) {
      const bright = highlight === "lag";
      const barW = bright ? 6.5 : 4.5;
      const barH = Math.max(24, scale * 0.68);
      const drawSpoolBar = (bx, cmd, act, dead) => {
        const by = -barH * 0.5;
        ctx.fillStyle = "rgba(11, 15, 22, 0.8)";
        ctx.fillRect(bx, by, barW, barH);
        ctx.strokeStyle = bright ? "rgba(245, 158, 11, 0.75)" : "rgba(108, 126, 153, 0.55)";
        ctx.lineWidth = 0.9;
        ctx.strokeRect(bx, by, barW, barH);

        const actH = (dead ? 0 : clamp(act, 0, 1)) * barH;
        const cmdH = clamp(cmd, 0, 1) * barH;

        // Amber lag gap between command and actual
        if (Math.abs(cmdH - actH) > 0.8) {
          const gapTop = by + barH - Math.max(cmdH, actH);
          const gapH = Math.abs(cmdH - actH);
          ctx.fillStyle = bright ? "rgba(245, 158, 11, 0.88)" : "rgba(245, 158, 11, 0.55)";
          ctx.fillRect(bx + 1, gapTop, barW - 2, gapH);
        }

        // Actual spool bar
        ctx.fillStyle = dead ? COL.red : COL.cyan;
        ctx.fillRect(bx + 1, by + barH - actH, barW - 2, actH);

        // Command tick line
        const cmdY = by + barH - cmdH;
        ctx.strokeStyle = COL.textPrimary;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(bx - 1.5, cmdY);
        ctx.lineTo(bx + barW + 1.5, cmdY);
        ctx.stroke();
      };
      drawSpoolBar(-halfW - nozzleW - barW - 5, d.tLCmd, effL, leftDead);
      drawSpoolBar(halfW + nozzleW + 5, d.tRCmd, effR, false);
    }

    // Torque lever-arm (0.6 m) bracket when `torque` is highlighted
    if (isLeader && highlight === "torque") {
      const bracketY = -hubR - 14;
      ctx.strokeStyle = COL.amber;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-halfW, bracketY - 3);
      ctx.lineTo(-halfW, bracketY + 3);
      ctx.moveTo(-halfW, bracketY);
      ctx.lineTo(halfW, bracketY);
      ctx.moveTo(halfW, bracketY - 3);
      ctx.lineTo(halfW, bracketY + 3);
      ctx.moveTo(0, bracketY - 4);
      ctx.lineTo(0, bracketY + 4);
      ctx.stroke();

      ctx.font = FONT_MONO_9;
      ctx.fillStyle = COL.amber;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("0.6m", -halfW * 0.5, bracketY - 3);
      ctx.fillText("0.6m", halfW * 0.5, bracketY - 3);
    }

    ctx.restore();
  }

  // --- World-space analytical overlays attached to the leader ---
  function drawLeaderOverlays(d, target, simConfig, frame, highlight, overlays, leaderMode, leaderFitness, sensorBuf, elitismCount) {
    const sx = toScreenX(d.x);
    const sy = toScreenY(d.y);
    const tx = toScreenX(target.x);
    const ty = toScreenY(target.y);
    const halfW = Math.max(12, PHYSICS_CONSTANTS.leverArm * scale);
    const leftDead = Boolean(simConfig.killLeftThruster) || (simConfig.leftThrusterScale !== undefined && simConfig.leftThrusterScale <= 0.01);
    const leftScale = leftDead ? 0.0 : simConfig.leftThrusterScale !== undefined ? simConfig.leftThrusterScale : 1.0;

    // 1. Overfit dashed tether from locked origin (0,0) to leader
    if (highlight === "overfit" || simConfig.sabotage === "overfitting") {
      const ox = toScreenX(0);
      const oy = toScreenY(0);
      ctx.strokeStyle = "rgba(232, 121, 249, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash(DASH_MED);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);
    }

    // 2. Delta X / Delta Y orthogonal offset vectors
    const showDelta = highlight === "delta_xy" || hasOverlay(overlays, "delta_xy");
    if (showDelta) {
      const bright = highlight === "delta_xy";
      const dist = Math.hypot(target.x - d.x, target.y - d.y);
      if (dist > 0.08 || bright) {
        ctx.strokeStyle = bright ? COL.cyan : "rgba(34, 211, 238, 0.42)";
        ctx.lineWidth = bright ? 1.8 : 1.1;
        ctx.setLineDash(DASH_FINE);
        ctx.beginPath();
        // Horizontal leg (Δx)
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, sy);
        // Vertical leg (Δy)
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash(DASH_NONE);

        // Right-angle corner square at (tx, sy)
        if (Math.abs(tx - sx) > 10 && Math.abs(ty - sy) > 10) {
          const cornerX = tx > sx ? -6 : 6;
          const cornerY = ty > sy ? 6 : -6;
          ctx.strokeStyle = bright ? COL.cyan : "rgba(34, 211, 238, 0.45)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(tx + cornerX, sy);
          ctx.lineTo(tx + cornerX, sy + cornerY);
          ctx.lineTo(tx, sy + cornerY);
          ctx.stroke();
        }

        if (bright || dist > 0.35) {
          ctx.font = FONT_MONO_10;
          ctx.fillStyle = bright ? COL.cyan : "rgba(34, 211, 238, 0.78)";
          ctx.textAlign = "center";
          ctx.textBaseline = ty > sy ? "bottom" : "top";
          ctx.fillText(`Δx ${(target.x - d.x).toFixed(2)}m`, (sx + tx) * 0.5, sy + (ty > sy ? -4 : 4));
          ctx.textAlign = tx > sx ? "left" : "right";
          ctx.textBaseline = "middle";
          ctx.fillText(`Δy ${(target.y - d.y).toFixed(2)}m`, tx + (tx > sx ? 6 : -6), (sy + ty) * 0.5);
        }
      }
    }

    // 3. Protractor arc for Tilt (θ)
    const showTheta = highlight === "theta" || hasOverlay(overlays, "theta_arc");
    if (showTheta) {
      const bright = highlight === "theta";
      const arcR = halfW + (bright ? 18 : 13);
      // Vertical straight-up reference line (-π/2 in screen coords)
      ctx.strokeStyle = bright ? "rgba(245, 158, 11, 0.65)" : "rgba(245, 158, 11, 0.3)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash(DASH_THETA);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy - arcR - 8);
      ctx.stroke();

      // Drone up axis line
      ctx.strokeStyle = bright ? COL.amber : "rgba(245, 158, 11, 0.5)";
      ctx.setLineDash(DASH_NONE);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.sin(d.theta) * (arcR + 6), sy - Math.cos(d.theta) * (arcR + 6));
      ctx.stroke();

      // Angle sector fill & arc
      const startA = -HALF_PI;
      const endA = -HALF_PI + d.theta;
      const ccw = d.theta < 0;
      ctx.fillStyle = bright ? "rgba(245, 158, 11, 0.22)" : "rgba(245, 158, 11, 0.1)";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, arcR, startA, endA, ccw);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = bright ? COL.amber : "rgba(245, 158, 11, 0.72)";
      ctx.lineWidth = bright ? 2 : 1.3;
      ctx.beginPath();
      ctx.arc(sx, sy, arcR, startA, endA, ccw);
      ctx.stroke();

      if (bright || Math.abs(d.theta) > 0.08) {
        const deg = d.theta * RAD_TO_DEG;
        ctx.font = FONT_MONO_10;
        ctx.fillStyle = COL.amber;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(`θ ${deg >= 0 ? "+" : ""}${deg.toFixed(0)}°`, sx + Math.sin(d.theta * 0.5) * (arcR + 12), sy - Math.cos(d.theta * 0.5) * (arcR + 12));
      }
    }

    // 4. Curved Torque Arrow around CoM
    if (highlight === "torque") {
      const effL = d.tL * leftScale;
      const tau = (effL - d.tR) * PHYSICS_CONSTANTS.maxThrust * PHYSICS_CONSTANTS.leverArm;
      const torqueR = halfW + 22;
      const dir = tau >= 0 ? 1 : -1;
      const magFrac = clamp(Math.abs(tau) / (PHYSICS_CONSTANTS.maxThrust * PHYSICS_CONSTANTS.leverArm), 0.15, 1);
      const sweep = magFrac * 1.45;
      const a0 = -HALF_PI - dir * 0.35;
      const a1 = a0 + dir * sweep;

      ctx.strokeStyle = COL.amber;
      ctx.fillStyle = COL.amber;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sx, sy, torqueR, a0, a1, dir < 0);
      ctx.stroke();

      const ex = sx + Math.cos(a1) * torqueR;
      const ey = sy + Math.sin(a1) * torqueR;
      drawArrowHead(ctx, ex, ey, -Math.sin(a1) * dir, Math.cos(a1) * dir, 8);

      drawBadge(
        ctx,
        `τ ${tau >= 0 ? "+" : ""}${tau.toFixed(2)} N·m`,
        sx,
        sy + halfW + 26,
        "rgba(245, 158, 11, 0.16)",
        "rgba(245, 158, 11, 0.75)",
        COL.amber,
        "center",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // 5. Curved Angular Velocity Arrow (ω)
    const showOmega = highlight === "omega" || hasOverlay(overlays, "omega");
    if (showOmega) {
      const bright = highlight === "omega";
      const omR = halfW + (bright ? 24 : 17);
      const dir = d.omega >= 0 ? 1 : -1;
      const magFrac = clamp(Math.abs(d.omega) / 4.0, 0.12, 1.0);
      if (bright || Math.abs(d.omega) > 0.18) {
        const sweep = 0.45 + magFrac * 1.2;
        const a0 = dir > 0 ? -0.35 : Math.PI + 0.35;
        const a1 = a0 + dir * sweep;

        ctx.strokeStyle = bright ? COL.magenta : "rgba(232, 121, 249, 0.65)";
        ctx.fillStyle = bright ? COL.magenta : "rgba(232, 121, 249, 0.65)";
        ctx.lineWidth = bright ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, omR, a0, a1, dir < 0);
        ctx.stroke();

        const ex = sx + Math.cos(a1) * omR;
        const ey = sy + Math.sin(a1) * omR;
        drawArrowHead(ctx, ex, ey, -Math.sin(a1) * dir, Math.cos(a1) * dir, bright ? 7.5 : 5.5);

        if (bright || Math.abs(d.omega) > 0.45) {
          ctx.font = FONT_MONO_10;
          ctx.textAlign = dir > 0 ? "left" : "right";
          ctx.textBaseline = "middle";
          ctx.fillText(`ω ${d.omega >= 0 ? "+" : ""}${d.omega.toFixed(1)} r/s`, sx + dir * (omR + 8), sy + 6);
        }
      }
    }

    // 6. Velocity & Air-Drag Damping Vector
    const showDrag = highlight === "drag" || hasOverlay(overlays, "drag");
    if (showDrag) {
      const bright = highlight === "drag";
      const spd = Math.hypot(d.vx, d.vy);
      if (spd > 0.12 || bright) {
        const vScale = Math.min(72, spd * 20);
        const ux = spd > 0.001 ? d.vx / spd : 1;
        const uy = spd > 0.001 ? -d.vy / spd : 0; // Canvas Y-down
        if (spd > 0.12) {
          // Subtle velocity arrow
          const vxEnd = sx + ux * vScale;
          const vyEnd = sy + uy * vScale;
          ctx.strokeStyle = "rgba(159, 176, 199, 0.45)";
          ctx.fillStyle = "rgba(159, 176, 199, 0.45)";
          ctx.lineWidth = 1.25;
          ctx.setLineDash(DASH_FINE);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(vxEnd, vyEnd);
          ctx.stroke();
          ctx.setLineDash(DASH_NONE);
          drawArrowHead(ctx, vxEnd, vyEnd, ux, uy, 5);

          // Opposing drag damping vector (-linearDrag * v, visually scaled)
          const dragLin = simConfig.linearDrag || 0;
          if (dragLin > 0.0001) {
            const dLen = clamp(vScale * 0.65 * (0.4 + dragLin * 22), 10, 56);
            const dxEnd = sx - ux * dLen;
            const dyEnd = sy - uy * dLen;
            ctx.strokeStyle = bright ? COL.amber : "rgba(245, 158, 11, 0.72)";
            ctx.fillStyle = bright ? COL.amber : "rgba(245, 158, 11, 0.72)";
            ctx.lineWidth = bright ? 2.4 : 1.7;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(dxEnd, dyEnd);
            ctx.stroke();
            drawArrowHead(ctx, dxEnd, dyEnd, -ux, -uy, bright ? 7.5 : 5.5);

            if (bright) {
              ctx.font = FONT_MONO_9;
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              ctx.fillText("DRAG", dxEnd, dyEnd - 4);
            }
          }
        }
        if (bright) {
          drawBadge(
            ctx,
            `DRAG ${(simConfig.linearDrag || 0).toFixed(2)} · DAMP ${(simConfig.angularDamping || 0).toFixed(2)}`,
            sx,
            sy + halfW + 30,
            "rgba(245, 158, 11, 0.16)",
            "rgba(245, 158, 11, 0.72)",
            COL.amber,
            "center",
            arenaLeft, arenaRight, arenaTop, arenaBottom
          );
        }
      }
    }

    // 7. Leader Spotlight Ring & Crosshair
    const showLeaderRing = highlight === "leader" || hasOverlay(overlays, "leader") || hasOverlay(overlays, "leader_badge");
    if (showLeaderRing) {
      const bright = highlight === "leader";
      const isPinned = leaderMode === "pinned_champion";
      const pulse = bright ? 2.5 * Math.sin(frame * 0.16) : 0;
      const r = halfW + (bright ? 15 : 10) + pulse;
      ctx.strokeStyle = bright
        ? (isPinned ? COL.lime : COL.cyan)
        : (isPinned ? "rgba(74, 222, 128, 0.42)" : "rgba(34, 211, 238, 0.35)");
      ctx.lineWidth = bright ? 2.2 : 1.25;
      ctx.setLineDash(bright ? DASH_NONE : DASH_FINE);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);

      if (bright) {
        ctx.beginPath();
        ctx.moveTo(sx - r - 6, sy); ctx.lineTo(sx - r + 4, sy);
        ctx.moveTo(sx + r - 4, sy); ctx.lineTo(sx + r + 6, sy);
        ctx.moveTo(sx, sy - r - 6); ctx.lineTo(sx, sy - r + 4);
        ctx.moveTo(sx, sy + r - 4); ctx.lineTo(sx, sy + r + 6);
        ctx.stroke();
      }
    }

    // 8. Noisy IMU Sensor Crosshair vs True Pose (zero allocation)
    const showImu = highlight === "imu_noise" || ((simConfig.imuNoise || 0) > 0.02 && simConfig.noiseDuringTest);
    if (showImu && sensorBuf && sensorBuf.length >= 6) {
      const bright = highlight === "imu_noise";
      const ws = PHYSICS_CONSTANTS.worldScale;
      // Invert fillSensors mapping: dx = (target.x - x) / ws => x_est = target.x - dx * ws
      const estX = target.x - sensorBuf[0] * ws;
      const estY = target.y - sensorBuf[1] * ws;
      const estSin = clamp(sensorBuf[4], -1, 1);
      const estTheta = Math.asin(estSin);

      const esx = toScreenX(estX);
      const esy = toScreenY(estY);
      const errPx = Math.hypot(esx - sx, esy - sy);

      // Draw error tether between true drone and noisy perceived position
      if (errPx > 1.5 || bright) {
        ctx.strokeStyle = bright ? "rgba(232, 121, 249, 0.85)" : "rgba(232, 121, 249, 0.4)";
        ctx.lineWidth = bright ? 1.4 : 1;
        ctx.setLineDash(DASH_FINE);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(esx, esy);
        ctx.stroke();
        ctx.setLineDash(DASH_NONE);

        // Jittered noisy pose crosshair & tilted horizon bar
        ctx.save();
        ctx.translate(esx, esy);
        ctx.rotate(estTheta);
        ctx.strokeStyle = bright ? COL.magenta : "rgba(232, 121, 249, 0.62)";
        ctx.lineWidth = bright ? 1.8 : 1.25;
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.85, 0);
        ctx.lineTo(halfW * 0.85, 0);
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }

      if (bright) {
        drawBadge(
          ctx,
          (simConfig.imuNoise || 0) > 0.01
            ? `IMU NOISE σ=${(simConfig.imuNoise * PHYSICS_CONSTANTS.imuNoiseScale).toFixed(2)}`
            : "IMU NOISE σ=0.00 (CLEAN)",
          esx,
          esy - 22,
          "rgba(232, 121, 249, 0.16)",
          "rgba(232, 121, 249, 0.72)",
          COL.magenta,
          "center",
          arenaLeft, arenaRight, arenaTop, arenaBottom
        );
      }
    }

    // 9. Pinned-Champion vs Live-Leader pill near leader in swarm mode
    if (simConfig.mode === "swarm") {
      const isPinned = leaderMode === "pinned_champion";
      drawBadge(
        ctx,
        isPinned ? "PINNED #1" : "LIVE LEADER",
        sx,
        sy - halfW - 18,
        isPinned ? "rgba(74, 222, 128, 0.15)" : "rgba(34, 211, 238, 0.15)",
        isPinned ? "rgba(74, 222, 128, 0.65)" : "rgba(34, 211, 238, 0.58)",
        isPinned ? COL.lime : COL.cyan,
        "center",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // 10. Link-drop HOLD indicator badge near leader
    if (d.lastDropActive) {
      drawBadge(
        ctx,
        "RF HOLD",
        sx,
        sy + halfW + 18,
        "rgba(245, 158, 11, 0.18)",
        "rgba(245, 158, 11, 0.72)",
        COL.amber,
        "center",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // 11. Floating Decomposed Fitness Score Card (highlight: fitness)
    if (highlight === "fitness" && leaderFitness) {
      const cardW = 136;
      const cardH = 98;
      let cxCard = sx + halfW + 22;
      if (cxCard + cardW > arenaRight - 6) cxCard = sx - halfW - 22 - cardW;
      let cyCard = sy - cardH * 0.5;
      if (cyCard < arenaTop + 6) cyCard = arenaTop + 6;
      if (cyCard + cardH > arenaBottom - 6) cyCard = arenaBottom - cardH - 6;

      pathRoundRect(ctx, cxCard, cyCard, cardW, cardH, 6);
      ctx.fillStyle = "rgba(11, 15, 22, 0.92)";
      ctx.fill();
      ctx.strokeStyle = COL.cyan;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      const lx = cxCard + 8;
      const rx = cxCard + cardW - 8;
      ctx.font = FONT_MONO_9;
      ctx.textBaseline = "middle";

      const drawRow = (rowY, label, val, col) => {
        ctx.fillStyle = COL.textSecondary;
        ctx.textAlign = "left";
        ctx.fillText(label, lx, rowY);
        ctx.fillStyle = col;
        ctx.textAlign = "right";
        ctx.fillText(`${val >= 0 ? "+" : ""}${val.toFixed(1)}`, rx, rowY);
      };

      const rewardHacked = simConfig.sabotage === "reward_hacking";
      drawRow(cyCard + 13, "UPRIGHT", leaderFitness.upright, rewardHacked ? COL.magenta : COL.lime);
      drawRow(cyCard + 27, "PROX", leaderFitness.proximity, COL.cyan);
      drawRow(cyCard + 41, "SPIN", leaderFitness.spinPenalty, rewardHacked ? COL.magenta : COL.amber);
      drawRow(cyCard + 55, "FUEL", leaderFitness.fuelPenalty, COL.textSecondary);
      drawRow(cyCard + 69, "CRASH", leaderFitness.crashPenalty, leaderFitness.crashPenalty < 0 ? COL.red : COL.textMuted);

      ctx.strokeStyle = COL.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx, cyCard + 78);
      ctx.lineTo(rx, cyCard + 78);
      ctx.stroke();

      ctx.font = FONT_MONO_10;
      drawRow(cyCard + 88, "TOTAL", leaderFitness.total, leaderFitness.total >= 0 ? COL.textPrimary : COL.red);
    }

    // Keep linter happy about unused param in minimal modes
    void elitismCount;
  }

  // --- Corner Status Badges (kept clear of top-left .world-hud-top) ---
  function drawCornerCallouts(snapshot, highlight, overlays) {
    const simConfig = snapshot.simConfig;
    const isSterile = simConfig.profile === "sterile";

    // Top-right: Sim-to-Real gap badge
    if (highlight === "sim_gap" || hasOverlay(overlays, "sim_gap")) {
      const bright = highlight === "sim_gap";
      const text = isSterile
        ? "STERILE · drag=0  α=1.00"
        : "REALISTIC · drag=0.02  α=0.18";
      drawBadge(
        ctx,
        text,
        arenaRight - 8,
        arenaTop + 16,
        isSterile ? (bright ? "rgba(245, 158, 11, 0.24)" : "rgba(245, 158, 11, 0.12)") : (bright ? "rgba(34, 211, 238, 0.22)" : "rgba(11, 15, 22, 0.78)"),
        isSterile ? COL.amber : (bright ? COL.cyan : COL.borderStrong),
        isSterile ? COL.amber : COL.cyan,
        "right",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // Top-right secondary: Fault or Sabotage readout
    if (highlight === "reward_hack" || simConfig.sabotage === "reward_hacking") {
      drawBadge(
        ctx,
        "REWARD HACK: upright=0  spin=0",
        arenaRight - 8,
        arenaTop + (highlight === "sim_gap" || hasOverlay(overlays, "sim_gap") ? 38 : 16),
        "rgba(232, 121, 249, 0.2)",
        COL.magenta,
        COL.magenta,
        "right",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    } else if (highlight === "mutation") {
      const preset = SABOTAGE_PRESETS[simConfig.sabotage] || SABOTAGE_PRESETS.none;
      drawBadge(
        ctx,
        `MUTATION σ=${preset.mutationSigma.toFixed(2)} · p=${Math.round(preset.mutationRate * 100)}%`,
        arenaRight - 8,
        arenaTop + (highlight === "sim_gap" || hasOverlay(overlays, "sim_gap") ? 38 : 16),
        "rgba(245, 158, 11, 0.18)",
        COL.amber,
        COL.amber,
        "right",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    } else if (simConfig.killLeftThruster) {
      drawBadge(
        ctx,
        "FAULT: LEFT NOZZLE DEAD (0%)",
        arenaRight - 8,
        arenaTop + (highlight === "sim_gap" || hasOverlay(overlays, "sim_gap") ? 38 : 16),
        "rgba(251, 113, 133, 0.2)",
        COL.red,
        COL.red,
        "right",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // Bottom-left: Elites or Domain Randomization indicator
    if (highlight === "elites") {
      const k = snapshot.elitismCount !== undefined ? snapshot.elitismCount : 6;
      drawBadge(
        ctx,
        `TOP ${k} ELITES SURVIVE`,
        arenaLeft + 8,
        arenaBottom - 20,
        "rgba(74, 222, 128, 0.16)",
        COL.lime,
        COL.lime,
        "left",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    } else if (highlight === "domain_rand") {
      drawBadge(
        ctx,
        simConfig.noiseDuringTrain
          ? "DOMAIN RAND: TRAINING IN NOISE"
          : "DOMAIN RAND: SPAWN / TARGET / WIND",
        arenaLeft + 8,
        arenaBottom - 20,
        "rgba(34, 211, 238, 0.16)",
        COL.cyan,
        COL.cyan,
        "left",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }

    // Bottom-right: Generation pulse badge
    if (highlight === "generation" || genFlashAlpha > 0.05) {
      drawBadge(
        ctx,
        `GEN ${snapshot.generation}`,
        arenaRight - 8,
        arenaBottom - 20,
        genFlashAlpha > 0.1 ? "rgba(34, 211, 238, 0.28)" : "rgba(11, 15, 22, 0.85)",
        COL.cyan,
        COL.textPrimary,
        "right",
        arenaLeft, arenaRight, arenaTop, arenaBottom
      );
    }
  }

  // --- Main Render Entrypoint ---
  function render(snapshot) {
    if (!snapshot) return;
    const simConfig = snapshot.simConfig;
    const target = snapshot.target || cachedTarget;
    const highlight = snapshot.activeHighlight || null;
    const overlays = snapshot.activeOverlays || null;
    const frame = snapshot.frame || 0;
    const leaderState = snapshot.leaderState;
    const generation = snapshot.generation || 1;
    const elitismCount = snapshot.elitismCount !== undefined ? snapshot.elitismCount : 6;

    // Cache target & mode for pointer hit testing
    cachedTarget.x = target.x;
    cachedTarget.y = target.y;
    cachedMode = simConfig.mode;

    // Detect generation reset flash
    if (lastGeneration !== -1 && generation !== lastGeneration) {
      genFlashAlpha = 1.0;
    }
    lastGeneration = generation;
    if (genFlashAlpha > 0) {
      genFlashAlpha = Math.max(0, genFlashAlpha - 0.04);
    }

    // Detect leader crash / edge contact flash
    if (leaderState) {
      const nearEdge =
        Math.abs(leaderState.x) > PHYSICS_CONSTANTS.arenaHalfW - 0.18 ||
        Math.abs(leaderState.y) > PHYSICS_CONSTANTS.arenaHalfH - 0.18;
      if (leaderState.crashed || nearEdge) {
        edgeFlashAlpha = Math.min(1.0, edgeFlashAlpha + 0.28);
      } else if (edgeFlashAlpha > 0) {
        edgeFlashAlpha = Math.max(0, edgeFlashAlpha - 0.055);
      }
    } else if (edgeFlashAlpha > 0) {
      edgeFlashAlpha = Math.max(0, edgeFlashAlpha - 0.055);
    }

    // Advance deterministic wind streak drift only when sim advances (or gently on pause)
    const windStrength = simConfig.crosswind || 0;
    const windAccel = leaderState ? leaderState.lastWindAccel || 0 : 0;
    if (windStrength > 0.01 && frame !== lastFrameSeen) {
      windDrift += (2.0 + windStrength * 8.5) * (1 + Math.min(0.6, Math.abs(windAccel) * 0.2));
    }

    // Emit & step fault particles for dead left nozzle
    if (leaderState && frame !== lastFrameSeen) {
      emitFaultParticles(leaderState, frame, Boolean(simConfig.killLeftThruster));
    }
    lastFrameSeen = frame;

    // 1. Arena grid, wind streaks, domain envelope, borders
    drawArena(simConfig, frame, windAccel, highlight, overlays, leaderState);

    // 2. Draggable target waypoint ring
    drawTarget(target, frame, simConfig.mode, highlight, simConfig);

    // 3. Leader fading trajectory trail (ring buffer)
    drawTrail(
      snapshot.trailX,
      snapshot.trailY,
      snapshot.trailHead || 0,
      snapshot.trailCount || 0,
      snapshot.trailCap || 0,
      simConfig.mode === "swarm" && snapshot.leaderMode === "pinned_champion",
      Boolean(leaderState && leaderState.crashed)
    );

    // 4. Translucent ghost swarm (39 ghosts)
    if (simConfig.mode === "swarm" && snapshot.states) {
      const states = snapshot.states;
      const leaderIdx = snapshot.leaderIndex || 0;
      for (let i = 0; i < states.length; i++) {
        if (i === leaderIdx) continue;
        const isElite = snapshot.eliteMask ? snapshot.eliteMask[i] === 1 : i < elitismCount;
        drawDrone(states[i], false, isElite, simConfig, frame, i, highlight, overlays, snapshot.leaderMode);
      }
    }

    // 5. Left-thruster fault sparks & smoke behind/around leader
    drawFaultParticles();

    // 6. High-contrast opaque leader drone on top
    if (leaderState) {
      const leaderIdx = snapshot.leaderIndex || 0;
      const leaderIsElite =
        simConfig.mode === "swarm" &&
        (snapshot.eliteMask ? snapshot.eliteMask[leaderIdx] === 1 : leaderIdx < elitismCount);
      drawDrone(
        leaderState,
        true,
        leaderIsElite,
        simConfig,
        frame,
        snapshot.leaderIndex || 0,
        highlight,
        overlays,
        snapshot.leaderMode
      );

      // 7. Analytical overlays anchored to leader
      const activeSensorBuf =
        simConfig.mode === "swarm" && snapshot.leaderPolicy && snapshot.leaderPolicy.lastInputs
          ? snapshot.leaderPolicy.lastInputs
          : snapshot.sensorBuf;
      drawLeaderOverlays(
        leaderState,
        target,
        simConfig,
        frame,
        highlight,
        overlays,
        snapshot.leaderMode,
        snapshot.leaderFitness,
        activeSensorBuf,
        elitismCount
      );
    }

    // 8. Corner callout badges (clear of .world-hud-top)
    drawCornerCallouts(snapshot, highlight, overlays);
  }

  resize();

  return {
    render,
    resize,
    hitTestTarget,
    getTargetWorldCoords,
  };
}
