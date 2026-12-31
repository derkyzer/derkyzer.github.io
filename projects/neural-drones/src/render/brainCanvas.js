/**
 * Live 6 -> H -> 2 neural policy visualizer with signed edge rendering,
 * pruning masks, real-time node activations, hover weight inspection,
 * and zero-allocation hot render loop.
 *
 * Flat weight layout (from src/engine/mlp.js):
 *   [W1 (H * 6 row-major), b1 (H), W2 (2 * H row-major), b2 (2)]
 */

import { MLP_CONSTANTS } from "../contracts.js";

// Dark engineering workbench palette (mirrors styles/tokens.css)
const COL_BG_BADGE = "rgba(9, 12, 16, 0.88)";
const COL_BORDER = "#1d2636";
const COL_BORDER_STRONG = "#2d3a52";
const COL_TEXT = "#edf2f7";
const COL_TEXT_SEC = "#9fb0c7";
const COL_TEXT_MUTED = "#6c7e99";
const COL_CYAN = "#22d3ee";
const COL_LIME = "#4ade80";
const COL_MAGENTA = "#e879f9";
const COL_AMBER = "#f59e0b";
const COL_NODE_BASE = "#111722";
const COL_NODE_CORE = "#0b0f16";

const INPUT_LABELS = MLP_CONSTANTS.inputLabels; // ["dx", "dy", "vx", "vy", "sin(θ)", "ω"]
const OUTPUT_LABELS = MLP_CONSTANTS.outputLabels; // ["tL", "tR"]
const INPUT_SIZE = MLP_CONSTANTS.inputSize; // 6
const OUTPUT_SIZE = MLP_CONSTANTS.outputSize; // 2
const SIN_THETA_IDX = 4;
const LEFT_THRUSTER_IDX = 0;

const DASH_PRUNED = [3, 3];
const DASH_NONE = [];

const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hasOverlay(overlays, token) {
  if (!overlays) return false;
  for (let i = 0; i < overlays.length; i++) {
    if (overlays[i] === token) return true;
  }
  return false;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    const ex = px - x1;
    const ey = py - y1;
    return Math.sqrt(ex * ex + ey * ey);
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return Math.sqrt(ex * ex + ey * ey);
}

