/* NeoByte 3D Living Ribbon Renderer (extracted from Living Ribbon Studio v8.2) */
window.NeobyteRibbon = (() => {
  const HERO_YAW = -0.087;   // -5 deg
  const HERO_PITCH = 0.105;  //  6 deg
  const N = 360;

  const CONTROL_PTS_SLEEK = [
    [ 0.00,  0.00,  0.26],
    [ 0.42, -0.56,  0.16],
    [ 0.98, -1.08,  0.02],
    [ 1.54, -0.56, -0.08],
    [ 1.12, -0.04, -0.22],
    [ 0.58,  0.11, -0.10],
    [ 0.34, -0.04,  0.00],
    [ 0.58, -0.22,  0.14],
    [ 1.12, -0.02,  0.24],
    [ 1.50,  0.56,  0.12],
    [ 0.96,  1.08, -0.02],
    [ 0.40,  0.56, -0.18],
    [ 0.00,  0.00, -0.26],
    [-0.44, -0.60, -0.16],
    [-1.06, -1.14, -0.02],
    [-1.44, -0.56,  0.04],
    [-1.44,  0.56,  0.06],
    [-1.02,  1.08,  0.08],
    [-0.44,  0.60,  0.18]
  ];

  const CONTROL_PTS_ROUND = [
    [ 0.00,  0.00,  0.26],
    [ 0.44, -0.60,  0.16],
    [ 1.02, -1.10,  0.02],
    [ 1.60, -0.56, -0.08],
    [ 1.16, -0.02, -0.22],
    [ 0.60,  0.12, -0.10],
    [ 0.36, -0.04,  0.00],
    [ 0.60, -0.23,  0.14],
    [ 1.16,  0.00,  0.24],
    [ 1.56,  0.56,  0.12],
    [ 1.00,  1.10, -0.02],
    [ 0.42,  0.60, -0.18],
    [ 0.00,  0.00, -0.26],
    [-0.46, -0.64, -0.16],
    [-1.10, -1.16, -0.02],
    [-1.50, -0.56,  0.04],
    [-1.50,  0.56,  0.06],
    [-1.06,  1.10,  0.08],
    [-0.46,  0.64,  0.18]
  ];

  const DEFAULT_CONFIG = {
    corners: { TL: -1, BL: -1, TR: -1, BR: -1 },
    eyeDir: 1,
    twistAngleDeg: 180,
    tightness: 1.20,
    roundness: 0.75,
    depthSpread: 1.00,
    camDist: 9.0,
    bottomFlare: 0.80,
    ribbonWidth: 0.18,
    cluster: 0.55,
    outerBoost: 1.35,
    glassFill: 0.34,
    bloom: 1.4,
    reactivity: 1.65,
    react: {
      scale: true,
      ripple: true,
      bloom: true,
      sparkle: true,
      nod: true,
      pulse: true
    },
    autoFloat: true,
    autoReturn: true,
    palette: {
      accentA: '#FF4D8D',
      accentMid: '#8A78FF',
      accentB: '#FFB84D',
      stops: [
        { pos: 0.00, color: '#FF4D8D' },
        { pos: 0.50, color: '#8A78FF' },
        { pos: 1.00, color: '#FFB84D' }
      ]
    }
  };

  let canvas = null;
  let ctx = null;
  let bloomCanvas = null;
  let bloomCtx = null;
  let stageW = 240;
  let stageH = 170;
  let dpr = 1;

  const state = {
    config: JSON.parse(JSON.stringify(DEFAULT_CONFIG)),
    yaw: HERO_YAW,
    pitch: HERO_PITCH,
    dragging: false,
    lastX: 0,
    lastY: 0,
    velYaw: 0,
    velPitch: 0,
    spinEnergy: 0,
    pulseEnergy: 0,
    pulsePhase: 0,
    bass: 0,
    mid: 0,
    high: 0,
    smoothBass: 0,
    smoothMid: 0,
    smoothHigh: 0,
    enabled: true,
    staticFrame: false
  };

  const activeControlPts = CONTROL_PTS_SLEEK.map(p => [p[0], p[1], p[2]]);
  let curveSamples = [];
  let landmarks = { TL: 0.88, BL: 0.78, TR: 0.56, BR: 0.13, EYE: 0.34 };
  let twistAngles = new Float64Array(N);
  let totalTheta = -3 * Math.PI;
  let rafId = null;
  let startTime = performance.now();
  let lastFrameAt = startTime;

  function circDist(a, b) {
    let d = a - b;
    if (d > 0.5) d -= 1.0;
    if (d < -0.5) d += 1.0;
    return d;
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#8A78FF').replace('#', '');
    if (clean.length !== 6) return [138, 120, 255];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }

  function mixHex(hexA, hexB, t = 0.5) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const ch = i => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0');
    return `#${ch(0)}${ch(1)}${ch(2)}`;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / ((edge1 - edge0) || 1e-6)));
    return t * t * (3 - 2 * t);
  }

  function evalClosedBSpline(u) {
    const M = activeControlPts.length;
    const scaled = (((u % 1) + 1) % 1) * M;
    const seg = Math.floor(scaled);
    const t = scaled - seg;
    const t2 = t * t;
    const t3 = t2 * t;

    const b0 = ((1 - t) * (1 - t) * (1 - t)) / 6;
    const b1 = (3 * t3 - 6 * t2 + 4) / 6;
    const b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
    const b3 = t3 / 6;

    const p0 = activeControlPts[(seg - 1 + M) % M];
    const p1 = activeControlPts[seg % M];
    const p2 = activeControlPts[(seg + 1) % M];
    const p3 = activeControlPts[(seg + 2) % M];

    return [
      b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
      b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
      b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2]
    ];
  }

  function rebuildArcLengthCurve() {
    const r = state.config.roundness;
    const zScale = state.config.depthSpread;
    for (let m = 0; m < CONTROL_PTS_SLEEK.length; m++) {
      activeControlPts[m][0] = CONTROL_PTS_SLEEK[m][0] + (CONTROL_PTS_ROUND[m][0] - CONTROL_PTS_SLEEK[m][0]) * r;
      activeControlPts[m][1] = CONTROL_PTS_SLEEK[m][1] + (CONTROL_PTS_ROUND[m][1] - CONTROL_PTS_SLEEK[m][1]) * r;
      activeControlPts[m][2] = (CONTROL_PTS_SLEEK[m][2] + (CONTROL_PTS_ROUND[m][2] - CONTROL_PTS_SLEEK[m][2]) * r) * zScale;
    }

    const DENSE = 1600;
    const densePts = new Array(DENSE + 1);
    const cumLen = new Float64Array(DENSE + 1);
    densePts[0] = evalClosedBSpline(0);
    cumLen[0] = 0;

    for (let i = 1; i <= DENSE; i++) {
      densePts[i] = evalClosedBSpline(i / DENSE);
      cumLen[i] = cumLen[i - 1] + Math.hypot(
        densePts[i][0] - densePts[i - 1][0],
        densePts[i][1] - densePts[i - 1][1],
        densePts[i][2] - densePts[i - 1][2]
      );
    }

    const totalLen = cumLen[DENSE];
    curveSamples = new Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const target = (i / N) * totalLen;
      while (j < DENSE - 1 && cumLen[j + 1] < target) j++;
      const span = Math.max(1e-9, cumLen[j + 1] - cumLen[j]);
      const f = (target - cumLen[j]) / span;
      const a = densePts[j];
      const b = densePts[j + 1];
      curveSamples[i] = {
        s: i / N,
        x: a[0] + (b[0] - a[0]) * f,
        y: a[1] + (b[1] - a[1]) * f,
        z: a[2] + (b[2] - a[2]) * f,
        tx: 0, ty: 0, tz: 0,
        u0x: 0, u0y: 0, u0z: 0,
        v0x: 0, v0y: 0, v0z: 0
      };
    }

    for (let i = 0; i < N; i++) {
      const prev = curveSamples[(i - 1 + N) % N];
      const next = curveSamples[(i + 1) % N];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      let u0x = ty, u0y = -tx, u0z = 0;
      const uLen = Math.hypot(u0x, u0y, u0z) || 1;
      u0x /= uLen; u0y /= uLen;

      let v0x = u0y * tz - u0z * ty;
      let v0y = u0z * tx - u0x * tz;
      let v0z = u0x * ty - u0y * tx;
      const vLen = Math.hypot(v0x, v0y, v0z) || 1;
      v0x /= vLen; v0y /= vLen; v0z /= vLen;

      const cur = curveSamples[i];
      cur.tx = tx; cur.ty = ty; cur.tz = tz;
      cur.u0x = u0x; cur.u0y = u0y; cur.u0z = u0z;
      cur.v0x = v0x; cur.v0y = v0y; cur.v0z = v0z;
    }

    let bestTL = -1e9, sTL = 0.88;
    let bestBL =  1e9, sBL = 0.78;
    let bestTR = -1e9, sTR = 0.56;
    let bestBR =  1e9, sBR = 0.13;
    let bestEyeX = 1e9, sEye = 0.34;

    for (let i = 0; i < N; i++) {
      const p = curveSamples[i];
      if (p.x < -0.45 && p.y > 0.25 && p.y > bestTL) { bestTL = p.y; sTL = p.s; }
      if (p.x < -0.45 && p.y < -0.25 && p.y < bestBL) { bestBL = p.y; sBL = p.s; }
      if (p.x >  0.45 && p.y > 0.25 && p.y > bestTR) { bestTR = p.y; sTR = p.s; }
      if (p.x >  0.45 && p.y < -0.25 && p.y < bestBR) { bestBR = p.y; sBR = p.s; }
    }
    for (let i = 0; i < N; i++) {
      const p = curveSamples[i];
      if (p.s > sBR + 0.05 && p.s < sTR - 0.05 && p.x > 0.25 && p.x < 1.05 && Math.abs(p.y) < 0.45) {
        if (p.x < bestEyeX) { bestEyeX = p.x; sEye = p.s; }
      }
    }
    landmarks = { TL: sTL, BL: sBL, TR: sTR, BR: sBR, EYE: sEye };
  }

  function rebuildTwistProfile() {
    const cfg = state.config;
    const angleRad = (cfg.twistAngleDeg * Math.PI) / 180;
    const sigmaCorner = 0.055 / cfg.tightness;
    const sigmaEye = 0.042 / cfg.tightness;

    const sources = [
      { s: landmarks.BR,  delta: cfg.corners.BR * angleRad, sigma: sigmaCorner },
      { s: landmarks.EYE, delta: cfg.eyeDir     * angleRad, sigma: sigmaEye    },
      { s: landmarks.TR,  delta: cfg.corners.TR * angleRad, sigma: sigmaCorner },
      { s: landmarks.BL,  delta: cfg.corners.BL * angleRad, sigma: sigmaCorner },
      { s: landmarks.TL,  delta: cfg.corners.TL * angleRad, sigma: sigmaCorner }
    ];

    const dTheta = new Float64Array(N);
    for (const src of sources) {
      if (Math.abs(src.delta) < 1e-6) continue;
      const weights = new Float64Array(N);
      let wSum = 0;
      const twoSig2 = 2 * src.sigma * src.sigma;
      for (let i = 0; i < N; i++) {
        const d = circDist(i / N, src.s);
        const w = Math.exp(-(d * d) / twoSig2);
        weights[i] = w;
        wSum += w;
      }
      const norm = src.delta / (wSum || 1);
      for (let i = 0; i < N; i++) dTheta[i] += weights[i] * norm;
    }

    let rawTotal = 0;
    for (let i = 0; i < N; i++) rawTotal += dTheta[i];
    const targetMultiple = Math.round(rawTotal / Math.PI) * Math.PI;
    const closurePerStep = (targetMultiple - rawTotal) / N;

    let acc = 0;
    for (let i = 0; i < N; i++) {
      twistAngles[i] = acc;
      acc += dTheta[i] + closurePerStep;
    }
    totalTheta = targetMultiple;
  }

  function rotatePoint(px, py, pz, cy, sy, cp, sp) {
    const rx1 = px * cy + pz * sy;
    const rz1 = -px * sy + pz * cy;
    const ry2 = py * cp - rz1 * sp;
    const rz2 = py * sp + rz1 * cp;
    return [rx1, ry2, rz2];
  }

  function evalPointShade(pt, depthNorm, zSpan, boost) {
    const shadeZ = 0.72 * pt.z3 + 0.28 * pt.center.z;
    const zNorm = Math.max(0, Math.min(1, (shadeZ + zSpan) / (2 * zSpan)));
    const frontMix = smoothstep(-0.22 * depthNorm, 0.16 * depthNorm, shadeZ);
    const aoFactor = 1.0 - 0.24 * pt.crossingAO;
    const faceAngle = 0.68 + 0.32 * Math.pow(Math.abs(pt.ndv), 0.45);
    const backLit = Math.max(0.30, (0.34 + 0.28 * zNorm) * faceAngle * aoFactor);
    const frontLit = Math.min(1.45, (0.68 + 0.36 * zNorm) * faceAngle * boost);
    const baseLit = backLit + (frontLit - backLit) * frontMix;
    const litClamped = Math.max(0.26, Math.min(1.0, baseLit));
    const highlightAlpha = Math.min(0.20, 0.22 * frontMix * smoothstep(0.68, 1.22, baseLit));
    const frontCore = Math.min(0.84, (0.44 + 0.26 * litClamped) * Math.min(1.25, boost * 0.85));
    const railCore = 0.10 + (frontCore - 0.10) * frontMix;
    return { frontMix, litClamped, highlightAlpha, railCore };
  }

  function traceRunPoly(targetCtx, pts, useOcc, extendStart, extendEnd) {
    const n = pts.length;
    targetCtx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = useOcc ? pts[i].occL : pts[i].strands[0];
      let px = p.x, py = p.y;
      if (i === 0 && extendStart && n > 1) {
        const q = useOcc ? pts[1].occL : pts[1].strands[0];
        px += (px - q.x) * 0.4; py += (py - q.y) * 0.4;
      }
      if (i === n - 1 && extendEnd && n > 1) {
        const q = useOcc ? pts[n - 2].occL : pts[n - 2].strands[0];
        px += (px - q.x) * 0.4; py += (py - q.y) * 0.4;
      }
      if (i === 0) targetCtx.moveTo(px, py);
      else targetCtx.lineTo(px, py);
    }
    for (let i = n - 1; i >= 0; i--) {
      const p = useOcc ? pts[i].occR : pts[i].strands[5];
      let px = p.x, py = p.y;
      if (i === 0 && extendStart && n > 1) {
        const q = useOcc ? pts[1].occR : pts[1].strands[5];
        px += (px - q.x) * 0.4; py += (py - q.y) * 0.4;
      }
      if (i === n - 1 && extendEnd && n > 1) {
        const q = useOcc ? pts[n - 2].occR : pts[n - 2].strands[5];
        px += (px - q.x) * 0.4; py += (py - q.y) * 0.4;
      }
      targetCtx.lineTo(px, py);
    }
    targetCtx.closePath();
  }

  function traceStrand(targetCtx, pts, k) {
    targetCtx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i].strands[k];
      if (i === 0) targetCtx.moveTo(p.x, p.y);
      else targetCtx.lineTo(p.x, p.y);
    }
  }

  function buildRuns(w, h, timeSec, bass, mid, high) {
    const cfg = state.config;
    const react = cfg.reactivity;
    const rawBass = bass * react;
    const rawMid = mid * react;
    const rawHigh = high * react;

    const bassScale = cfg.react.scale ? rawBass : 0;
    const midRipple = cfg.react.ripple ? rawMid : 0;
    const bassBloom = cfg.react.bloom ? rawBass : 0;
    const highSparkle = cfg.react.sparkle ? rawHigh : 0;
    const bassNod = cfg.react.nod ? rawBass : 0;
    const pulseEnergy = cfg.react.pulse ? Math.min(1.4, rawBass * 0.85 + rawMid * 0.45) : 0;

    const floatYaw = cfg.autoFloat ? Math.sin(timeSec * 0.62) * 0.075 : 0;
    const floatPitch = (cfg.autoFloat ? Math.cos(timeSec * 0.48) * 0.045 : 0) + bassNod * 0.055;

    const yaw = state.yaw + floatYaw;
    const pitch = state.pitch + floatPitch;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    const camDist = cfg.camDist;
    const flare = cfg.bottomFlare + bassScale * 0.12;
    const scalePump = 1.0 + bassScale * 0.045;
    const baseScale = Math.min(w * 0.205, h * 0.29) * scalePump;
    const cx = w * 0.5;
    const cyScreen = h * 0.43;

    const project3D = (px, py, pz) => {
      const [rx, ry, rz] = rotatePoint(px, py, pz, cy, sy, cp, sp);
      const persp = camDist / Math.max(0.55, camDist - rz);
      return { x: cx + rx * persp * baseScale, y: cyScreen - ry * persp * baseScale, z: rz };
    };

    const gradP0 = project3D(-1.65, 0, 0);
    const gradP1 = project3D( 1.68, 0, 0);

    const c = cfg.cluster;
    const innerOuter = 0.60 - c * 0.24;
    const innerMid = 0.20 - c * 0.08;
    const baseOffsets = [-1.0, -innerOuter, -innerMid, innerMid, innerOuter, 1.0];
    const depthRef = Math.max(0.2, cfg.depthSpread);

    const verts = new Array(N);
    for (let i = 0; i < N; i++) {
      const p = curveSamples[i];
      const th = twistAngles[i];
      const cTh = Math.cos(th), sTh = Math.sin(th);

      const bx = cTh * p.u0x + sTh * p.v0x;
      const by = cTh * p.u0y + sTh * p.v0y;
      const bz = cTh * p.u0z + sTh * p.v0z;

      const nx = -sTh * p.u0x + cTh * p.v0x;
      const ny = -sTh * p.u0y + cTh * p.v0y;
      const nz = -sTh * p.u0z + cTh * p.v0z;

      const [crx, cry, crz] = rotatePoint(p.x, p.y, p.z, cy, sy, cp, sp);
      const vx = -crx, vy = -cry, vz = camDist - crz;
      const vLen = Math.hypot(vx, vy, vz) || 1;
      const [nvx, nvy, nvz] = rotatePoint(nx, ny, nz, cy, sy, cp, sp);
      const ndv = (nvx * vx + nvy * vy + nvz * vz) / vLen;

      const lowerFactor = 0.5 + 0.5 * Math.tanh(-p.y * 1.15);
      const eyeDist = Math.abs(circDist(p.s, landmarks.EYE));
      const eyePinch = 1.0 - 0.30 * Math.exp(-(eyeDist * eyeDist) / (2 * 0.055 * 0.055));
      const halfW = cfg.ribbonWidth * (0.86 + flare * 0.58 * lowerFactor) * eyePinch;

      const ripple = Math.sin(p.s * Math.PI * 10 - timeSec * 7.5) * midRipple * 0.14;
      const strands = new Array(6);
      for (let k = 0; k < 6; k++) {
        const isOuter = (k === 0 || k === 5);
        const vOff = isOuter ? baseOffsets[k] : baseOffsets[k] + ripple * (k <= 2 ? 1 : -1);
        const d = vOff * halfW;
        strands[k] = project3D(p.x + bx * d, p.y + by * d, p.z + bz * d);
      }

      const occL = project3D(p.x - bx * halfW * 1.04, p.y - by * halfW * 1.04, p.z - bz * halfW * 1.04);
      const occR = project3D(p.x + bx * halfW * 1.04, p.y + by * halfW * 1.04, p.z + bz * halfW * 1.04);
      const center = project3D(p.x, p.y, p.z);

      const dCenter = Math.hypot(p.x, p.y);
      const dWaist = Math.hypot(p.x - 1.08, p.y);
      const nearProx = Math.max(1.0 - smoothstep(0.18, 0.52, dCenter), 1.0 - smoothstep(0.14, 0.42, dWaist));
      const recessed = 1.0 - smoothstep(-0.18 * depthRef, 0.02 * depthRef, p.z);
      const crossingAO = Math.min(1.0, nearProx * recessed * 1.65);

      verts[i] = { idx: i, s: p.s, x3: p.x, y3: p.y, z3: p.z, strands, occL, occR, center, ndv, crossingAO };
    }

    const isMobiusFlip = Math.cos(totalTheta) < 0;
    const flipVert = v => ({
      idx: v.idx, s: v.s, x3: v.x3, y3: v.y3, z3: v.z3,
      strands: [v.strands[5], v.strands[4], v.strands[3], v.strands[2], v.strands[1], v.strands[0]],
      occL: v.occR, occR: v.occL, center: v.center, ndv: -v.ndv, crossingAO: v.crossingAO
    });
    const getWrappedVert = unwrappedIdx => {
      const wraps = Math.floor(unwrappedIdx / N);
      const base = verts[((unwrappedIdx % N) + N) % N];
      return (isMobiusFlip && (wraps % 2 !== 0)) ? flipVert(base) : base;
    };
    const lerpPt = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    const lerpVert = (a, b, t) => ({
      idx: a.idx + t,
      s: (a.s + t / N) % 1.0,
      x3: a.x3 + (b.x3 - a.x3) * t,
      y3: a.y3 + (b.y3 - a.y3) * t,
      z3: a.z3 + (b.z3 - a.z3) * t,
      strands: a.strands.map((st, k) => lerpPt(st, b.strands[k], t)),
      occL: lerpPt(a.occL, b.occL, t),
      occR: lerpPt(a.occR, b.occR, t),
      center: lerpPt(a.center, b.center, t),
      ndv: a.ndv + (b.ndv - a.ndv) * t,
      crossingAO: a.crossingAO + (b.crossingAO - a.crossingAO) * t
    });

    const splits = [];
    const isAuxSplit = new Set();
    for (let i = 0; i < N; i++) {
      const a = getWrappedVert(i);
      const b = getWrappedVert(i + 1);
      if ((a.ndv >= 0 && b.ndv < 0) || (a.ndv < 0 && b.ndv >= 0)) {
        const denom = a.ndv - b.ndv;
        const frac = Math.abs(denom) > 1e-8 ? (a.ndv / denom) : 0.5;
        splits.push(i + Math.max(0.001, Math.min(0.999, frac)));
      }
    }

    if (splits.length < 2) {
      for (const sVal of [landmarks.BR, landmarks.EYE, landmarks.TR, landmarks.BL, landmarks.TL]) {
        const pos = sVal * N;
        splits.push(pos);
        isAuxSplit.add(pos);
      }
    } else {
      splits.sort((a, b) => a - b);
      const extra = [];
      for (let k = 0; k < splits.length; k++) {
        const a = splits[k];
        const b = (k + 1 < splits.length) ? splits[k + 1] : splits[0] + N;
        if (b - a > N * 0.42) {
          const midPos = ((a + b) * 0.5) % N;
          extra.push(midPos);
          isAuxSplit.add(midPos);
        }
      }
      for (const e of extra) splits.push(e);
    }

    splits.sort((a, b) => a - b);
    const cleanSplits = [];
    for (const spVal of splits) {
      if (cleanSplits.length === 0 || (spVal - cleanSplits[cleanSplits.length - 1]) > 1.5) {
        cleanSplits.push(spVal);
      }
    }

    const runs = [];
    for (let k = 0; k < cleanSplits.length; k++) {
      const startPos = cleanSplits[k];
      const endPos = (k + 1 < cleanSplits.length) ? cleanSplits[k + 1] : cleanSplits[0] + N;
      if (endPos - startPos < 1.2) continue;

      const pts = [];
      const sIdx = Math.floor(startPos);
      pts.push(lerpVert(getWrappedVert(sIdx), getWrappedVert(sIdx + 1), startPos - sIdx));
      for (let i = Math.ceil(startPos + 1e-4); i <= Math.floor(endPos - 1e-4); i++) {
        pts.push(getWrappedVert(i));
      }
      const eIdx = Math.floor(endPos);
      pts.push(lerpVert(getWrappedVert(eIdx), getWrappedVert(eIdx + 1), endPos - eIdx));
      if (pts.length < 2) continue;

      let zSum = 0, z0Sum = 0, z5Sum = 0;
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (let m = 0; m < pts.length; m++) {
        const pt = pts[m];
        zSum += pt.center.z;
        z0Sum += pt.strands[0].z;
        z5Sum += pt.strands[5].z;
        for (const ep of [pt.occL, pt.occR]) {
          if (ep.x < minX) minX = ep.x;
          if (ep.x > maxX) maxX = ep.x;
          if (ep.y < minY) minY = ep.y;
          if (ep.y > maxY) maxY = ep.y;
        }
      }

      const endKey = cleanSplits[(k + 1) % cleanSplits.length];
      runs.push({
        pts,
        avgZ: zSum / pts.length,
        strand0Closer: z0Sum > z5Sum,
        startIsAux: isAuxSplit.has(startPos),
        endIsAux: isAuxSplit.has(endKey),
        bbox: { minX: minX - 18, maxX: maxX + 18, minY: minY - 18, maxY: maxY + 18 }
      });
    }

    const R = runs.length;
    const adj = Array.from({ length: R }, () => []);
    const inDeg = new Int32Array(R);
    const overlapDist = Math.max(12, cfg.ribbonWidth * baseScale * 1.45);
    const overlapDist2 = overlapDist * overlapDist;

    for (let a = 0; a < R; a++) {
      const rA = runs[a];
      for (let b = a + 1; b < R; b++) {
        const rB = runs[b];
        if (rA.bbox.maxX < rB.bbox.minX || rB.bbox.maxX < rA.bbox.minX ||
            rA.bbox.maxY < rB.bbox.minY || rB.bbox.maxY < rA.bbox.minY) continue;

        let zDiffSum = 0, hits = 0;
        const stepA = Math.max(1, Math.floor(rA.pts.length / 28));
        const stepB = Math.max(1, Math.floor(rB.pts.length / 28));
        for (let ia = 0; ia < rA.pts.length; ia += stepA) {
          const pA = rA.pts[ia];
          for (let ib = 0; ib < rB.pts.length; ib += stepB) {
            const pB = rB.pts[ib];
            if (Math.abs(circDist(pA.s, pB.s)) < 0.045) continue;
            const dx = pA.center.x - pB.center.x;
            const dy = pA.center.y - pB.center.y;
            if (dx * dx + dy * dy < overlapDist2) {
              zDiffSum += (pA.center.z - pB.center.z);
              hits++;
            }
          }
        }
        if (hits > 0) {
          const avgDiff = zDiffSum / hits;
          if (avgDiff < -0.002) { adj[a].push(b); inDeg[b]++; }
          else if (avgDiff > 0.002) { adj[b].push(a); inDeg[a]++; }
        }
      }
    }

    const visited = new Uint8Array(R);
    const sortedRuns = [];
    for (let step = 0; step < R; step++) {
      let best = -1;
      for (let i = 0; i < R; i++) {
        if (!visited[i] && inDeg[i] === 0 && (best === -1 || runs[i].avgZ < runs[best].avgZ)) best = i;
      }
      if (best === -1) {
        for (let i = 0; i < R; i++) {
          if (!visited[i] && (best === -1 || runs[i].avgZ < runs[best].avgZ)) best = i;
        }
      }
      visited[best] = 1;
      sortedRuns.push(runs[best]);
      for (const nxt of adj[best]) inDeg[nxt]--;
    }

    return { sortedRuns, gradP0, gradP1, bassScale, bassBloom, highSparkle, pulseEnergy };
  }

  function render(timeSec, useAudio) {
    if (!ctx || !canvas) return;
    const cfg = state.config;
    const bass = useAudio ? state.smoothBass : 0;
    const mid = useAudio ? state.smoothMid : 0;
    const high = useAudio ? state.smoothHigh : 0;

    const { sortedRuns, gradP0, gradP1, bassScale, bassBloom, highSparkle, pulseEnergy } =
      buildRuns(stageW, stageH, timeSec, bass, mid, high);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    const stops = cfg.palette.stops;
    const masterGrad = ctx.createLinearGradient(gradP0.x, gradP0.y, gradP1.x, gradP1.y);
    for (const st of stops) masterGrad.addColorStop(st.pos, st.color);

    const useBloom = cfg.bloom > 0.05 && bloomCtx && bloomCanvas;
    const bloomScale = 0.5;
    let bloomGrad = null;
    if (useBloom) {
      bloomCtx.setTransform(bloomScale, 0, 0, bloomScale, 0, 0);
      bloomCtx.clearRect(0, 0, stageW / bloomScale, stageH / bloomScale);
      bloomCtx.lineCap = 'butt';
      bloomCtx.lineJoin = 'round';
      bloomGrad = bloomCtx.createLinearGradient(gradP0.x, gradP0.y, gradP1.x, gradP1.y);
      for (const st of stops) bloomGrad.addColorStop(st.pos, st.color);
    }

    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    const railW = Math.max(1.8, (2.4 + bassScale * 0.9) * Math.min(1.15, stageW / 240));
    const innerW = Math.max(0.65, 0.85 * Math.min(1.15, stageW / 240));
    const depthNorm = Math.max(0.55, cfg.depthSpread);
    const zSpan = 0.34 * depthNorm;
    const baseGlassAlpha = Math.min(0.88, cfg.glassFill * (0.72 + 0.32 * cfg.outerBoost));

    for (let rIdx = 0; rIdx < sortedRuns.length; rIdx++) {
      const run = sortedRuns[rIdx];
      const pts = run.pts;
      const midShade = evalPointShade(pts[Math.floor((pts.length - 1) * 0.5)], depthNorm, zSpan, cfg.outerBoost);

      // Transparent occlusion punch-out so overlapping runs stay crisp over the WebGL shader
      traceRunPoly(ctx, pts, true, run.startIsAux, run.endIsAux);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();

      if (cfg.glassFill > 0.005) {
        traceRunPoly(ctx, pts, false, run.startIsAux, run.endIsAux);
        ctx.fillStyle = masterGrad;
        ctx.globalAlpha = Math.min(0.88, baseGlassAlpha * (0.45 + 0.55 * midShade.litClamped));
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }

      const strandOrder = run.strand0Closer ? [5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5];
      for (let sIdx = 0; sIdx < 6; sIdx++) {
        const k = strandOrder[sIdx];
        const isOuter = (k === 0 || k === 5);

        traceStrand(ctx, pts, k);
        ctx.strokeStyle = masterGrad;
        ctx.lineWidth = isOuter ? railW : innerW;
        ctx.globalAlpha = isOuter ? (0.55 + 0.45 * midShade.litClamped) : (0.28 + 0.44 * midShade.litClamped);
        ctx.stroke();

        if (isOuter) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(0.5, railW * 0.28);
          ctx.globalAlpha = Math.min(0.88, midShade.railCore + highSparkle * 0.26 * midShade.frontMix);
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;

        if (useBloom && isOuter) {
          traceStrand(bloomCtx, pts, k);
          bloomCtx.strokeStyle = bloomGrad;
          bloomCtx.lineWidth = railW * 2.2;
          bloomCtx.globalAlpha = 0.55 * (0.45 + 0.55 * midShade.litClamped);
          bloomCtx.stroke();
        }
      }

      // Traveling pulse packets along the Möbius rails
      if (cfg.react.pulse && useAudio) {
        const pStrength = Math.min(1.0, 0.2 + pulseEnergy * 0.8);
        for (const head of [state.pulsePhase, (state.pulsePhase + 0.5) % 1.0]) {
          for (let m = 0; m < pts.length - 1; m++) {
            const dist = Math.abs(circDist(pts[m].s, head));
            if (dist < 0.065) {
              const falloff = Math.exp(-(dist * dist) / (2 * 0.022 * 0.022));
              const pAlpha = falloff * pStrength * (0.45 + 0.55 * midShade.frontMix);
              if (pAlpha > 0.04) {
                for (const rk of [0, 5]) {
                  const a = pts[m].strands[rk];
                  const b = pts[m + 1].strands[rk];
                  ctx.beginPath();
                  ctx.moveTo(a.x, a.y);
                  ctx.lineTo(b.x, b.y);
                  ctx.strokeStyle = '#FFFFFF';
                  ctx.lineWidth = railW * (0.65 + 0.4 * falloff);
                  ctx.globalAlpha = Math.min(0.95, pAlpha);
                  ctx.stroke();
                }
              }
            }
          }
        }
        ctx.globalAlpha = 1.0;
      }
    }

    if (useBloom) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      const blurPx = Math.min(10, (4.5 + bassBloom * 3.5) * cfg.bloom);
      ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      ctx.globalAlpha = Math.min(0.82, 0.42 * cfg.bloom + bassBloom * 0.18 + state.spinEnergy * 0.25 + state.pulseEnergy * 0.3);
      ctx.drawImage(bloomCanvas, 0, 0, stageW, stageH);
      ctx.filter = 'none';
      ctx.restore();
    }

    // Crisp tracked "NEOBYTE" wordmark lockup below ribbon (from Studio v8.2)
    const fontSize = Math.max(10, Math.min(18, stageW * 0.068));
    const wordY = stageH - fontSize * 0.95;
    ctx.save();
    ctx.font = `800 ${fontSize.toFixed(1)}px 'Syne', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = cfg.palette.accentMid || '#8A78FF';
    ctx.shadowBlur = 10 + bassBloom * 10;
    const word = 'NEOBYTE';
    const tracking = fontSize * 0.34;
    const widths = Array.from(word).map(ch => ctx.measureText(ch).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + tracking * (word.length - 1);
    let cursorX = stageW * 0.5 - totalW * 0.5;
    for (let i = 0; i < word.length; i++) {
      ctx.fillText(word[i], cursorX + widths[i] * 0.5, wordY);
      cursorX += widths[i] + tracking;
    }
    ctx.restore();
  }

  function resize() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    stageW = Math.max(120, Math.round(rect.width || 240));
    stageH = Math.max(96, Math.round(rect.height || 170));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stageW * dpr);
    canvas.height = Math.round(stageH * dpr);
    if (bloomCanvas) {
      bloomCanvas.width = Math.max(64, Math.floor(stageW * 0.5));
      bloomCanvas.height = Math.max(48, Math.floor(stageH * 0.5));
    }
    if (!state.enabled && state.staticFrame) render(0, false);
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function frame(now) {
    rafId = null;
    if (!state.enabled || document.hidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) * 0.001));
    lastFrameAt = now;
    const timeSec = (now - startTime) * 0.001;

    state.smoothBass += (Math.min(1.2, state.bass + state.pulseEnergy * 0.65) - state.smoothBass) * 0.32;
    state.smoothMid += (state.mid - state.smoothMid) * 0.26;
    state.smoothHigh += (Math.min(1.2, state.high + state.spinEnergy * 0.4) - state.smoothHigh) * 0.30;
    state.spinEnergy *= 0.93;
    state.pulseEnergy *= 0.91;
    if (state.spinEnergy < 0.002) state.spinEnergy = 0;
    if (state.pulseEnergy < 0.002) state.pulseEnergy = 0;

    if (state.config.react.pulse) {
      const speed = 0.18 + state.smoothBass * state.config.reactivity * 0.45;
      state.pulsePhase = (state.pulsePhase + dt * speed) % 1.0;
    }

    if (!state.dragging) {
      if (Math.abs(state.velYaw) > 0.0005 || Math.abs(state.velPitch) > 0.0005) {
        state.yaw += state.velYaw;
        state.pitch = Math.max(-1.15, Math.min(1.15, state.pitch + state.velPitch));
        state.velYaw *= 0.92;
        state.velPitch *= 0.92;
      } else if (state.config.autoReturn) {
        state.yaw += (HERO_YAW - state.yaw) * 0.045;
        state.pitch += (HERO_PITCH - state.pitch) * 0.045;
      }
    }

    render(timeSec, true);
    rafId = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (rafId !== null || !state.enabled || document.hidden || !canvas) return;
    lastFrameAt = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function mount(el) {
    canvas = el;
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    if (!ctx) return;

    bloomCanvas = document.createElement('canvas');
    bloomCtx = bloomCanvas.getContext('2d');

    rebuildArcLengthCurve();
    rebuildTwistProfile();
    resize();

    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      // Smaller central hit region on touch outside VIS mode so edge swipes keep scrolling
      if (e.pointerType === 'touch' && !document.body.classList.contains('vis-mode')) {
        const rect = canvas.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
        if (Math.abs(nx - 0.5) > 0.28 || Math.abs(ny - 0.5) > 0.30) return;
      }
      state.dragging = true;
      state.velYaw = 0;
      state.velPitch = 0;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (!state.enabled && state.staticFrame) startLoop();
    });
    canvas.addEventListener('pointermove', e => {
      if (!state.dragging) return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      const vy = dx * 0.009;
      const vp = dy * 0.009;
      state.yaw += vy;
      state.pitch = Math.max(-1.15, Math.min(1.15, state.pitch + vp));
      state.velYaw = vy * 0.85;
      state.velPitch = vp * 0.85;
      state.spinEnergy = Math.min(1.0, state.spinEnergy + Math.hypot(vy, vp) * 3.5);
      if (!state.enabled && state.staticFrame) render(0, false);
    });
    const endDrag = () => { state.dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else if (state.enabled) startLoop();
    });

    if (state.enabled) startLoop();
    else if (state.staticFrame) render(0, false);
  }

  function setConfig(override, theme) {
    const base = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    if (theme && theme.primary && theme.secondary) {
      const mid = mixHex(theme.primary, theme.secondary, 0.5);
      base.palette = {
        accentA: theme.primary,
        accentMid: mid,
        accentB: theme.secondary,
        stops: [
          { pos: 0.00, color: theme.primary },
          { pos: 0.50, color: mid },
          { pos: 1.00, color: theme.secondary }
        ]
      };
    }
    if (override && typeof override === 'object') {
      Object.assign(base, override);
      if (override.corners) base.corners = Object.assign({}, DEFAULT_CONFIG.corners, override.corners);
      if (override.react) base.react = Object.assign({}, DEFAULT_CONFIG.react, override.react);
      if (override.palette && Array.isArray(override.palette.stops)) {
        base.palette = override.palette;
      }
    }
    state.config = base;
    rebuildArcLengthCurve();
    rebuildTwistProfile();
    if (!state.enabled && state.staticFrame) render(0, false);
  }

  return {
    mount,
    setConfig,
    setAudio(bass, mid, high) {
      state.bass = bass || 0;
      state.mid = mid || 0;
      state.high = high || 0;
    },
    pulse(strength = 0.75) {
      state.pulseEnergy = Math.min(1.0, Math.max(state.pulseEnergy, strength));
    },
    setEnabled(val, opts = {}) {
      state.enabled = Boolean(val);
      state.staticFrame = Boolean(opts.staticFrame);
      if (!canvas) return;
      if (state.enabled) {
        canvas.style.opacity = '1';
        startLoop();
      } else {
        stopLoop();
        if (state.staticFrame) {
          canvas.style.opacity = '1';
          render(0, false);
        } else {
          canvas.style.opacity = '0.28';
          render(0, false);
        }
      }
    }
  };
})();
