(() => {
  'use strict';

  const widget = document.getElementById('dspScope');
  const drawer = document.getElementById('scopeDrawer');
  if (!widget || !drawer) return;

  const waveCanvas = document.getElementById('dspWaveCanvas');
  const fftCanvas = document.getElementById('dspFftCanvas');
  const waveCtx = waveCanvas.getContext('2d');
  const fftCtx = fftCanvas.getContext('2d');

  const freqSlider = document.getElementById('dspFreqSlider');
  const cutoffSlider = document.getElementById('dspCutoffSlider');
  const qSlider = document.getElementById('dspQSlider');
  const freqVal = document.getElementById('dspFreqVal');
  const cutoffVal = document.getElementById('dspCutoffVal');
  const qVal = document.getElementById('dspQVal');
  const notePill = document.getElementById('dspNotePill');
  const statusLine = document.getElementById('dspStatusLine');

  const waveBtns = widget.querySelectorAll('.wave-btn');
  const micToggle = document.getElementById('dspMicToggle');
  const holdToggle = document.getElementById('dspHoldToggle');
  const audioToggle = document.getElementById('dspAudioToggle');
  const viewToggle = document.getElementById('dspViewToggle');
  const drawToggle = document.getElementById('dspDrawToggle');
  const filterToggle = document.getElementById('dspFilterToggle');
  const waveLabel = document.getElementById('dspWaveLabel');
  const keyStrip = document.getElementById('dspKeyStrip');
  const octDownBtn = document.getElementById('dspOctDown');
  const octUpBtn = document.getElementById('dspOctUp');

  // Constants for Log-scale FFT & Bode Display
  const MIN_F = 40;
  const MAX_F = 12000;
  const MIN_Q = 0.5;
  const MAX_Q = 14.0;
  const MIN_DB = -42;
  const MAX_DB = 24;
  const CUSTOM_HARMONICS = 16;
  const DRAW_SAMPLES = 128;

  const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass'];
  const FILTER_LABELS = { lowpass: 'LPF 12dB', highpass: 'HPF 12dB', bandpass: 'BPF 12dB' };

  const VIEW_MODES = ['scope', 'epicycles', 'lissajous'];
  const VIEW_NEXT_LABELS = {
    scope: 'Epicycles',
    epicycles: 'X-Y Phase',
    lissajous: 'Scope'
  };

  const state = {
    drawerOpen: false,
    inViewport: true,
    wave: 'sawtooth',
    filterType: 'lowpass',
    freq: 220,
    cutoff: 1800,
    q: 1.6,
    audioOn: false,
    micOn: false,
    viewMode: 'scope', // 'scope' | 'epicycles' | 'lissajous'
    hold: false,
    octaveOffset: 0,
    epicyclePhase: 0,
    lissajousPhase: 0,
    traceBuffer: [],
    fftHover: null,
    draggingNode: false,
    scrubbingWave: false,
    scrubStartX: 0,
    scrubStartFreq: 220,
    shiftHeld: false,
    drawArmed: false,
    drawingWave: false,
    drawRaw: null,
    drawMask: null,
    lastDrawIdx: -1,
    lastDrawVal: 0,
    justDrewAt: 0,
    customWave: null // { real: Float32Array, imag: Float32Array, harmonics: [{ amp, sign, phase } | null] }
  };

  // Canvas logical sizes (kept synced via ResizeObserver so phosphor trails persist)
  const sizes = {
    wave: { w: 340, h: 190 },
    fft: { w: 340, h: 190 }
  };

  const reducedMotionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function isReducedMotion() {
    return document.body.classList.contains('reduce-motion') || Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function getScreenBg() {
    return '#0d0f12';
  }

  function getTrailFill(alpha) {
    return `rgba(13, 15, 18, ${alpha})`;
  }

  function syncCanvasSize(canvas, key) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(100, Math.round(rect.width));
    const h = Math.max(100, Math.round(rect.height));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = getScreenBg();
      ctx.fillRect(0, 0, w, h);
    }
    sizes[key].w = w;
    sizes[key].h = h;
    return true;
  }

  function syncAllCanvases() {
    syncCanvasSize(waveCanvas, 'wave');
    syncCanvasSize(fftCanvas, 'fft');
  }

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (!state.drawerOpen) return;
      syncAllCanvases();
    });
    ro.observe(waveCanvas);
    ro.observe(fftCanvas);
  }

  // Mapping Helpers
  const freqToNorm = (f) => Math.log(Math.max(MIN_F, Math.min(MAX_F, f)) / MIN_F) / Math.log(MAX_F / MIN_F);
  const normToFreq = (n) => MIN_F * Math.pow(MAX_F / MIN_F, Math.max(0, Math.min(1, n)));
  const qToNorm = (q) => Math.log(Math.max(MIN_Q, Math.min(MAX_Q, q)) / MIN_Q) / Math.log(MAX_Q / MIN_Q);
  const normToQ = (n) => MIN_Q * Math.pow(MAX_Q / MIN_Q, Math.max(0, Math.min(1, n)));

  const freqToX = (f, w) => freqToNorm(f) * w;
  const xToFreq = (x, w) => normToFreq(x / w);
  const dbToY = (db, h) => {
    const norm = (db - MIN_DB) / (MAX_DB - MIN_DB);
    return h - Math.max(0, Math.min(1, norm)) * (h - 24) - 8;
  };
  const yToDb = (y, h) => {
    const norm = (h - 8 - y) / (h - 24);
    return MIN_DB + Math.max(0, Math.min(1, norm)) * (MAX_DB - MIN_DB);
  };

  function freqToNoteName(f) {
    const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const midi = Math.round(69 + 12 * Math.log2(f / 440));
    const name = notes[((midi % 12) + 12) % 12];
    const oct = Math.floor(midi / 12) - 1;
    return `${name}${oct}`;
  }

  function formatHz(f) {
    return f >= 1000 ? `${(f / 1000).toFixed(2)} kHz` : `${Math.round(f)} Hz`;
  }

  function formatDeg(rad) {
    let deg = (rad * 180) / Math.PI;
    while (deg > 180) deg -= 360;
    while (deg < -180) deg += 360;
    const rounded = Math.round(deg);
    return `${rounded > 0 ? '+' : ''}${rounded}°`;
  }

  // Complex 2nd-order Biquad Filter Transfer Function (Magnitude + Phase)
  function filterTransfer(f, fc, q, type) {
    const r = f / fc;
    const realD = 1 - r * r;
    const imagD = r / q;
    const magD = Math.sqrt(realD * realD + imagD * imagD) || 1e-6;
    const phaseD = Math.atan2(imagD, realD);

    if (type === 'lowpass') {
      return { mag: 1 / magD, phase: -phaseD };
    }
    if (type === 'highpass') {
      return { mag: (r * r) / magD, phase: Math.PI - phaseD };
    }
    return { mag: (r / q) / magD, phase: Math.PI / 2 - phaseD };
  }

  // Unified harmonic description: { amp, sign, phase }
  // sin(n*theta + phase) matches both Scope and Epicycle coordinates
  function getHarmonic(n, wave) {
    if (wave === 'custom' && state.customWave) {
      if (n < 1 || n > CUSTOM_HARMONICS) return null;
      return state.customWave.harmonics[n] || null;
    }
    if (wave === 'sine') return n === 1 ? { amp: 1, sign: 1, phase: 0 } : null;
    if (wave === 'sawtooth') return { amp: 1 / n, sign: 1, phase: 0 };
    if (wave === 'square') return n % 2 === 1 ? { amp: 1 / n, sign: 1, phase: 0 } : null;
    if (wave === 'triangle') {
      if (n % 2 === 0) return null;
      const sign = ((n - 1) / 2) % 2 === 0 ? 1 : -1;
      return { amp: 1.25 / (n * n), sign, phase: 0 };
    }
    return null;
  }

  // 16-harmonic real DFT on drawn single-cycle waveform
  function buildCustomWaveFromSamples(samples) {
    const N = samples.length;
    const real = new Float32Array(CUSTOM_HARMONICS + 1);
    const imag = new Float32Array(CUSTOM_HARMONICS + 1);
    const harmonics = new Array(CUSTOM_HARMONICS + 1).fill(null);

    for (let n = 1; n <= CUSTOM_HARMONICS; n++) {
      let a = 0; // cosine coefficient (real)
      let b = 0; // sine coefficient (imag)
      for (let k = 0; k < N; k++) {
        const theta = (2 * Math.PI * n * k) / N;
        a += samples[k] * Math.cos(theta);
        b += samples[k] * Math.sin(theta);
      }
      real[n] = (2 / N) * a;
      imag[n] = (2 / N) * b;
    }

    // Normalize reconstructed peak cleanly so quiet scribbles play clearly
    let peak = 0;
    for (let k = 0; k < N; k++) {
      const t = (2 * Math.PI * k) / N;
      let val = 0;
      for (let n = 1; n <= CUSTOM_HARMONICS; n++) {
        val += real[n] * Math.cos(n * t) + imag[n] * Math.sin(n * t);
      }
      const av = Math.abs(val);
      if (av > peak) peak = av;
    }

    if (peak < 0.02) {
      // Degenerate flat click -> pure sine fallback (clear residual noise harmonics)
      real.fill(0);
      imag.fill(0);
      imag[1] = 1;
      harmonics[1] = { amp: 1, sign: 1, phase: 0 };
      return { real, imag, harmonics, activeCount: 1 };
    }

    const scale = 0.95 / peak;
    let activeCount = 0;
    for (let n = 1; n <= CUSTOM_HARMONICS; n++) {
      real[n] *= scale;
      imag[n] *= scale;
      const amp = Math.hypot(real[n], imag[n]);
      // a*cos(x) + b*sin(x) = amp * sin(x + atan2(a, b))
      if (amp >= 0.008) {
        harmonics[n] = { amp, sign: 1, phase: Math.atan2(real[n], imag[n]) };
        activeCount++;
      }
    }

    return { real, imag, harmonics, activeCount };
  }

  function finalizeDrawnWave() {
    const raw = state.drawRaw;
    const mask = state.drawMask;
    if (!raw || !mask) return;

    const filled = new Float32Array(DRAW_SAMPLES);
    const drawnIndices = [];
    for (let i = 0; i < DRAW_SAMPLES; i++) {
      if (mask[i]) {
        filled[i] = raw[i];
        drawnIndices.push(i);
      }
    }

    if (drawnIndices.length < 2) return;

    // Linearly interpolate any untouched segments (including periodic wraparound)
    const count = drawnIndices.length;
    for (let p = 0; p < count; p++) {
      const i0 = drawnIndices[p];
      const i1 = drawnIndices[(p + 1) % count];
      const v0 = filled[i0];
      const v1 = filled[i1];
      const span = (i1 - i0 + DRAW_SAMPLES) % DRAW_SAMPLES;
      if (span <= 1) continue;
      for (let step = 1; step < span; step++) {
        const idx = (i0 + step) % DRAW_SAMPLES;
        const frac = step / span;
        filled[idx] = v0 + (v1 - v0) * frac;
      }
    }

    state.customWave = buildCustomWaveFromSamples(filled);
    state.wave = 'custom';
    state.traceBuffer = [];
    state.justDrewAt = performance.now();
    state.drawArmed = false;

    waveBtns.forEach(b => b.classList.remove('active'));
    applyOscWave();

    const nCount = state.customWave.activeCount;
    setStatus(`<strong>Custom Wave</strong> (${nCount}/16 DFT harmonics) · Play notes or try <strong>Epicycles / X-Y</strong>`);
    updateUI();
    if (state.hold) {
      const { w, h } = sizes.wave;
      waveCtx.fillStyle = getScreenBg();
      waveCtx.fillRect(0, 0, w, h);
      renderWave();
      renderFFT();
    }
  }

  // Web Audio Engine
  let audioCtx = null;
  let osc = null;
  let customPeriodicWave = null;
  let lastCustomWaveRef = null;
  let micStream = null;
  let micSource = null;
  let filter = null;
  let comp = null;
  let gain = null;
  let preAnalyser = null;
  let analyser = null;
  let preTimeBuf = null;
  let micTimeBuf = null;
  let micFreqBuf = null;

  function initAudio() {
    if (audioCtx) return;
    // Let Web Audio play past the iOS hardware mute switch (iOS 17+)
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) { /* ignore */ }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();

    osc = audioCtx.createOscillator();
    filter = audioCtx.createBiquadFilter();
    comp = audioCtx.createDynamicsCompressor();
    gain = audioCtx.createGain();
    preAnalyser = audioCtx.createAnalyser();
    analyser = audioCtx.createAnalyser();

    applyOscWave();
    osc.frequency.value = state.freq;

    filter.type = state.filterType;
    filter.frequency.value = state.cutoff;
    filter.Q.value = state.q;

    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 8;

    gain.gain.value = 0;

    preAnalyser.fftSize = 1024;
    preAnalyser.smoothingTimeConstant = 0.5;
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
    preTimeBuf = new Float32Array(preAnalyser.fftSize);
    micTimeBuf = new Float32Array(analyser.fftSize);
    micFreqBuf = new Float32Array(analyser.frequencyBinCount);

    // Source -> preAnalyser (for raw X in live Mic Lissajous) -> filter -> analyser -> comp -> gain -> out
    osc.connect(filter);
    filter.connect(analyser);
    analyser.connect(comp);
    comp.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
  }

  function applyOscWave() {
    if (!audioCtx || !osc) return;
    if (state.wave === 'custom' && state.customWave) {
      if (lastCustomWaveRef !== state.customWave) {
        customPeriodicWave = audioCtx.createPeriodicWave(
          state.customWave.real,
          state.customWave.imag,
          { disableNormalization: false }
        );
        lastCustomWaveRef = state.customWave;
      }
      if (customPeriodicWave) {
        osc.setPeriodicWave(customPeriodicWave);
      }
    } else if (state.wave !== 'custom') {
      osc.type = state.wave;
    }
  }

  function syncAudioParams() {
    if (!audioCtx || !filter) return;
    const now = audioCtx.currentTime;
    if (osc) {
      applyOscWave();
      osc.frequency.setTargetAtTime(state.freq, now, 0.012);
    }
    filter.type = state.filterType;
    filter.frequency.setTargetAtTime(state.cutoff, now, 0.012);
    filter.Q.setTargetAtTime(state.q, now, 0.012);
  }

  function stopMicStream() {
    if (micStream) {
      micStream.getTracks().forEach(t => t.stop());
      micStream = null;
    }
    if (micSource) {
      try { micSource.disconnect(); } catch (_) { /* ignore */ }
      micSource = null;
    }
    if (osc && filter) {
      try { osc.connect(filter); } catch (_) { /* ignore */ }
    }
    state.micOn = false;
    micToggle.classList.remove('active');
  }

  function updateWaveCursorClass() {
    const canDraw = !state.micOn && (state.shiftHeld || state.drawArmed);
    waveCanvas.classList.toggle('draw-ready', canDraw && !state.drawingWave);
    waveCanvas.classList.toggle('is-drawing', state.drawingWave);
  }

  function updateUI() {
    freqVal.textContent = formatHz(state.freq);
    cutoffVal.textContent = formatHz(state.cutoff);
    qVal.textContent = state.q.toFixed(2);
    notePill.textContent = state.micOn ? 'MIC' : freqToNoteName(state.freq);

    freqSlider.value = Math.round(state.freq);
    cutoffSlider.value = Math.round(freqToNorm(state.cutoff) * 1000);
    qSlider.value = Math.round(qToNorm(state.q) * 1000);

    filterToggle.textContent = FILTER_LABELS[state.filterType];
    viewToggle.textContent = VIEW_NEXT_LABELS[state.viewMode];
    viewToggle.classList.toggle('mode-epicycles', state.viewMode === 'epicycles');
    viewToggle.classList.toggle('mode-lissajous', state.viewMode === 'lissajous');

    micToggle.setAttribute('aria-pressed', state.micOn ? 'true' : 'false');
    holdToggle.setAttribute('aria-pressed', state.hold ? 'true' : 'false');
    audioToggle.setAttribute('aria-pressed', state.audioOn ? 'true' : 'false');
    if (drawToggle) {
      drawToggle.classList.toggle('is-armed', state.drawArmed);
      drawToggle.setAttribute('aria-pressed', state.drawArmed ? 'true' : 'false');
      drawToggle.textContent = state.drawArmed ? 'Drawing' : 'Draw';
    }

    const isCustom = state.wave === 'custom' && !state.micOn;
    waveLabel.classList.toggle('custom-active', isCustom);

    if (state.drawingWave) {
      waveLabel.innerHTML = '<span>DRAW</span> · RELEASE FOR DFT';
    } else if (state.drawArmed && !state.micOn) {
      waveLabel.innerHTML = '<span>DRAW</span> · DRAG TO SKETCH';
    } else if (state.shiftHeld && !state.micOn) {
      waveLabel.innerHTML = '<span>SHIFT+DRAG</span> · DRAW WAVE';
    } else if (state.micOn) {
      waveLabel.innerHTML = state.viewMode === 'lissajous'
        ? '<span>MIC</span> · X-Y PHASE'
        : '<span>MIC</span> · LIVE INPUT';
    } else if (state.viewMode === 'epicycles') {
      waveLabel.innerHTML = isCustom
        ? '<span>CUSTOM</span> · EPICYCLE CHAIN'
        : '<span>FOURIER</span> · EPICYCLE CHAIN';
    } else if (state.viewMode === 'lissajous') {
      waveLabel.innerHTML = isCustom
        ? '<span>CUSTOM</span> · X-Y PHASE'
        : '<span>X-Y</span> · LISSAJOUS PHASE';
    } else {
      const prefix = isCustom ? 'CUSTOM' : 'TIME';
      waveLabel.innerHTML = state.hold
        ? `<span>${prefix}</span> · HOLD`
        : `<span>${prefix}</span> · TRIGGERED`;
    }

    updateWaveCursorClass();
    syncAudioParams();

    if (state.drawerOpen && isReducedMotion()) {
      renderWave();
      renderFFT();
    }
  }

  function setStatus(html) {
    statusLine.innerHTML = html;
  }

  // Toggle Live Microphone Mode
  async function toggleMic() {
    if (state.micOn) {
      stopMicStream();
      if (state.audioOn && gain && audioCtx) {
        gain.gain.setTargetAtTime(0.14, audioCtx.currentTime, 0.03);
      }
      setStatus('Returned to <strong>Oscillator</strong> source');
      updateUI();
      return;
    }

    try {
      initAudio();
      if (!audioCtx) throw new Error('Web Audio unavailable');
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micSource = audioCtx.createMediaStreamSource(micStream);
      try { osc.disconnect(); } catch (_) { /* ignore */ }
      micSource.connect(preAnalyser);
      micSource.connect(filter);

      gain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.02);
      state.micOn = true;
      if (state.viewMode === 'epicycles') state.viewMode = 'scope';
      micToggle.classList.add('active');
      setStatus('<strong>Mic Live</strong> (muted to stop feedback) · Try <strong>X-Y Phase</strong> with filter');
      updateUI();
    } catch (_) {
      setStatus('<strong>Mic unavailable</strong> (permission denied or non-HTTPS)');
    }
  }

  // Drawing Helpers
  function drawGrid(ctx, w, h, logX = false) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();

    if (logX) {
      const freqs = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
      for (const f of freqs) {
        const x = freqToX(f, w);
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      const dbs = [12, 0, -12, -24, -36];
      for (const db of dbs) {
        const y = dbToY(db, h);
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
    } else {
      for (let i = 1; i < 6; i++) {
        const x = (w / 6) * i;
        ctx.moveTo(x, 0); ctx.lineTo(x, h);
      }
      for (let j = 1; j < 4; j++) {
        const y = (h / 4) * j;
        ctx.moveTo(0, y); ctx.lineTo(w, y);
      }
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    const axisY = logX ? dbToY(0, h) : h / 2;
    ctx.moveTo(0, axisY);
    ctx.lineTo(w, axisY);
    ctx.stroke();
  }

  function renderDrawOverlay(w, h) {
    waveCtx.fillStyle = getScreenBg();
    waveCtx.fillRect(0, 0, w, h);
    drawGrid(waveCtx, w, h, false);

    // Subtle single-cycle bracket guides
    waveCtx.strokeStyle = 'rgba(255, 230, 0, 0.22)';
    waveCtx.setLineDash([3, 3]);
    waveCtx.lineWidth = 1;
    waveCtx.beginPath();
    waveCtx.moveTo(4, 24); waveCtx.lineTo(4, h - 10);
    waveCtx.moveTo(w - 4, 24); waveCtx.lineTo(w - 4, h - 10);
    waveCtx.stroke();
    waveCtx.setLineDash([]);

    const raw = state.drawRaw;
    const mask = state.drawMask;
    if (!raw || !mask) return;

    // Glow pass
    let started = false;
    waveCtx.beginPath();
    for (let i = 0; i < DRAW_SAMPLES; i++) {
      if (!mask[i]) { started = false; continue; }
      const x = (i / (DRAW_SAMPLES - 1)) * w;
      const y = h / 2 - raw[i] * (h * 0.41);
      if (!started) { waveCtx.moveTo(x, y); started = true; }
      else waveCtx.lineTo(x, y);
    }
    waveCtx.strokeStyle = 'rgba(255, 230, 0, 0.28)';
    waveCtx.lineWidth = 6;
    waveCtx.stroke();

    // Core sketch beam
    waveCtx.strokeStyle = '#ffe600';
    waveCtx.lineWidth = 2;
    waveCtx.stroke();
  }

  // Render X-Y Lissajous Phase Mode (Raw Pre-Filter X vs Post-Filter Y)
  function renderLissajous(w, h) {
    waveCtx.fillStyle = getTrailFill(isReducedMotion() ? 1 : 0.24);
    waveCtx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w * 0.36, h * 0.39);

    // Subtle square graticule + center axes + 0°/180° reference diagonals
    waveCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    waveCtx.lineWidth = 1;
    waveCtx.strokeRect(cx - radius, cy - radius, radius * 2, radius * 2);

    waveCtx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    waveCtx.beginPath();
    waveCtx.moveTo(cx - radius - 14, cy);
    waveCtx.lineTo(cx + radius + 14, cy);
    waveCtx.moveTo(cx, cy - radius - 8);
    waveCtx.lineTo(cx, cy + radius + 8);
    waveCtx.stroke();

    // Faint diagonal guides showing 0° (/) and 180° (\)
    waveCtx.save();
    waveCtx.setLineDash([2, 4]);
    waveCtx.strokeStyle = 'rgba(255, 230, 0, 0.12)';
    waveCtx.beginPath();
    waveCtx.moveTo(cx - radius, cy + radius);
    waveCtx.lineTo(cx + radius, cy - radius);
    waveCtx.moveTo(cx - radius, cy - radius);
    waveCtx.lineTo(cx + radius, cy + radius);
    waveCtx.stroke();
    waveCtx.restore();

    if (state.micOn && analyser && preAnalyser) {
      preAnalyser.getFloatTimeDomainData(preTimeBuf);
      analyser.getFloatTimeDomainData(micTimeBuf);

      const count = Math.min(512, preTimeBuf.length, micTimeBuf.length);
      waveCtx.beginPath();
      for (let i = 0; i < count; i++) {
        const px = cx + Math.tanh(preTimeBuf[i] * 2.2) * radius;
        const py = cy - Math.tanh(micTimeBuf[i] * 2.2) * radius;
        if (i === 0) waveCtx.moveTo(px, py);
        else waveCtx.lineTo(px, py);
      }
      waveCtx.strokeStyle = 'rgba(0, 229, 255, 0.25)';
      waveCtx.lineWidth = 4;
      waveCtx.stroke();
      waveCtx.strokeStyle = '#00e5ff';
      waveCtx.lineWidth = 1.6;
      waveCtx.stroke();

      waveCtx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      waveCtx.font = '9px "JetBrains Mono", ui-monospace, monospace';
      waveCtx.fillText('X: MIC RAW  Y: FILT', 8, h - 7);
      return;
    }

    const SAMPLES = 192;
    const xs = new Float32Array(SAMPLES + 1);
    const ys = new Float32Array(SAMPLES + 1);
    const maxH = state.wave === 'custom' ? CUSTOM_HARMONICS : 20;

    let maxAbsX = 0;
    let maxAbsY = 0;
    for (let i = 0; i <= SAMPLES; i++) {
      const theta = (i / SAMPLES) * Math.PI * 2;
      let rawSum = 0;
      let filtSum = 0;
      for (let n = 1; n <= maxH; n++) {
        const harm = getHarmonic(n, state.wave);
        if (!harm) continue;
        const hFreq = n * state.freq;
        if (hFreq > 20000) break;
        const tf = filterTransfer(hFreq, state.cutoff, state.q, state.filterType);
        const arg = n * theta + harm.phase;
        rawSum += harm.sign * harm.amp * Math.sin(arg);
        filtSum += harm.sign * harm.amp * tf.mag * Math.sin(arg + tf.phase);
      }
      xs[i] = rawSum;
      ys[i] = filtSum;
      const ax = Math.abs(rawSum);
      const ay = Math.abs(filtSum);
      if (ax > maxAbsX) maxAbsX = ax;
      if (ay > maxAbsY) maxAbsY = ay;
    }

    const normX = maxAbsX > 1e-4 ? 1 / maxAbsX : 1;
    // Keep true scale (gentle soft saturation when resonance boosts Y > 1.35x X)
    const relGainY = maxAbsY * normX;
    const showGhost = relGainY < 0.62 && maxAbsY > 1e-4;

    // Ghost normalized-Y loop so the 180° flip stays unmistakably legible even at deep cutoff
    if (showGhost) {
      const ghostNormY = 1 / maxAbsY;
      waveCtx.save();
      waveCtx.setLineDash([3, 3]);
      waveCtx.beginPath();
      for (let i = 0; i <= SAMPLES; i++) {
        const px = cx + xs[i] * normX * radius;
        const py = cy - ys[i] * ghostNormY * radius;
        if (i === 0) waveCtx.moveTo(px, py);
        else waveCtx.lineTo(px, py);
      }
      waveCtx.strokeStyle = 'rgba(255, 230, 0, 0.38)';
      waveCtx.lineWidth = 1.1;
      waveCtx.stroke();
      waveCtx.restore();
    }

    // Main phosphor X-Y curve (outer halo + crisp core)
    waveCtx.beginPath();
    for (let i = 0; i <= SAMPLES; i++) {
      const px = cx + xs[i] * normX * radius;
      const py = cy - Math.tanh(ys[i] * normX * 0.72) * (radius / Math.tanh(0.72));
      if (i === 0) waveCtx.moveTo(px, py);
      else waveCtx.lineTo(px, py);
    }
    waveCtx.strokeStyle = 'rgba(0, 229, 255, 0.24)';
    waveCtx.lineWidth = 5;
    waveCtx.stroke();

    waveCtx.strokeStyle = '#00e5ff';
    waveCtx.lineWidth = 1.85;
    waveCtx.stroke();

    // Animated beam spot tracing around the Lissajous figure
    const spotIdx = Math.floor(((state.lissajousPhase % (Math.PI * 2)) / (Math.PI * 2)) * SAMPLES);
    const sx = cx + xs[spotIdx] * normX * radius;
    const sy = cy - Math.tanh(ys[spotIdx] * normX * 0.72) * (radius / Math.tanh(0.72));
    waveCtx.beginPath();
    waveCtx.arc(sx, sy, 5.5, 0, Math.PI * 2);
    waveCtx.fillStyle = 'rgba(255, 230, 0, 0.28)';
    waveCtx.fill();
    waveCtx.beginPath();
    waveCtx.arc(sx, sy, 2.4, 0, Math.PI * 2);
    waveCtx.fillStyle = '#ffe600';
    waveCtx.fill();

    // Fundamental phase lag readout
    const tf0 = filterTransfer(state.freq, state.cutoff, state.q, state.filterType);
    waveCtx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    waveCtx.fillStyle = '#ffe600';
    waveCtx.fillText(`Δφ(f₀) ${formatDeg(tf0.phase)}`, 8, h - 7);
    waveCtx.fillStyle = 'rgba(148, 163, 184, 0.68)';
    const legend = showGhost ? 'Y NORM GHOST' : 'X: RAW · Y: FILT';
    const lw = waveCtx.measureText(legend).width;
    waveCtx.fillText(legend, w - lw - 8, h - 7);

    state.lissajousPhase += 0.045;
  }

  // Schmitt-style rising-edge zero-crossing trigger with hysteresis and sub-sample interpolation
  function findRisingEdgeTrigger(buf, maxSearch, hysteresis) {
    const limit = Math.min(maxSearch, buf.length - 1);
    let armed = false;
    for (let i = 0; i < limit; i++) {
      const v = buf[i];
      if (v <= -hysteresis) {
        armed = true;
      } else if (armed && i > 0 && buf[i - 1] < 0 && v >= 0) {
        const denom = v - buf[i - 1];
        const frac = denom > 1e-6 ? (-buf[i - 1] / denom) : 0;
        return (i - 1) + Math.max(0, Math.min(1, frac));
      }
    }
    // Fallback: plain rising crossing when signal amplitude is below hysteresis
    for (let i = 1; i < limit; i++) {
      if (buf[i - 1] < 0 && buf[i] >= 0) {
        const denom = buf[i] - buf[i - 1];
        const frac = denom > 1e-6 ? (-buf[i - 1] / denom) : 0;
        return (i - 1) + Math.max(0, Math.min(1, frac));
      }
    }
    return 0;
  }

  // 1. Render Left Canvas: Triggered Scope OR Fourier Epicycles OR X-Y Lissajous
  function renderWave() {
    const { w, h } = sizes.wave;

    if (state.drawingWave) {
      renderDrawOverlay(w, h);
      return;
    }

    if (state.viewMode === 'lissajous') {
      renderLissajous(w, h);
      return;
    }

    if (state.micOn && analyser) {
      waveCtx.fillStyle = getTrailFill(isReducedMotion() ? 1 : 0.35);
      waveCtx.fillRect(0, 0, w, h);
      drawGrid(waveCtx, w, h, false);

      analyser.getFloatTimeDomainData(micTimeBuf);
      const triggerIdx = Math.floor(findRisingEdgeTrigger(micTimeBuf, Math.floor(micTimeBuf.length / 2), 0.025));

      waveCtx.beginPath();
      waveCtx.strokeStyle = '#00e5ff';
      waveCtx.lineWidth = 1.8;
      const samples = Math.min(512, micTimeBuf.length - triggerIdx);
      for (let x = 0; x < w; x++) {
        const idx = triggerIdx + Math.floor((x / w) * samples);
        const y = h / 2 - micTimeBuf[idx] * (h * 0.44);
        if (x === 0) waveCtx.moveTo(x, y);
        else waveCtx.lineTo(x, y);
      }
      waveCtx.stroke();
      return;
    }

    if (state.viewMode === 'epicycles') {
      waveCtx.fillStyle = getScreenBg();
      waveCtx.fillRect(0, 0, w, h);
      drawGrid(waveCtx, w, h, false);

      const cx = w * 0.22;
      const cy = h * 0.54;
      const traceStartX = w * 0.44;
      const baseScale = Math.min(w * 0.145, h * 0.31);

      const phasors = [];
      for (let n = 1; n <= CUSTOM_HARMONICS; n++) {
        const harm = getHarmonic(n, state.wave);
        if (!harm) continue;
        const hFreq = n * state.freq;
        const tf = filterTransfer(hFreq, state.cutoff, state.q, state.filterType);
        const effAmp = harm.amp * tf.mag;
        if (effAmp < 0.012) continue;
        phasors.push({ n, amp: effAmp, sign: harm.sign, phase: harm.phase + tf.phase });
      }

      const totalAmp = phasors.reduce((acc, p) => acc + p.amp, 0) || 1;
      const normScale = totalAmp > 1.35 ? baseScale * (1.35 / totalAmp) : baseScale;

      let px = cx;
      let py = cy;

      for (let i = 0; i < phasors.length; i++) {
        const p = phasors[i];
        const r = p.amp * normScale;
        const angle = p.n * state.epicyclePhase + p.phase;
        const nx = px + r * Math.cos(angle) * p.sign;
        const ny = py - r * Math.sin(angle) * p.sign;

        waveCtx.beginPath();
        waveCtx.strokeStyle = i === 0
          ? 'rgba(0, 229, 255, 0.4)'
          : 'rgba(255, 0, 127, 0.34)';
        waveCtx.lineWidth = i === 0 ? 1.2 : 0.9;
        waveCtx.arc(px, py, r, 0, Math.PI * 2);
        waveCtx.stroke();

        waveCtx.beginPath();
        waveCtx.strokeStyle = i === 0
          ? 'rgba(0, 229, 255, 0.88)'
          : 'rgba(226, 232, 240, 0.56)';
        waveCtx.lineWidth = 1.1;
        waveCtx.moveTo(px, py);
        waveCtx.lineTo(nx, ny);
        waveCtx.stroke();

        px = nx;
        py = ny;
      }

      state.traceBuffer.unshift(py);
      const maxPts = Math.max(80, Math.floor(w - traceStartX - 8));
      if (state.traceBuffer.length > maxPts) state.traceBuffer.length = maxPts;

      waveCtx.beginPath();
      waveCtx.setLineDash([3, 3]);
      waveCtx.strokeStyle = 'rgba(255, 230, 0, 0.65)';
      waveCtx.lineWidth = 1;
      waveCtx.moveTo(px, py);
      waveCtx.lineTo(traceStartX, py);
      waveCtx.stroke();
      waveCtx.setLineDash([]);

      waveCtx.fillStyle = '#ffe600';
      waveCtx.beginPath();
      waveCtx.arc(px, py, 2.8, 0, Math.PI * 2);
      waveCtx.fill();

      waveCtx.beginPath();
      waveCtx.arc(traceStartX, py, 2.6, 0, Math.PI * 2);
      waveCtx.fill();

      waveCtx.beginPath();
      waveCtx.strokeStyle = '#00e5ff';
      waveCtx.lineWidth = 1.9;
      for (let i = 0; i < state.traceBuffer.length; i++) {
        const tx = traceStartX + i;
        const ty = state.traceBuffer[i];
        if (i === 0) waveCtx.moveTo(tx, ty);
        else waveCtx.lineTo(tx, ty);
      }
      waveCtx.stroke();

      const stepSpeed = Math.min(0.075, Math.max(0.018, (state.freq / 220) * 0.036));
      state.epicyclePhase += stepSpeed;
      return;
    }

    // Standard Oscilloscope Mode: Phosphor persistence trail + Rising-edge Trigger Lock
    waveCtx.fillStyle = getTrailFill(isReducedMotion() ? 1 : 0.25);
    waveCtx.fillRect(0, 0, w, h);
    drawGrid(waveCtx, w, h, false);

    const cycles = Math.max(1.5, Math.min(4.5, state.freq / 95));
    const timeSpan = cycles / state.freq;
    const maxHarmonics = state.wave === 'custom' ? CUSTOM_HARMONICS : 28;

    const sampleCount = Math.ceil(w);
    const oneCycle = Math.ceil(sampleCount / cycles);
    const trigWindow = Math.min(oneCycle + 8, sampleCount);
    const raw = new Float32Array(sampleCount + trigWindow);
    for (let i = 0; i < raw.length; i++) {
      const t = (i / sampleCount) * timeSpan;
      let y = 0;
      for (let n = 1; n <= maxHarmonics; n++) {
        const harm = getHarmonic(n, state.wave);
        if (!harm) continue;
        const hFreq = n * state.freq;
        if (hFreq > 20000) break;
        const tf = filterTransfer(hFreq, state.cutoff, state.q, state.filterType);
        y += harm.sign * harm.amp * tf.mag * Math.sin(2 * Math.PI * hFreq * t + harm.phase + tf.phase);
      }
      raw[i] = Math.tanh(y * 0.72);
    }

    const trigPos = findRisingEdgeTrigger(raw, trigWindow, 0.015);
    const sampleRawAt = (pos) => {
      const i0 = Math.max(0, Math.min(raw.length - 1, Math.floor(pos)));
      const i1 = Math.min(raw.length - 1, i0 + 1);
      const frac = pos - Math.floor(pos);
      return raw[i0] + (raw[i1] - raw[i0]) * frac;
    };

    waveCtx.beginPath();
    waveCtx.strokeStyle = state.wave === 'custom'
      ? 'rgba(255, 230, 0, 0.22)'
      : 'rgba(0, 229, 255, 0.25)';
    waveCtx.lineWidth = 4.5;
    for (let x = 0; x < sampleCount; x++) {
      const py = h / 2 - sampleRawAt(x + trigPos) * (h * 0.39);
      if (x === 0) waveCtx.moveTo(x, py);
      else waveCtx.lineTo(x, py);
    }
    waveCtx.stroke();

    waveCtx.beginPath();
    waveCtx.strokeStyle = state.wave === 'custom' ? '#ffe600' : '#00e5ff';
    waveCtx.lineWidth = 1.75;
    for (let x = 0; x < sampleCount; x++) {
      const py = h / 2 - sampleRawAt(x + trigPos) * (h * 0.39);
      if (x === 0) waveCtx.moveTo(x, py);
      else waveCtx.lineTo(x, py);
    }
    waveCtx.stroke();
  }

  // 2. Render Right Canvas: Log FFT Spectrum + Bode Transfer Curve + Interactive X/Y Node
  function renderFFT() {
    const { w, h } = sizes.fft;
    fftCtx.fillStyle = getScreenBg();
    fftCtx.fillRect(0, 0, w, h);
    drawGrid(fftCtx, w, h, true);

    fftCtx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    fftCtx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    for (const [f, lbl] of [[100, '100'], [500, '500'], [1000, '1k'], [5000, '5k']]) {
      fftCtx.fillText(lbl, freqToX(f, w) + 2, h - 4);
    }

    // Bode Magnitude Transfer Curve (Yellow)
    fftCtx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const f = xToFreq(x, w);
      const tf = filterTransfer(f, state.cutoff, state.q, state.filterType);
      const db = 20 * Math.log10(Math.max(1e-4, tf.mag));
      const y = dbToY(db, h);
      if (x === 0) fftCtx.moveTo(x, y);
      else fftCtx.lineTo(x, y);
    }
    fftCtx.strokeStyle = 'rgba(255, 230, 0, 0.78)';
    fftCtx.lineWidth = 1.6;
    fftCtx.stroke();

    fftCtx.lineTo(w, h);
    fftCtx.lineTo(0, h);
    fftCtx.closePath();
    fftCtx.fillStyle = 'rgba(255, 230, 0, 0.05)';
    fftCtx.fill();

    const harmonicsList = [];
    let micNyquist = 0;

    if (state.micOn && analyser && audioCtx) {
      analyser.getFloatFrequencyData(micFreqBuf);
      const nyquist = audioCtx.sampleRate / 2;
      micNyquist = nyquist;
      const barCount = 56;
      const barW = Math.max(2, (w / barCount) - 1.5);

      for (let i = 0; i < barCount; i++) {
        const f = normToFreq((i + 0.5) / barCount);
        const bin = Math.max(0, Math.min(micFreqBuf.length - 1, Math.round((f / nyquist) * micFreqBuf.length)));
        const rawBinDb = micFreqBuf[bin];
        const db = Number.isFinite(rawBinDb) ? Math.max(MIN_DB, Math.min(MAX_DB, rawBinDb + 42)) : MIN_DB;
        const y = dbToY(db, h);
        const bx = (i / barCount) * w;
        fftCtx.fillStyle = 'rgba(255, 0, 127, 0.78)';
        fftCtx.fillRect(bx, y, barW, h - y - 12);
      }
    } else {
      const maxBars = state.wave === 'custom' ? CUSTOM_HARMONICS : 36;
      for (let n = 1; n <= maxBars; n++) {
        const harm = getHarmonic(n, state.wave);
        if (!harm) continue;
        const hFreq = n * state.freq;
        if (hFreq > MAX_F) break;
        if (hFreq < MIN_F) continue;

        const tf = filterTransfer(hFreq, state.cutoff, state.q, state.filterType);
        const rawDb = 20 * Math.log10(Math.max(1e-4, harm.amp));
        const filtDb = 20 * Math.log10(Math.max(1e-4, harm.amp * tf.mag));
        const bx = freqToX(hFreq, w);
        const rawY = dbToY(rawDb, h);
        const filtY = dbToY(filtDb, h);
        const baseY = h - 12;

        fftCtx.fillStyle = 'rgba(255, 0, 127, 0.16)';
        fftCtx.fillRect(bx - 2, rawY, 4, Math.max(0, baseY - rawY));

        if (filtDb > MIN_DB + 1) {
          fftCtx.fillStyle = '#ff007f';
          fftCtx.fillRect(bx - 2, filtY, 4, Math.max(0, baseY - filtY));
          fftCtx.fillStyle = '#ff8ec6';
          fftCtx.fillRect(bx - 2, filtY, 4, 2);
        }

        harmonicsList.push({ n, freq: hFreq, db: filtDb, x: bx, y: filtY });
      }
    }

    // Draggable Cutoff / Q Node
    const nodeX = freqToX(state.cutoff, w);
    const nodeDb = 20 * Math.log10(state.q);
    const nodeY = dbToY(nodeDb, h);

    fftCtx.strokeStyle = 'rgba(255, 230, 0, 0.35)';
    fftCtx.lineWidth = 1;
    fftCtx.setLineDash([3, 3]);
    fftCtx.beginPath();
    fftCtx.moveTo(nodeX, 0);
    fftCtx.lineTo(nodeX, h - 12);
    fftCtx.stroke();
    fftCtx.setLineDash([]);

    fftCtx.beginPath();
    fftCtx.arc(nodeX, nodeY, state.draggingNode ? 10 : 7.5, 0, Math.PI * 2);
    fftCtx.fillStyle = 'rgba(255, 230, 0, 0.2)';
    fftCtx.fill();

    fftCtx.beginPath();
    fftCtx.arc(nodeX, nodeY, 4.2, 0, Math.PI * 2);
    fftCtx.fillStyle = '#ffe600';
    fftCtx.fill();
    fftCtx.strokeStyle = getScreenBg();
    fftCtx.lineWidth = 1.5;
    fftCtx.stroke();

    // Hover Harmonic Inspector Reticle
    if (state.fftHover && !state.draggingNode) {
      const hx = Math.max(0, Math.min(w, state.fftHover.x));
      const hy = Math.max(0, Math.min(h, state.fftHover.y));
      let snap = null;
      let minDist = 14;
      for (const item of harmonicsList) {
        const d = Math.abs(item.x - hx);
        if (d < minDist) { minDist = d; snap = item; }
      }

      const rx = snap ? snap.x : hx;
      const rFreq = snap ? snap.freq : xToFreq(hx, w);
      let rDb;
      if (snap) {
        rDb = snap.db;
      } else if (state.micOn && micFreqBuf && micNyquist > 0) {
        const bin = Math.max(0, Math.min(micFreqBuf.length - 1, Math.round((rFreq / micNyquist) * micFreqBuf.length)));
        const rawBinDb = micFreqBuf[bin];
        rDb = Number.isFinite(rawBinDb) ? Math.max(MIN_DB, Math.min(MAX_DB, rawBinDb + 42)) : MIN_DB;
      } else {
        rDb = yToDb(hy, h);
      }
      const tag = snap
        ? `H${snap.n} · ${formatHz(rFreq)} · ${rDb.toFixed(1)} dB`
        : `${formatHz(rFreq)} · ${rDb.toFixed(1)} dB`;

      fftCtx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
      fftCtx.lineWidth = 1;
      fftCtx.beginPath();
      fftCtx.moveTo(rx, 22);
      fftCtx.lineTo(rx, h - 12);
      fftCtx.stroke();

      if (snap) {
        fftCtx.beginPath();
        fftCtx.arc(snap.x, snap.y, 4, 0, Math.PI * 2);
        fftCtx.strokeStyle = '#00e5ff';
        fftCtx.lineWidth = 1.5;
        fftCtx.stroke();
      }

      fftCtx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      const tw = fftCtx.measureText(tag).width + 10;
      const boxX = Math.max(6, Math.min(w - tw - 6, rx - tw / 2));
      const boxY = 26;
      fftCtx.fillStyle = 'rgba(13, 15, 18, 0.92)';
      fftCtx.fillRect(boxX, boxY, tw, 17);
      fftCtx.strokeStyle = snap ? 'rgba(0, 229, 255, 0.6)' : 'rgba(100, 116, 139, 0.5)';
      fftCtx.strokeRect(boxX, boxY, tw, 17);
      fftCtx.fillStyle = snap ? '#00e5ff' : '#e2e8f0';
      fftCtx.fillText(tag, boxX + 5, boxY + 12);
    }
  }

  let rafId = null;

  function renderFrame() {
    rafId = null;
    if (!state.drawerOpen || !state.inViewport || document.hidden) return;
    if (isReducedMotion() && !state.drawingWave && !state.draggingNode && !state.micOn) {
      renderWave();
      renderFFT();
      return;
    }
    if (!state.hold || state.drawingWave) {
      renderWave();
      renderFFT();
    }
    rafId = requestAnimationFrame(renderFrame);
  }

  function startLoop() {
    if (rafId !== null || !state.drawerOpen || !state.inViewport || document.hidden) return;
    if (isReducedMotion() && !state.drawingWave && !state.draggingNode && !state.micOn) {
      renderWave();
      renderFFT();
      return;
    }
    rafId = requestAnimationFrame(renderFrame);
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // Pause rendering when scrolled off-screen or tab hidden
  if (typeof IntersectionObserver === 'function') {
    const io = new IntersectionObserver((entries) => {
      state.inViewport = entries.some(entry => entry.isIntersecting);
      if (state.inViewport && state.drawerOpen) {
        syncAllCanvases();
        startLoop();
      } else {
        stopLoop();
      }
    }, { threshold: 0.02 });
    io.observe(drawer);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (state.drawerOpen && state.inViewport) startLoop();
  });

  // --- Controls & Interactions ---
  freqSlider.addEventListener('input', (e) => {
    state.freq = parseFloat(e.target.value);
    updateUI();
  });

  cutoffSlider.addEventListener('input', (e) => {
    state.cutoff = normToFreq(parseFloat(e.target.value) / 1000);
    updateUI();
  });

  qSlider.addEventListener('input', (e) => {
    state.q = normToQ(parseFloat(e.target.value) / 1000);
    updateUI();
  });

  waveBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (state.micOn) stopMicStream();
      state.drawArmed = false;
      waveBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.wave = btn.dataset.wave;
      state.traceBuffer = [];
      applyOscWave();
      updateUI();
    });
  });

  micToggle.addEventListener('click', () => {
    state.drawArmed = false;
    toggleMic();
  });

  if (drawToggle) {
    drawToggle.addEventListener('click', () => {
      if (state.micOn) stopMicStream();
      state.drawArmed = !state.drawArmed;
      setStatus(state.drawArmed
        ? '<strong>Draw Mode</strong> · Sketch across the wave screen, lift for 16-harmonic DFT'
        : '<strong>Draw cancelled</strong> · Drag wave horizontally to bend pitch');
      updateUI();
    });
  }

  holdToggle.addEventListener('click', () => {
    state.hold = !state.hold;
    holdToggle.classList.toggle('active', state.hold);
    updateUI();
  });

  function cycleViewMode() {
    let idx = VIEW_MODES.indexOf(state.viewMode);
    if (state.micOn) {
      // Mic mode supports Scope and X-Y Phase (skip Epicycles)
      state.viewMode = state.viewMode === 'lissajous' ? 'scope' : 'lissajous';
    } else {
      state.viewMode = VIEW_MODES[(idx + 1) % VIEW_MODES.length];
    }
    state.traceBuffer = [];

    // Clear left screen crisply on mode transition so trails don't smear across modes
    const { w, h } = sizes.wave;
    waveCtx.fillStyle = getScreenBg();
    waveCtx.fillRect(0, 0, w, h);

    if (state.viewMode === 'scope') {
      setStatus('<strong>Scope Mode</strong> · Shift-drag canvas to draw your own 16-harmonic wave');
    } else if (state.viewMode === 'epicycles') {
      setStatus('<strong>Epicycle Mode</strong> · Sweep cutoff down to watch overtone circles collapse');
    } else {
      setStatus('<strong>X-Y Phase Mode</strong> · Drag yellow cutoff across f₀ to twist &amp; flip 180°');
    }
    updateUI();
  }

  function cycleFilterType() {
    const idx = (FILTER_TYPES.indexOf(state.filterType) + 1) % FILTER_TYPES.length;
    state.filterType = FILTER_TYPES[idx];
    setStatus(`Filter switched to <strong>${FILTER_LABELS[state.filterType]}</strong>`);
    updateUI();
  }

  viewToggle.addEventListener('click', cycleViewMode);
  filterToggle.addEventListener('click', cycleFilterType);

  // Live-audio tab indicator (prefix "▶ " + cyan dot on favicon)
  const baseTitle = document.title;
  const faviconEl = document.querySelector('link[rel="icon"]');
  const baseFaviconHref = faviconEl ? faviconEl.getAttribute('href') : null;
  const LIVE_FAVICON_URI = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
    '<rect width="32" height="32" fill="#121212"/>' +
    '<rect x="4" y="10" width="6" height="12" fill="#00FFFF"/>' +
    '<rect x="13" y="10" width="6" height="12" fill="#FF00FF"/>' +
    '<rect x="22" y="10" width="6" height="12" fill="#FFFF00"/>' +
    '<circle cx="26" cy="6" r="4.5" fill="#00FFFF" stroke="#121212" stroke-width="1.5"/>' +
    '</svg>'
  );

  function setLiveTabIndicator(active) {
    document.title = active ? `▶ ${baseTitle}` : baseTitle;
    if (faviconEl && baseFaviconHref) {
      faviconEl.setAttribute('href', active ? LIVE_FAVICON_URI : baseFaviconHref);
    }
  }

  // Note pill click cycles musical / harmonic pitch presets (great for X-Y phase)
  const NOTE_PRESETS = [
    { freq: 110, label: 'A2' },
    { freq: 146.83, label: 'D3' },
    { freq: 165, label: 'E3 (3:2)' },
    { freq: 220, label: 'A3' },
    { freq: 293.66, label: 'D4 (4:3)' },
    { freq: 330, label: 'E4 (3:2)' },
    { freq: 440, label: 'A4 (2:1)' }
  ];
  let notePresetIdx = 3; // A3
  if (notePill) {
    notePill.style.cursor = 'pointer';
    notePill.setAttribute('title', 'Click to step through pitch / harmonic presets');
    notePill.addEventListener('click', () => {
      if (state.micOn) return;
      notePresetIdx = (notePresetIdx + 1) % NOTE_PRESETS.length;
      const preset = NOTE_PRESETS[notePresetIdx];
      state.freq = preset.freq;
      updateUI();
      setStatus(`Preset <strong>${preset.label}</strong> · ${Math.round(preset.freq)} Hz`);
    });
  }

  audioToggle.addEventListener('click', () => {
    initAudio();
    if (!audioCtx) {
      setStatus('<strong>Web Audio unavailable</strong> in this browser');
      return;
    }
    state.audioOn = !state.audioOn;
    if (state.audioOn) {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      applyOscWave();
      if (!state.micOn) gain.gain.setTargetAtTime(0.14, audioCtx.currentTime, 0.03);
      audioToggle.textContent = 'Audio: On';
      audioToggle.classList.add('active');
      setLiveTabIndicator(true);
      setStatus('<strong>Audio Active</strong> · Play chromatic notes on keys <strong>A–K</strong>');
    } else {
      gain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.03);
      audioToggle.textContent = 'Audio: Off';
      audioToggle.classList.remove('active');
      setLiveTabIndicator(false);
    }
  });

  // FFT Canvas: Drag X/Y Node + Hover Inspector + Wheel Q + Double-click Filter Cycle
  function setFilterFromPointer(e) {
    const rect = fftCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    state.cutoff = xToFreq(x, rect.width);
    const db = yToDb(y, rect.height);
    state.q = Math.max(MIN_Q, Math.min(MAX_Q, Math.pow(10, db / 20)));
    updateUI();
  }

  fftCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    state.draggingNode = true;
    try { fftCanvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    setFilterFromPointer(e);
  });

  fftCanvas.addEventListener('pointermove', (e) => {
    const rect = fftCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    if (e.pointerType !== 'touch' || state.draggingNode) {
      state.fftHover = {
        x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
        y: Math.max(0, Math.min(rect.height, e.clientY - rect.top))
      };
    }
    if (state.draggingNode) setFilterFromPointer(e);
    else if ((isReducedMotion() || state.hold) && state.drawerOpen) renderFFT();
  });

  function clearFftHoverAndDrag(e) {
    state.draggingNode = false;
    const rect = fftCanvas.getBoundingClientRect();
    const outOfBounds = e && (
      e.clientX < rect.left || e.clientX > rect.right ||
      e.clientY < rect.top || e.clientY > rect.bottom
    );
    if (!e || e.pointerType === 'touch' || outOfBounds) {
      state.fftHover = null;
    }
    if ((isReducedMotion() || state.hold) && state.drawerOpen) renderFFT();
  }

  fftCanvas.addEventListener('pointerup', clearFftHoverAndDrag);
  fftCanvas.addEventListener('pointercancel', () => clearFftHoverAndDrag(null));
  fftCanvas.addEventListener('lostpointercapture', () => {
    if (state.draggingNode) clearFftHoverAndDrag(null);
  });
  fftCanvas.addEventListener('pointerleave', () => {
    state.fftHover = null;
    state.draggingNode = false;
    if ((isReducedMotion() || state.hold) && state.drawerOpen) renderFFT();
  });
  fftCanvas.addEventListener('dblclick', cycleFilterType);
  fftCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 1.08 : 0.92;
    state.q = Math.max(MIN_Q, Math.min(MAX_Q, state.q * step));
    updateUI();
  }, { passive: false });

  // Wave Canvas: Shift-Drag Custom Wave Draw OR Ribbon Pitch Scrub + Wheel + Dbl-Click Cycle
  function recordDrawSample(e) {
    const rect = waveCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(-1, Math.min(1, (rect.height / 2 - (e.clientY - rect.top)) / (rect.height * 0.41)));
    const idx = Math.max(0, Math.min(DRAW_SAMPLES - 1, Math.round(u * (DRAW_SAMPLES - 1))));

    if (state.lastDrawIdx < 0 || state.lastDrawIdx === idx) {
      state.drawRaw[idx] = v;
      state.drawMask[idx] = 1;
    } else {
      const start = state.lastDrawIdx;
      const startV = state.lastDrawVal;
      const dir = idx > start ? 1 : -1;
      const dist = Math.abs(idx - start);
      for (let step = 0; step <= dist; step++) {
        const cur = start + dir * step;
        const frac = dist > 0 ? step / dist : 1;
        state.drawRaw[cur] = startV + (v - startV) * frac;
        state.drawMask[cur] = 1;
      }
    }
    state.lastDrawIdx = idx;
    state.lastDrawVal = v;
  }

  waveCanvas.addEventListener('pointerdown', (e) => {
    if (state.micOn) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.shiftKey || state.drawArmed) {
      state.drawingWave = true;
      state.drawRaw = new Float32Array(DRAW_SAMPLES);
      state.drawMask = new Uint8Array(DRAW_SAMPLES);
      state.lastDrawIdx = -1;
      state.lastDrawVal = 0;
      try { waveCanvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      recordDrawSample(e);
      updateUI();
      if (state.drawerOpen) renderWave();
      return;
    }

    state.scrubbingWave = true;
    state.scrubStartX = e.clientX;
    state.scrubStartFreq = state.freq;
    try { waveCanvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  });

  waveCanvas.addEventListener('pointermove', (e) => {
    if (state.drawingWave) {
      recordDrawSample(e);
      if (isReducedMotion() && state.drawerOpen) renderWave();
      return;
    }
    if (!state.scrubbingWave) return;
    const dx = e.clientX - state.scrubStartX;
    const nextFreq = state.scrubStartFreq * Math.pow(2, dx / 180);
    state.freq = Math.max(55, Math.min(1200, nextFreq));
    updateUI();
  });

  function endWavePointer() {
    if (state.drawingWave) {
      const prevWave = state.wave;
      state.drawingWave = false;
      finalizeDrawnWave();
      state.drawRaw = null;
      state.drawMask = null;
      state.lastDrawIdx = -1;
      // If stroke was too short (< 2 samples), refresh UI & restore canvas trace
      if (state.wave === prevWave || !state.customWave) {
        updateUI();
      } else {
        updateWaveCursorClass();
      }
      if ((state.hold || isReducedMotion()) && state.drawerOpen) {
        const { w, h } = sizes.wave;
        waveCtx.fillStyle = getScreenBg();
        waveCtx.fillRect(0, 0, w, h);
        renderWave();
      }
    }
    state.scrubbingWave = false;
  }

  waveCanvas.addEventListener('pointerup', endWavePointer);
  waveCanvas.addEventListener('pointercancel', endWavePointer);
  waveCanvas.addEventListener('lostpointercapture', endWavePointer);

  waveCanvas.addEventListener('dblclick', () => {
    if (performance.now() - state.justDrewAt < 350) return;
    cycleViewMode();
  });

  waveCanvas.addEventListener('wheel', (e) => {
    if (state.micOn) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 1.03 : 0.97;
    state.freq = Math.max(55, Math.min(1200, state.freq * step));
    updateUI();
  }, { passive: false });

  // Track Shift key so wave canvas cursor & label subtly hint Draw mode
  function setShiftState(pressed) {
    if (state.shiftHeld === pressed) return;
    state.shiftHeld = pressed;
    if (state.drawerOpen) updateUI();
    else updateWaveCursorClass();
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift') setShiftState(true);
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') setShiftState(false);
  });
  window.addEventListener('blur', () => setShiftState(false));

  // Playable Chromatic Mini-Synth Keyboard (A–K + sharps, Z/X octave, Space hold)
  const KEY_TO_SEMITONE = {
    a: 0, w: 1, s: 2, e: 3, d: 4, f: 5,
    t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12
  };

  function isPaletteOpen() {
    return Boolean(document.querySelector('.kp-backdrop.is-open'));
  }

  function playSemitone(semitone, fromTouch = false) {
    if (state.micOn) return;
    const midi = 60 + state.octaveOffset * 12 + semitone;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    state.freq = Math.max(55, Math.min(1200, freq));
    updateUI();

    if (state.audioOn && audioCtx && filter) {
      const now = audioCtx.currentTime;
      const boost = Math.min(MAX_F, state.cutoff * 1.45);
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setValueAtTime(boost, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, state.cutoff), now + 0.14);
    } else if (fromTouch) {
      setStatus('Tap <strong>Audio: Off</strong> above to hear notes');
    }
  }

  // Touch-only sliding 1-octave mini-keyboard ribbon
  if (keyStrip) {
    let activeKeyEl = null;
    let stripSliding = false;

    function clearActiveKey() {
      if (activeKeyEl) {
        activeKeyEl.classList.remove('is-active');
        activeKeyEl = null;
      }
    }

    function triggerKeyAtPoint(clientX, clientY) {
      const hit = document.elementFromPoint(clientX, clientY);
      const keyBtn = hit && hit.closest ? hit.closest('.dsp-key') : null;
      if (!keyBtn || !keyStrip.contains(keyBtn) || keyBtn === activeKeyEl) return;
      clearActiveKey();
      activeKeyEl = keyBtn;
      keyBtn.classList.add('is-active');
      const semi = parseInt(keyBtn.dataset.semi, 10);
      if (!Number.isNaN(semi)) playSemitone(semi, true);
    }

    keyStrip.addEventListener('pointerdown', (e) => {
      stripSliding = true;
      try { keyStrip.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      triggerKeyAtPoint(e.clientX, e.clientY);
    });

    keyStrip.addEventListener('pointermove', (e) => {
      if (!stripSliding) return;
      triggerKeyAtPoint(e.clientX, e.clientY);
    });

    function endKeySlide() {
      stripSliding = false;
      clearActiveKey();
    }

    keyStrip.addEventListener('pointerup', endKeySlide);
    keyStrip.addEventListener('pointercancel', endKeySlide);
    keyStrip.addEventListener('lostpointercapture', endKeySlide);
  }

  if (octDownBtn) {
    octDownBtn.addEventListener('click', () => {
      state.octaveOffset = Math.max(-2, state.octaveOffset - 1);
      setStatus(`Keyboard octave: <strong>${4 + state.octaveOffset}</strong>`);
    });
  }

  if (octUpBtn) {
    octUpBtn.addEventListener('click', () => {
      state.octaveOffset = Math.min(2, state.octaveOffset + 1);
      setStatus(`Keyboard octave: <strong>${4 + state.octaveOffset}</strong>`);
    });
  }

  window.addEventListener('keydown', (e) => {
    if (!state.drawerOpen) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isPaletteOpen()) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && e.target.type !== 'range')) return;
    if (e.target && e.target.isContentEditable) return;

    const key = e.key.toLowerCase();

    if (e.code === 'Space' && widget.contains(document.activeElement)) {
      e.preventDefault();
      holdToggle.click();
      return;
    }

    if (key === 'z') {
      state.octaveOffset = Math.max(-2, state.octaveOffset - 1);
      setStatus(`Keyboard octave: <strong>${4 + state.octaveOffset}</strong>`);
      return;
    }
    if (key === 'x') {
      state.octaveOffset = Math.min(2, state.octaveOffset + 1);
      setStatus(`Keyboard octave: <strong>${4 + state.octaveOffset}</strong>`);
      return;
    }

    if (key in KEY_TO_SEMITONE && !state.micOn) {
      playSemitone(KEY_TO_SEMITONE[key], false);
    }
  });

  // Public Drawer Lifecycle Hooks (used by home.js)
  function onOpen() {
    state.drawerOpen = true;
    state.inViewport = true;
    updateUI();
    requestAnimationFrame(() => {
      syncAllCanvases();
      startLoop();
      // Paint an immediate crisp frame even if Hold is on
      renderWave();
      renderFFT();
    });
    // Ensure canvases settle sharply once CSS grid expand finishes
    setTimeout(() => {
      if (!state.drawerOpen) return;
      syncAllCanvases();
      if (state.hold) {
        renderWave();
        renderFFT();
      }
    }, 460);
  }

  function onClose() {
    state.drawerOpen = false;
    state.shiftHeld = false;
    state.drawArmed = false;
    state.drawingWave = false;
    state.drawRaw = null;
    state.drawMask = null;
    state.lastDrawIdx = -1;
    state.scrubbingWave = false;
    state.draggingNode = false;
    state.fftHover = null;
    stopLoop();
    if (state.micOn) {
      stopMicStream();
    }
    if (state.audioOn && gain && audioCtx) {
      gain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.03);
      state.audioOn = false;
      audioToggle.textContent = 'Audio: Off';
      audioToggle.classList.remove('active');
      audioToggle.setAttribute('aria-pressed', 'false');
    }
    setLiveTabIndicator(false);
    updateWaveCursorClass();
  }

  window.KYZER_DSP_SCOPE = {
    onOpen,
    onClose,
    focusWidget: () => {
      try { widget.focus({ preventScroll: true }); } catch (_) { widget.focus(); }
    }
  };

  window.addEventListener('themechange', () => {
    if (state.drawerOpen && (state.hold || isReducedMotion())) {
      renderWave();
      renderFFT();
    }
  });

  const handleMotionChange = () => {
    if (!state.drawerOpen) return;
    if (isReducedMotion()) {
      stopLoop();
      renderWave();
      renderFFT();
    } else {
      startLoop();
    }
  };

  const a11yReduceMotionEl = document.getElementById('a11yReduceMotion');
  if (a11yReduceMotionEl) {
    a11yReduceMotionEl.addEventListener('change', handleMotionChange);
  }

  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', handleMotionChange);
    } else if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(handleMotionChange);
    }
  }

  window.addEventListener('resize', () => {
    if (state.drawerOpen) syncAllCanvases();
  });

  updateUI();
})();