function drawRoundRect(ctx, x, y, rw, rh, r) {
  const rr = Math.min(r, rw * 0.5, rh * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + rw - rr, y);
  ctx.quadraticCurveTo(x + rw, y, x + rw, y + rr);
  ctx.lineTo(x + rw, y + rh - rr);
  ctx.quadraticCurveTo(x + rw, y + rh, x + rw - rr, y + rh);
  ctx.lineTo(x + rr, y + rh);
  ctx.quadraticCurveTo(x, y + rh, x, y + rh - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function createBrainRenderer(canvas) {
  const ctx = canvas.getContext("2d");

  let w = 1;
  let h = 1;
  let layoutW = -1;
  let layoutH = -1;
  let layoutHidden = -1;

  // Cached node positions (resized only when hiddenSize grows)
  const inX = new Float32Array(INPUT_SIZE);
  const inY = new Float32Array(INPUT_SIZE);
  const outX = new Float32Array(OUTPUT_SIZE);
  const outY = new Float32Array(OUTPUT_SIZE);
  let hidX = new Float32Array(64);
  let hidY = new Float32Array(64);
  let hidActiveFlag = new Uint8Array(64);

  // Cached radii & geometry metrics
  let inR = 9;
  let hidR = 7;
  let outR = 11;
  let hidCols = 1;
  let outBarW = 46;
  let outBarH = 7;
  let compact = false;
  let topBarY = 18;
  let topPad = 28;
  let botPad = 14;
  let fontSizeLabel = 10;
  let fontSizeBadge = 9.5;
  let fontSizeBar = 9.5;

  // Pointer hover inspection state (mutated in place, zero allocation)
  let pointerInside = false;
  let pointerX = -9999;
  let pointerY = -9999;
  const hover = {
    kind: 0, // 0=none, 1=inNode, 2=hidNode, 3=outNode, 4=w1Edge, 5=w2Edge
    i: -1,
    j: -1,
    flatIdx: -1,
    x: 0,
    y: 0,
  };

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    pointerX = e.clientX - rect.left;
    pointerY = e.clientY - rect.top;
    pointerInside = true;
  }

  function onPointerLeave() {
    pointerInside = false;
    hover.kind = 0;
  }

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("pointercancel", onPointerLeave);

  function ensureHiddenCapacity(count) {
    if (hidX.length < count) {
      hidX = new Float32Array(count);
      hidY = new Float32Array(count);
      hidActiveFlag = new Uint8Array(count);
    }
  }

  function computeLayout(hiddenSize) {
    ensureHiddenCapacity(hiddenSize);
    layoutW = w;
    layoutH = h;
    layoutHidden = hiddenSize;

    compact = w < 290 || h < 175;
    topBarY = compact ? 15 : 18;
    topPad = compact ? 24 : 30;
    botPad = compact ? 10 : 14;

    fontSizeLabel = compact ? 9 : 10;
    fontSizeBadge = compact ? 8.5 : 9.5;
    fontSizeBar = compact ? 8.5 : 9.5;

    const usableH = Math.max(48, h - topPad - botPad);
    const centerY = topPad + usableH * 0.5;

    // Horizontal bands for labels, input column, hidden cluster, output column, output bars
    const leftLabelW = compact ? 42 : 50;
    outBarW = compact ? 30 : Math.min(54, Math.max(36, w * 0.14));
    outBarH = compact ? 6 : 7;
    const rightColW = outBarW + (compact ? 26 : 34);

    // Input radii & positions
    inR = clamp(Math.min(usableH / 16.5, compact ? 7.5 : 10), 4.8, 10.5);
    const inputX = Math.max(leftLabelW + inR, w * 0.17);

    // Output radii & positions
    outR = clamp(Math.min(usableH / 12, compact ? 9 : 12.5), 6.5, 13);
    const outputX = Math.min(w - rightColW - outR, w * 0.78);

    // Input nodes evenly spaced vertically
    const inSpan = usableH * (compact ? 0.86 : 0.84);
    const inTop = centerY - inSpan * 0.5;
    const inStep = INPUT_SIZE > 1 ? inSpan / (INPUT_SIZE - 1) : 0;
    for (let j = 0; j < INPUT_SIZE; j++) {
      inX[j] = inputX;
      inY[j] = inTop + j * inStep;
    }

    // Output nodes evenly spaced symmetrically
    const outGap = Math.min(usableH * 0.44, compact ? 46 : 68);
    outX[0] = outputX;
    outY[0] = centerY - outGap * 0.5;
    outX[1] = outputX;
    outY[1] = centerY + outGap * 0.5;

    // Hidden layer columnization for H in {4, 12, 32, 64}
    const midX = (inputX + outputX) * 0.5;
    const availMidW = Math.max(30, outputX - inputX - 28);

    if (hiddenSize <= 14) {
      hidCols = 1;
    } else if (hiddenSize <= 32) {
      hidCols = usableH < 280 ? 2 : 1;
    } else {
      hidCols = usableH < 340 ? 4 : 2;
    }

    const rowsPerCol = Math.ceil(hiddenSize / hidCols);
    const colGap = hidCols === 1 ? 0 : Math.min(availMidW / (hidCols + 0.8), hidCols === 4 ? 26 : 36);
    const totalColsW = (hidCols - 1) * colGap;

    const hidSpan = usableH * (hiddenSize >= 32 ? 0.92 : hiddenSize <= 4 ? 0.56 : 0.88);
    const rowStep = rowsPerCol > 1 ? hidSpan / (rowsPerCol - 1) : 0;
    const maxRByRow = rowsPerCol > 1 ? rowStep * 0.39 : 11;
    const maxRByCol = hidCols > 1 ? colGap * 0.34 : 11;
    const baseCap = hiddenSize <= 4 ? 10 : hiddenSize <= 12 ? 7.2 : hiddenSize <= 32 ? 4.4 : 3.4;
    hidR = clamp(Math.min(baseCap, maxRByRow, maxRByCol), 2.1, 10.5);

    const colTop = centerY - hidSpan * 0.5;
    const startColX = midX - totalColsW * 0.5;

    for (let i = 0; i < hiddenSize; i++) {
      const col = Math.floor(i / rowsPerCol);
      const row = i - col * rowsPerCol;
      const inThisCol = col === hidCols - 1 ? hiddenSize - col * rowsPerCol : rowsPerCol;
      const stagger = hidCols > 1 && (col & 1) === 1 ? rowStep * 0.16 : 0;
      const colCenterAdjust = inThisCol < rowsPerCol ? ((rowsPerCol - inThisCol) * rowStep) * 0.5 : 0;
      hidX[i] = startColX + col * colGap;
      hidY[i] = colTop + colCenterAdjust + row * rowStep + stagger * (rowsPerCol > 4 ? 1 : 0);
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(rect.width));
    h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layoutW = -1; // Force relayout on next render
  }

  function updateHoverTarget(policy, H, w1Off, w2Off) {
    hover.kind = 0;
    if (!pointerInside) return;

    const px = pointerX;
    const py = pointerY;
    if (px < 0 || py < 0 || px > w || py > h) return;

    // 1. Check nodes first (generous touch/mouse margin)
    const inHit = inR + 6;
    const inHitSq = inHit * inHit;
    let bestSq = inHitSq;
    for (let j = 0; j < INPUT_SIZE; j++) {
      const dx = px - inX[j];
      const dy = py - inY[j];
      const dSq = dx * dx + dy * dy;
      if (dSq < bestSq) {
        bestSq = dSq;
        hover.kind = 1;
        hover.i = j;
        hover.j = -1;
        hover.flatIdx = -1;
        hover.x = inX[j];
        hover.y = inY[j];
      }
    }

    const outHit = outR + 6;
    const outHitSq = outHit * outHit;
    if (hover.kind === 0) {
      bestSq = outHitSq;
      for (let o = 0; o < OUTPUT_SIZE; o++) {
        const dx = px - outX[o];
        const dy = py - outY[o];
        const dSq = dx * dx + dy * dy;
        if (dSq < bestSq) {
          bestSq = dSq;
          hover.kind = 3;
          hover.i = o;
          hover.j = -1;
          hover.flatIdx = (policy.meta ? policy.meta.b2Offset : H * 8 + H) + o;
          hover.x = outX[o];
          hover.y = outY[o];
        }
      }
    }

    if (hover.kind === 0) {
      const hidHit = Math.max(5.5, hidR + (H >= 32 ? 2.8 : 4.5));
      bestSq = hidHit * hidHit;
      for (let i = 0; i < H; i++) {
        const dx = px - hidX[i];
        const dy = py - hidY[i];
        const dSq = dx * dx + dy * dy;
        if (dSq < bestSq) {
          bestSq = dSq;
          hover.kind = 2;
          hover.i = i;
          hover.j = -1;
          hover.flatIdx = (policy.meta ? policy.meta.b1Offset : H * 6) + i;
          hover.x = hidX[i];
          hover.y = hidY[i];
        }
      }
    }

    if (hover.kind !== 0) return;

    // 2. Otherwise find nearest edge (W1 or W2)
    let bestDist = H >= 32 ? 4.5 : 7.0;
    for (let i = 0; i < H; i++) {
      const hx = hidX[i];
      const hy = hidY[i];
      const row = w1Off + i * INPUT_SIZE;
      for (let j = 0; j < INPUT_SIZE; j++) {
        const d = distToSegment(px, py, inX[j], inY[j], hx, hy);
        if (d < bestDist) {
          bestDist = d;
          hover.kind = 4;
          hover.i = i;
          hover.j = j;
          hover.flatIdx = row + j;
          hover.x = (inX[j] + hx) * 0.5;
          hover.y = (inY[j] + hy) * 0.5;
        }
      }
    }

    for (let o = 0; o < OUTPUT_SIZE; o++) {
      const ox = outX[o];
      const oy = outY[o];
      const row = w2Off + o * H;
      for (let i = 0; i < H; i++) {
        const d = distToSegment(px, py, hidX[i], hidY[i], ox, oy);
        if (d < bestDist) {
          bestDist = d;
          hover.kind = 5;
          hover.i = o;
          hover.j = i;
          hover.flatIdx = row + i;
          hover.x = (hidX[i] + ox) * 0.5;
          hover.y = (hidY[i] + oy) * 0.5;
        }
      }
    }
  }

  function renderPill(text, anchorX, anchorY, borderColor, textColor) {
    ctx.font = `600 ${fontSizeBadge}px ${FONT_MONO}`;
    const padX = 6;
    const ph = compact ? 16 : 18;
    const tw = ctx.measureText(text).width;
    const pw = tw + padX * 2;
    let px = anchorX - pw * 0.5;
    let py = anchorY - ph - 8;
    if (px < 4) px = 4;
    if (px + pw > w - 4) px = w - pw - 4;
    if (py < 4) py = Math.min(h - ph - 4, anchorY + 10);

    drawRoundRect(ctx, px, py, pw, ph, 4);
    ctx.fillStyle = COL_BG_BADGE;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, px + padX, py + ph * 0.5 + 0.5);
  }

  function renderTopBadgeRight(text, borderColor, textColor) {
    ctx.font = `600 ${fontSizeBadge}px ${FONT_MONO}`;
    const padX = 6;
    const ph = 16;
    const tw = ctx.measureText(text).width;
    const pw = tw + padX * 2;
    const px = Math.max(4, w - pw - 8);
    const py = topBarY - ph * 0.5;

    drawRoundRect(ctx, px, py, pw, ph, 4);
    ctx.fillStyle = COL_BG_BADGE;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, px + padX, py + ph * 0.5 + 0.5);
  }

  function renderParamExplosionBadge(H, totalParams) {
    const curIs12 = H === 12;
    const curIs64 = H === 64;
    const bh = compact ? 32 : 36;
    const bw = Math.min(w - 16, compact ? 168 : 204);
    const bx = Math.max(8, (w - bw) * 0.5);
    const by = Math.max(topPad + 2, h - bh - 6);

    drawRoundRect(ctx, bx, by, bw, bh, 5);
    ctx.fillStyle = COL_BG_BADGE;
    ctx.fill();
    ctx.strokeStyle = COL_AMBER;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const barX = bx + 8;
    const barMaxW = bw - 16;
    const w12 = Math.max(8, (110 / 578) * barMaxW);
    const w64 = barMaxW;

    ctx.font = `600 ${fontSizeBadge}px ${FONT_MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = curIs12 ? COL_CYAN : COL_TEXT_SEC;
    ctx.fillText(curIs12 ? "H=12: 110 params *" : "H=12: 110", barX, by + 4);

    ctx.textAlign = "right";
    ctx.fillStyle = curIs64 ? COL_MAGENTA : COL_TEXT_SEC;
    ctx.fillText(curIs64 ? "H=64: 578 params *" : "H=64: 578", bx + bw - 8, by + 4);

    // Visual ratio bars
    const row1Y = by + (compact ? 17 : 20);
    const row2Y = by + (compact ? 24 : 27);
    ctx.fillStyle = "#1d2636";
    ctx.fillRect(barX, row1Y, barMaxW, 4);
    ctx.fillRect(barX, row2Y, barMaxW, 4);

    ctx.fillStyle = curIs12 ? COL_CYAN : "rgba(34, 211, 238, 0.45)";
    ctx.fillRect(barX, row1Y, w12, 4);
    ctx.fillStyle = curIs64 ? COL_MAGENTA : "rgba(232, 121, 249, 0.45)";
    ctx.fillRect(barX, row2Y, w64, 4);

    if (!curIs12 && !curIs64) {
      const wCur = clamp(totalParams / 578, 0.03, 1) * barMaxW;
      ctx.fillStyle = COL_AMBER;
      ctx.fillRect(barX, row1Y, wCur, 4);
    }
  }

  function render(snapshot) {
    if (w < 20 || h < 20) return;
    ctx.clearRect(0, 0, w, h);

    const policy = snapshot && snapshot.leaderPolicy;
    if (!policy) return;

    const H = policy.hiddenSize;
    if (layoutW !== w || layoutH !== h || layoutHidden !== H) {
      computeLayout(H);
    }

    const meta = policy.meta;
    const w1Off = meta ? meta.w1Offset : 0;
    const b1Off = meta ? meta.b1Offset : H * INPUT_SIZE;
    const w2Off = meta ? meta.w2Offset : b1Off + H;
    const b2Off = meta ? meta.b2Offset : w2Off + OUTPUT_SIZE * H;
    const totalParams = meta ? meta.totalParams : b2Off + OUTPUT_SIZE;

    const eff = policy.effectiveWeights;
    const raw = policy.weights;
    const mask = policy.pruneMask;
    const lastIn = policy.lastInputs;
    const lastHid = policy.lastHidden;
    const lastOut = policy.lastOutputs;
    const tel = policy.lastTelemetry;

    const hl = snapshot.activeHighlight || null;
    const ov = snapshot.activeOverlays || null;
    const hlWeights = hl === "weights";
    const hlBiases = hl === "biases";
    const hlAct = hl === "activations";
    const hlParams = hl === "params";
    const hlSinEdge = hl === "sin_theta_edge" || hasOverlay(ov, "sin_theta_edge");
    const hlParamExp = hl === "param_explosion";
    const hlSparsity = hl === "sparsity";

    // Deterministic gentle pulse phase (no Date.now allocations)
    const framePhase = ((snapshot.frame || 0) * 0.085) % (Math.PI * 2);
    const pulse = 0.5 + 0.5 * Math.sin(framePhase);

    const override = snapshot.quantConfig && snapshot.quantConfig.weightOverride
      ? snapshot.quantConfig.weightOverride
      : null;
    const overrideIdx = override ? override.index : -1;

    // Update hover target before drawing so edges/nodes highlight crisply
    updateHoverTarget(policy, H, w1Off, w2Off);

    // Precompute which hidden nodes have an active sin(theta) -> h -> tL pathway
    let maxAbsW = 0.8;
    const effLen = eff.length;
    for (let k = 0; k < effLen; k++) {
      const a = Math.abs(eff[k]);
      if (a > maxAbsW) maxAbsW = a;
    }
    const invMaxW = 1 / maxAbsW;

    if (hlSinEdge) {
      const w2LeftRow = w2Off + LEFT_THRUSTER_IDX * H;
      for (let i = 0; i < H; i++) {
        const idx1 = w1Off + i * INPUT_SIZE + SIN_THETA_IDX;
        const idx2 = w2LeftRow + i;
        const active1 = !mask || mask[idx1] !== 0;
        const active2 = !mask || mask[idx2] !== 0;
        const mag = active1 && active2 ? Math.abs(eff[idx1] * eff[idx2]) : 0;
        hidActiveFlag[i] = mag > 0.08 ? 1 : 0;
      }
    }

    // Scale base edge alpha so dense H=32 / H=64 graphs stay crisp and legible
    const baseEdgeAlphaScale = H <= 4 ? 0.92 : H <= 12 ? 0.72 : H <= 32 ? 0.42 : 0.28;
    const maxEdgeW = H <= 4 ? 2.8 : H <= 12 ? 2.4 : H <= 32 ? 1.55 : 1.15;
    const minEdgeW = H <= 12 ? 0.65 : 0.5;

    // --- PASS 1: PRUNED EDGES (faded & dashed) ---
    let prunedCountDraw = 0;
    if (mask) {
      ctx.setLineDash(DASH_PRUNED);
      const prunedAlpha = hlSparsity
        ? 0.52 + 0.25 * pulse
        : hlSinEdge
          ? 0.06
          : H <= 12
            ? 0.22
            : 0.1;
      ctx.strokeStyle = hlSparsity ? COL_AMBER : COL_TEXT_MUTED;
      ctx.lineWidth = hlSparsity ? 1.15 : 0.75;
      ctx.globalAlpha = prunedAlpha;
      ctx.beginPath();

      for (let i = 0; i < H; i++) {
        const hx = hidX[i];
        const hy = hidY[i];
        const row = w1Off + i * INPUT_SIZE;
        for (let j = 0; j < INPUT_SIZE; j++) {
          const idx = row + j;
          if (mask[idx] === 0) {
            ctx.moveTo(inX[j], inY[j]);
            ctx.lineTo(hx, hy);
            prunedCountDraw++;
          }
        }
      }
      for (let o = 0; o < OUTPUT_SIZE; o++) {
        const ox = outX[o];
        const oy = outY[o];
        const row = w2Off + o * H;
        for (let i = 0; i < H; i++) {
          const idx = row + i;
          if (mask[idx] === 0) {
            ctx.moveTo(hidX[i], hidY[i]);
            ctx.lineTo(ox, oy);
            prunedCountDraw++;
          }
        }
      }
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);
    }

    // --- PASS 2: ACTIVE EDGES (W1 & W2) ---
    const dimForFocus = hlSinEdge || hlBiases || hlSparsity;
    const pulseBoost = hlWeights ? 0.24 * pulse : 0;

    // W1 edges (input -> hidden)
    for (let i = 0; i < H; i++) {
      const hx = hidX[i];
      const hy = hidY[i];
      const row = w1Off + i * INPUT_SIZE;
      for (let j = 0; j < INPUT_SIZE; j++) {
        const idx = row + j;
        if (mask && mask[idx] === 0) continue;
        const val = eff[idx];
        const absV = Math.abs(val);
        if (absV < 1e-4) continue;
        const norm = clamp(absV * invMaxW, 0, 1);

        const isOverride = idx === overrideIdx;
        const isSinPath = hlSinEdge && j === SIN_THETA_IDX && hidActiveFlag[i] === 1;
        const isHoverEdge = hover.kind === 4 && hover.flatIdx === idx;
        const isHoverNodeEdge =
          (hover.kind === 1 && hover.i === j) || (hover.kind === 2 && hover.i === i);

        let alpha = (0.14 + norm * 0.78) * baseEdgeAlphaScale + pulseBoost * norm;
        let lw = minEdgeW + norm * (maxEdgeW - minEdgeW);
        let col = val >= 0 ? COL_LIME : COL_MAGENTA;

        if (isSinPath) {
          alpha = clamp(0.72 + norm * 0.28, 0, 1);
          lw = Math.max(lw + 1.1, 1.9);
        } else if (dimForFocus && !isOverride) {
          alpha *= hlSinEdge ? 0.14 : hlSparsity ? 0.38 : 0.45;
        }
        if (hlWeights && !dimForFocus) {
          alpha = clamp(alpha * (1.05 + 0.35 * pulse), 0, 0.96);
          lw *= 1.08 + 0.18 * pulse;
        }
        if (isHoverNodeEdge) {
          alpha = clamp(alpha + 0.38, 0, 1);
          lw += 0.6;
        }
        if (isOverride) {
          col = COL_AMBER;
          alpha = 1;
          lw = Math.max(lw, 2.5);
        }
        if (isHoverEdge) {
          col = COL_CYAN;
          alpha = 1;
          lw = Math.max(lw + 1.1, 2.6);
        }

        ctx.globalAlpha = clamp(alpha, 0.03, 1);
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(inX[j], inY[j]);
        ctx.lineTo(hx, hy);
        ctx.stroke();
      }
    }

    // W2 edges (hidden -> output)
    for (let o = 0; o < OUTPUT_SIZE; o++) {
      const ox = outX[o];
      const oy = outY[o];
      const row = w2Off + o * H;
      for (let i = 0; i < H; i++) {
        const idx = row + i;
        if (mask && mask[idx] === 0) continue;
        const val = eff[idx];
        const absV = Math.abs(val);
        if (absV < 1e-4) continue;
        const norm = clamp(absV * invMaxW, 0, 1);

        const isOverride = idx === overrideIdx;
        const isSinPath = hlSinEdge && o === LEFT_THRUSTER_IDX && hidActiveFlag[i] === 1;
        const isHoverEdge = hover.kind === 5 && hover.flatIdx === idx;
        const isHoverNodeEdge =
          (hover.kind === 3 && hover.i === o) || (hover.kind === 2 && hover.i === i);

        let alpha = (0.18 + norm * 0.8) * (H <= 12 ? 0.85 : baseEdgeAlphaScale * 1.18) + pulseBoost * norm;
        let lw = minEdgeW + norm * (maxEdgeW - minEdgeW) * 1.05;
        let col = val >= 0 ? COL_LIME : COL_MAGENTA;

        if (isSinPath) {
          alpha = clamp(0.75 + norm * 0.25, 0, 1);
          lw = Math.max(lw + 1.2, 2.0);
        } else if (dimForFocus && !isOverride) {
          alpha *= hlSinEdge ? 0.14 : hlSparsity ? 0.38 : 0.45;
        }
        if (hlWeights && !dimForFocus) {
          alpha = clamp(alpha * (1.05 + 0.35 * pulse), 0, 0.96);
          lw *= 1.08 + 0.18 * pulse;
        }
        if (isHoverNodeEdge) {
          alpha = clamp(alpha + 0.4, 0, 1);
          lw += 0.65;
        }
        if (isOverride) {
          col = COL_AMBER;
          alpha = 1;
          lw = Math.max(lw, 2.5);
        }
        if (isHoverEdge) {
          col = COL_CYAN;
          alpha = 1;
          lw = Math.max(lw + 1.1, 2.6);
        }

        ctx.globalAlpha = clamp(alpha, 0.03, 1);
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(hidX[i], hidY[i]);
        ctx.lineTo(ox, oy);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;

    // --- PASS 3: INPUT NODES (6) ---
    ctx.textBaseline = "middle";
    for (let j = 0; j < INPUT_SIZE; j++) {
      const x = inX[j];
      const y = inY[j];
      const act = lastIn ? clamp(lastIn[j], -1, 1) : 0;
      const absA = Math.abs(act);
      const isSin = hlSinEdge && j === SIN_THETA_IDX;
      const isHoverNode = hover.kind === 1 && hover.i === j;
      const isHoverEnd = hover.kind === 4 && hover.j === j;

      if (hlAct || isSin || isHoverNode || isHoverEnd) {
        const glowR = inR + (hlAct ? 3.5 + 2.5 * pulse : 4.5);
        ctx.globalAlpha = hlAct ? 0.25 + 0.2 * absA : 0.36;
        ctx.fillStyle = isSin ? COL_AMBER : act >= 0 ? COL_LIME : COL_MAGENTA;
        ctx.beginPath();
        ctx.arc(x, y, glowR, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Node body
      ctx.beginPath();
      ctx.arc(x, y, inR, 0, Math.PI * 2);
      ctx.fillStyle = COL_NODE_BASE;
      ctx.fill();

      // Activation fill core
      if (absA > 0.02) {
        ctx.globalAlpha = 0.24 + absA * 0.72;
        ctx.fillStyle = act >= 0 ? COL_LIME : COL_MAGENTA;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.8, (inR - 1.4) * (0.35 + 0.65 * absA)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Node border
      ctx.beginPath();
      ctx.arc(x, y, inR, 0, Math.PI * 2);
      ctx.strokeStyle = isHoverNode || isHoverEnd ? COL_CYAN : isSin ? COL_AMBER : hlAct ? COL_TEXT : COL_BORDER_STRONG;
      ctx.lineWidth = isSin || isHoverNode ? 2 : 1.15;
      ctx.stroke();

      // Label to left of input node
      ctx.font = `${isSin ? "700" : "500"} ${fontSizeLabel}px ${FONT_MONO}`;
      ctx.textAlign = "right";
      ctx.fillStyle = isSin ? COL_AMBER : isHoverNode ? COL_CYAN : hlAct ? COL_TEXT : COL_TEXT_SEC;
      ctx.fillText(INPUT_LABELS[j], x - inR - 5, y + 0.5);

      // Tiny inline activation bar when `activations` highlighted
      if (hlAct && !compact) {
        const bw = 22;
        const bx = x - inR - 5 - bw;
        if (bx > 3) {
          ctx.fillStyle = COL_BORDER;
          ctx.fillRect(bx, y + 7.5, bw, 2.5);
          ctx.fillStyle = act >= 0 ? COL_LIME : COL_MAGENTA;
          const mid = bx + bw * 0.5;
          const fw = (bw * 0.5) * absA;
          ctx.fillRect(act >= 0 ? mid : mid - fw, y + 7.5, fw, 2.5);
        }
      }
    }

    // --- PASS 4: HIDDEN NODES (H) ---
    for (let i = 0; i < H; i++) {
      const x = hidX[i];
      const y = hidY[i];
      const act = lastHid ? clamp(lastHid[i], -1, 1) : 0;
      const absA = Math.abs(act);
      const bias = eff[b1Off + i];
      const absB = Math.abs(bias);
      const isSinHid = hlSinEdge && hidActiveFlag[i] === 1;
      const isHoverNode = hover.kind === 2 && hover.i === i;
      const isHoverEnd =
        (hover.kind === 4 && hover.i === i) || (hover.kind === 5 && hover.j === i);

      // Activation glow halo
      if ((hlAct && absA > 0.1) || isSinHid || isHoverNode || isHoverEnd) {
        ctx.globalAlpha = isHoverNode || isHoverEnd ? 0.5 : isSinHid ? 0.3 : 0.16 + 0.22 * absA;
        ctx.fillStyle = isHoverNode || isHoverEnd ? COL_CYAN : isSinHid ? COL_AMBER : act >= 0 ? COL_LIME : COL_MAGENTA;
        ctx.beginPath();
        ctx.arc(x, y, hidR + (H >= 32 ? 2.1 : 3.2), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Bias ring (spotlighted sharply during `biases` highlight)
      if (hlBiases) {
        const bNorm = clamp(absB * invMaxW, 0.2, 1);
        ctx.globalAlpha = 0.45 + 0.5 * bNorm * (0.7 + 0.3 * pulse);
        ctx.strokeStyle = COL_AMBER;
        ctx.lineWidth = H <= 12 ? 1.8 + bNorm : 1.25;
        ctx.beginPath();
        ctx.arc(x, y, hidR + (H <= 12 ? 2.6 : 1.6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Node body
      ctx.beginPath();
      ctx.arc(x, y, hidR, 0, Math.PI * 2);
      ctx.fillStyle = COL_NODE_CORE;
      ctx.fill();

      // Signed activation fill
      if (absA > 0.02) {
        ctx.globalAlpha = 0.25 + absA * 0.72;
        ctx.fillStyle = act >= 0 ? COL_LIME : COL_MAGENTA;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.2, (hidR - (H >= 32 ? 0.4 : 1.1)) * (0.35 + 0.65 * absA)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Border stroke (subtle amber tint for strong biases when H <= 12)
      ctx.beginPath();
      ctx.arc(x, y, hidR, 0, Math.PI * 2);
      if (isHoverNode || isHoverEnd) {
        ctx.strokeStyle = COL_CYAN;
        ctx.lineWidth = 1.6;
      } else if (hlBiases) {
        ctx.strokeStyle = COL_AMBER;
        ctx.lineWidth = 1.3;
      } else if (isSinHid) {
        ctx.strokeStyle = COL_AMBER;
        ctx.lineWidth = 1.4;
      } else if (H <= 12 && absB > 0.35) {
        ctx.strokeStyle = COL_AMBER;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.05;
      } else {
        ctx.strokeStyle = COL_BORDER_STRONG;
        ctx.lineWidth = H >= 32 ? 0.6 : 0.9;
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // --- PASS 5: OUTPUT NODES (2) + LIVE NUMERIC BARS ---
    for (let o = 0; o < OUTPUT_SIZE; o++) {
      const x = outX[o];
      const y = outY[o];
      const val = lastOut ? clamp(lastOut[o], 0, 1) : 0;
      const bias = eff[b2Off + o];
      const isLeftHl = hlSinEdge && o === LEFT_THRUSTER_IDX;
      const isHoverNode = hover.kind === 3 && hover.i === o;
      const isHoverEnd = hover.kind === 5 && hover.i === o;

      if (hlAct || isLeftHl || isHoverNode || isHoverEnd) {
        ctx.globalAlpha = isLeftHl ? 0.38 : hlAct ? 0.2 + 0.3 * val : 0.4;
        ctx.fillStyle = isLeftHl ? COL_AMBER : COL_CYAN;
        ctx.beginPath();
        ctx.arc(x, y, outR + 4 + (hlAct ? 2 * pulse : 0), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (hlBiases) {
        ctx.globalAlpha = 0.65 + 0.35 * pulse;
        ctx.strokeStyle = COL_AMBER;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x, y, outR + 3.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.arc(x, y, outR, 0, Math.PI * 2);
      ctx.fillStyle = COL_NODE_BASE;
      ctx.fill();

      // Cyan thrust fill
      ctx.globalAlpha = 0.2 + val * 0.8;
      ctx.fillStyle = COL_CYAN;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, (outR - 1.6) * (0.28 + 0.72 * val)), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.beginPath();
      ctx.arc(x, y, outR, 0, Math.PI * 2);
      ctx.strokeStyle = isHoverNode || isHoverEnd ? COL_CYAN : isLeftHl || hlBiases ? COL_AMBER : COL_CYAN;
      ctx.lineWidth = isLeftHl || hlBiases || isHoverNode ? 2.1 : 1.35;
      ctx.stroke();

      // Output label centered inside node
      ctx.font = `700 ${compact ? 8 : 9}px ${FONT_MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COL_TEXT;
      ctx.fillText(OUTPUT_LABELS[o], x, y + 0.5);

      // Live numeric bar & value readout to the right
      const barX = x + outR + 6;
      const barY = y - outBarH * 0.5 + 4;
      ctx.fillStyle = COL_BORDER;
      ctx.fillRect(barX, barY, outBarW, outBarH);
      ctx.fillStyle = isLeftHl ? COL_AMBER : COL_CYAN;
      ctx.fillRect(barX, barY, outBarW * val, outBarH);
      ctx.strokeStyle = hlAct ? COL_CYAN : COL_BORDER_STRONG;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(barX, barY, outBarW, outBarH);

      ctx.font = `600 ${fontSizeBar}px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = hlAct || isLeftHl ? COL_TEXT : COL_TEXT_SEC;
      ctx.fillText(val.toFixed(2), barX, barY - 2);

      // Bias indicator below bar when `biases` highlighted
      if (hlBiases) {
        ctx.font = `600 ${fontSizeBadge}px ${FONT_MONO}`;
        ctx.textBaseline = "top";
        ctx.fillStyle = COL_AMBER;
        ctx.fillText(`b${bias >= 0 ? "+" : ""}${bias.toFixed(2)}`, barX, barY + outBarH + 3);
      }
    }

    // --- PASS 6: TOP HEADER / TOPOLOGY & CONTEXT BADGES ---
    const topoText = `6→${H}→2 · ${totalParams}p`;
    if (hlParams) {
      ctx.font = `700 ${fontSizeBadge + 0.5}px ${FONT_MONO}`;
      const padX = 7;
      const tw = ctx.measureText(topoText).width;
      drawRoundRect(ctx, 6, topBarY - 9, tw + padX * 2, 18, 4);
      ctx.fillStyle = "rgba(34, 211, 238, 0.16)";
      ctx.fill();
      ctx.strokeStyle = COL_CYAN;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.fillStyle = COL_TEXT;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(topoText, 6 + padX, topBarY + 0.5);
    } else {
      ctx.font = `600 ${fontSizeBadge}px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COL_TEXT_MUTED;
      ctx.fillText(topoText, 8, topBarY);
    }

    // Right context badge
    if (hlSinEdge) {
      renderTopBadgeRight("sin(θ) → H → tL", COL_AMBER, COL_AMBER);
    } else if (hlSparsity) {
      const active = tel ? tel.activeWeights : totalParams - prunedCountDraw;
      const total = tel ? tel.totalWeights : totalParams;
      const pct = total > 0 ? Math.round(((total - active) / total) * 100) : 0;
      renderTopBadgeRight(`${active}/${total} active (${pct}% pruned)`, COL_AMBER, COL_AMBER);
    } else if (hlBiases) {
      renderTopBadgeRight(`Biases: ${H + OUTPUT_SIZE}`, COL_AMBER, COL_AMBER);
    } else if (hlWeights) {
      renderTopBadgeRight(`Weights: ${H * INPUT_SIZE + H * OUTPUT_SIZE}`, COL_LIME, COL_LIME);
    } else if (hlAct) {
      renderTopBadgeRight("Live Activations", COL_CYAN, COL_CYAN);
    } else if (override) {
      renderTopBadgeRight(`Override #${override.index}: ${override.value.toFixed(2)}`, COL_AMBER, COL_AMBER);
    } else if (prunedCountDraw > 0 && !compact) {
      const active = tel ? tel.activeWeights : totalParams - prunedCountDraw;
      const total = tel ? tel.totalWeights : totalParams;
      renderTopBadgeRight(`${active}/${total} active`, COL_BORDER_STRONG, COL_TEXT_SEC);
    }

    if (hlParamExp) {
      renderParamExplosionBadge(H, totalParams);
    }

    // --- PASS 7: HOVER INSPECTION PILL ---
    if (hover.kind !== 0) {
      let label = "";
      let borderCol = COL_CYAN;
      let textCol = COL_TEXT;

      if (hover.kind === 1) {
        const val = lastIn ? lastIn[hover.i] : 0;
        label = `${INPUT_LABELS[hover.i]} = ${val >= 0 ? "+" : ""}${val.toFixed(3)}`;
      } else if (hover.kind === 2) {
        const act = lastHid ? lastHid[hover.i] : 0;
        const b = eff[hover.flatIdx];
        label = `h${hover.i} = ${act.toFixed(2)} · b1=${b >= 0 ? "+" : ""}${b.toFixed(3)}`;
        borderCol = COL_AMBER;
      } else if (hover.kind === 3) {
        const act = lastOut ? lastOut[hover.i] : 0;
        const b = eff[hover.flatIdx];
        label = `b2[${OUTPUT_LABELS[hover.i]}] = ${b >= 0 ? "+" : ""}${b.toFixed(3)} · out=${act.toFixed(2)}`;
        borderCol = COL_AMBER;
      } else if (hover.kind === 4) {
        const isPruned = mask && mask[hover.flatIdx] === 0;
        const val = isPruned ? raw[hover.flatIdx] : eff[hover.flatIdx];
        const status = isPruned ? "pruned" : "active";
        label = `W1[h${hover.i}, ${INPUT_LABELS[hover.j]}] = ${val >= 0 ? "+" : ""}${val.toFixed(3)} (${status})`;
        borderCol = isPruned ? COL_TEXT_MUTED : val >= 0 ? COL_LIME : COL_MAGENTA;
        textCol = isPruned ? COL_TEXT_SEC : COL_TEXT;
      } else if (hover.kind === 5) {
        const isPruned = mask && mask[hover.flatIdx] === 0;
        const val = isPruned ? raw[hover.flatIdx] : eff[hover.flatIdx];
        const status = isPruned ? "pruned" : "active";
        label = `W2[${OUTPUT_LABELS[hover.i]}, h${hover.j}] = ${val >= 0 ? "+" : ""}${val.toFixed(3)} (${status})`;
        borderCol = isPruned ? COL_TEXT_MUTED : val >= 0 ? COL_LIME : COL_MAGENTA;
        textCol = isPruned ? COL_TEXT_SEC : COL_TEXT;
      }

      if (label) {
        renderPill(label, hover.x, hover.y, borderCol, textCol);
      }
    }
  }

  resize();
  return { render, resize };
}
