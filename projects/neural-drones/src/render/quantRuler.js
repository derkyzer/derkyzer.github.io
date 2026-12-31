/**
 * Live quantization number-line ruler & MCU SRAM budget visualizer.
 *
 * Strictly READ-ONLY on the policy instance: reads policy.weights,
 * policy.effectiveWeights, policy.pruneMask, and policy.lastTelemetry
 * directly without calling prepareEffectiveWeights().
 */

import { MCU_TARGETS, MLP_CONSTANTS } from "../contracts.js";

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
const COL_RED = "#fb7185";
const COL_TRACK = "#0b0f16";

const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';
const DASH_PRUNED = [2, 2];
const DASH_NONE = [];

// Log10 byte scale for MCU SRAM budget bars (16 B .. 1 MB)
const LOG_MIN_BYTES = Math.log10(16);
const LOG_MAX_BYTES = Math.log10(1048576);
const LOG_SPAN = LOG_MAX_BYTES - LOG_MIN_BYTES;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function logNorm(bytes) {
  if (bytes <= 16) return 0;
  return clamp((Math.log10(bytes) - LOG_MIN_BYTES) / LOG_SPAN, 0, 1);
}

function formatBytesShort(b) {
  if (b >= 1024) {
    const kb = b / 1024;
    return kb >= 100 ? `${Math.round(kb)}K` : `${kb.toFixed(1)}K`;
  }
  return `${Math.round(b)}B`;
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

function hashOffset(i) {
  // Deterministic pseudo-random offset in [-1, 1] so weight dots never flicker
  const x = Math.sin((i + 1) * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function createQuantRuler(canvas) {
  const ctx = canvas.getContext("2d");

  let w = 1;
  let h = 1;
  let layoutW = -1;
  let layoutH = -1;

  // Cached layout geometry
  let compact = false;
  let tinyH = false;
  let padX = 18;
  let plotW = 100;
  let topBarY = 14;
  let bracketY = 34;
  let rawLaneY = 60;
  let rawJitterH = 8;
  let rulerY = 82;
  let tickHMajor = 10;
  let tickHMinor = 4;
  let sramTopY = 112;
  let sramRowH = 14;
  let sramBarH = 6;
  let fontLabel = 9.5;
  let fontSmall = 8.5;

  // Pre-allocated deterministic jitter buffer (grows only if param count > 600)
  let dotJitter = new Float32Array(600);
  for (let i = 0; i < dotJitter.length; i++) {
    dotJitter[i] = hashOffset(i);
  }

  function ensureJitterCapacity(n) {
    if (dotJitter.length >= n) return;
    dotJitter = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      dotJitter[i] = hashOffset(i);
    }
  }

  // Pre-allocated cached gradient for FP32 ruler (rebuilt only on resize)
  let fp32Grad = null;

  function computeLayout() {
    layoutW = w;
    layoutH = h;
    compact = w < 290 || h < 165;
    tinyH = h < 140;

    padX = compact ? 14 : 20;
    plotW = Math.max(40, w - padX * 2);
    fontLabel = compact ? 8.5 : 9.5;
    fontSmall = compact ? 7.8 : 8.5;

    topBarY = tinyH ? 11 : 14;
    bracketY = tinyH ? 28 : compact ? 33 : 38;

    const rulerSectionTop = bracketY + (tinyH ? 12 : 16);
    const sramBlockH = tinyH ? 46 : compact ? 54 : Math.min(68, Math.max(54, h * 0.36));
    sramTopY = Math.max(rulerSectionTop + 34, h - sramBlockH - (tinyH ? 3 : 5));
    const rulerAvail = Math.max(26, sramTopY - rulerSectionTop);

    rawLaneY = rulerSectionTop + rulerAvail * 0.28;
    rawJitterH = clamp(rulerAvail * 0.14, 3, 9);
    rulerY = rulerSectionTop + rulerAvail * 0.68;
    tickHMajor = tinyH ? 7 : 10;
    tickHMinor = tinyH ? 3.5 : 5;

    const sramInnerH = h - sramTopY - (tinyH ? 14 : 18);
    sramRowH = Math.max(10.5, sramInnerH / MCU_TARGETS.length);
    sramBarH = clamp(sramRowH * 0.44, 4.5, 7);

    // Rebuild cached FP32 continuous gradient
    fp32Grad = ctx.createLinearGradient(padX, 0, padX + plotW, 0);
    fp32Grad.addColorStop(0, COL_MAGENTA);
    fp32Grad.addColorStop(0.5, "#334155");
    fp32Grad.addColorStop(1, COL_LIME);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(rect.width));
    h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layoutW = -1;
  }

  function renderPillLeft(text, borderColor, textColor) {
    ctx.font = `700 ${fontLabel}px ${FONT_MONO}`;
    const pad = 6;
    const ph = tinyH ? 14 : 16;
    const tw = ctx.measureText(text).width;
    const pw = tw + pad * 2;
    drawRoundRect(ctx, 6, topBarY - ph * 0.5, pw, ph, 4);
    ctx.fillStyle = COL_BG_BADGE;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 6 + pad, topBarY + 0.5);
    return 6 + pw;
  }

  function renderPillRight(text, borderColor, textColor, leftEnd) {
    ctx.font = `600 ${fontSmall}px ${FONT_MONO}`;
    const pad = 6;
    const ph = tinyH ? 14 : 16;
    const tw = ctx.measureText(text).width;
    const maxW = Math.max(40, w - leftEnd - 12);
    const pw = Math.min(maxW, tw + pad * 2);
    const px = Math.max(leftEnd + 6, w - pw - 6);
    drawRoundRect(ctx, px, topBarY - ph * 0.5, pw, ph, 4);
    ctx.fillStyle = COL_BG_BADGE;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, px + pad, topBarY + 0.5, Math.max(10, pw - pad * 2));
  }

  function render(snapshot) {
    if (w < 20 || h < 20) return;
    ctx.clearRect(0, 0, w, h);

    const policy = snapshot && snapshot.leaderPolicy;
    if (!policy) return;

    if (layoutW !== w || layoutH !== h) {
      computeLayout();
    }

    const raw = policy.weights;
    const eff = policy.effectiveWeights;
    const mask = policy.pruneMask;
    const tel = policy.lastTelemetry;
    const total = raw.length;
    ensureJitterCapacity(total);

    const precision = (tel && tel.precision) || (snapshot.quantConfig && snapshot.quantConfig.precision) || "fp32";
    const spec = MLP_CONSTANTS.precisionSpecs[precision] || MLP_CONSTANTS.precisionSpecs.fp32;
    const qMax = spec.qMax; // null (fp32), 127 (int8), or 7 (int4)

    const hl = snapshot.activeHighlight || null;
    const hlPrecision = hl === "precision";
    const hlScale = hl === "scale_factor";
    const hlError = hl === "quant_error";
    const hlSparsity = hl === "sparsity";
    const hlSram = hl === "sram_budget";

    const framePhase = ((snapshot.frame || 0) * 0.09) % (Math.PI * 2);
    const pulse = 0.5 + 0.5 * Math.sin(framePhase);

    // Determine symmetric maxAbs range without mutating policy
    let maxAbs = tel && tel.maxAbs > 1e-6 ? tel.maxAbs : 0;
    if (maxAbs <= 1e-6) {
      for (let i = 0; i < total; i++) {
        const a = Math.abs(raw[i]);
        if (a > maxAbs) maxAbs = a;
      }
    }
    if (maxAbs <= 1e-6) maxAbs = 1.0;

    // Optional single-weight override value for live display (read-only)
    const override = snapshot.quantConfig && snapshot.quantConfig.weightOverride
      ? snapshot.quantConfig.weightOverride
      : null;
    const overrideIdx = override ? override.index : -1;
    if (override && Math.abs(override.value) > maxAbs) {
      maxAbs = Math.abs(override.value);
    }

    const scale = qMax !== null ? maxAbs / qMax : 0;
    const invMax = 1 / maxAbs;
    const xCenter = padX + plotW * 0.5;
    const halfPlotW = plotW * 0.5;

    const rawBytes = tel ? tel.rawBytes : Math.ceil(total * spec.bytesPerParam);
    const activeCount = tel ? tel.activeWeights : total;
    const prunedCount = tel ? tel.prunedCount : 0;
    const effectiveBytes = tel ? tel.effectiveBytes : rawBytes;
    const maxQuantErr = tel ? tel.maxQuantError : 0;
    const meanQuantErr = tel ? tel.meanAbsQuantError : 0;
    const threshold = tel ? tel.threshold : 0;

    // --- BAND 1: TOP HEADER PILLS ---
    const levelsText = qMax === null ? "∞ levels" : `${spec.levels} levels`;
    const leftBorder = hlPrecision ? COL_CYAN : precision === "int4" ? COL_AMBER : precision === "int8" ? COL_CYAN : COL_BORDER_STRONG;
    const leftCol = precision === "int4" ? COL_AMBER : precision === "int8" ? COL_CYAN : COL_TEXT;
    const leftEnd = renderPillLeft(`${spec.label} · ${levelsText}`, leftBorder, leftCol);

    if (hlError) {
      renderPillRight(
        `max Δ ${maxQuantErr.toFixed(3)} · avg ${meanQuantErr.toFixed(3)}`,
        COL_MAGENTA,
        COL_MAGENTA,
        leftEnd
      );
    } else if (hlSparsity) {
      const pct = total > 0 ? Math.round((prunedCount / total) * 100) : 0;
      renderPillRight(
        `${activeCount}/${total} active (${pct}% pruned)`,
        COL_AMBER,
        COL_AMBER,
        leftEnd
      );
    } else if (hlPrecision) {
      renderPillRight(
        `${spec.bytesPerParam * 8}-bit grid · ${rawBytes} B`,
        COL_CYAN,
        COL_CYAN,
        leftEnd
      );
    } else if (qMax !== null) {
      renderPillRight(
        compact ? `Δmax ${maxQuantErr.toFixed(3)}` : `max Δ ${maxQuantErr.toFixed(3)} · ${activeCount}/${total}`,
        COL_BORDER_STRONG,
        COL_TEXT_SEC,
        leftEnd
      );
    } else {
      renderPillRight(
        compact ? `max |w| ${maxAbs.toFixed(2)}` : `±${maxAbs.toFixed(2)} · ${activeCount}/${total} active`,
        COL_BORDER_STRONG,
        COL_TEXT_SEC,
        leftEnd
      );
    }

    // --- BAND 2: SCALE BRACKET ABOVE RULER ---
    const bracketCol = hlScale ? COL_AMBER : COL_BORDER_STRONG;
    const bracketAlpha = hlScale ? 0.85 + 0.15 * pulse : 0.9;
    ctx.globalAlpha = bracketAlpha;
    ctx.strokeStyle = bracketCol;
    ctx.lineWidth = hlScale ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(padX, bracketY + 6);
    ctx.lineTo(padX, bracketY);
    ctx.lineTo(padX + plotW, bracketY);
    ctx.lineTo(padX + plotW, bracketY + 6);
    ctx.stroke();

    // Small center tick on bracket
    ctx.beginPath();
    ctx.moveTo(xCenter, bracketY - 2);
    ctx.lineTo(xCenter, bracketY + 4);
    ctx.stroke();

    // Scale label centered with dark backdrop cut-out
    const scaleLabel = qMax !== null
      ? (compact
          ? `scale = ${maxAbs.toFixed(2)}/${qMax} = ${scale.toFixed(4)}`
          : `scale = maxAbs / ${qMax} = ${scale.toFixed(4)}   [-${maxAbs.toFixed(2)}, +${maxAbs.toFixed(2)}]`)
      : `span [-${maxAbs.toFixed(2)}, +${maxAbs.toFixed(2)}] · continuous FP32`;

    ctx.font = `${hlScale ? "700" : "500"} ${fontSmall}px ${FONT_MONO}`;
    const slW = ctx.measureText(scaleLabel).width + 10;
    const slX = xCenter - slW * 0.5;
    ctx.fillStyle = COL_BG_BADGE;
    ctx.fillRect(slX, bracketY - 7, slW, 13);
    if (hlScale) {
      ctx.strokeStyle = COL_AMBER;
      ctx.lineWidth = 1;
      ctx.strokeRect(slX, bracketY - 7, slW, 13);
    }
    ctx.fillStyle = hlScale ? COL_AMBER : COL_TEXT_SEC;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(scaleLabel, xCenter, bracketY - 0.5);
    ctx.globalAlpha = 1;

    // --- BAND 3: RULER AXIS & PRECISION TICK GRID ---
    // Subtle translucent highlight band when `precision` is active
    if (hlPrecision) {
      ctx.fillStyle = precision === "int4" ? "rgba(245, 158, 11, 0.1)" : "rgba(34, 211, 238, 0.1)";
      ctx.fillRect(padX, rulerY - tickHMajor - 2, plotW, tickHMajor * 2 + 4);
    }

    if (qMax === null) {
      // FP32 continuous gradient bar
      const barH = hlPrecision ? 6 : 4;
      ctx.fillStyle = fp32Grad;
      ctx.fillRect(padX, rulerY - barH * 0.5, plotW, barH);
      if (hlPrecision) {
        ctx.strokeStyle = COL_CYAN;
        ctx.lineWidth = 1;
        ctx.strokeRect(padX, rulerY - barH * 0.5, plotW, barH);
      }

      // 5 crisp major reference ticks
      ctx.strokeStyle = COL_TEXT_MUTED;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = -2; k <= 2; k++) {
        const tx = xCenter + (k / 2) * halfPlotW;
        ctx.moveTo(tx, rulerY - tickHMajor * 0.7);
        ctx.lineTo(tx, rulerY + tickHMajor * 0.7);
      }
      ctx.stroke();

      // Axis end & zero labels
      ctx.font = `500 ${fontSmall}px ${FONT_MONO}`;
      ctx.fillStyle = COL_TEXT_MUTED;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText(`-${maxAbs.toFixed(2)}`, padX, rulerY + tickHMajor * 0.8 + 1);
      ctx.textAlign = "center";
      ctx.fillText("0", xCenter, rulerY + tickHMajor * 0.8 + 1);
      ctx.textAlign = "right";
      ctx.fillText(`+${maxAbs.toFixed(2)}`, padX + plotW, rulerY + tickHMajor * 0.8 + 1);
    } else if (qMax === 127) {
      // INT8: 256 discrete levels — show crisp decimated minor ticks so it never muddies
      ctx.strokeStyle = hlPrecision ? COL_CYAN : COL_BORDER_STRONG;
      ctx.lineWidth = hlPrecision ? 1.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(padX, rulerY);
      ctx.lineTo(padX + plotW, rulerY);
      ctx.stroke();

      // Compute clean decimation step so minor ticks stay >= 2.8px apart
      const pxPerTick = plotW / 254;
      const minorStep = pxPerTick >= 2.8 ? 1 : pxPerTick >= 1.4 ? 2 : 4;

      ctx.strokeStyle = hlPrecision ? COL_CYAN : COL_TEXT_MUTED;
      ctx.globalAlpha = hlPrecision ? 0.55 : 0.34;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let q = -127; q <= 127; q += minorStep) {
        if (q % 32 === 0 || q === -127 || q === 127) continue;
        const tx = xCenter + (q / 127) * halfPlotW;
        ctx.moveTo(tx, rulerY - tickHMinor);
        ctx.lineTo(tx, rulerY + tickHMinor);
      }
      ctx.stroke();

      // Major ticks: -127, -96, -64, -32, 0, +32, +64, +96, +127
      ctx.globalAlpha = hlPrecision ? 1 : 0.85;
      ctx.strokeStyle = hlPrecision ? COL_CYAN : COL_TEXT_SEC;
      ctx.lineWidth = hlPrecision ? 1.4 : 1.1;
      ctx.beginPath();
      const majorQs = [-127, -96, -64, -32, 0, 32, 64, 96, 127];
      for (let k = 0; k < majorQs.length; k++) {
        const q = majorQs[k];
        const tx = xCenter + (q / 127) * halfPlotW;
        const th = q === 0 || Math.abs(q) === 127 ? tickHMajor : tickHMajor * 0.72;
        ctx.moveTo(tx, rulerY - th);
        ctx.lineTo(tx, rulerY + th);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Major tick numeric labels
      ctx.font = `500 ${fontSmall}px ${FONT_MONO}`;
      ctx.fillStyle = hlPrecision ? COL_CYAN : COL_TEXT_MUTED;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText("-127", padX, rulerY + tickHMajor + 1);
      ctx.textAlign = "center";
      ctx.fillText("0", xCenter, rulerY + tickHMajor + 1);
      if (plotW >= 210) {
        ctx.fillText("-64", xCenter - (64 / 127) * halfPlotW, rulerY + tickHMajor + 1);
        ctx.fillText("+64", xCenter + (64 / 127) * halfPlotW, rulerY + tickHMajor + 1);
      }
      ctx.textAlign = "right";
      ctx.fillText("+127", padX + plotW, rulerY + tickHMajor + 1);
    } else {
      // INT4: qMax = 7 -> draw every single discrete tick boldly!
      ctx.strokeStyle = hlPrecision ? COL_AMBER : COL_BORDER_STRONG;
      ctx.lineWidth = hlPrecision ? 1.6 : 1.25;
      ctx.beginPath();
      ctx.moveTo(padX, rulerY);
      ctx.lineTo(padX + plotW, rulerY);
      ctx.stroke();

      ctx.strokeStyle = hlPrecision ? COL_AMBER : COL_TEXT_SEC;
      ctx.font = `600 ${fontSmall}px ${FONT_MONO}`;
      ctx.textBaseline = "top";
      ctx.textAlign = "center";

      const showAllLabels = plotW >= 280;
      for (let q = -qMax; q <= qMax; q++) {
        const tx = xCenter + (q / qMax) * halfPlotW;
        const isMajor = q === 0 || q === -qMax || q === qMax || Math.abs(q) === 4;
        const th = isMajor ? tickHMajor : tickHMajor * 0.7;
        ctx.lineWidth = isMajor ? 1.55 : 1.15;
        ctx.beginPath();
        ctx.moveTo(tx, rulerY - th);
        ctx.lineTo(tx, rulerY + th);
        ctx.stroke();

        // Small grid cap dot
        ctx.fillStyle = q === 0 ? COL_TEXT_SEC : COL_AMBER;
        ctx.globalAlpha = hlPrecision ? 0.95 : 0.65;
        ctx.beginPath();
        ctx.arc(tx, rulerY, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        if (showAllLabels || isMajor) {
          ctx.fillStyle = hlPrecision ? COL_AMBER : COL_TEXT_MUTED;
          if (q === -qMax) ctx.textAlign = "left";
          else if (q === qMax) ctx.textAlign = "right";
          else ctx.textAlign = "center";
          ctx.fillText(q > 0 ? `+${q}` : `${q}`, tx, rulerY + tickHMajor + 1);
        }
      }
    }

    // Pruning threshold dashed cut lines when pruned or sparsity highlighted
    if (threshold > 1e-6 && (prunedCount > 0 || hlSparsity)) {
      const thPx = clamp(threshold * invMax, 0, 1) * halfPlotW;
      ctx.setLineDash(DASH_PRUNED);
      ctx.strokeStyle = COL_AMBER;
      ctx.globalAlpha = hlSparsity ? 0.85 : 0.42;
      ctx.lineWidth = hlSparsity ? 1.3 : 1;
      ctx.beginPath();
      ctx.moveTo(xCenter - thPx, rawLaneY - rawJitterH - 2);
      ctx.lineTo(xCenter - thPx, rulerY + tickHMinor + 2);
      ctx.moveTo(xCenter + thPx, rawLaneY - rawJitterH - 2);
      ctx.lineTo(xCenter + thPx, rulerY + tickHMinor + 2);
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);
      ctx.globalAlpha = 1;
    }

    // --- BAND 4: ERROR WHISKERS + RAW FP32 & SNAPPED WEIGHT DOTS ---
    const isDense = total > 200;
    const dotR = isDense ? 1.65 : total > 60 ? 2.15 : 2.6;

    // 4a. Pruned weight dots (gray hollow circles tethered toward 0)
    if (mask && prunedCount > 0) {
      ctx.setLineDash(DASH_PRUNED);
      ctx.strokeStyle = hlSparsity ? COL_AMBER : COL_TEXT_MUTED;
      ctx.globalAlpha = hlSparsity ? 0.42 : 0.14;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let i = 0; i < total; i++) {
        if (mask[i] !== 0) continue;
        const rawV = i === overrideIdx ? override.value : raw[i];
        const rx = xCenter + clamp(rawV * invMax, -1, 1) * halfPlotW;
        const ry = rawLaneY + dotJitter[i] * rawJitterH;
        ctx.moveTo(rx, ry);
        ctx.lineTo(xCenter, rulerY);
      }
      ctx.stroke();
      ctx.setLineDash(DASH_NONE);

      ctx.strokeStyle = hlSparsity ? COL_AMBER : COL_TEXT_MUTED;
      ctx.globalAlpha = hlSparsity ? 0.88 : 0.38;
      ctx.lineWidth = hlSparsity ? 1.2 : 0.9;
      for (let i = 0; i < total; i++) {
        if (mask[i] !== 0) continue;
        const rawV = i === overrideIdx ? override.value : raw[i];
        const rx = xCenter + clamp(rawV * invMax, -1, 1) * halfPlotW;
        const ry = rawLaneY + dotJitter[i] * rawJitterH;
        ctx.beginPath();
        ctx.arc(rx, ry, dotR + (hlSparsity ? 0.7 : 0), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 4b. Whiskers connecting raw FP32 dot -> snapped quantized tick position
    if (qMax !== null) {
      const whiskerBaseAlpha = hlError
        ? 0.78 + 0.2 * pulse
        : isDense
          ? 0.2
          : precision === "int4"
            ? 0.48
            : 0.28;
      ctx.strokeStyle = hlError ? COL_MAGENTA : precision === "int4" ? COL_AMBER : COL_TEXT_MUTED;
      ctx.lineWidth = hlError ? (isDense ? 1.1 : 1.55) : (isDense ? 0.65 : 0.9);
      ctx.globalAlpha = whiskerBaseAlpha;
      ctx.beginPath();
      for (let i = 0; i < total; i++) {
        if (mask && mask[i] === 0) continue;
        const rawV = i === overrideIdx ? override.value : raw[i];
        const effV = eff[i];
        const rx = xCenter + clamp(rawV * invMax, -1, 1) * halfPlotW;
        const sx = xCenter + clamp(effV * invMax, -1, 1) * halfPlotW;
        const ry = rawLaneY + dotJitter[i] * rawJitterH;
        ctx.moveTo(rx, ry);
        ctx.lineTo(sx, rulerY);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 4c. Raw FP32 weight dots (upper lane)
    const rawDotAlpha = hlSparsity ? 0.35 : isDense ? 0.38 : 0.62;
    for (let i = 0; i < total; i++) {
      if (mask && mask[i] === 0) continue;
      const rawV = i === overrideIdx ? override.value : raw[i];
      const rx = xCenter + clamp(rawV * invMax, -1, 1) * halfPlotW;
      const ry = rawLaneY + dotJitter[i] * rawJitterH;
      const isOverride = i === overrideIdx;

      ctx.globalAlpha = isOverride ? 1 : rawDotAlpha;
      ctx.fillStyle = isOverride ? COL_AMBER : rawV >= 0 ? COL_LIME : COL_MAGENTA;
      ctx.beginPath();
      ctx.arc(rx, ry, isOverride ? dotR + 1.8 : dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4d. Snapped effective weight dots along the ruler axis
    const snapDotAlpha = hlSparsity ? 0.42 : isDense ? 0.45 : 0.88;
    const snapColor = qMax === null ? COL_CYAN : precision === "int4" ? COL_AMBER : COL_CYAN;
    for (let i = 0; i < total; i++) {
      if (mask && mask[i] === 0) continue;
      const effV = eff[i];
      const sx = xCenter + clamp(effV * invMax, -1, 1) * halfPlotW;
      const isOverride = i === overrideIdx;

      ctx.globalAlpha = isOverride ? 1 : snapDotAlpha;
      ctx.fillStyle = isOverride ? COL_AMBER : hlError ? COL_MAGENTA : snapColor;
      ctx.beginPath();
      ctx.arc(sx, rulerY, isOverride ? dotR + 2 : isDense ? 1.55 : dotR + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Tiny subtle "FP32" lane label on the left
    if (!tinyH) {
      ctx.font = `500 ${fontSmall - 0.5}px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COL_TEXT_MUTED;
      ctx.fillText("FP32", 5, rawLaneY);
    }

    // --- BAND 5: MCU SRAM BUDGET BARS ---
    const boxX = 5;
    const boxW = w - 10;
    const boxH = h - sramTopY - 3;
    if (hlSram) {
      drawRoundRect(ctx, boxX, sramTopY, boxW, boxH, 5);
      ctx.fillStyle = "rgba(34, 211, 238, 0.08)";
      ctx.fill();
      ctx.strokeStyle = COL_CYAN;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else {
      ctx.strokeStyle = COL_BORDER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(boxX + 4, sramTopY);
      ctx.lineTo(boxX + boxW - 4, sramTopY);
      ctx.stroke();
    }

    // SRAM header row
    const sramHeaderY = sramTopY + (tinyH ? 6.5 : 8.5);
    ctx.font = `700 ${fontSmall}px ${FONT_MONO}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = hlSram ? COL_CYAN : COL_TEXT_MUTED;
    ctx.fillText(compact ? "MCU SRAM (log)" : "MCU SRAM (log scale)", boxX + 6, sramHeaderY);

    ctx.textAlign = "right";
    ctx.fillStyle = hlSram ? COL_TEXT : COL_TEXT_SEC;
    ctx.fillText(
      prunedCount > 0
        ? `${rawBytes}B raw · ${effectiveBytes}B eff`
        : `${rawBytes}B model`,
      boxX + boxW - 6,
      sramHeaderY
    );

    // Track horizontal region
    const nameColW = compact ? 52 : 62;
    const badgeColW = compact ? 60 : 74;
    const trackX = boxX + nameColW + 6;
    const trackW = Math.max(36, boxW - nameColW - badgeColW - 14);
    const rawFrac = logNorm(rawBytes);
    const effFrac = logNorm(effectiveBytes);

    const rowStartY = sramTopY + (tinyH ? 13 : 16);
    for (let m = 0; m < MCU_TARGETS.length; m++) {
      const mcu = MCU_TARGETS[m];
      const ry = rowStartY + m * sramRowH + sramRowH * 0.5;
      const limitFrac = logNorm(mcu.sramBytes);
      const fitsRaw = rawBytes <= mcu.sramBytes;
      const fitsEff = effectiveBytes <= mcu.sramBytes;

      // MCU name
      ctx.font = `600 ${fontSmall}px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = hlSram ? COL_TEXT : COL_TEXT_SEC;
      ctx.fillText(mcu.name, boxX + 6, ry + 0.5);

      // Track background
      const by = ry - sramBarH * 0.5;
      ctx.fillStyle = COL_TRACK;
      ctx.fillRect(trackX, by, trackW, sramBarH);
      ctx.strokeStyle = COL_BORDER;
      ctx.lineWidth = 0.7;
      ctx.strokeRect(trackX, by, trackW, sramBarH);

      // Raw bytes bar
      const rawW = Math.max(2, rawFrac * trackW);
      ctx.fillStyle = fitsRaw ? "rgba(34, 211, 238, 0.32)" : "rgba(251, 113, 133, 0.48)";
      ctx.fillRect(trackX, by, rawW, sramBarH);

      // Effective (pruned) inner bar
      const effW = Math.max(2, effFrac * trackW);
      ctx.fillStyle = fitsRaw ? COL_CYAN : fitsEff ? COL_AMBER : COL_RED;
      ctx.fillRect(trackX, by + 1, effW, Math.max(2, sramBarH - 2));

      // Vertical SRAM limit notch for this MCU
      const limX = trackX + limitFrac * trackW;
      ctx.strokeStyle = fitsRaw ? COL_LIME : COL_RED;
      ctx.lineWidth = hlSram ? 2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(limX, by - 2);
      ctx.lineTo(limX, by + sramBarH + 2);
      ctx.stroke();

      // Right-side FIT / OVER badge + capacity label
      const capText = formatBytesShort(mcu.sramBytes);
      const badgeText = fitsRaw ? "FIT" : fitsEff ? "PRN" : "OVER";
      const badgeCol = fitsRaw ? COL_LIME : fitsEff ? COL_AMBER : COL_RED;

      ctx.font = `500 ${fontSmall - 0.5}px ${FONT_MONO}`;
      ctx.textAlign = "right";
      ctx.fillStyle = COL_TEXT_MUTED;
      ctx.fillText(capText, boxX + boxW - (compact ? 36 : 42), ry + 0.5);

      const bpw = compact ? 28 : 32;
      const bph = Math.max(9.5, sramBarH + 4);
      const bpx = boxX + boxW - bpw - 5;
      const bpy = ry - bph * 0.5;
      drawRoundRect(ctx, bpx, bpy, bpw, bph, 3);
      ctx.fillStyle = fitsRaw
        ? "rgba(74, 222, 128, 0.14)"
        : fitsEff
          ? "rgba(245, 158, 11, 0.16)"
          : "rgba(251, 113, 133, 0.18)";
      ctx.fill();
      ctx.strokeStyle = badgeCol;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.font = `700 ${fontSmall - 1}px ${FONT_MONO}`;
      ctx.textAlign = "center";
      ctx.fillStyle = badgeCol;
      ctx.fillText(badgeText, bpx + bpw * 0.5, ry + 0.5);
    }
  }

  resize();
  return { render, resize };
}
