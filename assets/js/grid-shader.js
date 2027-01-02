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

  // Shader feel-test tuning constants
  const TRANSIENT_MODE = 'alt_cmy'; // 'peak_yellow' | 'alt_cmy' | 'cyan_only'
  const TRANSIENT_DURATION = 3.0;   // Active burst duration in seconds (~2.5-3.5s)
  const TRANSIENT_INTERVAL = 8.5;   // Quiet interval between bursts in seconds (~7-10s)
  const ENABLE_ECHO_GHOST = true;
  const ECHO_LAG_MULT = 1.0;        // Scales analytic echo lags (0.28s / 0.58s / 0.92s)
  const ENABLE_GLASS_SHEEN = true;  // Whisper-subtle inner curved rim catchlight (dark mode only)

  const TRANSIENT_MODE_CODE =
    TRANSIENT_MODE === 'alt_cmy' ? '2.0' :
    TRANSIENT_MODE === 'peak_yellow' ? '1.0' : '0.0';

  let canvas = null;
  let gl = null;
  let program = null;

  // Shader Uniform Locations
  let uResolutionLoc, uMouseLoc, uTimeLoc, uRippleIntensityLoc;
  let uGridColorLoc, uGlowColorLoc, uIsDarkLoc, uCellSizeLoc;
  let uBoxRectLoc, uBoxHoverLoc, uDprLoc;
  let uCmykCLoc, uCmykMLoc, uCmykYLoc, uHotspotColLoc, uHotspotWeightLoc;
  let uPulsePosLoc, uPulseAgeLoc, uSweepProgressLoc, uCrtStrengthLoc;

  // Pulse shockwave & calibration sweep state
  let pulsePos = { x: -2000, y: -2000 };
  let pulseAge = 99;
  let sweepProgress = -1;

  // Hero CRT post-pass state (1.0 at scrollT = 0, decays smoothly to 0 past hero)
  let crtStrength = 0;
  let isSoftwareRenderer = false;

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
  let contextLost = false;
  let contextListenersBound = false;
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

  function isDisableWaves() {
    return Boolean(window.KYZER_DISABLE_GRID_WAVES);
  }

  function isHeroCrtEnabled() {
    const body = document.body;
    if (!body) return false;
    return (
      body.classList.contains('home-page') ||
      body.getAttribute('data-hero-crt') === 'true'
    );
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

  function canRunCrtPostPass() {
    return (
      isHeroCrtEnabled() &&
      !staticFallbackActive &&
      !contextLost &&
      !isLowPower() &&
      !isReducedMotion() &&
      !isDisableWaves() &&
      !isSoftwareRenderer &&
      watchdogStage === 0
    );
  }

  function computeCrtStrength() {
    if (!canRunCrtPostPass()) return 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    if (scrollY <= 0) return 1.0;
    const heroEl = document.querySelector('.hero-section');
    let heroEnd = Math.max(420, (window.innerHeight || 800) * 0.85);
    if (heroEl) {
      const rect = heroEl.getBoundingClientRect();
      const docBottom = rect.bottom + scrollY;
      if (docBottom > 120) {
        heroEnd = Math.max(360, docBottom);
      }
    }
    const scrollT = Math.max(0, Math.min(1, scrollY / heroEnd));
    // Smoothstep decay from 1.0 at scrollT = 0 to 0.0 past the hero
    return 1.0 - scrollT * scrollT * (3.0 - 2.0 * scrollT);
  }

  function syncCrtDataset(value) {
    if (!canvas) return;
    const nextStr = value.toFixed(3);
    if (canvas.dataset.crtStrength !== nextStr) {
      canvas.dataset.crtStrength = nextStr;
    }
    const disabledStr = canRunCrtPostPass() ? 'false' : 'true';
    if (canvas.dataset.crtDisabled !== disabledStr) {
      canvas.dataset.crtDisabled = disabledStr;
    }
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
    crtStrength = 0;
    syncCrtDataset(0);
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
    #ifdef GL_OES_standard_derivatives
    #extension GL_OES_standard_derivatives : enable
    #endif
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
    uniform float u_crt_strength;

    const float ECHO_GHOST_ENABLED = ${ENABLE_ECHO_GHOST ? '1.0' : '0.0'};
    const float ECHO_LAG_SCALE = ${ECHO_LAG_MULT.toFixed(3)};
    const float TRANSIENT_MODE_ID = ${TRANSIENT_MODE_CODE};
    const float TRANSIENT_DURATION_S = ${TRANSIENT_DURATION.toFixed(3)};
    const float TRANSIENT_INTERVAL_S = ${TRANSIENT_INTERVAL.toFixed(3)};
    const float GLASS_SHEEN_ENABLED = ${ENABLE_GLASS_SHEEN ? '1.0' : '0.0'};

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

    float sampleGridLine(vec2 sampleP) {
      vec2 gridCoord = mod(sampleP, u_cell_size);
      vec2 distToLine = min(gridCoord, u_cell_size - gridCoord);
      float minDist = min(distToLine.x, distToLine.y);
      return smoothstep(1.25, 0.08, minDist);
    }

    float sampleGridCross(vec2 sampleP) {
      vec2 gridCoord = mod(sampleP, u_cell_size);
      vec2 distToLine = min(gridCoord, u_cell_size - gridCoord);
      return smoothstep(2.8, 0.25, distToLine.x) * smoothstep(2.8, 0.25, distToLine.y);
    }

    // Subdued single-pass hairline carrier wave tucked behind hero typography / SIGNAL SCOPE
    float evalCarrierOffset(float uvX, float mouseUvX, float mouseActive, float t) {
      float dx = uvX - mouseUvX;
      float cursorEnv = exp(-dx * dx * 9.5) * mouseActive;
      float env = sin(uvX * 3.14159265);
      float envSoft = env * env;
      float carrier =
        sin(uvX * 11.5 - t * 0.65) * 0.58 +
        sin(uvX * 21.0 + t * 0.42 + cursorEnv * 1.15) * 0.26 +
        sin(uvX * 5.2 - t * 0.28) * 0.16;
      float modBoost = 1.0 + cursorEnv * 0.55 + u_ripple_intensity * 0.35;
      return carrier * envSoft * modBoost;
    }

    // Sin-free hash helpers for homepage-only CRT glass dust & micro-grain
    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec2 hash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }

    // Sparse jittered micro-dust pinpoint layer on warped CRT glass coordinates
    float sampleDustLayer(vec2 glassP, float cellPx, float densityThresh, float radiusFrac, out float tintSeed) {
      vec2 cell = floor(glassP / cellPx);
      vec2 local = fract(glassP / cellPx);
      float occ = hash21(cell + vec2(cellPx * 0.37, 11.7));
      tintSeed = hash21(cell + vec2(43.1, cellPx * 0.71));
      if (occ < densityThresh) return 0.0;
      vec2 jitter = 0.18 + 0.64 * hash22(cell + vec2(7.3, 19.1));
      float d = length(local - jitter);
      float strength = (occ - densityThresh) / max(0.0001, 1.0 - densityThresh);
      return smoothstep(radiusFrac, radiusFrac * 0.18, d) * (0.45 + 0.55 * strength);
    }

    // Shared CRT barrel warp helper so grid lines, carrier wave & double-click ring bend identically
    vec2 applyBarrelWarp(vec2 cssP) {
      if (u_crt_strength <= 0.001) return cssP;
      vec2 uv = cssP / max(u_resolution, vec2(1.0));
      vec2 c = uv * 2.0 - 1.0;
      float r2 = dot(c, c);
      float r3 = r2 * sqrt(r2);
      float barrelK = 0.052 * u_crt_strength;
      vec2 cc = c * (1.0 + barrelK * (0.35 * r2 + 0.65 * r3));
      return (cc * 0.5 + 0.5) * u_resolution;
    }

    void main() {
      // Convert WebGL bottom-left physical coordinate origin to top-left CSS coordinates
      vec2 p = vec2(gl_FragCoord.x / u_dpr, u_resolution.y - gl_FragCoord.y / u_dpr);

      // CRT / oscilloscope barrel curvature (cubic radial falloff keeps center crisp, bows outer corners)
      vec2 screenUv = p / max(u_resolution, vec2(1.0));
      vec2 centered = screenUv * 2.0 - 1.0;
      float r2 = dot(centered, centered);
      vec2 crtP = applyBarrelWarp(p);

      // 1. Mouse Ripple Wave Distortion (calibrated strength & warp-reactive glow)
      vec2 delta = p - u_mouse;
      float distToMouse = length(delta);
      float waveFreq = 0.038;
      float waveSpeed = 3.6;
      float waveDecay = exp(-distToMouse * 0.0090);
      float wave = sin(distToMouse * waveFreq - u_time * waveSpeed) * waveDecay * u_ripple_intensity;

      const float warpScale = 9.5;
      vec2 waveDir = (distToMouse > 0.001) ? (delta / distToMouse) : vec2(0.0);
      vec2 distortedP = crtP + waveDir * wave * warpScale;

      // 2. Tactical 24px Grid Lines
      float gridLine = sampleGridLine(distortedP);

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

      // 3b. Hero CRT Phosphor Split, Intersection Glow & Scanline (RGB dark / CMY light)
      if (u_crt_strength > 0.001) {
        vec2 chromaDir = (r2 > 0.0001) ? normalize(centered) : vec2(1.0, 0.0);
        float interactSplit = u_ripple_intensity * 0.85;
        float chromaPx = (1.65 * min(r2, 2.0) + interactSplit * min(r2 * 1.25, 1.0)) * u_crt_strength;
        vec2 chromaOffset = chromaDir * chromaPx;
        float gridR = sampleGridLine(distortedP + chromaOffset);
        float gridG = gridLine;
        float gridB = sampleGridLine(distortedP - chromaOffset);

        // Faint phosphor glow at bright grid intersections
        float gridCross = sampleGridCross(distortedP);
        float crossEnergy = gridCross * (0.28 + clamp(totalGlow * 1.35, 0.0, 1.0)) * u_crt_strength;

        if (u_is_dark > 0.5) {
          float chromaMask = abs(gridR - gridB) + abs(gridG - gridR) * 0.5;
          vec3 phosphorCol = vec3(
            gridR * 0.95 + gridG * 0.10,
            gridG * 0.98,
            gridB * 0.95 + gridG * 0.10
          );
          float phosphorBlend = clamp(chromaMask * 0.48 * u_crt_strength, 0.0, 0.42);
          gridColor = mix(gridColor, max(gridColor, phosphorCol), phosphorBlend);
          gridAlpha += chromaMask * baseAlpha * 0.62 * u_crt_strength;

          // Subtle cyan phosphor dot bloom at intersections
          gridColor = mix(gridColor, u_glow_color, clamp(crossEnergy * 0.55, 0.0, 0.45));
          gridAlpha += crossEnergy * 0.095;

          float scanline = 1.0 - 0.08 * u_crt_strength * (0.5 + 0.5 * sin(p.y * 1.5707963));
          gridAlpha *= scanline;
        } else {
          float splitR = max(gridR - gridG, 0.0);
          float splitB = max(gridB - gridG, 0.0);
          float inkSum = splitR + splitB;
          vec3 splitInk = (inkSum > 0.001)
            ? (u_cmyk_m * splitR + u_cmyk_c * splitB) / inkSum
            : gridColor;
          float inkBlend = clamp(inkSum * u_crt_strength * 0.34, 0.0, 0.32);
          gridColor = mix(gridColor, splitInk, inkBlend);
          gridAlpha += inkSum * 0.075 * u_crt_strength;

          // Restrained cyan drafting-ink accent at intersections
          gridColor = mix(gridColor, u_glow_color, clamp(crossEnergy * 0.32, 0.0, 0.25));
          gridAlpha += crossEnergy * 0.055;

          float scanline = 1.0 - 0.038 * u_crt_strength * (0.5 + 0.5 * sin(p.y * 1.5707963));
          gridAlpha *= scanline;
        }
      }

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

      // Double-click shockwave ring pulse in warped phosphor UV space (BEFORE CRT vignette)
      if (u_pulse_age >= 0.0 && u_pulse_age < 1.35) {
        vec2 warpedPulsePos = applyBarrelWarp(u_pulse_pos);
        float pulseR = u_pulse_age * 520.0;
        float dPulse = abs(length(crtP - warpedPulsePos) - pulseR);
        float ringScale = 1.0;
        #ifdef GL_OES_standard_derivatives
        ringScale = max(0.75, fwidth(dPulse));
        #endif
        float ring = exp(-(dPulse / ringScale) * 0.075) * (1.0 - u_pulse_age / 1.35);
        float ringAlpha = ring * ((u_is_dark > 0.5) ? 0.52 : 0.42) * (0.35 + gridLine * 0.65);
        float ringMix = ringAlpha / max(0.0001, finalAlpha + ringAlpha);
        finalCol = mix(finalCol, u_cmyk_c, ringMix);
        finalAlpha = min(1.0, finalAlpha + ringAlpha);
      }

      // 3c. Subdued Hero Hairline Carrier Waveform + Subtle Edge Vignette (single pass, fades to 0 past hero)
      if (u_crt_strength > 0.001) {
        float mouseActive = step(-1000.0, u_mouse.x);
        float mouseUvX = clamp(u_mouse.x / max(u_resolution.x, 1.0), 0.0, 1.0);
        float mouseUvY = clamp(u_mouse.y / max(u_resolution.y, 1.0), 0.0, 1.0);

        float xFade = smoothstep(0.0, 0.14, screenUv.x) * smoothstep(1.0, 0.86, screenUv.x);
        float waveBandAmp = min(u_resolution.y * 0.055, 42.0);
        float baseLineY = u_resolution.y * 0.44 + (mouseUvY - 0.44) * 14.0 * mouseActive * exp(-(screenUv.x - mouseUvX) * (screenUv.x - mouseUvX) * 6.0);

        // Sparse damped AC transient packet merged directly onto the primary cyan horizon line
        float transSlotLen = max(0.5, TRANSIENT_DURATION_S + TRANSIENT_INTERVAL_S);
        float transSlotIdx = floor(u_time / transSlotLen);
        float transSlotT = u_time - transSlotIdx * transSlotLen;
        float transTriggerT = 0.8 + hash21(vec2(transSlotIdx, 3.17)) * 1.4;
        float transAge = transSlotT - transTriggerT;
        float useMagenta = (TRANSIENT_MODE_ID > 1.5) ? step(0.5, mod(transSlotIdx, 2.0)) : 0.0;

        float transEnv = 0.0;
        float transSpatial = 0.0;
        float transVal = 0.0;
        if (transAge >= 0.0 && transAge <= TRANSIENT_DURATION_S) {
          float u = transAge / max(TRANSIENT_DURATION_S, 0.001);
          float attack = smoothstep(0.0, 0.08, u);
          float decay = exp(-u * 1.85);
          float tail = 1.0 - smoothstep(0.76, 1.0, u);
          transEnv = clamp(attack * decay * tail * 1.32, 0.0, 1.0);

          float variantSeed = hash21(vec2(transSlotIdx, 17.3));
          float packetStart = mix(0.26, 0.42, hash21(vec2(transSlotIdx, 23.8)));
          float packetDir = (hash21(vec2(transSlotIdx, 31.1)) > 0.5) ? 1.0 : -1.0;
          float packetCenter = (packetDir > 0.0)
            ? (packetStart + u * 0.34)
            : ((1.0 - packetStart) - u * 0.34);
          float sx = screenUv.x - packetCenter;
          transSpatial = exp(-sx * sx * 135.0);
          float phase = sx * 92.0 - transAge * 13.5 * packetDir;
          float waveShape = (variantSeed < 0.333)
            ? sin(phase)
            : ((variantSeed < 0.666)
              ? sin(phase + sx * sx * 260.0 + transAge * 3.0)
              : (sin(phase) * 0.78 + sin(phase * 3.0) * 0.22));
          transVal = waveShape * transEnv * transSpatial;
        }

        float transAmp = min(u_resolution.y * 0.046, 36.0);
        float cVal = evalCarrierOffset(screenUv.x, mouseUvX, mouseActive, u_time);
        float waveY = baseLineY + cVal * waveBandAmp + transVal * transAmp;
        float dWave = abs(crtP.y - waveY);

        // True screen-space hairline + slight chromatic registration split on scroll/interaction
        float waveSplit = (0.45 + u_ripple_intensity * 0.75 + (1.0 - u_crt_strength) * 0.9) * u_crt_strength;
        float cR = evalCarrierOffset(screenUv.x + waveSplit / max(u_resolution.x, 1.0), mouseUvX, mouseActive, u_time);
        float cB = evalCarrierOffset(screenUv.x - waveSplit / max(u_resolution.x, 1.0), mouseUvX, mouseActive, u_time);
        float dWaveR = abs(crtP.y - (baseLineY + cR * waveBandAmp + transVal * transAmp));
        float dWaveB = abs(crtP.y - (baseLineY + cB * waveBandAmp + transVal * transAmp));

        float hairline = smoothstep(1.30, 0.18, dWave);
        float hairlineR = smoothstep(1.25, 0.18, dWaveR);
        float hairlineB = smoothstep(1.25, 0.18, dWaveB);

        // Faint phosphor glow concentrated on live lead trace crests
        float peakWeight = smoothstep(0.18, 0.85, abs(cVal));
        float peakGlow = exp(-dWave * 0.16) * peakWeight;

        // Transient tint & alpha strictly proportional to packet amplitude / envelope
        float transCoreMask = clamp(smoothstep(0.18, 0.72, transSpatial) * transEnv, 0.0, 1.0);
        float transTintAmt = clamp(max(smoothstep(0.05, 0.48, abs(transVal)), transCoreMask * 0.55), 0.0, 1.0);
        float transColorWeight = (TRANSIENT_MODE_ID > 0.5) ? transTintAmt : 0.0;
        float transPeakGlow = exp(-dWave * 0.18) * transTintAmt;

        vec3 waveTint = mix(u_cmyk_c, cmykPalette(screenUv.x * 0.55 - u_time * 0.04), 0.22);
        vec3 splitCol = (u_is_dark > 0.5)
          ? vec3(hairlineR * 0.85, hairline * 0.95, hairlineB * 1.0)
          : mix(u_cmyk_c, u_cmyk_m, clamp((hairlineR - hairlineB) * 0.5 + 0.5, 0.0, 1.0));
        vec3 baseWaveCol = mix(waveTint, splitCol, 0.35);

        vec3 transYellowCol = (u_is_dark > 0.5)
          ? vec3(0.98, 0.78, 0.24)
          : vec3(0.70, 0.46, 0.10);
        vec3 transMagentaCol = (u_is_dark > 0.5)
          ? vec3(0.92, 0.26, 0.66)
          : vec3(0.64, 0.14, 0.42);
        vec3 activeTransCol = mix(transYellowCol, transMagentaCol, useMagenta);
        vec3 combinedWaveCol = mix(baseWaveCol, activeTransCol, transColorWeight);

        float waveBaseAlpha = (u_is_dark > 0.5) ? 0.22 : 0.18;
        float transPeakAlpha = (u_is_dark > 0.5)
          ? mix(0.56, 0.51, useMagenta)
          : mix(0.36, 0.33, useMagenta);
        float leadAlpha = mix(waveBaseAlpha, transPeakAlpha, transTintAmt);
        float glowBaseAlpha = (u_is_dark > 0.5) ? 0.08 : 0.045;
        float splitAlpha = abs(hairlineR - hairlineB) * ((u_is_dark > 0.5) ? 0.07 : 0.05);
        float waveAlpha = (hairline * leadAlpha + peakGlow * glowBaseAlpha + transPeakGlow * ((u_is_dark > 0.5) ? 0.11 : 0.05) + splitAlpha) * xFade * u_crt_strength;

        if (waveAlpha > 0.001) {
          float wMix = waveAlpha / max(0.0001, finalAlpha + waveAlpha);
          finalCol = mix(finalCol, combinedWaveCol, clamp(wMix, 0.0, 1.0));
          finalAlpha = min(1.0, finalAlpha + waveAlpha);
        }

        // Single-pass analytic phosphor echo ghosting (widened lags relative to 0.65 rad/s drift so arcs peel cleanly)
        if (ECHO_GHOST_ENABLED > 0.5) {
          float cEcho1 = evalCarrierOffset(screenUv.x, mouseUvX, mouseActive, u_time - 0.28 * ECHO_LAG_SCALE);
          float cEcho2 = evalCarrierOffset(screenUv.x, mouseUvX, mouseActive, u_time - 0.58 * ECHO_LAG_SCALE);
          float cEcho3 = evalCarrierOffset(screenUv.x, mouseUvX, mouseActive, u_time - 0.92 * ECHO_LAG_SCALE);
          float dEcho1 = abs(crtP.y - (baseLineY + cEcho1 * waveBandAmp));
          float dEcho2 = abs(crtP.y - (baseLineY + cEcho2 * waveBandAmp));
          float dEcho3 = abs(crtP.y - (baseLineY + cEcho3 * waveBandAmp));
          float echo1 = smoothstep(1.22, 0.15, dEcho1) * 0.42;
          float echo2 = smoothstep(1.20, 0.15, dEcho2) * 0.24;
          float echo3 = smoothstep(1.18, 0.15, dEcho3) * 0.11;
          float echoAlpha = (echo1 + echo2 + echo3) * waveBaseAlpha * xFade * u_crt_strength;
          if (echoAlpha > 0.001) {
            vec3 echoCol = mix(u_cmyk_c, (u_is_dark > 0.5) ? vec3(0.04, 0.72, 0.85) : vec3(0.02, 0.48, 0.62), 0.35);
            float eMix = echoAlpha / max(0.0001, finalAlpha + echoAlpha);
            finalCol = mix(finalCol, echoCol, clamp(eMix, 0.0, 1.0));
            finalAlpha = min(1.0, finalAlpha + echoAlpha);
          }
        }

        // Balanced cinematic homepage-only superellipse CRT bezel vignette + bottom shadow
        vec2 absC = abs(centered);
        vec2 absC2 = absC * absC;
        vec2 absC4 = absC2 * absC2;
        float superR = pow(max(0.0001, absC4.x + absC4.y), 0.25);

        // Subtle focal-pool contrast lift in the center (fades out cleanly past hero)
        float centerPool = 1.0 - smoothstep(0.20, 0.82, superR);
        finalAlpha = min(1.0, finalAlpha * (1.0 + 0.16 * centerPool * u_crt_strength));

        // Wider rounded-rectangle superellipse so corners land around rgb ~8-11 & pills stay readable
        float bezelVig = smoothstep(0.66, 1.12, superR);
        float innerRim = smoothstep(0.84, 1.02, max(absC.x, absC.y)) * 0.34;

        // Weighted feathered black shadow across the lower ~28-30% of the hero canvas
        float bottomBezel = smoothstep(0.70, 1.0, screenUv.y);
        bottomBezel = pow(max(0.0, bottomBezel), 1.4) * 0.80;

        float combinedVig = clamp(bezelVig + innerRim + bottomBezel, 0.0, 1.0) * u_crt_strength;
        float vigStrength = (u_is_dark > 0.5) ? 0.66 : 0.14;
        float vigAlpha = clamp(combinedVig * vigStrength, 0.0, (u_is_dark > 0.5) ? 0.68 : 0.18);
        if (vigAlpha > 0.001) {
          // Pure #000000 tint on dark theme at moderate alpha (~0.66) so corners stay clearly below #0d0f12
          vec3 vigCol = (u_is_dark > 0.5) ? vec3(0.0, 0.0, 0.0) : vec3(0.08, 0.09, 0.11);
          float vMix = vigAlpha / max(0.0001, finalAlpha + vigAlpha);
          finalCol = mix(finalCol, vigCol, clamp(vMix, 0.0, 1.0));
          finalAlpha = min(1.0, finalAlpha + vigAlpha);
        }

        // Optional whisper-subtle inner curved glass rim catchlight + diagonal sheen (dark mode only)
        if (GLASS_SHEEN_ENABLED > 0.5 && u_is_dark > 0.5) {
          float rimDist = (superR - 0.90) / 0.065;
          float rimCatch = exp(-rimDist * rimDist);
          float upperLeftBias = clamp(0.45 + 0.55 * (-centered.x * 0.45 - centered.y * 0.55), 0.12, 1.0);
          float cornerKill = 1.0 - smoothstep(0.96, 1.12, max(absC.x, absC.y));
          float innerRimAlpha = rimCatch * upperLeftBias * cornerKill * 0.038 * u_crt_strength;

          float diagPos = (screenUv.x * 0.72 + screenUv.y * 0.68) - 0.36;
          float diagBand = exp(-diagPos * diagPos * 14.0);
          float centerClear = smoothstep(0.28, 0.85, superR);
          float diagAlpha = diagBand * centerClear * cornerKill * 0.014 * u_crt_strength;

          float sheenAlpha = innerRimAlpha + diagAlpha;
          if (sheenAlpha > 0.0005) {
            vec3 sheenCol = vec3(0.76, 0.86, 0.92);
            float sMix = sheenAlpha / max(0.0001, finalAlpha + sheenAlpha);
            finalCol = mix(finalCol, sheenCol, clamp(sMix, 0.0, 1.0));
            finalAlpha = min(1.0, finalAlpha + sheenAlpha);
          }
        }

        // 3d. Homepage-only fade-out CRT glass micro-dust & subtle grain (heavier near outer bezel
        // and settled more densely in the bottom corners; very sparse in center pool around KYZER;
        // smoothly fades over ~2.3s down to whisper-subtle residual, and drops to 0.0 past hero /
        // on subpages / reduced-motion / low-power / disable-waves).
        float dustFade = mix(0.15, 1.0, 1.0 - smoothstep(0.25, 2.55, u_time));
        float dustEnv = dustFade * u_crt_strength;
        if (dustEnv > 0.001) {
          // Weight heavier around outer vignette bezel & extra settled dust in bottom-left / bottom-right corners
          float bezelDustWeight = mix(0.15, 1.0, smoothstep(0.30, 0.96, superR));
          float bottomCorners = smoothstep(0.26, 0.96, absC.x) * smoothstep(0.42, 0.98, screenUv.y);
          float cornerDustBoost = 1.0 + bottomCorners * 1.15;

          float tintA = 0.0;
          float tintB = 0.0;
          float tintC = 0.0;
          float fineSpeck = sampleDustLayer(crtP, 15.0, 0.945, 0.13, tintA);
          float sparseSpeck = sampleDustLayer(crtP + vec2(37.0, 19.0), 34.0, 0.955, 0.095, tintB);
          // Extra settled micro-dust cluster localized strictly to the lower CRT bezel corners
          float bottomCornerSpeck = (bottomCorners > 0.01)
            ? sampleDustLayer(crtP + vec2(11.0, 53.0), 11.0, 0.920, 0.145, tintC) * bottomCorners
            : 0.0;
          float dustSpecks = (fineSpeck * 0.72 + sparseSpeck * 0.95) * bezelDustWeight * cornerDustBoost
            + bottomCornerSpeck * 1.15;

          // Ultra-fine static glass micro-grain (subtle film/glass texture, slightly richer in bottom corners)
          float rawGrain = hash21(floor(crtP) + vec2(17.3, 29.1));
          float softGrain = smoothstep(0.30, 0.98, rawGrain) * (0.26 + 0.74 * bezelDustWeight) * (1.0 + bottomCorners * 0.65);

          if (u_is_dark > 0.5) {
            // Cool/warm off-white phosphor-lit specks catching tube glow
            vec3 coolWhite = vec3(0.84, 0.94, 0.98);
            vec3 warmWhite = vec3(0.98, 0.94, 0.86);
            float tintMix = mix(tintA, tintB, step(0.01, sparseSpeck));
            tintMix = mix(tintMix, tintC, step(0.01, bottomCornerSpeck));
            vec3 speckCol = mix(coolWhite, warmWhite, tintMix);
            vec3 grainCol = vec3(0.78, 0.86, 0.90);

            // Bottom corners retain slightly more residual settled dust after the 2.3s fade
            float cornerFade = mix(dustEnv, max(dustEnv, 0.28 * u_crt_strength), bottomCorners);
            float speckAlpha = dustSpecks * 0.34 * cornerFade;
            float grainAlpha = softGrain * 0.042 * cornerFade;
            float totalDustAlpha = clamp(speckAlpha + grainAlpha, 0.0, 0.48);
            if (totalDustAlpha > 0.0005) {
              vec3 dustCol = mix(grainCol, speckCol, clamp(speckAlpha / totalDustAlpha, 0.0, 1.0));
              float dMix = totalDustAlpha / max(0.0001, finalAlpha + totalDustAlpha);
              finalCol = mix(finalCol, dustCol, clamp(dMix, 0.0, 1.0));
              finalAlpha = min(1.0, finalAlpha + totalDustAlpha);
            }
          } else {
            // Light theme: ultra-restrained subtle drafting-paper grain only
            float paperAlpha = clamp((dustSpecks * 0.036 + softGrain * 0.018) * dustEnv, 0.0, 0.058);
            if (paperAlpha > 0.0005) {
              vec3 paperGrainCol = vec3(0.24, 0.23, 0.21);
              float dMix = paperAlpha / max(0.0001, finalAlpha + paperAlpha);
              finalCol = mix(finalCol, paperGrainCol, clamp(dMix, 0.0, 1.0));
              finalAlpha = min(1.0, finalAlpha + paperAlpha);
            }
          }
        }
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

    if (!contextListenersBound) {
      contextListenersBound = true;
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        contextLost = true;
        cancelPendingFrame();
        program = null;
        isActiveLoop = false;
      }, false);
      canvas.addEventListener('webglcontextrestored', () => {
        contextLost = false;
        if (staticFallbackActive || isLowPower()) return;
        if (initWebGL()) {
          lastFrameTime = performance.now();
          skipNextWatchdogSample = true;
          scheduleRender();
        }
      }, false);
    }

    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' }) ||
           canvas.getContext('experimental-webgl', { alpha: true, antialias: false, depth: false });
    } catch (e) {
      gl = null;
    }

    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
      console.warn('WebGL unsupported, retaining static CSS grid fallback.');
      return false;
    }

    // Enable standard derivatives when available so fwidth() sharpens the warped double-click ring
    gl.getExtension('OES_standard_derivatives');

    isSoftwareRenderer = detectSoftwareRenderer(gl);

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
    uCrtStrengthLoc = gl.getUniformLocation(program, 'u_crt_strength');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    document.body.classList.add('has-webgl-grid');
    resizeCanvas();
    return true;
  }

  function resizeCanvas() {
    if (!canvas || !gl || contextLost || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return;
    const rawDpr = (typeof window.devicePixelRatio === 'number' && window.devicePixelRatio > 0)
      ? window.devicePixelRatio
      : 1;
    // Cap DPR at 2 with NO 1.0 floor so zooming out (dpr < 1) does not blow up buffer pixel count
    currentDpr = watchdogStage >= 1
      ? Math.min(WATCHDOG_LOW_DPR, rawDpr)
      : Math.min(rawDpr, 2);

    const rect = canvas.getBoundingClientRect();
    const displayWidth = rect.width > 0 ? rect.width : (window.innerWidth || 1);
    const displayHeight = rect.height > 0 ? rect.height : (window.innerHeight || 1);
    canvasRect.left = rect.left;
    canvasRect.top = rect.top;
    canvasRect.width = displayWidth;
    canvasRect.height = displayHeight;
    cssWidth = displayWidth;
    cssHeight = displayHeight;

    let maxRb = 4096;
    try {
      const queried = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
      if (typeof queried === 'number' && queried > 0) {
        maxRb = queried;
      }
    } catch (e) {
      // Fall back to 4096 cap
    }
    const maxDim = Math.min(4096, maxRb);

    // Clamp final backing buffer dimensions against maxDim so ultrawide zoom-out never drops WebGL context
    let effectiveScale = currentDpr;
    const maxDisplayScale = Math.min(
      maxDim / Math.max(1, displayWidth),
      maxDim / Math.max(1, displayHeight)
    );
    if (effectiveScale > maxDisplayScale) {
      effectiveScale = maxDisplayScale;
    }

    const pixelWidth = Math.max(1, Math.min(maxDim, Math.round(displayWidth * effectiveScale)));
    const pixelHeight = Math.max(1, Math.min(maxDim, Math.round(displayHeight * effectiveScale)));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const bufW = gl.drawingBufferWidth || canvas.width || 1;
    const bufH = gl.drawingBufferHeight || canvas.height || 1;
    gl.viewport(0, 0, bufW, bufH);
  }

  let isRendering = false;
  function scheduleRender() {
    if (staticFallbackActive || contextLost || isLowPower() || document.hidden || !gl || !program || isRendering || rafId !== null) {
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
    const nextCrt = computeCrtStrength();
    const crtChanged = Math.abs(nextCrt - crtStrength) > 0.001;
    if (crtChanged) {
      crtStrength = nextCrt;
      scheduleRender();
    }
    if (activeHoverElement) updateHoveredBox();
    clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(() => { isScrolling = false; }, 150);
  }, { passive: true });

  function handleViewportResize() {
    if (staticFallbackActive || contextLost || isLowPower()) return;
    resizeCanvas();
    crtStrength = computeCrtStrength();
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

  function isRippleExcludedTarget(target) {
    return Boolean(
      target &&
      typeof target.closest === 'function' &&
      target.closest('a, button, input, textarea, select, canvas, svg, .tech-panel, .featured-card, .title-bar, .content-tray, .kp-dialog')
    );
  }

  // Prevent browser text selection on double-click when triggering a background grid ripple
  window.addEventListener('mousedown', (e) => {
    if (e.detail >= 2 && !isRippleExcludedTarget(e.target)) {
      e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('dblclick', (e) => {
    if (isRippleExcludedTarget(e.target)) {
      return;
    }
    if (window.getSelection) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) sel.removeAllRanges();
    }
    triggerPulseAt(e.clientX, e.clientY);
  }, { passive: false });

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

  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'a11yDisableWaves') {
      scheduleRender();
    }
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
    if (staticFallbackActive || contextLost || isLowPower() || document.hidden || !gl || !program || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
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
      const disableWaves = isDisableWaves() || reduced;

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

      // Keep viewport & u_resolution strictly synchronized with actual drawing buffer size
      const bufW = gl.drawingBufferWidth || canvas.width || 1;
      const bufH = gl.drawingBufferHeight || canvas.height || 1;
      gl.viewport(0, 0, bufW, bufH);
      const effDpr = bufW / Math.max(1, cssWidth);
      const resW = bufW / Math.max(0.0001, effDpr);
      const resH = bufH / Math.max(0.0001, effDpr);

      // Uniform updates
      gl.uniform2f(uResolutionLoc, resW, resH);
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
      gl.uniform1f(uDprLoc, effDpr);
      gl.uniform2f(uPulsePosLoc, pulsePos.x, pulsePos.y);
      gl.uniform1f(uPulseAgeLoc, (reduced || disableWaves) ? 99.0 : pulseAge);
      gl.uniform1f(uSweepProgressLoc, reduced ? -1.0 : sweepProgress);
      crtStrength = computeCrtStrength();
      gl.uniform1f(uCrtStrengthLoc, crtStrength);
      syncCrtDataset(crtStrength);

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
        const crtBreathing = crtStrength > 0.001 && canRunCrtPostPass();
        const needsNextFrame =
          isHovered ||
          hoverProgress > 0.001 ||
          rippleIntensity > 0.001 ||
          targetRippleIntensity > 0.001 ||
          mouseMoving ||
          (isHovered && boxMoving) ||
          isScrolling ||
          isTransitioning ||
          crtBreathing ||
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
    bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-hero-crt'] });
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
