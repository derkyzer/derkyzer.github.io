/* KYZER Tactical Command Palette
 * Zero-dependency, lazy-loaded, accessible monospace overlay.
 * Triggers: Ctrl+K / Cmd+K, '/' (outside editable fields), [data-open-palette].
 */
(() => {
  'use strict';

  if (window.__KYZER_PALETTE_INIT) return;
  window.__KYZER_PALETTE_INIT = true;

  const USERNAME = 'derkyzer';
  const SUBSTACK_RSS = 'https://derkyzer.substack.com/feed';
  const REPOS_CACHE_KEY = 'kyzer_gh_repos_v1';
  const BLOG_CACHE_KEY = 'kyzer_blog_rss_v1';
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const MAX_EMPTY_ITEMS = 24;
  const MAX_SEARCH_ITEMS = 40;

  const GROUP_ORDER = ['ACTIONS', 'PROJECTS', 'VISUALS', 'TOOLS', 'REPOS', 'NOTES', 'LINKS'];
  const GROUP_ACCENT = {
    ACTIONS: 'cyan',
    PROJECTS: 'cyan',
    VISUALS: 'magenta',
    TOOLS: 'cyan',
    REPOS: 'cyan',
    NOTES: 'magenta',
    LINKS: 'yellow'
  };

  // Resolve site root from script location (assets/js/command-palette.js -> ../../)
  function detectRootUrl() {
    let scriptEl = document.currentScript;
    if (!scriptEl || !scriptEl.src) {
      const scripts = document.querySelectorAll('script[src*="command-palette.js"]');
      if (scripts.length > 0) scriptEl = scripts[scripts.length - 1];
    }
    if (scriptEl && scriptEl.src) {
      try {
        return new URL('../../', scriptEl.src).href;
      } catch {
        // Fallback below
      }
    }
    try {
      return new URL('/', window.location.href).href;
    } catch {
      return '/';
    }
  }

  const ROOT_URL = detectRootUrl();

  function resolveRoot(relPath) {
    const clean = typeof relPath === 'string' ? relPath.replace(/^\.?\//, '') : '';
    try {
      return new URL(clean, ROOT_URL).href;
    } catch {
      return `/${clean}`;
    }
  }

  function safeHttpUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const url = new URL(raw.trim());
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.href;
      }
    } catch {
      return null;
    }
    return null;
  }

  function resolveItemUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      const href = safeHttpUrl(trimmed);
      return href ? { href, external: true } : null;
    }
    if (/^mailto:/i.test(trimmed)) {
      return { href: trimmed, external: false };
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      return null;
    }
    const clean = trimmed.replace(/^\/+/, '').replace(/^\.\//, '');
    return { href: resolveRoot(clean), external: false };
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (typeof el.closest === 'function') {
      return Boolean(el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
    }
    return false;
  }

  function readCache(key, mode) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== 'number') return null;
      if (Date.now() - parsed.ts > CACHE_TTL_MS) {
        sessionStorage.removeItem(key);
        return null;
      }
      const value = mode === 'items'
        ? (parsed.items || parsed.data)
        : (parsed.data || parsed.items);
      return Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  }

  function writeCache(key, payload) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), ...payload }));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function stripHtml(html) {
    if (typeof html !== 'string' || !html) return '';
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      doc.querySelectorAll('script, style, iframe, object, embed').forEach((el) => el.remove());
      const text = ((doc.body && doc.body.textContent) || '').replace(/\s+/g, ' ').trim();
      return text.length > 140 ? `${text.slice(0, 140).trimEnd()}...` : text;
    } catch {
      return '';
    }
  }

  function formatShortDate(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase();
  }

  function isHiddenToolPath(toolPath) {
    if (typeof toolPath !== 'string') return true;
    return toolPath.split('/').some((seg) => seg.startsWith('_'));
  }

  function getCurrentThemeIsDark() {
    if (document.body && document.body.classList.contains('dark-mode')) return true;
    if (document.documentElement.getAttribute('data-theme') === 'light') return false;
    return localStorage.getItem('kyzer_theme') !== 'light';
  }

  function toggleTheme() {
    if (typeof window.KYZER_TOGGLE_THEME === 'function') {
      window.KYZER_TOGGLE_THEME();
      return getCurrentThemeIsDark();
    }
    const body = document.body;
    body.classList.toggle('dark-mode');
    body.removeAttribute('style');
    const isDark = body.classList.contains('dark-mode');
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    try {
      localStorage.setItem('kyzer_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('themechange', { detail: { isDark } }));
    return isDark;
  }

  function getReducedMotionActive() {
    return Boolean(document.body && document.body.classList.contains('reduce-motion'));
  }

  function toggleReducedMotion() {
    const next = !getReducedMotionActive();
    if (typeof window.KYZER_SET_REDUCED_MOTION === 'function') {
      window.KYZER_SET_REDUCED_MOTION(next);
      return next;
    }
    const checkbox = document.getElementById('a11yReduceMotion');
    if (checkbox) checkbox.checked = next;
    document.body.classList.toggle('reduce-motion', next);
    try {
      localStorage.setItem('kyzer_reduce_motion', next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    if (typeof window.KYZER_RESET_SHAPE_DISPLACEMENT === 'function') {
      window.KYZER_RESET_SHAPE_DISPLACEMENT();
    }
    window.dispatchEvent(new CustomEvent('reducemotionchange', { detail: { reduced: next } }));
    return next;
  }

  function getLowPowerActive() {
    return Boolean(
      window.KYZER_LOW_POWER ||
      (document.body && document.body.classList.contains('low-power-mode'))
    );
  }

  function toggleLowPower() {
    const next = !getLowPowerActive();
    if (typeof window.KYZER_SET_LOW_POWER === 'function') {
      window.KYZER_SET_LOW_POWER(next);
      return next;
    }
    const checkbox = document.getElementById('a11yLowPower');
    if (checkbox) checkbox.checked = next;
    document.body.classList.toggle('low-power-mode', next);
    window.KYZER_LOW_POWER = next;
    try {
      localStorage.setItem('kyzer_low_power', next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('lowpowerchange', { detail: { enabled: next } }));
    return next;
  }

  function getHighContrastActive() {
    return Boolean(document.body && document.body.classList.contains('high-contrast'));
  }

  function toggleHighContrast() {
    const next = !getHighContrastActive();
    const checkbox = document.getElementById('a11yHighContrast');
    if (checkbox) checkbox.checked = next;
    document.body.classList.toggle('high-contrast', next);
    try {
      localStorage.setItem('kyzer_high_contrast', next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    return next;
  }

  function getReaderFriendlyActive() {
    return Boolean(document.body && document.body.classList.contains('font-reader-friendly'));
  }

  function toggleReaderFriendly() {
    const next = !getReaderFriendlyActive();
    const checkbox = document.getElementById('a11yReaderFriendly');
    if (checkbox) checkbox.checked = next;
    document.body.classList.toggle('font-reader-friendly', next);
    try {
      localStorage.setItem('kyzer_reader_friendly', next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    return next;
  }

  function getDisableWavesActive() {
    return Boolean(window.KYZER_DISABLE_GRID_WAVES);
  }

  function toggleDisableWaves() {
    const next = !getDisableWavesActive();
    const checkbox = document.getElementById('a11yDisableWaves');
    if (checkbox) checkbox.checked = next;
    window.KYZER_DISABLE_GRID_WAVES = next;
    try {
      localStorage.setItem('kyzer_disable_waves', next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    return next;
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    let ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
    }
  }

  function navigateTo(href, external) {
    if (!href) return;
    if (external) {
      window.open(href, '_blank', 'noopener,noreferrer');
    } else {
      window.location.assign(href);
    }
  }

  // State
  let backdropEl = null;
  let dialogEl = null;
  let inputEl = null;
  let closeBtnEl = null;
  let listEl = null;
  let statusEl = null;
  let isOpen = false;
  let lastFocusedEl = null;
  let activeIndex = 0;
  let flatRenderedItems = [];
  let statusTimer = null;

  let hasStartedLoad = false;
  let loadComplete = false;
  let siteData = null;
  let projectsData = [];
  let visualsData = [];
  let toolsData = [];
  let reposData = [];
  let notesData = [];

  function setStatus(message, tone) {
    if (!statusEl) return;
    if (statusTimer) {
      clearTimeout(statusTimer);
      statusTimer = null;
    }
    statusEl.textContent = message || '';
    statusEl.className = 'kp-status';
    if (tone === 'muted') statusEl.classList.add('is-muted');
    if (tone === 'error') statusEl.classList.add('is-error');
  }

  function flashStatus(message, tone, durationMs = 2200) {
    setStatus(message, tone);
    statusTimer = setTimeout(() => {
      if (statusEl && statusEl.textContent === message) {
        setStatus('', 'muted');
      }
      statusTimer = null;
    }, durationMs);
  }

  function getPgpFingerprint() {
    if (
      siteData &&
      siteData.pgp &&
      typeof siteData.pgp === 'object' &&
      siteData.pgp.enabled === true &&
      typeof siteData.pgp.fingerprint === 'string' &&
      siteData.pgp.fingerprint.trim()
    ) {
      return siteData.pgp.fingerprint.trim();
    }
    return null;
  }

  function buildActions() {
    const defaultNav = [
      { id: 'home', label: 'Home', href: '' },
      { id: 'projects', label: 'Projects', href: 'projects/' },
      { id: 'systems', label: 'Systems', href: 'systems/', accent: 'cyan' },
      { id: 'tools', label: 'Tools', href: 'tools/' },
      { id: 'visuals', label: 'Visuals', href: 'visuals/', accent: 'magenta' },
      { id: 'blog', label: 'Notes', href: 'blog/', accent: 'magenta' },
      { id: 'contact', label: 'Contact', href: 'contact/', accent: 'yellow' }
    ];

    const navList = (siteData && Array.isArray(siteData.nav) && siteData.nav.length > 0)
      ? siteData.nav
      : defaultNav;

    const actions = [];

    navList.forEach((entry) => {
      if (!entry || typeof entry.label !== 'string') return;
      const label = entry.label.trim();
      const href = typeof entry.href === 'string' ? resolveRoot(entry.href) : null;
      if (!label || !href) return;
      const normHref = String(entry.href || '').replace(/\/+$/, '');
      const isSystems = entry.id === 'systems' || normHref === 'systems';
      const isVisuals = entry.id === 'visuals' || normHref === 'visuals';
      actions.push({
        id: `nav-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        group: 'ACTIONS',
        title: `Go to ${label}`,
        description: isSystems
          ? 'Interactive node graph & systems architecture explorer'
          : (isVisuals ? 'Unified gallery of shaders, in-engine renders, artwork & photography' : ''),
        badge: isSystems ? 'GRAPH' : (isVisuals ? 'GALLERY' : 'PAGE'),
        accent: entry.accent === 'magenta' || entry.accent === 'yellow' ? entry.accent : 'cyan',
        keywords: isSystems
          ? `navigate page go ${label} systems node graph architecture topology dependencies bfs explorer ${entry.href || ''}`
          : (isVisuals
            ? `navigate page go ${label} visuals gallery photography art renders shaders frames lightbox ${entry.href || ''}`
            : `navigate page go ${label} ${entry.id || ''} ${entry.href || ''}`),
        curated: true,
        run: () => navigateTo(href, false)
      });
    });

    actions.push({
      id: 'nav-search',
      group: 'ACTIONS',
      title: 'Go to Search',
      description: 'Filter projects, visuals, tools, repos, and notes',
      badge: 'PAGE',
      accent: 'magenta',
      keywords: 'navigate find filter search index query tags visuals',
      curated: true,
      run: () => navigateTo(resolveRoot('search/'), false)
    });

    actions.push({
      id: 'act-scope',
      group: 'ACTIONS',
      title: 'Open Signal Scope',
      description: 'Live DSP waveform bench',
      badge: 'SCOPE',
      accent: 'cyan',
      keywords: 'signal scope oscilloscope dsp audio synth live waveform bench',
      curated: true,
      run: () => {
        if (typeof window.KYZER_OPEN_SCOPE === 'function') {
          closePalette();
          window.KYZER_OPEN_SCOPE();
        } else {
          navigateTo(resolveRoot('#scope'), false);
        }
      }
    });

    const isDark = getCurrentThemeIsDark();
    actions.push({
      id: 'act-theme',
      group: 'ACTIONS',
      title: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
      description: `Current theme: ${isDark ? 'Dark' : 'Light'}`,
      badge: isDark ? 'DARK' : 'LIGHT',
      accent: 'yellow',
      keywords: 'toggle theme dark light mode color appearance',
      curated: true,
      run: () => {
        const nowDark = toggleTheme();
        flashStatus(`Theme: ${nowDark ? 'Dark' : 'Light'}`, '');
        render();
      }
    });

    const reduced = getReducedMotionActive();
    actions.push({
      id: 'act-motion',
      group: 'ACTIONS',
      title: reduced ? 'Disable Reduced Motion' : 'Enable Reduced Motion',
      description: 'Pause animations and ambient movement',
      badge: reduced ? 'ON' : 'OFF',
      accent: 'yellow',
      keywords: 'toggle reduce reduced motion accessibility a11y animations',
      curated: true,
      run: () => {
        const nowReduced = toggleReducedMotion();
        flashStatus(`Reduced motion: ${nowReduced ? 'On' : 'Off'}`, '');
        render();
      }
    });

    const lowPower = getLowPowerActive();
    actions.push({
      id: 'act-power',
      group: 'ACTIONS',
      title: lowPower ? 'Disable Low Power Mode' : 'Enable Low Power Mode',
      description: 'Static grid fallback and reduced GPU load',
      badge: lowPower ? 'ON' : 'OFF',
      accent: 'yellow',
      keywords: 'toggle low power mode performance gpu battery webgl static grid',
      curated: true,
      run: () => {
        const nowLowPower = toggleLowPower();
        flashStatus(`Low power: ${nowLowPower ? 'On' : 'Off'}`, '');
        render();
      }
    });

    const highContrast = getHighContrastActive();
    actions.push({
      id: 'act-high-contrast',
      group: 'ACTIONS',
      title: highContrast ? 'Disable High Contrast Borders' : 'Enable High Contrast Borders',
      description: 'Boost panel and control border contrast',
      badge: highContrast ? 'ON' : 'OFF',
      accent: 'yellow',
      keywords: 'toggle high contrast borders accessibility a11y visibility',
      curated: false,
      run: () => {
        const nowContrast = toggleHighContrast();
        flashStatus(`High contrast: ${nowContrast ? 'On' : 'Off'}`, '');
        render();
      }
    });

    const disableWaves = getDisableWavesActive();
    actions.push({
      id: 'act-disable-waves',
      group: 'ACTIONS',
      title: disableWaves ? 'Enable Grid Waves' : 'Disable Grid Waves',
      description: 'Toggle interactive background shader waves',
      badge: disableWaves ? 'OFF' : 'ON',
      accent: 'yellow',
      keywords: 'toggle disable grid waves shader background ripple accessibility a11y',
      curated: false,
      run: () => {
        const nowDisabled = toggleDisableWaves();
        flashStatus(`Grid waves: ${nowDisabled ? 'Off' : 'On'}`, '');
        render();
      }
    });

    const readerFriendly = getReaderFriendlyActive();
    actions.push({
      id: 'act-reader-friendly',
      group: 'ACTIONS',
      title: readerFriendly ? 'Disable Reader Friendly Font' : 'Enable Reader Friendly Font',
      description: 'Switch body copy to Lexend readability font',
      badge: readerFriendly ? 'ON' : 'OFF',
      accent: 'yellow',
      keywords: 'toggle reader friendly font lexend dyslexic typography accessibility a11y',
      curated: false,
      run: () => {
        const nowReader = toggleReaderFriendly();
        flashStatus(`Reader friendly: ${nowReader ? 'On' : 'Off'}`, '');
        render();
      }
    });

    actions.push({
      id: 'act-copy-url',
      group: 'ACTIONS',
      title: 'Copy Page URL',
      description: window.location.href,
      badge: 'COPY',
      accent: 'cyan',
      keywords: 'copy page url link address share clipboard',
      curated: true,
      run: () => {
        copyText(window.location.href).then((ok) => {
          flashStatus(ok ? 'URL copied' : 'Copy failed', ok ? '' : 'error', 2400);
        });
      }
    });

    actions.push({
      id: 'act-random-tool',
      group: 'ACTIONS',
      title: 'Random Tool',
      description: 'Open a random browser utility',
      badge: 'TOOL',
      accent: 'cyan',
      keywords: 'random tool surprise utility applet lucky launch',
      curated: true,
      run: () => {
        const publicTools = Array.isArray(toolsData)
          ? toolsData.filter((t) => t && typeof t.path === 'string' && !isHiddenToolPath(t.path))
          : [];
        if (publicTools.length === 0) {
          navigateTo(resolveRoot('tools/'), false);
          return;
        }
        const pick = publicTools[Math.floor(Math.random() * publicTools.length)];
        const target = pick.viewerUrl
          ? resolveItemUrl(pick.viewerUrl)
          : { href: resolveRoot(`tools/view.html?file=${encodeURIComponent(pick.path)}`), external: false };
        if (target) navigateTo(target.href, target.external);
      }
    });

    const pgp = getPgpFingerprint();
    if (pgp) {
      actions.push({
        id: 'act-pgp',
        group: 'ACTIONS',
        title: 'Copy PGP Fingerprint',
        description: pgp,
        badge: 'COPY',
        accent: 'yellow',
        keywords: 'copy pgp key fingerprint gpg contact encryption',
        curated: true,
        run: () => {
          copyText(pgp).then((ok) => {
            flashStatus(ok ? 'PGP copied' : 'Copy failed', ok ? '' : 'error', 2600);
          });
        }
      });
    }

    ['DSP', 'Shaders', 'EDA', 'Games'].forEach((topic) => {
      actions.push({
        id: `tag-${topic.toLowerCase()}`,
        group: 'ACTIONS',
        title: `Search ${topic}`,
        description: `Filter site index by ${topic}`,
        badge: 'TAG',
        accent: 'magenta',
        keywords: `search filter tag topic ${topic}`,
        curated: false,
        run: () => navigateTo(resolveRoot(`search/?tag=${encodeURIComponent(topic)}`), false)
      });
    });

    return actions;
  }

  function buildCatalogItems() {
    const items = buildActions();
    const pinnedRepoNames = new Set();

    // Projects
    if (Array.isArray(projectsData)) {
      projectsData.forEach((p, idx) => {
        if (!p || typeof p.title !== 'string') return;
        const tags = Array.isArray(p.tags)
          ? p.tags.filter((t) => typeof t === 'string' && t.trim())
          : [];
        if (typeof p.repo === 'string' && p.repo.trim()) {
          pinnedRepoNames.add(p.repo.replace(/\/+$/, '').split('/').pop().toLowerCase());
        }
        const target = resolveItemUrl(p.url || 'projects/');
        const accent = p.accent === 'magenta' || p.accent === 'yellow' ? p.accent : 'cyan';
        items.push({
          id: `proj-${p.id || idx}`,
          group: 'PROJECTS',
          title: p.title.trim(),
          description: typeof p.summary === 'string' ? p.summary.trim() : '',
          badge: typeof p.status === 'string' && p.status.trim() ? p.status.trim() : 'PROJECT',
          accent,
          keywords: [p.eyebrow || '', p.status || '', ...tags].join(' '),
          curated: Boolean(p.featured || p.pinned || idx < 4),
          run: () => {
            if (target) navigateTo(target.href, target.external);
          }
        });
      });
    }

    // Visuals
    if (Array.isArray(visualsData)) {
      let curatedVisuals = 0;
      visualsData.forEach((item, idx) => {
        if (!item || typeof item.id !== 'string' || typeof item.title !== 'string') return;
        const cat = typeof item.category === 'string' ? item.category.trim().toLowerCase() : '';
        const prov = typeof item.provenance === 'string' ? item.provenance.trim() : '';
        const tags = Array.isArray(item.tags)
          ? item.tags.filter((t) => typeof t === 'string' && t.trim())
          : [];
        const techVals = (item.tech && typeof item.tech === 'object')
          ? Object.values(item.tech).filter((v) => typeof v === 'string' && v.trim())
          : [];
        const accent = cat === 'shader' ? 'cyan' : (cat === 'render' ? 'yellow' : 'magenta');
        let isCurated = false;
        if (item.featured && curatedVisuals < 3) {
          isCurated = true;
          curatedVisuals += 1;
        }
        items.push({
          id: `vis-${item.id || idx}`,
          group: 'VISUALS',
          title: item.title.trim(),
          description: typeof item.caption === 'string' ? item.caption.trim() : '',
          badge: (prov || cat || 'VISUAL').toUpperCase(),
          accent,
          keywords: [item.code || '', cat, prov, ...tags, ...techVals].filter(Boolean).join(' '),
          curated: isCurated,
          run: () => navigateTo(resolveRoot(`visuals/?item=${encodeURIComponent(item.id)}`), false)
        });
      });
    }

    // Tools
    if (Array.isArray(toolsData)) {
      toolsData.forEach((t, idx) => {
        if (!t || typeof t.path !== 'string') return;
        if (isHiddenToolPath(t.path)) return;
        const parts = t.path.split('/').filter(Boolean);
        const rawCategory = parts.length > 2 ? parts[parts.length - 2] : (t.category || 'tool');
        const category = rawCategory.replace(/^applets\//i, '').trim() || 'tool';
        const capCat = category.charAt(0).toUpperCase() + category.slice(1);
        const keywordsArr = Array.isArray(t.keywords)
          ? t.keywords.filter((k) => typeof k === 'string' && k.trim())
          : [];
        const viewerHref = resolveRoot(`tools/view.html?file=${encodeURIComponent(t.path)}`);
        items.push({
          id: `tool-${t.id || idx}`,
          group: 'TOOLS',
          title: (typeof t.title === 'string' && t.title.trim()) ? t.title.trim() : (t.filename || t.path),
          description: typeof t.description === 'string' ? t.description.trim() : '',
          badge: capCat.toUpperCase(),
          accent: 'cyan',
          keywords: [capCat, t.filename || '', t.path, ...keywordsArr].join(' '),
          curated: idx < 5,
          run: () => navigateTo(viewerHref, false)
        });
      });
    }

    // GitHub Repos
    if (Array.isArray(reposData)) {
      let curatedRepos = 0;
      reposData.forEach((repo, idx) => {
        if (!repo || repo.fork || typeof repo.name !== 'string') return;
        if (pinnedRepoNames.has(repo.name.toLowerCase())) return;
        const href = safeHttpUrl(repo.html_url);
        if (!href) return;
        const topics = Array.isArray(repo.topics)
          ? repo.topics.filter((topic) => typeof topic === 'string' && topic.trim())
          : [];
        const lang = typeof repo.language === 'string' ? repo.language.trim() : '';
        curatedRepos += 1;
        items.push({
          id: `repo-${repo.id || idx}`,
          group: 'REPOS',
          title: repo.name,
          description: typeof repo.description === 'string' ? repo.description.trim() : '',
          badge: lang ? lang.toUpperCase() : 'GITHUB',
          accent: 'cyan',
          keywords: ['github repo repository', lang, ...topics].join(' '),
          curated: curatedRepos <= 2,
          run: () => navigateTo(href, true)
        });
      });
    }

    // Substack Notes
    if (Array.isArray(notesData)) {
      notesData.forEach((note, idx) => {
        if (!note || typeof note.title !== 'string' || !note.title.trim()) return;
        const href = safeHttpUrl(note.link);
        if (!href) return;
        const cats = Array.isArray(note.categories)
          ? note.categories.filter((c) => typeof c === 'string' && c.trim())
          : [];
        items.push({
          id: `note-${idx}`,
          group: 'NOTES',
          title: note.title.trim(),
          description: stripHtml(note.description || note.content || ''),
          badge: formatShortDate(note.pubDate) || 'NOTE',
          accent: 'magenta',
          keywords: ['note blog substack post essay writing', ...cats].join(' '),
          curated: idx < 2,
          run: () => navigateTo(href, true)
        });
      });
    }

    // Social Links from site.json
    const seenSocialIds = new Set();
    const seenSocialUrls = new Set();
    if (siteData && Array.isArray(siteData.socials)) {
      siteData.socials.forEach((s, idx) => {
        if (!s || typeof s.name !== 'string') return;
        const target = s.url
          ? resolveItemUrl(s.url)
          : (s.mailto ? resolveItemUrl(`mailto:${s.mailto}`) : null);
        if (!target) return;
        if (typeof s.id === 'string' && s.id.trim()) seenSocialIds.add(s.id.trim().toLowerCase());
        seenSocialUrls.add(target.href.replace(/\/+$/, '').toLowerCase());
        const accent = s.accent === 'magenta' || s.accent === 'yellow' ? s.accent : 'cyan';
        items.push({
          id: `social-${s.id || idx}`,
          group: 'LINKS',
          title: s.label && s.label !== s.name ? `${s.name} (${s.label})` : s.name,
          description: s.url || s.mailto || '',
          badge: 'LINK',
          accent,
          keywords: `social link external ${s.id || ''} ${s.name} ${s.label || ''}`,
          curated: false,
          run: () => navigateTo(target.href, target.external)
        });
      });
    }

    const fallbackLinks = [
      { id: 'github', title: 'GitHub', url: 'https://github.com/derkyzer', accent: 'cyan' },
      { id: 'linkedin', title: 'LinkedIn', url: 'https://www.linkedin.com/in/kyzerw', accent: 'cyan' }
    ];
    fallbackLinks.forEach((link) => {
      const normUrl = link.url.replace(/\/+$/, '').toLowerCase();
      if (seenSocialIds.has(link.id) || seenSocialUrls.has(normUrl)) return;
      items.push({
        id: `social-${link.id}`,
        group: 'LINKS',
        title: link.title,
        description: link.url,
        badge: 'LINK',
        accent: link.accent,
        keywords: `social link external ${link.id} ${link.title}`,
        curated: false,
        run: () => navigateTo(link.url, true)
      });
    });

    return items;
  }

  function scoreItem(item, queryLower, terms) {
    const titleLower = (item.title || '').toLowerCase();
    const badgeLower = (item.badge || '').toLowerCase();
    const groupLower = (item.group || '').toLowerCase();
    const descLower = (item.description || '').toLowerCase();
    const kwLower = (item.keywords || '').toLowerCase();
    const haystack = `${titleLower} ${badgeLower} ${groupLower} ${kwLower} ${descLower}`;

    for (let i = 0; i < terms.length; i += 1) {
      if (!haystack.includes(terms[i])) return -1;
    }

    let score = 0;

    if (titleLower === queryLower) score += 1000;
    else if (titleLower.startsWith(queryLower)) score += 600;
    else if (new RegExp(`(^|[\\s\\-_/])${escapeRegExp(queryLower)}`).test(titleLower)) score += 360;
    else if (titleLower.includes(queryLower)) score += 220;

    if (badgeLower === queryLower) score += 160;
    else if (badgeLower.startsWith(queryLower)) score += 100;

    for (let i = 0; i < terms.length; i += 1) {
      const term = terms[i];
      if (titleLower.startsWith(term)) score += 80;
      else if (titleLower.includes(term)) score += 50;
      if (kwLower.includes(term)) score += 30;
      if (groupLower.includes(term)) score += 25;
      if (descLower.includes(term)) score += 12;
    }

    if (item.group === 'ACTIONS') score += 6;
    return score;
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function getFilteredGroups(rawQuery) {
    const allItems = buildCatalogItems();
    const queryLower = (rawQuery || '').trim().toLowerCase();

    if (!queryLower) {
      const selected = [];
      for (let i = 0; i < allItems.length; i += 1) {
        if (allItems[i].curated) selected.push(allItems[i]);
        if (selected.length >= MAX_EMPTY_ITEMS) break;
      }
      const byGroup = new Map();
      GROUP_ORDER.forEach((g) => byGroup.set(g, []));
      selected.forEach((item) => {
        if (!byGroup.has(item.group)) byGroup.set(item.group, []);
        byGroup.get(item.group).push(item);
      });
      return Array.from(byGroup.entries()).filter((pair) => pair[1].length > 0);
    }

    const terms = queryLower.split(/\s+/).filter(Boolean);
    const scored = [];
    for (let i = 0; i < allItems.length; i += 1) {
      const s = scoreItem(allItems[i], queryLower, terms);
      if (s >= 0) scored.push({ item: allItems[i], score: s });
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const ga = GROUP_ORDER.indexOf(a.item.group);
      const gb = GROUP_ORDER.indexOf(b.item.group);
      if (ga !== gb) return ga - gb;
      return a.item.title.localeCompare(b.item.title);
    });

    const capped = scored.slice(0, MAX_SEARCH_ITEMS);
    const grouped = new Map();
    const groupBestScore = new Map();

    capped.forEach(({ item, score }) => {
      if (!grouped.has(item.group)) {
        grouped.set(item.group, []);
        groupBestScore.set(item.group, score);
      } else if (score > groupBestScore.get(item.group)) {
        groupBestScore.set(item.group, score);
      }
      grouped.get(item.group).push(item);
    });

    return Array.from(grouped.entries()).sort((a, b) => {
      const scoreDiff = groupBestScore.get(b[0]) - groupBestScore.get(a[0]);
      if (scoreDiff !== 0) return scoreDiff;
      return GROUP_ORDER.indexOf(a[0]) - GROUP_ORDER.indexOf(b[0]);
    });
  }

  function updateActiveOption(scrollIntoView) {
    if (!listEl || !inputEl) return;
    const optionEls = listEl.querySelectorAll('.kp-item');
    if (optionEls.length === 0) {
      inputEl.removeAttribute('aria-activedescendant');
      return;
    }
    if (activeIndex < 0) activeIndex = optionEls.length - 1;
    if (activeIndex >= optionEls.length) activeIndex = 0;

    optionEls.forEach((el, idx) => {
      const selected = idx === activeIndex;
      el.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (selected) {
        inputEl.setAttribute('aria-activedescendant', el.id);
        if (scrollIntoView && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: 'nearest' });
        }
      }
    });
  }

  function render(preserveSelection = true) {
    if (!listEl || !inputEl) return;
    const rawQuery = inputEl.value.trim().toLowerCase();
    const groups = getFilteredGroups(inputEl.value);
    const prevActiveId = preserveSelection && flatRenderedItems[activeIndex]
      ? flatRenderedItems[activeIndex].id
      : null;
    flatRenderedItems = [];

    // Unlisted secret commands (only shown when typed verbatim)
    if (rawQuery === 'sweep' || rawQuery === 'cal') {
      groups.unshift(['CALIBRATION', [{
        id: 'secret-sweep',
        group: 'CALIBRATION',
        title: 'Run Calibration Sweep',
        description: 'Diagonal CMY pulse across the grid',
        badge: 'FX',
        accent: 'cyan',
        keywords: '',
        run: () => {
          closePalette();
          if (window.GridShader && typeof window.GridShader.triggerSweep === 'function') {
            window.GridShader.triggerSweep();
          }
        }
      }]]);
    } else if (rawQuery === 'cmy') {
      groups.unshift(['CALIBRATION', [{
        id: 'secret-cmy',
        group: 'CALIBRATION',
        title: 'Shift CMY Channels',
        description: 'Brief print-plate registration flash',
        badge: 'FX',
        accent: 'magenta',
        keywords: '',
        run: () => {
          closePalette();
          document.body.classList.remove('cmy-flash');
          void document.body.offsetWidth;
          document.body.classList.add('cmy-flash');
          if (typeof window.KYZER_TRIGGER_CMY_MISREG === 'function') {
            window.KYZER_TRIGGER_CMY_MISREG(650);
          }
          setTimeout(() => document.body.classList.remove('cmy-flash'), 750);
        }
      }]]);
    }

    if (groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'kp-empty';
      empty.setAttribute('role', 'presentation');
      empty.textContent = 'No matching commands or entries.';
      listEl.replaceChildren(empty);
      inputEl.removeAttribute('aria-activedescendant');
      return;
    }

    const frag = document.createDocumentFragment();
    let optionCounter = 0;

    groups.forEach(([groupName, entries]) => {
      const groupWrap = document.createElement('div');
      groupWrap.className = 'kp-group';
      groupWrap.setAttribute('role', 'group');
      const labelId = `kp-grp-${groupName.toLowerCase()}`;
      groupWrap.setAttribute('aria-labelledby', labelId);

      const groupLabel = document.createElement('div');
      groupLabel.className = 'kp-group-label';
      groupLabel.id = labelId;
      groupLabel.textContent = groupName;
      groupWrap.appendChild(groupLabel);

      entries.forEach((item) => {
        const idx = optionCounter;
        optionCounter += 1;
        flatRenderedItems.push(item);

        const row = document.createElement('div');
        const accent = item.accent || GROUP_ACCENT[groupName] || 'cyan';
        row.className = `kp-item kp-item-accent-${accent}`;
        row.id = `kp-opt-${idx}`;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', 'false');

        const main = document.createElement('div');
        main.className = 'kp-item-main';

        const pip = document.createElement('span');
        pip.className = 'kp-item-pip';
        pip.setAttribute('aria-hidden', 'true');
        main.appendChild(pip);

        const textWrap = document.createElement('div');
        textWrap.className = 'kp-item-text';

        const titleEl = document.createElement('div');
        titleEl.className = 'kp-item-title';
        titleEl.textContent = item.title;
        textWrap.appendChild(titleEl);

        if (item.description) {
          const descEl = document.createElement('div');
          descEl.className = 'kp-item-desc';
          descEl.textContent = item.description;
          textWrap.appendChild(descEl);
        }

        main.appendChild(textWrap);
        row.appendChild(main);

        if (item.badge) {
          const meta = document.createElement('div');
          meta.className = 'kp-item-meta';
          const badge = document.createElement('span');
          badge.className = 'kp-item-badge';
          badge.textContent = item.badge;
          meta.appendChild(badge);
          row.appendChild(meta);
        }

        row.addEventListener('mouseenter', () => {
          if (activeIndex !== idx) {
            activeIndex = idx;
            updateActiveOption(false);
          }
        });

        row.addEventListener('click', (e) => {
          e.preventDefault();
          activeIndex = idx;
          executeSelected();
        });

        groupWrap.appendChild(row);
      });

      frag.appendChild(groupWrap);
    });

    listEl.replaceChildren(frag);

    if (prevActiveId) {
      const preserved = flatRenderedItems.findIndex((entry) => entry.id === prevActiveId);
      activeIndex = preserved >= 0 ? preserved : 0;
    } else {
      activeIndex = 0;
    }
    updateActiveOption(false);
  }

  function executeSelected() {
    const item = flatRenderedItems[activeIndex];
    if (!item || typeof item.run !== 'function') return;
    item.run();
  }

  async function loadJson(relPath) {
    try {
      const res = await fetch(resolveRoot(relPath), { cache: 'no-cache' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function loadRepos() {
    const cached = readCache(REPOS_CACHE_KEY, 'data');
    if (cached) return cached;
    try {
      const res = await fetch(`https://api.github.com/users/${USERNAME}/repos?sort=updated&per_page=30`);
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data)) {
        writeCache(REPOS_CACHE_KEY, { data });
        return data;
      }
    } catch {
      // Offline or rate-limited
    }
    return [];
  }

  async function loadNotes() {
    const cached = readCache(BLOG_CACHE_KEY, 'items');
    if (cached) return cached;
    try {
      const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(SUBSTACK_RSS)}`;
      const res = await fetch(apiUrl);
      if (!res.ok) return [];
      const data = await res.json();
      if (data && Array.isArray(data.items)) {
        writeCache(BLOG_CACHE_KEY, { items: data.items });
        return data.items;
      }
    } catch {
      // Offline or rate-limited
    }
    return [];
  }

  function primeFromSessionCache() {
    const cachedRepos = readCache(REPOS_CACHE_KEY, 'data');
    if (cachedRepos) reposData = cachedRepos;
    const cachedNotes = readCache(BLOG_CACHE_KEY, 'items');
    if (cachedNotes) notesData = cachedNotes;
  }

  function ensureDataLoaded() {
    if (hasStartedLoad) return;
    hasStartedLoad = true;
    primeFromSessionCache();
    setStatus('Syncing...', 'muted');

    Promise.all([
      loadJson('data/site.json'),
      loadJson('data/projects.json'),
      loadJson('data/visuals-manifest.v1.json'),
      loadJson('data/tools-manifest.json'),
      loadRepos(),
      loadNotes()
    ]).then(([site, projects, visualsManifest, toolsManifest, repos, notes]) => {
      if (site && typeof site === 'object') siteData = site;
      if (Array.isArray(projects)) projectsData = projects;
      if (visualsManifest && Array.isArray(visualsManifest.items)) visualsData = visualsManifest.items;
      if (toolsManifest && Array.isArray(toolsManifest.tools)) toolsData = toolsManifest.tools;
      if (Array.isArray(repos)) reposData = repos;
      if (Array.isArray(notes)) notesData = notes;
      loadComplete = true;
      if (statusEl && statusEl.textContent === 'Syncing...') {
        setStatus('', 'muted');
      }
      if (isOpen) render();
    }).catch(() => {
      loadComplete = true;
      if (statusEl && statusEl.textContent === 'Syncing...') {
        setStatus('', 'muted');
      }
    });
  }

  function buildDom() {
    if (backdropEl) return;

    backdropEl = document.createElement('div');
    backdropEl.className = 'kp-backdrop';
    backdropEl.setAttribute('aria-hidden', 'true');

    dialogEl = document.createElement('div');
    dialogEl.className = 'kp-dialog';
    dialogEl.setAttribute('role', 'dialog');
    dialogEl.setAttribute('aria-modal', 'true');
    dialogEl.setAttribute('aria-label', 'Command Palette');

    const header = document.createElement('div');
    header.className = 'kp-header';

    const prompt = document.createElement('span');
    prompt.className = 'kp-prompt';
    prompt.setAttribute('aria-hidden', 'true');
    prompt.textContent = '>';

    inputEl = document.createElement('input');
    inputEl.type = 'text';
    inputEl.className = 'kp-input';
    inputEl.placeholder = 'Search actions, projects, visuals, tools, repos, notes...';
    inputEl.setAttribute('role', 'combobox');
    inputEl.setAttribute('aria-autocomplete', 'list');
    inputEl.setAttribute('aria-expanded', 'true');
    inputEl.setAttribute('aria-controls', 'kp-listbox');
    inputEl.setAttribute('aria-label', 'Search commands and site content');
    inputEl.setAttribute('autocomplete', 'off');
    inputEl.setAttribute('spellcheck', 'false');

    closeBtnEl = document.createElement('button');
    closeBtnEl.type = 'button';
    closeBtnEl.className = 'kp-close';
    closeBtnEl.setAttribute('aria-label', 'Close Command Palette');
    closeBtnEl.textContent = 'ESC';

    header.appendChild(prompt);
    header.appendChild(inputEl);
    header.appendChild(closeBtnEl);

    listEl = document.createElement('div');
    listEl.id = 'kp-listbox';
    listEl.className = 'kp-list';
    listEl.setAttribute('role', 'listbox');
    listEl.setAttribute('aria-label', 'Commands and results');

    const footer = document.createElement('div');
    footer.className = 'kp-footer';

    const hints = document.createElement('span');
    hints.className = 'kp-hints';
    hints.textContent = '\u2191\u2193 navigate \u00b7 \u21b5 select \u00b7 esc close';

    statusEl = document.createElement('span');
    statusEl.className = 'kp-status is-muted';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');

    footer.appendChild(hints);
    footer.appendChild(statusEl);

    dialogEl.appendChild(header);
    dialogEl.appendChild(listEl);
    dialogEl.appendChild(footer);
    backdropEl.appendChild(dialogEl);
    document.body.appendChild(backdropEl);

    // Backdrop click closes palette
    backdropEl.addEventListener('click', (e) => {
      if (e.target === backdropEl) {
        closePalette();
      }
    });

    closeBtnEl.addEventListener('click', () => {
      closePalette();
    });

    inputEl.addEventListener('input', () => {
      activeIndex = 0;
      render(false);
    });

    dialogEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (flatRenderedItems.length === 0) return;
        activeIndex = (activeIndex + 1) % flatRenderedItems.length;
        updateActiveOption(true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (flatRenderedItems.length === 0) return;
        activeIndex = (activeIndex - 1 + flatRenderedItems.length) % flatRenderedItems.length;
        updateActiveOption(true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        executeSelected();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePalette();
      } else if (e.key === 'Tab') {
        if (e.shiftKey && document.activeElement === inputEl) {
          e.preventDefault();
          closeBtnEl.focus();
        } else if (!e.shiftKey && document.activeElement === closeBtnEl) {
          e.preventDefault();
          inputEl.focus();
        }
      }
    });
  }

  function focusAndSelectInput() {
    if (!isOpen || !inputEl) return;
    try {
      inputEl.focus({ preventScroll: true });
      inputEl.select();
    } catch {
      try {
        inputEl.focus();
        inputEl.select();
      } catch {
        // Ignore focus errors
      }
    }
  }

  function openPalette(options) {
    if (!document.body) return;
    const deferFocus = Boolean(options && options.deferFocus);
    buildDom();

    if (!isOpen) {
      lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      isOpen = true;
      backdropEl.classList.add('is-open');
      backdropEl.setAttribute('aria-hidden', 'false');
      document.body.classList.add('kp-open');
      // Force style flush so visibility: visible is active before focus on 2nd+ opens
      void backdropEl.offsetWidth;
    }

    inputEl.value = '';
    activeIndex = 0;
    flatRenderedItems = [];
    if (!loadComplete || reposData.length === 0 || notesData.length === 0) {
      primeFromSessionCache();
    }
    render();
    ensureDataLoaded();

    if (!deferFocus) {
      focusAndSelectInput();
    }
    requestAnimationFrame(() => {
      if (isOpen && inputEl) {
        if (deferFocus && inputEl.value === '/') {
          inputEl.value = '';
          render(false);
        }
        focusAndSelectInput();
      }
    });
    setTimeout(() => {
      if (isOpen && inputEl) {
        if (deferFocus && inputEl.value === '/') {
          inputEl.value = '';
          render(false);
        }
        if (document.activeElement !== inputEl) {
          focusAndSelectInput();
        }
      }
    }, 30);
  }

  function closePalette() {
    if (!isOpen || !backdropEl) return;
    isOpen = false;
    if (lastFocusedEl && lastFocusedEl.isConnected && typeof lastFocusedEl.focus === 'function') {
      try {
        lastFocusedEl.focus();
      } catch {
        // Ignore focus restoration errors
      }
    } else if (backdropEl.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    lastFocusedEl = null;

    backdropEl.classList.remove('is-open');
    backdropEl.setAttribute('aria-hidden', 'true');
    if (document.body) document.body.classList.remove('kp-open');
    if (statusTimer) {
      clearTimeout(statusTimer);
      statusTimer = null;
    }
    if (statusEl) setStatus('', 'muted');
  }

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const key = e.key || '';
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'k' || key === 'K')) {
      e.preventDefault();
      if (isOpen) {
        closePalette();
      } else {
        openPalette();
      }
      return;
    }

    if (
      key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isOpen &&
      !isEditableTarget(e.target)
    ) {
      e.preventDefault();
      e.stopPropagation();
      openPalette({ deferFocus: true });
    }
  });

  // Optional trigger buttons with [data-open-palette]
  document.addEventListener('click', (e) => {
    const trigger = e.target && typeof e.target.closest === 'function'
      ? e.target.closest('[data-open-palette]')
      : null;
    if (!trigger) return;
    e.preventDefault();
    openPalette();
  });

  window.KYZER_OPEN_PALETTE = openPalette;
  window.KYZER_CLOSE_PALETTE = closePalette;
})();
