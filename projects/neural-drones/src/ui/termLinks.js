/**
 * Prose <-> Canvas highlight event bus.
 *   - Desktop: hovering a `.term[data-highlight]` highlights the matching overlay.
 *   - Mobile / Touch: tapping pins the highlight and shows a compact 1-line definition bar.
 */

import { HIGHLIGHT_TOKENS } from "../contracts.js";

/**
 * @param {(token: string | null) => void} onHighlightChange
 */
export function createTermLinks(onHighlightChange) {
  const defBar = document.getElementById("term-def-bar");
  const defText = document.getElementById("term-def-text");
  const defClose = document.getElementById("term-def-close");

  /** @type {string | null} */
  let pinnedToken = null;
  /** @type {string | null} */
  let hoveredToken = null;

  function currentToken() {
    return hoveredToken || pinnedToken;
  }

  function syncUI() {
    const active = currentToken();
    for (const el of document.querySelectorAll(".term[data-highlight]")) {
      el.classList.toggle("is-active", el.dataset.highlight === active);
    }

    if (defBar && defText) {
      if (pinnedToken && HIGHLIGHT_TOKENS[pinnedToken]) {
        defText.textContent = HIGHLIGHT_TOKENS[pinnedToken];
        defBar.classList.remove("is-hidden");
      } else if (hoveredToken && HIGHLIGHT_TOKENS[hoveredToken]) {
        defText.textContent = HIGHLIGHT_TOKENS[hoveredToken];
        defBar.classList.remove("is-hidden");
      } else {
        defBar.classList.add("is-hidden");
      }
    }

    if (onHighlightChange) onHighlightChange(active);
  }

  function clearAll() {
    pinnedToken = null;
    hoveredToken = null;
    syncUI();
  }

  // Event delegation so dynamically rendered chapters work automatically
  document.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    const term = e.target && e.target.closest ? e.target.closest(".term[data-highlight]") : null;
    if (!term) return;
    hoveredToken = term.dataset.highlight;
    syncUI();
  }, true);

  document.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    const term = e.target && e.target.closest ? e.target.closest(".term[data-highlight]") : null;
    if (!term) return;
    hoveredToken = null;
    syncUI();
  }, true);

  document.addEventListener("click", (e) => {
    const term = e.target && e.target.closest ? e.target.closest(".term[data-highlight]") : null;
    if (!term) return;
    const token = term.dataset.highlight;
    pinnedToken = pinnedToken === token ? null : token;
    syncUI();
  });

  if (defClose) {
    defClose.addEventListener("click", clearAll);
  }

  return {
    getActiveHighlight: currentToken,
    setHighlight: (token) => {
      pinnedToken = token || null;
      syncUI();
    },
    clearAll,
  };
}
