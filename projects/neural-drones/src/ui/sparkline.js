/**
 * HiDPI Canvas fitness sparkline for the telemetry strip (#sparkline-mount).
 * Zero external dependencies.
 *
 * Exports:
 *   createSparkline(container) -> { render(history, markers, highlight), addMarker(label, kind), clear(), destroy() }
 */

const COLORS = Object.freeze({
  bgLine: "rgba(159, 176, 199, 0.14)",
  zeroLine: "rgba(159, 176, 199, 0.34)",
  best: "#22d3ee",
  bestFillTop: "rgba(34, 211, 238, 0.24)",
  bestFillBottom: "rgba(34, 211, 238, 0.01)",
  avg: "#4ade80",
  worstBand: "rgba(159, 176, 199, 0.09)",
  worstLine: "rgba(251, 113, 133, 0.26)",
  axisText: "#6c7e99",
  labelText: "#9fb0c7",
  amber: "#f59e0b",
  amberDim: "rgba(245, 158, 11, 0.18)",
  magenta: "#e879f9",
  magentaDim: "rgba(232, 121, 249, 0.20)",
  cyanDim: "rgba(34, 211, 238, 0.20)",
  lime: "#4ade80",
  noise: "#38bdf8",
  noiseAccent: "#f59e0b",
});

function getMarkerColor(kind) {
  switch (kind) {
    case "sabotage":
      return COLORS.magenta;
    case "sim":
      return COLORS.amber;
    case "noise":
      return COLORS.noise;
    case "clean":
      return COLORS.lime;
    default:
      return COLORS.amber;
  }
}

function formatCompact(value) {
  if (!Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toFixed(0);
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1);
  return value.toFixed(1);
}

function findPlateauRange(history) {
  const n = history.length;
  if (n < 3) return null;

  let minB = Infinity;
  let maxB = -Infinity;
  for (let i = 0; i < n; i++) {
    const b = history[i].best;
    if (b < minB) minB = b;
    if (b > maxB) maxB = b;
  }
  const span = Math.max(1, maxB - minB);
  const tol = Math.max(3.0, span * 0.045);

  let bestStart = -1;
  let bestEnd = -1;
  let curStart = 0;

  for (let i = 1; i < n; i++) {
    if (Math.abs(history[i].best - history[curStart].best) <= tol) {
      if (i - curStart >= 2 && i - curStart >= bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = i;
      }
    } else {
      curStart = i - 1;
      if (Math.abs(history[i].best - history[curStart].best) > tol) {
        curStart = i;
      }
    }
  }

  if (bestStart >= 0) {
    return { start: bestStart, end: bestEnd, detected: true };
  }

  // Fallback highlight on trailing points so term link always gives clear visual cue
  return { start: Math.max(0, n - Math.min(4, n)), end: n - 1, detected: false };
}

/**
 * Create a live HiDPI Canvas sparkline bound to `container`.
 * @param {HTMLElement | null} container
 */
