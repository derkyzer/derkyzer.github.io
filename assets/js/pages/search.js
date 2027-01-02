/* Site-Wide Search & Multi-Facet Topic Filter */
document.addEventListener('DOMContentLoaded', () => {
  const USERNAME = 'derkyzer';
  const SUBSTACK_RSS = 'https://derkyzer.substack.com/feed';
  const REPOS_CACHE_KEY = 'kyzer_gh_repos_v1';
  const BLOG_CACHE_KEY = 'kyzer_blog_rss_v1';
  const CACHE_TTL_MS = 15 * 60 * 1000;

  const CANONICAL_TOPICS = [
    'Audio',
    'DSP',
    'EDA',
    'Games',
    'Hardware',
    'MATLAB',
    'Notes',
    'Python',
    'Shaders',
    'Systems',
    'UI/UX',
    'WebGL'
  ];

  const CANONICAL_LABELS = new Map(
    CANONICAL_TOPICS.map(label => [label.toLowerCase(), label])
  );

  const TOPIC_ALIASES = new Map([
    // Audio
    ['audio', 'audio'],
    ['audio production', 'audio'],
    ['music', 'audio'],
    ['music archive', 'audio'],
    ['synth', 'audio'],
    ['synthesizer', 'audio'],
    ['loop', 'audio'],
    ['loops', 'audio'],
    ['lyric', 'audio'],
    ['lyrics', 'audio'],
    ['lrc', 'audio'],
    ['id3', 'audio'],
    ['sound', 'audio'],
    ['webaudio', 'audio'],
    ['web audio', 'audio'],
    // DSP
    ['dsp', 'dsp'],
    ['signal processing', 'dsp'],
    ['signal processing (dsp)', 'dsp'],
    ['waveform', 'dsp'],
    ['fft', 'dsp'],
    ['filter', 'dsp'],
    // EDA
    ['eda', 'eda'],
    ['verilog', 'eda'],
    ['logic', 'eda'],
    ['logic gate', 'eda'],
    ['fsm', 'eda'],
    ['kicad', 'eda'],
    ['circuit', 'eda'],
    ['circuits', 'eda'],
    ['schematic', 'eda'],
    ['pcb', 'eda'],
    ['digital logic', 'eda'],
    ['audio & eda', 'eda'],
    // Games
    ['game', 'games'],
    ['games', 'games'],
    ['game design', 'games'],
    ['game dev', 'games'],
    ['gamedev', 'games'],
    ['gaming', 'games'],
    ['arcade', 'games'],
    ['puzzle', 'games'],
    ['canvas', 'games'],
    ['godot', 'games'],
    ['6-dof', 'games'],
    // Hardware
    ['hardware', 'hardware'],
    ['electronics', 'hardware'],
    ['fabrication', 'hardware'],
    ['microcontroller', 'hardware'],
    ['arduino', 'hardware'],
    ['esp32', 'hardware'],
    ['stm32', 'hardware'],
    ['fpga', 'hardware'],
    // MATLAB
    ['matlab', 'matlab'],
    ['matlab & modeling', 'matlab'],
    ['modeling', 'matlab'],
    ['simulink', 'matlab'],
    // Notes
    ['note', 'notes'],
    ['notes', 'notes'],
    ['blog', 'notes'],
    ['writing', 'notes'],
    ['substack', 'notes'],
    ['essay', 'notes'],
    ['essays', 'notes'],
    // Python
    ['python', 'python'],
    ['python & automation', 'python'],
    ['automation', 'python'],
    ['py', 'python'],
    // Shaders
    ['shader', 'shaders'],
    ['shaders', 'shaders'],
    ['glsl', 'shaders'],
    ['glsl shaders', 'shaders'],
    ['raymarching', 'shaders'],
    ['optics', 'shaders'],
    // Systems
    ['system', 'systems'],
    ['systems', 'systems'],
    ['systems design', 'systems'],
    ['microkernel', 'systems'],
    ['architecture', 'systems'],
    ['c', 'systems'],
    ['c++', 'systems'],
    ['c plus plus', 'systems'],
    ['rust', 'systems'],
    ['firmware', 'systems'],
    ['embedded', 'systems'],
    ['os', 'systems'],
    ['kernel', 'systems'],
    // UI/UX
    ['ui', 'ui/ux'],
    ['ux', 'ui/ux'],
    ['ui/ux', 'ui/ux'],
    ['ui/ux & prototyping', 'ui/ux'],
    ['design', 'ui/ux'],
    ['design language', 'ui/ux'],
    ['prototyping', 'ui/ux'],
    ['prototype', 'ui/ux'],
    ['interactive prototype', 'ui/ux'],
    // WebGL
    ['webgl', 'webgl'],
    ['threejs', 'webgl'],
    ['three.js', 'webgl']
  ]);

  const ACRONYM_LABELS = new Map([
    ['api', 'API'],
    ['cli', 'CLI'],
    ['css', 'CSS'],
    ['dsp', 'DSP'],
    ['eda', 'EDA'],
    ['fpga', 'FPGA'],
    ['fsm', 'FSM'],
    ['glsl', 'GLSL'],
    ['gpu', 'GPU'],
    ['html', 'HTML'],
    ['id3', 'ID3'],
    ['js', 'JS'],
    ['json', 'JSON'],
    ['lrc', 'LRC'],
    ['matlab', 'MATLAB'],
    ['pcb', 'PCB'],
    ['rtos', 'RTOS'],
    ['sql', 'SQL'],
    ['svg', 'SVG'],
    ['ts', 'TS'],
    ['ui/ux', 'UI/UX'],
    ['wasm', 'WASM'],
    ['webgl', 'WebGL']
  ]);

  const inputEl = document.getElementById('siteSearchInput');
  const countEl = document.getElementById('searchCountBadge');
  const resultsEl = document.getElementById('searchResultsGrid');
  const chipsEl = document.getElementById('searchTagChips');
  const clearBtn = document.getElementById('clearFiltersBtn');
  const scopeBtns = Array.from(document.querySelectorAll('.scope-pill'));

  const params = new URLSearchParams(window.location.search);
  let activeQuery = (params.get('q') || '').trim();
  let activeScope = (params.get('type') || 'all').toLowerCase();
  if (!['all', 'project', 'visual', 'tool', 'repo', 'note'].includes(activeScope)) {
    activeScope = 'all';
  }
  const activeTags = new Set();
  const initialTagParam = params.get('tag');
  if (initialTagParam) {
    initialTagParam
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
      .forEach(t => {
        const key = resolveTopicKey(t);
        if (key) activeTags.add(key);
      });
  }

  let allItems = [];
  let topicLabels = new Map(); // canonical/topic lowercase key -> display label

  if (inputEl && activeQuery) {
    inputEl.value = activeQuery;
  }

  function readCache(key) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== 'number') return null;
      if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
      return parsed.data || parsed.items || null;
    } catch {
      return null;
    }
  }

  function writeCache(key, payload) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), ...payload }));
    } catch {
      // Ignore storage errors
    }
  }

  function resolveRelativeUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (/^https?:\/\//i.test(trimmed)) return { href: trimmed, external: true };
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
    const clean = trimmed.replace(/^\.?\//, '');
    return { href: `../${clean}`, external: false };
  }

  function stripHtml(html) {
    if (typeof html !== 'string' || !html) return '';
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, iframe, object, embed').forEach(el => el.remove());
    const text = ((doc.body && doc.body.textContent) || '').replace(/\s+/g, ' ').trim();
    return text.length > 180 ? `${text.slice(0, 180).trimEnd()}…` : text;
  }

  function formatShortDate(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase();
  }

  function resolveTopicKey(raw) {
    if (typeof raw !== 'string') return null;
    const clean = raw.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!clean) return null;
    if (TOPIC_ALIASES.has(clean)) return TOPIC_ALIASES.get(clean);
    const spaced = clean.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (TOPIC_ALIASES.has(spaced)) return TOPIC_ALIASES.get(spaced);
    if (CANONICAL_LABELS.has(clean)) return clean;
    if (CANONICAL_LABELS.has(spaced)) return spaced;
    return clean;
  }

  function isShortTopic(raw) {
    if (typeof raw !== 'string') return false;
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (clean.length < 2 || clean.length > 20) return false;
    return clean.split(' ').length <= 2;
  }

  function formatTopicLabel(raw) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    const lower = clean.toLowerCase();
    if (CANONICAL_LABELS.has(lower)) return CANONICAL_LABELS.get(lower);
    if (ACRONYM_LABELS.has(lower)) return ACRONYM_LABELS.get(lower);
    // Preserve deliberate mixed/upper casing (e.g. JavaScript, TypeScript, 6-DOF)
    if (/[A-Z]/.test(clean)) return clean;
    return clean
      .replace(/[-_]+/g, ' ')
      .replace(/\b[a-z]/g, ch => ch.toUpperCase());
  }

  function registerTopic(key, fallbackLabel) {
    if (!key) return;
    if (topicLabels.has(key)) return;
    if (CANONICAL_LABELS.has(key)) {
      topicLabels.set(key, CANONICAL_LABELS.get(key));
      return;
    }
    topicLabels.set(key, formatTopicLabel(fallbackLabel || key));
  }

  function collectItemTags(rawValues, targetTags, targetTopicKeys, seenTags) {
    if (!Array.isArray(rawValues)) return;
    rawValues.forEach(val => {
      if (typeof val !== 'string') return;
      const clean = val.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (!seenTags.has(lower)) {
        seenTags.add(lower);
        targetTags.push(formatTopicLabel(clean));
      }
      const topicKey = resolveTopicKey(clean);
      if (!topicKey) return;
      if (CANONICAL_LABELS.has(topicKey)) {
        targetTopicKeys.add(topicKey);
        registerTopic(topicKey);
      } else if (isShortTopic(clean)) {
        targetTopicKeys.add(topicKey);
        registerTopic(topicKey, clean);
      }
    });
  }

  function syncUrlParams() {
    const next = new URLSearchParams();
    if (activeQuery) next.set('q', activeQuery);
    if (activeScope !== 'all') next.set('type', activeScope);
    if (activeTags.size > 0) {
      const labels = Array.from(activeTags).map(key => topicLabels.get(key) || key);
      next.set('tag', labels.join(','));
    }
    const qs = next.toString();
    const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    history.replaceState(null, '', url);
  }

  function renderScopeState() {
    scopeBtns.forEach(btn => {
      const matches = btn.dataset.scope === activeScope;
      btn.classList.toggle('active', matches);
      btn.setAttribute('aria-selected', matches ? 'true' : 'false');
    });
  }

  function matchesScopeAndQuery(item) {
    if (activeScope !== 'all' && item.type !== activeScope) return false;
    if (activeQuery) {
      const terms = activeQuery.toLowerCase().split(/\s+/).filter(Boolean);
      for (const term of terms) {
        if (!item.haystack.includes(term)) return false;
      }
    }
    return true;
  }

  function matchesTag(item, tagKey) {
    if (item.topicKeys.has(tagKey)) return true;
    if (item.tags.some(t => t.toLowerCase() === tagKey || resolveTopicKey(t) === tagKey)) {
      return true;
    }
    // Fallback text match only for unknown query-string tags not in canonical topics
    if (!CANONICAL_LABELS.has(tagKey) && !TOPIC_ALIASES.has(tagKey)) {
      return item.haystack.includes(tagKey);
    }
    return false;
  }

  function matchesItem(item) {
    if (!matchesScopeAndQuery(item)) return false;
    if (activeTags.size > 0) {
      for (const tagKey of activeTags) {
        if (!matchesTag(item, tagKey)) return false;
      }
    }
    return true;
  }

  function renderTopicChips() {
    if (!chipsEl) return;
    const baseItems = allItems.filter(matchesScopeAndQuery);
    const counts = new Map();

    topicLabels.forEach((_label, key) => {
      let count = 0;
      for (let i = 0; i < baseItems.length; i += 1) {
        if (matchesTag(baseItems[i], key)) count += 1;
      }
      counts.set(key, count);
    });

    const frag = document.createDocumentFragment();
    const sorted = Array.from(topicLabels.entries()).sort((a, b) => a[1].localeCompare(b[1]));

    sorted.forEach(([key, label]) => {
      const count = counts.get(key) || 0;
      const isActive = activeTags.has(key);
      // Hide 0-match chips unless currently active so the user can toggle them off
      if (count === 0 && !isActive) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'topic-chip';
      if (isActive) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');

      btn.appendChild(document.createTextNode(label));

      const countSpan = document.createElement('span');
      countSpan.className = 'chip-count';
      countSpan.textContent = String(count);
      btn.appendChild(countSpan);

      btn.addEventListener('click', () => {
        if (activeTags.has(key)) {
          activeTags.delete(key);
        } else {
          activeTags.add(key);
        }
        renderTopicChips();
        renderResults();
        syncUrlParams();
      });
      frag.appendChild(btn);
    });

    chipsEl.replaceChildren(frag);
    if (clearBtn) {
      clearBtn.hidden = !activeQuery && activeTags.size === 0 && activeScope === 'all';
    }
  }

  function buildResultCard(item) {
    const card = document.createElement('article');
    card.className = 'search-result-card glow-container';

    const meta = document.createElement('div');
    meta.className = 'result-meta';

    const typeWrap = document.createElement('span');
    typeWrap.className = 'result-type';

    const pip = document.createElement('span');
    pip.className = 'pip';
    pip.style.background = 'var(--card-accent)';
    pip.setAttribute('aria-hidden', 'true');

    typeWrap.appendChild(pip);
    typeWrap.appendChild(document.createTextNode(item.typeLabel));
    meta.appendChild(typeWrap);

    if (item.sub) {
      const sub = document.createElement('span');
      sub.className = 'result-sub';
      sub.textContent = item.sub;
      meta.appendChild(sub);
    }

    const title = document.createElement('h2');
    title.className = 'result-title';
    title.textContent = item.title;

    card.appendChild(meta);
    card.appendChild(title);

    if (item.description) {
      const desc = document.createElement('p');
      desc.className = 'result-desc';
      desc.textContent = item.description;
      card.appendChild(desc);
    }

    if (item.tags.length > 0) {
      const tagRow = document.createElement('div');
      tagRow.className = 'result-tags';
      item.tags.slice(0, 5).forEach(tagText => {
        const span = document.createElement('span');
        span.className = 'result-tag';
        span.textContent = tagText;
        tagRow.appendChild(span);
      });
      card.appendChild(tagRow);
    }

    const link = resolveRelativeUrl(item.url);
    if (link) {
      const footer = document.createElement('div');
      footer.className = 'result-footer';
      const a = document.createElement('a');
      a.className = 'btn btn-primary';
      a.href = link.href;
      if (link.external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      a.appendChild(document.createTextNode('Open '));
      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      a.appendChild(arrow);
      footer.appendChild(a);
      card.appendChild(footer);
    }

    return card;
  }

  function renderResults() {
    if (!resultsEl) return;
    const matched = allItems.filter(matchesItem);

    if (countEl) {
      countEl.textContent = `${matched.length} / ${allItems.length} ITEMS`;
    }

    if (clearBtn) {
      clearBtn.hidden = !activeQuery && activeTags.size === 0 && activeScope === 'all';
    }

    if (matched.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty-panel tech-panel';
      empty.textContent = 'No matching entries. Clear a topic filter or try another term.';
      resultsEl.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    matched.forEach(item => frag.appendChild(buildResultCard(item)));
    resultsEl.replaceChildren(frag);
  }

  function buildItem({ type, typeLabel, title, description, sub, rawTags, url }) {
    const tags = [];
    const topicKeys = new Set();
    const seenTags = new Set();
    collectItemTags(rawTags, tags, topicKeys, seenTags);

    const haystack = [
      title,
      description,
      sub,
      typeLabel,
      ...tags,
      ...Array.from(topicKeys)
    ]
      .join(' ')
      .toLowerCase();

    return {
      type,
      typeLabel,
      title,
      description,
      sub,
      tags,
      topicKeys,
      haystack,
      url
    };
  }

  async function loadJson(url) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function loadRepos() {
    const cached = readCache(REPOS_CACHE_KEY);
    if (Array.isArray(cached)) return cached;
    try {
      const res = await fetch(`https://api.github.com/users/${USERNAME}/repos?sort=updated&per_page=30`);
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data)) {
        writeCache(REPOS_CACHE_KEY, { data });
        return data;
      }
    } catch {
      // Offline / rate limit
    }
    return [];
  }

  async function loadNotes() {
    const cached = readCache(BLOG_CACHE_KEY);
    if (Array.isArray(cached)) return cached;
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
      // Offline / rate limit
    }
    return [];
  }

  async function init() {
    renderScopeState();

    const [projectsData, visualsData, toolsData, reposData, notesData] = await Promise.all([
      loadJson('../data/projects.json'),
      loadJson('../data/visuals-manifest.v1.json'),
      loadJson('../data/tools-manifest.json'),
      loadRepos(),
      loadNotes()
    ]);

    const items = [];
    const pinnedRepoNames = new Set();

    // Seed canonical topic keys (0-count chips stay hidden unless active)
    CANONICAL_TOPICS.forEach(label => registerTopic(label.toLowerCase(), label));

    if (Array.isArray(projectsData)) {
      projectsData.forEach(p => {
        if (!p || typeof p.title !== 'string') return;
        const rawTags = Array.isArray(p.tags) ? p.tags : [];
        if (typeof p.repo === 'string' && p.repo.trim()) {
          pinnedRepoNames.add(p.repo.split('/').pop().toLowerCase());
        }
        items.push(buildItem({
          type: 'project',
          typeLabel: 'Project',
          title: p.title,
          description: p.summary || '',
          sub: p.status || '',
          rawTags,
          url: p.url || 'projects/'
        }));
      });
    }

    if (visualsData && Array.isArray(visualsData.items)) {
      visualsData.items.forEach(item => {
        if (!item || typeof item.id !== 'string' || typeof item.title !== 'string') return;
        const rawTags = [
          item.category,
          item.provenance,
          ...(Array.isArray(item.tags) ? item.tags : [])
        ].filter(v => typeof v === 'string' && v.trim());
        items.push(buildItem({
          type: 'visual',
          typeLabel: 'Visual',
          title: item.title.trim(),
          description: typeof item.caption === 'string' ? item.caption.trim() : '',
          sub: item.provenance || item.category || '',
          rawTags,
          url: `visuals/?item=${encodeURIComponent(item.id)}`
        }));
      });
    }

    if (toolsData && Array.isArray(toolsData.tools)) {
      toolsData.tools.forEach(t => {
        if (!t || typeof t.path !== 'string') return;
        const parts = t.path.split('/');
        const category = parts.length > 2 ? parts[parts.length - 2] : (t.category || 'tool');
        const capCat = category.toLowerCase() === 'eda'
          ? 'EDA'
          : category.charAt(0).toUpperCase() + category.slice(1);
        const rawTags = [capCat, ...(Array.isArray(t.keywords) ? t.keywords : [])];
        items.push(buildItem({
          type: 'tool',
          typeLabel: 'Tool',
          title: t.title || t.filename || t.path,
          description: t.description || '',
          sub: capCat,
          rawTags,
          url: t.viewerUrl || `tools/view.html?file=${encodeURIComponent(t.path)}`
        }));
      });
    }

    if (Array.isArray(reposData)) {
      reposData.forEach(repo => {
        if (!repo || repo.fork || typeof repo.name !== 'string') return;
        if (pinnedRepoNames.has(repo.name.toLowerCase())) return;
        const rawTags = [];
        if (typeof repo.language === 'string' && repo.language.trim()) {
          rawTags.push(repo.language.trim());
        }
        if (Array.isArray(repo.topics)) {
          repo.topics.forEach(topic => {
            if (typeof topic === 'string' && topic.trim()) {
              rawTags.push(topic.trim());
            }
          });
        }
        items.push(buildItem({
          type: 'repo',
          typeLabel: 'Repo',
          title: repo.name,
          description: typeof repo.description === 'string' ? repo.description.trim() : '',
          sub: repo.language || 'GitHub',
          rawTags,
          url: repo.html_url || ''
        }));
      });
    }

    if (Array.isArray(notesData)) {
      notesData.forEach(note => {
        if (!note || typeof note.title !== 'string') return;
        const rawTags = ['Notes'];
        if (Array.isArray(note.categories)) {
          note.categories.forEach(cat => {
            if (typeof cat === 'string' && cat.trim()) {
              rawTags.push(cat.trim());
            }
          });
        }
        items.push(buildItem({
          type: 'note',
          typeLabel: 'Note',
          title: note.title.trim(),
          description: stripHtml(note.description || note.content || ''),
          sub: formatShortDate(note.pubDate),
          rawTags,
          url: note.link || ''
        }));
      });
    }

    // Ensure any URL-provided active tag is visible so the user can toggle it off
    activeTags.forEach(tagKey => {
      if (!topicLabels.has(tagKey)) {
        registerTopic(tagKey, tagKey);
      }
    });

    allItems = items;
    renderTopicChips();
    renderResults();
  }

  if (inputEl) {
    inputEl.addEventListener('input', (e) => {
      activeQuery = (e.target.value || '').trim();
      renderTopicChips();
      renderResults();
      syncUrlParams();
    });
  }

  scopeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      activeScope = btn.dataset.scope || 'all';
      renderScopeState();
      renderTopicChips();
      renderResults();
      syncUrlParams();
    });
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      activeQuery = '';
      activeScope = 'all';
      activeTags.clear();
      if (inputEl) inputEl.value = '';
      renderScopeState();
      renderTopicChips();
      renderResults();
      syncUrlParams();
    });
  }

  init();
});
