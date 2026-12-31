/**
 * Chapter state machine, Sandbox toggle, and mobile segmented tab switcher.
 */

/**
 * @param {Object} opts
 * @param {Array<import("../contracts.js").ChapterSpec>} opts.chapters
 * @param {(chapter: import("../contracts.js").ChapterSpec) => void} opts.onChapterChange
 * @param {(sandboxActive: boolean) => void} opts.onSandboxChange
 * @param {(tab: "world"|"brain"|"precision", manual: boolean) => void} opts.onTabChange
 */
export function createShell({ chapters, onChapterChange, onSandboxChange, onTabChange }) {
  const appShell = document.getElementById("app-shell");
  const chaptersMount = document.getElementById("chapters-mount");
  const sandboxBtn = document.getElementById("btn-sandbox-toggle");
  const chapterPill = document.getElementById("header-chapter-pill");
  const tabButtons = Array.from(document.querySelectorAll(".stage-tab[data-tab]"));
  const panels = {
    world: document.getElementById("panel-world"),
    brain: document.getElementById("panel-brain"),
    precision: document.getElementById("panel-precision"),
  };

  let activeChapterId = chapters[0] ? chapters[0].id : null;
  let sandboxActive = false;
  let activeTab = "world";
  let userOverrodeTab = false;
  let scrollRafId = 0;
  let scrollSpyBound = false;
  let chapterCards = [];
  let onScrollOrResize = null;

  /**
   * Switch active mobile tab.
   * @param {"world"|"brain"|"precision"} tab
   * @param {boolean} [isManual=true]
   */
  function setMobileTab(tab, isManual = true) {
    if (!panels[tab]) return;
    activeTab = tab;
    if (isManual) userOverrodeTab = true;
    appShell.dataset.mobileTab = tab;

    for (const btn of tabButtons) {
      const match = btn.dataset.tab === tab;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-selected", match ? "true" : "false");
    }
    for (const [key, panel] of Object.entries(panels)) {
      if (panel) panel.classList.toggle("is-mobile-active", key === tab);
    }
    if (onTabChange) onTabChange(tab, isManual);
  }

  /**
   * Toggle Full Sandbox mode (collapses essay, unlocks full control tray).
   * @param {boolean} [next]
   */
  function setSandboxMode(next) {
    sandboxActive = typeof next === "boolean" ? next : !sandboxActive;
    appShell.dataset.mode = sandboxActive ? "sandbox" : "lesson";
    if (sandboxBtn) {
      sandboxBtn.setAttribute("aria-pressed", sandboxActive ? "true" : "false");
      sandboxBtn.textContent = sandboxActive ? "Back to Lesson" : "Skip to Full Sandbox";
    }
    if (chapterPill) {
      if (sandboxActive) {
        chapterPill.textContent = "Full Sandbox";
      } else {
        const ch = chapters.find((c) => c.id === activeChapterId);
        if (ch) chapterPill.textContent = `Ch ${ch.index} · ${ch.title}`;
      }
    }
    if (onSandboxChange) onSandboxChange(sandboxActive);
  }

  /**
   * Activate a chapter by ID and sync UI indicators.
   * @param {string} id
   * @param {boolean} [scrollIntoView=false]
   */
  function activateChapter(id, scrollIntoView = false) {
    const ch = chapters.find((c) => c.id === id);
    if (!ch) return;
    activeChapterId = ch.id;

    for (const card of chaptersMount.querySelectorAll(".chapter-card")) {
      card.classList.toggle("is-active", card.dataset.chapterId === ch.id);
    }
    if (chapterPill && !sandboxActive) {
      chapterPill.textContent = `Ch ${ch.index} · ${ch.title}`;
    }

    // Auto-switch mobile tab when scrolling into a new chapter (unless user just manually tapped)
    if (ch.defaultMobileTab) {
      userOverrodeTab = false;
      setMobileTab(ch.defaultMobileTab, false);
    }

    if (scrollIntoView) {
      const target = chaptersMount.querySelector(`.chapter-card[data-chapter-id="${ch.id}"]`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    if (onChapterChange) onChapterChange(ch);
  }

  function resolveChapterFromScroll() {
    if (sandboxActive || !chapterCards.length) return;

    // If user has reached the bottom of the page, always lock to the final chapter.
    const docEl = document.documentElement;
    const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
    if (maxScroll > 0 && window.scrollY >= maxScroll - 24) {
      const lastId = chapterCards[chapterCards.length - 1].dataset.chapterId;
      if (lastId && lastId !== activeChapterId) activateChapter(lastId, false);
      return;
    }

    // Place the reading anchor line below the sticky header (and sticky stage on mobile).
    const header = document.getElementById("app-header");
    const stage = document.getElementById("stage-column");
    const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
    const isMobile = window.innerWidth < 900;
    let anchorY;
    if (isMobile && stage) {
      const stageBottom = stage.getBoundingClientRect().bottom;
      anchorY = Math.max(headerBottom, stageBottom) + 32;
    } else {
      const availH = Math.max(120, window.innerHeight - headerBottom);
      anchorY = headerBottom + Math.min(180, availH * 0.30);
    }

    // Monotonic scan: pick the last chapter whose top edge has crossed anchorY.
    let picked = chapterCards[0];
    for (let i = 0; i < chapterCards.length; i++) {
      const rect = chapterCards[i].getBoundingClientRect();
      if (rect.top <= anchorY) {
        picked = chapterCards[i];
      } else {
        break;
      }
    }

    const nextId = picked ? picked.dataset.chapterId : null;
    if (nextId && nextId !== activeChapterId) {
      activateChapter(nextId, false);
    }
  }

  /**
   * Render all chapter cards into #chapters-mount and attach deterministic scroll-spy.
   */
  function mountChapters() {
    if (!chaptersMount) return;
    const frag = document.createDocumentFragment();
    for (const ch of chapters) {
      const article = document.createElement("article");
      article.className = "chapter-card";
      article.id = `chapter-${ch.id}`;
      article.dataset.chapterId = ch.id;
      article.innerHTML = `
        <header class="chapter-header">
          <span class="chapter-kicker">Chapter ${ch.index}</span>
          <h2 class="chapter-title">${ch.title}</h2>
          <p class="chapter-subtitle">${ch.subtitle || ""}</p>
        </header>
        <div class="chapter-body">${ch.htmlBody || ""}</div>
        ${ch.tryThisPrompt ? `<div class="try-this-card">${ch.tryThisPrompt}</div>` : ""}
      `;
      article.addEventListener("click", (e) => {
        if (e.target.closest(".term")) return;
        if (activeChapterId !== ch.id) activateChapter(ch.id, false);
      });
      frag.appendChild(article);
    }
    chaptersMount.innerHTML = "";
    chaptersMount.appendChild(frag);
    chapterCards = Array.from(chaptersMount.querySelectorAll(".chapter-card"));

    if (!scrollSpyBound) {
      scrollSpyBound = true;
      onScrollOrResize = () => {
        if (scrollRafId) return;
        scrollRafId = requestAnimationFrame(() => {
          scrollRafId = 0;
          resolveChapterFromScroll();
        });
      };
      window.addEventListener("scroll", onScrollOrResize, { passive: true });
      window.addEventListener("resize", onScrollOrResize, { passive: true });
    }
  }

  // Wire segmented tabs
  for (const btn of tabButtons) {
    btn.addEventListener("click", () => {
      setMobileTab(btn.dataset.tab, true);
    });
  }

  // Wire Sandbox toggle
  if (sandboxBtn) {
    sandboxBtn.addEventListener("click", () => setSandboxMode());
  }

  mountChapters();
  if (chapters[0]) {
    activateChapter(chapters[0].id, false);
  }

  return {
    activateChapter,
    setSandboxMode,
    setMobileTab,
    getActiveChapter: () => chapters.find((c) => c.id === activeChapterId) || null,
    isSandboxMode: () => sandboxActive,
    getActiveTab: () => activeTab,
    wasTabManuallyOverridden: () => userOverrodeTab,
    destroy: () => {
      if (scrollRafId) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = 0;
      }
      if (scrollSpyBound && onScrollOrResize) {
        window.removeEventListener("scroll", onScrollOrResize);
        window.removeEventListener("resize", onScrollOrResize);
        scrollSpyBound = false;
      }
    },
  };
}
