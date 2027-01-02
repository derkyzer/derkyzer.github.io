/* Projects & Repositories Page Script */
document.addEventListener('DOMContentLoaded', () => {
  const USERNAME = 'derkyzer';
  const REPOS_CACHE_KEY = 'kyzer_gh_repos_v1';
  const DOCS_CACHE_KEY = 'kyzer_gh_docs_v1';
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const MAX_DOCS_LOOKUPS = 12;
  const IMAGE_EXT_RE = /\.(png|jpg|jpeg|gif|webp)$/i;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const pinnedContainer = document.getElementById('pinnedProjects');
  const reposContainer = document.getElementById('projectsContainer');
  const repoCountEl = document.getElementById('repoCount');

  function readCache(key) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== 'number') return null;
      if (Date.now() - parsed.ts > CACHE_TTL_MS) {
        sessionStorage.removeItem(key);
        return null;
      }
      return parsed.data;
    } catch {
      return null;
    }
  }

  function writeCache(key, data) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function safeHttpUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const url = new URL(raw, window.location.href);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  function resolveProjectUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      return safeHttpUrl(trimmed);
    }
    // Disallow other URI schemes like javascript: or data:
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      return null;
    }
    if (trimmed.startsWith('/')) {
      return '..' + trimmed;
    }
    const clean = trimmed.replace(/^\.\//, '');
    return `../${clean}`;
  }

  function normalizeRepoName(repoRef) {
    if (typeof repoRef !== 'string' || !repoRef.trim()) return null;
    const trimmed = repoRef.trim().replace(/\/+$/, '');
    const parts = trimmed.split('/');
    const name = parts[parts.length - 1];
    return name ? name.toLowerCase() : null;
  }

  function normalizeAccent(accent) {
    if (accent === 'magenta' || accent === 'yellow' || accent === 'cyan') {
      return accent;
    }
    return 'cyan';
  }

  function createArrowSpan() {
    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    return arrow;
  }

  function createSchematicSvg() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 80 80');
    svg.setAttribute('width', '48');
    svg.setAttribute('height', '48');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('repo-schematic-icon');

    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', '15');
    rect.setAttribute('y', '15');
    rect.setAttribute('width', '50');
    rect.setAttribute('height', '50');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', 'var(--cyan)');
    rect.setAttribute('stroke-width', '2');

    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '40');
    circle.setAttribute('cy', '40');
    circle.setAttribute('r', '14');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'var(--magenta)');
    circle.setAttribute('stroke-width', '2');

    const lineH = document.createElementNS(SVG_NS, 'line');
    lineH.setAttribute('x1', '10');
    lineH.setAttribute('y1', '40');
    lineH.setAttribute('x2', '70');
    lineH.setAttribute('y2', '40');
    lineH.setAttribute('stroke', 'var(--yellow)');
    lineH.setAttribute('stroke-width', '1.5');
    lineH.setAttribute('stroke-dasharray', '3 3');

    const lineV = document.createElementNS(SVG_NS, 'line');
    lineV.setAttribute('x1', '40');
    lineV.setAttribute('y1', '10');
    lineV.setAttribute('x2', '40');
    lineV.setAttribute('y2', '70');
    lineV.setAttribute('stroke', 'var(--yellow)');
    lineV.setAttribute('stroke-width', '1.5');
    lineV.setAttribute('stroke-dasharray', '3 3');

    svg.appendChild(rect);
    svg.appendChild(circle);
    svg.appendChild(lineH);
    svg.appendChild(lineV);
    return svg;
  }

  function renderPinnedCard(project, index = 0) {
    const cycleAccents = ['cyan', 'magenta', 'yellow'];
    const accent = cycleAccents[index % cycleAccents.length];
    const card = document.createElement('article');
    card.className = `pinned-card tech-panel glow-container accent-${accent}`;

    const meta = document.createElement('div');
    meta.className = 'panel-meta';

    const pip = document.createElement('span');
    pip.className = `pip pip-${accent}`;

    const label = document.createElement('span');
    label.className = 'meta-label';
    label.textContent = project.eyebrow || 'Pinned';

    meta.appendChild(pip);
    meta.appendChild(label);

    if (project.status) {
      const end = document.createElement('span');
      end.className = 'meta-end';
      end.textContent = project.status;
      meta.appendChild(end);
    }

    const title = document.createElement('h3');
    title.className = 'pinned-title mono';
    title.textContent = project.title || 'Untitled';

    card.appendChild(meta);
    card.appendChild(title);

    if (typeof project.summary === 'string' && project.summary.trim()) {
      const summary = document.createElement('p');
      summary.className = 'pinned-summary';
      summary.textContent = project.summary.trim();
      card.appendChild(summary);
    }

    if (Array.isArray(project.tags) && project.tags.length > 0) {
      const tagRow = document.createElement('div');
      tagRow.className = 'pinned-tags';
      project.tags.forEach((tagText) => {
        if (typeof tagText !== 'string' || !tagText.trim()) return;
        const cleanTag = tagText.trim();
        const tag = document.createElement('a');
        tag.className = 'pinned-tag';
        tag.href = `../search/?tag=${encodeURIComponent(cleanTag)}`;
        tag.textContent = cleanTag;
        tagRow.appendChild(tag);
      });
      card.appendChild(tagRow);
    }

    const actions = document.createElement('div');
    actions.className = 'pinned-actions';

    const primaryHref = resolveProjectUrl(project.url);
    if (primaryHref) {
      const btn = document.createElement('a');
      btn.href = primaryHref;
      const isExternal = /^https?:\/\//i.test(project.url || '');
      if (isExternal) {
        btn.target = '_blank';
        btn.rel = 'noopener noreferrer';
      }
      btn.className =
        accent === 'magenta'
          ? 'btn btn-primary btn-magenta'
          : accent === 'yellow'
          ? 'btn btn-primary btn-yellow'
          : 'btn btn-primary';
      btn.textContent = 'Open ';
      btn.appendChild(createArrowSpan());
      actions.appendChild(btn);
    }

    if (typeof project.repo === 'string' && project.repo.trim()) {
      const repoHref = /^https?:\/\//i.test(project.repo.trim())
        ? safeHttpUrl(project.repo.trim())
        : safeHttpUrl(`https://github.com/${USERNAME}/${project.repo.replace(/^.*\/+/, '')}`);
      if (repoHref) {
        const repoBtn = document.createElement('a');
        repoBtn.href = repoHref;
        repoBtn.target = '_blank';
        repoBtn.rel = 'noopener noreferrer';
        repoBtn.className = 'btn btn-secondary';
        repoBtn.textContent = 'Source ';
        repoBtn.appendChild(createArrowSpan());
        actions.appendChild(repoBtn);
      }
    }

    if (actions.children.length > 0) {
      const footer = document.createElement('div');
      footer.className = 'pinned-footer';
      footer.appendChild(actions);
      card.appendChild(footer);
    }

    attachProjectPreviewPeek(card, project, accent);
    return card;
  }

  function resolvePreviewSrc(rawPath) {
    if (typeof rawPath !== 'string') return null;
    const trimmed = rawPath.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return safeHttpUrl(trimmed);
    if (trimmed.startsWith('../') || trimmed.startsWith('/')) return trimmed;
    return `../${trimmed.replace(/^\.\//, '')}`;
  }

  function attachProjectPreviewPeek(card, project, accent) {
    const previewList = [];
    if (Array.isArray(project.previews) && project.previews.length > 0) {
      project.previews.forEach((entry) => {
        const resolved = resolvePreviewSrc(entry);
        if (resolved) previewList.push(resolved);
      });
    } else {
      const single = resolvePreviewSrc(project.preview || project.image);
      if (single) previewList.push(single);
    }
    if (previewList.length === 0) return;

    card.classList.add('has-telemetry');
    const peek = document.createElement('div');
    peek.className = 'telemetry-peek';
    peek.setAttribute('aria-hidden', 'true');

    const peekHead = document.createElement('div');
    peekHead.className = 'telemetry-peek-head';
    const roleSpan = document.createElement('span');
    roleSpan.className = 'telemetry-role';
    roleSpan.textContent = project.eyebrow || project.title || 'PREVIEW';
    const sigLabel = document.createElement('span');
    sigLabel.className = 'telemetry-sig-label';
    sigLabel.textContent = previewList.length > 1 ? `${previewList.length} FRAMES` : '16:9 FEED';
    peekHead.appendChild(roleSpan);
    peekHead.appendChild(sigLabel);
    peek.appendChild(peekHead);

    const imgWrap = document.createElement('div');
    imgWrap.className = 'telemetry-preview-media';
    const slides = previewList.map((src, i) => {
      const img = document.createElement('img');
      img.className = i === 0 ? 'telemetry-slide is-active' : 'telemetry-slide';
      img.src = src;
      img.alt = '';
      img.width = 960;
      img.height = 540;
      img.loading = 'lazy';
      img.decoding = 'async';
      imgWrap.appendChild(img);
      return img;
    });

    const scanline = document.createElement('span');
    scanline.className = 'telemetry-scanline';
    scanline.setAttribute('aria-hidden', 'true');
    imgWrap.appendChild(scanline);

    if (slides.length > 1) {
      const totalStr = String(slides.length).padStart(2, '0');
      const counter = document.createElement('span');
      counter.className = 'telemetry-frame-counter';
      counter.textContent = `01 / ${totalStr}`;
      imgWrap.appendChild(counter);

      let slideIdx = 0;
      let slideTimer = null;
      const showSlide = (idx) => {
        slides.forEach((img, i) => img.classList.toggle('is-active', i === idx));
        counter.textContent = `${String(idx + 1).padStart(2, '0')} / ${totalStr}`;
      };
      const prefersReduced = () =>
        document.body.classList.contains('reduce-motion') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      const startCycle = () => {
        if (slideTimer || prefersReduced()) return;
        slideTimer = window.setInterval(() => {
          if (prefersReduced()) {
            stopCycle();
            return;
          }
          slideIdx = (slideIdx + 1) % slides.length;
          showSlide(slideIdx);
        }, 2200);
      };
      const stopCycle = () => {
        if (slideTimer) {
          window.clearInterval(slideTimer);
          slideTimer = null;
        }
        slideIdx = 0;
        showSlide(0);
      };
      card.addEventListener('mouseenter', startCycle);
      card.addEventListener('focusin', startCycle);
      card.addEventListener('mouseleave', stopCycle);
      card.addEventListener('focusout', (e) => {
        if (!card.contains(e.relatedTarget)) stopCycle();
      });
    }

    peek.appendChild(imgWrap);
    card.appendChild(peek);
  }

  function createListedProjectCard(project) {
    const accent = normalizeAccent(project.accent);
    const card = document.createElement('article');
    card.className = `repo-card tech-panel glow-container accent-${accent}`;

    const meta = document.createElement('div');
    meta.className = 'panel-meta';

    const pip = document.createElement('span');
    pip.className = `pip pip-${accent}`;

    const metaLabel = document.createElement('span');
    metaLabel.className = 'meta-label';
    metaLabel.textContent = project.eyebrow || 'Project';

    meta.appendChild(pip);
    meta.appendChild(metaLabel);

    if (project.status) {
      const metaEnd = document.createElement('span');
      metaEnd.className = 'meta-end';
      metaEnd.textContent = project.status;
      meta.appendChild(metaEnd);
    }

    const title = document.createElement('h3');
    title.className = 'repo-title mono';
    title.textContent = project.title || 'Untitled';

    card.appendChild(meta);
    card.appendChild(title);

    if (typeof project.summary === 'string' && project.summary.trim()) {
      const desc = document.createElement('p');
      desc.className = 'repo-desc';
      desc.textContent = project.summary.trim();
      card.appendChild(desc);
    }

    if (Array.isArray(project.tags) && project.tags.length > 0) {
      const tagRow = document.createElement('div');
      tagRow.className = 'pinned-tags';
      project.tags.forEach((tagText) => {
        if (typeof tagText !== 'string' || !tagText.trim()) return;
        const cleanTag = tagText.trim();
        const tag = document.createElement('a');
        tag.className = 'pinned-tag';
        tag.href = `../search/?tag=${encodeURIComponent(cleanTag)}`;
        tag.textContent = cleanTag;
        tagRow.appendChild(tag);
      });
      if (tagRow.children.length > 0) {
        card.appendChild(tagRow);
      }
    }

    const actions = document.createElement('div');
    actions.className = 'pinned-actions';

    const primaryHref = resolveProjectUrl(project.url);
    if (primaryHref) {
      const btn = document.createElement('a');
      btn.href = primaryHref;
      const isExternal = /^https?:\/\//i.test(project.url || '');
      if (isExternal) {
        btn.target = '_blank';
        btn.rel = 'noopener noreferrer';
      }
      btn.className =
        accent === 'magenta'
          ? 'btn btn-primary btn-magenta'
          : accent === 'yellow'
          ? 'btn btn-primary btn-yellow'
          : 'btn btn-primary';
      btn.textContent = 'Open ';
      btn.appendChild(createArrowSpan());
      actions.appendChild(btn);
    }

    if (typeof project.repo === 'string' && project.repo.trim()) {
      const repoHref = /^https?:\/\//i.test(project.repo.trim())
        ? safeHttpUrl(project.repo.trim())
        : safeHttpUrl(`https://github.com/${USERNAME}/${project.repo.replace(/^.*\/+/, '')}`);
      if (repoHref) {
        const repoBtn = document.createElement('a');
        repoBtn.href = repoHref;
        repoBtn.target = '_blank';
        repoBtn.rel = 'noopener noreferrer';
        repoBtn.className = 'btn btn-secondary';
        repoBtn.textContent = 'Source ';
        repoBtn.appendChild(createArrowSpan());
        actions.appendChild(repoBtn);
      }
    }

    if (actions.children.length > 0) {
      const footer = document.createElement('div');
      footer.className = 'repo-footer repo-footer-listed';
      footer.appendChild(actions);
      card.appendChild(footer);
    }

    attachProjectPreviewPeek(card, project, accent);
    return card;
  }

  async function loadPinnedProjects() {
    const pinnedRepoNames = new Set();
    const listedProjects = [];
    try {
      const res = await fetch('../data/projects.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('Invalid projects.json');

      const pinned = data.filter((p) => p && p.pinned === true);
      pinned.forEach((p) => {
        const repoName = normalizeRepoName(p.repo);
        if (repoName) pinnedRepoNames.add(repoName);
      });

      data
        .filter((p) => p && p.pinned !== true && p.listed === true)
        .forEach((p) => {
          listedProjects.push(p);
          const repoName = normalizeRepoName(p.repo);
          if (repoName) pinnedRepoNames.add(repoName);
        });

      if (pinnedContainer && pinned.length > 0) {
        const frag = document.createDocumentFragment();
        pinned.forEach((p, idx) => frag.appendChild(renderPinnedCard(p, idx)));
        pinnedContainer.replaceChildren(frag);
      }
    } catch (err) {
      // Keep the static fallback pinned cards intact when offline or under file://
      console.warn('Pinned projects fetch unavailable, using static fallback:', err);
    }
    return { pinnedRepoNames, listedProjects };
  }

  function populateMedia(mediaEl, repoName, images) {
    const frag = document.createDocumentFragment();
    const bg = document.createElement('div');
    bg.className = 'repo-schematic-bg';
    frag.appendChild(bg);

    const validImages = Array.isArray(images)
      ? images.map((src) => safeHttpUrl(src)).filter(Boolean)
      : [];

    if (validImages.length === 0) {
      frag.appendChild(createSchematicSvg());
      mediaEl.replaceChildren(frag);
      return;
    }

    const imgEls = validImages.map((src, i) => {
      const img = document.createElement('img');
      img.src = src;
      img.alt = `${repoName} preview ${i + 1}`;
      img.loading = 'lazy';
      if (i === 0) img.classList.add('active');
      frag.appendChild(img);
      return img;
    });

    if (imgEls.length > 1) {
      const nav = document.createElement('div');
      nav.className = 'slideshow-nav';

      let currentIdx = 0;

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'slide-btn prev-btn';
      prevBtn.setAttribute('aria-label', `Previous image for ${repoName}`);
      prevBtn.textContent = '‹';

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'slide-btn next-btn';
      nextBtn.setAttribute('aria-label', `Next image for ${repoName}`);
      nextBtn.textContent = '›';

      prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        imgEls[currentIdx].classList.remove('active');
        currentIdx = (currentIdx - 1 + imgEls.length) % imgEls.length;
        imgEls[currentIdx].classList.add('active');
      });

      nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        imgEls[currentIdx].classList.remove('active');
        currentIdx = (currentIdx + 1) % imgEls.length;
        imgEls[currentIdx].classList.add('active');
      });

      nav.appendChild(prevBtn);
      nav.appendChild(nextBtn);
      frag.appendChild(nav);
    }

    mediaEl.replaceChildren(frag);
  }

  function createRepoCard(repo, idx) {
    const card = document.createElement('article');
    card.className = 'repo-card tech-panel glow-container';

    const repoName = typeof repo.name === 'string' ? repo.name : 'repository';
    const formattedId = String(idx + 1).padStart(2, '0');
    const lang = typeof repo.language === 'string' && repo.language.trim() ? repo.language.trim() : '';
    const descText =
      typeof repo.description === 'string' && repo.description.trim()
        ? repo.description.trim()
        : '';
    const stars = Number.isFinite(repo.stargazers_count) ? repo.stargazers_count : 0;

    const meta = document.createElement('div');
    meta.className = 'panel-meta';

    const pip = document.createElement('span');
    pip.className = 'pip pip-cyan';

    const metaLabel = document.createElement('span');
    metaLabel.className = 'meta-label';
    metaLabel.textContent = `REPO ${formattedId}`;

    const metaEnd = document.createElement('span');
    metaEnd.className = 'meta-end';
    metaEnd.textContent = `★ ${stars}`;

    meta.appendChild(pip);
    meta.appendChild(metaLabel);
    meta.appendChild(metaEnd);

    const media = document.createElement('div');
    media.className = 'repo-media';
    populateMedia(media, repoName, []);

    const title = document.createElement('h3');
    title.className = 'repo-title mono';
    title.textContent = repoName;

    card.appendChild(meta);
    card.appendChild(media);
    card.appendChild(title);

    if (descText) {
      const desc = document.createElement('p');
      desc.className = 'repo-desc';
      desc.textContent = descText;
      card.appendChild(desc);
    }

    const href = safeHttpUrl(repo.html_url);
    if (lang || href) {
      const footer = document.createElement('div');
      footer.className = lang ? 'repo-footer' : 'repo-footer repo-footer-end';

      if (lang) {
        const langBadge = document.createElement('div');
        langBadge.className = 'repo-lang-badge';
        const langDot = document.createElement('span');
        langDot.className = 'repo-lang-dot';
        const langText = document.createElement('span');
        langText.textContent = lang;
        langBadge.appendChild(langDot);
        langBadge.appendChild(langText);
        footer.appendChild(langBadge);
      }

      if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'btn btn-primary';
        link.textContent = 'Source ';
        link.appendChild(createArrowSpan());
        footer.appendChild(link);
      }

      card.appendChild(footer);
    }

    return { card, media };
  }

  function createMessagePanel(text, isError = false) {
    const panel = document.createElement('div');
    panel.className = isError
      ? 'loading-panel tech-panel is-error'
      : 'loading-panel tech-panel';
    const pip = document.createElement('span');
    pip.className = isError ? 'pip pip-magenta' : 'pip pip-yellow';
    panel.appendChild(pip);
    panel.appendChild(document.createTextNode(text));
    return panel;
  }

  function showMessage(text, isError = false) {
    if (!reposContainer) return;
    reposContainer.replaceChildren(createMessagePanel(text, isError));
  }

  async function fetchRepos() {
    const cached = readCache(REPOS_CACHE_KEY);
    if (Array.isArray(cached)) {
      return cached;
    }
    const url = `https://api.github.com/users/${USERNAME}/repos?sort=updated&per_page=30`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`GitHub API error: HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data)) {
      throw new Error('Unexpected GitHub API response');
    }
    writeCache(REPOS_CACHE_KEY, data);
    return data;
  }

  async function hydrateDocsImages(entries) {
    const docsCache = readCache(DOCS_CACHE_KEY) || {};
    let rateLimited = false;
    let updatedCache = false;

    for (const entry of entries.slice(0, MAX_DOCS_LOOKUPS)) {
      const { repo, media } = entry;
      const repoName = repo.name;
      const branch =
        typeof repo.default_branch === 'string' && repo.default_branch
          ? repo.default_branch
          : 'main';
      const cacheId = `${repoName}@${branch}`;

      if (Object.prototype.hasOwnProperty.call(docsCache, cacheId)) {
        const cachedImgs = docsCache[cacheId];
        if (Array.isArray(cachedImgs) && cachedImgs.length > 0) {
          populateMedia(media, repoName, cachedImgs);
        }
        continue;
      }

      if (rateLimited) continue;

      try {
        const docsUrl = `https://api.github.com/repos/${USERNAME}/${encodeURIComponent(
          repoName
        )}/contents/docs?ref=${encodeURIComponent(branch)}`;
        const res = await fetch(docsUrl);

        if (res.status === 403 || res.status === 429) {
          rateLimited = true;
          break;
        }
        if (res.status === 404) {
          docsCache[cacheId] = [];
          updatedCache = true;
          continue;
        }
        if (!res.ok) {
          continue;
        }

        const contents = await res.json();
        const images = Array.isArray(contents)
          ? contents
              .filter(
                (f) =>
                  f &&
                  typeof f.name === 'string' &&
                  IMAGE_EXT_RE.test(f.name) &&
                  typeof f.download_url === 'string'
              )
              .map((f) => f.download_url)
          : [];

        docsCache[cacheId] = images;
        updatedCache = true;

        if (images.length > 0) {
          populateMedia(media, repoName, images);
        }
      } catch {
        // Fall back quietly to schematic SVG
      }
    }

    if (updatedCache) {
      writeCache(DOCS_CACHE_KEY, docsCache);
    }
  }

  async function init() {
    const [pinnedResult, reposResult] = await Promise.allSettled([
      loadPinnedProjects(),
      fetchRepos(),
    ]);

    const { pinnedRepoNames, listedProjects } =
      pinnedResult.status === 'fulfilled'
        ? pinnedResult.value
        : { pinnedRepoNames: new Set(), listedProjects: [] };

    const frag = document.createDocumentFragment();
    listedProjects.forEach((project) => {
      frag.appendChild(createListedProjectCard(project));
    });

    if (reposResult.status !== 'fulfilled') {
      console.error('Repos fetch error:', reposResult.reason);
      if (listedProjects.length > 0) {
        if (repoCountEl) {
          repoCountEl.textContent = `${listedProjects.length} listed · GitHub unavailable`;
        }
        frag.appendChild(
          createMessagePanel('Could not load GitHub repositories.', true)
        );
        if (reposContainer) {
          reposContainer.replaceChildren(frag);
        }
      } else if (reposContainer && reposContainer.querySelector('.repo-card')) {
        // Keep build-time static listed cards (NeoByte, Neural Drones) intact when offline or on file://
        const staticCount = reposContainer.querySelectorAll('.repo-card').length;
        if (repoCountEl) {
          repoCountEl.textContent = `${staticCount} listed · GitHub unavailable`;
        }
      } else {
        if (repoCountEl) repoCountEl.textContent = 'Unavailable';
        showMessage('Could not load GitHub repositories.', true);
      }
      return;
    }

    const repos = reposResult.value.filter((repo) => {
      if (!repo || repo.fork) return false;
      const name = typeof repo.name === 'string' ? repo.name.toLowerCase() : '';
      return name && !pinnedRepoNames.has(name);
    });

    const preserveStaticListed =
      listedProjects.length === 0 &&
      reposContainer &&
      reposContainer.querySelectorAll('.repo-card').length > 0;

    if (repos.length === 0 && listedProjects.length === 0 && !preserveStaticListed) {
      if (repoCountEl) repoCountEl.textContent = '0 repos';
      showMessage('No additional repositories.');
      return;
    }

    if (preserveStaticListed) {
      Array.from(reposContainer.querySelectorAll('.repo-card')).forEach((el) => {
        frag.appendChild(el);
      });
    }

    const effectiveListedCount = listedProjects.length > 0
      ? listedProjects.length
      : (preserveStaticListed ? frag.children.length : 0);

    if (repoCountEl) {
      const repoLabel = `${repos.length} ${repos.length === 1 ? 'repo' : 'repos'}`;
      repoCountEl.textContent =
        effectiveListedCount > 0
          ? `${effectiveListedCount} listed · ${repoLabel}`
          : repoLabel;
    }

    // Preserve deterministic GitHub updated sort order after listed local projects
    const renderedEntries = repos.map((repo, idx) => {
      const { card, media } = createRepoCard(repo, idx);
      frag.appendChild(card);
      return { repo, media };
    });

    if (reposContainer) {
      reposContainer.replaceChildren(frag);
    }

    hydrateDocsImages(renderedEntries);
  }

  init();
});
