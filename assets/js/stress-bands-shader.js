/**
 * KYZER Real Photoelastic Stress Bands WebGL Strip
 * - Mounts onto `[data-stress-bands-slot]` as ONE clipped accent divider strip
 * - Physical two-point Hertzian / beam bending load-concentration field
 * - CMY-nudged isochromatic fringe palette (dark-field / bright-field theme-aware)
 * - Feathered horizontal alpha edge tapering to emerge cleanly from drafting grid
 * - Guards: IntersectionObserver, ResizeObserver, visibilitychange, DPR cap (<= 1.5),
 *   frame-time watchdog (drops to 0.75 DPR), currentDpr < 1.0 static gate,
 *   software-renderer/SwiftShader detection, prefers-reduced-motion: reduce,
 *   body.reduce-motion, and low-power-mode
 * - Graceful degradation: collapses cleanly when WebGL is unavailable (NO SVG/2D fallback)
 */

(function () {
  'use strict';

  const SLOT_SELECTOR = '[data-stress-bands-slot]';
  const PALETTE_MODE = 'cmy_alpha'; // 'cmy_alpha' | 'spectral'
  const MAX_DPR = 1.5;
  const STATIC_TIME = 2.5;
  const DEFAULT_LOAD_X = 0.5;
  const DEFAULT_LOAD_Y = 0.5;

  // Frame-time watchdog constants (mirrors grid-shader.js conventions)
  const WATCHDOG_MAX_VALID_DT_MS = 500;
  const WATCHDOG_THRESHOLD_MS = 45;
  const WATCHDOG_WINDOW_SIZE = 10;
  const WATCHDOG_CONSECUTIVE_LIMIT = 10;
  const WATCHDOG_LOW_DPR = 0.75;

  const VERTEX_SHADER_SRC = `
    attribute vec2 a_position;
    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  // Continuous photoelastic stress-band interference (hybrid port of shader-lab.html renderStressBands())
  const FRAGMENT_SHADER_SRC = `
    precision highp float;

    uniform vec2 u_resolution;
    uniform float u_time;
    uniform vec2 u_mouse;
    uniform float u_scale;
    uniform float u_polarizer;
    uniform float u_retardation;
    uniform float u_intensity;
    uniform float u_is_dark;
    uniform float u_palette_mode;

    // Verbatim spectral palette from tools/applets/shaders/shader-lab.html
    vec3 spectralPalette(float t) {
      return 0.5 + 0.5 * cos(6.28318 * (t * vec3(1.0, 1.0, 1.0) + vec3(0.0, 0.33, 0.67)));
    }

    // CMY fringe palette (bright luminous C/M/Y on dark, readable ink teal/berry/ochre on light)
    vec3 cmyFringePalette(float t, float isDark) {
      float f = fract(t) * 3.0;
      vec3 cCol = isDark > 0.5 ? vec3(0.04, 0.92, 1.00) : vec3(0.02, 0.50, 0.62);
      vec3 mCol = isDark > 0.5 ? vec3(1.00, 0.14, 0.78) : vec3(0.74, 0.10, 0.48);
      vec3 yCol = isDark > 0.5 ? vec3(1.00, 0.92, 0.12) : vec3(0.74, 0.56, 0.04);
      if (f < 1.0) {
        return mix(cCol, mCol, smoothstep(0.0, 1.0, f));
      } else if (f < 2.0) {
        return mix(mCol, yCol, smoothstep(0.0, 1.0, f - 1.0));
      }
      return mix(yCol, cCol, smoothstep(0.0, 1.0, f - 2.0));
    }

    vec4 renderStressBands(vec2 fragCoord) {
      float resX = max(u_resolution.x, 1.0);
      float resY = max(u_resolution.y, 1.0);
      vec2 screenUv = fragCoord / vec2(resX, resY);

      // Feathered horizontal & vertical edge envelope so strip dissolves cleanly into the drafting grid
      float edgeX = smoothstep(0.0, 0.16, screenUv.x) * (1.0 - smoothstep(0.84, 1.0, screenUv.x));
      float edgeY = smoothstep(0.0, 0.22, screenUv.y) * (1.0 - smoothstep(0.78, 1.0, screenUv.y));

      // Verbatim renderStressBands() math from shader-lab.html (continuous waves, saddles, loops & cursor load)
      vec2 uv = ((fragCoord - 0.5 * u_resolution.xy) / resY) / max(u_scale, 0.1);
      vec2 p = uv * 2.2;

      float ribs = sin(p.x * 24.0) * cos(p.y * 12.0);
      float rimStress = pow(max(length(p), 0.0), 3.0) * 0.8;

      vec2 mouseNorm = (((u_mouse - 0.5 * u_resolution.xy) / resY) / max(u_scale, 0.1)) * 2.2;
      float pointLoad = 0.3 / (length(p - mouseNorm) + 0.15);

      float stress = ribs * 0.4 + rimStress + pointLoad + sin(p.x * 6.0 + p.y * 6.0 + u_time) * 0.3;

      float fringePhase = stress * 4.0 * u_retardation - u_time * 0.4 + u_polarizer * 0.5;
      float extinction = pow(max(abs(sin(fringePhase * 3.14159)), 0.0), 0.6);
      float glassSpecular = pow(max(0.0, 1.0 - length(uv * 1.5)), 2.0) * 0.2;

      vec3 col;
      float alpha;
      if (u_palette_mode > 0.5) {
        vec3 cmyCol = cmyFringePalette(fringePhase, u_is_dark);
        // Smoothstep-mapped alpha = 0.0 trough band covering ~25-35% of darkest valleys
        float valleyMask = smoothstep(0.58, 0.86, extinction);
        if (u_is_dark > 0.5) {
          col = clamp(cmyCol * (0.86 + 0.14 * extinction) * u_intensity + vec3(glassSpecular * 0.22 * valleyMask), 0.0, 1.0);
          alpha = edgeX * edgeY * clamp(0.92 * valleyMask, 0.0, 0.92);
        } else {
          col = clamp(cmyCol * (0.88 + 0.12 * extinction) * u_intensity, 0.0, 1.0);
          alpha = edgeX * edgeY * clamp(0.72 * valleyMask, 0.0, 0.72);
        }
      } else {
        vec3 fringeColor = spectralPalette(fringePhase);
        vec3 rawCol = fringeColor * extinction + vec3(glassSpecular);
        if (u_is_dark > 0.5) {
          col = clamp(rawCol * u_intensity, 0.0, 1.0);
          alpha = edgeX * edgeY * clamp(0.86 * (0.28 + 0.72 * extinction) + glassSpecular * 0.4, 0.0, 0.92);
        } else {
          col = clamp(fringeColor * (0.85 + 0.15 * extinction) * u_intensity + vec3(glassSpecular * 0.18), 0.0, 1.0);
          alpha = edgeX * edgeY * clamp(0.66 * (0.26 + 0.74 * extinction) + glassSpecular * 0.25, 0.0, 0.72);
        }
      }

      return vec4(col, clamp(alpha, 0.0, 1.0));
    }

    void main() {
      gl_FragColor = renderStressBands(gl_FragCoord.xy);
    }
  `;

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

  function isDarkTheme() {
    if (document.documentElement && document.documentElement.getAttribute('data-theme') === 'light') {
      return false;
    }
    if (document.body && document.body.classList.contains('light-mode')) {
      return false;
    }
    return true;
  }

  function detectSoftwareRenderer(glCtx) {
    try {
      const dbg = glCtx.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const unmasked = String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        if (/swiftshader|llvmpipe|software|mesa offscreen|subzero|basic render/i.test(unmasked)) {
          return true;
        }
      }
      const renderer = String(glCtx.getParameter(glCtx.RENDERER) || '');
      if (/swiftshader|llvmpipe|software/i.test(renderer)) {
        return true;
      }
    } catch (e) {
      // Ignore restricted renderer info queries
    }
    return false;
  }

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('StressBands shader compile failed:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function collapseSlot(slot, reason) {
    slot.hidden = true;
    slot.classList.add('is-unavailable');
    slot.setAttribute('data-stress-bands-state', 'unavailable');
    slot.setAttribute('aria-hidden', 'true');
    slot.replaceChildren();
    if (reason) {
      console.debug('StressBands slot collapsed:', reason);
    }
  }

  function buildSlotChrome(canvas) {
    const frag = document.createDocumentFragment();
    frag.appendChild(canvas);

    const label = document.createElement('span');
    label.className = 'stress-bands-label';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = 'σ₁ − σ₂';
    frag.appendChild(label);

    return frag;
  }

  function mountSlot(slot) {
    if (!slot || slot.dataset.stressBandsMounted === 'true') return null;
    slot.dataset.stressBandsMounted = 'true';
    slot.setAttribute('aria-hidden', 'true');

    const canvas = document.createElement('canvas');
    canvas.className = 'stress-bands-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    slot.replaceChildren(buildSlotChrome(canvas));

    let gl = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false
      }) || canvas.getContext('experimental-webgl', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        depth: false,
        stencil: false
      });
    } catch (e) {
      gl = null;
    }

    if (!gl) {
      collapseSlot(slot, 'webgl-unavailable');
      return null;
    }

    const isSoftwareRenderer = detectSoftwareRenderer(gl);

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      collapseSlot(slot, 'shader-compile-error');
      return null;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('StressBands shader link failed:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      collapseSlot(slot, 'shader-link-error');
      return null;
    }

    gl.useProgram(program);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
      -1,  1,
       1, -1,
       1,  1
    ]), gl.STATIC_DRAW);

    const aPosLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(aPosLoc);
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

    const locs = {
      uResolution: gl.getUniformLocation(program, 'u_resolution'),
      uTime: gl.getUniformLocation(program, 'u_time'),
      uMouse: gl.getUniformLocation(program, 'u_mouse'),
      uScale: gl.getUniformLocation(program, 'u_scale'),
      uPolarizer: gl.getUniformLocation(program, 'u_polarizer'),
      uRetardation: gl.getUniformLocation(program, 'u_retardation'),
      uIntensity: gl.getUniformLocation(program, 'u_intensity'),
      uIsDark: gl.getUniformLocation(program, 'u_is_dark'),
      uPaletteMode: gl.getUniformLocation(program, 'u_palette_mode')
    };

    let width = 1;
    let height = 1;
    let currentDpr = 1;
    let mouseNormX = DEFAULT_LOAD_X;
    let mouseNormY = DEFAULT_LOAD_Y;
    let targetMouseNormX = DEFAULT_LOAD_X;
    let targetMouseNormY = DEFAULT_LOAD_Y;
    let simTime = STATIC_TIME;
    let lastTimestamp = null;
    let rafId = null;
    let isVisible = true;
    let contextLost = false;
    let resizeObserver = null;
    let intersectionObserver = null;

    // Per-slot watchdog state
    let watchdogStage = 0; // 0 = default DPR (<= 1.5), 1 = reduced DPR (0.75)
    let watchdogSamples = [];
    let watchdogSlowStreak = 0;
    let skipNextWatchdogSample = true;

    function resetWatchdog() {
      watchdogSamples.length = 0;
      watchdogSlowStreak = 0;
      skipNextWatchdogSample = true;
    }

    function computeScale() {
      const aspect = width / Math.max(height, 1);
      return Math.max(1.25, aspect * 0.44);
    }

    function resize() {
      const rect = slot.getBoundingClientRect();
      currentDpr = watchdogStage >= 1
        ? WATCHDOG_LOW_DPR
        : Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const cssW = Math.max(1, Math.round(rect.width));
      const cssH = Math.max(1, Math.round(rect.height));
      const pxW = Math.max(1, Math.floor(cssW * currentDpr));
      const pxH = Math.max(1, Math.floor(cssH * currentDpr));
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      width = canvas.width;
      height = canvas.height;
      gl.viewport(0, 0, width, height);
    }

    function drawFrame() {
      if (contextLost || !gl || !program || width <= 0 || height <= 0) return;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform2f(locs.uResolution, width, height);
      gl.uniform1f(locs.uTime, simTime);
      gl.uniform2f(locs.uMouse, mouseNormX * width, mouseNormY * height);
      gl.uniform1f(locs.uScale, computeScale());
      gl.uniform1f(locs.uPolarizer, 0.35);
      gl.uniform1f(locs.uRetardation, 1.0);
      gl.uniform1f(locs.uIntensity, isDarkTheme() ? 0.94 : 0.96);
      gl.uniform1f(locs.uIsDark, isDarkTheme() ? 1.0 : 0.0);
      gl.uniform1f(locs.uPaletteMode, PALETTE_MODE === 'cmy_alpha' ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function canAnimate() {
      return (
        !contextLost &&
        !document.hidden &&
        isVisible &&
        !isReducedMotion() &&
        !isLowPower() &&
        !isSoftwareRenderer &&
        currentDpr >= 1.0
      );
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = null;
      skipNextWatchdogSample = true;
    }

    function recordWatchdogSample(rawDtMs) {
      if (watchdogStage >= 1 || document.hidden || !isVisible) return;
      if (rawDtMs <= 0 || rawDtMs > WATCHDOG_MAX_VALID_DT_MS) {
        skipNextWatchdogSample = true;
        return;
      }
      if (skipNextWatchdogSample) {
        skipNextWatchdogSample = false;
        return;
      }
      watchdogSamples.push(rawDtMs);
      if (watchdogSamples.length > WATCHDOG_WINDOW_SIZE) {
        watchdogSamples.shift();
      }
      if (rawDtMs > WATCHDOG_THRESHOLD_MS) {
        watchdogSlowStreak++;
      } else {
        watchdogSlowStreak = 0;
      }
      if (watchdogSlowStreak >= WATCHDOG_CONSECUTIVE_LIMIT) {
        watchdogStage = 1;
        resetWatchdog();
        resize();
        stopLoop();
        slot.setAttribute('data-stress-bands-state', 'static');
        slot.setAttribute('data-stress-bands-fallback', 'watchdog-dpr');
        drawFrame();
      }
    }

    function tick(now) {
      rafId = null;
      if (!canAnimate()) {
        lastTimestamp = null;
        return;
      }
      if (lastTimestamp === null) {
        lastTimestamp = now;
        skipNextWatchdogSample = true;
      }
      const rawDtMs = now - lastTimestamp;
      lastTimestamp = now;
      recordWatchdogSample(rawDtMs);
      if (!canAnimate()) return;

      const dt = Math.min(0.1, Math.max(0, rawDtMs / 1000));
      simTime += dt * 0.65;

      mouseNormX += (targetMouseNormX - mouseNormX) * 0.09;
      mouseNormY += (targetMouseNormY - mouseNormY) * 0.09;

      drawFrame();
      rafId = requestAnimationFrame(tick);
    }

    function syncState() {
      if (contextLost) return;
      if (canAnimate()) {
        slot.setAttribute('data-stress-bands-state', 'active');
        if (rafId === null) {
          lastTimestamp = null;
          skipNextWatchdogSample = true;
          rafId = requestAnimationFrame(tick);
        }
      } else {
        stopLoop();
        const isStatic =
          isReducedMotion() ||
          isLowPower() ||
          isSoftwareRenderer ||
          currentDpr < 1.0;
        slot.setAttribute('data-stress-bands-state', isStatic ? 'static' : 'paused');
        drawFrame();
      }
    }

    // Interactive cursor-reactive load tracking: park target where cursor leaves (no snap-back)
    slot.addEventListener('pointermove', (e) => {
      const rect = slot.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetMouseNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      targetMouseNormY = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
      slot.dataset.lastLoadX = targetMouseNormX.toFixed(4);
      slot.dataset.lastLoadY = targetMouseNormY.toFixed(4);
      if (!canAnimate()) {
        mouseNormX = targetMouseNormX;
        mouseNormY = targetMouseNormY;
        drawFrame();
      }
    }, { passive: true });

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
      stopLoop();
      collapseSlot(slot, 'webgl-context-lost');
    });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        resize();
        syncState();
        drawFrame();
      });
      resizeObserver.observe(slot);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver((entries) => {
        for (let i = 0; i < entries.length; i++) {
          isVisible = entries[i].isIntersecting;
        }
        syncState();
      }, { rootMargin: '80px 0px' });
      intersectionObserver.observe(slot);
    }

    slot.hidden = false;
    slot.classList.remove('is-unavailable');
    resize();
    drawFrame();
    syncState();

    return {
      slot,
      drawFrame,
      syncState,
      resize
    };
  }

  const instances = [];

  function syncAll() {
    for (let i = 0; i < instances.length; i++) {
      instances[i].syncState();
    }
  }

  function redrawAll() {
    for (let i = 0; i < instances.length; i++) {
      instances[i].drawFrame();
    }
  }

  function init() {
    const slots = document.querySelectorAll(SLOT_SELECTOR);
    for (let i = 0; i < slots.length; i++) {
      const inst = mountSlot(slots[i]);
      if (inst) instances.push(inst);
    }
    if (instances.length === 0) return;

    window.addEventListener('resize', () => {
      for (let i = 0; i < instances.length; i++) {
        instances[i].resize();
        instances[i].syncState();
        instances[i].drawFrame();
      }
    }, { passive: true });

    window.addEventListener('themechange', redrawAll);
    window.addEventListener('reducemotionchange', syncAll);
    window.addEventListener('lowpowerchange', syncAll);
    document.addEventListener('visibilitychange', syncAll);

    if (prefersReducedMotionMql) {
      if (typeof prefersReducedMotionMql.addEventListener === 'function') {
        prefersReducedMotionMql.addEventListener('change', syncAll);
      } else if (typeof prefersReducedMotionMql.addListener === 'function') {
        prefersReducedMotionMql.addListener(syncAll);
      }
    }

    if (typeof MutationObserver !== 'undefined') {
      const themeObserver = new MutationObserver(() => {
        syncAll();
        redrawAll();
      });
      if (document.documentElement) {
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
      if (document.body) {
        themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      }
    }
  }

  window.StressBandsShader = {
    init,
    redraw: redrawAll,
    sync: syncAll
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
