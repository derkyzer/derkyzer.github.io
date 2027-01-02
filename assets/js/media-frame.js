/* ============================================================================
   Shared Media-Frame Loader (window.KyzerMediaFrame)
   - Auto-binds [data-media-frame] on DOMContentLoaded
   - Zero-flash immediate .is-loaded on cached images (complete && naturalWidth > 0)
   - 150ms grace delay before revealing .is-pending skeleton readout
   - Safe non-blocking img.decode() handling and broken-image fallback state
   ============================================================================ */

(() => {
  'use strict';

  const SELECTOR = '[data-media-frame]';
  const GRACE_MS = 150;
  const DEFAULT_STATUS = 'DECODING FRAME…';

  // Track per-frame cleanup state so re-observing never duplicates listeners or leaks timers
  const frameState = new WeakMap();

  function cleanup(el) {
    const prev = frameState.get(el);
    if (!prev) return;
    if (prev.timer !== null) {
      window.clearTimeout(prev.timer);
      prev.timer = null;
    }
    if (prev.img) {
      prev.img.removeEventListener('load', prev.onLoad);
      prev.img.removeEventListener('error', prev.onError);
    }
    frameState.delete(el);
  }

  function observe(el) {
    if (!el || el.nodeType !== 1) return;

    cleanup(el);

    const img = el.querySelector('img');
    const labelEl = el.querySelector('.kyzer-frame-label');
    const errorEl = el.querySelector('.kyzer-frame-error');

    const statusText = el.getAttribute('data-frame-status') || DEFAULT_STATUS;
    if (labelEl && statusText) {
      labelEl.textContent = statusText;
    }

    if (!img) return;

    let settled = false;
    const state = { img, timer: null, onLoad: null, onError: null };

    function clearGraceTimer() {
      if (state.timer !== null) {
        window.clearTimeout(state.timer);
        state.timer = null;
      }
    }

    function markLoaded() {
      settled = true;
      clearGraceTimer();
      el.classList.remove('is-pending', 'is-error');
      el.classList.add('is-loaded');
      if (errorEl) errorEl.hidden = true;
    }

    function markError() {
      settled = true;
      clearGraceTimer();
      el.classList.remove('is-pending', 'is-loaded');
      el.classList.add('is-error');
      if (errorEl) errorEl.hidden = false;
    }

    function safeDecode() {
      if (typeof img.decode !== 'function') return;
      try {
        const promise = img.decode();
        if (promise && typeof promise.catch === 'function') {
          promise.catch(() => {});
        }
      } catch (_) {
        // Ignore synchronous decode exceptions
      }
    }

    state.onLoad = () => {
      if (img.naturalWidth === 0) {
        markError();
        return;
      }
      safeDecode();
      markLoaded();
    };

    state.onError = () => {
      markError();
    };

    // Cached or already-settled check at bind time (zero flash on cached frames)
    if (img.complete) {
      if (img.naturalWidth > 0) {
        safeDecode();
        markLoaded();
      } else {
        markError();
      }
      return;
    }

    // Still loading: reset error/loaded classes and arm 150ms grace timer
    el.classList.remove('is-loaded', 'is-error');
    if (errorEl) errorEl.hidden = true;

    img.addEventListener('load', state.onLoad, { once: true });
    img.addEventListener('error', state.onError, { once: true });

    state.timer = window.setTimeout(() => {
      state.timer = null;
      if (settled) return;
      if (img.complete) {
        if (img.naturalWidth > 0) {
          safeDecode();
          markLoaded();
        } else {
          markError();
        }
        return;
      }
      el.classList.add('is-pending');
    }, GRACE_MS);

    frameState.set(el, state);
  }

  function bind(root = document) {
    if (!root) return;
    if (root.nodeType === 1 && typeof root.matches === 'function' && root.matches(SELECTOR)) {
      observe(root);
    }
    if (typeof root.querySelectorAll === 'function') {
      const nodes = root.querySelectorAll(SELECTOR);
      for (let i = 0; i < nodes.length; i += 1) {
        observe(nodes[i]);
      }
    }
  }

  function refresh() {
    bind(document);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bind(document));
  } else {
    bind(document);
  }

  window.KyzerMediaFrame = {
    bind,
    observe,
    refresh,
  };
})();
