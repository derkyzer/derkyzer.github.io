/* Blog / Notes Page Script */
document.addEventListener('DOMContentLoaded', () => {
  const SUBSTACK_URL = 'https://derkyzer.substack.com';
  const CACHE_KEY = 'kyzer_blog_rss_v1';
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const feedContainer = document.getElementById('transmissionsFeed');

  function readCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== 'number' || !Array.isArray(parsed.items)) {
        return null;
      }
      if (Date.now() - parsed.ts > CACHE_TTL_MS) {
        sessionStorage.removeItem(CACHE_KEY);
        return null;
      }
      return parsed.items;
    } catch {
      return null;
    }
  }

  function writeCache(items) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function safeHttpUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const url = new URL(raw);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) return String(dateStr);
      return d
        .toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
        })
        .toUpperCase();
    } catch {
      return String(dateStr);
    }
  }

  function cleanExcerpt(html) {
    if (typeof html !== 'string' || !html) return '';
    // Parse via DOMParser so embedded scripts/images are never executed or fetched
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, iframe, object, embed').forEach((el) => el.remove());
    let text = (doc.body && doc.body.textContent) || '';
    text = text.replace(/\s+/g, ' ').trim();
    if (text.length > 280) {
      text = `${text.slice(0, 280).trimEnd()}…`;
    }
    return text;
  }

  function createArrowSpan() {
    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    return arrow;
  }

  function renderPosts(items) {
    if (!feedContainer) return;
    const frag = document.createDocumentFragment();

    items.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const card = document.createElement('article');
      card.className = 'dispatch-card tech-panel glow-container';

      const postId = String(idx + 1).padStart(2, '0');
      const dateStr = formatDate(item.pubDate);
      const excerptText = cleanExcerpt(item.description || item.content || '');
      const titleText = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Untitled Post';
      const safeLink = safeHttpUrl(item.link);

      const meta = document.createElement('div');
      meta.className = 'panel-meta';

      const pip = document.createElement('span');
      pip.className = 'pip pip-magenta';

      const label = document.createElement('span');
      label.className = 'meta-label';
      label.textContent = `POST ${postId}`;

      meta.appendChild(pip);
      meta.appendChild(label);

      if (dateStr) {
        const end = document.createElement('span');
        end.className = 'meta-end';
        end.textContent = dateStr;
        meta.appendChild(end);
      }

      const heading = document.createElement('h2');
      heading.className = 'dispatch-title';

      if (safeLink) {
        const titleLink = document.createElement('a');
        titleLink.href = safeLink;
        titleLink.target = '_blank';
        titleLink.rel = 'noopener noreferrer';
        titleLink.textContent = titleText;
        heading.appendChild(titleLink);
      } else {
        heading.textContent = titleText;
      }

      card.appendChild(meta);
      card.appendChild(heading);

      if (excerptText) {
        const excerpt = document.createElement('p');
        excerpt.className = 'dispatch-excerpt';
        excerpt.textContent = excerptText;
        card.appendChild(excerpt);
      }

      if (safeLink) {
        const footer = document.createElement('div');
        footer.className = 'dispatch-footer';

        const readBtn = document.createElement('a');
        readBtn.href = safeLink;
        readBtn.target = '_blank';
        readBtn.rel = 'noopener noreferrer';
        readBtn.className = 'btn btn-primary btn-magenta';
        readBtn.textContent = 'Read ';
        readBtn.appendChild(createArrowSpan());
        footer.appendChild(readBtn);

        card.appendChild(footer);
      }

      frag.appendChild(card);
    });

    feedContainer.replaceChildren(frag);
  }

  function renderFallback() {
    if (!feedContainer) return;
    const panel = document.createElement('div');
    panel.className = 'tech-panel feed-fallback';

    const label = document.createElement('div');
    label.className = 'feed-fallback-label';
    label.textContent = 'No posts yet';

    const msg = document.createElement('p');
    msg.textContent = 'Nothing published here yet.';

    const btn = document.createElement('a');
    btn.href = SUBSTACK_URL;
    btn.target = '_blank';
    btn.rel = 'noopener noreferrer';
    btn.className = 'btn btn-secondary';
    btn.textContent = 'Substack ';
    btn.appendChild(createArrowSpan());

    panel.appendChild(label);
    panel.appendChild(msg);
    panel.appendChild(btn);

    feedContainer.replaceChildren(panel);
  }

  async function loadFeed() {
    const cached = readCache();
    if (cached && cached.length > 0) {
      renderPosts(cached);
      return;
    }

    try {
      const rssUrl = `${SUBSTACK_URL}/feed`;
      const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
      const res = await fetch(apiUrl);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();

      if (data && data.status === 'ok' && Array.isArray(data.items)) {
        if (data.items.length > 0) {
          writeCache(data.items);
          renderPosts(data.items);
        } else {
          renderFallback();
        }
      } else {
        throw new Error('Invalid feed response');
      }
    } catch (err) {
      console.warn('Substack RSS load error:', err);
      renderFallback();
    }
  }

  loadFeed();
});
