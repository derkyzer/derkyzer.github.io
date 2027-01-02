/* ============================================================================
   Reusable Accessible Media Lightbox (window.KyzerLightbox)
   Features:
   - 100% backward-compatible with [data-lightbox] and [data-lightbox-src]
   - Rich structured items: title, code, provenance badges, WIP Dev HUD pill,
     date, dimensions, dominantColor hint, palette swatches, tech specs, links
   - Keyboard: ArrowLeft/ArrowRight, Home/End, Escape, Tab/Shift+Tab focus trap
   - Touch swipe navigation + adjacent prev/next background preloading
   - Body/html scroll lock & exact focus restoration to triggering element
   - ARIA dialog semantics & polite live-region announcements
   ============================================================================ */

(() => {
  'use strict';

  const CONCEPT_LABEL = 'Design Target / Concept Mockup';
  const SYNTHETIC_LABEL = 'AI-Assisted Visual';
  const WIP_LABEL = 'WIP · Dev HUD';
  const SELECTOR = '[data-lightbox], [data-lightbox-src]';
  const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))$/i;

  let overlay = null;
  let dialog = null;
  let stageEl = null;
  let imgEl = null;
  let counterEl = null;
  let codeEl = null;
  let groupEl = null;
  let dateEl = null;
  let dimsEl = null;
  let titleEl = null;
  let captionEl = null;
  let badgesWrap = null;
  let badgeEl = null;
  let wipBadgeEl = null;
  let actionsEl = null;
  let detailsEl = null;
  let techEl = null;
  let paletteEl = null;
  let statusEl = null;
  let srStatusEl = null;
  let prevBtn = null;
  let nextBtn = null;
  let closeBtn = null;

  let items = [];
  let activeIndex = -1;
  let triggerEl = null;
  let activeOptions = {};
  let isOpen = false;
  let loadToken = 0;
  let touchStartX = null;
  let touchStartY = null;
  const preloadedUrls = new Set();

  function sanitizeHref(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
    return trimmed;
  }

  function isExternalHref(href) {
    return /^https?:\/\//i.test(href);
  }

  function resolveSystemNodeHref(raw) {
    const clean = sanitizeHref(raw);
    if (!clean) return '';
    if (
      isExternalHref(clean) ||
      clean.startsWith('/') ||
      clean.startsWith('./') ||
      clean.startsWith('../') ||
      clean.includes('systems/')
    ) {
      return clean;
    }
    return `systems/#${encodeURIComponent(clean)}`;
  }

  function sanitizeColor(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    return COLOR_RE.test(trimmed) ? trimmed : '';
  }

  function parsePositiveInt(val) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }

  function buildDom() {
    if (overlay) return;

    overlay = document.createElement('div');
    overlay.className = 'kyzer-lb';
    overlay.id = 'kyzerLightbox';
    overlay.setAttribute('aria-hidden', 'true');

    overlay.innerHTML = [
      '<div class="kyzer-lb-dialog" role="dialog" aria-modal="true" aria-labelledby="kyzerLbCaption" tabindex="-1">',
      '  <div class="kyzer-lb-topbar">',
      '    <div class="kyzer-lb-meta">',
      '      <span class="kyzer-lb-counter" id="kyzerLbCounter"></span>',
      '      <span class="kyzer-lb-code" id="kyzerLbCode" hidden></span>',
      '      <span class="kyzer-lb-group" id="kyzerLbGroup" hidden></span>',
      '      <span class="kyzer-lb-date" id="kyzerLbDate" hidden></span>',
      '      <span class="kyzer-lb-dims" id="kyzerLbDims" hidden></span>',
      '    </div>',
      '    <div class="kyzer-lb-controls">',
      '      <button type="button" class="kyzer-lb-btn" id="kyzerLbClose" aria-label="Close image viewer">Close ✕</button>',
      '    </div>',
      '  </div>',
      '  <div class="kyzer-lb-stage">',
      '    <button type="button" class="kyzer-lb-nav kyzer-lb-nav--prev" id="kyzerLbPrev" aria-label="Previous image">‹</button>',
      '    <img class="kyzer-lb-img" id="kyzerLbImg" alt="" decoding="async" />',
      '    <button type="button" class="kyzer-lb-nav kyzer-lb-nav--next" id="kyzerLbNext" aria-label="Next image">›</button>',
      '    <div class="kyzer-lb-status" id="kyzerLbStatus" aria-hidden="true"></div>',
      '    <div class="kyzer-lb-sr-only" id="kyzerLbSrStatus" role="status" aria-live="polite" aria-atomic="true"></div>',
      '  </div>',
      '  <div class="kyzer-lb-caption">',
      '    <div class="kyzer-lb-caption-top">',
      '      <div class="kyzer-lb-caption-main">',
      '        <div class="kyzer-lb-headline">',
      '          <div class="kyzer-lb-badges" id="kyzerLbBadges" hidden>',
      '            <span class="kyzer-lb-badge" id="kyzerLbBadge" hidden></span>',
      '            <span class="kyzer-lb-badge is-wip" id="kyzerLbWipBadge" hidden></span>',
      '          </div>',
      '          <h2 class="kyzer-lb-title" id="kyzerLbTitle" hidden></h2>',
      '        </div>',
      '        <p class="kyzer-lb-caption-text" id="kyzerLbCaption"></p>',
      '      </div>',
      '      <div class="kyzer-lb-side">',
      '        <div class="kyzer-lb-actions" id="kyzerLbActions" hidden></div>',
      '        <span class="kyzer-lb-hint" aria-hidden="true">← / → navigate · Home / End · Esc close</span>',
      '      </div>',
      '    </div>',
      '    <div class="kyzer-lb-details" id="kyzerLbDetails" hidden>',
      '      <div class="kyzer-lb-tech" id="kyzerLbTech" hidden></div>',
      '      <div class="kyzer-lb-palette" id="kyzerLbPalette" hidden></div>',
      '    </div>',
      '  </div>',
      '</div>',
    ].join('\n');

    document.body.appendChild(overlay);

    dialog = overlay.querySelector('.kyzer-lb-dialog');
    stageEl = overlay.querySelector('.kyzer-lb-stage');
    imgEl = overlay.querySelector('#kyzerLbImg');
    counterEl = overlay.querySelector('#kyzerLbCounter');
    codeEl = overlay.querySelector('#kyzerLbCode');
    groupEl = overlay.querySelector('#kyzerLbGroup');
    dateEl = overlay.querySelector('#kyzerLbDate');
    dimsEl = overlay.querySelector('#kyzerLbDims');
    titleEl = overlay.querySelector('#kyzerLbTitle');
    captionEl = overlay.querySelector('#kyzerLbCaption');
    badgesWrap = overlay.querySelector('#kyzerLbBadges');
    badgeEl = overlay.querySelector('#kyzerLbBadge');
    wipBadgeEl = overlay.querySelector('#kyzerLbWipBadge');
    actionsEl = overlay.querySelector('#kyzerLbActions');
    detailsEl = overlay.querySelector('#kyzerLbDetails');
    techEl = overlay.querySelector('#kyzerLbTech');
    paletteEl = overlay.querySelector('#kyzerLbPalette');
    statusEl = overlay.querySelector('#kyzerLbStatus');
    srStatusEl = overlay.querySelector('#kyzerLbSrStatus');
    prevBtn = overlay.querySelector('#kyzerLbPrev');
    nextBtn = overlay.querySelector('#kyzerLbNext');
    closeBtn = overlay.querySelector('#kyzerLbClose');

    // Backdrop click dismisses (only when clicking outside dialog)
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });

    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', () => step(-1));
    nextBtn.addEventListener('click', () => step(1));

    imgEl.addEventListener('load', () => {
      if (!isOpen) return;
      imgEl.classList.remove('is-loading', 'is-error');
      statusEl.textContent = '';
    });

    imgEl.addEventListener('error', () => {
      if (!isOpen) return;
      imgEl.classList.remove('is-loading');
      imgEl.classList.add('is-error');
      statusEl.textContent = 'FRAME UNAVAILABLE';
    });

    // Touch swipe for mobile navigation
    stageEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    stageEl.addEventListener(
      'touchend',
      (e) => {
        if (touchStartX === null || e.changedTouches.length !== 1 || items.length < 2) {
          touchStartX = null;
          touchStartY = null;
          return;
        }
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        touchStartX = null;
        touchStartY = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          step(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
  }

  function extractItem(el) {
    const innerImg = el.tagName === 'IMG' ? el : el.querySelector('img');
    const src =
      el.getAttribute('data-lightbox-src') ||
      (el.tagName === 'A' ? el.getAttribute('href') : null) ||
      (innerImg ? innerImg.currentSrc || innerImg.getAttribute('src') : '');
    const figure = el.closest('figure');
    const figcaption = figure ? figure.querySelector('figcaption') : null;
    const alt =
      el.getAttribute('data-lightbox-alt') ||
      (innerImg ? innerImg.getAttribute('alt') : '') ||
      '';
    const title = el.getAttribute('data-lightbox-title') || '';
    const caption =
      el.getAttribute('data-lightbox-caption') ||
      (figcaption ? figcaption.textContent.trim() : '') ||
      alt ||
      'Screenshot preview';
    const isConcept =
      el.getAttribute('data-lightbox-concept') === 'true' ||
      (figure && figure.getAttribute('data-lightbox-concept') === 'true');
    const synthetic =
      el.getAttribute('data-lightbox-synthetic') === 'true' ||
      (figure && figure.getAttribute('data-lightbox-synthetic') === 'true');
    const wip =
      el.getAttribute('data-lightbox-wip') === 'true' ||
      (figure && figure.getAttribute('data-lightbox-wip') === 'true');
    const rawBadge =
      el.getAttribute('data-lightbox-badge') ||
      (figure ? figure.getAttribute('data-lightbox-badge') : '') ||
      '';
    const badge = isConcept
      ? CONCEPT_LABEL
      : rawBadge || (synthetic ? SYNTHETIC_LABEL : '');
    const group =
      el.getAttribute('data-lightbox-group') ||
      el.getAttribute('data-lightbox') ||
      '';
    const code = el.getAttribute('data-lightbox-code') || '';
    const date = el.getAttribute('data-lightbox-date') || '';
    const width = parsePositiveInt(
      el.getAttribute('data-lightbox-width') || (innerImg ? innerImg.getAttribute('width') : 0)
    );
    const height = parsePositiveInt(
      el.getAttribute('data-lightbox-height') || (innerImg ? innerImg.getAttribute('height') : 0)
    );

    return {
      el,
      src,
      alt,
      title,
      code,
      caption,
      badge,
      isConcept,
      synthetic,
      wip,
      date,
      width,
      height,
      group,
    };
  }

  function collectGroup(el) {
    const group = el.getAttribute('data-lightbox-group') || el.getAttribute('data-lightbox') || '';
    const all = Array.from(document.querySelectorAll(SELECTOR));
    const matched = group
      ? all.filter((node) => {
          const g = node.getAttribute('data-lightbox-group') || node.getAttribute('data-lightbox') || '';
          return g === group;
        })
      : [el];
    const mapped = matched.map(extractItem).filter((item) => Boolean(item.src));
    const idx = Math.max(0, mapped.findIndex((item) => item.el === el));
    return { list: mapped, index: idx };
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function preloadUrl(url) {
    if (!url || preloadedUrls.has(url)) return;
    preloadedUrls.add(url);
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = url;
  }

  function preloadAdjacent(index) {
    if (items.length < 2) return;
    const prevIdx = (index - 1 + items.length) % items.length;
    const nextIdx = (index + 1) % items.length;
    const prevItem = items[prevIdx];
    const nextItem = items[nextIdx];
    if (nextItem) preloadUrl(nextItem.src || nextItem.full);
    if (prevIdx !== nextIdx && prevItem) preloadUrl(prevItem.src || prevItem.full);
  }

  function renderActionLink(href, label, isPrimary) {
    const safeHref = sanitizeHref(href);
    if (!safeHref) return null;
    const a = document.createElement('a');
    a.className = isPrimary ? 'kyzer-lb-action kyzer-lb-action--primary' : 'kyzer-lb-action';
    a.href = safeHref;
    a.textContent = label;
    if (isExternalHref(safeHref)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    return a;
  }

  function renderMeta(item) {
    const multi = items.length > 1;
    counterEl.textContent = multi
      ? `${pad2(activeIndex + 1)} / ${pad2(items.length)}`
      : '01 / 01';

    if (item.code) {
      codeEl.textContent = item.code;
      codeEl.hidden = false;
    } else {
      codeEl.textContent = '';
      codeEl.hidden = true;
    }

    const rawGroup = item.group && item.group !== 'true' ? String(item.group).trim() : '';
    const groupText = rawGroup
      ? (rawGroup.includes(' ') ? rawGroup.replace(/_+/g, ' ') : rawGroup.replace(/[-_]+/g, ' '))
      : '';
    if (groupText) {
      groupEl.textContent = groupText;
      groupEl.hidden = false;
    } else {
      groupEl.textContent = '';
      groupEl.hidden = true;
    }

    if (item.date) {
      dateEl.textContent = String(item.date);
      dateEl.hidden = false;
    } else {
      dateEl.textContent = '';
      dateEl.hidden = true;
    }

    const w = parsePositiveInt(item.width);
    const h = parsePositiveInt(item.height);
    if (w && h) {
      dimsEl.textContent = `${w} × ${h}`;
      dimsEl.hidden = false;
    } else {
      dimsEl.textContent = '';
      dimsEl.hidden = true;
    }
  }

  function renderBadges(item) {
    const isConcept = Boolean(item.isConcept);
    const isSynthetic = Boolean(item.synthetic);
    const rawBadge = item.badge || item.provenance || '';
    const primaryLabel = isConcept
      ? rawBadge || CONCEPT_LABEL
      : isSynthetic
      ? rawBadge || SYNTHETIC_LABEL
      : rawBadge;

    badgeEl.classList.remove('is-concept', 'is-synthetic', 'is-technical');
    if (primaryLabel) {
      badgeEl.textContent = primaryLabel;
      badgeEl.hidden = false;
      if (isConcept || /concept|design target/i.test(primaryLabel)) {
        badgeEl.classList.add('is-concept');
      } else if (isSynthetic || /ai-assisted|synthetic/i.test(primaryLabel)) {
        badgeEl.classList.add('is-synthetic');
      } else {
        badgeEl.classList.add('is-technical');
      }
    } else {
      badgeEl.textContent = '';
      badgeEl.hidden = true;
    }

    const showWip = Boolean(item.wip);
    if (showWip) {
      wipBadgeEl.textContent = WIP_LABEL;
      wipBadgeEl.hidden = false;
    } else {
      wipBadgeEl.textContent = '';
      wipBadgeEl.hidden = true;
    }

    badgesWrap.hidden = !primaryLabel && !showWip;
  }

  function renderLinks(item) {
    actionsEl.innerHTML = '';
    const links = item.links && typeof item.links === 'object' ? item.links : null;
    if (!links) {
      actionsEl.hidden = true;
      return;
    }

    const nodes = [];
    if (links.live) {
      const liveNode = renderActionLink(
        links.live,
        links.liveLabel || 'OPEN LIVE ↗',
        true
      );
      if (liveNode) nodes.push(liveNode);
    }
    if (links.project) {
      const projNode = renderActionLink(
        links.project,
        links.projectLabel || 'OPEN PROJECT ↗',
        false
      );
      if (projNode) nodes.push(projNode);
    }
    if (links.systemNode) {
      const sysHref = resolveSystemNodeHref(links.systemNode);
      const sysNode = renderActionLink(
        sysHref,
        links.systemNodeLabel || 'SYSTEMS GRAPH ↗',
        false
      );
      if (sysNode) nodes.push(sysNode);
    }

    if (nodes.length > 0) {
      nodes.forEach((n) => actionsEl.appendChild(n));
      actionsEl.hidden = false;
    } else {
      actionsEl.hidden = true;
    }
  }

  function renderDetails(item) {
    techEl.innerHTML = '';
    paletteEl.innerHTML = '';

    let hasTech = false;
    if (item.tech && typeof item.tech === 'object') {
      const entries = Object.entries(item.tech).filter(
        ([k, v]) => Boolean(k) && v !== undefined && v !== null && String(v).trim() !== ''
      );
      if (entries.length > 0) {
        hasTech = true;
        entries.forEach(([key, val]) => {
          const span = document.createElement('span');
          span.className = 'kyzer-lb-tech-item';

          const kEl = document.createElement('span');
          kEl.className = 'kyzer-lb-tech-key';
          kEl.textContent = `${key}:`;

          const vEl = document.createElement('span');
          vEl.className = 'kyzer-lb-tech-val';
          vEl.textContent = String(val);

          span.appendChild(kEl);
          span.appendChild(vEl);
          techEl.appendChild(span);
        });
      }
    }
    techEl.hidden = !hasTech;

    let hasPalette = false;
    if (Array.isArray(item.palette) && item.palette.length > 0) {
      const validColors = item.palette.map(sanitizeColor).filter(Boolean).slice(0, 8);
      if (validColors.length > 0) {
        hasPalette = true;
        validColors.forEach((color) => {
          const chip = document.createElement('span');
          chip.className = 'kyzer-lb-swatch';
          chip.style.setProperty('--swatch-color', color);
          chip.title = color;
          chip.setAttribute('aria-label', `Color ${color}`);
          paletteEl.appendChild(chip);
        });
      }
    }
    paletteEl.hidden = !hasPalette;

    detailsEl.hidden = !hasTech && !hasPalette;
  }

  function renderCurrent() {
    if (!overlay || activeIndex < 0 || activeIndex >= items.length) return;
    const item = items[activeIndex];
    const multi = items.length > 1;
    const src = item.src || item.full || item.thumb || '';

    renderMeta(item);
    renderBadges(item);
    renderLinks(item);
    renderDetails(item);

    prevBtn.hidden = !multi;
    nextBtn.hidden = !multi;

    if (item.title) {
      titleEl.textContent = item.title;
      titleEl.hidden = false;
      dialog.setAttribute('aria-labelledby', 'kyzerLbTitle');
      dialog.setAttribute('aria-describedby', 'kyzerLbCaption');
    } else {
      titleEl.textContent = '';
      titleEl.hidden = true;
      dialog.setAttribute('aria-labelledby', 'kyzerLbCaption');
      dialog.removeAttribute('aria-describedby');
    }

    captionEl.textContent = item.caption || item.alt || '';

    // Dominant color stage hint
    const hintColor = sanitizeColor(item.dominantColor);
    if (hintColor) {
      stageEl.style.setProperty('--lb-stage-hint', hintColor);
      stageEl.classList.add('has-color-hint');
    } else {
      stageEl.style.removeProperty('--lb-stage-hint');
      stageEl.classList.remove('has-color-hint');
    }

    // Screen-reader live status announcement
    const labelForSr = item.title || item.caption || item.alt || 'Image';
    srStatusEl.textContent = `Showing ${activeIndex + 1} of ${items.length}: ${labelForSr}`;

    // Load image with zero-delay handling when cached
    loadToken += 1;
    const currentToken = loadToken;
    imgEl.classList.remove('is-error');
    imgEl.alt = item.alt || item.title || item.caption || '';

    if (src) {
      imgEl.classList.add('is-loading');
      statusEl.textContent = 'DECODING FRAME…';
      imgEl.src = src;

      if (imgEl.complete && imgEl.naturalWidth > 0 && currentToken === loadToken) {
        imgEl.classList.remove('is-loading', 'is-error');
        statusEl.textContent = '';
      }
    } else {
      imgEl.removeAttribute('src');
      imgEl.classList.remove('is-loading');
      imgEl.classList.add('is-error');
      statusEl.textContent = 'FRAME UNAVAILABLE';
    }

    preloadAdjacent(activeIndex);
  }

  function notifyNavigate() {
    if (activeOptions && typeof activeOptions.onNavigate === 'function') {
      try {
        activeOptions.onNavigate(activeIndex, items[activeIndex]);
      } catch (_) {
        // Keep lightbox resilient if caller callback throws
      }
    }
  }

  function getFocusable() {
    if (!dialog) return [];
    return Array.from(
      dialog.querySelectorAll(
        'button:not([hidden]):not(:disabled), a[href]:not([hidden]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
  }

  function handleKeydown(e) {
    if (!isOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }

    if (e.key === 'ArrowLeft' && items.length > 1) {
      e.preventDefault();
      step(-1);
      return;
    }

    if (e.key === 'ArrowRight' && items.length > 1) {
      e.preventDefault();
      step(1);
      return;
    }

    if (e.key === 'Home' && items.length > 1) {
      e.preventDefault();
      goTo(0);
      return;
    }

    if (e.key === 'End' && items.length > 1) {
      e.preventDefault();
      goTo(items.length - 1);
      return;
    }

    if (e.key === 'Tab') {
      const focusable = getFocusable();
      if (focusable.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function open(list, index = 0, sourceTrigger = null, options = {}) {
    if (!Array.isArray(list) || list.length === 0) return;
    buildDom();

    items = list;
    activeIndex = Math.max(0, Math.min(index, list.length - 1));
    triggerEl = sourceTrigger || document.activeElement;
    activeOptions = options && typeof options === 'object' ? options : {};
    isOpen = true;

    renderCurrent();

    document.documentElement.classList.add('lb-scroll-lock');
    document.body.classList.add('lb-scroll-lock');
    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.add('is-open');

    document.addEventListener('keydown', handleKeydown, true);

    closeBtn.focus();
    notifyNavigate();
  }

  function goTo(targetIndex) {
    if (!isOpen || items.length < 2) return;
    const bounded = Math.max(0, Math.min(targetIndex, items.length - 1));
    if (bounded === activeIndex) return;
    activeIndex = bounded;
    renderCurrent();
    notifyNavigate();
  }

  function step(delta) {
    if (!isOpen || items.length < 2) return;
    activeIndex = (activeIndex + delta + items.length) % items.length;
    renderCurrent();
    notifyNavigate();
  }

  function close() {
    if (!isOpen || !overlay) return;
    isOpen = false;

    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('lb-scroll-lock');
    document.body.classList.remove('lb-scroll-lock');
    document.removeEventListener('keydown', handleKeydown, true);

    const onCloseCb = activeOptions && typeof activeOptions.onClose === 'function' ? activeOptions.onClose : null;
    activeOptions = {};

    const toRestore = triggerEl;
    triggerEl = null;
    if (toRestore && typeof toRestore.focus === 'function') {
      toRestore.focus();
    }

    if (onCloseCb) {
      try {
        onCloseCb();
      } catch (_) {
        // Keep close resilient
      }
    }
  }

  function bindTriggers() {
    const nodes = document.querySelectorAll(SELECTOR);
    nodes.forEach((el) => {
      if (el.dataset.lbBound === 'true') return;
      el.dataset.lbBound = 'true';
      el.classList.add('lightbox-trigger');

      const isNative = el.tagName === 'BUTTON' || (el.tagName === 'A' && el.hasAttribute('href'));
      if (!isNative) {
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const group = collectGroup(el);
            open(group.list, group.index, el);
          }
        });
      }

      el.addEventListener('click', (e) => {
        e.preventDefault();
        const group = collectGroup(el);
        open(group.list, group.index, el);
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindTriggers);
  } else {
    bindTriggers();
  }

  window.KyzerLightbox = {
    open,
    close,
    refresh: bindTriggers,
  };
})();
