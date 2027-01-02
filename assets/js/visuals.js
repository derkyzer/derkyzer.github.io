/* ==========================================================================
   KYZER Unified Visuals Gallery Controller (/visuals/)
   - Loads ../data/visuals-manifest.v1.json (cache: 'no-cache')
   - Category filtering with live counts, aria-pressed, and aria-live announcements
   - URL sync: ?cat=<id> & ?item=<id> via history.replaceState
   - Integrates with window.KyzerMediaFrame & window.KyzerLightbox
   - Zero nested interactive controls, graceful empty & error states
   ========================================================================== */

(() => {
  'use strict';

  const MANIFEST_URL = '../data/visuals-manifest.v1.json';
  const SITE_ROOT = '../';

  const DEFAULT_CATEGORIES = [
    { id: 'photo', label: 'PHOTOGRAPHY' },
    { id: 'art', label: 'ART' },
    { id: 'render', label: 'RENDERS' },
    { id: 'shader', label: 'SHADERS' },
  ];

  const EMPTY_COPY = {
    photo: {
      code: '00 · PHOTOGRAPHY STANDBY',
      title: 'No Photography Published Yet',
      desc: 'EXIF-stripped photography is incoming. Every published photograph passes the local metadata gate before entering this archive—no placeholder stock imagery is substituted in its place.',
    },
    art: {
      code: '00 · ART STANDBY',
      title: 'No Artwork Published Yet',
      desc: 'No artwork frames are currently published in this channel.',
    },
    render: {
      code: '00 · RENDERS STANDBY',
      title: 'No Engine Captures Published Yet',
      desc: 'No in-engine renders are currently published in this channel.',
    },
    shader: {
      code: '00 · SHADERS STANDBY',
      title: 'No Shader Stills Published Yet',
      desc: 'No GLSL shader captures are currently published in this channel.',
    },
    all: {
      code: '00 · ARCHIVE EMPTY',
      title: 'No Visuals Published Yet',
      desc: 'The visuals manifest does not contain any published items yet.',
    },
  };

  const chipsEl = document.getElementById('visualsFilterChips');
  const countReadoutEl = document.getElementById('visualsCountReadout');
  const liveRegionEl = document.getElementById('visualsLiveRegion');
  const gridEl = document.getElementById('visualsGrid');
  const emptyEl = document.getElementById('visualsEmpty');
  const emptyCodeEl = document.getElementById('visualsEmptyCode');
  const emptyTitleEl = document.getElementById('visualsEmptyTitle');
  const emptyDescEl = document.getElementById('visualsEmptyDesc');
  const resetFilterBtn = document.getElementById('visualsResetFilterBtn');
  const errorEl = document.getElementById('visualsError');
  const errorMsgEl = document.getElementById('visualsErrorMsg');
  const retryBtn = document.getElementById('visualsRetryBtn');

  if (!gridEl || !chipsEl) return;

  let manifest = null;
  let categories = DEFAULT_CATEGORIES.slice();
  let allItems = [];
  let filteredItems = [];
  let activeCategory = 'all';
  let activeItemId = null;

  function resolveAssetUrl(path, assetBase) {
    if (!path || typeof path !== 'string') return '';
    const trimmed = path.trim();
    if (!trimmed) return '';
    if (/^(?:https?:|data:|blob:|\/)/i.test(trimmed)) return trimmed;

    const base = typeof assetBase === 'string' ? assetBase.trim() : '';
    if (base) {
      return base.replace(/\/+$/, '') + '/' + trimmed.replace(/^\/+/, '');
    }
    if (trimmed.startsWith('../')) return trimmed;
    return SITE_ROOT + trimmed.replace(/^\.\//, '');
  }

  function resolveSiteLink(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed) return '';
    if (/^(?:https?:|mailto:|tel:|#|\/)/i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('../')) return trimmed;
    return SITE_ROOT + trimmed.replace(/^\.\//, '');
  }

  function resolveSystemNodeLink(nodeRef) {
    if (!nodeRef || typeof nodeRef !== 'string') return '';
    const trimmed = nodeRef.trim();
    if (!trimmed) return '';
    if (/^(?:https?:|\/|\.\.\/)/i.test(trimmed)) return trimmed;
    if (trimmed.includes('/') || trimmed.includes('?') || trimmed.includes('#')) {
      return resolveSiteLink(trimmed);
    }
    return SITE_ROOT + 'systems/?node=' + encodeURIComponent(trimmed);
  }

  function isExternalUrl(url) {
    return /^https?:\/\//i.test(String(url || ''));
  }

  function getFrameStatus(category) {
    switch (category) {
      case 'shader':
        return 'BUFFERING PREVIEW';
      case 'render':
        return 'RESOLVING CAPTURE';
      case 'art':
      case 'photo':
      default:
        return 'DECODING FRAME…';
    }
  }

  function getAspectCss(item) {
    if (item && Number(item.width) > 0 && Number(item.height) > 0) {
      return `${Number(item.width)} / ${Number(item.height)}`;
    }
    if (item && typeof item.aspect === 'string' && item.aspect.includes(':')) {
      const parts = item.aspect.split(':').map((p) => Number(p.trim()));
      if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
        return `${parts[0]} / ${parts[1]}`;
      }
    }
    return '16 / 9';
  }

  function getProvenanceKind(item) {
    const prov = String((item && item.provenance) || '').toLowerCase();
    if ((item && item.isConcept) || /concept|design target|mockup/.test(prov)) {
      return 'concept';
    }
    if ((item && item.synthetic) || /ai-assisted|synthetic|generated/.test(prov)) {
      return 'synthetic';
    }
    if (/prototype|in-engine|engine/.test(prov) || (item && item.category === 'render')) {
      return 'prototype';
    }
    return 'tech';
  }

  function getCategoryLabel(catId) {
    if (catId === 'all') return 'All';
    const found = categories.find((c) => c.id === catId);
    if (found && found.label) {
      return found.label.charAt(0) + found.label.slice(1).toLowerCase();
    }
    return catId;
  }

  function syncUrlState() {
    try {
      const url = new URL(window.location.href);
      if (activeCategory && activeCategory !== 'all') {
        url.searchParams.set('cat', activeCategory);
      } else {
        url.searchParams.delete('cat');
      }

      if (activeItemId) {
        url.searchParams.set('item', activeItemId);
      } else {
        url.searchParams.delete('item');
      }

      const next = url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '') + url.hash;
      window.history.replaceState(null, '', next);
    } catch (e) {
      // Ignore URL update errors in restricted contexts
    }
  }

  function announce(message) {
    if (!liveRegionEl) return;
    liveRegionEl.textContent = '';
    window.requestAnimationFrame(() => {
      liveRegionEl.textContent = message;
    });
  }

  function computeCategoryCounts() {
    const counts = { all: allItems.length };
    categories.forEach((cat) => {
      counts[cat.id] = 0;
    });
    allItems.forEach((item) => {
      if (item.category && Object.prototype.hasOwnProperty.call(counts, item.category)) {
        counts[item.category] += 1;
      } else if (item.category) {
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
    });
    return counts;
  }

  function renderChips() {
    const counts = computeCategoryCounts();
    const frag = document.createDocumentFragment();

    const chipDefs = [{ id: 'all', label: 'ALL' }, ...categories];

    chipDefs.forEach((def) => {
      const count = counts[def.id] || 0;
      const isActive = activeCategory === def.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vis-chip' + (isActive ? ' is-active' : '') + (count === 0 ? ' is-empty' : '');
      btn.dataset.category = def.id;
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');

      const labelSpan = document.createElement('span');
      labelSpan.className = 'vis-chip-label';
      labelSpan.textContent = def.label;

      const sepSpan = document.createElement('span');
      sepSpan.className = 'vis-chip-sep';
      sepSpan.setAttribute('aria-hidden', 'true');
      sepSpan.textContent = '·';

      const countSpan = document.createElement('span');
      countSpan.className = 'vis-chip-count';
      countSpan.textContent = String(count);

      btn.appendChild(labelSpan);
      btn.appendChild(sepSpan);
      btn.appendChild(countSpan);

      btn.addEventListener('click', () => {
        if (activeCategory === def.id) return;
        setCategory(def.id, true);
      });

      frag.appendChild(btn);
    });

    chipsEl.innerHTML = '';
    chipsEl.appendChild(frag);
  }

  function updateChipStates() {
    const buttons = chipsEl.querySelectorAll('.vis-chip');
    buttons.forEach((btn) => {
      const isActive = btn.dataset.category === activeCategory;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function toLightboxItem(item) {
    const assetBase = manifest ? manifest.assetBase : '';
    const thumbUrl = resolveAssetUrl(item.thumb, assetBase);
    const fullUrl = resolveAssetUrl(item.full || item.thumb, assetBase);
    const prov = item.provenance || '';
    const isConcept = Boolean(item.isConcept || /concept|design target|mockup/i.test(prov));

    const resolvedLinks = {};
    if (item.links && typeof item.links === 'object') {
      if (item.links.live) {
        resolvedLinks.live = resolveSiteLink(item.links.live);
        if (item.links.liveLabel) resolvedLinks.liveLabel = item.links.liveLabel;
      }
      if (item.links.project) {
        resolvedLinks.project = resolveSiteLink(item.links.project);
        if (item.links.projectLabel) resolvedLinks.projectLabel = item.links.projectLabel;
      }
      if (item.links.systemNode) {
        resolvedLinks.systemNode = resolveSystemNodeLink(item.links.systemNode);
      }
    }

    return {
      id: item.id,
      src: fullUrl,
      thumb: thumbUrl,
      alt: item.alt || item.title || '',
      title: item.title || '',
      code: item.code || '',
      caption: item.caption || item.alt || '',
      group: getCategoryLabel(item.category),
      badge: prov,
      isConcept,
      synthetic: Boolean(item.synthetic),
      wip: Boolean(item.wip),
      date: item.date || '',
      width: item.width || 0,
      height: item.height || 0,
      dominantColor: item.dominantColor || '',
      palette: Array.isArray(item.palette) ? item.palette : [],
      tags: Array.isArray(item.tags) ? item.tags : [],
      tech: item.tech && typeof item.tech === 'object' ? item.tech : null,
      links: Object.keys(resolvedLinks).length > 0 ? resolvedLinks : null,
    };
  }

  function openLightboxAt(index, triggerBtn) {
    if (!window.KyzerLightbox || typeof window.KyzerLightbox.open !== 'function') return;
    if (index < 0 || index >= filteredItems.length) return;

    const lbItems = filteredItems.map(toLightboxItem);
    const chosen = filteredItems[index];
    activeItemId = chosen ? chosen.id : null;
    syncUrlState();

    window.KyzerLightbox.open(lbItems, index, triggerBtn || null, {
      onNavigate: (nextIndex, lbItem) => {
        const current = (lbItem && lbItem.id) ? lbItem : filteredItems[nextIndex];
        activeItemId = current ? current.id : null;
        syncUrlState();
      },
      onClose: () => {
        activeItemId = null;
        syncUrlState();
      },
    });
  }

  function buildCard(item, index) {
    const assetBase = manifest ? manifest.assetBase : '';
    const thumbUrl = resolveAssetUrl(item.thumb, assetBase);
    const frameStatus = getFrameStatus(item.category);
    const aspectCss = getAspectCss(item);
    const dominantBg = item.dominantColor || '';
    const span = Number(item.span) === 2 ? 2 : 1;

    const card = document.createElement('article');
    card.className = 'visual-card tech-panel glow-container' + (span === 2 ? ' is-span-2' : '');
    card.dataset.category = item.category || '';
    card.dataset.itemId = item.id || '';
    card.dataset.span = String(span);

    // Primary trigger button (wraps media frame + metadata body — NO nested links inside!)
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'visual-card-trigger';
    trigger.dataset.itemId = item.id || '';
    trigger.setAttribute(
      'aria-label',
      `Inspect ${item.title || 'visual'}${item.code ? ' (' + item.code + ')' : ''} in full-size viewer`
    );

    // Media wrapper with exact KyzerMediaFrame contract
    const mediaWrap = document.createElement('div');
    mediaWrap.className = 'visual-card-media';

    const frame = document.createElement('div');
    frame.className = 'kyzer-frame';
    frame.setAttribute('data-media-frame', '');
    frame.setAttribute('data-frame-status', frameStatus);
    frame.style.aspectRatio = aspectCss;
    if (dominantBg) {
      frame.style.setProperty('--frame-bg', dominantBg);
    }

    const img = document.createElement('img');
    img.src = thumbUrl;
    img.alt = item.alt || item.title || '';
    if (Number(item.width) > 0) img.width = Number(item.width);
    if (Number(item.height) > 0) img.height = Number(item.height);
    img.loading = index < 3 ? 'eager' : 'lazy';
    img.decoding = 'async';

    const skeleton = document.createElement('div');
    skeleton.className = 'kyzer-frame-skeleton';
    skeleton.setAttribute('aria-hidden', 'true');

    const scanline = document.createElement('span');
    scanline.className = 'kyzer-frame-scanline';

    const statusLabel = document.createElement('span');
    statusLabel.className = 'kyzer-frame-label mono';
    statusLabel.textContent = frameStatus;

    skeleton.appendChild(scanline);
    skeleton.appendChild(statusLabel);

    const errBox = document.createElement('div');
    errBox.className = 'kyzer-frame-error';
    errBox.setAttribute('role', 'status');
    errBox.hidden = true;

    const errCode = document.createElement('span');
    errCode.className = 'kyzer-frame-error-code mono';
    errCode.textContent = 'FRAME UNAVAILABLE';
    errBox.appendChild(errCode);

    frame.appendChild(img);
    frame.appendChild(skeleton);
    frame.appendChild(errBox);

    const inspectTag = document.createElement('span');
    inspectTag.className = 'visual-card-inspect';
    inspectTag.setAttribute('aria-hidden', 'true');
    inspectTag.textContent = 'INSPECT ⤢';

    mediaWrap.appendChild(frame);
    mediaWrap.appendChild(inspectTag);

    // Body: top meta line, title, 1-2 line caption
    const body = document.createElement('div');
    body.className = 'visual-card-body';

    const metaRow = document.createElement('div');
    metaRow.className = 'visual-card-meta';

    if (item.code) {
      const codeSpan = document.createElement('span');
      codeSpan.className = 'visual-card-code';
      codeSpan.textContent = item.code;
      metaRow.appendChild(codeSpan);
    }

    if (item.provenance) {
      const provBadge = document.createElement('span');
      provBadge.className = 'vis-provenance';
      provBadge.dataset.kind = getProvenanceKind(item);
      provBadge.textContent = item.provenance;
      metaRow.appendChild(provBadge);
    }

    if (item.wip === true) {
      const wipPill = document.createElement('span');
      wipPill.className = 'vis-wip-pill';
      wipPill.textContent = 'WIP · DEV HUD';
      metaRow.appendChild(wipPill);
    }

    const titleEl = document.createElement('h2');
    titleEl.className = 'visual-card-title';
    titleEl.textContent = item.title || 'Untitled Frame';

    body.appendChild(metaRow);
    body.appendChild(titleEl);

    if (item.caption) {
      const captionEl = document.createElement('p');
      captionEl.className = 'visual-card-caption';
      captionEl.textContent = item.caption;
      body.appendChild(captionEl);
    }

    trigger.appendChild(mediaWrap);
    trigger.appendChild(body);
    trigger.addEventListener('click', () => {
      openLightboxAt(index, trigger);
    });

    card.appendChild(trigger);

    // Sibling Footer Row (outside trigger button — zero nested interactive controls!)
    const footer = document.createElement('div');
    footer.className = 'visual-card-footer';

    const specs = document.createElement('div');
    specs.className = 'visual-card-specs mono';

    const specParts = [];
    if (item.date) specParts.push(item.date);
    if (Number(item.width) > 0 && Number(item.height) > 0) {
      specParts.push(`${Number(item.width)}×${Number(item.height)}`);
    } else if (item.aspect) {
      specParts.push(item.aspect);
    }

    specParts.forEach((part, partIdx) => {
      if (partIdx > 0) {
        const sep = document.createElement('span');
        sep.className = 'visual-card-spec-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        specs.appendChild(sep);
      }
      const sp = document.createElement('span');
      sp.textContent = part;
      specs.appendChild(sp);
    });

    footer.appendChild(specs);

    const actions = document.createElement('div');
    actions.className = 'visual-card-actions';

    if (item.links && item.links.live) {
      const liveHref = resolveSiteLink(item.links.live);
      const liveLink = document.createElement('a');
      liveLink.className = 'vis-action-link vis-action-live';
      liveLink.href = liveHref;
      if (isExternalUrl(liveHref)) {
        liveLink.target = '_blank';
        liveLink.rel = 'noopener noreferrer';
      }
      liveLink.textContent = item.links.liveLabel || 'LIVE SHADER ↗';
      actions.appendChild(liveLink);
    } else if (item.links && item.links.project) {
      const projHref = resolveSiteLink(item.links.project);
      const projLink = document.createElement('a');
      projLink.className = 'vis-action-link vis-action-project';
      projLink.href = projHref;
      if (isExternalUrl(projHref)) {
        projLink.target = '_blank';
        projLink.rel = 'noopener noreferrer';
      }
      projLink.textContent = item.links.projectLabel || 'PROJECT ↗';
      actions.appendChild(projLink);
    }

    if (actions.childNodes.length > 0) {
      footer.appendChild(actions);
    }

    card.appendChild(footer);
    return card;
  }

  function renderGrid(shouldAnnounce) {
    filteredItems = activeCategory === 'all'
      ? allItems.slice()
      : allItems.filter((item) => item.category === activeCategory);

    if (errorEl) errorEl.hidden = true;
    gridEl.setAttribute('aria-busy', 'false');

    const totalCount = allItems.length;
    const shownCount = filteredItems.length;
    const catName = getCategoryLabel(activeCategory);

    if (countReadoutEl) {
      countReadoutEl.textContent = activeCategory === 'all'
        ? `${shownCount} ${shownCount === 1 ? 'FRAME' : 'FRAMES'}`
        : `${shownCount} / ${totalCount} IN ${catName.toUpperCase()}`;
    }

    if (shownCount === 0) {
      gridEl.innerHTML = '';
      gridEl.hidden = true;
      if (emptyEl) {
        const copy = EMPTY_COPY[activeCategory] || EMPTY_COPY.all;
        if (emptyCodeEl) emptyCodeEl.textContent = copy.code;
        if (emptyTitleEl) emptyTitleEl.textContent = copy.title;
        if (emptyDescEl) emptyDescEl.textContent = copy.desc;
        if (resetFilterBtn) {
          resetFilterBtn.hidden = activeCategory === 'all';
        }
        emptyEl.hidden = false;
      }
      if (shouldAnnounce) {
        announce(`Showing 0 items in ${catName}. No visuals published in this category yet.`);
      }
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    gridEl.hidden = false;

    const frag = document.createDocumentFragment();
    filteredItems.forEach((item, idx) => {
      frag.appendChild(buildCard(item, idx));
    });

    gridEl.innerHTML = '';
    gridEl.appendChild(frag);

    if (window.KyzerMediaFrame && typeof window.KyzerMediaFrame.bind === 'function') {
      window.KyzerMediaFrame.bind(gridEl);
    }

    if (shouldAnnounce) {
      announce(
        activeCategory === 'all'
          ? `Showing all ${shownCount} visuals.`
          : `Showing ${shownCount} ${shownCount === 1 ? 'visual' : 'visuals'} in ${catName}.`
      );
    }
  }

  function setCategory(catId, shouldAnnounce) {
    const validIds = new Set(['all', ...categories.map((c) => c.id)]);
    activeCategory = validIds.has(catId) ? catId : 'all';
    updateChipStates();
    renderGrid(Boolean(shouldAnnounce));
    syncUrlState();
  }

  function showLoadError(err) {
    gridEl.setAttribute('aria-busy', 'false');
    gridEl.innerHTML = '';
    gridEl.hidden = true;
    if (emptyEl) emptyEl.hidden = true;
    if (countReadoutEl) countReadoutEl.textContent = 'ARCHIVE UNAVAILABLE';
    if (errorEl) {
      if (errorMsgEl) {
        const detail = err && err.message ? ` (${err.message})` : '';
        errorMsgEl.textContent = `Unable to load visuals-manifest.v1.json${detail}. Serve the site over HTTP or retry.`;
      }
      errorEl.hidden = false;
    }
  }

  async function loadManifest() {
    if (errorEl) errorEl.hidden = true;
    if (emptyEl) emptyEl.hidden = true;
    gridEl.hidden = false;
    gridEl.setAttribute('aria-busy', 'true');

    try {
      const res = await fetch(MANIFEST_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      if (!data || !Array.isArray(data.items)) {
        throw new Error('Invalid visuals manifest schema');
      }

      manifest = data;
      categories = Array.isArray(data.categories) && data.categories.length > 0
        ? data.categories.map((c) => ({
            id: String(c.id || '').toLowerCase(),
            label: String(c.label || c.id || '').toUpperCase(),
          })).filter((c) => Boolean(c.id))
        : DEFAULT_CATEGORIES.slice();
      allItems = data.items;

      // Read URL state (?cat=... & ?item=...)
      let requestedCat = 'all';
      let requestedItem = null;
      try {
        const params = new URLSearchParams(window.location.search);
        const catParam = (params.get('cat') || '').trim().toLowerCase();
        const validIds = new Set(['all', ...categories.map((c) => c.id)]);
        if (validIds.has(catParam)) {
          requestedCat = catParam;
        }
        const itemParam = (params.get('item') || '').trim();
        if (itemParam) {
          requestedItem = itemParam;
        }
      } catch (e) {
        // Ignore URL parsing errors
      }

      activeCategory = requestedCat;

      // If deep-linking to an item outside the requested category, switch to 'all' so the item opens cleanly
      if (requestedItem) {
        const target = allItems.find((it) => it.id === requestedItem);
        if (target && activeCategory !== 'all' && target.category !== activeCategory) {
          activeCategory = 'all';
        }
      }

      renderChips();
      renderGrid(false);

      // Deep-link open in Lightbox
      if (requestedItem) {
        const idx = filteredItems.findIndex((it) => it.id === requestedItem);
        if (idx >= 0) {
          const triggerBtn = gridEl.querySelector(`.visual-card-trigger[data-item-id="${CSS.escape ? CSS.escape(requestedItem) : requestedItem.replace(/"/g, '\\"')}"]`);
          openLightboxAt(idx, triggerBtn);
        }
      }
    } catch (err) {
      showLoadError(err);
    }
  }

  if (resetFilterBtn) {
    resetFilterBtn.addEventListener('click', () => {
      setCategory('all', true);
      const allChip = chipsEl.querySelector('.vis-chip[data-category="all"]');
      if (allChip) allChip.focus();
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      loadManifest();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadManifest);
  } else {
    loadManifest();
  }
})();
