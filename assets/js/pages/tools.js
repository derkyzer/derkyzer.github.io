/* Tools Catalog & Directory Explorer */
document.addEventListener('DOMContentLoaded', () => {
  const toolsContainer = document.getElementById('toolsContainer');
  const searchInput = document.getElementById('toolSearchInput');
  const countBadge = document.getElementById('toolCountBadge');
  const statusNotice = document.getElementById('toolsStatusNotice');
  const spotlightGrid = document.getElementById('spotlightGrid');
  const shuffleBtn = document.getElementById('shuffleSpotlightBtn');

  const MANIFEST_URL = '../data/tools-manifest.json';
  const GITHUB_API_BASE = 'https://api.github.com/repos/derkyzer/derkyzer.github.io';
  const FOLDER_STATE_STORAGE_KEY = 'kyzer_folder_state_v2';
  const HIDDEN_CACHE_KEY = 'kyzer_tools_hidden_v1';
  const CACHE_TTL_MS = 10 * 60 * 1000;
  const IGNORED_FILES = new Set(['index.html', 'view.html', 'viewer.html']);
  const HIDDEN_SEARCH_RE = /(?:^|\s)\??show_?hidden\s*=\s*(true|1)(?=\s|$)/i;

  const urlParams = new URLSearchParams(window.location.search);
  const showHiddenParam = (
    urlParams.get('show_hidden') ||
    urlParams.get('showhidden') ||
    urlParams.get('showHidden') ||
    ''
  ).toLowerCase();
  let showHidden = showHiddenParam === 'true' || showHiddenParam === '1';
  let hiddenLoaded = false;
  let hiddenLoading = false;

  // Strictly real existing public applets (used only if manifest fetch fails, e.g. file://)
  const PUBLIC_FALLBACK_TOOLS = [
    { name: 'lyric-sync-studio.html', title: 'Lyric-Sync Studio', path: 'applets/audio/lyric-sync-studio.html', date: '2026-12-28T22:58:41Z' },
    { name: 'orbital-loop-studio.html', title: 'Orbital Loop Studio', path: 'applets/audio/orbital-loop-studio.html', date: '2026-12-28T22:58:41Z' },
    { name: 'logicforge.html', title: 'LogicForge EDA', path: 'applets/eda/logicforge.html', date: '2026-12-28T22:58:41Z' },
    { name: 'brickbreak.html', title: 'Breaker', path: 'applets/games/brickbreak.html', date: '2026-11-03T22:28:01Z' },
    { name: 'pong.html', title: 'Pong', path: 'applets/games/pong.html', date: '2026-11-03T22:28:01Z' },
    { name: 'snake.html', title: 'Snake', path: 'applets/games/snake.html', date: '2026-11-03T22:28:01Z' },
    { name: 'sudoku.html', title: 'Process Sudoku', path: 'applets/games/sudoku.html', date: '2026-11-03T22:28:01Z' },
    { name: 'shader-lab.html', title: 'Shader Lab', path: 'applets/shaders/shader-lab.html', date: '2026-12-28T23:54:34Z' }
  ];

  let publicToolsBase = [];
  let rawToolsList = [];
  let lastSpotlightPaths = [];

  function setNotice(message) {
    if (!statusNotice) return;
    if (!message) {
      statusNotice.hidden = true;
      statusNotice.textContent = '';
    } else {
      statusNotice.hidden = false;
      statusNotice.textContent = message;
    }
  }

  function normalizeToolPath(rawPath) {
    if (typeof rawPath !== 'string') return '';
    return rawPath
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\.?\/?(tools\/)?/i, '')
      .replace(/\/+/g, '/');
  }

  function isValidSubdirHtmlPath(toolPath) {
    if (!toolPath || toolPath.startsWith('/') || toolPath.includes('..') || toolPath.includes('://')) {
      return false;
    }
    const parts = toolPath.split('/').filter(Boolean);
    if (parts.length <= 1) return false;
    const fileName = parts[parts.length - 1];
    if (!/\.html$/i.test(fileName)) return false;
    if (IGNORED_FILES.has(fileName.toLowerCase())) return false;
    return true;
  }

  function isHiddenPath(toolPath) {
    return toolPath.split('/').some(segment => segment.startsWith('_'));
  }

  function isPublicTool(tool) {
    const p = normalizeToolPath(tool && tool.path);
    return isValidSubdirHtmlPath(p) && !isHiddenPath(p);
  }

  function sanitizeAndDedupeTools(list, allowHidden) {
    const map = new Map();
    if (!Array.isArray(list)) return [];

    list.forEach(item => {
      if (!item || typeof item.path !== 'string') return;
      const cleanPath = normalizeToolPath(item.path);
      if (!isValidSubdirHtmlPath(cleanPath)) return;
      if (!allowHidden && isHiddenPath(cleanPath)) return;

      const parts = cleanPath.split('/');
      const rawName = (typeof item.name === 'string' && item.name.trim())
        ? item.name.trim()
        : (typeof item.filename === 'string' && item.filename.trim() ? item.filename.trim() : '');
      const name = rawName || parts[parts.length - 1];
      const itemTitle = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : '';
      const itemSummary = typeof item.summary === 'string' && item.summary.trim() ? item.summary.trim() : '';
      const itemDesc = typeof item.description === 'string' && item.description.trim() ? item.description.trim() : '';
      const itemCategory = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : '';
      const itemDate = item.date || item.updatedAt || '';

      const existing = map.get(cleanPath);
      if (!existing || (!existing.date && itemDate)) {
        map.set(cleanPath, {
          name,
          title: itemTitle || existing?.title || '',
          summary: itemSummary || existing?.summary || '',
          description: itemSummary || itemDesc || existing?.description || '',
          category: itemCategory || existing?.category || '',
          path: cleanPath,
          date: itemDate || existing?.date || ''
        });
      }
    });

    return Array.from(map.values());
  }

  function getDisplayName(fileName) {
    return fileName
      .replace(/\.html$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .replace(/\b\w/g, char => char.toUpperCase());
  }

  function cleanDisplayTitle(raw) {
    if (typeof raw !== 'string') return '';
    return raw
      .replace(/\s*[·—]\s*.*$/, '')
      .replace(/\s+v\d+(?:\.\d+)*$/i, '')
      .trim();
  }

  function formatDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '';

    const now = new Date();
    const diff = now - date;
    const day = 24 * 60 * 60 * 1000;

    if (diff >= 0 && diff < day) {
      return 'TODAY';
    }
    if (diff >= day && diff < 2 * day) {
      return 'YESTERDAY';
    }
    if (diff >= 2 * day && diff < 7 * day) {
      return `${Math.floor(diff / day)}D AGO`;
    }

    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    }).toUpperCase();
  }

  function createViewerUrl(toolPath) {
    const encoded = toolPath.split('/').map(encodeURIComponent).join('/');
    const hiddenQuery = showHidden ? '&show_hidden=true' : '';
    return `./view.html?file=${encoded}${hiddenQuery}`;
  }

  function createFolderStructure(tools) {
    const structure = {};
    tools.forEach(tool => {
      const parts = tool.path.split('/');
      if (parts.length <= 1) return;
      const fileName = parts[parts.length - 1];
      if (IGNORED_FILES.has(fileName.toLowerCase())) return;

      let current = structure;
      for (let i = 0; i < parts.length - 1; i++) {
        const segment = parts[i];
        if (!current[segment]) {
          current[segment] = { type: 'folder', items: {} };
        }
        current = current[segment].items;
      }
      current[fileName] = {
        type: 'file',
        name: tool.name,
        title: tool.title || '',
        summary: tool.summary || '',
        description: tool.summary || tool.description || '',
        category: tool.category || '',
        path: tool.path,
        date: tool.date
      };
    });
    return structure;
  }

  function countFiles(itemsObj) {
    let count = 0;
    Object.keys(itemsObj).forEach(key => {
      const entry = itemsObj[key];
      if (entry.type === 'file') {
        count += 1;
      } else if (entry.type === 'folder') {
        count += countFiles(entry.items);
      }
    });
    return count;
  }

  function isLeafFolder(itemsObj) {
    return !Object.values(itemsObj).some(entry => entry.type === 'folder');
  }

  function getFolderStateMap() {
    try {
      const parsed = JSON.parse(localStorage.getItem(FOLDER_STATE_STORAGE_KEY) || '{}');
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch {
      return {};
    }
  }

  function setFolderCollapsedState(folderPath, isCollapsed) {
    if (!folderPath) return;
    try {
      const stateMap = getFolderStateMap();
      stateMap[folderPath] = Boolean(isCollapsed);
      localStorage.setItem(FOLDER_STATE_STORAGE_KEY, JSON.stringify(stateMap));
    } catch {
      // Ignore storage errors
    }
  }

  function resolveInitialCollapsed(folderFullPath, defaultCollapsed, forceExpanded) {
    if (forceExpanded) return false;
    const stateMap = getFolderStateMap();
    if (folderFullPath && Object.prototype.hasOwnProperty.call(stateMap, folderFullPath)) {
      return Boolean(stateMap[folderFullPath]);
    }
    return Boolean(defaultCollapsed);
  }

  function createFolderElement(name, totalFiles = 0, isRoot = false, folderFullPath = '', defaultCollapsed = false, forceExpanded = false) {
    const folder = document.createElement('div');
    folder.className = isRoot ? 'folder-root' : 'folder-frame';

    if (!isRoot) {
      const isInitiallyCollapsed = resolveInitialCollapsed(folderFullPath, defaultCollapsed, forceExpanded);
      if (isInitiallyCollapsed) {
        folder.classList.add('collapsed');
      }

      const header = document.createElement('button');
      header.type = 'button';
      header.className = 'folder-header';
      header.setAttribute('aria-expanded', isInitiallyCollapsed ? 'false' : 'true');

      const titleWrap = document.createElement('span');
      titleWrap.className = 'folder-header-title';

      const icon = document.createElement('span');
      icon.className = 'folder-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '▼';

      const label = document.createElement('span');
      label.className = 'folder-name';
      label.textContent = name.toUpperCase();

      titleWrap.appendChild(icon);
      titleWrap.appendChild(label);

      const metaWrap = document.createElement('span');
      metaWrap.className = 'folder-header-meta';

      const badge = document.createElement('span');
      badge.className = 'folder-count-badge';
      badge.textContent = `${totalFiles} ${totalFiles === 1 ? 'TOOL' : 'TOOLS'}`;

      metaWrap.appendChild(badge);
      header.appendChild(titleWrap);
      header.appendChild(metaWrap);

      const toggle = () => {
        const isCollapsed = folder.classList.toggle('collapsed');
        header.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        if (folderFullPath) {
          setFolderCollapsedState(folderFullPath, isCollapsed);
        }
        if (window.GridShader && typeof window.GridShader.updateBox === 'function') {
          window.GridShader.updateBox();
        }
      };

      header.addEventListener('click', toggle);
      folder.appendChild(header);
    }

    const animWrapper = document.createElement('div');
    animWrapper.className = isRoot ? 'folder-root-wrapper' : 'folder-anim-wrapper';

    const body = document.createElement('div');
    body.className = isRoot ? 'folder-root-body' : 'folder-body';

    const content = document.createElement('div');
    content.className = isRoot ? 'folder-root-content' : 'folder-body-inner';

    body.appendChild(content);
    animWrapper.appendChild(body);
    folder.appendChild(animWrapper);

    return { folder, content };
  }

  function createToolCard(name, item) {
    const card = document.createElement('a');
    card.href = createViewerUrl(item.path);
    card.className = 'tool-card';

    const nameRow = document.createElement('div');
    nameRow.className = 'tool-name';

    const pip = document.createElement('span');
    pip.className = 'pip pip-cyan';
    pip.setAttribute('aria-hidden', 'true');

    const title = document.createElement('span');
    title.textContent = cleanDisplayTitle(item.title) || getDisplayName(name);

    nameRow.appendChild(pip);
    nameRow.appendChild(title);

    const metaRow = document.createElement('div');
    metaRow.className = 'tool-meta-row';

    const formattedDate = formatDate(item.date);
    if (formattedDate) {
      const dateEl = document.createElement('div');
      dateEl.className = 'tool-date';
      dateEl.textContent = `UPDATED · ${formattedDate}`;
      metaRow.appendChild(dateEl);
    }

    const hintEl = document.createElement('span');
    hintEl.className = 'tool-open-hint';
    hintEl.setAttribute('aria-hidden', 'true');
    hintEl.textContent = '↗';

    metaRow.appendChild(hintEl);

    card.appendChild(nameRow);
    card.appendChild(metaRow);
    return card;
  }

  function renderStructure(structure, container, path = '', forceExpanded = false) {
    const entries = Object.entries(structure).sort(([a], [b]) => a.localeCompare(b));
    const folders = entries.filter(([, item]) => item.type === 'folder');
    const files = entries.filter(([, item]) => item.type === 'file');

    if (files.length > 0) {
      const filesGrid = document.createElement('div');
      filesGrid.className = 'folder-files-grid';
      files.forEach(([name, item]) => {
        filesGrid.appendChild(createToolCard(name, item));
      });
      container.appendChild(filesGrid);
    }

    if (folders.length > 0) {
      const subfoldersContainer = document.createElement('div');
      subfoldersContainer.className = 'folder-subfolders-container';
      folders.forEach(([name, item]) => {
        const fullFolderPath = `${path}${name}`;
        const total = countFiles(item.items);
        const leaf = isLeafFolder(item.items);
        const { folder, content } = createFolderElement(name, total, false, fullFolderPath, leaf, forceExpanded);
        subfoldersContainer.appendChild(folder);
        renderStructure(item.items, content, `${path}${name}/`, forceExpanded);
      });
      container.appendChild(subfoldersContainer);
    }
  }

  function displayTools(tools, totalCount = tools.length, forceExpanded = false) {
    if (!toolsContainer) return;
    toolsContainer.replaceChildren();

    if (countBadge) {
      const suffix = showHidden ? ' · HIDDEN INCLUDED' : '';
      if (tools.length !== totalCount) {
        countBadge.textContent = `${tools.length} / ${totalCount} TOOLS${suffix}`;
      } else {
        countBadge.textContent = `${tools.length} ${tools.length === 1 ? 'TOOL' : 'TOOLS'}${suffix}`;
      }
    }

    if (tools.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'no-tools-panel tech-panel';
      empty.textContent = 'No matching tools.';
      toolsContainer.appendChild(empty);
      return;
    }

    const structure = createFolderStructure(tools);
    const { folder, content } = createFolderElement('', tools.length, true);
    toolsContainer.appendChild(folder);
    renderStructure(structure, content, '', forceExpanded);
  }

  function getPublicSpotlightPool(toolsList) {
    const combined = sanitizeAndDedupeTools(toolsList, false);
    if (combined.length > 0) return combined;
    return sanitizeAndDedupeTools(PUBLIC_FALLBACK_TOOLS, false);
  }

  function pickSpotlightTools(pool, count = 3) {
    if (pool.length <= count) {
      return [...pool];
    }

    // Fisher-Yates shuffle
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    let picked = copy.slice(0, count);
    // Avoid returning the exact same trio on consecutive shuffles when possible
    if (lastSpotlightPaths.length === count && picked.every((item, idx) => item.path === lastSpotlightPaths[idx])) {
      picked = copy.slice(1, count + 1);
    }
    lastSpotlightPaths = picked.map(item => item.path);
    return picked;
  }

  function resolveCategoryTag(tool) {
    if (tool && typeof tool.category === 'string' && tool.category.trim()) {
      const segs = tool.category.trim().split('/').filter(Boolean);
      const raw = (segs.length > 0 ? segs[segs.length - 1] : '').toUpperCase();
      if (raw) return raw;
    }
    const parts = (tool && tool.path ? tool.path : '').split('/');
    return (parts.length > 2 ? parts[parts.length - 2] : 'APPLET').toUpperCase();
  }

  function createSpotlightCard(tool, pipClass, btnModifier = '') {
    const category = resolveCategoryTag(tool);

    const card = document.createElement('article');
    card.className = 'spotlight-card tech-panel glow-container';

    const top = document.createElement('div');

    const tag = document.createElement('div');
    tag.className = 'spotlight-tag';

    const pip = document.createElement('span');
    pip.className = `pip ${pipClass}`;
    pip.setAttribute('aria-hidden', 'true');

    const tagText = document.createElement('span');
    tagText.textContent = category;

    tag.appendChild(pip);
    tag.appendChild(tagText);

    const title = document.createElement('h3');
    title.className = 'spotlight-title';
    title.textContent = cleanDisplayTitle(tool.title) || getDisplayName(tool.name);

    top.appendChild(tag);
    top.appendChild(title);

    const summaryText = tool.summary || tool.description;
    if (summaryText) {
      const desc = document.createElement('p');
      desc.className = 'spotlight-desc';
      desc.textContent = summaryText;
      top.appendChild(desc);
    }

    const footer = document.createElement('div');
    footer.className = 'spotlight-footer';

    const formattedDate = formatDate(tool.date);
    if (formattedDate) {
      const dateLabel = document.createElement('span');
      dateLabel.className = 'spotlight-path';
      dateLabel.textContent = `UPDATED · ${formattedDate}`;
      footer.appendChild(dateLabel);
    }

    const link = document.createElement('a');
    link.href = createViewerUrl(tool.path);
    link.className = `btn btn-primary${btnModifier}`;

    const linkText = document.createElement('span');
    linkText.textContent = 'Open';

    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';

    link.appendChild(linkText);
    link.appendChild(arrow);

    footer.appendChild(link);

    card.appendChild(top);
    card.appendChild(footer);
    return card;
  }

  function renderSpotlights(toolsList, shuffle = false) {
    if (!spotlightGrid) return;
    const pool = getPublicSpotlightPool(toolsList);
    const chosen = shuffle ? pickSpotlightTools(pool, 3) : pool.slice(0, 3);
    if (!shuffle) {
      lastSpotlightPaths = chosen.map(item => item.path);
    }

    const pipClasses = ['pip-cyan', 'pip-magenta', 'pip-yellow'];
    const btnModifiers = ['', ' btn-magenta', ' btn-yellow'];
    const fragment = document.createDocumentFragment();
    chosen.forEach((tool, idx) => {
      fragment.appendChild(
        createSpotlightCard(
          tool,
          pipClasses[idx % pipClasses.length],
          btnModifiers[idx % btnModifiers.length]
        )
      );
    });
    spotlightGrid.replaceChildren(fragment);
  }

  async function fetchManifest() {
    try {
      const response = await fetch(MANIFEST_URL, { cache: 'no-cache' });
      if (!response.ok) return null;
      const data = await response.json();
      const rawList = Array.isArray(data) ? data : (Array.isArray(data?.tools) ? data.tools : null);
      if (!rawList) return null;
      return sanitizeAndDedupeTools(rawList, false);
    } catch {
      return null;
    }
  }

  function readHiddenCache() {
    try {
      const raw = sessionStorage.getItem(HIDDEN_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== 'number' || !Array.isArray(parsed.tools)) return null;
      if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
      return parsed.tools;
    } catch {
      return null;
    }
  }

  function writeHiddenCache(tools) {
    try {
      sessionStorage.setItem(HIDDEN_CACHE_KEY, JSON.stringify({ ts: Date.now(), tools }));
    } catch {
      // Ignore quota errors
    }
  }

  async function fetchGitHubToolsForHiddenMode() {
    const cached = readHiddenCache();
    if (cached) {
      return { tools: cached, rateLimited: false, failed: false };
    }

    let rateLimited = false;
    let failed = false;

    async function fetchDirectory(dirPath) {
      const response = await fetch(`${GITHUB_API_BASE}/contents/${dirPath}`);
      if (response.status === 403 || response.status === 429) {
        rateLimited = true;
        return [];
      }
      if (!response.ok) {
        failed = true;
        return [];
      }

      const items = await response.json();
      if (!Array.isArray(items)) return [];

      const results = [];
      for (const item of items) {
        if (rateLimited) break;
        if (item.type === 'dir') {
          const subItems = await fetchDirectory(item.path);
          results.push(...subItems);
        } else if (
          dirPath !== 'tools' &&
          typeof item.name === 'string' &&
          /\.html$/i.test(item.name) &&
          !IGNORED_FILES.has(item.name.toLowerCase())
        ) {
          results.push({
            name: item.name,
            path: normalizeToolPath(item.path),
            date: ''
          });
        }
      }
      return results;
    }

    try {
      const tools = await fetchDirectory('tools');
      if (!rateLimited && !failed && tools.length > 0) {
        writeHiddenCache(tools);
      }
      return { tools, rateLimited, failed };
    } catch {
      return { tools: [], rateLimited: false, failed: true };
    }
  }

  function applySearchFilter(rawValue) {
    let q = (rawValue || '').trim();
    if (HIDDEN_SEARCH_RE.test(q)) {
      if (!showHidden) {
        showHidden = true;
      }
      if (!hiddenLoaded && !hiddenLoading) {
        loadHiddenTools();
      }
      q = q.replace(HIDDEN_SEARCH_RE, '').trim();
    }

    const needle = q.toLowerCase();
    if (!needle) {
      displayTools(rawToolsList, rawToolsList.length, false);
    } else {
      const filtered = rawToolsList.filter(tool => {
        const titleText = (tool.title || '').toLowerCase();
        const descText = (tool.summary || tool.description || '').toLowerCase();
        const catText = resolveCategoryTag(tool).toLowerCase();
        return (
          tool.name.toLowerCase().includes(needle) ||
          tool.path.toLowerCase().includes(needle) ||
          titleText.includes(needle) ||
          descText.includes(needle) ||
          catText.includes(needle)
        );
      });
      displayTools(filtered, rawToolsList.length, true);
    }
    if (window.GridShader && typeof window.GridShader.updateBox === 'function') {
      window.GridShader.updateBox();
    }
  }

  async function loadHiddenTools() {
    if (hiddenLoaded || hiddenLoading) return;
    hiddenLoading = true;
    setNotice('Loading hidden tools...');

    const { tools: ghTools, rateLimited, failed } = await fetchGitHubToolsForHiddenMode();
    hiddenLoading = false;
    hiddenLoaded = true;

    if (ghTools.length > 0) {
      rawToolsList = sanitizeAndDedupeTools([...publicToolsBase, ...ghTools], true);
      applySearchFilter(searchInput ? searchInput.value : '');
      // Spotlight strictly remains public non-_ only
      renderSpotlights(rawToolsList, false);
      if (rateLimited) {
        setNotice('Rate limit reached. Partial hidden results shown.');
      } else {
        setNotice('Hidden tools included.');
      }
    } else if (rateLimited) {
      setNotice('Rate limit reached. Public tools only.');
    } else if (failed) {
      setNotice('Could not load hidden tools. Public tools only.');
    } else {
      setNotice('No hidden tools found.');
    }
  }

  async function loadTools() {
    // 1. Primary source: static generated manifest (instant, zero API rate limits)
    const manifestTools = await fetchManifest();
    publicToolsBase = manifestTools && manifestTools.length > 0
      ? manifestTools
      : sanitizeAndDedupeTools(PUBLIC_FALLBACK_TOOLS, false);

    rawToolsList = publicToolsBase;
    setNotice('');
    displayTools(rawToolsList);
    renderSpotlights(rawToolsList, false);

    if (showHidden) {
      await loadHiddenTools();
    }
  }

  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', () => {
      renderSpotlights(rawToolsList, true);
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      applySearchFilter(e.target.value);
    });
  }

  loadTools();
});
