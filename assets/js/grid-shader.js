/**
 * KYZER WebGL Tactical Grid & Interactive Fragment Shader
 * - Dynamic 24px tactical grid with mouse distortion ripples
 * - Velocity-reactive ripple decay & localized cursor glow
 * - Dynamic CMYK perimeter traveling aura & glow for hovered cards
 * - Automatic dark/light mode adaptation & reduced-motion pausing
 * - Delegated pointer events supporting dynamically rendered cards
 */

(function () {
  'use strict';

  let canvas = null;
  let gl = null;
  let program = null;

  // Shader Uniform Locations
  let uResolutionLoc, uMouseLoc, uTimeLoc, uRippleIntensityLoc;
  let uGridColorLoc, uGlowColorLoc, uIsDarkLoc, uCellSizeLoc;
  let uBoxRectLoc, uBoxHoverLoc, uDprLoc;
  let uCmykCLoc, uCmykMLoc, uCmykYLoc, uHotspotColLoc, uHotspotWeightLoc;
  let uPulsePosLoc, uPulseAgeLoc, uSweepProgressLoc;

  // Pulse shockwave & calibration sweep state
  let pulsePos = { x: -2000, y: -2000 };
  let pulseAge = 99;
  let sweepProgress = -1;

  // State
  let lastFrameTime = performance.now();
  let animTime = 0;
  let mouse = { x: -2000, y: -2000 };
  let targetMouse = { x: -2000, y: -2000 };
  let lastMouseTime = performance.now();
  let rippleIntensity = 0;
  let targetRippleIntensity = 0;
  let currentDpr = 1;
  let canvasRect = { left: 0, top: 0, width: window.innerWidth || 1, height: window.innerHeight || 1 };
  let cssWidth = canvasRect.width;
  let cssHeight = canvasRect.height;
  let rafId = null;
  let staticFallbackActive = false;
  let hasStarted = false;
  let bodyObserver = null;

  // Frame-time watchdog (active rendering only; ignores hidden tabs & >500ms pauses)
  const WATCHDOG_MAX_VALID_DT_MS = 500;
  const WATCHDOG_THRESHOLD_MS = 45;
  const WATCHDOG_WINDOW_SIZE = 10;
  const WATCHDOG_CONSECUTIVE_LIMIT = 10;
  const WATCHDOG_LOW_DPR = 0.75;
  let watchdogStage = 0; // 0 = default DPR (<=1.5), 1 = reduced DPR (0.75)
  let watchdogSamples = [];
  let watchdogSlowStreak = 0;
  let skipNextWatchdogSample = true;
  let isActiveLoop = false;

  const prefersReducedMotionMql = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function isReducedMotion() {
    return (
      (document.body && document.body.classList.contains('reduce-motion')) ||
      (prefersReducedMotionMql && prefersReducedMotionMql.matches)
    );
  }

  function isLowPower() {
    return (
      Boolean(window.KYZER_LOW_POWER) ||
      (document.body && document.body.classList.contains('low-power-mode'))
    );
  }

  function resetWatchdog() {
    watchdogSamples.length = 0;
    watchdogSlowStreak = 0;
    skipNextWatchdogSample = true;
  }

  function cancelPendingFrame() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    isActiveLoop = false;
  }

  function enterStaticFallback(reason) {
    staticFallbackActive = true;
    cancelPendingFrame();
    resetWatchdog();
    const existingCanvas = canvas || document.getElementById('gridCanvas');
    if (existingCanvas) {
      existingCanvas.style.display = 'none';
    }
    if (document.body) {
      document.body.classList.add('grid-static-fallback');
    }
    if (reason) {
      console.debug('GridShader static fallback:', reason);
    }
  }

  function exitStaticFallback() {
    if (isLowPower()) return;
    staticFallbackActive = false;
    watchdogStage = 0;
    resetWatchdog();
    if (document.body) {
      document.body.classList.remove('grid-static-fallback');
    }
    if (!hasStarted) return;
    if (!gl || !program) {
      if (!initWebGL()) {
        enterStaticFallback('webgl-unavailable');
        return;
      }
      observeBodyClasses();
    }
    if (canvas) {
      canvas.style.display = 'block';
    }
    resizeCanvas();
    lastFrameTime = performance.now();
    scheduleRender();
  }

  // Hovered Card State
  let targetBox = { x: 0, y: 0, width: 0, height: 0 };
  let currentBox = { x: 0, y: 0, width: 0, height: 0 };
  let isHovered = false;
  let hoverProgress = 0;
  let activeHoverElement = null;

  const VERTEX_SHADER_SRC = `
    attribute vec2 a_position;
    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  const FRAGMENT_SHADER_SRC = `
    precision highp float;

    uniform vec2 u_resolution;
    uniform vec2 u_mouse;
    uniform float u_time;
    uniform float u_ripple_intensity;
    uniform vec3 u_grid_color;
    uniform vec3 u_glow_color;
    uniform float u_is_dark;
    uniform float u_cell_size;
    uniform vec4 u_box_rect;
    uniform float u_box_hover;
    uniform float u_dpr;
    uniform vec3 u_cmyk_c;
    uniform vec3 u_cmyk_m;
    uniform vec3 u_cmyk_y;
    uniform vec3 u_hotspot_col;
    uniform float u_hotspot_weight;
    uniform vec2 u_pulse_pos;
    uniform float u_pulse_age;
    uniform float u_sweep_progress;

    float sdBox(vec2 p, vec2 b) {
      vec2 d = abs(p) - b;
      return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    }

    vec3 cmykPalette(float t) {
      t = fract(t);
      if (t < 0.333333) {
        return mix(u_cmyk_c, u_cmyk_m, t * 3.0);
      } else if (t < 0.666666) {
        return mix(u_cmyk_m, u_cmyk_y, (t - 0.333333) * 3.0);
      } else {
        return mix(u_cmyk_y, u_cmyk_c, (t - 0.666666) * 3.0);
      }
    }

    void main() {
      // Convert WebGL bottom-left physical coordinate origin to top-left CSS coordinates
      vec2 p = vec2(gl_FragCoord.x / u_dpr, u_resolution.y - gl_FragCoord.y / u_dpr);

      // 1. Mouse Ripple Wave Distortion (calibrated strength & warp-reactive glow)
      vec2 delta = p - u_mouse;
      float distToMouse = length(delta);
      float waveFreq = 0.038;
      float waveSpeed = 3.6;
      float waveDecay = exp(-distToMouse * 0.0090);
      float wave = sin(distToMouse * waveFreq - u_time * waveSpeed) * waveDecay * u_ripple_intensity;

      const float warpScale = 9.5;
      vec2 waveDir = (distToMouse > 0.001) ? (delta / distToMouse) : vec2(0.0);
      vec2 distortedP = p + waveDir * wave * warpScale;

      // 2. Tactical 24px Grid Lines
      vec2 gridCoord = mod(distortedP, u_cell_size);
      vec2 distToLine = min(gridCoord, u_cell_size - gridCoord);
      float minDist = min(distToLine.x, distToLine.y);
      float gridLine = smoothstep(1.25, 0.08, minDist);

      // Higher base alpha in light theme keeps drafting-paper grid crisp and readable
      float baseAlpha = (u_is_dark > 0.5) ? 0.045 : 0.27;

      // 3. Ambient Cursor & Warp-Reactive Glow
      float warpAmount = abs(wave * warpScale);
      float warpGlow = smoothstep(0.4, 5.5, warpAmount) * 0.6;

      float mouseGlow = exp(-distToMouse * 0.012) * (0.08 + 0.25 * u_ripple_intensity);
      float rippleGlow = max(0.0, wave) * 0.45;
      float totalGlow = mouseGlow + rippleGlow + warpGlow;

      vec3 gridColor = mix(u_grid_color, u_glow_color, clamp(totalGlow * (u_is_dark > 0.5 ? 0.85 : 1.0), 0.0, 1.0));
      float glowBoost = (u_is_dark > 0.5) ? 1.0 : 1.45;
      float gridAlpha = gridLine * baseAlpha + gridLine * (totalGlow * 0.32 + warpGlow * 0.2) * glowBoost + (totalGlow * 0.03 + warpGlow * 0.035) * glowBoost;

      // 4. Box Hover CMYK Border & Traveling Fragment Glow (theme-calibrated)
      vec3 boxGlowCol = vec3(0.0);
      float boxGlowAlpha = 0.0;

      if (u_box_hover > 0.001 && u_box_rect.z > 0.0 && u_box_rect.w > 0.0) {
        vec2 boxCenter = u_box_rect.xy + u_box_rect.zw * 0.5;
        vec2 boxHalf = u_box_rect.zw * 0.5;
        float boxDist = sdBox(p - boxCenter, boxHalf);

        // Perimeter traversal angle (-pi to +pi) normalized to [0, 1]
        float angle = atan(p.y - boxCenter.y, p.x - boxCenter.x);
        float perimeterPhase = fract(angle / 6.283185307 - u_time * 0.35);
        vec3 cmykCol = cmykPalette(perimeterPhase);

        float cursorOnBoxDist = length(p - u_mouse);
        float cursorHotspot = exp(-cursorOnBoxDist * 0.018) * u_hotspot_weight;

        float auraDist = max(0.0, boxDist);
        float outerAuraFactor = (u_is_dark > 0.5) ? 0.85 : 0.62;
        float outerAura = exp(-auraDist * 0.065) * outerAuraFactor * u_box_hover;
        float borderStroke = smoothstep(2.2, 0.2, abs(boxDist)) * u_box_hover;

        boxGlowCol = mix(cmykCol, u_hotspot_col, cursorHotspot);
        float auraWeight = (u_is_dark > 0.5) ? 0.4 : 0.32;
        boxGlowAlpha = (outerAura * auraWeight + borderStroke * 0.95 + cursorHotspot * outerAura * 0.45) * u_box_hover;
      }

      // Composite grid and box glow
      vec3 finalCol = gridColor;
      float finalAlpha = gridAlpha;

      // Double-click shockwave ring pulse
      if (u_pulse_age >= 0.0 && u_pulse_age < 1.35) {
        float pulseR = u_pulse_age * 520.0;
        float dPulse = abs(length(p - u_pulse_pos) - pulseR);
        float ring = exp(-dPulse * 0.075) * (1.0 - u_pulse_age / 1.35);
        float ringAlpha = ring * ((u_is_dark > 0.5) ? 0.52 : 0.42) * (0.35 + gridLine * 0.65);
        float ringMix = ringAlpha / max(0.0001, finalAlpha + ringAlpha);
        finalCol = mix(finalCol, u_cmyk_c, ringMix);
        finalAlpha = min(1.0, finalAlpha + ringAlpha);
      }

      // Calibration diagonal sweep (triggered via Command Palette "sweep" / "cal")
      if (u_sweep_progress >= 0.0 && u_sweep_progress <= 1.0) {
        vec2 uv = p / max(u_resolution, vec2(1.0));
        float diag = (uv.x + uv.y) * 0.5;
        float dSweep = abs(diag - u_sweep_progress);
        float band = exp(-dSweep * 24.0);
        vec3 sweepCol = cmykPalette(diag + u_sweep_progress);
        float sweepAlpha = band * ((u_is_dark > 0.5) ? 0.46 : 0.34) * (0.3 + gridLine * 0.7);
        float sweepMix = sweepAlpha / max(0.0001, finalAlpha + sweepAlpha);
        finalCol = mix(finalCol, sweepCol, sweepMix);
        finalAlpha = min(1.0, finalAlpha + sweepAlpha);
      }

      if (boxGlowAlpha > 0.001) {
        float combined = max(0.0001, finalAlpha + boxGlowAlpha);
        finalCol = mix(finalCol, boxGlowCol, boxGlowAlpha / combined);
        finalAlpha = min(1.0, finalAlpha + boxGlowAlpha);
      }

      gl_FragColor = vec4(finalCol, finalAlpha);
    }
  `;

  function createShader(glCtx, type, source) {
    const shader = glCtx.createShader(type);
    glCtx.shaderSource(shader, source);
    glCtx.compileShader(shader);
    if (!glCtx.getShaderParameter(shader, glCtx.COMPILE_STATUS)) {
      console.warn('Grid shader compile failed:', glCtx.getShaderInfoLog(shader));
      glCtx.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function initWebGL() {
    canvas = document.getElementById('gridCanvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'gridCanvas';
      canvas.className = 'grid-canvas';
      document.body.insertBefore(canvas, document.body.firstChild);
    }

    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' }) ||
           canvas.getContext('experimental-webgl', { alpha: true, antialias: false, depth: false });
    } catch (e) {
      gl = null;
    }

    if (!gl) {
      console.warn('WebGL unsupported, retaining static CSS grid fallback.');
      return false;
    }

    const vs = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return false;

    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Grid shader link failed:', gl.getProgramInfoLog(program));
      return false;
    }

    gl.useProgram(program);

    // Quad geometry (full viewport)
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    const quadVertices = new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
      -1,  1,
       1, -1,
       1,  1
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, quadVertices, gl.STATIC_DRAW);

    const aPosLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(aPosLoc);
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

    // Uniform locations
    uResolutionLoc = gl.getUniformLocation(program, 'u_resolution');
    uMouseLoc = gl.getUniformLocation(program, 'u_mouse');
    uTimeLoc = gl.getUniformLocation(program, 'u_time');
    uRippleIntensityLoc = gl.getUniformLocation(program, 'u_ripple_intensity');
    uGridColorLoc = gl.getUniformLocation(program, 'u_grid_color');
    uGlowColorLoc = gl.getUniformLocation(program, 'u_glow_color');
    uIsDarkLoc = gl.getUniformLocation(program, 'u_is_dark');
    uCellSizeLoc = gl.getUniformLocation(program, 'u_cell_size');
    uBoxRectLoc = gl.getUniformLocation(program, 'u_box_rect');
    uBoxHoverLoc = gl.getUniformLocation(program, 'u_box_hover');
    uDprLoc = gl.getUniformLocation(program, 'u_dpr');
    uCmykCLoc = gl.getUniformLocation(program, 'u_cmyk_c');
    uCmykMLoc = gl.getUniformLocation(program, 'u_cmyk_m');
    uCmykYLoc = gl.getUniformLocation(program, 'u_cmyk_y');
    uHotspotColLoc = gl.getUniformLocation(program, 'u_hotspot_col');
    uHotspotWeightLoc = gl.getUniformLocation(program, 'u_hotspot_weight');
    uPulsePosLoc = gl.getUniformLocation(program, 'u_pulse_pos');
    uPulseAgeLoc = gl.getUniformLocation(program, 'u_pulse_age');
    uSweepProgressLoc = gl.getUniformLocation(program, 'u_sweep_progress');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    document.body.classList.add('has-webgl-grid');
    resizeCanvas();
    return true;
  }

  function resizeCanvas() {
    if (!canvas || !gl) return;
    currentDpr = watchdogStage >= 1
      ? WATCHDOG_LOW_DPR
      : Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = canvas.getBoundingClientRect();
    const displayWidth = rect.width > 0 ? rect.width : window.innerWidth;
    const displayHeight = rect.height > 0 ? rect.height : window.innerHeight;
    canvasRect.left = rect.left;
    canvasRect.top = rect.top;
    canvasRect.width = displayWidth;
    canvasRect.height = displayHeight;
    cssWidth = displayWidth;
    cssHeight = displayHeight;

    const pixelWidth = Math.max(1, Math.floor(displayWidth * currentDpr));
    const pixelHeight = Math.max(1, Math.floor(displayHeight * currentDpr));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  let isRendering = false;
  function scheduleRender() {
    if (staticFallbackActive || isLowPower() || document.hidden || !gl || !program || isRendering || rafId !== null) {
      return;
    }
    rafId = requestAnimationFrame(render);
  }

  // Unified Pointer & Touch Tracking
  function handlePointer(clientX, clientY) {
    const now = performance.now();
    const dt = Math.max(1, now - lastMouseTime);
    lastMouseTime = now;

    const localX = clientX - canvasRect.left;
    const localY = clientY - canvasRect.top;
    const dx = localX - targetMouse.x;
    const dy = localY - targetMouse.y;
    const speed = Math.sqrt(dx * dx + dy * dy) / dt;

    targetMouse.x = localX;
    targetMouse.y = localY;

    if (mouse.x < -1000 || isReducedMotion()) {
      mouse.x = targetMouse.x;
      mouse.y = targetMouse.y;
    }

    if (!isReducedMotion()) {
      targetRippleIntensity = Math.min(0.85, targetRippleIntensity + speed * 0.08);
    } else {
      targetRippleIntensity = 0;
      rippleIntensity = 0;
    }

    scheduleRender();
  }

  window.addEventListener('mousemove', (e) => {
    handlePointer(e.clientX, e.clientY);
  }, { passive: true });

  window.addEventListener('mouseleave', () => {
    targetMouse.x = -2000;
    targetMouse.y = -2000;
    targetRippleIntensity = 0;
    if (isReducedMotion()) {
      mouse.x = -2000;
      mouse.y = -2000;
      rippleIntensity = 0;
    }
    scheduleRender();
  });

  window.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches.length > 0) {
      handlePointer(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 0) {
      handlePointer(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  // Keep sticky box aura briefly on touch, then auto-fade so mobile scrolling doesn't spin WebGL
  let hasStickyTouch = false;
  let stickyTouchTimeout = null;
  const STICKY_TOUCH_DURATION_MS = 1500;

  function clearStickyTouchTimer() {
    if (stickyTouchTimeout !== null) {
      clearTimeout(stickyTouchTimeout);
      stickyTouchTimeout = null;
    }
  }

  function clearActiveHover() {
    clearStickyTouchTimer();
    hasStickyTouch = false;
    activeHoverElement = null;
    isHovered = false;
    isTransitioning = false;
    lastHoveredElement = null;
    observeElement(null);
    if (isReducedMotion()) {
      hoverProgress = 0.0;
    }
    scheduleRender();
  }

  function scheduleStickyTouchFade() {
    clearStickyTouchTimer();
    stickyTouchTimeout = setTimeout(() => {
      stickyTouchTimeout = null;
      if (hasStickyTouch) {
        clearActiveHover();
      }
    }, STICKY_TOUCH_DURATION_MS);
  }

  window.addEventListener('touchend', () => {
    targetMouse.x = -2000;
    targetMouse.y = -2000;
    targetRippleIntensity = 0;
    if (activeHoverElement && activeHoverElement.isConnected) {
      hasStickyTouch = true;
      isHovered = true;
      scheduleStickyTouchFade();
    }
    scheduleRender();
  }, { passive: true });

  window.addEventListener('touchcancel', () => {
    targetMouse.x = -2000;
    targetMouse.y = -2000;
    targetRippleIntensity = 0;
    if (activeHoverElement && activeHoverElement.isConnected) {
      hasStickyTouch = true;
      isHovered = true;
      scheduleStickyTouchFade();
    }
    scheduleRender();
  }, { passive: true });

  // Track Hover on Outer Cards/Panels across all pages (delegated for dynamically added nodes)
  const CARD_SELECTORS = [
    '.glow-container',
    '.tech-panel',
    '.column-panel',
    '.dispatch-card',
    '.repo-card',
    '.contact-card',
    '.direct-subscribe-strip',
    '.subpage-hero',
    '.folder-frame',
    '.search-result-card'
  ].join(', ');

  function findOuterCard(el) {
    if (!el || typeof el.closest !== 'function') return null;
    let current = el.closest(CARD_SELECTORS);
    if (!current) return null;
    let outer = current;
    let parent = outer.parentElement;
    while (parent) {
      const next = parent.closest(CARD_SELECTORS);
      if (!next) break;
      outer = next;
      parent = outer.parentElement;
    }
    return outer;
  }

  let lastHoveredElement = null;
  let lastBoxRect = { x: 0, y: 0 };
  let isTransitioning = false;
  let transitionTimeout = null;

  let activeResizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    activeResizeObserver = new ResizeObserver(() => {
      if (activeHoverElement) {
        updateHoveredBox();
      }
    });
  }

  function observeElement(el) {
    if (!activeResizeObserver) return;
    activeResizeObserver.disconnect();
    if (el) {
      activeResizeObserver.observe(el);
    }
  }

  function updateHoveredBox() {
    if (activeHoverElement && activeHoverElement.isConnected) {
      const rect = activeHoverElement.getBoundingClientRect();
      const boxLeft = rect.left - canvasRect.left;
      const boxTop = rect.top - canvasRect.top;
      if (activeHoverElement === lastHoveredElement) {
        const deltaX = boxLeft - lastBoxRect.x;
        const deltaY = boxTop - lastBoxRect.y;
        currentBox.x += deltaX;
        currentBox.y += deltaY;
      }
      lastHoveredElement = activeHoverElement;
      lastBoxRect.x = boxLeft;
      lastBoxRect.y = boxTop;

      targetBox.x = boxLeft;
      targetBox.y = boxTop;
      targetBox.width = rect.width;
      targetBox.height = rect.height;
      isHovered = true;

      if (isReducedMotion()) {
        currentBox.x = targetBox.x;
        currentBox.y = targetBox.y;
        currentBox.width = targetBox.width;
        currentBox.height = targetBox.height;
        hoverProgress = 1.0;
      }
    } else {
      isHovered = false;
      lastHoveredElement = null;
      observeElement(null);
      if (isReducedMotion()) {
        hoverProgress = 0.0;
      }
    }
    scheduleRender();
  }

  const OVER_EVENT = window.PointerEvent ? 'pointerover' : 'mouseover';
  const OUT_EVENT = window.PointerEvent ? 'pointerout' : 'mouseout';
  const DOWN_EVENT = window.PointerEvent ? 'pointerdown' : 'mousedown';

  document.addEventListener(DOWN_EVENT, (e) => {
    const card = findOuterCard(e.target);
    if (e.pointerType === 'touch' || e.type === 'touchstart') {
      if (card) {
        hasStickyTouch = true;
        if (card !== activeHoverElement) {
          activeHoverElement = card;
          observeElement(card);
          updateHoveredBox();
        } else {
          isHovered = true;
          scheduleRender();
        }
        scheduleStickyTouchFade();
      } else {
        clearActiveHover();
      }
    }
  }, { passive: true });

  document.addEventListener(OVER_EVENT, (e) => {
    if (e.pointerType === 'touch') return;
    clearStickyTouchTimer();
    hasStickyTouch = false;
    const card = findOuterCard(e.target);
    if (card && card !== activeHoverElement) {
      activeHoverElement = card;
      observeElement(card);
      updateHoveredBox();
    }
  }, { passive: true });

  document.addEventListener(OUT_EVENT, (e) => {
    if (e.pointerType === 'touch' || hasStickyTouch) return;
    const card = findOuterCard(e.target);
    if (card && card === activeHoverElement) {
      if (e.relatedTarget && card.contains(e.relatedTarget)) {
        return;
      }
      const related = findOuterCard(e.relatedTarget);
      if (!related) {
        clearActiveHover();
      } else if (related !== activeHoverElement) {
        activeHoverElement = related;
        observeElement(related);
        updateHoveredBox();
      }
    }
  }, { passive: true });

  function isLayoutTransition(e) {
    if (!activeHoverElement || e.target !== activeHoverElement) return false;
    const prop = e.propertyName;
    return prop === 'transform' || prop === 'width' || prop === 'height' || prop === 'top' || prop === 'left';
  }

  document.addEventListener('transitionstart', (e) => {
    if (isLayoutTransition(e)) {
      isTransitioning = true;
      clearTimeout(transitionTimeout);
      scheduleRender();
    }
  }, { passive: true });

  document.addEventListener('transitionend', (e) => {
    if (isLayoutTransition(e)) {
      clearTimeout(transitionTimeout);
      transitionTimeout = setTimeout(() => {
        isTransitioning = false;
        updateHoveredBox();
      }, 60);
      updateHoveredBox();
    }
  }, { passive: true });

  document.addEventListener('transitioncancel', (e) => {
    if (e.target === activeHoverElement) {
      isTransitioning = false;
      if (activeHoverElement) updateHoveredBox();
    }
  }, { passive: true });

  let isScrolling = false;
  let scrollTimeout = null;
  window.addEventListener('scroll', () => {
    isScrolling = true;
    if (activeHoverElement) updateHoveredBox();
    clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(() => { isScrolling = false; }, 150);
  }, { passive: true });

  function handleViewportResize() {
    if (staticFallbackActive || isLowPower()) return;
    resizeCanvas();
    updateHoveredBox();
    scheduleRender();
  }

  function triggerPulseAt(clientX, clientY) {
    if (staticFallbackActive || isLowPower() || isReducedMotion() || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    pulsePos.x = clientX - rect.left;
    pulsePos.y = clientY - rect.top;
    pulseAge = 0;
    scheduleRender();
  }

  window.addEventListener('dblclick', (e) => {
    if (e.target && typeof e.target.closest === 'function') {
      if (e.target.closest('a, button, input, textarea, select, canvas, svg, .tech-panel, .featured-card, .title-bar, .content-tray, .kp-dialog')) {
        return;
      }
    }
    triggerPulseAt(e.clientX, e.clientY);
  }, { passive: true });

  window.addEventListener('resize', handleViewportResize, { passive: true });
  if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    window.visualViewport.addEventListener('resize', handleViewportResize, { passive: true });
  }

  window.addEventListener('themechange', scheduleRender);
  window.addEventListener('lowpowerchange', (e) => {
    const enabled = e && e.detail ? Boolean(e.detail.enabled) : isLowPower();
    if (enabled) {
      enterStaticFallback('low-power-mode');
    } else {
      exitStaticFallback();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      resetWatchdog();
      isActiveLoop = false;
    } else {
      lastFrameTime = performance.now();
      skipNextWatchdogSample = true;
      if (!staticFallbackActive && !isLowPower()) {
        scheduleRender();
      }
    }
  });
  window.addEventListener('reducemotionchange', () => {
    lastFrameTime = performance.now();
    resetWatchdog();
    isActiveLoop = false;
    if (isReducedMotion()) {
      rippleIntensity = 0;
      targetRippleIntensity = 0;
      hoverProgress = isHovered ? 1.0 : 0.0;
    }
    scheduleRender();
  });

  if (prefersReducedMotionMql) {
    const onMqlChange = () => {
      lastFrameTime = performance.now();
      scheduleRender();
    };
    if (typeof prefersReducedMotionMql.addEventListener === 'function') {
      prefersReducedMotionMql.addEventListener('change', onMqlChange);
    } else if (typeof prefersReducedMotionMql.addListener === 'function') {
      prefersReducedMotionMql.addListener(onMqlChange);
    }
  }

  // Main Render Loop (single guarded rAF; sleeps automatically when idle)
  function render() {
    rafId = null;
    if (staticFallbackActive || isLowPower() || document.hidden || !gl || !program) {
      isActiveLoop = false;
      return;
    }

    isRendering = true;
    try {
      if (activeHoverElement && (isScrolling || isTransitioning)) {
        updateHoveredBox();
      }

      const now = performance.now();
      const rawDtMs = now - lastFrameTime;
      const dt = Math.min(0.1, Math.max(0, rawDtMs / 1000.0));
      lastFrameTime = now;

      const reduced = isReducedMotion();
      const disableWaves = Boolean(window.KYZER_DISABLE_GRID_WAVES) || reduced;

      // Rolling frame-time watchdog strictly during continuous active rendering
      if (isActiveLoop && !reduced && !document.hidden) {
        if (skipNextWatchdogSample) {
          skipNextWatchdogSample = false;
        } else if (rawDtMs > 0 && rawDtMs <= WATCHDOG_MAX_VALID_DT_MS) {
          watchdogSamples.push(rawDtMs);
          if (watchdogSamples.length > WATCHDOG_WINDOW_SIZE) {
            watchdogSamples.shift();
          }
          let sum = 0;
          for (let i = 0; i < watchdogSamples.length; i++) {
            sum += watchdogSamples[i];
          }
          const avgDt = sum / watchdogSamples.length;
          if (watchdogSamples.length >= 4 && avgDt > WATCHDOG_THRESHOLD_MS) {
            watchdogSlowStreak++;
            if (watchdogSlowStreak >= WATCHDOG_CONSECUTIVE_LIMIT) {
              if (watchdogStage === 0) {
                watchdogStage = 1;
                resetWatchdog();
                resizeCanvas();
                console.debug('GridShader watchdog: dropping DPR to 0.75 (avg frame ' + avgDt.toFixed(1) + 'ms)');
              } else {
                enterStaticFallback('watchdog slow frames at DPR 0.75 (avg frame ' + avgDt.toFixed(1) + 'ms)');
                return;
              }
            }
          } else {
            watchdogSlowStreak = 0;
          }
        } else {
          watchdogSlowStreak = 0;
        }
      }

      if (!reduced) {
        animTime += dt;
        if (pulseAge >= 0 && pulseAge < 1.35) {
          pulseAge += dt;
          if (pulseAge >= 1.35) pulseAge = 99;
        }
        if (sweepProgress >= 0 && sweepProgress <= 1.0) {
          sweepProgress += dt * 0.78;
          if (sweepProgress > 1.0) sweepProgress = -1;
        }
      }

      if (reduced) {
        mouse.x = targetMouse.x;
        mouse.y = targetMouse.y;
        rippleIntensity = 0;
        targetRippleIntensity = 0;
        hoverProgress = isHovered ? 1.0 : 0.0;
        currentBox.x = targetBox.x;
        currentBox.y = targetBox.y;
        currentBox.width = targetBox.width;
        currentBox.height = targetBox.height;
      } else {
        mouse.x += (targetMouse.x - mouse.x) * 0.18;
        mouse.y += (targetMouse.y - mouse.y) * 0.18;

        if (disableWaves) {
          rippleIntensity *= 0.85;
          targetRippleIntensity = 0;
        } else {
          rippleIntensity += (targetRippleIntensity - rippleIntensity) * 0.055;
          targetRippleIntensity *= 0.94;
        }
        if (rippleIntensity < 0.001) rippleIntensity = 0;

        const targetProgress = isHovered ? 1.0 : 0.0;
        hoverProgress += (targetProgress - hoverProgress) * 0.14;
        if (hoverProgress < 0.001 && !isHovered) hoverProgress = 0;

        currentBox.x += (targetBox.x - currentBox.x) * 0.25;
        currentBox.y += (targetBox.y - currentBox.y) * 0.25;
        currentBox.width += (targetBox.width - currentBox.width) * 0.25;
        currentBox.height += (targetBox.height - currentBox.height) * 0.25;
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const isDark = document.body.classList.contains('dark-mode');

      // Uniform updates
      gl.uniform2f(uResolutionLoc, cssWidth, cssHeight);
      gl.uniform2f(uMouseLoc, mouse.x, mouse.y);
      gl.uniform1f(uTimeLoc, animTime);
      gl.uniform1f(uRippleIntensityLoc, disableWaves ? 0.0 : rippleIntensity);
      gl.uniform1f(uIsDarkLoc, isDark ? 1.0 : 0.0);
      gl.uniform1f(uCellSizeLoc, 24.0);

      if (isDark) {
        gl.uniform3f(uGridColorLoc, 1.0, 1.0, 1.0);
        gl.uniform3f(uGlowColorLoc, 0.0, 1.0, 1.0);
        gl.uniform3f(uCmykCLoc, 0.0, 1.0, 1.0);
        gl.uniform3f(uCmykMLoc, 1.0, 0.0, 1.0);
        gl.uniform3f(uCmykYLoc, 1.0, 1.0, 0.0);
        gl.uniform3f(uHotspotColLoc, 1.0, 1.0, 1.0);
        gl.uniform1f(uHotspotWeightLoc, 0.5);
      } else {
        gl.uniform3f(uGridColorLoc, 0.1, 0.1, 0.1);
        gl.uniform3f(uGlowColorLoc, 0.0, 0.749, 0.902);
        gl.uniform3f(uCmykCLoc, 0.0, 0.749, 0.902);
        gl.uniform3f(uCmykMLoc, 0.925, 0.0, 0.549);
        gl.uniform3f(uCmykYLoc, 0.961, 0.769, 0.0);
        gl.uniform3f(uHotspotColLoc, 1.0, 1.0, 0.98);
        gl.uniform1f(uHotspotWeightLoc, 0.35);
      }

      gl.uniform4f(uBoxRectLoc, currentBox.x, currentBox.y, currentBox.width, currentBox.height);
      gl.uniform1f(uBoxHoverLoc, hoverProgress);
      gl.uniform1f(uDprLoc, currentDpr);
      gl.uniform2f(uPulsePosLoc, pulsePos.x, pulsePos.y);
      gl.uniform1f(uPulseAgeLoc, (reduced || disableWaves) ? 99.0 : pulseAge);
      gl.uniform1f(uSweepProgressLoc, reduced ? -1.0 : sweepProgress);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Keep looping only while visual state is actively animating or moving
      if (!reduced) {
        const mouseMoving =
          Math.abs(targetMouse.x - mouse.x) > 0.5 ||
          Math.abs(targetMouse.y - mouse.y) > 0.5;
        const boxMoving =
          Math.abs(targetBox.x - currentBox.x) > 0.25 ||
          Math.abs(targetBox.y - currentBox.y) > 0.25 ||
          Math.abs(targetBox.width - currentBox.width) > 0.25 ||
          Math.abs(targetBox.height - currentBox.height) > 0.25;
        const needsNextFrame =
          isHovered ||
          hoverProgress > 0.001 ||
          rippleIntensity > 0.001 ||
          targetRippleIntensity > 0.001 ||
          mouseMoving ||
          (isHovered && boxMoving) ||
          isScrolling ||
          isTransitioning ||
          (pulseAge >= 0 && pulseAge < 1.35) ||
          (sweepProgress >= 0 && sweepProgress <= 1.0);

        if (needsNextFrame) {
          isActiveLoop = true;
          rafId = requestAnimationFrame(render);
        } else {
          isActiveLoop = false;
          skipNextWatchdogSample = true;
        }
      } else {
        isActiveLoop = false;
        skipNextWatchdogSample = true;
      }
    } finally {
      isRendering = false;
    }
  }

  function observeBodyClasses() {
    if (bodyObserver || typeof MutationObserver === 'undefined' || !document.body) return;
    bodyObserver = new MutationObserver(() => {
      if (isLowPower()) {
        if (!staticFallbackActive) {
          enterStaticFallback('low-power-mode');
        }
        return;
      }
      if (!staticFallbackActive) {
        scheduleRender();
      }
    });
    bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  // Public API & Initialization
  window.GridShader = {
    init: function () {
      const start = () => {
        if (hasStarted) return;
        hasStarted = true;
        if (isLowPower()) {
          enterStaticFallback('low-power-mode');
          return;
        }
        if (gl && program) {
          observeBodyClasses();
          scheduleRender();
          return;
        }
        if (initWebGL()) {
          observeBodyClasses();
          scheduleRender();
        } else {
          enterStaticFallback('webgl-unavailable');
        }
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
      } else {
        start();
      }
    },
    updateBox: updateHoveredBox,
    redraw: scheduleRender,
    triggerPulse: triggerPulseAt,
    triggerSweep: function () {
      if (staticFallbackActive || isLowPower() || isReducedMotion()) return;
      sweepProgress = 0;
      scheduleRender();
    }
  };

  window.GridShader.init();
})();
