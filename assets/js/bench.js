/* KYZER ?bench=1 Thin Browser Overlay Client
 * Connects on user gesture to local bench_server.py (http://127.0.0.1:8790).
 * Phase A live tuning / CSS patch / diff copy work fully offline.
 * Bearer token lives strictly in memory / sessionStorage (never localStorage or repo).
 */
(() => {
  'use strict';

  if (window.__KYZER_BENCH_LOADED__) return;
  window.__KYZER_BENCH_LOADED__ = true;

  const ADAPTER_URL = 'http://127.0.0.1:8790';
  const TOKEN_KEY = 'kyzer_bench_token';
  const MAX_BODY_BYTES = 60000;

  const state = {
    open: false,
    pickingSticky: false,
    pickingChord: false,
    connected: false,
    alloOk: false,
    adapterInfo: null,
    token: readSessionToken(),
    selectedEl: null,
    selectedOrigin: null,
    baselineStyles: new Map(), // el -> { prop: inlineValue }
    stagedChanges: new Map(),  // selector -> { prop: value }
    lastProposal: null,        // { request_id, rel_path, unified_diff, summary, usage }
    busy: false,
    viewportPreset: null
  };

  function readSessionToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function writeSessionToken(val) {
    state.token = String(val || '').trim();
    try {
      if (state.token) {
        sessionStorage.setItem(TOKEN_KEY, state.token);
      } else {
        sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (e) {
      // Ignore storage errors
    }
  }

  function makeRequestId(prefix = 'bench') {
    const rand = Math.random().toString(36).slice(2, 10);
    return `${prefix}-${Date.now()}-${rand}`;
  }

  function isBenchNode(el) {
    if (!el || el.nodeType !== 1) return false;
    return Boolean(
      el.closest &&
      el.closest('[data-bench-ui="1"], .bench-panel, .bench-launcher, .bench-pointer-shield, .bench-highlight')
    );
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function parseBenchSrc(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const attr = cur.getAttribute('data-bench-src');
      if (attr) {
        const m = attr.match(/^(.+):(\d+)$/);
        if (m) {
          return { module_path: m[1], line: parseInt(m[2], 10) || 0, raw: attr };
        }
        return { module_path: attr, line: 0, raw: attr };
      }
      cur = cur.parentElement;
    }
    const p = location.pathname.replace(/^\/+/, '');
    const guess = !p || p.endsWith('/') ? `${p}index.html` : p;
    return { module_path: guess || 'index.html', line: 0, raw: '' };
  }

  function buildUniqueSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) {
      return `#${CSS.escape ? CSS.escape(el.id) : el.id}`;
    }
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement && depth < 5) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) {
        part = `#${CSS.escape ? CSS.escape(cur.id) : cur.id}`;
        parts.unshift(part);
        break;
      }
      const cls = Array.from(cur.classList || [])
        .filter((c) => !c.startsWith('bench-'))
        .slice(0, 2);
      if (cls.length) {
        part += '.' + cls.map((c) => (CSS.escape ? CSS.escape(c) : c)).join('.');
      }
      const parent = cur.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((s) => s.tagName === cur.tagName);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(cur) + 1})`;
        }
      }
      parts.unshift(part);
      cur = parent;
      depth++;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }

  function buildOrigin(el) {
    const rect = el.getBoundingClientRect();
    const src = parseBenchSrc(el);
    const selector = buildUniqueSelector(el);
    const tag = el.tagName.toLowerCase();
    const id = el.id || '';
    const locationLabel = src.line > 0 ? `${src.module_path}:${src.line}` : src.module_path;
    const headLabel = id ? `${tag}#${id}` : tag;
    return {
      widget_class: tag,
      object_name: id,
      selector,
      module_path: src.module_path,
      line: src.line,
      symbol: (el.getAttribute('aria-label') || el.className || '').toString().trim().slice(0, 80),
      geometry: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      inherited_from: '',
      location_label: locationLabel,
      display_origin: `${headLabel} — ${locationLabel}`
    };
  }

  function getTrimmedHtmlSnippet(el, maxChars = 4000) {
    if (!el) return '';
    const raw = (el.outerHTML || '').replace(/\sdata-bench-src="[^"]*"/g, '');
    if (raw.length <= maxChars) return raw;
    return raw.slice(0, maxChars) + '\n<!-- ...truncated... -->';
  }

  function readComputedSubset(el) {
    const cs = getComputedStyle(el);
    return {
      display: cs.display,
      flex_direction: cs.flexDirection,
      gap: cs.gap,
      align_items: cs.alignItems,
      justify_content: cs.justifyContent,
      padding: cs.padding,
      margin: cs.margin,
      border_radius: cs.borderRadius,
      opacity: cs.opacity,
      font_size: cs.fontSize,
      line_height: cs.lineHeight,
      color: cs.color,
      background_color: cs.backgroundColor
    };
  }

  function rgbToHex(rgb) {
    if (!rgb || rgb === 'transparent') return '#000000';
    const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (!m) return '#000000';
    const toHex = (n) => Math.max(0, Math.min(255, parseInt(n, 10) || 0)).toString(16).padStart(2, '0');
    return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
  }

  function camelToKebab(prop) {
    return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  }

  function buildCssPatch() {
    const blocks = [];
    state.stagedChanges.forEach((props, selector) => {
      const lines = Object.entries(props).map(([k, v]) => `  ${camelToKebab(k)}: ${v};`);
      if (lines.length) {
        blocks.push(`${selector} {\n${lines.join('\n')}\n}`);
      }
    });
    return blocks.join('\n\n');
  }

  function buildPseudoDiff() {
    const patch = buildCssPatch();
    if (!patch) return '';
    const rel = (state.selectedOrigin && state.selectedOrigin.module_path) || 'assets/css/site.css';
    const added = patch.split('\n').map((l) => `+${l}`).join('\n');
    return `--- a/${rel}\n+++ b/${rel}\n@@ -1,0 +1,${patch.split('\n').length} @@\n${added}\n`;
  }

  async function queryLoopbackPermission() {
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
      return 'unavailable';
    }
    try {
      const res = await navigator.permissions.query({ name: 'loopback-network' });
      return res && res.state ? res.state : 'unknown';
    } catch (e) {
      return 'unsupported';
    }
  }

  async function benchFetch(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = {
      Accept: 'application/json'
    };
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    let body;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    const fetchOpts = {
      method,
      headers,
      mode: 'cors',
      cache: 'no-store',
      targetAddressSpace: 'loopback'
    };
    if (body !== undefined) {
      fetchOpts.body = body;
    }
    const resp = await fetch(`${ADAPTER_URL}${path}`, fetchOpts);
    let data = null;
    try {
      data = await resp.json();
    } catch (e) {
      data = { ok: false, error: 'invalid_json', detail: `HTTP ${resp.status}` };
    }
    if (!resp.ok) {
      const err = new Error((data && (data.detail || data.error)) || `HTTP ${resp.status}`);
      err.status = resp.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // --- DOM Construction ---
  const shield = document.createElement('div');
  shield.className = 'bench-pointer-shield';
  shield.setAttribute('data-bench-ui', '1');
  shield.setAttribute('aria-hidden', 'true');

  const highlight = document.createElement('div');
  highlight.className = 'bench-highlight';
  highlight.setAttribute('data-bench-ui', '1');
  highlight.setAttribute('aria-hidden', 'true');
  const highlightLabel = document.createElement('div');
  highlightLabel.className = 'bench-highlight-label';
  highlight.appendChild(highlightLabel);

  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'bench-launcher';
  launcher.setAttribute('data-bench-ui', '1');
  launcher.innerHTML = '<span class="bench-dot" id="benchLauncherDot"></span><span>Bench</span>';

  const panel = document.createElement('aside');
  panel.className = 'bench-panel';
  panel.setAttribute('data-bench-ui', '1');
  panel.setAttribute('aria-label', 'KYZER Bench Overlay');

  panel.innerHTML = `
    <div class="bench-header">
      <div class="bench-title">
        <span class="bench-dot" id="benchConnDot"></span>
        <span>BENCH</span>
      </div>
      <div class="bench-header-actions">
        <button type="button" class="bench-btn" id="benchPickBtn" title="Toggle element picker (or hold Ctrl+Alt)">Pick</button>
        <button type="button" class="bench-btn" id="benchCloseBtn" title="Close Bench (Alt+Shift+.)">×</button>
      </div>
    </div>
    <div class="bench-body">
      <section class="bench-section">
        <div class="bench-section-head">
          <span>Local Adapter</span>
          <span id="benchAdapterBadge" class="bench-meta">Offline (Phase A ready)</span>
        </div>
        <div class="bench-field">
          <label for="benchTokenInput">
            <span>Bearer Token (sessionStorage only)</span>
            <span id="benchPermState"></span>
          </label>
          <input type="password" class="bench-input" id="benchTokenInput" autocomplete="off" placeholder="Paste local bench token" />
        </div>
        <div class="bench-row">
          <button type="button" class="bench-btn bench-btn-primary" id="benchConnectBtn">Connect local bench</button>
          <span class="bench-meta" id="benchTargetUrl">${ADAPTER_URL}</span>
        </div>
        <div class="bench-status" id="benchStatus" role="status" aria-live="polite">
          Hold <strong>Ctrl+Alt</strong> or click <strong>Pick</strong> to inspect any element. Phase A works offline.
        </div>
      </section>

      <section class="bench-section">
        <div class="bench-section-head">
          <span>Viewport Presets</span>
          <span id="benchViewportReadout" class="bench-meta">${window.innerWidth}×${window.innerHeight}</span>
        </div>
        <div class="bench-row">
          <button type="button" class="bench-btn" data-vp="390">390 Mobile</button>
          <button type="button" class="bench-btn" data-vp="768">768 Tab</button>
          <button type="button" class="bench-btn" data-vp="1280">1280 Lap</button>
          <button type="button" class="bench-btn" data-vp="1440">1440 Desk</button>
          <button type="button" class="bench-btn" data-vp="1920">1920 UW</button>
          <button type="button" class="bench-btn" data-vp="reset">Reset</button>
        </div>
      </section>

      <section class="bench-section">
        <div class="bench-section-head">
          <span>Selected Element</span>
          <button type="button" class="bench-btn" id="benchClearSelBtn">Clear</button>
        </div>
        <div class="bench-origin-box" id="benchOriginBox">None selected. Hold Ctrl+Alt and click an element (links are safely shielded).</div>
        <div id="benchTuneControls" class="bench-grid-2"></div>
        <div class="bench-row">
          <button type="button" class="bench-btn" id="benchCopyCssBtn">Copy CSS</button>
          <button type="button" class="bench-btn" id="benchCopyDiffBtn">Copy Diff</button>
          <button type="button" class="bench-btn" id="benchResetTuneBtn">Reset Edits</button>
        </div>
      </section>

      <section class="bench-section">
        <div class="bench-section-head">
          <span>Propose Edit (bench_server)</span>
          <span class="bench-meta">read_only · text/DOM</span>
        </div>
        <div class="bench-field">
          <label for="benchPromptInput">1–2 sentence instruction</label>
          <textarea class="bench-textarea" id="benchPromptInput" placeholder="e.g. Increase vertical gap between hero CTA buttons to 16px and keep mobile stacked."></textarea>
        </div>
        <div class="bench-row">
          <button type="button" class="bench-btn bench-btn-primary" id="benchProposeBtn">Propose</button>
          <button type="button" class="bench-btn bench-btn-magenta" id="benchApplyBtn" disabled>Apply</button>
        </div>
        <div id="benchProposalSummary" class="bench-meta" hidden></div>
        <div id="benchTelemetry" class="bench-telemetry" hidden></div>
        <pre id="benchDiffView" class="bench-diff" hidden></pre>
      </section>

      <section class="bench-section">
        <div class="bench-section-head">
          <span>Check &amp; Commit</span>
          <span class="bench-meta">explicit only</span>
        </div>
        <div class="bench-row">
          <button type="button" class="bench-btn" id="benchCheckBuildDryBtn">Check Build (dry)</button>
          <button type="button" class="bench-btn" id="benchCheckBuildBtn">Build Site</button>
          <button type="button" class="bench-btn bench-btn-yellow" id="benchCheckCleanBtn">Publish Clean</button>
        </div>
        <div class="bench-field">
          <label for="benchCommitMsg">Commit Message</label>
          <input type="text" class="bench-input" id="benchCommitMsg" placeholder="style(home): tweak hero spacing" />
        </div>
        <div class="bench-field">
          <label for="benchCommitFiles">Files (comma-separated)</label>
          <input type="text" class="bench-input" id="benchCommitFiles" placeholder="index.html" />
        </div>
        <div class="bench-row">
          <label class="bench-checkbox">
            <input type="checkbox" id="benchCommitPush" />
            <span>push</span>
          </label>
          <button type="button" class="bench-btn bench-btn-magenta" id="benchCommitBtn">Commit</button>
        </div>
        <pre id="benchCheckOutput" class="bench-diff" hidden></pre>
      </section>

      <div class="bench-hint">
        Shortcut: <strong>Alt+Shift+.</strong> toggle bench · <strong>Ctrl+Alt</strong>+Click pick · <strong>Esc</strong> cancel pick.
      </div>
    </div>
  `;

  document.body.appendChild(shield);
  document.body.appendChild(highlight);
  document.body.appendChild(launcher);
  document.body.appendChild(panel);

  const elLauncherDot = document.getElementById('benchLauncherDot');
  const elConnDot = document.getElementById('benchConnDot');
  const elAdapterBadge = document.getElementById('benchAdapterBadge');
  const elPermState = document.getElementById('benchPermState');
  const elTokenInput = document.getElementById('benchTokenInput');
  const elConnectBtn = document.getElementById('benchConnectBtn');
  const elPickBtn = document.getElementById('benchPickBtn');
  const elCloseBtn = document.getElementById('benchCloseBtn');
  const elStatus = document.getElementById('benchStatus');
  const elOriginBox = document.getElementById('benchOriginBox');
  const elTuneControls = document.getElementById('benchTuneControls');
  const elClearSelBtn = document.getElementById('benchClearSelBtn');
  const elCopyCssBtn = document.getElementById('benchCopyCssBtn');
  const elCopyDiffBtn = document.getElementById('benchCopyDiffBtn');
  const elResetTuneBtn = document.getElementById('benchResetTuneBtn');
  const elPromptInput = document.getElementById('benchPromptInput');
  const elProposeBtn = document.getElementById('benchProposeBtn');
  const elApplyBtn = document.getElementById('benchApplyBtn');
  const elProposalSummary = document.getElementById('benchProposalSummary');
  const elTelemetry = document.getElementById('benchTelemetry');
  const elDiffView = document.getElementById('benchDiffView');
  const elCheckBuildDryBtn = document.getElementById('benchCheckBuildDryBtn');
  const elCheckBuildBtn = document.getElementById('benchCheckBuildBtn');
  const elCheckCleanBtn = document.getElementById('benchCheckCleanBtn');
  const elCommitMsg = document.getElementById('benchCommitMsg');
  const elCommitFiles = document.getElementById('benchCommitFiles');
  const elCommitPush = document.getElementById('benchCommitPush');
  const elCommitBtn = document.getElementById('benchCommitBtn');
  const elCheckOutput = document.getElementById('benchCheckOutput');
  const elViewportReadout = document.getElementById('benchViewportReadout');

  elTokenInput.value = state.token;

  function setStatus(text, kind = 'info') {
    elStatus.textContent = text;
    elStatus.classList.remove('is-err', 'is-ok');
    if (kind === 'err') elStatus.classList.add('is-err');
    if (kind === 'ok') elStatus.classList.add('is-ok');
  }

  function updateConnIndicators() {
    elLauncherDot.classList.remove('is-ok', 'is-warn', 'is-err');
    elConnDot.classList.remove('is-ok', 'is-warn', 'is-err');
    if (state.connected && state.alloOk) {
      elLauncherDot.classList.add('is-ok');
      elConnDot.classList.add('is-ok');
      elAdapterBadge.textContent = 'Connected · Allo OK';
    } else if (state.connected) {
      elLauncherDot.classList.add('is-warn');
      elConnDot.classList.add('is-warn');
      elAdapterBadge.textContent = 'Adapter OK · Allo offline';
    } else {
      elAdapterBadge.textContent = 'Offline (Phase A ready)';
    }
  }

  function setOpen(open) {
    state.open = Boolean(open);
    window.KYZER_BENCH_ACTIVE = state.open;
    panel.classList.toggle('is-open', state.open);
    if (!state.open) {
      state.pickingSticky = false;
      state.pickingChord = false;
      syncShield();
      hideHighlight();
    }
  }

  function syncShield() {
    const active = state.open && (state.pickingSticky || state.pickingChord);
    shield.classList.toggle('is-active', active);
    elPickBtn.classList.toggle('is-active', state.pickingSticky);
    elPickBtn.classList.toggle('bench-btn-magenta', state.pickingSticky);
    if (!active && !state.selectedEl) {
      hideHighlight();
    } else if (!active && state.selectedEl) {
      showHighlight(state.selectedEl, true);
    }
  }

  function hideHighlight() {
    highlight.classList.remove('is-active', 'is-selected');
  }

  function showHighlight(el, isSelected) {
    if (!el || !el.isConnected || isBenchNode(el)) {
      hideHighlight();
      return;
    }
    const r = el.getBoundingClientRect();
    highlight.style.left = `${Math.round(r.left)}px`;
    highlight.style.top = `${Math.round(r.top)}px`;
    highlight.style.width = `${Math.max(0, Math.round(r.width))}px`;
    highlight.style.height = `${Math.max(0, Math.round(r.height))}px`;
    highlight.classList.add('is-active');
    highlight.classList.toggle('is-selected', Boolean(isSelected));
    const src = parseBenchSrc(el);
    const idPart = el.id ? `#${el.id}` : '';
    const srcPart = src.raw ? ` · ${src.raw}` : '';
    highlightLabel.textContent = `${el.tagName.toLowerCase()}${idPart} (${Math.round(r.width)}×${Math.round(r.height)})${srcPart}`;
  }

  function elementFromPointUnderShield(x, y) {
    const prev = shield.style.pointerEvents;
    shield.style.pointerEvents = 'none';
    const hit = document.elementFromPoint(x, y);
    shield.style.pointerEvents = prev;
    if (!hit || isBenchNode(hit) || hit === document.documentElement) return null;
    return hit;
  }

  function recordBaseline(el, prop) {
    if (!state.baselineStyles.has(el)) {
      state.baselineStyles.set(el, {});
    }
    const map = state.baselineStyles.get(el);
    if (!(prop in map)) {
      map[prop] = el.style[prop] || '';
    }
  }

  function applyLiveStyle(el, prop, value) {
    if (!el || !state.selectedOrigin) return;
    recordBaseline(el, prop);
    el.style[prop] = value;
    const sel = state.selectedOrigin.selector;
    if (!state.stagedChanges.has(sel)) {
      state.stagedChanges.set(sel, {});
    }
    state.stagedChanges.get(sel)[prop] = value;
    showHighlight(el, true);
  }

  function addTextControl(label, prop, initialVal, placeholder) {
    const wrap = document.createElement('div');
    wrap.className = 'bench-field';
    const lbl = document.createElement('label');
    lbl.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'bench-input';
    inp.value = initialVal;
    inp.placeholder = placeholder || '';
    inp.addEventListener('change', () => {
      if (state.selectedEl) applyLiveStyle(state.selectedEl, prop, inp.value.trim());
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && state.selectedEl) {
        applyLiveStyle(state.selectedEl, prop, inp.value.trim());
      }
    });
    wrap.appendChild(lbl);
    wrap.appendChild(inp);
    elTuneControls.appendChild(wrap);
  }

  function addSelectControl(label, prop, options, initialVal) {
    const wrap = document.createElement('div');
    wrap.className = 'bench-field';
    const lbl = document.createElement('label');
    lbl.textContent = label;
    const sel = document.createElement('select');
    sel.className = 'bench-select';
    options.forEach((opt) => {
      const o = document.createElement('option');
      o.value = opt;
      o.textContent = opt;
      if (opt === initialVal) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      if (state.selectedEl) applyLiveStyle(state.selectedEl, prop, sel.value);
    });
    wrap.appendChild(lbl);
    wrap.appendChild(sel);
    elTuneControls.appendChild(wrap);
  }

  function addColorControl(label, prop, initialRgb) {
    const wrap = document.createElement('div');
    wrap.className = 'bench-field';
    const lbl = document.createElement('label');
    lbl.textContent = label;
    const row = document.createElement('div');
    row.className = 'bench-color-wrap';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = rgbToHex(initialRgb);
    const txt = document.createElement('input');
    txt.type = 'text';
    txt.className = 'bench-input';
    txt.value = initialRgb;
    picker.addEventListener('input', () => {
      txt.value = picker.value;
      if (state.selectedEl) applyLiveStyle(state.selectedEl, prop, picker.value);
    });
    txt.addEventListener('change', () => {
      if (state.selectedEl) applyLiveStyle(state.selectedEl, prop, txt.value.trim());
    });
    row.appendChild(picker);
    row.appendChild(txt);
    wrap.appendChild(lbl);
    wrap.appendChild(row);
    elTuneControls.appendChild(wrap);
  }

  function renderTuneControls(el) {
    elTuneControls.innerHTML = '';
    if (!el) return;
    const cs = getComputedStyle(el);
    const isFlexOrGrid = cs.display.includes('flex') || cs.display.includes('grid');
    if (isFlexOrGrid) {
      addTextControl('gap', 'gap', cs.gap === 'normal' ? '0px' : cs.gap, '12px');
      addSelectControl(
        'align-items',
        'alignItems',
        ['normal', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
        cs.alignItems
      );
      addSelectControl(
        'justify-content',
        'justifyContent',
        ['normal', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'],
        cs.justifyContent
      );
      if (cs.display.includes('flex')) {
        addSelectControl(
          'flex-direction',
          'flexDirection',
          ['row', 'row-reverse', 'column', 'column-reverse'],
          cs.flexDirection
        );
      }
    }
    addTextControl('padding', 'padding', cs.padding, '8px 12px');
    addTextControl('margin', 'margin', cs.margin, '0px');
    addTextControl('border-radius', 'borderRadius', cs.borderRadius, '0px');
    addTextControl('opacity', 'opacity', cs.opacity, '1');
    addTextControl('font-size', 'fontSize', cs.fontSize, '14px');
    addTextControl('line-height', 'lineHeight', cs.lineHeight, '1.5');
    addColorControl('color', 'color', cs.color);
    addColorControl('background', 'backgroundColor', cs.backgroundColor);
  }

  function selectElement(el) {
    state.selectedEl = el;
    state.selectedOrigin = buildOrigin(el);
    const o = state.selectedOrigin;
    const srcNote = el.closest('[data-bench-src]') ? el.closest('[data-bench-src]').getAttribute('data-bench-src') : 'none';
    elOriginBox.textContent = `${o.display_origin}\nselector: ${o.selector}\nrect: ${o.geometry.x},${o.geometry.y} ${o.geometry.width}×${o.geometry.height}\ndata-bench-src: ${srcNote}`;
    if (o.module_path && !elCommitFiles.value.trim()) {
      elCommitFiles.value = o.module_path;
    }
    renderTuneControls(el);
    showHighlight(el, true);
    setStatus(`Selected ${o.display_origin}`, 'ok');
  }

  function clearSelection() {
    state.selectedEl = null;
    state.selectedOrigin = null;
    elOriginBox.textContent = 'None selected. Hold Ctrl+Alt and click an element (links are safely shielded).';
    elTuneControls.innerHTML = '';
    hideHighlight();
  }

  function resetLiveEdits() {
    state.baselineStyles.forEach((props, el) => {
      if (!el || !el.isConnected) return;
      Object.entries(props).forEach(([k, v]) => {
        el.style[k] = v;
      });
    });
    state.baselineStyles.clear();
    state.stagedChanges.clear();
    if (state.selectedEl) {
      renderTuneControls(state.selectedEl);
      showHighlight(state.selectedEl, true);
    }
    setStatus('Reset all Phase A inline edits.', 'info');
  }

  async function copyText(text, label) {
    if (!text) {
      setStatus(`No ${label} to copy yet.`, 'err');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`Copied ${label} (${text.length} chars).`, 'ok');
    } catch (e) {
      setStatus(`Clipboard copy failed: ${e.message}`, 'err');
    }
  }

  function renderProposal(data) {
    state.lastProposal = data;
    elProposalSummary.hidden = false;
    elProposalSummary.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = `${data.rel_path}: `;
    elProposalSummary.appendChild(strong);
    elProposalSummary.appendChild(document.createTextNode(data.summary || 'Proposed diff ready.'));

    const u = data.usage || {};
    const ratioPct = typeof u.cache_hit_ratio === 'number' ? `${(u.cache_hit_ratio * 100).toFixed(0)}%` : '0%';
    const cost = typeof u.cost_usd === 'number' ? `$${u.cost_usd.toFixed(5)}` : '$0';
    elTelemetry.innerHTML = '';
    [
      `uncached_in: ${u.uncached_in ?? 0}`,
      `cached_in: ${u.cached_in ?? 0}`,
      `out: ${u.out ?? 0}`,
      `cost: ${cost}`,
      `cache_hit: ${ratioPct}`
    ].forEach((txt) => {
      const chip = document.createElement('span');
      chip.className = 'bench-chip';
      chip.textContent = txt;
      elTelemetry.appendChild(chip);
    });
    elTelemetry.hidden = false;

    elDiffView.textContent = data.unified_diff || '(empty diff)';
    elDiffView.hidden = false;
    elApplyBtn.disabled = !data.unified_diff || !data.rel_path;
    if (data.rel_path) {
      elCommitFiles.value = data.rel_path;
    }
  }

  async function handleConnect() {
    writeSessionToken(elTokenInput.value);
    const perm = await queryLoopbackPermission();
    elPermState.textContent = perm && perm !== 'unavailable' ? `perm:${perm}` : '';
    setStatus('Probing http://127.0.0.1:8790/__bench/ping …', 'info');
    try {
      const info = await benchFetch('/__bench/ping', { method: 'GET' });
      state.connected = Boolean(info && info.ok);
      state.alloOk = Boolean(info && info.allo_bridge_ok);
      state.adapterInfo = info;
      updateConnIndicators();
      setStatus(
        state.alloOk
          ? `Connected to ${info.repo_name} (Allo ${info.allo_contract_version || 'bridge.v1'}, ${info.safety_mode || 'read_only'}).`
          : `Connected to adapter (${info.repo_name}), but upstream Allo bridge is unreachable.`,
        state.alloOk ? 'ok' : 'info'
      );
    } catch (e) {
      state.connected = false;
      state.alloOk = false;
      updateConnIndicators();
      setStatus(`Adapter connect failed: ${e.message}. Phase A still works offline.`, 'err');
    }
  }

  async function handlePropose() {
    if (state.busy) return;
    if (!state.selectedEl || !state.selectedOrigin) {
      setStatus('Select an element first before proposing an edit.', 'err');
      return;
    }
    const prompt = elPromptInput.value.trim();
    if (!prompt) {
      setStatus('Enter a 1–2 sentence edit prompt first.', 'err');
      return;
    }
    writeSessionToken(elTokenInput.value);
    const payload = {
      request_id: makeRequestId('propose'),
      prompt,
      origin: buildOrigin(state.selectedEl),
      html_snippet: getTrimmedHtmlSnippet(state.selectedEl, 4000),
      computed_styles: readComputedSubset(state.selectedEl),
      viewport_width: window.innerWidth,
      page_url: `${location.pathname}${location.search}`
    };
    // Guard against exceeding adapter 65536-byte body limit
    if (JSON.stringify(payload).length > MAX_BODY_BYTES) {
      payload.html_snippet = getTrimmedHtmlSnippet(state.selectedEl, 1000);
    }

    state.busy = true;
    elProposeBtn.disabled = true;
    setStatus('Requesting proposal from bench_server (read_only)…', 'info');
    try {
      const data = await benchFetch('/__bench/propose', { method: 'POST', body: payload });
      renderProposal(data);
      setStatus(`Proposal ready for ${data.rel_path}. Review diff before Apply.`, 'ok');
    } catch (e) {
      setStatus(`Propose failed: ${e.message}`, 'err');
    } finally {
      state.busy = false;
      elProposeBtn.disabled = false;
    }
  }

  async function handleApply() {
    if (state.busy || !state.lastProposal) return;
    writeSessionToken(elTokenInput.value);
    state.busy = true;
    elApplyBtn.disabled = true;
    setStatus(`Applying diff to ${state.lastProposal.rel_path}…`, 'info');
    try {
      const res = await benchFetch('/__bench/apply', {
        method: 'POST',
        body: {
          request_id: state.lastProposal.request_id,
          rel_path: state.lastProposal.rel_path,
          unified_diff: state.lastProposal.unified_diff
        }
      });
      setStatus(`Applied ${res.rel_path} (${res.bytes_written} bytes, sha256:${String(res.new_sha256 || '').slice(0, 8)}).`, 'ok');
    } catch (e) {
      setStatus(`Apply failed: ${e.message}`, 'err');
      elApplyBtn.disabled = false;
    } finally {
      state.busy = false;
    }
  }

  async function handleCheck(target, dryRun) {
    if (state.busy) return;
    writeSessionToken(elTokenInput.value);
    state.busy = true;
    setStatus(`Running check: ${target}${dryRun ? ' (dry-run)' : ''}…`, 'info');
    try {
      const res = await benchFetch('/__bench/check', {
        method: 'POST',
        body: { target, dry_run: Boolean(dryRun) }
      });
      const out = [
        `target: ${res.target} | exit_code: ${res.exit_code} | ${res.duration_ms}ms`,
        res.stdout_tail ? `--- stdout ---\n${res.stdout_tail}` : '',
        res.stderr_tail ? `--- stderr ---\n${res.stderr_tail}` : ''
      ].filter(Boolean).join('\n');
      elCheckOutput.textContent = out;
      elCheckOutput.hidden = false;
      setStatus(`Check ${target} exited ${res.exit_code}.`, res.exit_code === 0 ? 'ok' : 'err');
    } catch (e) {
      elCheckOutput.textContent = `error: ${e.message}`;
      elCheckOutput.hidden = false;
      setStatus(`Check failed: ${e.message}`, 'err');
    } finally {
      state.busy = false;
    }
  }

  async function handleCommit() {
    if (state.busy) return;
    const message = elCommitMsg.value.trim();
    if (!message) {
      setStatus('Enter a commit message first.', 'err');
      return;
    }
    const files = elCommitFiles.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!files.length) {
      setStatus('Specify at least one repo-relative file to commit.', 'err');
      return;
    }
    writeSessionToken(elTokenInput.value);
    const push = Boolean(elCommitPush.checked);
    state.busy = true;
    elCommitBtn.disabled = true;
    setStatus(`Committing ${files.length} file(s) (push: ${push})…`, 'info');
    try {
      const res = await benchFetch('/__bench/commit', {
        method: 'POST',
        body: { message, files, push }
      });
      elCheckOutput.textContent = `commit: ${res.commit_sha}\nbranch: ${res.branch}\nfiles: ${(res.files_committed || []).join(', ')}\npushed: ${Boolean(res.pushed)}`;
      elCheckOutput.hidden = false;
      setStatus(`Committed ${String(res.commit_sha || '').slice(0, 7)} on ${res.branch}.`, 'ok');
    } catch (e) {
      elCheckOutput.textContent = `commit error: ${e.message}`;
      elCheckOutput.hidden = false;
      setStatus(`Commit failed: ${e.message}`, 'err');
    } finally {
      state.busy = false;
      elCommitBtn.disabled = false;
    }
  }

  function applyViewportPreset(val) {
    if (val === 'reset') {
      state.viewportPreset = null;
      document.body.classList.remove('bench-viewport-preview');
      document.body.style.maxWidth = '';
      elViewportReadout.textContent = `${window.innerWidth}×${window.innerHeight}`;
    } else {
      const w = parseInt(val, 10);
      if (!Number.isFinite(w)) return;
      state.viewportPreset = w;
      document.body.classList.add('bench-viewport-preview');
      document.body.style.maxWidth = `${w}px`;
      elViewportReadout.textContent = `${w}px (win ${window.innerWidth})`;
    }
    if (state.selectedEl) showHighlight(state.selectedEl, true);
  }

  // --- Wire Events ---
  launcher.addEventListener('click', () => setOpen(!state.open));
  elCloseBtn.addEventListener('click', () => setOpen(false));
  elPickBtn.addEventListener('click', () => {
    state.pickingSticky = !state.pickingSticky;
    syncShield();
    setStatus(state.pickingSticky ? 'Picker active — click any element to select (Esc to cancel).' : 'Picker off.', 'info');
  });
  elConnectBtn.addEventListener('click', handleConnect);
  elTokenInput.addEventListener('change', () => writeSessionToken(elTokenInput.value));
  elClearSelBtn.addEventListener('click', clearSelection);
  elCopyCssBtn.addEventListener('click', () => copyText(buildCssPatch(), 'CSS patch'));
  elCopyDiffBtn.addEventListener('click', () => copyText(buildPseudoDiff(), 'diff'));
  elResetTuneBtn.addEventListener('click', resetLiveEdits);
  elProposeBtn.addEventListener('click', handlePropose);
  elApplyBtn.addEventListener('click', handleApply);
  elCheckBuildDryBtn.addEventListener('click', () => handleCheck('build_site', true));
  elCheckBuildBtn.addEventListener('click', () => handleCheck('build_site', false));
  elCheckCleanBtn.addEventListener('click', () => handleCheck('publish_clean', false));
  elCommitBtn.addEventListener('click', handleCommit);

  panel.querySelectorAll('[data-vp]').forEach((btn) => {
    btn.addEventListener('click', () => applyViewportPreset(btn.getAttribute('data-vp')));
  });

  // Pointer shield prevents Alt+Click on <a> from downloading or navigating
  shield.addEventListener('mousemove', (e) => {
    const hit = elementFromPointUnderShield(e.clientX, e.clientY);
    if (hit) showHighlight(hit, false);
    else hideHighlight();
  }, { passive: true });

  ['mousedown', 'pointerdown', 'click'].forEach((evtName) => {
    shield.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (evtName !== 'click') return;
      const hit = elementFromPointUnderShield(e.clientX, e.clientY);
      state.pickingSticky = false;
      state.pickingChord = false;
      syncShield();
      if (hit) selectElement(hit);
    }, true);
  });

  // Keyboard: Ctrl+Alt activates pointer shield; Alt+Shift+. toggles panel; Escape cancels picker
  window.addEventListener('keydown', (e) => {
    const isToggle = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'Period' || e.key === '.' || e.key === '>');
    if (isToggle) {
      e.preventDefault();
      setOpen(!state.open);
      return;
    }
    if (!state.open) return;
    if (e.key === 'Escape' && (state.pickingSticky || state.pickingChord)) {
      e.preventDefault();
      state.pickingSticky = false;
      state.pickingChord = false;
      syncShield();
      setStatus('Picker cancelled.', 'info');
      return;
    }
    if (e.ctrlKey && e.altKey && !e.metaKey && !isEditableTarget(document.activeElement)) {
      state.pickingChord = true;
      syncShield();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (state.pickingChord && (!e.ctrlKey || !e.altKey || e.key === 'Control' || e.key === 'Alt')) {
      state.pickingChord = false;
      syncShield();
    }
  });

  window.addEventListener('blur', () => {
    if (state.pickingChord) {
      state.pickingChord = false;
      syncShield();
    }
  });

  window.addEventListener('scroll', () => {
    if (state.open && state.selectedEl) showHighlight(state.selectedEl, true);
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (!state.viewportPreset) {
      elViewportReadout.textContent = `${window.innerWidth}×${window.innerHeight}`;
    }
    if (state.open && state.selectedEl) showHighlight(state.selectedEl, true);
  }, { passive: true });

  window.KYZER_BENCH_TOGGLE = (forceOpen) => {
    setOpen(typeof forceOpen === 'boolean' ? forceOpen : !state.open);
  };

  // Auto-open when loaded via ?bench=1 or Alt+Shift+.
  updateConnIndicators();
  setOpen(true);
})();
