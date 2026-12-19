/**
 * The page behavior every panel shares: the theme switch, tooltips and a
 * guard against answers that arrive after the question changed.
 *
 * TOOL-KIT MODULE "panel-ui". The source is tool-techne/kit/. Never edit
 * a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync --all`. The standard check fails
 * a tool whose copy differs from the source.
 *
 * Load it in the head, without defer, after tokens.css:
 *   <script src="/panel-ui.js"></script>
 * so a saved theme applies before the page draws and nothing flashes light
 * first. panelSelf() in panel-core.mjs serves it.
 *
 * Theme
 *   Any button with data-theme-switch toggles light and dark. The choice
 *   is remembered in this browser; with none saved the panel follows the
 *   system setting. A button with no child elements gets its text set
 *   ("Dark theme" or "Light theme", the one it switches to); every switch
 *   gets data-dark and an aria-label, so an icon button can style itself.
 *
 * Tooltips: data-tooltip="text" on any element
 *   One element, fixed to the window and placed by script, shows the text
 *   for whatever the pointer or keyboard focus is on. Why not a CSS
 *   bubble on each control: hidden bubbles still count toward the page's
 *   width, so the page scrolled sideways at every width, and a bubble
 *   inside a control is painted over by a sticky header. Fixed adds no
 *   width and sits above everything. Escape hides it (WCAG 1.4.13).
 *   data-tooltip-pos="below" places it under the element.
 *   On a <label> or <legend>, the text moves to a small "i" beside the
 *   label, so pointing at a field to use it opens nothing, and the text
 *   becomes the control's accessible description.
 *
 * window.PanelUI.latest(key)
 *   For a request whose answer is drawn on screen. Each call starts a new
 *   question under key and cancels the one before. It returns current(),
 *   true while this is still the newest question; current.signal goes to
 *   fetch() so the older request is aborted too:
 *     const current = PanelUI.latest("vendors");
 *     try {
 *       const res = await fetch(url, {signal: current.signal});
 *       const data = await res.json();
 *       if (!current()) return;   // a newer search was typed
 *       draw(data);
 *     } catch (e) {
 *       if (!current()) return;   // aborted for a newer one: say nothing
 *       notify(...);
 *     }
 *   Why: a slow answer to an old question was drawn over the new one (a
 *   search drawn for the letters typed before, a list drawn for the
 *   account chosen before).
 *
 * window.PanelUI.theme()   "light" or "dark", as drawn now.
 * window.PanelUI.tip(el)   shows el's tooltip now; hideTip() hides it.
 *
 * Colors come only from the panel's tokens: --background-inverse,
 * --text-inverse, --shadow, --border-strong-01, --text-secondary.
 */
