/**
 * KYZER Portfolio - Standalone Experiment Navigation HUD
 * Automatically activates ONLY when an experiment file is accessed directly outside the container viewer.
 * Provides direct uplink back to kyzerweber.com, the tools directory, and launches the containerized studio.
 */
(function () {
  // 1. Silent abort if embedded in iframe (e.g. tools/view.html)
  if (window.top !== window.self) {
    return;
  }

  // Inject GoatCounter analytics on direct standalone visits only
  if (!document.querySelector('script[data-goatcounter]')) {
    const gcScript = document.createElement('script');
    gcScript.async = true;
    gcScript.src = '//gc.zgo.at/count.js';
    gcScript.setAttribute('data-goatcounter', 'https://derkyzer.goatcounter.com/count');
    (document.head || document.documentElement).appendChild(gcScript);
  }

  // Prevent duplicate insertion
  if (document.getElementById('kyzer-standalone-hud')) {
    return;
  }

  function initHUD() {
    if (document.getElementById('kyzer-standalone-hud')) return;

    // 2. Resolve relative tool path and target links
    const origin = (window.location.origin && window.location.origin !== 'null' && !window.location.origin.startsWith('file'))
      ? window.location.origin
      : 'https://kyzerweber.com';

    let path = window.location.pathname || '';
    let toolParam = '';
    const toolsIdx = path.indexOf('/tools/');
    if (toolsIdx !== -1) {
      toolParam = path.substring(toolsIdx + 7);
    } else {
      // Fallback for file:/// local downloads
      const parts = path.split('/');
      toolParam = parts[parts.length - 1] || 'applets/shaders/shader-lab.html';
    }

    const homeUrl = `${origin}/`;
    const catalogUrl = `${origin}/tools/`;
    const containerUrl = `${origin}/tools/view.html?file=${encodeURIComponent(toolParam)}`;

    const STORAGE_KEY = 'kyzer_standalone_hud_pos';
    const VIEWPORT_MARGIN = 6;
    const DRAG_THRESHOLD = 3;

    // 3. Inject Styles
    const style = document.createElement('style');
    style.id = 'kyzer-standalone-hud-style';
    style.textContent = `
      #kyzer-standalone-hud {
        position: fixed;
        bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        right: calc(14px + env(safe-area-inset-right, 0px));
        z-index: 999999;
        display: flex;
        align-items: center;
        gap: 8px;
        max-width: calc(100vw - 12px);
        box-sizing: border-box;
        background: rgba(10, 12, 16, 0.92);
        border: 1px solid rgba(0, 255, 255, 0.35);
        padding: 6px 10px;
        margin: 0;
        border-radius: 0;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 4px 24px rgba(0, 0, 0, 0.7), 0 0 14px rgba(0, 255, 255, 0.15);
        font-family: 'JetBrains Mono', monospace, -apple-system, sans-serif;
        font-size: 11px;
        letter-spacing: 0.05em;
        line-height: 1;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 0.2s ease, border-color 0.15s ease;
      }
      #kyzer-standalone-hud,
      #kyzer-standalone-hud * {
        box-sizing: border-box;
        border-radius: 0;
      }
      #kyzer-standalone-hud.dragging {
        transition: none;
        border-color: rgba(0, 255, 255, 0.75);
        opacity: 1;
      }
      #kyzer-standalone-hud.minimized {
        gap: 4px;
        padding: 5px 6px;
        opacity: 0.72;
      }
      #kyzer-standalone-hud.minimized:hover,
      #kyzer-standalone-hud.minimized:focus-within {
        opacity: 1;
      }
      #kyzer-standalone-hud.minimized .ksh-brand,
      #kyzer-standalone-hud.minimized .ksh-links {
        display: none;
      }
      .ksh-drag-handle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        appearance: none;
        -webkit-appearance: none;
        background: transparent;
        border: none;
        border-right: 1px solid rgba(255, 255, 255, 0.12);
        color: rgba(255, 255, 255, 0.42);
        cursor: grab;
        touch-action: none;
        padding: 3px 6px 3px 2px;
        margin: 0;
        font-family: inherit;
        font-size: 12px;
        letter-spacing: -0.1em;
        line-height: 1;
        flex-shrink: 0;
        transition: color 0.15s ease;
      }
      .ksh-drag-handle:hover {
        color: #00ffff;
      }
      #kyzer-standalone-hud.dragging .ksh-drag-handle {
        cursor: grabbing;
        color: #00ffff;
      }
      .ksh-brand {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        text-decoration: none;
        padding-right: 6px;
        border-right: 1px solid rgba(255, 255, 255, 0.12);
        font-weight: 700;
        flex-shrink: 0;
      }
      .ksh-char-k { color: #00ffff; }
      .ksh-char-y { color: #ff00ff; }
      .ksh-char-z { color: #ffff00; }
      .ksh-char-er { color: #ffffff; }
      .ksh-links {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .ksh-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 9px;
        margin: 0;
        border-radius: 0;
        text-decoration: none;
        font-family: inherit;
        font-size: 10px;
        font-weight: 600;
        line-height: 1;
        transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
        white-space: nowrap;
      }
      .ksh-btn-catalog {
        color: #a0a0a0;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.15);
      }
      .ksh-btn-catalog:hover {
        color: #ffffff;
        border-color: rgba(255, 255, 255, 0.4);
        background: rgba(255, 255, 255, 0.12);
      }
      .ksh-btn-container {
        color: #00ffff;
        background: rgba(0, 255, 255, 0.1);
        border: 1px solid rgba(0, 255, 255, 0.4);
        box-shadow: 0 0 10px rgba(0, 255, 255, 0.15);
      }
      .ksh-btn-container:hover {
        background: #00ffff;
        color: #050505;
        box-shadow: 0 0 14px rgba(0, 255, 255, 0.45);
      }
      .ksh-minimize-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        appearance: none;
        -webkit-appearance: none;
        background: transparent;
        border: none;
        color: rgba(255, 255, 255, 0.45);
        cursor: pointer;
        padding: 3px;
        margin: 0;
        font-family: inherit;
        font-size: 11px;
        line-height: 1;
        flex-shrink: 0;
        transition: color 0.15s ease;
      }
      .ksh-minimize-toggle:hover {
        color: #00ffff;
      }
      #kyzer-standalone-hud a:focus-visible,
      #kyzer-standalone-hud button:focus-visible {
        outline: 2px solid #00ffff;
        outline-offset: 2px;
      }
      @media (prefers-reduced-motion: reduce) {
        #kyzer-standalone-hud,
        .ksh-drag-handle,
        .ksh-btn,
        .ksh-minimize-toggle {
          transition: none;
        }
      }
      @media (max-width: 480px) {
        #kyzer-standalone-hud {
          bottom: calc(10px + env(safe-area-inset-bottom, 0px));
          right: calc(10px + env(safe-area-inset-right, 0px));
          gap: 6px;
          padding: 5px 8px;
        }
        .ksh-btn {
          padding: 5px 7px;
        }
        .ksh-btn span.btn-text {
          display: none;
        }
      }
    `;
    document.head.appendChild(style);

    // 4. Create HUD Element (safe DOM creation)
    const hud = document.createElement('div');
    hud.id = 'kyzer-standalone-hud';

    const dragHandle = document.createElement('button');
    dragHandle.type = 'button';
    dragHandle.className = 'ksh-drag-handle';
    dragHandle.title = 'Drag to move HUD (double-click to reset)';
    dragHandle.setAttribute('aria-label', 'Drag to move HUD, double-click to reset position');
    dragHandle.textContent = '⋮⋮';

    const brand = document.createElement('a');
    brand.href = homeUrl;
    brand.className = 'ksh-brand';
    brand.title = 'KYZER Portfolio Root';
    [
      ['ksh-char-k', 'K'],
      ['ksh-char-y', 'Y'],
      ['ksh-char-z', 'Z'],
      ['ksh-char-er', 'ER']
    ].forEach(([cls, ch]) => {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = ch;
      brand.appendChild(span);
    });

    const links = document.createElement('div');
    links.className = 'ksh-links';

    const catalogLink = document.createElement('a');
    catalogLink.href = catalogUrl;
    catalogLink.className = 'ksh-btn ksh-btn-catalog';
    catalogLink.title = 'Return to Interactive Tools Catalog';
    const catalogArrow = document.createElement('span');
    catalogArrow.textContent = '←';
    const catalogText = document.createElement('span');
    catalogText.className = 'btn-text';
    catalogText.textContent = 'CATALOG';
    catalogLink.appendChild(catalogArrow);
    catalogLink.appendChild(catalogText);

    const containerLink = document.createElement('a');
    containerLink.href = containerUrl;
    containerLink.className = 'ksh-btn ksh-btn-container';
    containerLink.title = 'Open inside KYZER Studio Container (Fullscreen, Mute, Zoom)';
    const containerIcon = document.createElement('span');
    containerIcon.textContent = '⛶';
    const containerText = document.createElement('span');
    containerText.className = 'btn-text';
    containerText.textContent = 'STUDIO CONTAINER';
    containerLink.appendChild(containerIcon);
    containerLink.appendChild(containerText);

    links.appendChild(catalogLink);
    links.appendChild(containerLink);

    const minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'ksh-minimize-toggle';
    minBtn.id = 'kshMinimizeBtn';
    minBtn.title = 'Collapse HUD';
    minBtn.setAttribute('aria-label', 'Collapse HUD');
    minBtn.setAttribute('aria-expanded', 'true');
    minBtn.textContent = '✕';

    hud.appendChild(dragHandle);
    hud.appendChild(brand);
    hud.appendChild(links);
    hud.appendChild(minBtn);

    document.body.appendChild(hud);

    // 5. Positioning, clamping, persistence, and drag state
    let isMin = false;
    let savedAnchor = loadSavedPosition();
    let activePointerId = null;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    let hasMoved = false;

    function getViewportSize() {
      const docEl = document.documentElement;
      const width = docEl && docEl.clientWidth
        ? Math.min(window.innerWidth || docEl.clientWidth, docEl.clientWidth)
        : (window.innerWidth || 0);
      const height = docEl && docEl.clientHeight
        ? Math.min(window.innerHeight || docEl.clientHeight, docEl.clientHeight)
        : (window.innerHeight || 0);
      return { width, height };
    }

    function clamp(value, min, max) {
      const safeMax = Math.max(min, max);
      return Math.min(Math.max(value, min), safeMax);
    }

    function getSafeMargin(viewSize, elSize) {
      return viewSize >= elSize + VIEWPORT_MARGIN * 2 ? VIEWPORT_MARGIN : 0;
    }

    function clampCoords(left, top, elWidth, elHeight, vw, vh) {
      const marginX = getSafeMargin(vw, elWidth);
      const marginY = getSafeMargin(vh, elHeight);
      return {
        left: clamp(left, marginX, vw - elWidth - marginX),
        top: clamp(top, marginY, vh - elHeight - marginY)
      };
    }

    function anchorFromCoords(left, top, elWidth, elHeight, vw, vh) {
      const anchorX = (left + elWidth / 2) <= vw / 2 ? 'left' : 'right';
      const anchorY = (top + elHeight / 2) <= vh / 2 ? 'top' : 'bottom';
      const offsetX = anchorX === 'left'
        ? Math.round(left)
        : Math.round(vw - (left + elWidth));
      const offsetY = anchorY === 'top'
        ? Math.round(top)
        : Math.round(vh - (top + elHeight));
      return {
        anchorX,
        anchorY,
        offsetX: Math.max(0, offsetX),
        offsetY: Math.max(0, offsetY)
      };
    }

    function coordsFromAnchor(anchor, elWidth, elHeight, vw, vh) {
      const rawLeft = anchor.anchorX === 'right'
        ? vw - elWidth - anchor.offsetX
        : anchor.offsetX;
      const rawTop = anchor.anchorY === 'bottom'
        ? vh - elHeight - anchor.offsetY
        : anchor.offsetY;
      return clampCoords(rawLeft, rawTop, elWidth, elHeight, vw, vh);
    }

    function applyAnchor(anchor) {
      if (anchor.anchorX === 'left') {
        hud.style.left = `${anchor.offsetX}px`;
        hud.style.right = 'auto';
      } else {
        hud.style.right = `${anchor.offsetX}px`;
        hud.style.left = 'auto';
      }
      if (anchor.anchorY === 'top') {
        hud.style.top = `${anchor.offsetY}px`;
        hud.style.bottom = 'auto';
      } else {
        hud.style.bottom = `${anchor.offsetY}px`;
        hud.style.top = 'auto';
      }
    }

    function applyClampedAnchor(anchor) {
      const { width: vw, height: vh } = getViewportSize();
      const rect = hud.getBoundingClientRect();
      if (vw === 0 || vh === 0 || (rect.width === 0 && rect.height === 0)) return;
      const clamped = coordsFromAnchor(anchor, rect.width, rect.height, vw, vh);
      const useLeft = anchor.anchorX === 'left' || rect.width >= vw;
      const useTop = anchor.anchorY === 'top' || rect.height >= vh;
      applyAnchor({
        anchorX: useLeft ? 'left' : 'right',
        anchorY: useTop ? 'top' : 'bottom',
        offsetX: useLeft
          ? Math.max(0, Math.round(clamped.left))
          : Math.max(0, Math.round(vw - (clamped.left + rect.width))),
        offsetY: useTop
          ? Math.max(0, Math.round(clamped.top))
          : Math.max(0, Math.round(vh - (clamped.top + rect.height)))
      });
    }

    function loadSavedPosition() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        if (
          (parsed.anchorX === 'left' || parsed.anchorX === 'right') &&
          (parsed.anchorY === 'top' || parsed.anchorY === 'bottom') &&
          typeof parsed.offsetX === 'number' && Number.isFinite(parsed.offsetX) &&
          typeof parsed.offsetY === 'number' && Number.isFinite(parsed.offsetY)
        ) {
          return {
            anchorX: parsed.anchorX,
            anchorY: parsed.anchorY,
            offsetX: Math.max(0, parsed.offsetX),
            offsetY: Math.max(0, parsed.offsetY)
          };
        }
        if (
          typeof parsed.left === 'number' && Number.isFinite(parsed.left) &&
          typeof parsed.top === 'number' && Number.isFinite(parsed.top)
        ) {
          return {
            anchorX: 'left',
            anchorY: 'top',
            offsetX: Math.max(0, parsed.left),
            offsetY: Math.max(0, parsed.top)
          };
        }
        return null;
      } catch (_) {
        return null;
      }
    }

    function savePosition(anchor) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(anchor));
      } catch (_) {}
    }

    function clearSavedPosition() {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (_) {}
    }

    function syncMinimizeButton() {
      if (!isMin) {
        minBtn.textContent = '✕';
        minBtn.title = 'Collapse HUD';
      } else {
        const { width: vw } = getViewportSize();
        const rect = hud.getBoundingClientRect();
        const isLeftSide = savedAnchor
          ? savedAnchor.anchorX === 'left'
          : (vw > 0 && (rect.left + rect.width / 2) <= vw / 2);
        minBtn.textContent = isLeftSide ? '▶' : '◀';
        minBtn.title = 'Expand KYZER Navigation';
      }
      minBtn.setAttribute('aria-label', minBtn.title);
      minBtn.setAttribute('aria-expanded', String(!isMin));
    }

    function resetPosition() {
      savedAnchor = null;
      clearSavedPosition();
      hud.style.left = '';
      hud.style.top = '';
      hud.style.right = '';
      hud.style.bottom = '';
      syncMinimizeButton();
    }

    if (savedAnchor) {
      applyClampedAnchor(savedAnchor);
    }
    syncMinimizeButton();

    // Pointer-based dragging on handle
    function finishDrag(e) {
      if (activePointerId === null || (e && e.pointerId !== activePointerId)) return;
      const pointerId = activePointerId;
      activePointerId = null;
      try {
        if (dragHandle.hasPointerCapture && dragHandle.hasPointerCapture(pointerId)) {
          dragHandle.releasePointerCapture(pointerId);
        }
      } catch (_) {}
      hud.classList.remove('dragging');
      if (hasMoved) {
        hasMoved = false;
        const { width: vw, height: vh } = getViewportSize();
        const rect = hud.getBoundingClientRect();
        if (vw > 0 && vh > 0 && (rect.width > 0 || rect.height > 0)) {
          const clamped = clampCoords(rect.left, rect.top, rect.width, rect.height, vw, vh);
          savedAnchor = anchorFromCoords(clamped.left, clamped.top, rect.width, rect.height, vw, vh);
          applyAnchor(savedAnchor);
          savePosition(savedAnchor);
        }
        syncMinimizeButton();
      }
    }

    dragHandle.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (activePointerId !== null) return;
      const rect = hud.getBoundingClientRect();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startLeft = rect.left;
      startTop = rect.top;
      hasMoved = false;
      try {
        dragHandle.setPointerCapture(e.pointerId);
      } catch (_) {}
    });

    dragHandle.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!hasMoved) {
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
        hasMoved = true;
        hud.classList.add('dragging');
      }
      const { width: vw, height: vh } = getViewportSize();
      const rect = hud.getBoundingClientRect();
      const clamped = clampCoords(startLeft + dx, startTop + dy, rect.width, rect.height, vw, vh);
      hud.style.left = `${Math.round(clamped.left)}px`;
      hud.style.top = `${Math.round(clamped.top)}px`;
      hud.style.right = 'auto';
      hud.style.bottom = 'auto';
    });

    dragHandle.addEventListener('pointerup', finishDrag);
    dragHandle.addEventListener('pointercancel', finishDrag);
    dragHandle.addEventListener('lostpointercapture', finishDrag);

    dragHandle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetPosition();
    });

    window.addEventListener('resize', () => {
      if (savedAnchor && activePointerId === null) {
        applyClampedAnchor(savedAnchor);
      }
      syncMinimizeButton();
    });

    // 6. Minimize toggle functionality
    minBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      isMin = !isMin;
      hud.classList.toggle('minimized', isMin);
      if (savedAnchor) {
        applyClampedAnchor(savedAnchor);
      }
      syncMinimizeButton();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHUD);
  } else {
    initHUD();
  }
})();
