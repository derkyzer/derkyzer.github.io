document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  const heroLogo = document.getElementById('heroLogo');
  const heroFlourish = document.getElementById('heroFlourish') || document.querySelector('.hero-flourish');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function isReducedMotion() {
    return body.classList.contains('reduce-motion') || reducedMotionQuery.matches;
  }

  function isLowPowerMode() {
    return Boolean(window.KYZER_LOW_POWER) || body.classList.contains('low-power-mode');
  }

  function isHeroEffectsPaused() {
    return isReducedMotion() || isLowPowerMode();
  }

  let isOrbitEggRunning = false;
  let activeExplodeSnapFn = null;
  let activeExplodeCleanupFn = null;
  let syncOrbitDotMotionFn = null;


  // Tactical CMY & Artifact Randomization
  const CMY_PALETTE = ['var(--cyan)', 'var(--magenta)', 'var(--yellow)'];

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randomizeFlourishColors() {
    if (!heroFlourish) return;

    const bracketTL = document.getElementById('flourishBracketTL');
    const bracketBL = document.getElementById('flourishBracketBL');
    const bracketTR = document.getElementById('flourishBracketTR');
    const bracketBR = document.getElementById('flourishBracketBR');
    const diamond = document.getElementById('flourishDiamond');

    // Colors excluding nearest glyph to avoid clustering
    const nonCyan = ['var(--magenta)', 'var(--yellow)'];
    const nonYellow = ['var(--cyan)', 'var(--magenta)'];

    if (bracketTL) bracketTL.setAttribute('stroke', pickRandom(nonCyan));
    if (bracketBL) bracketBL.setAttribute('stroke', pickRandom(nonCyan));
    if (bracketTR) bracketTR.setAttribute('stroke', pickRandom(CMY_PALETTE));
    if (bracketBR) bracketBR.setAttribute('stroke', pickRandom(CMY_PALETTE));
    if (diamond) diamond.setAttribute('stroke', pickRandom(nonYellow));

    // Reticles & moving shapes
    const reticle1 = heroFlourish.querySelector('.reticle-1');
    if (reticle1) {
      const col = pickRandom(nonCyan);
      reticle1.querySelectorAll('line, circle').forEach(el => el.setAttribute('stroke', col));
    }

    const reticle2 = heroFlourish.querySelector('.reticle-2');
    if (reticle2) {
      const col = pickRandom(CMY_PALETTE);
      reticle2.querySelectorAll('line, circle').forEach(el => el.setAttribute('stroke', col));
    }

    const drift1 = heroFlourish.querySelector('.shape-drift-1');
    if (drift1) {
      const col = pickRandom(nonCyan);
      drift1.querySelectorAll('polygon, circle, line').forEach(el => {
        if (el.tagName.toLowerCase() === 'circle') el.setAttribute('fill', col);
        el.setAttribute('stroke', col);
      });
    }

    const drift2 = heroFlourish.querySelector('.shape-drift-2');
    if (drift2) {
      const col = pickRandom(CMY_PALETTE);
      drift2.querySelectorAll('line, rect, polygon').forEach(el => el.setAttribute('stroke', col));
    }

    const drift3 = heroFlourish.querySelector('.shape-drift-3');
    if (drift3) {
      const col = pickRandom(nonCyan);
      drift3.querySelectorAll('circle, line').forEach(el => el.setAttribute('stroke', col));
    }

    const drift4 = heroFlourish.querySelector('.shape-drift-4');
    if (drift4) {
      const col = pickRandom(CMY_PALETTE);
      drift4.querySelectorAll('path, line, rect').forEach(el => el.setAttribute('stroke', col));
    }
  }

  // Initial color randomization
  randomizeFlourishColors();

  // Multi-Mode Hero Glitch Generator (Blink, Chromatic Aberration, Scanline Jitter, Voltage Strobe, Cascade Wave)
  const heroGlyphs = [
    document.getElementById('glyphK'),
    document.getElementById('glyphY'),
    document.getElementById('glyphZ'),
    document.getElementById('glyphSharedE'),
    document.getElementById('glyphSharedR')
  ].filter(Boolean);

  const ALL_GLITCH_CLASSES = [
    'voltage-startup',
    'voltage-blink',
    'glitch-chromatic',
    'glitch-jitter',
    'glitch-strobe',
    'glitch-cascade'
  ];

  function clearGlitchClasses(el) {
    ALL_GLITCH_CLASSES.forEach(cls => el.classList.remove(cls));
  }

  // Clean up initial startup animation class so hover colors trigger immediately
  heroGlyphs.forEach(el => {
    el.addEventListener('animationend', () => {
      clearGlitchClasses(el);
    });
  });
  setTimeout(() => {
    heroGlyphs.forEach(clearGlitchClasses);
  }, 500);

  const GLITCH_VARIANTS = [
    'voltage-blink',
    'glitch-chromatic',
    'glitch-jitter',
    'glitch-strobe',
    'glitch-cascade'
  ];
  let lastGlitchVariant = '';

  function triggerHeroGlitch() {
    if (isHeroEffectsPaused() || isOrbitEggRunning || (heroLogo && heroLogo.classList.contains('is-exploding-3d'))) return;

    const available = GLITCH_VARIANTS.filter(v => v !== lastGlitchVariant);
    const chosen = pickRandom(available) || 'glitch-chromatic';
    lastGlitchVariant = chosen;

    randomizeFlourishColors();

    if (chosen === 'glitch-cascade') {
      heroGlyphs.forEach((el, index) => {
        setTimeout(() => {
          if (isHeroEffectsPaused() || isOrbitEggRunning || (heroLogo && heroLogo.classList.contains('is-exploding-3d'))) return;
          clearGlitchClasses(el);
          void el.offsetWidth;
          el.classList.add('glitch-cascade');
        }, index * 55);
      });
    } else {
      heroGlyphs.forEach(el => {
        clearGlitchClasses(el);
        void el.offsetWidth;
        el.classList.add(chosen);
      });
    }

    if (!isOrbitEggRunning && heroFlourish) {
      heroFlourish.classList.remove('flourish-flicker');
      void heroFlourish.offsetWidth;
      heroFlourish.classList.add('flourish-flicker');
      heroFlourish.classList.add('is-active');

      setTimeout(() => {
        heroFlourish.classList.remove('flourish-flicker');
        const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        if (!hasFinePointer || !heroLogo || !heroLogo.matches(':hover')) {
          heroFlourish.classList.remove('is-active');
        }
      }, 500);
    }
  }

  // Organic glitch timing: triggers every 5.5 to 9.5 seconds, paused under reduced motion
  let heroGlitchTimer = null;

  function stopHeroGlitchTimer() {
    if (heroGlitchTimer !== null) {
      clearTimeout(heroGlitchTimer);
      heroGlitchTimer = null;
    }
  }

  function scheduleNextHeroGlitch() {
    stopHeroGlitchTimer();
    if (isHeroEffectsPaused()) return;

    const nextInterval = Math.floor(Math.random() * 4000) + 5500;
    heroGlitchTimer = setTimeout(() => {
      heroGlitchTimer = null;
      if (!isHeroEffectsPaused() && !isOrbitEggRunning) {
        triggerHeroGlitch();
        scheduleNextHeroGlitch();
      } else if (!isHeroEffectsPaused()) {
        scheduleNextHeroGlitch();
      }
    }, nextInterval);
  }

  function syncHeroMotionState() {
    if (isHeroEffectsPaused()) {
      stopHeroGlitchTimer();
      heroGlyphs.forEach(clearGlitchClasses);
      if (heroFlourish) heroFlourish.classList.remove('flourish-flicker');
      if (typeof activeExplodeCleanupFn === 'function') {
        activeExplodeCleanupFn();
      }
    } else if (heroGlitchTimer === null) {
      scheduleNextHeroGlitch();
    }
    if (typeof syncOrbitDotMotionFn === 'function') {
      syncOrbitDotMotionFn();
    }
  }

  syncHeroMotionState();

  const a11yReduceMotionCheckbox = document.getElementById('a11yReduceMotion');
  if (a11yReduceMotionCheckbox) {
    a11yReduceMotionCheckbox.addEventListener('change', syncHeroMotionState);
  }
  const a11yLowPowerCheckbox = document.getElementById('a11yLowPower');
  if (a11yLowPowerCheckbox) {
    a11yLowPowerCheckbox.addEventListener('change', syncHeroMotionState);
  }
  window.addEventListener('reducemotionchange', syncHeroMotionState);
  window.addEventListener('lowpowerchange', syncHeroMotionState);
  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', syncHeroMotionState);
  } else if (typeof reducedMotionQuery.addListener === 'function') {
    reducedMotionQuery.addListener(syncHeroMotionState);
  }

  // After 3.2 seconds, hero flourish artifacts fade down to 15% opacity
  setTimeout(() => {
    if (heroFlourish) {
      heroFlourish.classList.add('is-dimmed');
    }
  }, 3200);

  // Return to full opacity on mouseover (desktop fine-pointer only), fade down on mouseleave
  const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (hasFinePointer && heroLogo && heroFlourish) {
    heroLogo.addEventListener('mouseenter', () => {
      if (isOrbitEggRunning || heroLogo.classList.contains('is-exploding-3d')) return;
      heroFlourish.classList.add('is-active');
    });
    heroLogo.addEventListener('mouseleave', () => {
      if (isOrbitEggRunning || heroLogo.classList.contains('is-exploding-3d')) return;
      heroFlourish.classList.remove('is-active');
    });
  }

  // Dynamic Size and Shape Adjustments for Hero Framing / Flourishes (Desktop vs Mobile)
  function updateFlourishGeometry() {
    if (!heroFlourish) return;
    const isMobile = window.innerWidth <= 680;

    const bracketTL = document.getElementById('flourishBracketTL');
    const bracketBL = document.getElementById('flourishBracketBL');
    const bracketTR = document.getElementById('flourishBracketTR');
    const bracketBR = document.getElementById('flourishBracketBR');
    const vernier = document.getElementById('flourishVernier');
    const edaText = document.getElementById('flourishEdaText');

    if (isMobile) {
      heroFlourish.classList.add('is-mobile-flourish');
      heroFlourish.classList.remove('is-desktop-flourish');

      const bL = 136;
      const bR = 464;
      const bT = 10;
      const bB = 108;
      const armX = 12;
      const armY = 28;

      if (bracketTL) bracketTL.setAttribute('d', `M ${bL} ${bT + armY} L ${bL} ${bT} L ${bL + armX} ${bT}`);
      if (bracketBL) bracketBL.setAttribute('d', `M ${bL} ${bB - armY} L ${bL} ${bB} L ${bL + armX} ${bB}`);
      if (bracketTR) bracketTR.setAttribute('d', `M ${bR - armX} ${bT} L ${bR} ${bT} L ${bR} ${bT + armY}`);
      if (bracketBR) bracketBR.setAttribute('d', `M ${bR - armX} ${bB} L ${bR} ${bB} L ${bR} ${bB - armY}`);

      if (vernier) vernier.setAttribute('d', 'M 186 110 L 254 110 M 186 110 L 186 105 M 203 110 L 203 106 M 220 110 L 220 105 M 237 110 L 237 106 M 254 110 L 254 105');
      if (edaText) { edaText.setAttribute('x', '356'); edaText.setAttribute('y', '109'); }
    } else {
      heroFlourish.classList.add('is-desktop-flourish');
      heroFlourish.classList.remove('is-mobile-flourish');

      const bL = 124;
      const bR = 476;
      const bT = 14;
      const bB = 104;
      const armX = 10;
      const armY = 24;

      if (bracketTL) bracketTL.setAttribute('d', `M ${bL} ${bT + armY} L ${bL} ${bT} L ${bL + armX} ${bT}`);
      if (bracketBL) bracketBL.setAttribute('d', `M ${bL} ${bB - armY} L ${bL} ${bB} L ${bL + armX} ${bB}`);
      if (bracketTR) bracketTR.setAttribute('d', `M ${bR - armX} ${bT} L ${bR} ${bT} L ${bR} ${bT + armY}`);
      if (bracketBR) bracketBR.setAttribute('d', `M ${bR - armX} ${bB} L ${bR} ${bB} L ${bR} ${bB - armY}`);

      if (vernier) vernier.setAttribute('d', 'M 168 108 L 248 108 M 168 108 L 168 103 M 184 108 L 184 104 M 200 108 L 200 103 M 216 108 L 216 104 M 232 108 L 232 103 M 248 108 L 248 104');
      if (edaText) { edaText.setAttribute('x', '372'); edaText.setAttribute('y', '107'); }
    }
  }


  // Hero Logo Scroll Morphing Animation ("KYZER" -> "KYZER WEBER" shared ER)
  // Scroll state (body.scrolled) and #backToTop visibility are owned by core.js.
  const glyphW = document.getElementById('glyphW');
  const glyphE = document.getElementById('glyphE');
  const glyphB = document.getElementById('glyphB');
  const scrollCue = document.getElementById('scrollCue');
  const heroCueStack = document.getElementById('heroCueStack');
  const scopeTrigger = document.getElementById('scopeTrigger');
  const scopeDrawer = document.getElementById('scopeDrawer');
  const scopeCloseBtn = document.getElementById('scopeCloseBtn');

  const PEEK_OFFSET = 36;

  const heroSectionEl = document.querySelector('.hero-section');
  const snapAnchorEl = scopeDrawer || heroSectionEl;
  let cachedSnapPoint = null;
  let stableViewportHeight = window.innerHeight;
  let lastViewportWidth = window.innerWidth;

  function updateStableViewportHeight(force = false) {
    const nextWidth = window.innerWidth;
    const nextHeight = window.innerHeight;
    const widthChanged = Math.abs(nextWidth - lastViewportWidth) > 10;
    const heightJumped = Math.abs(nextHeight - stableViewportHeight) > 140;

    if (force || widthChanged || heightJumped) {
      stableViewportHeight = nextHeight;
      lastViewportWidth = nextWidth;
      return true;
    }
    return false;
  }

  function measureHeroLayout() {
    cachedSnapPoint = snapAnchorEl
      ? Math.max(40, snapAnchorEl.offsetTop - 70)
      : Math.max(40, stableViewportHeight - PEEK_OFFSET);

    const cueTarget = heroCueStack || scrollCue;
    if (cueTarget && !body.classList.contains('subpage') && heroLogo) {
      const heroRect = heroLogo.getBoundingClientRect();
      const contentTop = snapAnchorEl ? snapAnchorEl.getBoundingClientRect().top : stableViewportHeight - PEEK_OFFSET;
      const cueHeight = cueTarget.offsetHeight || 54;
      const availableGap = Math.max(0, contentTop - heroRect.bottom - cueHeight);
      const isNarrow = (window.innerWidth || 1280) <= 680;
      const maxCohesiveGap = isNarrow ? 28 : 34;
      const desiredGap = Math.round(Math.min(maxCohesiveGap, Math.max(14, availableGap * 0.22)));
      const minTop = Math.round(heroRect.bottom + 8);
      const maxTop = Math.round(contentTop - cueHeight - 14);
      const targetTop = Math.round(heroRect.bottom + desiredGap);
      const cueTop = maxTop >= minTop
        ? Math.max(minTop, Math.min(maxTop, targetTop))
        : Math.max(minTop, targetTop);
      cueTarget.style.top = cueTop + 'px';
    }
  }

  function getTargetSnapPoint() {
    if (cachedSnapPoint === null) {
      cachedSnapPoint = snapAnchorEl
        ? Math.max(40, snapAnchorEl.offsetTop - 70)
        : Math.max(40, stableViewportHeight - PEEK_OFFSET);
    }
    return cachedSnapPoint;
  }

  // Tightened viewBox ("100 0 400 120") centered strictly on Z/orbit epicenter (300, 60).
  // Fixed layout box matches full resting width so startScale === 1 (zero bitmap upscaling).
  const HERO_VB_W = 400;
  const HERO_VB_H = 120;
  let heroLogoBaseWidth = 742;
  let heroLogoBaseHeight = 223;
  let currentHeroCenterX = (window.innerWidth || 1280) * 0.5;
  let currentHeroCenterY = Math.max(65, ((window.innerHeight || 800) - PEEK_OFFSET) * 0.5 - 16);
  let currentHeroScale = 1;
  let syncOrbit3DGeometryFn = null;

  function applyHeroLogoBox() {
    if (!heroLogo) return;
    const vw = window.innerWidth || 1280;
    const availableHeroHeight = Math.max(200, stableViewportHeight - PEEK_OFFSET);
    const widthTarget = Math.min(vw * 0.92, Math.max(340, Math.min(1680, vw * 0.64)));
    const maxWidthByHeight = Math.max(340, availableHeroHeight * 0.48 * (HERO_VB_W / HERO_VB_H));
    heroLogoBaseWidth = Math.round(Math.min(widthTarget, maxWidthByHeight));
    heroLogoBaseHeight = Math.round(heroLogoBaseWidth * (HERO_VB_H / HERO_VB_W));
    // Horizontal centering is owned by left:0; right:0; margin-inline:auto so transform never shifts it
    heroLogo.style.position = 'fixed';
    heroLogo.style.left = '0';
    heroLogo.style.right = '0';
    heroLogo.style.marginInline = 'auto';
    heroLogo.style.top = '0px';
    heroLogo.style.width = `${heroLogoBaseWidth}px`;
    heroLogo.style.height = `${heroLogoBaseHeight}px`;
  }

  let currentWeberScrollOpacity = 1;

  function updateHero() {
    if (!heroLogo) return;

    const sy = window.scrollY;
    const snapPoint = getTargetSnapPoint();
    const maxScroll = Math.max(100, snapPoint);
    const t = Math.min(Math.max(sy / maxScroll, 0), 1);

    const reduced = isReducedMotion();

    // Option 1 header dock progress: 0 at top, ramps smoothly to 1 as hero docks
    const headerDock = reduced
      ? (sy > 15 ? 1 : 0)
      : Math.min(1, Math.max(0, (t - 0.12) / 0.45));
    const docEl = document.documentElement;
    docEl.style.setProperty('--header-dock', headerDock.toFixed(3));

    const availableHeroHeight = Math.max(200, stableViewportHeight - PEEK_OFFSET);
    const startY = Math.max(65, (availableHeroHeight / 2) - 16);
    const endY = 60 / 2;

    // Resting transform stays at exact scale(1) for razor-sharp SVG rasterization;
    // docked header width scales proportionally for tightened 400-unit viewBox (was 220/140/0.36 at 600).
    const startScale = 1;
    const targetEndWidth = Math.min(147, Math.max(94, window.innerWidth * 0.24));
    const endScale = targetEndWidth / heroLogoBaseWidth;

    const effT = reduced ? (sy > 15 ? 1 : 0) : t;
    const currentY = startY + (endY - startY) * effT;
    const scale = startScale + (endScale - startScale) * effT;
    const offsetY = currentY - (heroLogoBaseHeight / 2);

    currentHeroCenterX = (window.innerWidth || 1280) * 0.5;
    currentHeroCenterY = currentY;
    currentHeroScale = scale;

    // Compositor-only transform (zero top/width/height/font-size animation; horizontal centering is CSS-owned)
    const scaleStr = Math.abs(scale - 1) < 1e-6 ? '1' : scale.toFixed(4);
    heroLogo.style.transform = `translate3d(0, ${offsetY.toFixed(2)}px, 0) scale(${scaleStr})`;

    if (typeof syncOrbit3DGeometryFn === 'function') {
      syncOrbit3DGeometryFn();
    }

    // Reversed W E B visibility: visible when hero is expanded, fades before entering top bar
    if (glyphW && glyphE && glyphB) {
      const weberFade = Math.max(0, Math.min(1, 1 - (effT / 0.55)));
      currentWeberScrollOpacity = weberFade;
      if (!isOrbitEggRunning) {
        const opacityStr = weberFade.toFixed(2);
        glyphW.style.opacity = opacityStr;
        glyphE.style.opacity = opacityStr;
        glyphB.style.opacity = opacityStr;
      }
    }
  }

  let heroRafId = null;
  function scheduleHeroUpdate(remeasure = false) {
    if (remeasure) {
      cachedSnapPoint = null;
    }
    if (heroRafId !== null) return;
    heroRafId = requestAnimationFrame(() => {
      heroRafId = null;
      updateHero();
      if (remeasure || window.scrollY <= 15) {
        measureHeroLayout();
      }
    });
  }

  updateFlourishGeometry();
  applyHeroLogoBox();
  updateHero();
  measureHeroLayout();

  window.addEventListener('scroll', () => scheduleHeroUpdate(false), { passive: true });
  window.addEventListener('resize', () => {
    const geometryChanged = updateStableViewportHeight(false);
    updateFlourishGeometry();
    applyHeroLogoBox();
    if (geometryChanged) {
      scheduleHeroUpdate(true);
    } else {
      scheduleHeroUpdate(false);
    }
  }, { passive: true });
  window.addEventListener('orientationchange', () => {
    updateStableViewportHeight(true);
    updateFlourishGeometry();
    applyHeroLogoBox();
    scheduleHeroUpdate(true);
  }, { passive: true });
  window.addEventListener('load', () => {
    updateStableViewportHeight(false);
    applyHeroLogoBox();
    scheduleHeroUpdate(true);
  }, { passive: true });
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(() => {
      updateStableViewportHeight(false);
      applyHeroLogoBox();
      scheduleHeroUpdate(true);
    });
  }
  if (typeof ResizeObserver !== 'undefined') {
    const heroLayoutObserver = new ResizeObserver(() => {
      scheduleHeroUpdate(true);
    });
    if (snapAnchorEl) heroLayoutObserver.observe(snapAnchorEl);
  }

  // ==========================================================================
  // Task A: Orbiting Yellow Z-Dot Click -> Hero-Scoped 3D Exploded-View Burst
  // Preset #1 (default): True 3D exploded-view of hero frame & layers only.
  // Preset #2: 2D letter scatter strictly targeting #heroLogo glyphs only.
  // ==========================================================================

  function runOrbitAccentPulse() {
    if (!heroLogo) return 0;
    heroLogo.classList.remove('is-orbit-pulse');
    void heroLogo.offsetWidth;
    heroLogo.classList.add('is-orbit-pulse');
    setTimeout(() => {
      heroLogo.classList.remove('is-orbit-pulse');
    }, 480);
    return 480;
  }

  // Preset #1 (Default): Aggressive 3-phase rAF 3D exploded-view:
  // - Phase 1: 1650ms easeOutQuint aggressive launch into wide separation
  // - Phase 2: 1400ms climax float with live mouse parallax (click dot to snap shut early!)
  // - Phase 3: 125ms easeInQuart hard magnetic snap-back (transition: none !important)
  // Scoped strictly to #heroLogo (KYZER/WEBER + #glyphWebE2, pinned Z-halo, #heroFlourish
  // drafting pictograms) and #heroSection Z-stack. Background/ambient physics shapes
  // (.cmyk-shape, .hero-shapes, .floating-geometry) are strictly excluded.

  function runExplodedView3D() {
    if (isHeroEffectsPaused()) {
      const pulseMs = runOrbitAccentPulse();
      setTimeout(() => {
        isOrbitEggRunning = false;
      }, pulseMs || 480);
      return pulseMs;
    }

    const heroStage = document.getElementById('heroStage3d');
    const heroSection = document.getElementById('heroSection') || document.querySelector('.hero-section');
    if (!heroSection) {
      const pulseMs = runOrbitAccentPulse();
      setTimeout(() => {
        isOrbitEggRunning = false;
      }, pulseMs || 480);
      return pulseMs;
    }

    const EXPLODE_MS = 1650; // Phase 1: easeOutQuint aggressive explode
    const HOLD_MS = 1400;    // Phase 2: extended climax hold with live mouse parallax
    const SNAP_MS = 125;     // Phase 3: easeInQuart ultra-snappy magnetic lock
    const TOTAL_MS = EXPLODE_MS + HOLD_MS + SNAP_MS;

    const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
    const easeInQuart = (t) => Math.pow(t, 4);

    // Responsive scale so narrow mobile viewports never clip horizontally
    const vpScale = Math.max(0.42, Math.min(1.0, (window.innerWidth || 1280) / 1100));
    const rand = (min, max) => min + Math.random() * (max - min);

    const glyphK = document.getElementById('glyphK');
    const glyphY = document.getElementById('glyphY');
    const glyphZ = document.getElementById('glyphZ');
    const glyphSharedE = document.getElementById('glyphSharedE');
    const glyphSharedR = document.getElementById('glyphSharedR');
    const glyphWebE2 = document.getElementById('glyphWebE2');

    // Mirrored 4-column layout with R bridging the right midpoint (exact match to shared-R concept):
    // Top 4 letters (K, Y, Z, E) sit at -142°, -112°, -82°, -52°;
    // Bottom 4 letters (W, E1, B, E2) mirror directly underneath at +142°, +112°, +82°, +52°;
    // Shared R sits on the right horizontal axis (0°), vertically midway between both rows.
    const ORBIT_RING_CX = 300;
    const ORBIT_RING_CY = 40;
    const GLYPH_BASE_Y = 41; // baseline y=70 minus half cap-height (~29 SVG units for 82px mono)
    const degToRad = (d) => (d * Math.PI) / 180;

    const letterSpecs = [
      // Upper arc: 4-letter row (K, Y, Z, E) with forced CMY split
      {
        el: glyphK, plane: 'front',
        baseX: 164, baseY: GLYPH_BASE_Y, angleRad: degToRad(-142),
        px: 6, py: 4,
        splitA: [-1, 'var(--cyan)'], splitB: [1, 'var(--magenta)']
      },
      {
        el: glyphY, plane: 'front',
        baseX: 232, baseY: GLYPH_BASE_Y, angleRad: degToRad(-112),
        px: 7, py: 4,
        splitA: [1, 'var(--magenta)'], splitB: [-1, 'var(--cyan)']
      },
      {
        el: glyphZ, plane: 'front',
        baseX: 300, baseY: GLYPH_BASE_Y, angleRad: degToRad(-82),
        px: 7, py: 5,
        splitA: [-1, 'var(--yellow)'], splitB: [1, 'var(--cyan)']
      },
      {
        el: glyphSharedE, plane: 'front',
        baseX: 368, baseY: GLYPH_BASE_Y, angleRad: degToRad(-52),
        px: 7, py: 4,
        splitA: [1, 'var(--magenta)'], splitB: [-1, 'var(--cyan)']
      },
      // Shared R on the right midpoint bridging KYZE and WEBE
      {
        el: glyphSharedR, plane: 'pivot',
        baseX: 436, baseY: GLYPH_BASE_Y, angleRad: degToRad(0),
        px: 6, py: 4,
        splitA: [-1, 'var(--cyan)'], splitB: [1, 'var(--yellow)']
      },
      // Lower arc: 4-letter row (W, E1, B, E2) mirrored directly underneath K, Y, Z, E
      {
        el: glyphWebE2, plane: 'back',
        baseX: 368, baseY: GLYPH_BASE_Y, angleRad: degToRad(52),
        px: -6, py: -4,
        isForkedE: true
      },
      {
        el: glyphB, plane: 'back',
        baseX: 300, baseY: GLYPH_BASE_Y, angleRad: degToRad(82),
        px: -7, py: -4
      },
      {
        el: glyphE, plane: 'back',
        baseX: 232, baseY: GLYPH_BASE_Y, angleRad: degToRad(112),
        px: -7, py: -4
      },
      {
        el: glyphW, plane: 'back',
        baseX: 164, baseY: GLYPH_BASE_Y, angleRad: degToRad(142),
        px: -6, py: -4
      }
    ].filter(s => s.el);

    // Live SVG-unit -> CSS-px conversion and dynamic Z-halo epicenter from resting 3D ring / #heroLogo geometry
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const logoRect = heroLogo ? heroLogo.getBoundingClientRect() : null;
    const svgUnitToPx = (logoRect && logoRect.width > 0)
      ? (logoRect.width / HERO_VB_W)
      : (heroLogoBaseWidth / HERO_VB_W);

    let epicenterX = logoRect ? (logoRect.left + logoRect.width * 0.5) : currentHeroCenterX;
    let epicenterY = logoRect ? (logoRect.top + logoRect.height * 0.5) : currentHeroCenterY;
    if (orbit3DController && typeof orbit3DController.getEpicenter === 'function') {
      const ep = orbit3DController.getEpicenter();
      if (Number.isFinite(ep.cx) && Number.isFinite(ep.cy)) {
        epicenterX = ep.cx;
        epicenterY = ep.cy;
      }
    } else if (glyphZ) {
      const zr = glyphZ.getBoundingClientRect();
      if (zr.width > 0 && zr.height > 0) {
        epicenterX = zr.left + zr.width * 0.5;
        epicenterY = zr.top + zr.height * 0.5;
      }
    }

    // Measure top-right floating header pills so blasted picticons never collide with them or clip viewport
    let pillClearBottomPx = 56;
    ['searchToggle', 'a11yToggle', 'trayToggle'].forEach(id => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        pillClearBottomPx = Math.max(pillClearBottomPx, r.bottom);
      }
    });
    const edgePadPx = vw <= 480 ? 12 : 20;
    const safeLeftPx = edgePadPx;
    const safeRightPx = vw - edgePadPx;
    const safeTopPx = Math.ceil(pillClearBottomPx + 18);
    const safeBottomPx = vh - 20;

    // Wide horizontal ellipse radii (rx > ry) around the Z-halo: generous symmetric letter spacing,
    // stays cleanly inside viewport bounds & clears SIGNAL SCOPE below across 1280px–2560px monitors.
    const safeUnitToPx = Math.max(0.5, svgUnitToPx);
    const glyphHalfHPx = 29 * safeUnitToPx;
    const glyphHalfWPx = 26 * safeUnitToPx;
    const cueEl = document.getElementById('heroCueStack');
    const prevCueTranslate = cueEl ? cueEl.style.translate : '';
    const prevCueTransition = cueEl ? cueEl.style.transition : '';
    const prevCueOpacity = cueEl ? cueEl.style.opacity : '';
    const cueMaxDropPx = cueEl
      ? Math.max(0, Math.min(96, Math.round((safeBottomPx - 44) - cueEl.getBoundingClientRect().bottom)))
      : 0;
    const maxEllipseVertPx = Math.max(
      48,
      Math.min(epicenterY - safeTopPx, safeBottomPx - epicenterY) - glyphHalfHPx - 10
    );
    const maxEllipseHorizPx = Math.max(
      110,
      Math.min(epicenterX - safeLeftPx, safeRightPx - epicenterX) - glyphHalfWPx - 24
    );
    const targetRxSvg = vw <= 480 ? 150 : 170;
    const targetRySvg = vw <= 480 ? 58 : 60;
    const orbitRxSvg = Math.max(122, Math.min(targetRxSvg, maxEllipseHorizPx / safeUnitToPx));
    const orbitRySvg = Math.max(54, Math.min(targetRySvg, maxEllipseVertPx / safeUnitToPx));

    // Compute exact downward cue-stack clearance so lower WEBER letters never collide with SIGNAL SCOPE
    let cueClearDropPx = 0;
    if (cueEl) {
      const lowestGlyphBottomPx = epicenterY + (orbitRySvg * Math.sin(degToRad(82)) + 30) * safeUnitToPx;
      const cueTopRestPx = cueEl.getBoundingClientRect().top;
      const neededDrop = Math.max(0, Math.ceil((lowestGlyphBottomPx + 18) - cueTopRestPx));
      cueClearDropPx = Math.min(cueMaxDropPx, neededDrop);
      if (cueClearDropPx > 0) {
        cueEl.style.transition = 'none';
      }
    }

    // Scale blast/parallax amplitudes by currentHeroScale so the exploded layout keeps
    // identical proportions relative to #heroLogo at every scroll position.
    const logoScale = Math.max(0.1, currentHeroScale || 1);
    const invUnitToPx = 1 / Math.max(0.1, svgUnitToPx);

    // Parallax amplitudes in CSS px (converted to SVG units for consistent motion at any scroll scale)
    const bracketParallaxPxX = Math.round(18 * vpScale * logoScale);
    const bracketParallaxPxY = Math.round(11 * vpScale * logoScale);
    const outerParallaxPxX = Math.round(22 * vpScale * logoScale);
    const outerParallaxPxY = Math.round(14 * vpScale * logoScale);
    const bracketParallaxSvgX = bracketParallaxPxX * invUnitToPx;
    const bracketParallaxSvgY = bracketParallaxPxY * invUnitToPx;
    const outerParallaxSvgX = outerParallaxPxX * invUnitToPx;
    const outerParallaxSvgY = outerParallaxPxY * invUnitToPx;

    // Clamp a desired CSS-px radial blast against a resting screen-space rect and safe viewport bounds
    function clampBlastPxToSvg(rect, desiredDxPx, desiredDyPx, reserveX, reserveY) {
      let dxPx = desiredDxPx * logoScale;
      let dyPx = desiredDyPx * logoScale;
      if (rect && (rect.width > 0 || rect.height > 0)) {
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        if (dxPx !== 0 && Math.abs(cx - epicenterX) > 4) {
          dxPx = Math.abs(dxPx) * Math.sign(cx - epicenterX);
        }
        if (dyPx !== 0 && Math.abs(cy - epicenterY) > 4) {
          dyPx = Math.abs(dyPx) * Math.sign(cy - epicenterY);
        }
        const minDx = Math.min(0, (safeLeftPx + reserveX) - rect.left);
        const maxDx = Math.max(0, (safeRightPx - reserveX) - rect.right);
        const minDy = Math.min(0, (safeTopPx + reserveY) - rect.top);
        const maxDy = Math.max(0, (safeBottomPx - reserveY) - rect.bottom);
        dxPx = Math.max(minDx, Math.min(maxDx, dxPx));
        dyPx = Math.max(minDy, Math.min(maxDy, dyPx));
      }
      return {
        bx: dxPx * invUnitToPx,
        by: dyPx * invUnitToPx
      };
    }

    // Compute a true radial outward blast from the centered Z-halo epicenter (epicenterX, epicenterY),
    // ensuring small picticons clear the exploded KYZER/WEBER letter footprint cleanly.
    function computeRadialBlastToSvg(rect, radialDistPx, jitterPx, reserveX, reserveY, fallbackAngleRad = 0) {
      let ux = Math.cos(fallbackAngleRad);
      let uy = Math.sin(fallbackAngleRad);
      if (rect && (rect.width > 0 || rect.height > 0)) {
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const vx = cx - epicenterX;
        const vy = cy - epicenterY;
        const len = Math.hypot(vx, vy);
        if (len > 4) {
          ux = vx / len;
          uy = vy / len;
        }
      }
      const dist = (radialDistPx + rand(-jitterPx, jitterPx)) * vpScale * logoScale;
      // Preserve outward radial trajectory while clamping safely inside viewport & below header pills
      let dxPx = ux * dist;
      let dyPx = uy * dist;
      if (rect && (rect.width > 0 || rect.height > 0)) {
        const minDx = Math.min(0, (safeLeftPx + reserveX) - rect.left);
        const maxDx = Math.max(0, (safeRightPx - reserveX) - rect.right);
        const minDy = Math.min(0, (safeTopPx + reserveY) - rect.top);
        const maxDy = Math.max(0, (safeBottomPx - reserveY) - rect.bottom);
        dxPx = Math.max(minDx, Math.min(maxDx, dxPx));
        dyPx = Math.max(minDy, Math.min(maxDy, dyPx));
      }
      return {
        bx: dxPx * invUnitToPx,
        by: dyPx * invUnitToPx
      };
    }

    function getUnionRect(elements) {
      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      elements.forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          minL = Math.min(minL, r.left);
          minT = Math.min(minT, r.top);
          maxR = Math.max(maxR, r.right);
          maxB = Math.max(maxB, r.bottom);
        }
      });
      if (!Number.isFinite(minL)) return null;
      return { left: minL, top: minT, right: maxR, bottom: maxB, width: maxR - minL, height: maxB - minT };
    }

    // Track every handled direct child of #heroFlourish so zero picticons/markers can ever be skipped
    const handledFlourishNodes = new Set();

    // Wide radial blueprint cloud strictly scoped to #heroFlourish framing/drafting pictograms.
    // Outer corner brackets preserve their exact current blast radius.
    const bracketVectors = [
      { sel: '#flourishBracketTL', dx: -115, dy: -85 },
      { sel: '#flourishBracketBL', dx: -120, dy: 90 },
      { sel: '#flourishBracketTR', dx: 118, dy: -82 },
      { sel: '#flourishBracketBR', dx: 122, dy: 88 }
    ].map(v => {
      const el = heroFlourish ? heroFlourish.querySelector(v.sel) : null;
      if (!el) return null;
      handledFlourishNodes.add(el);
      const clamped = clampBlastPxToSvg(
        el.getBoundingClientRect(),
        (v.dx + rand(-16, 16)) * vpScale,
        (v.dy + rand(-12, 12)) * vpScale,
        bracketParallaxPxX + 6,
        bracketParallaxPxY + 6
      );
      return { el, bx: clamped.bx, by: clamped.by, useSvgTransform: false };
    }).filter(Boolean);

    // Static outer drafting labels/scales (driven via standalone CSS `translate`)
    const outerVectors = [
      { sel: '#flourishVernier', dx: -155, dy: 135, driftPad: 4 },
      { sel: '#flourishEdaText', dx: 165, dy: 135, driftPad: 4 }
    ].map(v => {
      const el = heroFlourish ? heroFlourish.querySelector(v.sel) : null;
      if (!el) return null;
      handledFlourishNodes.add(el);
      const clamped = clampBlastPxToSvg(
        el.getBoundingClientRect(),
        (v.dx + rand(-18, 18)) * vpScale,
        (v.dy + rand(-14, 14)) * vpScale,
        outerParallaxPxX + v.driftPad,
        outerParallaxPxY + v.driftPad
      );
      return { el, bx: clamped.bx, by: clamped.by, useSvgTransform: false };
    }).filter(Boolean);

    // Animated small #heroFlourish picticons (reticles, diamond, shape-drift-1..4):
    // Driven via SVG `transform="translate(tx ty)"` on their dedicated outer `.flourish-blast-wrap` <g>
    // so Chromium composited CSS `@keyframes transform` animations on the inner elements never swallow
    // standalone `style.translate`, while keeping all inner rotations, floats, and pulses untouched!
    const animatedPicticonSpecs = [
      { id: 'reticle-1', radialPx: 195, jitter: 16, pad: 12, angle: -2.55 },
      { id: 'reticle-2', radialPx: 195, jitter: 16, pad: 12, angle: -0.55 },
      { id: 'diamond', radialPx: 205, jitter: 14, pad: 8, angle: -0.78, minUpPx: 118 },
      { id: 'drift-1', radialPx: 190, jitter: 16, pad: 16, angle: -2.85 },
      { id: 'drift-2', radialPx: 192, jitter: 16, pad: 16, angle: -0.32 },
      { id: 'drift-3', radialPx: 188, jitter: 16, pad: 14, angle: 2.52 },
      { id: 'drift-4', radialPx: 188, jitter: 16, pad: 14, angle: 0.56 }
    ];
    animatedPicticonSpecs.forEach(spec => {
      const wrap = heroFlourish ? heroFlourish.querySelector(`.flourish-blast-wrap[data-blast-id="${spec.id}"]`) : null;
      if (!wrap) return;
      handledFlourishNodes.add(wrap);
      const inner = wrap.firstElementChild || wrap;
      const innerRect = inner.getBoundingClientRect();
      const radial = computeRadialBlastToSvg(
        innerRect,
        spec.radialPx,
        spec.jitter,
        outerParallaxPxX + spec.pad,
        outerParallaxPxY + spec.pad,
        spec.angle
      );
      if (spec.minUpPx && innerRect && innerRect.height > 0) {
        const minUpSvg = Math.min(
          spec.minUpPx * vpScale,
          Math.max(0, innerRect.top - (safeTopPx + outerParallaxPxY + spec.pad))
        ) / Math.max(0.5, svgUnitToPx);
        radial.by = Math.min(radial.by, -minUpSvg);
      }
      outerVectors.push({ el: wrap, bx: radial.bx, by: radial.by, useSvgTransform: true });
    });

    // Explode each pictogram inside .tactical-grey-accents along its true radial outward direction
    // (top crosshair, REF.01, 3 segment pips, TL/BR diagonal chamfer ticks, bottom center fiducial)
    const greyAccentsGroup = heroFlourish ? heroFlourish.querySelector('.tactical-grey-accents') : null;
    if (greyAccentsGroup) {
      handledFlourishNodes.add(greyAccentsGroup);
      const greyClusterSpecs = {
        topCrosshair: { dx: 0 + rand(-18, 18), dy: -145 + rand(-14, 14), els: [] },
        refLabel: { dx: -168 + rand(-18, 18), dy: -124 + rand(-14, 14), els: [] },
        segmentPips: { dx: 102 + rand(-16, 16), dy: -136 + rand(-14, 14), els: [] },
        tickTL: { dx: -175 + rand(-16, 16), dy: -82 + rand(-12, 12), els: [] },
        tickBR: { dx: 178 + rand(-16, 16), dy: 88 + rand(-12, 12), els: [] },
        bottomFiducial: { dx: 0 + rand(-18, 18), dy: 148 + rand(-14, 14), els: [] }
      };
      Array.from(greyAccentsGroup.children).forEach(child => {
        const tag = child.tagName.toLowerCase();
        if (tag === 'text') {
          greyClusterSpecs.refLabel.els.push(child);
        } else if (tag === 'rect') {
          greyClusterSpecs.segmentPips.els.push(child);
        } else {
          const yCoord = parseFloat(child.getAttribute('cy') || child.getAttribute('y1') || '0');
          const xCoord = parseFloat(child.getAttribute('cx') || child.getAttribute('x1') || '300');
          if (yCoord >= 95) {
            greyClusterSpecs.bottomFiducial.els.push(child);
          } else if (yCoord <= 22) {
            greyClusterSpecs.topCrosshair.els.push(child);
          } else if (xCoord < 300) {
            greyClusterSpecs.tickTL.els.push(child);
          } else {
            greyClusterSpecs.tickBR.els.push(child);
          }
        }
      });
      Object.values(greyClusterSpecs).forEach(cluster => {
        if (cluster.els.length === 0) return;
        const clamped = clampBlastPxToSvg(
          getUnionRect(cluster.els),
          cluster.dx * vpScale,
          cluster.dy * vpScale,
          outerParallaxPxX + 6,
          outerParallaxPxY + 6
        );
        cluster.els.forEach(el => {
          outerVectors.push({ el, bx: clamped.bx, by: clamped.by, useSvgTransform: false });
        });
      });
    }

    // Catch-all safety pass: ensure ANY future/unlisted direct child of #heroFlourish also blasts radially outward
    if (heroFlourish) {
      Array.from(heroFlourish.children).forEach(child => {
        if (handledFlourishNodes.has(child)) return;
        handledFlourishNodes.add(child);
        const radial = computeRadialBlastToSvg(
          child.getBoundingClientRect(),
          165,
          16,
          outerParallaxPxX + 10,
          outerParallaxPxY + 10,
          0
        );
        outerVectors.push({
          el: child,
          bx: radial.bx,
          by: radial.by,
          useSvgTransform: child.classList.contains('flourish-blast-wrap')
        });
      });
    }

    // Save prior attributes for exact zero-drift cleanup
    const prevSectionTransform = heroSection.style.transform;
    const prevSectionTransition = heroSection.style.transition;
    const prevSvgAttrStates = letterSpecs.map(s => ({
      el: s.el,
      transform: s.el.getAttribute('transform')
    }));
    const prevTranslateStates = [...bracketVectors, ...outerVectors].map(s => ({
      el: s.el,
      useSvgTransform: Boolean(s.useSvgTransform),
      transform: s.el.getAttribute('transform'),
      translate: s.el.style.translate,
      transition: s.el.style.transition
    }));
    prevTranslateStates.forEach(st => {
      st.el.style.transition = 'none';
    });
    if (orbit3DController && typeof orbit3DController.lockEpicenter === 'function') {
      orbit3DController.lockEpicenter(epicenterX, epicenterY);
    }

    // Reveal forked duplicate E right behind primary E at t = 0 and lock burst opacity to 1
    if (glyphWebE2) {
      glyphWebE2.style.display = 'inline';
      glyphWebE2.setAttribute('opacity', '1');
    }
    if (glyphW) glyphW.style.opacity = '1';
    if (glyphE) glyphE.style.opacity = '1';
    if (glyphB) glyphB.style.opacity = '1';
    if (heroFlourish) {
      heroFlourish.style.setProperty('--explode-flourish-opacity', '1');
      heroFlourish.style.opacity = '1';
    }

    if (heroLogo) {
      heroLogo.classList.add('is-exploding-3d');
      heroGlyphs.forEach(clearGlitchClasses);
    }
    if (heroStage) heroStage.classList.add('is-exploding-3d');
    // Clear any active flat 2D WebGL SDF card-hover border on #heroSection before tilting in 3D
    // so grid-shader.js never paints a flat outer rainbow box behind the tilted card assembly.
    try {
      const OutCtor = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
      heroSection.dispatchEvent(new OutCtor(typeof PointerEvent === 'function' ? 'pointerout' : 'mouseout', {
        bubbles: true,
        relatedTarget: document.body
      }));
    } catch (e) {
      // Ignore synthetic event construction issues
    }
    heroSection.classList.add('is-exploding-3d', 'is-exploded');
    heroSection.classList.remove('is-returning');
    heroSection.style.transition = 'none';

    function getFlourishBaseOpacity() {
      if (document.body.classList.contains('scrolled')) return 0.0;
      if (heroFlourish && heroFlourish.classList.contains('is-dimmed') && !heroFlourish.classList.contains('is-active')) {
        return document.body.classList.contains('dark-mode') ? 0.46 : 0.54;
      }
      return 0.94;
    }

    let impulseTimer = null;
    if (heroLogo) {
      heroLogo.classList.remove('is-orbit-impulse');
      void heroLogo.offsetWidth;
      heroLogo.classList.add('is-orbit-impulse');
      impulseTimer = setTimeout(() => {
        heroLogo.classList.remove('is-orbit-impulse');
      }, 440);
    }

    let targetNormX = 0;
    let targetNormY = 0;
    let currentNormX = 0;
    let currentNormY = 0;

    function onParallaxMove(e) {
      const vw = Math.max(1, window.innerWidth || 1280);
      const vh = Math.max(1, window.innerHeight || 800);
      targetNormX = Math.max(-1, Math.min(1, (e.clientX / vw) * 2 - 1));
      targetNormY = Math.max(-1, Math.min(1, (e.clientY / vh) * 2 - 1));
    }

    window.addEventListener('pointermove', onParallaxMove, { passive: true });

    let startTime = performance.now();
    let snapOverrideStart = null;
    let snapOverrideFrom = 1;
    let lastProgress = 0;
    let explodeRafId = null;
    let isCleanedUp = false;

    activeExplodeSnapFn = () => {
      if (snapOverrideStart === null && !isCleanedUp) {
        snapOverrideStart = performance.now();
        snapOverrideFrom = lastProgress;
      }
    };

    function cleanup() {
      if (isCleanedUp) return;
      isCleanedUp = true;
      if (explodeRafId !== null) {
        cancelAnimationFrame(explodeRafId);
        explodeRafId = null;
      }
      activeExplodeSnapFn = null;
      activeExplodeCleanupFn = null;
      window.removeEventListener('pointermove', onParallaxMove);
      if (impulseTimer) clearTimeout(impulseTimer);
      if (glyphWebE2) {
        glyphWebE2.style.display = 'none';
        glyphWebE2.style.pointerEvents = 'none';
        glyphWebE2.setAttribute('opacity', '0');
        glyphWebE2.removeAttribute('transform');
      }
      if (heroLogo) heroLogo.classList.remove('is-orbit-impulse', 'is-exploding-3d');
      if (heroFlourish) {
        heroFlourish.style.removeProperty('--explode-flourish-opacity');
        heroFlourish.style.removeProperty('opacity');
        if (!heroFlourish.getAttribute('style')) heroFlourish.removeAttribute('style');
      }
      heroSection.style.transform = prevSectionTransform || '';
      heroSection.style.transition = prevSectionTransition || '';
      heroSection.style.removeProperty('--explode-p');
      if (!heroSection.getAttribute('style')) heroSection.removeAttribute('style');
      prevSvgAttrStates.forEach(prev => {
        if (prev.transform === null) {
          prev.el.removeAttribute('transform');
        } else {
          prev.el.setAttribute('transform', prev.transform);
        }
        prev.el.style.removeProperty('transform');
        prev.el.style.removeProperty('transform-origin');
        prev.el.style.removeProperty('filter');
        if (!prev.el.getAttribute('style') && prev.el !== glyphWebE2) prev.el.removeAttribute('style');
      });
      if (orbit3DController && typeof orbit3DController.resetExplodeState === 'function') {
        orbit3DController.resetExplodeState();
      }
      prevTranslateStates.forEach(st => {
        if (st.useSvgTransform) {
          if (st.transform === null) {
            st.el.removeAttribute('transform');
          } else {
            st.el.setAttribute('transform', st.transform);
          }
        }
        st.el.style.translate = st.translate || '';
        st.el.style.transition = st.transition || '';
        if (!st.el.getAttribute('style')) st.el.removeAttribute('style');
      });
      if (cueEl) {
        cueEl.style.translate = prevCueTranslate || '';
        cueEl.style.transition = prevCueTransition || '';
        cueEl.style.opacity = prevCueOpacity || '';
      }
      if (heroStage) heroStage.classList.remove('is-exploding-3d');
      heroSection.classList.remove('is-exploding-3d', 'is-exploded', 'is-returning');
      isOrbitEggRunning = false;
      updateHero();
    }

    activeExplodeCleanupFn = cleanup;

    function frame(now) {
      if (isCleanedUp) return;
      if (isHeroEffectsPaused()) {
        cleanup();
        return;
      }

      let progress = 0;
      let parallaxWeight = 0;
      let isReturning = false;
      let opacityProgress = 1;

      if (snapOverrideStart !== null) {
        isReturning = true;
        heroSection.classList.remove('is-exploded');
        heroSection.classList.add('is-returning');
        const t = Math.max(0, Math.min(1, (now - snapOverrideStart) / SNAP_MS));
        if (t >= 1) { cleanup(); return; }
        const returnFactor = 1 - easeInQuart(t);
        progress = snapOverrideFrom * returnFactor;
        opacityProgress = returnFactor;
        parallaxWeight = progress;
      } else {
        const elapsed = now - startTime;
        if (elapsed < EXPLODE_MS) {
          const t = Math.max(0, Math.min(1, elapsed / EXPLODE_MS));
          progress = easeOutQuint(t);
          opacityProgress = 1;
          parallaxWeight = t > 0.35 ? (t - 0.35) / 0.65 : 0;
        } else if (elapsed < EXPLODE_MS + HOLD_MS) {
          progress = 1;
          opacityProgress = 1;
          parallaxWeight = 1;
        } else if (elapsed < TOTAL_MS) {
          isReturning = true;
          heroSection.classList.remove('is-exploded');
          heroSection.classList.add('is-returning');
          const t = Math.max(0, Math.min(1, (elapsed - EXPLODE_MS - HOLD_MS) / SNAP_MS));
          progress = 1 - easeInQuart(t);
          opacityProgress = progress;
          parallaxWeight = progress;
        } else {
          cleanup();
          return;
        }
      }

      lastProgress = progress;
      currentNormX += (targetNormX - currentNormX) * 0.16;
      currentNormY += (targetNormY - currentNormY) * 0.16;

      // Lock opacity at 1.0 across Phase 1 & 2; smoothly blend back to live resting target in Phase 3
      const weberOpacity = isReturning
        ? currentWeberScrollOpacity + (1.0 - currentWeberScrollOpacity) * opacityProgress
        : 1.0;
      const weberOpStr = weberOpacity.toFixed(3);
      if (glyphW) glyphW.style.opacity = weberOpStr;
      if (glyphE) glyphE.style.opacity = weberOpStr;
      if (glyphB) glyphB.style.opacity = weberOpStr;
      if (glyphWebE2) glyphWebE2.setAttribute('opacity', opacityProgress.toFixed(3));
      if (heroFlourish) {
        const flourishBaseOpacity = getFlourishBaseOpacity();
        const fOp = isReturning
          ? (flourishBaseOpacity + (1.0 - flourishBaseOpacity) * opacityProgress).toFixed(3)
          : '1';
        heroFlourish.style.setProperty('--explode-flourish-opacity', fOp);
        heroFlourish.style.opacity = fOp;
      }

      if (cueEl && cueClearDropPx > 0) {
        cueEl.style.translate = `0px ${(cueClearDropPx * progress).toFixed(1)}px`;
      }

      // Steer hero card frame noticeably stronger (content sharp at translateZ(0px), backing peels to -155px)
      const finalRotX = 9.5 * progress + (-currentNormY * 6.5) * parallaxWeight;
      const finalRotY = -7.0 * progress + (currentNormX * 8.5) * parallaxWeight;
      heroSection.style.setProperty('--explode-p', progress.toFixed(4));
      heroSection.style.transform =
        `rotateX(${finalRotX.toFixed(2)}deg) rotateY(${finalRotY.toFixed(2)}deg)`;

      // Tidy wide horizontal ellipse orbit of all 9 glyphs around the centered Z-halo (300, 46).
      // Keeps KYZER/WEBER level and readable with subtle breathing sway + gentle pointer nudge (never spins crooked).
      const elapsedSec = Math.max(0, (now - startTime) * 0.001);
      const ellipseSwayRad = (Math.sin(elapsedSec * 1.8) * 0.035 * progress) + (currentNormX * 0.065) * parallaxWeight;
      const splitPx = (2.8 * progress).toFixed(2);
      for (let i = 0; i < letterSpecs.length; i++) {
        const s = letterSpecs[i];
        const theta = s.angleRad + ellipseSwayRad;
        const targetX = ORBIT_RING_CX + Math.cos(theta) * orbitRxSvg;
        const targetY = ORBIT_RING_CY + Math.sin(theta) * orbitRySvg;
        const tx = (targetX - s.baseX) * progress + currentNormX * s.px * parallaxWeight;
        const ty = (targetY - s.baseY) * progress + currentNormY * s.py * parallaxWeight;
        s.el.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)})`);
        if (s.splitA && s.splitB) {
          if (progress > 0.02) {
            const ax = (s.splitA[0] * splitPx);
            const bx = (s.splitB[0] * splitPx);
            s.el.style.setProperty(
              'filter',
              `drop-shadow(${ax}px 0 0 ${s.splitA[1]}) drop-shadow(${bx}px 0 0 ${s.splitB[1]})`,
              'important'
            );
          } else {
            s.el.style.setProperty('filter', 'none', 'important');
          }
        }
      }

      // Genuine 3D-projected orbital ring stays locked dead-center at (epicenterX, epicenterY)
      // while smoothly tilting/wobbling in 3D from live mouse steering (snaps back in Phase 3)
      if (orbit3DController && typeof orbit3DController.setExplodeState === 'function') {
        const launchImpulse = !isReturning && progress < 0.99 ? Math.max(0, 1 - elapsedSec / 0.55) : 0;
        orbit3DController.setExplodeState({
          active: true,
          progress,
          parallaxWeight,
          normX: currentNormX,
          normY: currentNormY,
          isReturning,
          impulse: launchImpulse
        });
      }

      // Inner corner brackets (viewport-clamped radial blast via CSS translate so animations stay intact)
      for (let i = 0; i < bracketVectors.length; i++) {
        const b = bracketVectors[i];
        const tx = b.bx * progress + currentNormX * bracketParallaxSvgX * parallaxWeight;
        const ty = b.by * progress + currentNormY * bracketParallaxSvgY * parallaxWeight;
        b.el.style.translate = `${tx.toFixed(2)}px ${ty.toFixed(2)}px`;
      }

      // Outer drafting picticons, markers & labels inside #heroFlourish (viewport/pill-cleared radial blast)
      for (let i = 0; i < outerVectors.length; i++) {
        const m = outerVectors[i];
        const tx = m.bx * progress + currentNormX * outerParallaxSvgX * parallaxWeight;
        const ty = m.by * progress + currentNormY * outerParallaxSvgY * parallaxWeight;
        if (m.useSvgTransform) {
          m.el.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)})`);
        } else {
          m.el.style.translate = `${tx.toFixed(2)}px ${ty.toFixed(2)}px`;
        }
      }

      explodeRafId = requestAnimationFrame(frame);
    }

    explodeRafId = requestAnimationFrame(frame);
    return TOTAL_MS + 40;
  }

  // Preset #2: 2D Letter Scatter (strictly targeting #heroLogo glyphs only)
  function runLetterScatter2D() {
    if (isHeroEffectsPaused()) {
      return runOrbitAccentPulse();
    }

    const targets = [];
    const svgParts = [
      { el: heroFlourish, tx: 0, ty: -14, rot: -1.5, scale: 1.04 },
      { el: document.getElementById('glyphK'), tx: -26, ty: -16, rot: -7, scale: 1.08 },
      { el: document.getElementById('glyphY'), tx: -12, ty: 14, rot: 5, scale: 1.05 },
      { el: document.getElementById('glyphZ'), tx: 0, ty: -22, rot: -4, scale: 1.12 },
      { el: document.getElementById('glyphSharedE'), tx: 14, ty: 12, rot: 6, scale: 1.05 },
      { el: document.getElementById('glyphSharedR'), tx: 28, ty: -14, rot: 8, scale: 1.08 },
      { el: glyphW, tx: -34, ty: 18, rot: -9, scale: 1.04 },
      { el: glyphE, tx: -18, ty: -18, rot: 6, scale: 1.03 },
      { el: glyphB, tx: 8, ty: 20, rot: -5, scale: 1.04 }
    ];

    svgParts.forEach(part => {
      if (!part.el) return;
      targets.push({
        el: part.el,
        prevTransform: part.el.style.transform,
        prevTransition: part.el.style.transition,
        prevTransformBox: part.el.style.transformBox,
        prevTransformOrigin: part.el.style.transformOrigin,
        explodeTransform: `translate(${part.tx}px, ${part.ty}px) rotate(${part.rot}deg) scale(${part.scale})`
      });
    });

    const EXPLODE_MS = 280;
    const HOLD_END_MS = 680;
    const SPRING_MS = 540;
    const TOTAL_MS = HOLD_END_MS + SPRING_MS + 60;

    targets.forEach(item => {
      item.el.style.transformBox = 'fill-box';
      item.el.style.transformOrigin = 'center';
      item.el.style.transition = `transform ${EXPLODE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    });

    requestAnimationFrame(() => {
      targets.forEach(item => {
        item.el.style.transform = item.explodeTransform;
      });
    });

    setTimeout(() => {
      targets.forEach(item => {
        item.el.style.transition = `transform ${SPRING_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`;
        item.el.style.transform = 'translate(0px, 0px) rotate(0deg) scale(1)';
      });
    }, HOLD_END_MS);

    setTimeout(() => {
      targets.forEach(item => {
        item.el.style.transform = item.prevTransform || '';
        item.el.style.transition = item.prevTransition || '';
        item.el.style.transformOrigin = item.prevTransformOrigin || '';
        item.el.style.transformBox = item.prevTransformBox || '';
        if (!item.el.getAttribute('style')) {
          item.el.removeAttribute('style');
        }
      });
    }, TOTAL_MS);

    return TOTAL_MS;
  }

  // Preset array for extensible Easter-egg dispatch (default locked to 3D frame assembly)
  const ORBIT_EASTER_EGG_PRESETS = [
    {
      id: 'exploded-3d',
      label: '3D Frame Assembly Explode',
      run: runExplodedView3D
    },
    {
      id: 'letter-scatter-2d',
      label: '2D Logo Letter Scatter',
      run: runLetterScatter2D
    }
  ];
  const DEFAULT_ORBIT_PRESET_ID = 'exploded-3d';

  function triggerOrbitEasterEgg(presetId = DEFAULT_ORBIT_PRESET_ID) {
    if (isOrbitEggRunning) {
      if (typeof activeExplodeSnapFn === 'function') {
        activeExplodeSnapFn();
      }
      return;
    }
    const preset = ORBIT_EASTER_EGG_PRESETS.find(p => p.id === presetId) || ORBIT_EASTER_EGG_PRESETS[0];
    if (!preset || typeof preset.run !== 'function') return;

    isOrbitEggRunning = true;
    const durationMs = preset.run();
    if (preset.id !== 'exploded-3d' && durationMs) {
      setTimeout(() => {
        isOrbitEggRunning = false;
      }, durationMs);
    }
  }

  const orbitDotTrigger = document.getElementById('orbitDotTrigger');
  const orbitRingBackCanvas = document.getElementById('orbitRingBack');
  const orbitRingFrontCanvas = document.getElementById('orbitRingFront');
  let orbit3DController = null;

  // ==========================================================================
  // Genuine 3D-Projected Dual-Canvas Orbital Ring around Z
  // - #orbitRingBack (z-index 1, behind #heroLogo): draws rear half (z < 0) strictly behind Z/B
  // - #orbitRingFront (z-index 3, above #heroLogo): draws front half (z >= 0) strictly in front of Z
  // - DPR-scaled canvas, modern 3D perspective-tapered orbital dashes + leading wake + glowing dot
  // - Live mouse 3D tilt/wobble in idle hover & Preset #1 Phases 1-2, locked dead-center at (cx, cy)
  // - Static crisp 3D frame under prefers-reduced-motion / reduce-motion / low-power-mode
  // ==========================================================================
  if (orbitRingBackCanvas && orbitRingFrontCanvas && heroLogo) {
    const ctxBack = orbitRingBackCanvas.getContext('2d');
    const ctxFront = orbitRingFrontCanvas.getContext('2d');

    if (ctxBack && ctxFront) {
      const RING_R_SVG = 38.5;
      const RING_SVG_CX = 300;
      const RING_SVG_CY = 40; // inside <g transform="translate(0, 14)"> => (300, 54) optical middle of Z
      const ORBIT_PERIOD_MS = 6600;
      const DEG = Math.PI / 180;
      const REST_TILT_X = 23 * DEG;
      const REST_YAW_Y = 0;
      const REST_ROLL_Z = -22 * DEG;

      // Architectural 28-segment orbital dash cadence (varying arc lengths + cardinal ticks)
      const SEGMENT_COUNT = 28;
      const RING_SEGMENTS = [];
      for (let i = 0; i < SEGMENT_COUNT; i++) {
        const isCardinal = (i % 7 === 0);
        const isAccent = (i % 7 === 3);
        const cellArc = (Math.PI * 2) / SEGMENT_COUNT;
        const fillFrac = isCardinal ? 0.68 : (isAccent ? 0.42 : 0.56);
        const startA = i * cellArc;
        RING_SEGMENTS.push({
          a0: startA,
          a1: startA + cellArc * fillFrac,
          isCardinal,
          isAccent
        });
      }

      let canvasBoxCss = 0;
      let canvasDpr = 1;
      let centerX = currentHeroCenterX;
      let centerY = currentHeroCenterY;
      let radiusPx = 72;
      let pxPerSvg = heroLogoBaseWidth / HERO_VB_W;
      let lockedEpicenter = null;

      let orbitPhase = Math.PI * 0.5; // continuous unwrapped phase (zero modulo snap on wraparound)
      let orbitAngle = orbitPhase;
      let isDotHovered = false;
      let lastPointerX = -9999;
      let lastPointerY = -9999;
      let lastDotScreenX = -9999;
      let lastDotScreenY = -9999;
      let lastFrameMs = performance.now();
      let orbitRafId = null;

      // Smooth damped pointer state for idle 3D hover steering
      let idleTargetX = 0;
      let idleTargetY = 0;
      let idleNormX = 0;
      let idleNormY = 0;
      let idleHoverActive = false;

      // Current smoothed 3D orientation (radians)
      let curTiltX = REST_TILT_X;
      let curYawY = REST_YAW_Y;
      let curRollZ = REST_ROLL_Z;

      let explodeState = {
        active: false,
        progress: 0,
        parallaxWeight: 0,
        normX: 0,
        normY: 0,
        isReturning: false,
        impulse: 0
      };

      let paletteCache = null;

      function readThemePalette() {
        const isLight = document.documentElement.getAttribute('data-theme') === 'light' || !body.classList.contains('dark-mode');
        if (isLight) {
          return {
            isLight: true,
            ringRgb: '198, 134, 0',
            wakeRgb: '218, 156, 4',
            dotCore: '#9a6400',
            dotMid: '#d49600',
            dotGlowRgb: '198, 134, 0'
          };
        }
        return {
          isLight: false,
          ringRgb: '255, 232, 42',
          wakeRgb: '255, 246, 170',
          dotCore: '#fffbe0',
          dotMid: '#ffe600',
          dotGlowRgb: '255, 224, 32'
        };
      }

      paletteCache = readThemePalette();

      let isRenderingOrbit = false;
      function syncOrbit3DGeometry() {
        const rect = heroLogo.getBoundingClientRect();
        const scaleNow = currentHeroScale || 1;
        pxPerSvg = (rect.width > 0)
          ? (rect.width / HERO_VB_W)
          : ((heroLogoBaseWidth / HERO_VB_W) * scaleNow);
        radiusPx = Math.max(10, RING_R_SVG * pxPerSvg);

        if (rect.width > 0 && rect.height > 0) {
          centerX = rect.left + rect.width * 0.5;
          // Optical middle of Z is at viewBox y=54 (40 inside <g transform="translate(0,14)">)
          centerY = rect.top + rect.height * (54 / HERO_VB_H);
        } else {
          centerX = currentHeroCenterX;
          centerY = currentHeroCenterY - 6 * pxPerSvg;
        }

        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        const nextBox = Math.max(48, Math.ceil(radiusPx * 3.15 + 28));
        const resized = (nextBox !== canvasBoxCss || nextDpr !== canvasDpr);
        if (resized) {
          canvasBoxCss = nextBox;
          canvasDpr = nextDpr;
          const pixelSize = Math.round(canvasBoxCss * canvasDpr);
          [orbitRingBackCanvas, orbitRingFrontCanvas].forEach(c => {
            c.width = pixelSize;
            c.height = pixelSize;
            c.style.width = `${canvasBoxCss}px`;
            c.style.height = `${canvasBoxCss}px`;
          });
        }

        const left = centerX - canvasBoxCss * 0.5;
        const top = centerY - canvasBoxCss * 0.5;
        const tr = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
        orbitRingBackCanvas.style.transform = tr;
        orbitRingFrontCanvas.style.transform = tr;

        // Resizing canvas.width/height wipes the buffer; repaint immediately so it never disappears on scroll
        if (resized && !isRenderingOrbit && typeof renderOrbit3D === 'function') {
          renderOrbit3D(performance.now(), isHeroEffectsPaused());
        }
      }

      syncOrbit3DGeometryFn = syncOrbit3DGeometry;

      function projectPoint(theta, r, tiltX, yawY, rollZ, fov, halfBox) {
        const lx = Math.cos(theta) * r;
        const lz = Math.sin(theta) * r;

        // 1. Pitch around X (tilt ring plane toward viewer; theta=+PI/2 -> front-bottom, z > 0)
        const sinX = Math.sin(tiltX);
        const cosX = Math.cos(tiltX);
        const x1 = lx;
        const y1 = lz * sinX;
        const z1 = lz * cosX;

        // 2. Yaw around Y (horizontal 3D mouse steering)
        const sinY = Math.sin(yawY);
        const cosY = Math.cos(yawY);
        const x2 = x1 * cosY + z1 * sinY;
        const y2 = y1;
        const z2 = -x1 * sinY + z1 * cosY;

        // 3. Roll around Z (iconic -22deg diagonal orientation + wobble)
        const sinZ = Math.sin(rollZ);
        const cosZ = Math.cos(rollZ);
        const x3 = x2 * cosZ - y2 * sinZ;
        const y3 = x2 * sinZ + y2 * cosZ;
        const z3 = z2;

        // 4. Perspective projection keeping (0,0,0) locked strictly at (halfBox, halfBox)
        const persp = fov / Math.max(fov * 0.35, fov - z3);
        return {
          x: halfBox + x3 * persp,
          y: halfBox + y3 * persp,
          dx: x3 * persp,
          dy: y3 * persp,
          z: z3,
          persp
        };
      }

      function renderOrbit3D(now, forceStatic = false) {
        if (isRenderingOrbit) return;
        isRenderingOrbit = true;
        try {
        syncOrbit3DGeometry();
        if (!paletteCache) paletteCache = readThemePalette();
        const pal = paletteCache;

        const dt = Math.min(0.05, Math.max(0, (now - lastFrameMs) * 0.001));
        lastFrameMs = now;

        const isStatic = forceStatic || isHeroEffectsPaused();
        const isDocked = currentHeroScale < 0.45;
        const hoverScale = isDocked ? 0 : 1;

        if (isStatic) {
          orbitPhase = Math.PI * 0.5;
          orbitAngle = orbitPhase;
          curTiltX = REST_TILT_X;
          curYawY = REST_YAW_Y;
          curRollZ = REST_ROLL_Z;
        } else {
          // Continuous unwrapped orbital phase so dash positions never jump on wraparound
          const speedBoost = explodeState.active
            ? (1 + 0.55 * explodeState.progress + 0.9 * explodeState.impulse)
            : 1;
          orbitPhase += ((Math.PI * 2) / (ORBIT_PERIOD_MS * 0.001)) * dt * speedBoost;
          orbitAngle = orbitPhase;

          // Damped idle pointer smoothing
          const lerpRate = 1 - Math.exp(-8.5 * Math.max(dt, 0.016));
          const tgtX = idleHoverActive ? idleTargetX : 0;
          const tgtY = idleHoverActive ? idleTargetY : 0;
          idleNormX += (tgtX - idleNormX) * lerpRate;
          idleNormY += (tgtY - idleNormY) * lerpRate;

          const tSec = now * 0.001;
          if (explodeState.active) {
            const p = explodeState.progress;
            const pw = explodeState.parallaxWeight;
            const breathTilt = Math.sin(tSec * 2.4) * 3.8 * DEG * p;
            const breathRoll = Math.cos(tSec * 1.9) * 3.2 * DEG * p;
            const targetTilt = REST_TILT_X + breathTilt + (-explodeState.normY * 18 * DEG) * pw + (explodeState.impulse * 8 * DEG);
            const targetYaw = REST_YAW_Y + (explodeState.normX * 24 * DEG) * pw;
            const targetRoll = REST_ROLL_Z + breathRoll + (explodeState.normX * 7.5 * DEG - explodeState.normY * 3.0 * DEG) * pw;
            if (explodeState.isReturning) {
              // Phase 3 hard magnetic snap-back directly to resting tilt (transition: none)
              curTiltX = REST_TILT_X + (targetTilt - REST_TILT_X) * p;
              curYawY = REST_YAW_Y + (targetYaw - REST_YAW_Y) * p;
              curRollZ = REST_ROLL_Z + (targetRoll - REST_ROLL_Z) * p;
            } else {
              const exLerp = 1 - Math.exp(-14 * Math.max(dt, 0.016));
              curTiltX += (targetTilt - curTiltX) * exLerp;
              curYawY += (targetYaw - curYawY) * exLerp;
              curRollZ += (targetRoll - curRollZ) * exLerp;
            }
          } else {
            // Subtle organic idle 3D breath + smooth mouse steering when hovering hero
            const breathTilt = Math.sin(tSec * 1.35) * 2.4 * DEG * hoverScale;
            const breathYaw = Math.cos(tSec * 0.95) * 3.2 * DEG * hoverScale;
            const breathRoll = Math.sin(tSec * 1.1) * 1.4 * DEG * hoverScale;
            const targetTilt = REST_TILT_X + breathTilt + (-idleNormY * 13 * DEG) * hoverScale;
            const targetYaw = REST_YAW_Y + breathYaw + (idleNormX * 16 * DEG) * hoverScale;
            const targetRoll = REST_ROLL_Z + breathRoll + (idleNormX * 4.2 * DEG) * hoverScale;
            const smooth = 1 - Math.exp(-9.5 * Math.max(dt, 0.016));
            curTiltX += (targetTilt - curTiltX) * smooth;
            curYawY += (targetYaw - curYawY) * smooth;
            curRollZ += (targetRoll - curRollZ) * smooth;
          }
        }

        const halfBox = canvasBoxCss * 0.5;
        const fov = radiusPx * 3.35;
        const baseStroke = Math.max(1.15, Math.min(4.2, pxPerSvg * 2.05));
        const frameDriftAngle = isStatic ? 0 : (orbitPhase * 0.12);

        // Clear both canvases with exact DPR transform
        ctxBack.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
        ctxFront.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
        ctxBack.clearRect(0, 0, canvasBoxCss, canvasBoxCss);
        ctxFront.clearRect(0, 0, canvasBoxCss, canvasBoxCss);

        ctxBack.lineCap = 'round';
        ctxFront.lineCap = 'round';
        ctxBack.lineJoin = 'round';
        ctxFront.lineJoin = 'round';

        let backSegCount = 0;
        let frontSegCount = 0;
        let backAlphaSum = 0;
        let frontAlphaSum = 0;
        let backWidthSum = 0;
        let frontWidthSum = 0;

        // Smooth continuous depth curve across z in [-radiusPx, +radiusPx] (zero cliff at z = 0)
        function evalDepthStyle(zVal, perspVal, weightMul) {
          const depth01 = Math.max(0, Math.min(1, (zVal / radiusPx + 1) * 0.5));
          const depthSmooth = depth01 * depth01 * (3 - 2 * depth01);
          const strokeW = Math.max(0.75, baseStroke * weightMul * (0.48 + 0.80 * depthSmooth) * perspVal * 0.90);
          const alpha = 0.18 + 0.78 * depthSmooth;
          const glowFrac = Math.max(0, (depth01 - 0.45) / 0.55);
          return { depth01, depthSmooth, strokeW, alpha, glowFrac };
        }

        // Stroke one continuous arc run (zero internal butt-cap seams) onto back or front canvas
        function strokeDashRun(points, isFront, weightMul) {
          if (points.length < 2) return;
          const ctx = isFront ? ctxFront : ctxBack;
          let zSum = 0;
          let perspSum = 0;
          for (let i = 0; i < points.length; i++) {
            zSum += points[i].z;
            perspSum += points[i].persp;
          }
          const avgZ = zSum / points.length;
          const avgPersp = perspSum / points.length;
          const style = evalDepthStyle(avgZ, avgPersp, weightMul);

          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          for (let i = 1; i < points.length; i++) {
            ctx.lineTo(points[i].x, points[i].y);
          }
          ctx.lineWidth = style.strokeW;
          ctx.strokeStyle = `rgba(${pal.ringRgb}, ${style.alpha.toFixed(3)})`;
          if (!pal.isLight && style.glowFrac > 0.01) {
            ctx.shadowColor = `rgba(${pal.dotGlowRgb}, ${(0.34 * style.glowFrac).toFixed(3)})`;
            ctx.shadowBlur = Math.max(0, radiusPx * 0.085 * style.glowFrac);
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.stroke();

          if (isFront) {
            frontSegCount++;
            frontAlphaSum += style.alpha;
            frontWidthSum += style.strokeW;
          } else {
            backSegCount++;
            backAlphaSum += style.alpha;
            backWidthSum += style.strokeW;
          }
        }

        // 1. Render modern 3D-projected orbital dashes as continuous yellow paths (zero internal seams,
        //    zero cyan color toggles, exact z = 0 crossing split with continuous depth fade)
        const SUB_STEPS = 8;
        for (let s = 0; s < RING_SEGMENTS.length; s++) {
          const seg = RING_SEGMENTS[s];
          const aStart = seg.a0 + frameDriftAngle;
          const aEnd = seg.a1 + frameDriftAngle;
          const weightMul = seg.isCardinal ? 1.24 : (seg.isAccent ? 0.78 : 1.0);

          const pts = [];
          for (let k = 0; k <= SUB_STEPS; k++) {
            const ang = aStart + (aEnd - aStart) * (k / SUB_STEPS);
            pts.push(projectPoint(ang, radiusPx, curTiltX, curYawY, curRollZ, fov, halfBox));
          }

          let runFront = pts[0].z >= 0;
          let runPts = [pts[0]];

          for (let k = 1; k < pts.length; k++) {
            const prev = pts[k - 1];
            const curr = pts[k];
            const currFront = curr.z >= 0;
            if (currFront !== runFront) {
              const denom = prev.z - curr.z;
              const crossT = Math.abs(denom) > 1e-6 ? (prev.z / denom) : 0.5;
              const crossPt = {
                x: prev.x + (curr.x - prev.x) * crossT,
                y: prev.y + (curr.y - prev.y) * crossT,
                dx: prev.dx + (curr.dx - prev.dx) * crossT,
                dy: prev.dy + (curr.dy - prev.dy) * crossT,
                z: 0,
                persp: prev.persp + (curr.persp - prev.persp) * crossT
              };
              runPts.push(crossPt);
              strokeDashRun(runPts, runFront, weightMul);
              runFront = currFront;
              runPts = [crossPt, curr];
            } else {
              runPts.push(curr);
            }
          }
          strokeDashRun(runPts, runFront, weightMul);
        }

        // 2. Render tapered luminous yellow wake behind the orbiting dot with smooth continuous depth taper
        const WAKE_ARC = 54 * DEG;
        const WAKE_STEPS = 16;
        for (let w = 0; w < WAKE_STEPS; w++) {
          const f0 = w / WAKE_STEPS;
          const f1 = (w + 1) / WAKE_STEPS;
          const ang0 = orbitAngle - WAKE_ARC * (1 - f0);
          const ang1 = orbitAngle - WAKE_ARC * (1 - f1);
          const p0 = projectPoint(ang0, radiusPx, curTiltX, curYawY, curRollZ, fov, halfBox);
          const p1 = projectPoint(ang1, radiusPx, curTiltX, curYawY, curRollZ, fov, halfBox);
          const midZ = (p0.z + p1.z) * 0.5;
          const midPersp = (p0.persp + p1.persp) * 0.5;
          const isFront = midZ >= 0;
          const ctx = isFront ? ctxFront : ctxBack;

          const style = evalDepthStyle(midZ, midPersp, 1.0);
          const tailEase = f1 * f1;
          const wakeAlpha = tailEase * (0.18 + 0.72 * style.depthSmooth);
          const wakeW = Math.max(0.8, baseStroke * (0.35 + 1.15 * tailEase) * midPersp * (0.72 + 0.24 * style.depthSmooth));

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineWidth = wakeW;
          ctx.strokeStyle = `rgba(${pal.wakeRgb}, ${wakeAlpha.toFixed(3)})`;
          if (!pal.isLight && style.glowFrac > 0.01) {
            ctx.shadowColor = `rgba(${pal.dotGlowRgb}, ${(0.45 * tailEase * style.glowFrac).toFixed(3)})`;
            ctx.shadowBlur = Math.max(0, radiusPx * 0.12 * style.glowFrac);
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.stroke();
        }

        // 3. Render 3D-projected orbiting dot (subtle at rest across entire 3D loop;
        //    bright cyan ring/glow ONLY when mouse is directly hovering the dot)
        const dotP = projectPoint(orbitAngle, radiusPx, curTiltX, curYawY, curRollZ, fov, halfBox);
        const dotDepth01 = Math.max(0, Math.min(1, (dotP.z / radiusPx + 1) * 0.5));
        const dotDepthSmooth = dotDepth01 * dotDepth01 * (3 - 2 * dotDepth01);
        const dotIsFront = dotP.z >= 0;
        const dotCtx = dotIsFront ? ctxFront : ctxBack;
        const baseDotR = Math.max(2.6, pxPerSvg * 4.5);
        const dotR = baseDotR * (0.68 + 0.46 * dotDepth01) * dotP.persp * 0.88;
        // Smooth continuous opacity across front/back z=0 crossing (no sudden pop)
        const dotAlpha = 0.42 + 0.52 * dotDepthSmooth;

        lastDotScreenX = centerX + dotP.dx;
        lastDotScreenY = centerY + dotP.dy;
        const pointerDistToDot = Math.hypot(lastPointerX - lastDotScreenX, lastPointerY - lastDotScreenY);
        const dotHoverRadiusPx = Math.max(14, pxPerSvg * 18);
        const dotGlowActive = isDotHovered || pointerDistToDot <= dotHoverRadiusPx;

        dotCtx.save();
        dotCtx.globalAlpha = dotGlowActive ? 1.0 : dotAlpha;

        if (dotGlowActive) {
          // Subtle warm-yellow hover glow only (zero cyan/blue selection ring)
          const haloR = dotR * (pal.isLight ? 2.1 : 2.6);
          const halo = dotCtx.createRadialGradient(dotP.x, dotP.y, dotR * 0.25, dotP.x, dotP.y, haloR);
          halo.addColorStop(0, `rgba(${pal.dotGlowRgb}, ${pal.isLight ? 0.36 : 0.58})`);
          halo.addColorStop(1, `rgba(${pal.dotGlowRgb}, 0)`);
          dotCtx.fillStyle = halo;
          dotCtx.beginPath();
          dotCtx.arc(dotP.x, dotP.y, haloR, 0, Math.PI * 2);
          dotCtx.fill();
        }

        // Crisp subtle core sphere (no depth-driven cyan glow at rest)
        dotCtx.shadowBlur = 0;
        const coreGrad = dotCtx.createRadialGradient(
          dotP.x - dotR * 0.28,
          dotP.y - dotR * 0.28,
          dotR * 0.12,
          dotP.x,
          dotP.y,
          dotR
        );
        coreGrad.addColorStop(0, pal.dotCore);
        coreGrad.addColorStop(1, pal.dotMid);
        dotCtx.fillStyle = coreGrad;
        dotCtx.beginPath();
        dotCtx.arc(dotP.x, dotP.y, dotR, 0, Math.PI * 2);
        dotCtx.fill();
        dotCtx.restore();

        // 4. Keep interactive SVG #orbitDotTrigger hit target locked to exact 3D-projected dot position
        if (orbitDotTrigger && pxPerSvg > 0.01) {
          const svgX = RING_SVG_CX + dotP.dx / pxPerSvg;
          const svgY = RING_SVG_CY + dotP.dy / pxPerSvg;
          orbitDotTrigger.setAttribute('transform', `translate(${svgX.toFixed(2)} ${svgY.toFixed(2)})`);
        }

        // Read-only diagnostic snapshot for automated verification
        window.__KYZER_ORBIT_3D = {
          cx: Number(centerX.toFixed(2)),
          cy: Number(centerY.toFixed(2)),
          radiusPx: Number(radiusPx.toFixed(2)),
          boxCss: canvasBoxCss,
          dpr: canvasDpr,
          scale: Number(currentHeroScale.toFixed(4)),
          tiltXDeg: Number((curTiltX / DEG).toFixed(2)),
          yawYDeg: Number((curYawY / DEG).toFixed(2)),
          rollZDeg: Number((curRollZ / DEG).toFixed(2)),
          backSegCount,
          frontSegCount,
          backAvgAlpha: backSegCount ? Number((backAlphaSum / backSegCount).toFixed(3)) : 0,
          frontAvgAlpha: frontSegCount ? Number((frontAlphaSum / frontSegCount).toFixed(3)) : 0,
          backAvgWidth: backSegCount ? Number((backWidthSum / backSegCount).toFixed(3)) : 0,
          frontAvgWidth: frontSegCount ? Number((frontWidthSum / frontSegCount).toFixed(3)) : 0,
          dotZ: Number(dotP.z.toFixed(2)),
          dotLayer: dotIsFront ? 'front' : 'back',
          dotScreenX: Number(lastDotScreenX.toFixed(2)),
          dotScreenY: Number(lastDotScreenY.toFixed(2)),
          dotGlowActive,
          orbitPhase: Number(orbitPhase.toFixed(4)),
          frameDriftAngle: Number(frameDriftAngle.toFixed(4)),
          isStatic,
          isExploding: explodeState.active
        };
        } finally {
          isRenderingOrbit = false;
        }
      }

      function tickOrbit3D(now) {
        orbitRafId = null;
        if (document.hidden) return;
        if (isHeroEffectsPaused()) {
          renderOrbit3D(now, true);
          return;
        }
        renderOrbit3D(now, false);
        orbitRafId = requestAnimationFrame(tickOrbit3D);
      }

      syncOrbitDotMotionFn = () => {
        paletteCache = readThemePalette();
        if (isHeroEffectsPaused() || document.hidden) {
          if (orbitRafId !== null) {
            cancelAnimationFrame(orbitRafId);
            orbitRafId = null;
          }
          renderOrbit3D(performance.now(), true);
        } else if (orbitRafId === null) {
          lastFrameMs = performance.now();
          orbitRafId = requestAnimationFrame(tickOrbit3D);
        }
      };

      // Fine-pointer idle 3D steering (smooth mouse wobble around Z without shifting ring center)
      if (hasFinePointer) {
        window.addEventListener('pointermove', (e) => {
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          if (isHeroEffectsPaused() || currentHeroScale < 0.45) {
            idleHoverActive = false;
            return;
          }
          const vw = Math.max(1, window.innerWidth || 1280);
          const vh = Math.max(1, window.innerHeight || 800);
          idleTargetX = Math.max(-1, Math.min(1, (e.clientX / vw) * 2 - 1));
          idleTargetY = Math.max(-1, Math.min(1, (e.clientY / vh) * 2 - 1));
          idleHoverActive = true;
        }, { passive: true });

        document.addEventListener('mouseleave', () => {
          idleHoverActive = false;
          isDotHovered = false;
          lastPointerX = -9999;
          lastPointerY = -9999;
        });
      }

      if (orbitDotTrigger) {
        orbitDotTrigger.addEventListener('pointerenter', () => {
          isDotHovered = true;
        });
        orbitDotTrigger.addEventListener('pointerleave', () => {
          isDotHovered = false;
        });
      }

      document.addEventListener('visibilitychange', () => {
        if (typeof syncOrbitDotMotionFn === 'function') syncOrbitDotMotionFn();
      });

      // Re-read theme palette & repaint immediately on dark/light toggle (crucial for reduced-motion static frame)
      const themeObserver = new MutationObserver(() => {
        paletteCache = readThemePalette();
        if (isHeroEffectsPaused() || orbitRafId === null) {
          renderOrbit3D(performance.now(), isHeroEffectsPaused());
        }
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      themeObserver.observe(body, { attributes: true, attributeFilter: ['class'] });

      // Repaint static 3D frame on scroll/resize when rAF is paused
      const prevSyncGeo = syncOrbit3DGeometryFn;
      syncOrbit3DGeometryFn = () => {
        prevSyncGeo();
        if (isHeroEffectsPaused()) {
          renderOrbit3D(performance.now(), true);
        }
      };

      orbit3DController = {
        getEpicenter: () => ({ cx: centerX, cy: centerY }),
        lockEpicenter: (cx, cy) => {
          lockedEpicenter = { cx, cy };
          syncOrbit3DGeometry();
        },
        setExplodeState: (next) => {
          explodeState = next;
        },
        resetExplodeState: () => {
          lockedEpicenter = null;
          explodeState = {
            active: false,
            progress: 0,
            parallaxWeight: 0,
            normX: 0,
            normY: 0,
            isReturning: false,
            impulse: 0
          };
          curTiltX = REST_TILT_X;
          curYawY = REST_YAW_Y;
          curRollZ = REST_ROLL_Z;
          syncOrbit3DGeometry();
          renderOrbit3D(performance.now(), isHeroEffectsPaused());
        }
      };

      syncOrbit3DGeometry();
      syncOrbitDotMotionFn();
    }
  }

  if (orbitDotTrigger) {
    orbitDotTrigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerOrbitEasterEgg();
    });
  }

  // Click scroll cue to smoothly jump to content below
  if (scrollCue) {
    scrollCue.addEventListener('click', () => {
      const targetSnapPoint = getTargetSnapPoint();
      window.scrollTo({ top: targetSnapPoint, behavior: isReducedMotion() ? 'auto' : 'smooth' });
    });
  }


  // Midpage Signal Scope Drawer open/close tied directly into Hero Logo morph
  let isScopeDrawerOpen = false;
  let lastScopeFocusEl = null;

  function openScopeDrawer() {
    if (!scopeDrawer) return;
    const targetSnapPoint = getTargetSnapPoint();

    if (isScopeDrawerOpen) {
      window.scrollTo({ top: targetSnapPoint, behavior: isReducedMotion() ? 'auto' : 'smooth' });
      if (window.KYZER_DSP_SCOPE && typeof window.KYZER_DSP_SCOPE.focusWidget === 'function') {
        setTimeout(() => {
          if (isScopeDrawerOpen) window.KYZER_DSP_SCOPE.focusWidget();
        }, 260);
      }
      return;
    }

    lastScopeFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    isScopeDrawerOpen = true;
    cachedSnapPoint = null;
    body.classList.add('scope-drawer-open');
    scopeDrawer.classList.add('is-open');
    scopeDrawer.setAttribute('aria-hidden', 'false');
    if (scopeTrigger) scopeTrigger.setAttribute('aria-expanded', 'true');

    if (window.KYZER_DSP_SCOPE && typeof window.KYZER_DSP_SCOPE.onOpen === 'function') {
      window.KYZER_DSP_SCOPE.onOpen();
    }

    const updatedSnapPoint = getTargetSnapPoint();
    window.scrollTo({ top: updatedSnapPoint, behavior: isReducedMotion() ? 'auto' : 'smooth' });

    if (window.KYZER_DSP_SCOPE && typeof window.KYZER_DSP_SCOPE.focusWidget === 'function') {
      setTimeout(() => {
        if (isScopeDrawerOpen) window.KYZER_DSP_SCOPE.focusWidget();
      }, 260);
    }
  }

  function closeScopeDrawer() {
    if (!scopeDrawer || !isScopeDrawerOpen) return;
    const hadFocusInside = scopeDrawer.contains(document.activeElement);
    isScopeDrawerOpen = false;
    if (window.KYZER_DSP_SCOPE && typeof window.KYZER_DSP_SCOPE.onClose === 'function') {
      window.KYZER_DSP_SCOPE.onClose();
    }
    scopeDrawer.classList.remove('is-open');
    scopeDrawer.setAttribute('aria-hidden', 'true');
    body.classList.remove('scope-drawer-open');
    if (scopeTrigger) scopeTrigger.setAttribute('aria-expanded', 'false');

    const returnFocusTarget = (
      lastScopeFocusEl &&
      lastScopeFocusEl !== body &&
      lastScopeFocusEl !== document.documentElement &&
      lastScopeFocusEl.isConnected
    )
      ? lastScopeFocusEl
      : scopeTrigger;
    lastScopeFocusEl = null;

    const targetSnapPoint = getTargetSnapPoint();
    if (window.scrollY <= targetSnapPoint + 220) {
      window.scrollTo({ top: 0, behavior: isReducedMotion() ? 'auto' : 'smooth' });
      setTimeout(() => {
        if (!isScopeDrawerOpen) {
          scheduleHeroUpdate(true);
          if (hadFocusInside && returnFocusTarget && typeof returnFocusTarget.focus === 'function') {
            returnFocusTarget.focus({ preventScroll: true });
          }
        }
      }, isReducedMotion() ? 20 : 460);
    } else {
      scheduleHeroUpdate(true);
      if (hadFocusInside && returnFocusTarget && typeof returnFocusTarget.focus === 'function') {
        returnFocusTarget.focus({ preventScroll: true });
      }
    }
  }

  window.KYZER_OPEN_SCOPE = openScopeDrawer;

  if (scopeTrigger && scopeDrawer) {
    scopeTrigger.addEventListener('click', () => {
      if (isScopeDrawerOpen) closeScopeDrawer();
      else openScopeDrawer();
    });
  }

  if (scopeCloseBtn) {
    scopeCloseBtn.addEventListener('click', closeScopeDrawer);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isScopeDrawerOpen) return;
    const a11yOpen = document.getElementById('a11yPanel')?.classList.contains('open');
    const trayOpen = document.getElementById('contentTray')?.classList.contains('open');
    const paletteOpen = Boolean(document.querySelector('.kp-backdrop.is-open'));
    if (a11yOpen || trayOpen || paletteOpen) return;
    closeScopeDrawer();
  });

  function openScopeFromHash() {
    if (window.location.hash === '#scope' && scopeDrawer) {
      requestAnimationFrame(() => {
        openScopeDrawer();
      });
    }
  }

  window.addEventListener('hashchange', openScopeFromHash);
  openScopeFromHash();


  // Featured Projects Hydration (01 · FEATURED)
  // Hydrates static build-time .featured-card DOM without rebuilding it.
  // Empty-container fallback renders from ./data/projects.json matching build_site.py markup.
  const featuredGrid = document.getElementById('featuredProjectsGrid');

  function sanitizeUrl(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return { href: trimmed, external: true };
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null; // block javascript:, data:, etc.
    const clean = trimmed.replace(/^\.?\//, '');
    return { href: `./${clean}`, external: false };
  }

  function sanitizeRepoUrl(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(trimmed)) {
      return `https://github.com/${trimmed}`;
    }
    return null;
  }

  const desktopHoverSlideshowQuery = window.matchMedia
    ? window.matchMedia('(hover: hover) and (pointer: fine)')
    : null;
  const mobileOrCoarseQuery = window.matchMedia
    ? window.matchMedia('(hover: none), (max-width: 768px)')
    : null;

  function canDesktopHoverSlideshow() {
    return Boolean(
      desktopHoverSlideshowQuery &&
      desktopHoverSlideshowQuery.matches &&
      (!mobileOrCoarseQuery || !mobileOrCoarseQuery.matches)
    );
  }

  function hydrateFeaturedCard(card) {
    if (!card || card.dataset.hydrated === 'true') return;
    card.dataset.hydrated = 'true';

    const cardTitle = card.querySelector('.featured-title')?.textContent?.trim() || 'Project';

    // Telemetry peek wiring: keep links out of tab order while aria-hidden, and never duplicate media
    const peek = card.querySelector('.telemetry-peek');
    if (peek) {
      card.classList.add('has-telemetry');
      peek.setAttribute('aria-hidden', 'true');
      peek.querySelectorAll('a, button').forEach(el => {
        el.tabIndex = -1;
      });
    }

    const mediaWrap = card.querySelector('.featured-card-media-wrap');
    if (!mediaWrap) {
      card.classList.add('is-hydrated');
      return;
    }

    const allSlides = Array.from(mediaWrap.querySelectorAll('.featured-slide, .featured-card-media'));
    if (allSlides.length === 0) {
      card.classList.add('is-hydrated');
      return;
    }

    const baseAlt = allSlides[0].getAttribute('alt') || cardTitle;
    const isSlideBroken = (img) => img.dataset.broken === '1';
    const getHealthySlides = () => allSlides.filter(img => !isSlideBroken(img));

    let activeSlide = allSlides.find(img => img.classList.contains('is-active')) || allSlides[0];
    let counter = mediaWrap.querySelector('.card-frame-counter');
    let cycleBtn = mediaWrap.querySelector('.card-frame-cycle-btn');
    let liveRegion = mediaWrap.querySelector('.card-frame-live');
    let slideTimer = null;
    let isHoveredOrFocused = false;

    const ensureSlideshowControls = () => {
      if (allSlides.length <= 1) return;
      const totalStr = String(allSlides.length).padStart(2, '0');
      if (!counter) {
        counter = document.createElement('span');
        counter.className = 'card-frame-counter';
        counter.setAttribute('aria-hidden', 'true');
        counter.textContent = `01 / ${totalStr}`;
        mediaWrap.appendChild(counter);
      }
      if (!cycleBtn) {
        cycleBtn = document.createElement('button');
        cycleBtn.type = 'button';
        cycleBtn.className = 'card-frame-cycle-btn';
        cycleBtn.textContent = `01 / ${totalStr} ▸`;
        cycleBtn.setAttribute('aria-label', `Next preview frame (1 of ${allSlides.length})`);
        mediaWrap.appendChild(cycleBtn);
      }
      if (!liveRegion) {
        liveRegion = document.createElement('span');
        liveRegion.className = 'card-frame-live';
        liveRegion.setAttribute('aria-live', 'polite');
        liveRegion.setAttribute('aria-atomic', 'true');
        mediaWrap.appendChild(liveRegion);
      }
    };

    const syncControlsState = (announce = false) => {
      const healthy = getHealthySlides();
      const hasAny = healthy.length > 0;
      mediaWrap.classList.toggle('is-media-error', !hasAny);

      if (counter) {
        counter.hidden = healthy.length <= 1;
      }
      if (cycleBtn) {
        cycleBtn.hidden = healthy.length <= 1;
      }

      if (!hasAny) {
        if (slideTimer) {
          window.clearInterval(slideTimer);
          slideTimer = null;
        }
        return;
      }

      let activeIdx = healthy.indexOf(activeSlide);
      if (activeIdx === -1) {
        activeIdx = 0;
        activeSlide = healthy[0];
      }

      allSlides.forEach(img => {
        const isCurrent = img === activeSlide && !isSlideBroken(img);
        img.classList.toggle('is-active', isCurrent);
        if (isCurrent) {
          img.removeAttribute('aria-hidden');
          img.alt = healthy.length > 1 && activeIdx > 0
            ? `${baseAlt} — frame ${activeIdx + 1} of ${healthy.length}`
            : baseAlt;
        } else {
          img.setAttribute('aria-hidden', 'true');
          img.alt = '';
        }
      });

      if (healthy.length > 1) {
        const curStr = String(activeIdx + 1).padStart(2, '0');
        const totalStr = String(healthy.length).padStart(2, '0');
        if (counter) counter.textContent = `${curStr} / ${totalStr}`;
        if (cycleBtn) {
          cycleBtn.textContent = `${curStr} / ${totalStr} ▸`;
          cycleBtn.setAttribute(
            'aria-label',
            `Next preview frame for ${cardTitle} (${activeIdx + 1} of ${healthy.length})`
          );
        }
        if (announce && liveRegion) {
          liveRegion.textContent = `Preview frame ${activeIdx + 1} of ${healthy.length} for ${cardTitle}`;
        }
      }
    };

    const showHealthyIndex = (nextIdx, announce = false) => {
      const healthy = getHealthySlides();
      if (healthy.length === 0) {
        syncControlsState(false);
        return;
      }
      const wrapped = ((nextIdx % healthy.length) + healthy.length) % healthy.length;
      activeSlide = healthy[wrapped];
      syncControlsState(announce);
    };

    const advanceSlide = (announce = false) => {
      const healthy = getHealthySlides();
      if (healthy.length <= 1) return;
      const currentIdx = Math.max(0, healthy.indexOf(activeSlide));
      showHealthyIndex(currentIdx + 1, announce);
    };

    const stopTimer = () => {
      if (slideTimer) {
        window.clearInterval(slideTimer);
        slideTimer = null;
      }
    };

    const startCycle = () => {
      if (getHealthySlides().length <= 1) return;
      if (slideTimer || isReducedMotion() || !canDesktopHoverSlideshow()) return;
      slideTimer = window.setInterval(() => {
        if (isReducedMotion() || !canDesktopHoverSlideshow() || getHealthySlides().length <= 1) {
          stopTimer();
          return;
        }
        advanceSlide(false);
      }, 2200);
    };

    const stopAndResetCycle = () => {
      stopTimer();
      if (getHealthySlides().length > 1) {
        showHealthyIndex(0, false);
      }
    };

    const handleImageError = (img) => {
      if (img.dataset.broken === '1') return;
      img.dataset.broken = '1';
      img.classList.add('is-broken');
      img.classList.remove('is-active');
      img.setAttribute('aria-hidden', 'true');
      img.alt = '';
      if (getHealthySlides().length <= 1) {
        stopTimer();
      }
      syncControlsState(false);
    };

    // Wire error-safe image fallback for both runtime and pre-DOMContentLoaded failures
    allSlides.forEach(img => {
      img.addEventListener('error', () => handleImageError(img));
      if (img.complete && img.naturalWidth === 0) {
        handleImageError(img);
      }
    });

    if (allSlides.length > 1) {
      ensureSlideshowControls();

      if (cycleBtn) {
        cycleBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          advanceSlide(true);
          // Restart auto-cycle timer so manual click doesn't immediately double-advance
          if (isHoveredOrFocused && !isReducedMotion() && canDesktopHoverSlideshow()) {
            stopTimer();
            startCycle();
          }
        });
        cycleBtn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        });
      }

      card.addEventListener('mouseenter', () => {
        isHoveredOrFocused = true;
        startCycle();
      });
      card.addEventListener('focusin', () => {
        isHoveredOrFocused = true;
        startCycle();
      });
      card.addEventListener('mouseleave', () => {
        isHoveredOrFocused = false;
        stopAndResetCycle();
      });
      card.addEventListener('focusout', (e) => {
        if (!card.contains(e.relatedTarget)) {
          isHoveredOrFocused = false;
          stopAndResetCycle();
        }
      });

      const onMotionOrViewportChange = () => {
        if (isReducedMotion() || !canDesktopHoverSlideshow()) {
          stopTimer();
        } else if (isHoveredOrFocused) {
          startCycle();
        }
      };

      if (a11yReduceMotionCheckbox) {
        a11yReduceMotionCheckbox.addEventListener('change', onMotionOrViewportChange);
      }
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', onMotionOrViewportChange);
      }
      if (desktopHoverSlideshowQuery && typeof desktopHoverSlideshowQuery.addEventListener === 'function') {
        desktopHoverSlideshowQuery.addEventListener('change', onMotionOrViewportChange);
      }
      if (mobileOrCoarseQuery && typeof mobileOrCoarseQuery.addEventListener === 'function') {
        mobileOrCoarseQuery.addEventListener('change', onMotionOrViewportChange);
      }
    }

    syncControlsState(false);
    card.classList.add('is-hydrated');
  }

  // Fallback builder ONLY used when #featuredProjectsGrid is completely empty.
  // Mirrors scripts/build_site.py render_featured_projects_html() markup 1:1.
  function buildFeaturedCard(project, index = 0) {
    const cycleAccents = ['cyan', 'magenta', 'yellow'];
    const accent = cycleAccents[index % cycleAccents.length];

    const card = document.createElement('article');
    card.className = 'featured-card project-card panel-inset';

    const previewList = [];
    if (Array.isArray(project.previews) && project.previews.length > 0) {
      project.previews.forEach(entry => {
        const sanitized = sanitizeUrl(entry);
        if (sanitized) previewList.push(sanitized.href);
      });
    } else {
      const singlePreview = sanitizeUrl(project.preview || project.image);
      if (singlePreview) previewList.push(singlePreview.href);
    }

    const titleText = typeof project.title === 'string' && project.title.trim()
      ? project.title.trim()
      : 'Untitled';
    const eyebrowText = typeof project.eyebrow === 'string' && project.eyebrow.trim()
      ? project.eyebrow.trim()
      : 'Project';

    if (previewList.length > 0) {
      const mediaWrap = document.createElement('div');
      mediaWrap.className = 'featured-card-media-wrap';

      previewList.forEach((src, i) => {
        const img = document.createElement('img');
        img.className = i === 0
          ? 'featured-card-media featured-slide is-active'
          : 'featured-card-media featured-slide';
        img.src = src;
        img.alt = i === 0 ? titleText : '';
        img.width = 960;
        img.height = 540;
        img.decoding = 'async';
        if (i > 0) img.setAttribute('aria-hidden', 'true');
        mediaWrap.appendChild(img);
      });

      if (previewList.length > 1) {
        const totalStr = String(previewList.length).padStart(2, '0');
        const counter = document.createElement('span');
        counter.className = 'card-frame-counter';
        counter.setAttribute('aria-hidden', 'true');
        counter.textContent = `01 / ${totalStr}`;
        mediaWrap.appendChild(counter);

        const cycleBtn = document.createElement('button');
        cycleBtn.type = 'button';
        cycleBtn.className = 'card-frame-cycle-btn';
        cycleBtn.textContent = `01 / ${totalStr} ▸`;
        cycleBtn.setAttribute('aria-label', `Next preview frame (1 of ${previewList.length})`);
        mediaWrap.appendChild(cycleBtn);

        const live = document.createElement('span');
        live.className = 'card-frame-live';
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        mediaWrap.appendChild(live);
      }

      card.appendChild(mediaWrap);
    }

    const top = document.createElement('div');
    top.className = 'featured-card-top';

    const eyebrow = document.createElement('span');
    eyebrow.className = 'featured-eyebrow';
    eyebrow.textContent = eyebrowText;
    top.appendChild(eyebrow);

    if (typeof project.status === 'string' && project.status.trim()) {
      const status = document.createElement('span');
      status.className = 'featured-status';
      status.textContent = project.status.trim();
      top.appendChild(status);
    }
    card.appendChild(top);

    const title = document.createElement('h3');
    title.className = 'featured-title';
    title.textContent = titleText;
    card.appendChild(title);

    if (typeof project.summary === 'string' && project.summary.trim()) {
      const summary = document.createElement('p');
      summary.className = 'featured-summary';
      summary.textContent = project.summary.trim();
      card.appendChild(summary);
    }

    if (Array.isArray(project.tags) && project.tags.length > 0) {
      const tagList = document.createElement('ul');
      tagList.className = 'featured-tags';
      tagList.setAttribute('aria-label', 'Tags');
      project.tags.forEach(tagText => {
        if (typeof tagText !== 'string' || !tagText.trim()) return;
        const cleanTag = tagText.trim();
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'featured-tag';
        link.href = `./search/?tag=${encodeURIComponent(cleanTag)}`;
        link.textContent = cleanTag;
        li.appendChild(link);
        tagList.appendChild(li);
      });
      if (tagList.children.length > 0) {
        card.appendChild(tagList);
      }
    }

    const actions = document.createElement('div');
    actions.className = 'featured-actions';

    const projectLink = sanitizeUrl(project.url);
    if (projectLink) {
      const primaryBtn = document.createElement('a');
      const modifier = accent === 'cyan' ? '' : ` btn-${accent}`;
      primaryBtn.className = `btn btn-primary${modifier}`;
      primaryBtn.href = projectLink.href;
      if (projectLink.external) {
        primaryBtn.target = '_blank';
        primaryBtn.rel = 'noopener noreferrer';
      }
      primaryBtn.appendChild(document.createTextNode(`Open ${titleText} `));

      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      primaryBtn.appendChild(arrow);
      actions.appendChild(primaryBtn);
    }

    const repoHref = sanitizeRepoUrl(project.repo);
    if (repoHref) {
      const repoBtn = document.createElement('a');
      repoBtn.className = 'btn btn-secondary';
      repoBtn.href = repoHref;
      repoBtn.target = '_blank';
      repoBtn.rel = 'noopener noreferrer';
      repoBtn.appendChild(document.createTextNode('View source '));

      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      repoBtn.appendChild(arrow);
      actions.appendChild(repoBtn);
    }

    if (actions.children.length > 0) {
      card.appendChild(actions);
    }

    // Single 16:9 image inside card; .telemetry-peek carries role + links only (zero duplicate image)
    if (previewList.length > 0) {
      card.classList.add('has-telemetry');
      const peek = document.createElement('div');
      peek.className = 'telemetry-peek';
      peek.setAttribute('aria-hidden', 'true');

      const peekHead = document.createElement('div');
      peekHead.className = 'telemetry-peek-head';

      const roleSpan = document.createElement('span');
      roleSpan.className = 'telemetry-role';
      roleSpan.textContent = eyebrowText;

      const sigLabel = document.createElement('span');
      sigLabel.className = 'telemetry-sig-label';
      sigLabel.textContent = previewList.length > 1 ? `${previewList.length} FRAMES` : '16:9 FEED';

      peekHead.appendChild(roleSpan);
      peekHead.appendChild(sigLabel);
      peek.appendChild(peekHead);

      if (projectLink || repoHref) {
        const peekActions = document.createElement('div');
        peekActions.className = 'telemetry-peek-actions';

        if (projectLink) {
          const openLink = document.createElement('a');
          openLink.className = 'telemetry-action-link';
          openLink.href = projectLink.href;
          openLink.tabIndex = -1;
          if (projectLink.external) {
            openLink.target = '_blank';
            openLink.rel = 'noopener noreferrer';
          }
          openLink.textContent = 'OPEN PROJECT ↗';
          peekActions.appendChild(openLink);
        }

        if (repoHref) {
          const srcLink = document.createElement('a');
          srcLink.className = 'telemetry-action-link telemetry-action-secondary';
          srcLink.href = repoHref;
          srcLink.tabIndex = -1;
          srcLink.target = '_blank';
          srcLink.rel = 'noopener noreferrer';
          srcLink.textContent = 'SOURCE ↗';
          peekActions.appendChild(srcLink);
        }

        peek.appendChild(peekActions);
      }

      card.appendChild(peek);
    }

    return card;
  }

  async function initFeaturedProjects() {
    if (!featuredGrid) return;

    const staticCards = featuredGrid.querySelectorAll('.featured-card');
    if (staticCards.length > 0) {
      staticCards.forEach(hydrateFeaturedCard);
      return;
    }

    if (typeof fetch !== 'function') return;
    try {
      const res = await fetch('./data/projects.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data)) return;

      const featured = data.filter(item => item && item.featured === true);
      if (featured.length === 0) return;

      const fragment = document.createDocumentFragment();
      const builtCards = [];
      featured.forEach((project, idx) => {
        const card = buildFeaturedCard(project, idx);
        builtCards.push(card);
        fragment.appendChild(card);
      });
      featuredGrid.replaceChildren(fragment);
      builtCards.forEach(hydrateFeaturedCard);
    } catch (_) {
      // Leave grid empty gracefully when offline or opened via file://
    }
  }

  initFeaturedProjects();


  // SVG Data Generator for Crisp Technical Specimen Cards (Theme-reactive)
  function createSpecimenSVG(type, isDark) {
    const bg = isDark ? '#161616' : '#f0f0ea';
    const grid = isDark ? '#262626' : '#d8d8d0';
    const frame = isDark ? '#3a3a3a' : '#b8b8ae';
    const text = isDark ? '#888888' : '#333333';
    const cyan = isDark ? '#00FFFF' : '#0099cc';
    const magenta = isDark ? '#FF00FF' : '#d90479';
    const yellow = isDark ? '#FFFF00' : '#e59b00';

    let content = '';
    if (type === 'trace') {
      content = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340"><rect width="100%" height="100%" fill="${bg}"/><path d="M50 170 Q150 40 250 170 T450 170 T550 120" fill="none" stroke="${cyan}" stroke-width="2.5"/><path d="M50 190 Q180 290 300 170 T500 220" fill="none" stroke="${magenta}" stroke-width="2.5" stroke-dasharray="4 4"/><circle cx="250" cy="170" r="5" fill="${yellow}"/><circle cx="450" cy="170" r="5" fill="${cyan}"/><text x="40" y="40" fill="${text}" font-family="monospace" font-size="12">CONTOUR SPLINE · POLYNOMIAL DECOMPOSITION</text></svg>`;
    } else if (type === 'dsp') {
      content = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340"><rect width="100%" height="100%" fill="${bg}"/><g stroke="${grid}" stroke-width="1"><line x1="50" y1="50" x2="550" y2="50"/><line x1="50" y1="120" x2="550" y2="120"/><line x1="50" y1="190" x2="550" y2="190"/><line x1="50" y1="260" x2="550" y2="260"/></g><path d="M50 190 L90 120 L130 220 L170 80 L210 240 L250 150 L290 190 L330 90 L370 230 L410 160 L450 190 L490 110 L530 190" fill="none" stroke="${magenta}" stroke-width="2.5"/><text x="40" y="40" fill="${text}" font-family="monospace" font-size="12">FFT SPECTRUM · REAL-TIME AUDIO HARMONICS</text></svg>`;
    } else if (type === 'bench') {
      content = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340"><rect width="100%" height="100%" fill="${bg}"/><rect x="80" y="70" width="440" height="200" fill="none" stroke="${frame}" stroke-width="1.5"/><circle cx="140" cy="170" r="35" fill="none" stroke="${cyan}" stroke-width="3"/><circle cx="300" cy="170" r="45" fill="none" stroke="${yellow}" stroke-width="2"/><rect x="410" y="130" width="60" height="80" fill="none" stroke="${magenta}" stroke-width="2"/><text x="40" y="40" fill="${text}" font-family="monospace" font-size="12">EDA SCHEMATIC · TEST BENCH LAYOUT</text></svg>`;
    } else {
      content = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340"><rect width="100%" height="100%" fill="${bg}"/><line x1="50" y1="170" x2="550" y2="170" stroke="${frame}" stroke-width="1"/><line x1="300" y1="40" x2="300" y2="300" stroke="${frame}" stroke-width="1"/><circle cx="300" cy="170" r="80" fill="none" stroke="${cyan}" stroke-width="1.5" stroke-dasharray="6 6"/><circle cx="300" cy="170" r="120" fill="none" stroke="${yellow}" stroke-width="1"/><polygon points="300,160 308,175 292,175" fill="${magenta}"/><text x="40" y="40" fill="${text}" font-family="monospace" font-size="12">OPTICAL STUDY · COORDINATE OVERLAY</text></svg>`;
    }

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(content);
  }


  // Gallery Archive Data (04 · ARCHIVE)
  // Optional per-slide fields:
  //   url: relative path (e.g. "projects/offaxis/") or https:// URL; when omitted, #galleryCta stays hidden.
  //   ctaLabel: button label (e.g. "Explore prototype"); defaults to "View specimen".
  const galleryData = [
    {
      type: 'trace',
      title: 'FIG. 01 · VECTOR TRACING & CONTOUR SYNTHESIS',
      description: 'Algorithmic edge detection, Bezier spline extraction, and mathematical contour reconstruction pipelines.'
    },
    {
      type: 'dsp',
      title: 'FIG. 02 · REAL-TIME DSP & SPECTRAL HARMONICS',
      description: 'Custom audio synthesizer engine, Web Audio API frequency analysis, and numerical waveform modeling.'
    },
    {
      type: 'bench',
      title: 'FIG. 03 · UI SYSTEMS & BENCH INSTRUMENTATION',
      description: 'Interactive lab consoles, hardware layout readouts, and calibrated controls.'
    },
    {
      type: 'recon',
      title: 'FIG. 04 · FIELD APPARATUS & OPTICAL STUDIES',
      description: 'High-contrast terrain mapping, coordinate overlays, and environmental sensor logging.'
    }
  ];


  const galleryTitle = document.getElementById('galleryTitle');
  const galleryDesc = document.getElementById('galleryDesc');
  const galleryImage = document.getElementById('galleryImage');
  const galleryCount = document.getElementById('galleryCount');
  const galleryCta = document.getElementById('galleryCta');
  const navStepBtns = document.querySelectorAll('.nav-step-btn');


  let currentGalleryIndex = 0;


  function updateGallery(idx) {
    if (!galleryTitle || !galleryDesc || !galleryImage || !galleryCount) return;
    currentGalleryIndex = idx;
    const item = galleryData[currentGalleryIndex];
    const isDark = body.classList.contains('dark-mode');
    galleryTitle.textContent = item.title;
    galleryDesc.textContent = item.description;
    galleryImage.src = createSpecimenSVG(item.type, isDark);
    galleryCount.textContent = `FIG. 0${currentGalleryIndex + 1} / 0${galleryData.length}`;

    if (galleryCta) {
      const link = sanitizeUrl(item.url);
      if (link) {
        const label = typeof item.ctaLabel === 'string' && item.ctaLabel.trim()
          ? item.ctaLabel.trim()
          : 'View specimen';
        galleryCta.href = link.href;
        if (link.external) {
          galleryCta.target = '_blank';
          galleryCta.rel = 'noopener noreferrer';
        } else {
          galleryCta.removeAttribute('target');
          galleryCta.removeAttribute('rel');
        }
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = link.external ? '↗' : '→';
        galleryCta.replaceChildren(document.createTextNode(`${label} `), arrow);
        galleryCta.hidden = false;
      } else {
        galleryCta.hidden = true;
        galleryCta.removeAttribute('href');
        galleryCta.removeAttribute('target');
        galleryCta.removeAttribute('rel');
        galleryCta.replaceChildren();
      }
    }

    navStepBtns.forEach((btn, bIdx) => {
      btn.classList.toggle('active', bIdx === currentGalleryIndex);
    });
  }


  navStepBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-index'), 10);
      if (!Number.isNaN(idx) && idx >= 0 && idx < galleryData.length) {
        updateGallery(idx);
      }
    });
  });


  updateGallery(0);

  // Single themechange listener (no duplicate MutationObserver)
  window.addEventListener('themechange', () => {
    updateGallery(currentGalleryIndex);
  });


  // Ensure fresh launch starts cleanly at top
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
});