(function () {
  "use strict";

  const KEY = "panel-theme";
  const root = document.documentElement;

  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") {
      root.dataset.theme = saved;
    }
  } catch (e) {
    /* no storage: follow the system setting */
  }

  /** @return {boolean} Whether the page is drawn dark now. */
  const isDark = () => root.dataset.theme === "dark" ||
      (!root.dataset.theme &&
       window.matchMedia("(prefers-color-scheme: dark)").matches);

  const CSS = `
.pu-tip {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1000;
  max-width: min(18rem, calc(100vw - 1rem));
  padding: var(--spacing-03) var(--spacing-05);
  border-radius: var(--radius);
  background: var(--background-inverse);
  color: var(--text-inverse);
  font-size: 0.75rem;
  line-height: 1rem;
  letter-spacing: 0.32px;
  overflow-wrap: anywhere;
  box-shadow: 0 2px 6px var(--shadow);
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 110ms var(--ease);
}
.pu-tip--on {
  opacity: 1;
  visibility: visible;
}
.pu-info {
  display: inline-grid;
  place-items: center;
  width: 1rem;
  height: 1rem;
  margin-left: var(--spacing-03);
  vertical-align: middle;
  border: 1px solid var(--border-strong-01);
  border-radius: 50%;
  color: var(--text-secondary);
  font-size: 0.625rem;
  font-style: italic;
  font-weight: 600;
  line-height: 1;
  cursor: help;
}
@media (prefers-reduced-motion: reduce) {
  .pu-tip { transition-duration: 0.01ms; }
}
`;

  /* ================================
     LATEST
     ================================ */
  const questions = new Map();

  /**
   * Starts a new question under key, cancelling the one before.
   * @param {string} key What is being asked, e.g. "vendors".
   * @return {function(): boolean} current(), with .signal for fetch().
   */
  function latest(key) {
    const before = questions.get(key);
    if (before) {
      before.abort();
    }
    const ctl = new AbortController();
    questions.set(key, ctl);
    const current = () => questions.get(key) === ctl;
    current.signal = ctl.signal;
    return current;
  }

  /* ================================
     TOOLTIPS
     ================================ */
  const GAP = 8;
  let tip = null;
  let tipFor = null;

  /**
   * Shows the tooltip for an element.
   * @param {!Element} el Element carrying data-tooltip.
   * @return {void}
   */
  function showTip(el) {
    if (!tip || !el.dataset.tooltip) {
      return;
    }
    tipFor = el;
    tip.textContent = el.dataset.tooltip;
    tip.classList.add("pu-tip--on");
    el.setAttribute("aria-describedby", tip.id);
    const r = el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const below = el.dataset.tooltipPos === "below" ||
        r.top - t.height - GAP < 0;
    const top = below ? r.bottom + GAP : r.top - t.height - GAP;
    const left = Math.min(
        Math.max(GAP, r.left + r.width / 2 - t.width / 2),
        window.innerWidth - t.width - GAP);
    tip.style.transform =
        `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  /** @return {void} */
  function hideTip() {
    if (tipFor) {
      tipFor.removeAttribute("aria-describedby");
    }
    tipFor = null;
    if (tip) {
      tip.classList.remove("pu-tip--on");
    }
  }

  /**
   * Moves a label's or legend's tooltip onto an "i" beside its text. Safe
   * to run again: a converted label has no data-tooltip left.
   * @param {!ParentNode} where Where to look.
   * @return {void}
   */
  function infoize(where) {
    if (!where.querySelectorAll) {
      return;
    }
    const found = [...where.querySelectorAll(
        "label[data-tooltip], legend[data-tooltip]")];
    if (where.matches && where.matches("label[data-tooltip], " +
        "legend[data-tooltip]")) {
      found.push(where);
    }
    found.forEach((el) => {
      const text = el.dataset.tooltip;
      const pos = el.dataset.tooltipPos;
      delete el.dataset.tooltip;
      delete el.dataset.tooltipPos;
      // For sight only: inside a label its text would join the input's
      // name, so the explanation goes on the control as its description.
      const i = document.createElement("span");
      i.className = "pu-info";
      i.setAttribute("aria-hidden", "true");
      i.dataset.tooltip = text;
      if (pos) {
        i.dataset.tooltipPos = pos;
      }
      i.textContent = "i";
      const control = el.tagName === "LEGEND" ? el.parentElement :
          el.querySelector("input, select, textarea") ||
          (el.htmlFor ? document.getElementById(el.htmlFor) : null);
      if (control && !control.hasAttribute("aria-description")) {
        control.setAttribute("aria-description", text);
      }
      el.append(i);
    });
  }

  /* ================================
     THEME
     ================================ */
  /**
   * Draws every theme switch to match the theme now.
   * @return {void}
   */
  function labelSwitches() {
    const dark = isDark();
    document.querySelectorAll("[data-theme-switch]").forEach((btn) => {
      btn.dataset.dark = String(dark);
      btn.setAttribute("aria-label",
          dark ? "Switch to light theme" : "Switch to dark theme");
      const text = dark ? "Light theme" : "Dark theme";
      // Only when it differs: a change would wake the observer below,
      // which calls this again.
      if (!btn.firstElementChild && btn.textContent !== text) {
        btn.textContent = text;
      }
    });
  }

  /* ================================
     START
     ================================ */
  /** @return {void} */
  function start() {
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.append(style);
    tip = document.createElement("div");
    tip.className = "pu-tip";
    tip.id = "pu-tip";
    tip.setAttribute("role", "tooltip");
    document.body.append(tip);

    infoize(document);
    new MutationObserver((records) => {
      records.forEach((rec) => rec.addedNodes.forEach((n) => {
        if (n.nodeType === 1) {
          infoize(n);
        }
      }));
      if (tipFor && !tipFor.isConnected) {
        hideTip();
      }
      // A switch drawn later (a header built by script) gets its label.
      if (records.some((rec) => [...rec.addedNodes].some((n) =>
        n.nodeType === 1 && (n.matches("[data-theme-switch]") ||
            n.querySelector("[data-theme-switch]"))))) {
        labelSwitches();
      }
    }).observe(document.body, {childList: true, subtree: true});

    // A click on an "i" shows its tip and does nothing else: inside a
    // label it would otherwise tick the box or focus the field.
    document.addEventListener("click", (e) => {
      const i = e.target.closest && e.target.closest(".pu-info");
      if (i) {
        e.preventDefault();
        e.stopPropagation();
        if (tipFor === i) {
          hideTip();
        } else {
          showTip(i);
        }
        return;
      }
      const sw = e.target.closest && e.target.closest("[data-theme-switch]");
      if (sw) {
        root.dataset.theme = isDark() ? "light" : "dark";
        try {
          localStorage.setItem(KEY, root.dataset.theme);
        } catch (err) {
          /* this browser only, a convenience */
        }
        labelSwitches();
      }
    }, true);
    document.addEventListener("mouseover", (e) => {
      const el = e.target.closest && e.target.closest("[data-tooltip]");
      if (el && el !== tipFor) {
        showTip(el);
      } else if (!el && tipFor && !tipFor.matches(".pu-info")) {
        hideTip();
      }
    });
    document.addEventListener("focusin", (e) => {
      const el = e.target.closest && e.target.closest("[data-tooltip]");
      if (el && e.target.matches(":focus-visible")) {
        showTip(el);
      }
    });
    document.addEventListener("focusout", hideTip);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideTip();
      }
    });
    window.addEventListener("scroll", hideTip, {passive: true, capture: true});
    window.addEventListener("resize", hideTip);
    window.matchMedia("(prefers-color-scheme: dark)")
        .addEventListener("change", labelSwitches);
    labelSwitches();
  }

  window.PanelUI = {
    latest,
    theme: () => (isDark() ? "dark" : "light"),
    tip: showTip,
    hideTip,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, {once: true});
  } else {
    start();
  }
})();
