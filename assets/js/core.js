// KYZER Design System - Core Shared Interactivity
document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  const themeToggle = document.getElementById('themeToggle');
  const trayToggle = document.getElementById('trayToggle');
  const tray = document.getElementById('contentTray');
  const pageWrapper = document.getElementById('pageWrapper');
  const backToTop = document.getElementById('backToTop');
  const iconTooltip = document.getElementById('iconTooltip');

  const prefersReducedMotionMql = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function readStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      // Ignore storage errors (private mode / quota)
    }
  }

  function removeStorage(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      // Ignore storage errors
    }
  }

  function isReducedMotion() {
    return (
      body.classList.contains('reduce-motion') ||
      (prefersReducedMotionMql && prefersReducedMotionMql.matches)
    );
  }

  function isLowPowerMode() {
    return Boolean(window.KYZER_LOW_POWER) || body.classList.contains('low-power-mode');
  }

  function isShapesPaused() {
    return isReducedMotion() || isLowPowerMode();
  }

  function detectLowPowerEnvironment() {
    try {
      if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2) {
        return true;
      }
    } catch (e) {
      // Ignore unavailable property
    }

    try {
      if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2) {
        return true;
      }
    } catch (e) {
      // Ignore unavailable property
    }

    try {
      if (navigator.connection && navigator.connection.saveData === true) {
        return true;
      }
    } catch (e) {
      // Ignore unavailable property
    }

    // Probe WebGL renderer string once on a throwaway canvas and release context
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl =
        probeCanvas.getContext('webgl') ||
        probeCanvas.getContext('experimental-webgl');
      if (probeGl) {
        let isSoftware = false;
        const debugInfo = probeGl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
          const renderer = String(probeGl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
          isSoftware = /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render/i.test(renderer);
        }
        const loseExt = probeGl.getExtension('WEBGL_lose_context');
        if (loseExt && typeof loseExt.loseContext === 'function') {
          loseExt.loseContext();
        }
        if (isSoftware) return true;
      }
    } catch (e) {
      // Ignore WebGL probe errors
    }

    return false;
  }

  // 1. Theme Persistence (localStorage + html[data-theme] sync)
  function applyTheme(isDark, persist = true) {
    const dark = Boolean(isDark);
    body.classList.toggle('dark-mode', dark);
    body.removeAttribute('style');
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (persist) {
      writeStorage('kyzer_theme', dark ? 'dark' : 'light');
    }
    window.dispatchEvent(new CustomEvent('themechange', { detail: { isDark: dark } }));
  }

  function toggleTheme() {
    applyTheme(!body.classList.contains('dark-mode'), true);
  }

  const savedTheme = readStorage('kyzer_theme');
  applyTheme(savedTheme !== 'light', false);
  window.KYZER_TOGGLE_THEME = toggleTheme;

  // 1b. Accessibility & Low Power Preferences Persistence
  const a11yPanel = document.getElementById('a11yPanel');
  const a11yToggle = document.getElementById('a11yToggle');
  const checkReduceMotion = document.getElementById('a11yReduceMotion');
  const checkHighContrast = document.getElementById('a11yHighContrast');
  const checkDisableWaves = document.getElementById('a11yDisableWaves');
  const checkReaderFriendly = document.getElementById('a11yReaderFriendly');
  const checkLowPower = document.getElementById('a11yLowPower');

  function applyReducedMotion(enabled, persist = true) {
    const reduced = Boolean(enabled);
    body.classList.toggle('reduce-motion', reduced);
    if (checkReduceMotion) checkReduceMotion.checked = reduced;
    if (persist) {
      writeStorage('kyzer_reduce_motion', reduced ? 'true' : 'false');
    }
    if (typeof window.KYZER_RESET_SHAPE_DISPLACEMENT === 'function') {
      window.KYZER_RESET_SHAPE_DISPLACEMENT();
    }
    window.dispatchEvent(new CustomEvent('reducemotionchange', { detail: { reduced: isReducedMotion() } }));
  }

  function applyLowPower(enabled, persist = true) {
    const active = Boolean(enabled);
    window.KYZER_LOW_POWER = active;
    body.classList.toggle('low-power-mode', active);
    if (checkLowPower) checkLowPower.checked = active;
    if (persist) {
      writeStorage('kyzer_low_power', active ? 'true' : 'false');
    }
    if (typeof window.KYZER_SYNC_AMBIENT_SHAPES === 'function') {
      window.KYZER_SYNC_AMBIENT_SHAPES();
    } else if (typeof window.KYZER_RESET_SHAPE_DISPLACEMENT === 'function') {
      window.KYZER_RESET_SHAPE_DISPLACEMENT();
    }
    window.dispatchEvent(new CustomEvent('lowpowerchange', { detail: { enabled: active } }));
  }

  window.KYZER_SET_REDUCED_MOTION = (enabled) => applyReducedMotion(enabled, true);
  window.KYZER_SET_LOW_POWER = (enabled) => applyLowPower(enabled, true);

  if (readStorage('kyzer_reduce_motion') === 'true') {
    body.classList.add('reduce-motion');
    if (checkReduceMotion) checkReduceMotion.checked = true;
  }
  if (readStorage('kyzer_high_contrast') === 'true') {
    body.classList.add('high-contrast');
    if (checkHighContrast) checkHighContrast.checked = true;
  }
  if (readStorage('kyzer_disable_waves') === 'true') {
    window.KYZER_DISABLE_GRID_WAVES = true;
    if (checkDisableWaves) checkDisableWaves.checked = true;
  }
  const legacyDyslexicPref = readStorage('kyzer_dyslexic_font');
  if (legacyDyslexicPref !== null) {
    if (readStorage('kyzer_reader_friendly') === null) {
      writeStorage('kyzer_reader_friendly', legacyDyslexicPref);
    }
    removeStorage('kyzer_dyslexic_font');
  }
  if (readStorage('kyzer_reader_friendly') === 'true') {
    body.classList.add('font-reader-friendly');
    if (checkReaderFriendly) checkReaderFriendly.checked = true;
  }

  // Auto-detect low-spec / software-rendered environments only when no explicit preference is saved
  const savedLowPower = readStorage('kyzer_low_power');
  const initialLowPower =
    savedLowPower === 'true'
      ? true
      : savedLowPower === 'false'
        ? false
        : detectLowPowerEnvironment();
  applyLowPower(initialLowPower, false);

  // Dynamic Positioning for Separated Accessibility Pullout
  function updateA11yPanelPosition() {
    if (!a11yPanel) return;
    const header = document.querySelector('.title-bar');
    let topOffset = 0;

    if (tray && tray.classList.contains('open')) {
      const headerHeight = header ? header.offsetHeight : 60;
      const trayHeight = tray.offsetHeight || 80;
      topOffset = headerHeight + trayHeight;
    } else if (
      header &&
      (!body.classList.contains('enable-header-scroll-fade') ||
        body.classList.contains('scrolled') ||
        body.classList.contains('subpage'))
    ) {
      const headerRect = header.getBoundingClientRect();
      topOffset = Math.max(0, headerRect.bottom);
    }

    a11yPanel.style.setProperty('--a11y-top', `${topOffset}px`);
  }

  window.addEventListener('scroll', updateA11yPanelPosition, { passive: true });
  window.addEventListener('resize', updateA11yPanelPosition, { passive: true });

  if (a11yToggle && a11yPanel) {
    a11yToggle.setAttribute('aria-expanded', 'false');

    a11yToggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      updateA11yPanelPosition();
      const isOpen = a11yPanel.classList.toggle('open');
      a11yToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    a11yPanel.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    document.addEventListener('click', (e) => {
      if (a11yPanel.classList.contains('open')) {
        const inPanel = a11yPanel.contains(e.target);
        const inToggle = a11yToggle.contains(e.target);
        if (!inPanel && !inToggle) {
          a11yPanel.classList.remove('open');
          a11yToggle.setAttribute('aria-expanded', 'false');
        }
      }
    });

    if (checkReduceMotion) {
      checkReduceMotion.addEventListener('change', (e) => {
        applyReducedMotion(e.target.checked, true);
      });
    }
    if (checkHighContrast) {
      checkHighContrast.addEventListener('change', (e) => {
        body.classList.toggle('high-contrast', e.target.checked);
        writeStorage('kyzer_high_contrast', e.target.checked ? 'true' : 'false');
      });
    }
    if (checkDisableWaves) {
      checkDisableWaves.addEventListener('change', (e) => {
        window.KYZER_DISABLE_GRID_WAVES = e.target.checked;
        writeStorage('kyzer_disable_waves', e.target.checked ? 'true' : 'false');
      });
    }
    if (checkReaderFriendly) {
      checkReaderFriendly.addEventListener('change', (e) => {
        body.classList.toggle('font-reader-friendly', e.target.checked);
        writeStorage('kyzer_reader_friendly', e.target.checked ? 'true' : 'false');
      });
    }
    if (checkLowPower) {
      checkLowPower.addEventListener('change', (e) => {
        applyLowPower(e.target.checked, true);
      });
    }
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', (e) => {
      e.preventDefault();
      toggleTheme();
    });
  }

  // 2. Drawer Tray Toggle (click/tap only — eliminates accidental hover-open & close race)
  let closeTrayFn = null;
  if (trayToggle && tray) {
    const header = document.querySelector('.title-bar');
    trayToggle.setAttribute('aria-expanded', 'false');

    function openTray() {
      tray.classList.add('open');
      trayToggle.setAttribute('aria-expanded', 'true');
      if (pageWrapper) pageWrapper.classList.add('page-down');
      updateA11yPanelPosition();
    }

    function closeTray() {
      tray.classList.remove('open');
      trayToggle.setAttribute('aria-expanded', 'false');
      if (pageWrapper) pageWrapper.classList.remove('page-down');
      if (iconTooltip) {
        iconTooltip.style.opacity = '0';
        iconTooltip.style.top = '-9999px';
      }
      updateA11yPanelPosition();
    }

    closeTrayFn = closeTray;

    trayToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (tray.classList.contains('open')) {
        closeTray();
      } else {
        openTray();
      }
    });

    document.addEventListener('click', (e) => {
      if (tray.classList.contains('open')) {
        const inTray = tray.contains(e.target);
        const inHeader = header && header.contains(e.target);
        if (!inTray && !inHeader) {
          closeTray();
        }
      }
    });
  }

  // Close overlays cleanly with Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (a11yPanel && a11yPanel.classList.contains('open')) {
      a11yPanel.classList.remove('open');
      if (a11yToggle) a11yToggle.setAttribute('aria-expanded', 'false');
    }
    if (closeTrayFn && tray && tray.classList.contains('open')) {
      closeTrayFn();
    }
  });

  // 3. Monospace Tooltips (safe textContent only)
  if (iconTooltip) {
    function hideTooltip() {
      iconTooltip.style.opacity = '0';
      iconTooltip.style.top = '-9999px';
      iconTooltip.style.left = '-9999px';
    }

    const iconLinks = document.querySelectorAll('.icon-links a[data-tooltip]');
    iconLinks.forEach((iconLink) => {
      function showTooltip() {
        const tooltipText = iconLink.getAttribute('data-tooltip');
        if (!tooltipText) return;
        iconTooltip.textContent = tooltipText;
        iconTooltip.style.opacity = '1';

        const rect = iconLink.getBoundingClientRect();
        const tooltipRect = iconTooltip.getBoundingClientRect();

        let top = rect.top - tooltipRect.height - 8;
        let left = rect.left + rect.width / 2 - tooltipRect.width / 2;

        if (top < 0) top = rect.bottom + 8;
        if (left < 0) left = 10;
        if (left + tooltipRect.width > window.innerWidth) {
          left = window.innerWidth - tooltipRect.width - 10;
        }

        iconTooltip.style.top = `${top}px`;
        iconTooltip.style.left = `${left}px`;
      }

      iconLink.addEventListener('mouseenter', showTooltip);
      iconLink.addEventListener('focus', showTooltip);
      iconLink.addEventListener('mouseleave', hideTooltip);
      iconLink.addEventListener('blur', hideTooltip);
    });
  }

  // 3b. Active Navigation Highlighting (Drawer Tray + Footer Nav)
  function normalizePath(pathname) {
    if (!pathname) return '/';
    let p = pathname.replace(/\/index\.html$/i, '/');
    if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) {
      p += '/';
    }
    return p;
  }

  const currentPath = normalizePath(window.location.pathname);

  document.querySelectorAll('.icon-links a, .footer-col nav a, .footer-nav a, .search-toggle').forEach((link) => {
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || /^(mailto:|tel:|https?:)/i.test(href)) return;
    try {
      const linkUrl = new URL(href, window.location.href);
      if (linkUrl.origin !== window.location.origin) return;
      const linkPath = normalizePath(linkUrl.pathname);
      if (linkPath === currentPath) {
        link.setAttribute('aria-current', 'page');
      } else if (link.getAttribute('aria-current') === 'page') {
        link.removeAttribute('aria-current');
      }
    } catch (err) {
      // Ignore invalid relative URLs
    }
  });

  // 4. Back to Top Smooth Scroll
  if (backToTop) {
    backToTop.addEventListener('click', () => {
      window.scrollTo({
        top: 0,
        behavior: isReducedMotion() ? 'auto' : 'smooth'
      });
    });
  }

  // 5. Single Owner of body.scrolled & #backToTop .show
  // Header fade stays disabled so controls remain reachable at scroll 0.
  const ENABLE_HEADER_SCROLL_FADE = false;

  function updateScrolledState() {
    if (ENABLE_HEADER_SCROLL_FADE) {
      body.classList.add('enable-header-scroll-fade');
    } else {
      body.classList.remove('enable-header-scroll-fade');
    }

    if (body.classList.contains('subpage')) {
      body.classList.add('scrolled');
    } else {
      body.classList.toggle('scrolled', window.scrollY > 15);
    }

    if (backToTop) {
      backToTop.classList.toggle('show', window.scrollY > 280);
    }

    const docEl = document.documentElement;
    const scrollable = Math.max(0, docEl.scrollHeight - window.innerHeight);
    const pct = scrollable > 0 ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)) : 0;
    docEl.style.setProperty('--scroll-progress', `${pct.toFixed(2)}%`);
  }

  window.addEventListener('scroll', updateScrolledState, { passive: true });
  updateScrolledState();

  // 6. CMYK Ambient Kinetic Shapes (paused cleanly under reduced motion)
  function initAmbientShapes() {
    const shapes = [
      { type: 'circle', color: 'var(--cyan)', fill: true },
      { type: 'circle', color: 'var(--cyan)', fill: false },
      { type: 'rect', color: 'var(--magenta)', fill: true },
      { type: 'rect', color: 'var(--magenta)', fill: false },
      { type: 'polygon', color: 'var(--yellow)', fill: true },
      { type: 'polygon', color: 'var(--yellow)', fill: false }
    ];

    const activeShapes = [];
    const timers = new Set();

    function scheduleTimer(fn, delay) {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, delay);
      timers.add(id);
      return id;
    }

    function clearAllTimers() {
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    }

    function createShape(shape) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'cmyk-shape');
      svg.setAttribute('viewBox', '-15 -15 70 70');
      svg.style.overflow = 'visible';

      const initialSize = Math.floor(Math.random() * 70) + 40;
      svg.setAttribute('width', initialSize);
      svg.setAttribute('height', initialSize);

      let element;
      if (shape.type === 'circle') {
        element = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        element.setAttribute('cx', '20');
        element.setAttribute('cy', '20');
        element.setAttribute('r', '14');
      } else if (shape.type === 'rect') {
        element = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        element.setAttribute('x', '6');
        element.setAttribute('y', '6');
        element.setAttribute('width', '28');
        element.setAttribute('height', '28');
      } else {
        element = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        element.setAttribute('points', '20,4 36,34 4,34');
      }

      if (shape.fill) {
        element.setAttribute('fill', shape.color);
        element.setAttribute('stroke', 'none');
      } else {
        element.setAttribute('fill', 'none');
        element.setAttribute('stroke', shape.color);
        element.setAttribute('stroke-width', '1.5');
      }

      svg.appendChild(element);
      document.body.appendChild(svg);
      const entry = {
        svg,
        x: 0,
        y: 0,
        width: initialSize,
        height: initialSize,
        cx: initialSize * 0.5,
        cy: initialSize * 0.5,
        visible: false,
        pushed: false
      };
      activeShapes.push(entry);
      return entry;
    }

    function placeShape(entry) {
      const newSize = Math.floor(Math.random() * 70) + 40;
      entry.svg.setAttribute('width', newSize);
      entry.svg.setAttribute('height', newSize);
      const maxX = Math.max(20, window.innerWidth - newSize - 40);
      const maxY = Math.max(20, window.innerHeight - newSize - 40);
      const x = Math.random() * maxX;
      const y = Math.random() * maxY;
      entry.svg.style.left = `${x}px`;
      entry.svg.style.top = `${y}px`;
      entry.x = x;
      entry.y = y;
      entry.width = newSize;
      entry.height = newSize;
      entry.cx = x + newSize * 0.5;
      entry.cy = y + newSize * 0.5;
    }

    function spawnShape(entry) {
      if (isShapesPaused()) return;

      entry.visible = false;
      entry.svg.style.opacity = '0';
      entry.svg.style.setProperty('--push-x', '0px');
      entry.svg.style.setProperty('--push-y', '0px');
      entry.pushed = false;

      placeShape(entry);

      requestAnimationFrame(() => {
        if (!isShapesPaused()) {
          entry.visible = true;
          entry.svg.style.opacity = '0.22';
        }
      });

      const lifetime = Math.random() * 6000 + 7500;
      scheduleTimer(() => {
        if (isShapesPaused()) return;
        entry.visible = false;
        entry.svg.style.opacity = '0';
        entry.svg.style.setProperty('--push-x', '0px');
        entry.svg.style.setProperty('--push-y', '0px');
        entry.pushed = false;

        scheduleTimer(() => spawnShape(entry), 1200 + Math.random() * 1200);
      }, lifetime);
    }

    shapes.forEach((shape) => createShape(shape));

    function resetShapeDisplacement() {
      activeShapes.forEach((entry) => {
        entry.svg.style.setProperty('--push-x', '0px');
        entry.svg.style.setProperty('--push-y', '0px');
        entry.pushed = false;
      });
    }
    window.KYZER_RESET_SHAPE_DISPLACEMENT = resetShapeDisplacement;

    function syncShapesMotionState() {
      clearAllTimers();
      resetShapeDisplacement();
      if (isShapesPaused()) {
        activeShapes.forEach((entry) => {
          entry.visible = false;
          entry.svg.style.opacity = '0';
        });
      } else {
        activeShapes.forEach((entry, index) => {
          scheduleTimer(() => spawnShape(entry), index * 400);
        });
      }
    }
    window.KYZER_SYNC_AMBIENT_SHAPES = syncShapesMotionState;

    syncShapesMotionState();
    window.addEventListener('reducemotionchange', syncShapesMotionState);
    window.addEventListener('lowpowerchange', syncShapesMotionState);
    if (prefersReducedMotionMql) {
      if (typeof prefersReducedMotionMql.addEventListener === 'function') {
        prefersReducedMotionMql.addEventListener('change', syncShapesMotionState);
      } else if (typeof prefersReducedMotionMql.addListener === 'function') {
        prefersReducedMotionMql.addListener(syncShapesMotionState);
      }
    }

    // Re-clamp cached shape positions/centers on resize (rAF-throttled, zero layout reads)
    let resizeShapesRaf = null;
    function refreshShapeCache() {
      resizeShapesRaf = null;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      activeShapes.forEach((entry) => {
        if (!entry.width || !entry.height) return;
        const maxX = Math.max(20, vw - entry.width - 40);
        const maxY = Math.max(20, vh - entry.height - 40);
        let x = entry.x;
        let y = entry.y;
        if (x > maxX) {
          x = maxX;
          entry.svg.style.left = `${x}px`;
        }
        if (y > maxY) {
          y = maxY;
          entry.svg.style.top = `${y}px`;
        }
        entry.x = x;
        entry.y = y;
        entry.cx = x + entry.width * 0.5;
        entry.cy = y + entry.height * 0.5;
      });
    }

    window.addEventListener('resize', () => {
      if (isShapesPaused()) return;
      if (!resizeShapesRaf) {
        resizeShapesRaf = requestAnimationFrame(refreshShapeCache);
      }
    }, { passive: true });

    // Mouse approach displacement effect using cached centers (zero getBoundingClientRect in mousemove)
    let mouseDisplaceRaf = null;
    let lastClientX = -9999;
    let lastClientY = -9999;

    function applyMouseDisplacement() {
      mouseDisplaceRaf = null;
      if (isShapesPaused()) return;
      const proximityRadius = 140;
      const maxRepel = 48;

      activeShapes.forEach((entry) => {
        if (!entry.visible) return;

        const dx = entry.cx - lastClientX;
        const dy = entry.cy - lastClientY;
        const dist = Math.hypot(dx, dy);

        if (dist < proximityRadius && dist > 0.001) {
          const force = (1 - dist / proximityRadius) * maxRepel;
          const angle = Math.atan2(dy, dx);
          const pushX = Math.cos(angle) * force;
          const pushY = Math.sin(angle) * force;

          entry.svg.style.setProperty('--push-x', `${pushX.toFixed(1)}px`);
          entry.svg.style.setProperty('--push-y', `${pushY.toFixed(1)}px`);
          entry.pushed = true;
        } else if (entry.pushed) {
          entry.svg.style.setProperty('--push-x', '0px');
          entry.svg.style.setProperty('--push-y', '0px');
          entry.pushed = false;
        }
      });
    }

    window.addEventListener('mousemove', (e) => {
      if (isShapesPaused()) return;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (!mouseDisplaceRaf) {
        mouseDisplaceRaf = requestAnimationFrame(applyMouseDisplacement);
      }
    }, { passive: true });

    window.addEventListener('mouseleave', () => {
      lastClientX = -9999;
      lastClientY = -9999;
      resetShapeDisplacement();
    }, { passive: true });
  }

  initAmbientShapes();

  // Subtle Easter Eggs & Quiet Bench Details
  // 1. DevTools console greeting (once per page load)
  try {
    console.log(
      '%c %c %c %c Hand-built · no framework · try Ctrl+K',
      'background:#00FFFF;padding:0 5px;margin-right:2px;',
      'background:#FF00FF;padding:0 5px;margin-right:2px;',
      'background:#FFFF00;padding:0 5px;margin-right:6px;',
      'color:#aaa;font-family:"JetBrains Mono",monospace;font-size:11px;'
    );
  } catch (e) {
    // Ignore console errors
  }

  // 2. CMY print-press misregistration click on static header swatches
  const cmySwatches = document.querySelectorAll('.brand-cmy-static');
  let misregTimer = null;
  function triggerCmyMisregister(durationMs = 520) {
    if (isReducedMotion()) return;
    body.classList.add('cmy-misregister');
    clearTimeout(misregTimer);
    misregTimer = setTimeout(() => {
      body.classList.remove('cmy-misregister');
    }, durationMs);
  }
  window.KYZER_TRIGGER_CMY_MISREG = triggerCmyMisregister;
  cmySwatches.forEach((el) => {
    el.setAttribute('title', 'CMY');
    el.addEventListener('click', () => triggerCmyMisregister(520));
  });

  // 3. Live Central Time clock tooltip on footer ZONE row
  const footerMetaRows = document.querySelectorAll('.footer-meta p');
  footerMetaRows.forEach((row) => {
    const labelEl = row.querySelector('strong');
    const valEl = row.querySelector('span');
    if (!labelEl || !valEl || labelEl.textContent.trim().toUpperCase() !== 'ZONE') return;
    const updateZoneTooltip = () => {
      try {
        const nowStr = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/Chicago',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }).format(new Date());
        valEl.setAttribute('title', `Local time: ${nowStr} CT`);
      } catch (e) {
        // Ignore unsupported Intl options
      }
    };
    valEl.style.cursor = 'help';
    updateZoneTooltip();
    row.addEventListener('mouseenter', updateZoneTooltip);
    row.addEventListener('focusin', updateZoneTooltip);
  });

  // 4. Alt-key inspection loupe (hairline crosshair + viewport X/Y readout)
  let loupeEl = null;
  let loupeLineX = null;
  let loupeLineY = null;
  let loupeReadout = null;
  let loupeX = Math.round(window.innerWidth / 2);
  let loupeY = Math.round(window.innerHeight / 2);
  let loupeActive = false;

  function ensureLoupe() {
    if (loupeEl) return;
    loupeEl = document.createElement('div');
    loupeEl.className = 'loupe-overlay';
    loupeEl.setAttribute('aria-hidden', 'true');
    loupeLineX = document.createElement('div');
    loupeLineX.className = 'loupe-line-x';
    loupeLineY = document.createElement('div');
    loupeLineY.className = 'loupe-line-y';
    loupeReadout = document.createElement('div');
    loupeReadout.className = 'loupe-readout';
    loupeEl.appendChild(loupeLineX);
    loupeEl.appendChild(loupeLineY);
    loupeEl.appendChild(loupeReadout);
    body.appendChild(loupeEl);
  }

  function updateLoupePos() {
    if (!loupeActive || !loupeEl) return;
    loupeLineX.style.top = `${loupeY}px`;
    loupeLineY.style.left = `${loupeX}px`;
    loupeReadout.textContent = `X ${String(loupeX).padStart(4, ' ')} · Y ${String(loupeY).padStart(4, ' ')} · ${window.innerWidth}×${window.innerHeight}`;
  }

  function hideLoupe() {
    loupeActive = false;
    if (loupeEl) loupeEl.classList.remove('is-active');
  }

  window.addEventListener('mousemove', (e) => {
    loupeX = Math.round(e.clientX);
    loupeY = Math.round(e.clientY);
    if (loupeActive) updateLoupePos();
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Alt' || e.repeat || e.ctrlKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    ensureLoupe();
    loupeActive = true;
    updateLoupePos();
    loupeEl.classList.add('is-active');
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Alt') hideLoupe();
  });

  window.addEventListener('blur', hideLoupe);
});
