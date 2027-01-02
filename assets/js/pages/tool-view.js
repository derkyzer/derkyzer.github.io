/* Interactive Tool Container Viewer */
document.addEventListener('DOMContentLoaded', () => {
  const toolIframe = document.getElementById('toolIframe');
  const toolPathLabel = document.getElementById('toolPathLabel');
  const subpageHeaderTitle = document.getElementById('subpageHeaderTitle') || document.querySelector('.subpage-title-center');
  const frameLoadingOverlay = document.getElementById('frameLoadingOverlay');
  const backToCatalogBtn = document.getElementById('backToCatalogBtn');
  const rawLinkBtn = document.getElementById('rawLinkBtn');
  const githubLinkBtn = document.getElementById('githubLinkBtn');
  const reloadBtn = document.getElementById('reloadBtn');
  const fullscreenToggleBtn = document.getElementById('fullscreenToggleBtn');
  const fullscreenIcon = document.getElementById('fullscreenIcon');
  const fullscreenLabel = document.getElementById('fullscreenLabel');
  const muteToggleBtn = document.getElementById('muteToggleBtn');
  const muteIcon = document.getElementById('muteIcon');
  const muteLabel = document.getElementById('muteLabel');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const zoomResetBtn = document.getElementById('zoomResetBtn');
  const viewerContainer = document.getElementById('toolViewerContainer');

  const DEFAULT_TOOL = 'applets/games/snake.html';
  const RESERVED_FILES = new Set(['index.html', 'view.html', 'viewer.html']);

  function safeDecode(value) {
    let decoded = value;
    for (let i = 0; i < 2; i += 1) {
      try {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      } catch {
        return null;
      }
    }
    return decoded;
  }

  function resolveToolPath(rawInput) {
    if (typeof rawInput !== 'string') return DEFAULT_TOOL;

    const decoded = safeDecode(rawInput);
    if (!decoded) return DEFAULT_TOOL;

    let cleaned = decoded.trim();
    if (!cleaned) return DEFAULT_TOOL;

    // Reject control characters
    if (/[\u0000-\u001f\u007f]/.test(cleaned)) return DEFAULT_TOOL;

    // Reject backslashes, URL schemes, protocol-relative, or absolute root paths
    if (
      cleaned.includes('\\') ||
      cleaned.includes('://') ||
      cleaned.startsWith('//') ||
      cleaned.startsWith('/') ||
      /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)
    ) {
      return DEFAULT_TOOL;
    }

    // Strip any embedded query or fragment
    cleaned = cleaned.split(/[?#]/)[0];

    // Strip leading ./ and tools/ prefixes
    cleaned = cleaned.replace(/^\.\//, '').replace(/^tools\//i, '');

    // Reject again if stripping revealed an absolute or protocol-relative path
    if (!cleaned || cleaned.startsWith('/') || cleaned.includes('..')) {
      return DEFAULT_TOOL;
    }

    const segments = cleaned.split('/').filter(Boolean);
    // Must live inside at least one subdirectory under /tools/
    if (segments.length <= 1) return DEFAULT_TOOL;

    // Reject dot segments or empty traversal tricks
    if (segments.some(seg => seg === '.' || seg === '..' || seg.includes('..'))) {
      return DEFAULT_TOOL;
    }

    const fileName = segments[segments.length - 1];
    if (!/\.html$/i.test(fileName)) return DEFAULT_TOOL;
    if (RESERVED_FILES.has(fileName.toLowerCase())) return DEFAULT_TOOL;

    return segments.join('/');
  }

  // 1. Resolve Target Tool from Query Parameter
  const urlParams = new URLSearchParams(window.location.search);
  const rawToolParam = urlParams.get('tool') || urlParams.get('file') || urlParams.get('t') || '';
  const toolParam = resolveToolPath(rawToolParam);
  const encodedPath = toolParam.split('/').map(encodeURIComponent).join('/');

  const relativeSrc = `./${encodedPath}`;
  const githubSrc = `https://github.com/derkyzer/derkyzer.github.io/blob/main/tools/${encodedPath}`;

  // Preserve explicit showhidden flag on Catalog back button
  const showHiddenParam = (urlParams.get('showhidden') || urlParams.get('showHidden') || '').toLowerCase();
  if (backToCatalogBtn) {
    backToCatalogBtn.href = (showHiddenParam === 'true' || showHiddenParam === '1')
      ? './?showhidden=true'
      : './';
  }

  // Derive human-readable tool title
  const pathSegments = toolParam.split('/');
  const fileName = pathSegments[pathSegments.length - 1] || toolParam;
  const toolBaseName = fileName.replace(/\.html$/i, '').replace(/[-_]+/g, ' ').trim().toUpperCase();

  document.title = `KYZER · ${toolBaseName}`;
  if (toolPathLabel) {
    toolPathLabel.textContent = toolParam;
  }
  if (subpageHeaderTitle) {
    subpageHeaderTitle.textContent = `04 · ${toolBaseName}`;
  }

  if (rawLinkBtn) rawLinkBtn.href = relativeSrc;
  if (githubLinkBtn) githubLinkBtn.href = githubSrc;

  // Track the resolved tool view (core.js sets no_onload: true on this page to avoid double-counting /tools/view.html)
  function trackToolView() {
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === 'function') {
          window.goatcounter.count({
            path: `/tools/view.html?file=${encodedPath}`,
            title: document.title
          });
        }
      } catch {
        // Ignore analytics errors (e.g. blocked by adblocker)
      }
    };
    if (window.goatcounter && typeof window.goatcounter.count === 'function') {
      send();
      return;
    }
    const gcScript = document.querySelector('script[data-goatcounter]');
    if (gcScript) {
      gcScript.addEventListener('load', send, { once: true });
    }
  }
  trackToolView();

  // 2. Load iframe & pass parent theme preference down
  function getCurrentTheme() {
    if (document.documentElement.getAttribute('data-theme') === 'light') return 'light';
    if (!document.body.classList.contains('dark-mode')) return 'light';
    return 'dark';
  }

  function syncThemeToIframe() {
    if (!toolIframe) return;
    const theme = getCurrentTheme();
    try {
      const frameDoc = toolIframe.contentDocument || toolIframe.contentWindow?.document;
      if (frameDoc && frameDoc.documentElement) {
        if (theme === 'light') {
          frameDoc.documentElement.setAttribute('data-theme', 'light');
        } else {
          frameDoc.documentElement.removeAttribute('data-theme');
        }
        if (frameDoc.body) {
          frameDoc.body.classList.toggle('dark-mode', theme === 'dark');
          frameDoc.body.classList.toggle('light-mode', theme === 'light');
        }
      }
    } catch {
      // Cross-origin fallback
    }
    try {
      toolIframe.contentWindow?.postMessage({ type: 'kyzer-theme', theme }, window.location.origin);
    } catch {
      // Ignore postMessage errors before iframe origin is ready
    }
  }

  if (toolIframe) {
    toolIframe.src = relativeSrc;
    toolIframe.title = toolBaseName;
    toolIframe.addEventListener('load', () => {
      if (frameLoadingOverlay) frameLoadingOverlay.classList.add('loaded');
      applyMuteState();
      syncThemeToIframe();
    });
  }

  window.addEventListener('themechange', syncThemeToIframe);

  // 3. Reload / Restart
  function reloadApplet() {
    if (!toolIframe) return;
    if (frameLoadingOverlay) frameLoadingOverlay.classList.remove('loaded');
    try {
      toolIframe.contentWindow?.location.reload();
    } catch {
      toolIframe.src = relativeSrc;
    }
  }

  if (reloadBtn) {
    reloadBtn.addEventListener('click', reloadApplet);
  }

  // 4. Zoom Controls (persisted per tool in localStorage)
  const ZOOM_STORE_KEY = 'kyzer_tool_zoom_v1';
  let zoomLevel = 1.0;
  const ZOOM_STEP = 0.15;
  const MIN_ZOOM = 0.4;
  const MAX_ZOOM = 2.5;

  function readZoomStore() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ZOOM_STORE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveZoomForTool(val) {
    try {
      const store = readZoomStore();
      if (Math.abs(val - 1.0) < 0.01) {
        delete store[toolParam];
      } else {
        store[toolParam] = val;
      }
      localStorage.setItem(ZOOM_STORE_KEY, JSON.stringify(store));
    } catch {
      // Ignore storage errors
    }
  }

  function setZoom(newZoom, persist = true) {
    if (!toolIframe) return;
    zoomLevel = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, parseFloat(newZoom.toFixed(2))));
    if (zoomResetBtn) {
      zoomResetBtn.textContent = `${Math.round(zoomLevel * 100)}%`;
    }
    toolIframe.style.transform = `scale(${zoomLevel})`;
    toolIframe.style.width = `${100 / zoomLevel}%`;
    toolIframe.style.height = `${100 / zoomLevel}%`;
    if (persist) saveZoomForTool(zoomLevel);
  }

  const savedZoom = readZoomStore()[toolParam];
  if (typeof savedZoom === 'number' && Number.isFinite(savedZoom) && savedZoom >= MIN_ZOOM && savedZoom <= MAX_ZOOM) {
    setZoom(savedZoom, false);
  }

  if (zoomInBtn) zoomInBtn.addEventListener('click', () => setZoom(zoomLevel + ZOOM_STEP));
  if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => setZoom(zoomLevel - ZOOM_STEP));
  if (zoomResetBtn) zoomResetBtn.addEventListener('click', () => setZoom(1.0));

  // Shortcut cheat-sheet popover toggle
  const shortcutsBtn = document.getElementById('shortcutsBtn');
  const shortcutsPopover = document.getElementById('shortcutsPopover');
  if (shortcutsBtn && shortcutsPopover) {
    shortcutsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = shortcutsPopover.hidden;
      shortcutsPopover.hidden = !willOpen;
      shortcutsBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!shortcutsPopover.hidden && !shortcutsPopover.contains(e.target) && e.target !== shortcutsBtn) {
        shortcutsPopover.hidden = true;
        shortcutsBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 5. Mute Controls
  let isMuted = false;

  function applyMuteState() {
    if (!toolIframe) return;
    try {
      const frameDoc = toolIframe.contentDocument || toolIframe.contentWindow?.document;
      if (frameDoc) {
        frameDoc.querySelectorAll('audio, video').forEach(el => {
          el.muted = isMuted;
        });
      }
    } catch {
      // Cross-origin fallback
    }
  }

  function toggleMute() {
    isMuted = !isMuted;
    if (muteToggleBtn) muteToggleBtn.classList.toggle('active', isMuted);
    if (muteIcon) muteIcon.textContent = isMuted ? '🔇' : '🔊';
    if (muteLabel) muteLabel.textContent = isMuted ? 'UNMUTE' : 'MUTE';
    applyMuteState();
  }

  if (muteToggleBtn) {
    muteToggleBtn.addEventListener('click', toggleMute);
  }

  // 6. Fullscreen Controls
  function toggleFullscreen() {
    if (!viewerContainer) return;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (viewerContainer.requestFullscreen) {
        viewerContainer.requestFullscreen();
      } else if (viewerContainer.webkitRequestFullscreen) {
        viewerContainer.webkitRequestFullscreen();
      }
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  }

  function updateFullscreenUI() {
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (fullscreenToggleBtn) fullscreenToggleBtn.classList.toggle('active', isFs);
    if (fullscreenIcon) fullscreenIcon.textContent = isFs ? '✕' : '⛶';
    if (fullscreenLabel) fullscreenLabel.textContent = isFs ? 'EXIT' : 'FULLSCREEN';
  }

  if (fullscreenToggleBtn) {
    fullscreenToggleBtn.addEventListener('click', toggleFullscreen);
  }
  document.addEventListener('fullscreenchange', updateFullscreenUI);
  document.addEventListener('webkitfullscreenchange', updateFullscreenUI);

  // 7. Keyboard Shortcuts (when not typing or holding browser modifiers)
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

    const key = e.key.toLowerCase();
    if (key === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (key === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (key === 'r') {
      e.preventDefault();
      reloadApplet();
    } else if (key === '+' || key === '=') {
      e.preventDefault();
      setZoom(zoomLevel + ZOOM_STEP);
    } else if (key === '-' || key === '_') {
      e.preventDefault();
      setZoom(zoomLevel - ZOOM_STEP);
    } else if (key === '0') {
      e.preventDefault();
      setZoom(1.0);
    }
  });
});
