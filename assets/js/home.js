document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  const heroLogo = document.getElementById('heroLogo');
  const heroFlourish = document.getElementById('heroFlourish') || document.querySelector('.hero-flourish');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function isReducedMotion() {
    return body.classList.contains('reduce-motion') || reducedMotionQuery.matches;
  }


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
    if (isReducedMotion()) return;

    const available = GLITCH_VARIANTS.filter(v => v !== lastGlitchVariant);
    const chosen = pickRandom(available) || 'glitch-chromatic';
    lastGlitchVariant = chosen;

    randomizeFlourishColors();

    if (chosen === 'glitch-cascade') {
      heroGlyphs.forEach((el, index) => {
        setTimeout(() => {
          if (isReducedMotion()) return;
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

    if (heroFlourish) {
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
    if (isReducedMotion()) return;

    const nextInterval = Math.floor(Math.random() * 4000) + 5500;
    heroGlitchTimer = setTimeout(() => {
      heroGlitchTimer = null;
      if (!isReducedMotion()) {
        triggerHeroGlitch();
        scheduleNextHeroGlitch();
      }
    }, nextInterval);
  }

  function syncHeroMotionState() {
    if (isReducedMotion()) {
      stopHeroGlitchTimer();
      heroGlyphs.forEach(clearGlitchClasses);
      if (heroFlourish) heroFlourish.classList.remove('flourish-flicker');
    } else if (heroGlitchTimer === null) {
      scheduleNextHeroGlitch();
    }
  }

  syncHeroMotionState();

  const a11yReduceMotionCheckbox = document.getElementById('a11yReduceMotion');
  if (a11yReduceMotionCheckbox) {
    a11yReduceMotionCheckbox.addEventListener('change', syncHeroMotionState);
  }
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
      heroFlourish.classList.add('is-active');
    });
    heroLogo.addEventListener('mouseleave', () => {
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
      const cueHeight = cueTarget.offsetHeight || 50;
      const rawCenter = heroRect.bottom + (contentTop - heroRect.bottom) / 2;
      const minTop = Math.round(heroRect.bottom + 8);
      const maxTop = Math.round(contentTop - cueHeight - 10);
      const cueTop = maxTop >= minTop
        ? Math.max(minTop, Math.min(maxTop, Math.round(rawCenter - cueHeight / 2)))
        : Math.max(minTop, Math.round(rawCenter - cueHeight / 2));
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

  function updateHero() {
    if (!heroLogo) return;

    const sy = window.scrollY;
    const snapPoint = getTargetSnapPoint();
    const maxScroll = Math.max(100, snapPoint);
    const t = Math.min(Math.max(sy / maxScroll, 0), 1);

    const availableHeroHeight = Math.max(200, stableViewportHeight - PEEK_OFFSET);
    const startY = Math.max(65, (availableHeroHeight / 2) - 24);
    const endY = 60 / 2;
    const currentY = startY + (endY - startY) * t;

    const containerWidth = Math.min(320, window.innerWidth * 0.68);
    const startWidth = Math.min(1710, Math.max(360, window.innerWidth * 0.893));
    const width = startWidth * (1 - t) + containerWidth * t;

    const baseScale = Math.min(1.66, Math.max(1.14, (window.innerWidth * 0.893) / 505));
    const scale = baseScale * (1 - t) + 0.5 * t;

    heroLogo.style.position = 'fixed';
    heroLogo.style.left = '50%';
    heroLogo.style.top = currentY + 'px';
    heroLogo.style.transform = `translate3d(-50%, -50%, 0) scale(${scale})`;
    heroLogo.style.width = `${width}px`;

    // Reversed W E B visibility: visible when hero is expanded, fades before entering top bar
    if (glyphW && glyphE && glyphB) {
      const weberFade = Math.max(0, Math.min(1, 1 - (t / 0.55)));
      const opacityStr = weberFade.toFixed(2);
      glyphW.style.opacity = opacityStr;
      glyphE.style.opacity = opacityStr;
      glyphB.style.opacity = opacityStr;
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
  updateHero();
  measureHeroLayout();

  window.addEventListener('scroll', () => scheduleHeroUpdate(false), { passive: true });
  window.addEventListener('resize', () => {
    const geometryChanged = updateStableViewportHeight(false);
    updateFlourishGeometry();
    if (geometryChanged) {
      scheduleHeroUpdate(true);
    }
  }, { passive: true });
  window.addEventListener('orientationchange', () => {
    updateStableViewportHeight(true);
    updateFlourishGeometry();
    scheduleHeroUpdate(true);
  }, { passive: true });
  window.addEventListener('load', () => {
    updateStableViewportHeight(false);
    scheduleHeroUpdate(true);
  }, { passive: true });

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


  // Featured Projects Loader (03 · FEATURED) — safe DOM rendering with static fallback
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

  function normalizeAccent(accent) {
    if (accent === 'magenta' || accent === 'yellow' || accent === 'cyan') return accent;
    return 'cyan';
  }

  function buildFeaturedCard(project, index = 0) {
    const cycleAccents = ['cyan', 'magenta', 'yellow'];
    const accent = cycleAccents[index % cycleAccents.length];

    const card = document.createElement('article');
    card.className = 'featured-card panel-inset';

    const imageLink = sanitizeUrl(project.image);
    if (imageLink) {
      const img = document.createElement('img');
      img.className = 'featured-card-media';
      img.src = imageLink.href;
      img.alt = typeof project.title === 'string' ? project.title : 'Featured project preview';
      img.loading = 'lazy';
      card.appendChild(img);
    }

    const top = document.createElement('div');
    top.className = 'featured-card-top';

    const eyebrow = document.createElement('span');
    eyebrow.className = 'featured-eyebrow';
    eyebrow.textContent = typeof project.eyebrow === 'string' ? project.eyebrow : 'Featured';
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
    title.textContent = typeof project.title === 'string' ? project.title : 'Untitled Project';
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
      const label = typeof project.title === 'string' && project.title.trim()
        ? `Open ${project.title.trim()} `
        : 'View project ';
      primaryBtn.appendChild(document.createTextNode(label));

      const arrow = document.createElement('span');
      arrow.className = 'arrow';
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
      arrow.textContent = '↗';
      repoBtn.appendChild(arrow);
      actions.appendChild(repoBtn);
    }

    if (actions.children.length > 0) {
      card.appendChild(actions);
    }

    return card;
  }

  async function loadFeaturedProjects() {
    if (!featuredGrid || typeof fetch !== 'function') return;
    try {
      const res = await fetch('./data/projects.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data)) return;

      const featured = data.filter(item => item && item.featured === true);
      if (featured.length === 0) return;

      const fragment = document.createDocumentFragment();
      featured.forEach((project, idx) => {
        fragment.appendChild(buildFeaturedCard(project, idx));
      });
      featuredGrid.replaceChildren(fragment);
    } catch (_) {
      // Keep static fallback cards when offline or opened via file://
    }
  }

  loadFeaturedProjects();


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
