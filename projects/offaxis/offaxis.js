/* ============================================================================
   OFF-AXIS · Interactive Engine
   Starfield canvas, hex thermal sweep, concept comparison canvas, and
   wide-desktop visor telemetry. Respects prefers-reduced-motion.
   ============================================================================ */

(() => {
  'use strict';

  // =========================================================================
  // GLOBAL STATE & MOTION PREFERENCE
  // =========================================================================
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReducedMotion = reducedMotionQuery.matches;

  let isThermal = false;
  let pendingThermal = null;
  let sliderPos = 0.5; // 0..1 split position for Concept Greybox -> Visual Target
  let isDraggingSlider = false;
  let heroAnimId = null;
  let hexAnimId = null;
  let isHeroVisible = true;
  let isPageVisible = !document.hidden;
  let lastHeroW = 0;
  let lastHeroH = 0;

  const body = document.body;
  const thermalDot = document.getElementById('thermalDot');
  const thermalBtnLabel = document.getElementById('thermalBtnLabel');
  const heroOpticsMode = document.getElementById('heroOpticsMode');
  const navThermalBtn = document.getElementById('navThermalBtn');
  const heroSection = document.querySelector('.hero-section');

  // =========================================================================
  // 1. LIVE CURSOR PITCH/ROLL VISOR TELEMETRY (WIDE DESKTOP ONLY)
  // =========================================================================
  const visorLeftTick = document.getElementById('visorLeftTick');
  const visorRightTick = document.getElementById('visorRightTick');
  const pitchReadout = document.getElementById('pitchReadout');
  const rollReadout = document.getElementById('rollReadout');

  window.addEventListener('mousemove', (e) => {
    if (window.innerWidth < 1440) return;

    const nx = (e.clientX / window.innerWidth) * 2 - 1;  // -1 .. 1
    const ny = (e.clientY / window.innerHeight) * 2 - 1; // -1 .. 1
    const pitchNum = -ny * 14;
    const rollNum = nx * 18;
    const pitchStr = (Math.abs(pitchNum) < 0.05 ? 0 : pitchNum).toFixed(1);
    const rollStr = (Math.abs(rollNum) < 0.05 ? 0 : rollNum).toFixed(1);

    if (pitchReadout) pitchReadout.textContent = `P ${pitchNum >= 0.05 ? '+' : ''}${pitchStr}°`;
    if (rollReadout) rollReadout.textContent = `R ${rollStr}°`;

    if (!prefersReducedMotion) {
      if (visorLeftTick) visorLeftTick.style.transform = `translateY(calc(-50% + ${ny * 12}px))`;
      if (visorRightTick) visorRightTick.style.transform = `translateY(calc(-50% + ${-ny * 12}px))`;
    } else {
      if (visorLeftTick) visorLeftTick.style.transform = 'translateY(-50%)';
      if (visorRightTick) visorRightTick.style.transform = 'translateY(-50%)';
    }
  }, { passive: true });

  // =========================================================================
  // 2. HERO DEEP-SPACE STARFIELD & ORBITAL HORIZON CANVAS
  // =========================================================================
  const heroCanvas = document.getElementById('heroCanvas');
  const heroCtx = heroCanvas ? heroCanvas.getContext('2d') : null;
  let heroStars = [];

  function resizeHeroCanvas() {
    if (!heroCanvas || !heroCtx) return;
    const cw = heroCanvas.clientWidth;
    const ch = heroCanvas.clientHeight;
    if (!cw || !ch) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    heroCanvas.width = Math.round(cw * dpr);
    heroCanvas.height = Math.round(ch * dpr);
    heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Avoid teleporting stars on tiny mobile address-bar jitter
    const needsReseed =
      heroStars.length === 0 ||
      Math.abs(cw - lastHeroW) > 24 ||
      Math.abs(ch - lastHeroH) > 80;

    if (needsReseed) {
      lastHeroW = cw;
      lastHeroH = ch;
      const count = Math.floor((cw * ch) / 9500);
      heroStars = Array.from({ length: Math.min(count, 160) }, () => ({
        x: Math.random() * cw,
        y: Math.random() * ch,
        r: Math.random() * 1.4 + 0.3,
        alpha: Math.random() * 0.65 + 0.2,
        vy: (Math.random() * 0.14 + 0.03) * (Math.random() > 0.5 ? 1 : -1),
        vx: (Math.random() - 0.5) * 0.08,
      }));
    }

    drawHeroFrame(false);
  }

  function drawHeroFrame(advance) {
    if (!heroCanvas || !heroCtx) return;
    const w = heroCanvas.clientWidth;
    const h = heroCanvas.clientHeight;
    if (!w || !h) return;

    heroCtx.clearRect(0, 0, w, h);

    // Background gradient
    const bgGrad = heroCtx.createRadialGradient(w * 0.5, h * 0.58, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    if (isThermal) {
      bgGrad.addColorStop(0, 'rgba(123, 44, 191, 0.28)');
      bgGrad.addColorStop(0.5, 'rgba(30, 9, 46, 0.9)');
      bgGrad.addColorStop(1, '#10041C');
    } else {
      bgGrad.addColorStop(0, 'rgba(20, 74, 108, 0.26)');
      bgGrad.addColorStop(0.45, 'rgba(10, 20, 34, 0.9)');
      bgGrad.addColorStop(1, '#060B13');
    }
    heroCtx.fillStyle = bgGrad;
    heroCtx.fillRect(0, 0, w, h);

    // Zero-G Stars (behind planets & ring band)
    for (const s of heroStars) {
      if (advance) {
        s.x += s.vx;
        s.y += s.vy;
        if (s.x < 0) s.x = w;
        if (s.x > w) s.x = 0;
        if (s.y < 0) s.y = h;
        if (s.y > h) s.y = 0;
      }

      heroCtx.fillStyle = isThermal
        ? `rgba(255, 243, 176, ${s.alpha * 0.55})`
        : `rgba(230, 236, 245, ${s.alpha * 0.88})`;
      heroCtx.beginPath();
      heroCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      heroCtx.fill();
    }

    // Upper-left bright moon (echoing prototype skybox)
    const moonR = Math.max(14, Math.min(w, h) * 0.032);
    const moonX = w * 0.16;
    const moonY = h * 0.22;
    heroCtx.save();
    const moonGlow = heroCtx.createRadialGradient(moonX, moonY, moonR * 0.6, moonX, moonY, moonR * 2.4);
    moonGlow.addColorStop(0, isThermal ? 'rgba(255, 183, 3, 0.2)' : 'rgba(180, 224, 255, 0.18)');
    moonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    heroCtx.fillStyle = moonGlow;
    heroCtx.beginPath();
    heroCtx.arc(moonX, moonY, moonR * 2.4, 0, Math.PI * 2);
    heroCtx.fill();

    const moonGrad = heroCtx.createRadialGradient(
      moonX - moonR * 0.35,
      moonY - moonR * 0.25,
      moonR * 0.1,
      moonX,
      moonY,
      moonR
    );
    if (isThermal) {
      moonGrad.addColorStop(0, '#FFF3B0');
      moonGrad.addColorStop(0.65, '#C77A1C');
      moonGrad.addColorStop(1, '#2D0D47');
    } else {
      moonGrad.addColorStop(0, '#F2F6FC');
      moonGrad.addColorStop(0.62, '#9FB4CE');
      moonGrad.addColorStop(1, '#1A273A');
    }
    heroCtx.fillStyle = moonGrad;
    heroCtx.beginPath();
    heroCtx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    heroCtx.fill();
    heroCtx.restore();

    // Upper-right eclipsed dark planet with atmospheric rim crescent
    const planetR = Math.max(95, Math.min(w, h) * 0.24);
    const planetX = w * 0.84;
    const planetY = -planetR * 0.08;
    heroCtx.save();
    const rimGrad = heroCtx.createRadialGradient(
      planetX - planetR * 0.14,
      planetY + planetR * 0.12,
      planetR * 0.86,
      planetX,
      planetY,
      planetR * 1.12
    );
    if (isThermal) {
      rimGrad.addColorStop(0, 'rgba(255, 183, 3, 0)');
      rimGrad.addColorStop(0.45, 'rgba(255, 183, 3, 0.34)');
      rimGrad.addColorStop(0.7, 'rgba(123, 44, 191, 0.18)');
      rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      rimGrad.addColorStop(0, 'rgba(212, 168, 83, 0)');
      rimGrad.addColorStop(0.45, 'rgba(232, 178, 120, 0.26)');
      rimGrad.addColorStop(0.72, 'rgba(56, 232, 255, 0.12)');
      rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    heroCtx.fillStyle = rimGrad;
    heroCtx.beginPath();
    heroCtx.arc(planetX, planetY, planetR * 1.12, 0, Math.PI * 2);
    heroCtx.fill();

    heroCtx.fillStyle = isThermal ? '#0E0419' : '#050911';
    heroCtx.beginPath();
    heroCtx.arc(planetX, planetY, planetR, 0, Math.PI * 2);
    heroCtx.fill();

    heroCtx.strokeStyle = isThermal ? 'rgba(255, 183, 3, 0.42)' : 'rgba(240, 200, 155, 0.34)';
    heroCtx.lineWidth = 1.5;
    heroCtx.beginPath();
    heroCtx.arc(planetX, planetY, planetR, Math.PI * 0.48, Math.PI * 1.02);
    heroCtx.stroke();
    heroCtx.restore();

    // Sweeping tilted planetary ring band behind the wordmark
    heroCtx.save();
    heroCtx.translate(w * 0.5, h * 0.56);
    heroCtx.rotate(-0.085);
    const bandW = w * 1.45;
    const bandH = Math.max(36, Math.min(h * 0.12, 92));
    const ringGrad = heroCtx.createLinearGradient(0, -bandH * 0.5, 0, bandH * 0.5);
    if (isThermal) {
      ringGrad.addColorStop(0, 'rgba(123, 44, 191, 0)');
      ringGrad.addColorStop(0.28, 'rgba(123, 44, 191, 0.2)');
      ringGrad.addColorStop(0.46, 'rgba(255, 183, 3, 0.28)');
      ringGrad.addColorStop(0.52, 'rgba(255, 243, 176, 0.34)');
      ringGrad.addColorStop(0.62, 'rgba(255, 183, 3, 0.16)');
      ringGrad.addColorStop(0.8, 'rgba(123, 44, 191, 0.12)');
      ringGrad.addColorStop(1, 'rgba(123, 44, 191, 0)');
    } else {
      ringGrad.addColorStop(0, 'rgba(56, 232, 255, 0)');
      ringGrad.addColorStop(0.24, 'rgba(28, 175, 210, 0.12)');
      ringGrad.addColorStop(0.46, 'rgba(56, 232, 255, 0.22)');
      ringGrad.addColorStop(0.51, 'rgba(220, 252, 255, 0.28)');
      ringGrad.addColorStop(0.6, 'rgba(56, 232, 255, 0.16)');
      ringGrad.addColorStop(0.78, 'rgba(28, 130, 175, 0.08)');
      ringGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    }
    heroCtx.fillStyle = ringGrad;
    heroCtx.fillRect(-bandW * 0.5, -bandH * 0.5, bandW, bandH);

    // Subtle crisp streak line inside ring core
    heroCtx.fillStyle = isThermal ? 'rgba(255, 243, 176, 0.18)' : 'rgba(210, 250, 255, 0.18)';
    heroCtx.fillRect(-bandW * 0.5, -1, bandW, 2);
    heroCtx.restore();

    // Subtle perspective tactical deck grid receding along bottom horizon
    const gridTop = h * 0.72;
    heroCtx.save();
    const gridStroke = isThermal ? 'rgba(255, 183, 3, 0.13)' : 'rgba(56, 232, 255, 0.12)';
    heroCtx.strokeStyle = gridStroke;
    heroCtx.lineWidth = 1;
    const cols = 10;
    for (let i = -cols; i <= cols; i++) {
      heroCtx.beginPath();
      heroCtx.moveTo(w * 0.5 + i * (w * 0.045), gridTop);
      heroCtx.lineTo(w * 0.5 + i * (w * 0.18), h);
      heroCtx.stroke();
    }
    for (let r = 1; r <= 5; r++) {
      const y = gridTop + Math.pow(r / 5, 1.85) * (h - gridTop);
      heroCtx.globalAlpha = r / 5;
      heroCtx.beginPath();
      heroCtx.moveTo(0, y);
      heroCtx.lineTo(w, y);
      heroCtx.stroke();
    }
    heroCtx.restore();
  }

  function renderHeroLoop() {
    if (prefersReducedMotion || !isHeroVisible || !isPageVisible) {
      heroAnimId = null;
      return;
    }
    drawHeroFrame(true);
    heroAnimId = requestAnimationFrame(renderHeroLoop);
  }

  function syncHeroAnimation() {
    const shouldRun = !prefersReducedMotion && isHeroVisible && isPageVisible;
    if (!shouldRun) {
      if (heroAnimId !== null) {
        cancelAnimationFrame(heroAnimId);
        heroAnimId = null;
      }
      drawHeroFrame(false);
    } else if (heroAnimId === null) {
      renderHeroLoop();
    }
  }

  if (heroSection && typeof IntersectionObserver === 'function') {
    const heroObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        isHeroVisible = entry.isIntersecting;
      }
      syncHeroAnimation();
    }, { threshold: 0 });
    heroObserver.observe(heroSection);
  }

  document.addEventListener('visibilitychange', () => {
    isPageVisible = !document.hidden;
    syncHeroAnimation();
  });

  // =========================================================================
  // 3. HEXAGONAL THERMAL OPTICS IRIS SWEEP (CANVAS SHADER EFFECT)
  // =========================================================================
  const hexCanvas = document.getElementById('hexSweepCanvas');
  const hexCtx = hexCanvas ? hexCanvas.getContext('2d') : null;

  function clearHexSweep() {
    if (hexAnimId !== null) {
      cancelAnimationFrame(hexAnimId);
      hexAnimId = null;
    }
    if (pendingThermal !== null) {
      const target = pendingThermal;
      pendingThermal = null;
      applyThermalState(target);
    }
    if (hexCtx && hexCanvas) {
      hexCtx.clearRect(0, 0, hexCanvas.width, hexCanvas.height);
    }
  }

  function triggerHexIrisSweep(nextThermalState) {
    if (prefersReducedMotion || !hexCanvas || !hexCtx) {
      pendingThermal = null;
      applyThermalState(nextThermalState);
      return;
    }

    pendingThermal = nextThermalState;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    hexCanvas.width = Math.round(w * dpr);
    hexCanvas.height = Math.round(h * dpr);
    hexCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const hexRadius = w < 640 ? 28 : 38;
    const hexW = Math.sqrt(3) * hexRadius;
    const hexH = 2 * hexRadius;
    const cx = w / 2;
    const cy = h / 2;
    const maxDist = Math.hypot(cx, cy);

    // Precompute hex grid cells with radial distance & slight shutter jitter
    const cells = [];
    const cols = Math.ceil(w / hexW) + 2;
    const rows = Math.ceil(h / (hexH * 0.75)) + 2;
    for (let r = -1; r < rows; r++) {
      for (let c = -1; c < cols; c++) {
        const x = c * hexW + (r % 2 === 0 ? 0 : hexW / 2);
        const y = r * (hexH * 0.75);
        const distNorm = Math.hypot(x - cx, y - cy) / maxDist; // 0 center .. 1 edge
        cells.push({
          x,
          y,
          edgeProgress: 1.0 - distNorm, // Edge-inward wave
          jitter: (Math.random() - 0.5) * 0.12,
        });
      }
    }

    const duration = 620; // ms
    const startTime = performance.now();
    let stateSwapped = false;

    if (hexAnimId !== null) cancelAnimationFrame(hexAnimId);

    function drawHex(x, y, radius) {
      hexCtx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = x + radius * Math.cos(angle);
        const py = y + radius * Math.sin(angle);
        if (i === 0) hexCtx.moveTo(px, py);
        else hexCtx.lineTo(px, py);
      }
      hexCtx.closePath();
    }

    function step(now) {
      const t = Math.min((now - startTime) / duration, 1);
      hexCtx.clearRect(0, 0, w, h);

      // Swap underlying page state at the midpoint of the sweep
      if (!stateSwapped && t >= 0.44) {
        stateSwapped = true;
        const target = pendingThermal !== null ? pendingThermal : nextThermalState;
        pendingThermal = null;
        applyThermalState(target);
      }

      for (const cell of cells) {
        // Multiplier 1.68 ensures even center cells with max negative jitter finish the 0.55 window cleanly
        const wavePos = t * 1.68 - cell.edgeProgress + cell.jitter;
        if (wavePos > 0 && wavePos < 0.55) {
          const pulse = Math.sin((wavePos / 0.55) * Math.PI);
          const scale = 0.45 + 0.55 * pulse;

          drawHex(cell.x, cell.y, hexRadius * scale);
          hexCtx.fillStyle = nextThermalState
            ? `rgba(123, 44, 191, ${pulse * 0.36})`
            : `rgba(56, 232, 255, ${pulse * 0.25})`;
          hexCtx.fill();

          hexCtx.strokeStyle = nextThermalState
            ? `rgba(255, 183, 3, ${pulse * 0.85})`
            : `rgba(56, 232, 255, ${pulse * 0.85})`;
          hexCtx.lineWidth = 1.4;
          hexCtx.stroke();
        }
      }

      if (t < 1) {
        hexAnimId = requestAnimationFrame(step);
      } else {
        hexCtx.clearRect(0, 0, w, h);
        hexAnimId = null;
      }
    }

    hexAnimId = requestAnimationFrame(step);
  }

  function applyThermalState(active) {
    isThermal = active;
    body.classList.toggle('thermal-active', isThermal);
    if (navThermalBtn) navThermalBtn.setAttribute('aria-pressed', String(isThermal));

    if (thermalDot) {
      thermalDot.classList.toggle('is-hot', isThermal);
    }

    if (thermalBtnLabel) {
      thermalBtnLabel.textContent = isThermal ? 'THERMAL ON' : 'THERMAL';
    }

    if (heroOpticsMode) {
      heroOpticsMode.textContent = isThermal
        ? 'OPTICS: THERMAL'
        : 'OPTICS: VISIBLE';
      heroOpticsMode.classList.toggle('text-hot-gold', isThermal);
      heroOpticsMode.classList.toggle('text-cyan', !isThermal);
    }

    drawHeroFrame(false);
    drawComparison();
  }

  function toggleThermal() {
    const nextState = pendingThermal !== null ? !pendingThermal : !isThermal;
    triggerHexIrisSweep(nextState);
  }

  if (navThermalBtn) navThermalBtn.addEventListener('click', toggleThermal);

  // Keyboard shortcut [T] (ignoring text inputs, selects, contentEditable, repeat, modifiers)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const target = e.target;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      toggleThermal();
    }
  });

  // =========================================================================
  // 4. INTERACTIVE VISIBLE -> THERMAL OPTICS WIPE CANVAS
  // =========================================================================
  const compContainer = document.getElementById('comparisonContainer');
  const compCanvas = document.getElementById('comparisonCanvas');
  const compCtx = compCanvas ? compCanvas.getContext('2d') : null;
  const sliderDivider = document.getElementById('sliderDivider');

  function getSceneMetrics(w, h) {
    const isNarrow = w < 440;
    return {
      isNarrow,
      domeX: w * (isNarrow ? 0.33 : 0.34),
      domeY: h * 0.44,
      domeR: Math.min(w, h) * (isNarrow ? 0.2 : 0.22),
      trussX: w * (isNarrow ? 0.72 : 0.71),
      trussW: w * (isNarrow ? 0.085 : 0.068),
      ringX: w * 0.56,
      ringY: h * 0.54,
      deckY: h * 0.72,
    };
  }

  function resizeComparisonCanvas() {
    if (!compContainer || !compCanvas || !compCtx) return;
    const cw = compContainer.clientWidth;
    const ch = compContainer.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    compCanvas.width = Math.round(cw * dpr);
    compCanvas.height = Math.round(ch * dpr);
    compCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawComparison();
  }

  function drawOrbitalScene(ctx, w, h, thermal) {
    const m = getSceneMetrics(w, h);
    const { domeX, domeY, domeR, trussX, trussW, ringX, ringY, deckY } = m;

    // 1. Quiet Deep-Space Skybox (keeps center sightline readable)
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    if (thermal) {
      sky.addColorStop(0, '#0D0318');
      sky.addColorStop(0.55, '#1B0730');
      sky.addColorStop(1, '#2B0C45');
    } else {
      sky.addColorStop(0, '#040811');
      sky.addColorStop(0.55, '#091423');
      sky.addColorStop(1, '#0F1F33');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Subtle deep-space ambient dust glow (low luminance so HUD & silhouettes win)
    const nebula = ctx.createRadialGradient(w * 0.54, h * 0.34, 12, w * 0.54, h * 0.34, Math.max(w, h) * 0.42);
    if (thermal) {
      nebula.addColorStop(0, 'rgba(123, 44, 191, 0.24)');
      nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      nebula.addColorStop(0, 'rgba(38, 120, 155, 0.16)');
      nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);

    // Starfield
    ctx.fillStyle = thermal ? 'rgba(255, 243, 176, 0.32)' : 'rgba(230, 238, 248, 0.58)';
    for (let i = 0; i < 64; i++) {
      const sx = (((i * 197 + 17) % 100) / 100) * w;
      const sy = (((i * 89 + 29) % 70) / 100) * h;
      const sr = i % 5 === 0 ? 1.8 : 1.1;
      ctx.fillRect(sx, sy, sr, sr);
    }

    // Upper-left crisp moon
    const moonR = Math.max(10, Math.min(w, h) * 0.036);
    const moonX = w * 0.13;
    const moonY = h * 0.2;
    const moonGrad = ctx.createRadialGradient(moonX - moonR * 0.3, moonY - moonR * 0.25, 1, moonX, moonY, moonR);
    if (thermal) {
      moonGrad.addColorStop(0, '#FFB703');
      moonGrad.addColorStop(0.7, '#7B2CBF');
      moonGrad.addColorStop(1, '#240B36');
    } else {
      moonGrad.addColorStop(0, '#F3F7FC');
      moonGrad.addColorStop(0.65, '#A0B6CE');
      moonGrad.addColorStop(1, '#1A283A');
    }
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // Upper-right eclipsed planet with crescent rim
    const planetR = Math.min(w, h) * 0.22;
    const planetX = w * 0.87;
    const planetY = h * 0.02;
    ctx.save();
    ctx.fillStyle = thermal ? '#0C0316' : '#04080F';
    ctx.beginPath();
    ctx.arc(planetX, planetY, planetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = thermal ? 'rgba(255, 183, 3, 0.5)' : 'rgba(232, 184, 130, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(planetX, planetY, planetR, Math.PI * 0.52, Math.PI * 1.04);
    ctx.stroke();
    ctx.restore();

    // Sweeping tilted planetary ring band behind the station
    ctx.save();
    ctx.translate(w * 0.5, h * 0.48);
    ctx.rotate(-0.11);
    const bandH = Math.max(24, h * 0.11);
    const bandGrad = ctx.createLinearGradient(0, -bandH * 0.5, 0, bandH * 0.5);
    if (thermal) {
      bandGrad.addColorStop(0, 'rgba(123, 44, 191, 0)');
      bandGrad.addColorStop(0.42, 'rgba(180, 62, 196, 0.28)');
      bandGrad.addColorStop(0.5, 'rgba(255, 183, 3, 0.36)');
      bandGrad.addColorStop(0.62, 'rgba(123, 44, 191, 0.18)');
      bandGrad.addColorStop(1, 'rgba(123, 44, 191, 0)');
    } else {
      bandGrad.addColorStop(0, 'rgba(56, 232, 255, 0)');
      bandGrad.addColorStop(0.38, 'rgba(32, 190, 224, 0.24)');
      bandGrad.addColorStop(0.5, 'rgba(218, 252, 255, 0.44)');
      bandGrad.addColorStop(0.64, 'rgba(32, 175, 210, 0.18)');
      bandGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    }
    ctx.fillStyle = bandGrad;
    ctx.fillRect(-w * 0.75, -bandH * 0.5, w * 1.5, bandH);
    ctx.restore();

    // 2. Horizontal Truss Bridge connecting Biodome -> Industrial Tower
    const bridgeY = domeY + h * 0.08;
    const bridgeH = Math.max(12, h * 0.045);
    ctx.save();
    ctx.fillStyle = thermal ? '#2F104A' : '#1A2A3F';
    ctx.fillRect(domeX + domeR * 0.7, bridgeY, trussX - (domeX + domeR * 0.7) + 4, bridgeH);
    ctx.strokeStyle = thermal ? '#FFB703' : '#D4A853';
    ctx.lineWidth = 1.25;
    const bStart = domeX + domeR * 0.7;
    const bSpan = trussX - bStart;
    const bSegs = Math.max(4, Math.floor(bSpan / 18));
    for (let i = 0; i < bSegs; i++) {
      const x1 = bStart + (i / bSegs) * bSpan;
      const x2 = bStart + ((i + 1) / bSegs) * bSpan;
      ctx.beginPath();
      ctx.moveTo(x1, bridgeY);
      ctx.lineTo(x2, bridgeY + bridgeH);
      ctx.moveTo(x2, bridgeY);
      ctx.lineTo(x1, bridgeY + bridgeH);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Geodesic Biodome Station
    ctx.save();
    const domeGlow = ctx.createRadialGradient(domeX, domeY - domeR * 0.15, domeR * 0.08, domeX, domeY, domeR * 1.05);
    if (thermal) {
      domeGlow.addColorStop(0, '#FFFFFF');
      domeGlow.addColorStop(0.28, '#FFF3B0');
      domeGlow.addColorStop(0.62, '#FFB703');
      domeGlow.addColorStop(0.88, '#9D4EDD');
      domeGlow.addColorStop(1, 'rgba(72, 16, 110, 0.35)');
    } else {
      domeGlow.addColorStop(0, 'rgba(235, 255, 232, 0.78)');
      domeGlow.addColorStop(0.28, 'rgba(130, 215, 162, 0.65)');
      domeGlow.addColorStop(0.68, 'rgba(28, 125, 96, 0.56)');
      domeGlow.addColorStop(1, 'rgba(56, 232, 255, 0.24)');
    }
    ctx.fillStyle = domeGlow;
    ctx.beginPath();
    ctx.arc(domeX, domeY, domeR, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // Geodesic glass mullions (curved ribs + horizontal ring)
    ctx.strokeStyle = thermal ? '#380E57' : '#D4A853';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(domeX, domeY, domeR, Math.PI, 0);
    ctx.stroke();
    for (let a = 1; a <= 4; a++) {
      const ang = Math.PI + (a / 5) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(domeX, domeY);
      ctx.lineTo(domeX + Math.cos(ang) * domeR, domeY + Math.sin(ang) * domeR);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(domeX, domeY - domeR * 0.44, domeR * 0.89, domeR * 0.14, 0, Math.PI, 0);
    ctx.stroke();

    // Matte white / titanium collar + dark-steel base cylinder
    ctx.fillStyle = thermal ? '#5B1A80' : '#E2E8F0';
    ctx.fillRect(domeX - domeR * 1.07, domeY, domeR * 2.14, h * 0.055);
    ctx.fillStyle = thermal ? '#290B40' : '#162436';
    ctx.fillRect(domeX - domeR * 0.92, domeY + h * 0.055, domeR * 1.84, h * 0.16);
    // Warm bay windows / thermal exhaust vents on collar
    const winCount = 5;
    for (let i = 0; i < winCount; i++) {
      const wx = domeX - domeR * 0.72 + i * (domeR * 0.34);
      const wy = domeY + h * 0.09;
      ctx.fillStyle = thermal ? '#FFF3B0' : (i === 2 ? '#38E8FF' : '#E8B85C');
      ctx.fillRect(wx, wy, domeR * 0.14, h * 0.042);
    }
    ctx.restore();

    // 4. Right-Side Vertical Structural Truss & Industrial Module
    ctx.save();
    ctx.fillStyle = thermal ? '#2E0D48' : '#1C2B40';
    ctx.fillRect(trussX, 0, trussW, h);
    // Matte white right-side module wing with subtle panel seams & lit vents
    const wingX = trussX + trussW;
    const wingW = w - wingX;
    const wingY = h * 0.18;
    const wingH = h * 0.24;
    ctx.fillStyle = thermal ? '#3E1460' : '#CFD8E4';
    ctx.fillRect(wingX, wingY, wingW, wingH);
    ctx.fillStyle = thermal ? '#24093A' : '#1A283A';
    ctx.fillRect(wingX, wingY + wingH, wingW, h * 0.08);
    // Vertical panel seams
    ctx.strokeStyle = thermal ? 'rgba(155, 62, 224, 0.45)' : 'rgba(22, 36, 54, 0.28)';
    ctx.lineWidth = 1;
    for (let s = 1; s <= 3; s++) {
      const sx = wingX + wingW * (s / 4);
      ctx.beginPath();
      ctx.moveTo(sx, wingY);
      ctx.lineTo(sx, wingY + wingH);
      ctx.stroke();
    }
    // Recessed horizontal bay windows / exhaust vents
    const ventW = Math.max(10, wingW * 0.14);
    const ventH = Math.max(5, wingH * 0.14);
    for (let v = 0; v < 3; v++) {
      const vx = wingX + wingW * (0.14 + v * 0.3);
      const vy = wingY + wingH * 0.32;
      ctx.fillStyle = thermal ? '#FFB703' : '#1E334D';
      ctx.fillRect(vx, vy, ventW, ventH);
      ctx.fillStyle = thermal ? '#FFF3B0' : '#38E8FF';
      ctx.fillRect(vx + 2, vy + 2, Math.max(4, ventW - 4), 2);
    }
    // Top trim cap & amber hazard stripe / glowing heat conduit
    ctx.fillStyle = thermal ? '#7B2CBF' : '#EBF1F7';
    ctx.fillRect(wingX, wingY, wingW, 3);
    ctx.fillStyle = thermal ? '#FFF3B0' : '#D4A853';
    ctx.fillRect(wingX, wingY + wingH - 3, wingW, 3);
    // Diagonal truss cross-bracing
    ctx.strokeStyle = thermal ? '#FFB703' : '#D4A853';
    ctx.lineWidth = 1.4;
    const step = Math.max(18, Math.round(h / 16));
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(trussX, y);
      ctx.lineTo(trussX + trussW, y + step);
      ctx.moveTo(trussX + trussW, y);
      ctx.lineTo(trussX, y + step);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Floating Gold Grapple / Boost Ring
    const rx = Math.max(24, Math.min(w, h) * 0.11);
    const ry = rx * 0.34;
    ctx.save();
    ctx.translate(ringX, ringY);
    ctx.rotate(-0.18);
    if (thermal) {
      ctx.shadowBlur = 18;
      ctx.shadowColor = '#FFB703';
      ctx.strokeStyle = '#FFF3B0';
    } else {
      ctx.shadowBlur = 10;
      ctx.shadowColor = 'rgba(212, 168, 83, 0.7)';
      ctx.strokeStyle = '#E0B454';
    }
    ctx.lineWidth = Math.max(3.5, rx * 0.11);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = thermal ? '#FFB703' : '#FFF1BA';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();

    // 6. Clamped EVA Pilot (90° Sideways on Vertical Truss — High-Contrast Heat Target)
    const scale = Math.max(0.55, Math.min(Math.min(w, h) / 400, 1.28));
    const px = trussX - 3 * scale;
    const py = h * 0.33;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(scale, scale);

    if (thermal) {
      // Intense radiant heat aura around active combat rig
      const heatAura = ctx.createRadialGradient(-20, -2, 4, -20, -2, 42);
      heatAura.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      heatAura.addColorStop(0.32, 'rgba(255, 210, 72, 0.65)');
      heatAura.addColorStop(0.68, 'rgba(234, 88, 12, 0.28)');
      heatAura.addColorStop(1, 'rgba(123, 44, 191, 0)');
      ctx.fillStyle = heatAura;
      ctx.beginPath();
      ctx.arc(-20, -2, 42, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = thermal ? '#FFFFFF' : '#E6E9EF';
    // Torso, pack & legs
    ctx.fillRect(-26, -6, 22, 11);
    ctx.fillRect(-16, 4, 10, 5);
    ctx.fillRect(-4, -8, 12, 5);
    ctx.fillRect(-4, 2, 12, 5);
    // Helmet & visor
    ctx.beginPath();
    ctx.arc(-32, -1, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = thermal ? '#FFF3B0' : '#38E8FF';
    ctx.fillRect(-37, -3, 4, 3);
    // Muzzle / thruster flare
    ctx.fillStyle = thermal ? '#FFFFFF' : '#FFB703';
    ctx.beginPath();
    ctx.arc(-44, -4, thermal ? 5.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle orange target bracket near pilot (echoing real game HUD)
    const br = 18 * scale;
    const bx = px - 22 * scale;
    const by = py - 2 * scale;
    ctx.save();
    ctx.strokeStyle = thermal ? '#FFF3B0' : 'rgba(234, 106, 43, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bx - br, by - br + 6);
    ctx.lineTo(bx - br, by - br);
    ctx.lineTo(bx - br + 6, by - br);
    ctx.moveTo(bx + br - 6, by - br);
    ctx.lineTo(bx + br, by - br);
    ctx.lineTo(bx + br, by - br + 6);
    ctx.moveTo(bx - br, by + br - 6);
    ctx.lineTo(bx - br, by + br);
    ctx.lineTo(bx - br + 6, by + br);
    ctx.moveTo(bx + br - 6, by + br);
    ctx.lineTo(bx + br, by + br);
    ctx.lineTo(bx + br, by + br - 6);
    ctx.stroke();
    ctx.restore();

    // 7. Foreground Dark-Steel Arena Deck with Glowing Cyan Tactical Grid + Orange Pit Rim
    ctx.save();
    ctx.fillStyle = thermal ? '#1E0832' : '#0E1929';
    ctx.beginPath();
    ctx.moveTo(0, deckY + h * 0.06);
    ctx.lineTo(w, deckY - h * 0.03);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Clip perspective grid to deck polygon
    ctx.clip();
    ctx.strokeStyle = thermal ? 'rgba(155, 62, 224, 0.55)' : 'rgba(56, 232, 255, 0.42)';
    ctx.lineWidth = 1.1;
    const vpX = w * 0.5;
    const vpY = deckY - h * 0.24;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * (w * 0.055), deckY - h * 0.04);
      ctx.lineTo(vpX + i * (w * 0.22), h + 10);
      ctx.stroke();
    }
    for (let j = 1; j <= 5; j++) {
      const gy = deckY + Math.pow(j / 5, 1.55) * (h - deckY);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy - h * 0.035);
      ctx.stroke();
    }

    // Center recessed pit with orange hazard rim (hot core in thermal pass!)
    const pitX = w * 0.48;
    const pitY = deckY + h * 0.14;
    const pitW = Math.min(w * 0.24, 180);
    const pitH = h * 0.095;
    ctx.fillStyle = thermal ? '#FFB703' : '#060A12';
    ctx.beginPath();
    ctx.moveTo(pitX - pitW * 0.42, pitY);
    ctx.lineTo(pitX + pitW * 0.42, pitY - h * 0.008);
    ctx.lineTo(pitX + pitW * 0.56, pitY + pitH);
    ctx.lineTo(pitX - pitW * 0.56, pitY + pitH);
    ctx.closePath();
    ctx.fill();
    if (thermal) {
      const pitHeat = ctx.createRadialGradient(pitX, pitY + pitH * 0.45, 4, pitX, pitY + pitH * 0.45, pitW * 0.65);
      pitHeat.addColorStop(0, '#FFFFFF');
      pitHeat.addColorStop(0.55, '#FFB703');
      pitHeat.addColorStop(1, 'rgba(234, 88, 12, 0.2)');
      ctx.fillStyle = pitHeat;
      ctx.fill();
    }
    ctx.strokeStyle = thermal ? '#FFF3B0' : '#EA6A2B';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // Glowing deck edge mag-strip
    ctx.strokeStyle = thermal ? '#FFB703' : '#38E8FF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, deckY + h * 0.06);
    ctx.lineTo(w, deckY - h * 0.03);
    ctx.stroke();

    // 8. Readable Curved Dual-Arc Visor HUD (no cluttered concentric rings)
    const hudR = Math.min(w, h) * 0.36;
    ctx.save();
    // Left bright arc (cyan/white in visible, gold/white in thermal)
    ctx.strokeStyle = thermal ? 'rgba(255, 243, 176, 0.85)' : 'rgba(130, 246, 255, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.shadowBlur = 10;
    ctx.shadowColor = thermal ? '#FFB703' : '#38E8FF';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, hudR, Math.PI * 0.74, Math.PI * 1.26);
    ctx.stroke();
    // Secondary thin inner left arc
    ctx.shadowBlur = 0;
    ctx.strokeStyle = thermal ? 'rgba(255, 183, 3, 0.45)' : 'rgba(56, 232, 255, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, hudR - 8, Math.PI * 0.82, Math.PI * 1.18);
    ctx.stroke();

    // Right amber/gold arc
    ctx.strokeStyle = thermal ? 'rgba(255, 183, 3, 0.92)' : 'rgba(218, 152, 58, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, hudR, -Math.PI * 0.24, Math.PI * 0.24);
    ctx.stroke();
    // Tiny horizontal caliper tick on right arc
    ctx.strokeStyle = thermal ? '#FFF3B0' : '#38E8FF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + hudR - 7, h * 0.5);
    ctx.lineTo(w * 0.5 + hudR + 4, h * 0.5);
    ctx.stroke();

    // Clean minimal center crosshair
    ctx.strokeStyle = thermal ? 'rgba(255, 243, 176, 0.95)' : 'rgba(130, 246, 255, 0.92)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 11, h * 0.5);
    ctx.lineTo(w * 0.5 - 3, h * 0.5);
    ctx.moveTo(w * 0.5 + 3, h * 0.5);
    ctx.lineTo(w * 0.5 + 11, h * 0.5);
    ctx.moveTo(w * 0.5, h * 0.5 - 11);
    ctx.lineTo(w * 0.5, h * 0.5 - 3);
    ctx.moveTo(w * 0.5, h * 0.5 + 3);
    ctx.lineTo(w * 0.5, h * 0.5 + 11);
    ctx.stroke();
    ctx.restore();

    // Subtle bottom scale legend for the thermal pass only
    if (thermal) {
      ctx.save();
      const barW = Math.min(112, w * 0.26);
      const barX = w - barW - 14;
      const barY = h - 22;
      const scaleGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      scaleGrad.addColorStop(0, '#4A156B');
      scaleGrad.addColorStop(0.42, '#9D4EDD');
      scaleGrad.addColorStop(0.75, '#FFB703');
      scaleGrad.addColorStop(1, '#FFFFFF');
      ctx.fillStyle = scaleGrad;
      ctx.fillRect(barX, barY, barW, 5);
      ctx.strokeStyle = 'rgba(255, 243, 176, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, barW, 5);
      ctx.restore();
    }
  }

  function drawComparison() {
    if (!compContainer || !compCanvas || !compCtx || !sliderDivider) return;
    const w = compContainer.clientWidth;
    const h = compContainer.clientHeight;
    if (!w || !h) return;

    const splitX = w * sliderPos;

    // Right side (full canvas base): Thermal Signature
    drawOrbitalScene(compCtx, w, h, true);

    // Left side (clipped): Visible Optics
    compCtx.save();
    compCtx.beginPath();
    compCtx.rect(0, 0, splitX, h);
    compCtx.clip();
    drawOrbitalScene(compCtx, w, h, false);
    compCtx.restore();

    sliderDivider.style.left = `${sliderPos * 100}%`;
    const visPct = Math.round(sliderPos * 100);
    compContainer.setAttribute('aria-valuenow', String(visPct));
    compContainer.setAttribute('aria-valuetext', `${visPct}% visible optics, ${100 - visPct}% thermal signature`);
  }

  function updateSliderPos(nextPos) {
    sliderPos = Math.max(0, Math.min(nextPos, 1));
    drawComparison();
  }

  function updateSliderFromClientX(clientX) {
    if (!compContainer) return;
    const rect = compContainer.getBoundingClientRect();
    if (!rect.width) return;
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    updateSliderPos(x / rect.width);
  }

  if (compContainer) {
    compContainer.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      isDraggingSlider = true;
      if (typeof compContainer.setPointerCapture === 'function') {
        try {
          compContainer.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic/unsupported capture errors
        }
      }
      updateSliderFromClientX(e.clientX);
    });

    compContainer.addEventListener('pointermove', (e) => {
      if (!isDraggingSlider) return;
      updateSliderFromClientX(e.clientX);
    });

    const stopDragging = (e) => {
      if (!isDraggingSlider) return;
      isDraggingSlider = false;
      if (typeof compContainer.releasePointerCapture === 'function') {
        try {
          compContainer.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore if not captured
        }
      }
    };

    compContainer.addEventListener('pointerup', stopDragging);
    compContainer.addEventListener('pointercancel', stopDragging);
    compContainer.addEventListener('lostpointercapture', () => {
      isDraggingSlider = false;
    });

    compContainer.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.05;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateSliderPos(sliderPos - step);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        updateSliderPos(sliderPos + step);
      } else if (e.key === 'Home') {
        e.preventDefault();
        updateSliderPos(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        updateSliderPos(1);
      }
    });
  }

  // =========================================================================
  // 5. MOTION PREFERENCE & RESIZE LISTENERS
  // =========================================================================
  function onReducedMotionChange(event) {
    prefersReducedMotion = event.matches;
    if (prefersReducedMotion) {
      clearHexSweep();
      if (visorLeftTick) visorLeftTick.style.transform = 'translateY(-50%)';
      if (visorRightTick) visorRightTick.style.transform = 'translateY(-50%)';
    }
    syncHeroAnimation();
  }

  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);
  } else if (typeof reducedMotionQuery.addListener === 'function') {
    reducedMotionQuery.addListener(onReducedMotionChange);
  }

  function handleResize() {
    if (hexAnimId !== null) clearHexSweep();
    resizeHeroCanvas();
    resizeComparisonCanvas();
  }

  window.addEventListener('resize', handleResize);
  window.addEventListener('load', handleResize);

  handleResize();
  syncHeroAnimation();
})();