export function createSparkline(container) {
  if (!container) {
    return {
      render() {},
      addMarker() {},
      clear() {},
      destroy() {},
    };
  }

  // Build compact horizontal strip layout inside #sparkline-mount
  container.innerHTML = "";
  const canvasWrap = document.createElement("div");
  canvasWrap.style.cssText =
    "position:relative;flex:1 1 auto;min-width:0;align-self:stretch;min-height:46px;max-height:110px;overflow:hidden;";

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%;";
  canvas.setAttribute("aria-label", "Best vs. average fitness across generations");
  canvasWrap.appendChild(canvas);

  const readout = document.createElement("div");
  readout.style.cssText = [
    "flex:0 0 auto",
    "display:flex",
    "flex-direction:column",
    "justify-content:center",
    "gap:3px",
    "padding-left:10px",
    "border-left:1px solid #1d2636",
    "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace",
    "font-size:10px",
    "line-height:1.15",
    "min-width:106px",
    "color:#9fb0c7",
    "user-select:none",
  ].join(";");

  const rowTop = document.createElement("div");
  rowTop.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;";

  const genPill = document.createElement("span");
  genPill.style.cssText =
    "display:inline-flex;align-items:center;gap:3px;padding:1px 5px;border-radius:999px;border:1px solid #2d3a52;background:#171f2e;color:#edf2f7;font-weight:600;transition:border-color 120ms,box-shadow 120ms;";
  genPill.textContent = "GEN 0";

  const legend = document.createElement("span");
  legend.style.cssText = "display:inline-flex;align-items:center;gap:5px;font-size:9px;color:#6c7e99;";
  legend.innerHTML =
    `<span style="display:inline-flex;align-items:center;gap:2px;"><span style="width:7px;height:2px;background:#22d3ee;display:inline-block;"></span>B</span>` +
    `<span style="display:inline-flex;align-items:center;gap:2px;"><span style="width:7px;height:0;border-top:1.5px dashed #4ade80;display:inline-block;"></span>A</span>`;

  rowTop.appendChild(genPill);
  rowTop.appendChild(legend);

  const rowBest = document.createElement("div");
  rowBest.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;";
  const bestLabel = document.createElement("span");
  bestLabel.style.color = "#6c7e99";
  bestLabel.textContent = "BEST";
  const bestVal = document.createElement("strong");
  bestVal.style.cssText = "color:#22d3ee;font-weight:600;";
  bestVal.textContent = "—";
  rowBest.appendChild(bestLabel);
  rowBest.appendChild(bestVal);

  const rowAvg = document.createElement("div");
  rowAvg.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;";
  const avgLabel = document.createElement("span");
  avgLabel.style.color = "#6c7e99";
  avgLabel.textContent = "AVG";
  const avgVal = document.createElement("strong");
  avgVal.style.cssText = "color:#4ade80;font-weight:600;";
  avgVal.textContent = "—";
  rowAvg.appendChild(avgLabel);
  rowAvg.appendChild(avgVal);

  readout.appendChild(rowTop);
  readout.appendChild(rowBest);
  readout.appendChild(rowAvg);

  container.appendChild(canvasWrap);
  container.appendChild(readout);

  const ctx = canvas.getContext("2d");

  /** @type {Array<{gen:number, best:number, avg:number, worst?:number, sabotage?:string}>} */
  let lastHistory = [];
  /** @type {Array<{label:string, kind:string, gen:number|null, index:number}>} */
  let persistedMarkers = [];
  /** @type {Array<{label:string, kind?:string, gen?:number, index?:number}>} */
  let lastExplicitMarkers = [];
  /** @type {string | null} */
  let lastHighlight = null;

  let width = 300;
  let height = 46;
  let dpr = 1;

  // Cached readout text to avoid redundant DOM writes
  let prevGenText = "";
  let prevBestText = "";
  let prevAvgText = "";
  let prevGenHighlighted = null;

  function resize() {
    const rect = canvasWrap.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(44, Math.floor(rect.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    if (
      w !== width ||
      h !== height ||
      nextDpr !== dpr ||
      canvas.width !== Math.round(w * nextDpr) ||
      canvas.height !== Math.round(h * nextDpr)
    ) {
      width = w;
      height = h;
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
  }

  function updateReadout() {
    const n = lastHistory.length;
    const isGenHL = lastHighlight === "generation";
    const last = n > 0 ? lastHistory[n - 1] : null;
    const gText = last ? `GEN ${last.gen}` : "GEN 0";
    const bText = last && Number.isFinite(last.best) ? last.best.toFixed(1) : "—";
    const aText = last && Number.isFinite(last.avg) ? last.avg.toFixed(1) : "—";

    if (gText !== prevGenText) {
      genPill.textContent = gText;
      prevGenText = gText;
    }
    if (bText !== prevBestText) {
      bestVal.textContent = bText;
      prevBestText = bText;
    }
    if (aText !== prevAvgText) {
      avgVal.textContent = aText;
      prevAvgText = aText;
    }
    if (isGenHL !== prevGenHighlighted) {
      if (isGenHL) {
        genPill.style.borderColor = "#22d3ee";
        genPill.style.boxShadow = "0 0 0 1px rgba(34,211,238,0.45), 0 0 10px rgba(34,211,238,0.32)";
        genPill.style.color = "#22d3ee";
      } else {
        genPill.style.borderColor = "#2d3a52";
        genPill.style.boxShadow = "none";
        genPill.style.color = "#edf2f7";
      }
      prevGenHighlighted = isGenHL;
    }
  }

  function resolveMarkerIndex(marker, history) {
    const n = history.length;
    if (n === 0) return 0;
    if (marker && typeof marker.gen === "number") {
      // Exact match first
      for (let i = 0; i < n; i++) {
        if (history[i].gen === marker.gen) return i;
      }
      // Nearest generation at or after marker.gen
      for (let i = 0; i < n; i++) {
        if (history[i].gen >= marker.gen) return i;
      }
      return n - 1;
    }
    if (marker && typeof marker.index === "number") {
      return Math.max(0, Math.min(n - 1, marker.index));
    }
    return n - 1;
  }

  function draw() {
    updateReadout();
    if (!ctx) return;

    resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const padLeft = 36;
    const padRight = 10;
    const padTop = 13;
    const padBottom = 6;
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(18, height - padTop - padBottom);

    const history = lastHistory;
    const n = history.length;
    const combinedMarkers =
      lastExplicitMarkers.length > 0
        ? persistedMarkers.concat(lastExplicitMarkers)
        : persistedMarkers;

    // Empty state
    if (n === 0) {
      const midY = padTop + plotH * 0.55;
      ctx.save();
      ctx.strokeStyle = COLORS.zeroLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, midY);
      ctx.lineTo(padLeft + plotW, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillStyle = COLORS.axisText;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("0", padLeft - 6, midY);

      ctx.textAlign = "center";
      ctx.fillStyle = COLORS.axisText;
      ctx.fillText("Evolve generations to plot Best vs. Avg fitness", padLeft + plotW * 0.5, midY - 1);
      ctx.restore();
      return;
    }

    // Compute Y range across best, avg, and clamped worst (plus 0 anchor when close)
    let minVal = Infinity;
    let maxVal = -Infinity;
    let hasWorst = false;

    for (let i = 0; i < n; i++) {
      const rec = history[i];
      if (Number.isFinite(rec.best)) {
        if (rec.best < minVal) minVal = rec.best;
        if (rec.best > maxVal) maxVal = rec.best;
      }
      if (Number.isFinite(rec.avg)) {
        if (rec.avg < minVal) minVal = rec.avg;
        if (rec.avg > maxVal) maxVal = rec.avg;
      }
      if (Number.isFinite(rec.worst)) {
        hasWorst = true;
      }
    }

    // Include 0 line if within a reasonable distance of the data
    if (minVal > 0 && minVal < Math.max(100, (maxVal - minVal) * 0.8)) {
      minVal = 0;
    } else if (maxVal < 0) {
      maxVal = 0;
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      minVal = 0;
      maxVal = 100;
    }
    if (Math.abs(maxVal - minVal) < 1e-3) {
      minVal -= 10;
      maxVal += 10;
    }

    // Gentle vertical padding
    const range = maxVal - minVal;
    const yMin = minVal - range * 0.08;
    const yMax = maxVal + range * 0.1;
    const ySpan = yMax - yMin;

    const xAt = (idx) => {
      if (n === 1) return padLeft + plotW * 0.5;
      return padLeft + (idx / (n - 1)) * plotW;
    };
    const yAt = (val) => {
      const clamped = Math.max(yMin, Math.min(yMax, Number.isFinite(val) ? val : 0));
      return padTop + (1 - (clamped - yMin) / ySpan) * plotH;
    };

    // Subtle top/bottom bounds
    ctx.save();
    ctx.strokeStyle = COLORS.bgLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, padTop);
    ctx.lineTo(padLeft + plotW, padTop);
    ctx.moveTo(padLeft, padTop + plotH);
    ctx.lineTo(padLeft + plotW, padTop + plotH);
    ctx.stroke();

    // Horizontal zero line when visible
    if (yMin <= 0 && yMax >= 0) {
      const zy = yAt(0);
      ctx.strokeStyle = COLORS.zeroLine;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, zy);
      ctx.lineTo(padLeft + plotW, zy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Highlight: reward_hack region shading
    if (lastHighlight === "reward_hack") {
      let drawnAny = false;
      ctx.fillStyle = COLORS.magentaDim;
      let segStart = -1;
      for (let i = 0; i <= n; i++) {
        const hacked = i < n && history[i].sabotage === "reward_hacking";
        if (hacked && segStart < 0) {
          segStart = i;
        } else if (!hacked && segStart >= 0) {
          const sx = xAt(segStart) - (segStart === 0 ? 2 : (n > 1 ? plotW / (2 * (n - 1)) : 8));
          const ex = xAt(i - 1) + (i - 1 === n - 1 ? 2 : (n > 1 ? plotW / (2 * (n - 1)) : 8));
          ctx.fillRect(Math.max(padLeft, sx), padTop, Math.max(4, Math.min(padLeft + plotW, ex) - Math.max(padLeft, sx)), plotH);
          ctx.fillStyle = COLORS.magenta;
          ctx.fillRect(Math.max(padLeft, sx), padTop, Math.max(4, Math.min(padLeft + plotW, ex) - Math.max(padLeft, sx)), 2);
          ctx.fillStyle = COLORS.magentaDim;
          drawnAny = true;
          segStart = -1;
        }
      }
      if (!drawnAny) {
        // Fallback: latest sabotage marker index or trailing slice
        let startIdx = Math.max(0, n - Math.max(2, Math.ceil(n * 0.25)));
        for (let m = combinedMarkers.length - 1; m >= 0; m--) {
          if (combinedMarkers[m].kind === "sabotage") {
            startIdx = resolveMarkerIndex(combinedMarkers[m], history);
            break;
          }
        }
        const sx = n === 1 ? padLeft : xAt(startIdx);
        const w = Math.max(6, padLeft + plotW - sx);
        ctx.fillStyle = COLORS.magentaDim;
        ctx.fillRect(sx, padTop, w, plotH);
        ctx.fillStyle = COLORS.magenta;
        ctx.fillRect(sx, padTop, w, 2);
      }
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillStyle = COLORS.magenta;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText("REWARD HACK", padLeft + plotW - 2, padTop + 3);
    }

    // Optional faint worst shading band (between avg and clamped worst)
    if (hasWorst && n >= 2) {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = xAt(i);
        const y = yAt(history[i].avg);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = n - 1; i >= 0; i--) {
        ctx.lineTo(xAt(i), yAt(history[i].worst));
      }
      ctx.closePath();
      ctx.fillStyle = COLORS.worstBand;
      ctx.fill();
    }

    // Best area fill down to zero line (or bottom of plot)
    const baseY = yMin <= 0 && yMax >= 0 ? yAt(0) : padTop + plotH;
    if (n >= 2) {
      const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
      grad.addColorStop(0, COLORS.bestFillTop);
      grad.addColorStop(1, COLORS.bestFillBottom);
      ctx.beginPath();
      ctx.moveTo(xAt(0), baseY);
      for (let i = 0; i < n; i++) {
        ctx.lineTo(xAt(i), yAt(history[i].best));
      }
      ctx.lineTo(xAt(n - 1), baseY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Highlight: mutation variance band (Best - Avg gap)
    if (lastHighlight === "mutation" && n >= 2) {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = xAt(i);
        const y = yAt(history[i].best);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = n - 1; i >= 0; i--) {
        ctx.lineTo(xAt(i), yAt(history[i].avg));
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(34, 211, 238, 0.24)";
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 158, 11, 0.72)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillStyle = COLORS.amber;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText("BEST–AVG SPREAD", padLeft + plotW - 2, padTop + 2);
    }

    // Avg fitness line (lime dashed, thinner)
    if (n >= 2) {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = xAt(i);
        const y = yAt(history[i].avg);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = COLORS.avg;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Best fitness line (cyan solid)
    if (n >= 2) {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = xAt(i);
        const y = yAt(history[i].best);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = COLORS.best;
      ctx.lineWidth = 1.9;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // Highlight: local_opt plateau segment with amber bracket & label
    if (lastHighlight === "local_opt") {
      const plateau = findPlateauRange(history);
      if (plateau) {
        const sx = xAt(plateau.start);
        const ex = xAt(plateau.end);
        let minPY = Infinity;
        for (let i = plateau.start; i <= plateau.end; i++) {
          minPY = Math.min(minPY, yAt(history[i].best));
        }
        const by = Math.max(padTop + 2, minPY - 6);

        ctx.fillStyle = COLORS.amberDim;
        ctx.fillRect(sx - 2, padTop, Math.max(6, ex - sx + 4), plotH);

        // Amber stroke over plateau points
        if (plateau.end > plateau.start) {
          ctx.beginPath();
          for (let i = plateau.start; i <= plateau.end; i++) {
            const x = xAt(i);
            const y = yAt(history[i].best);
            if (i === plateau.start) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = COLORS.amber;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }

        // Bracket
        ctx.strokeStyle = COLORS.amber;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(sx, by + 4);
        ctx.lineTo(sx, by);
        ctx.lineTo(Math.max(sx + 6, ex), by);
        ctx.lineTo(Math.max(sx + 6, ex), by + 4);
        ctx.stroke();

        ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
        ctx.fillStyle = COLORS.amber;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(plateau.detected ? "plateau" : "flat zone", (sx + Math.max(sx + 6, ex)) * 0.5, by - 1);
      }
    }

    // Highlight: sample_efficiency convergence trend line from early gen to peak best
    if (lastHighlight === "sample_efficiency" && n >= 2) {
      let peakIdx = 0;
      for (let i = 1; i < n; i++) {
        if (history[i].best > history[peakIdx].best) peakIdx = i;
      }
      const startIdx = 0;
      const sx = xAt(startIdx);
      const sy = yAt(history[startIdx].best);
      const ex = xAt(peakIdx);
      const ey = yAt(history[peakIdx].best);
      const dGen = Math.max(1, history[peakIdx].gen - history[startIdx].gen);
      const slope = (history[peakIdx].best - history[startIdx].best) / dGen;

      ctx.strokeStyle = COLORS.amber;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 2]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoints
      ctx.fillStyle = COLORS.amber;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillStyle = COLORS.amber;
      ctx.textAlign = ex > padLeft + plotW * 0.65 ? "right" : "left";
      ctx.textBaseline = "top";
      const sign = slope >= 0 ? "+" : "";
      ctx.fillText(`${sign}${slope.toFixed(1)}/gen`, ex > padLeft + plotW * 0.65 ? ex - 4 : ex + 4, padTop + 2);
    }

    // Vertical labeled event markers
    if (combinedMarkers.length > 0) {
      ctx.font = "600 8.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      let lastLabelRight = -Infinity;
      let lane = 0;
      for (let i = 0; i < combinedMarkers.length; i++) {
        const m = combinedMarkers[i];
        const idx = resolveMarkerIndex(m, history);
        const mx = xAt(idx);
        const color = getMarkerColor(m.kind);

        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(mx, padTop);
        ctx.lineTo(mx, padTop + plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        if (m.kind === "noise") {
          ctx.fillStyle = COLORS.noiseAccent;
          ctx.beginPath();
          ctx.arc(mx, padTop + 1, 2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Top marker tick dot
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(mx, padTop + 1, 2, 0, Math.PI * 2);
        ctx.fill();

        const label = String(m.label || m.kind || "").slice(0, 14);
        if (label) {
          const tw = ctx.measureText(label).width;
          let tx = mx + 2;
          let align = "left";
          if (tx + tw > padLeft + plotW) {
            tx = mx - 2;
            align = "right";
          }
          const leftEdge = align === "left" ? tx : tx - tw;
          if (leftEdge < lastLabelRight + 4) {
            lane = (lane + 1) % 2;
          } else {
            lane = 0;
          }
          lastLabelRight = align === "left" ? tx + tw : tx;

          const ty = lane === 0 ? 1 : padTop + 1;
          ctx.textAlign = align;
          ctx.textBaseline = "top";
          ctx.fillStyle = color;
          ctx.fillText(label, tx, ty);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Latest point dots (always draw for n=1 and subtle latest anchor for n>=2)
    const lastIdx = n - 1;
    const lx = xAt(lastIdx);
    const lBestY = yAt(history[lastIdx].best);
    const lAvgY = yAt(history[lastIdx].avg);

    if (lastHighlight === "generation") {
      ctx.strokeStyle = "rgba(34, 211, 238, 0.55)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(lx, padTop);
      ctx.lineTo(lx, padTop + plotH);
      ctx.stroke();

      ctx.strokeStyle = COLORS.best;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lx, lBestY, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = COLORS.avg;
    ctx.beginPath();
    ctx.arc(lx, lAvgY, n === 1 ? 3 : 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.best;
    ctx.beginPath();
    ctx.arc(lx, lBestY, n === 1 ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Min / Max numeric labels on left margin
    ctx.font = "9.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.fillStyle = COLORS.axisText;
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillText(formatCompact(maxVal), padLeft - 5, padTop - 2);
    ctx.textBaseline = "bottom";
    ctx.fillText(formatCompact(minVal), padLeft - 5, padTop + plotH + 2);

    ctx.restore();
  }

  // Responsive resize observer with rAF coalescing and window resize fallback
  let ro = null;
  let resizeRafId = 0;
  const scheduleDraw = () => {
    if (resizeRafId) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = 0;
      draw();
    });
  };
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(scheduleDraw);
    ro.observe(canvasWrap);
  } else if (typeof window !== "undefined") {
    window.addEventListener("resize", scheduleDraw);
  }

  // Draw initial empty state
  draw();

  return {
    /**
     * Render fitness history, optional extra markers, and optional highlight token.
     * Persists markers added via `addMarker` so 1-argument `render(history)` keeps them visible.
     */
    render(history = [], markers = undefined, highlight = undefined) {
      lastHistory = Array.isArray(history) ? history : [];
      if (markers !== undefined) {
        lastExplicitMarkers = Array.isArray(markers) ? markers : [];
      }
      if (highlight !== undefined) {
        lastHighlight = highlight;
      }
      draw();
    },

    /**
     * Pin a labeled marker at the latest seen generation.
     * @param {string} label
     * @param {"sabotage"|"sim"|"noise"|"clean"|string} [kind="sim"]
     */
    addMarker(label, kind = "sim") {
      const n = lastHistory.length;
      persistedMarkers.push({
        label: String(label || kind),
        kind: String(kind || "sim"),
        gen: n > 0 ? lastHistory[n - 1].gen : null,
        index: n > 0 ? n - 1 : 0,
      });
      if (persistedMarkers.length > 24) {
        persistedMarkers = persistedMarkers.slice(-24);
      }
      draw();
    },

    /**
     * Reset history and markers.
     */
    clear() {
      lastHistory = [];
      persistedMarkers = [];
      lastExplicitMarkers = [];
      lastHighlight = null;
      draw();
    },

    /**
     * Clean up resize observers / listeners.
     */
    destroy() {
      if (resizeRafId) {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = 0;
      }
      if (ro) {
        ro.disconnect();
        ro = null;
      } else if (typeof window !== "undefined") {
        window.removeEventListener("resize", scheduleDraw);
      }
    },
  };
}
