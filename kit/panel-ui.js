/**
 * The page behavior every panel shares: the theme switch, tooltips, menus,
 * the view menu, and a guard against answers that arrive after the
 * question changed.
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
 *   width. It is a popover, so it opens in the browser's top layer: an
 *   open dialog is there too, above any z-index. Escape hides it (WCAG
 *   1.4.13).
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
 * Views: a toolkit panel's tools, switched from one menu
 *   A panel with more than one view marks each view's root with
 *   data-pu-view="name" data-pu-view-title="Shown name", and puts one button
 *   with data-pu-view-menu at the left of its header. The button shows a
 *   menu icon and the current view's title; its menu lists every view,
 *   the current one checked. Each view is a place with its own address
 *   (#name), so the items are links: Back works, and a view can be
 *   bookmarked. Only the current view is shown; the first is the default.
 *   With one view the button stays hidden. A button with icon children
 *   names the view in its [data-pu-view-name] child instead of its text.
 *   On a switch, focus moves to the view's first heading, the page title
 *   becomes "View, Panel" (so the page's own <title> is the panel's name
 *   alone), and window gets a "panel:view" event with
 *   detail {view, was}, for loading what that view shows.
 *   The pu- prefix keeps clear of a panel's own data-view attributes,
 *   which older panels use for menus they built by hand.
 *   Why a menu and not tabs: tabs run out of width as a toolkit grows,
 *   and a row of them reads as one form's sections, not separate tools.
 *
 * window.PanelUI.menu(trigger, items, {align})
 *   Opens a menu under a button: a row's actions, a toolkit's views.
 *   items: [{label, fn} | {label, href} | {label, view, current} |
 *   {..., danger: true}]. fn runs on choose, href opens a new tab, view
 *   goes to #view. align "start" opens from the button's left edge. Arrow
 *   keys, Home and End move; Escape closes and returns focus; a click
 *   outside, Tab or a resize closes. One menu element serves all, fixed
 *   to the window, so a table that scrolls sideways cannot clip it.
 *   PanelUI.closeMenu() closes it.
 *
 * The panel menu: data-pu-panel-menu on one empty button at the far
 *   right of the header. This file draws the gear in it, names it "Panel
 *   menu" and gives it a tooltip, so every panel's is the same. A button
 *   with text or an icon of its own keeps that. Its menu holds what acts on the panel itself: the
 *   theme, Restart panel (when panel-feedback is loaded) and Shut down.
 *   The view menu sits in the opposite corner, so the two never mix.
 *   Why: Restart panel existed only inside the old-code banner, so when
 *   that banner failed to show there was no way to restart from the page
 *   (register 2.8), and each panel laid out its own header buttons.
 *
 * window.PanelUI.panelItem({label, fn})
 *   Adds the panel's own item to that menu, above Restart panel, such as
 *   its version. Never a task: those are views.
 *
 * window.PanelUI.view()    the current view's name, or "" with none.
 * window.PanelUI.theme()   "light" or "dark", as drawn now.
 * window.PanelUI.tip(el)   shows el's tooltip now; hideTip() hides it.
 *
 * Colors come only from the panel's tokens: --background-inverse,
 * --text-inverse, --shadow, --border-strong-01, --text-secondary,
 * --layer-02, --layer-hover-02, --text-primary, --border-subtle-01,
 * --text-error, --button-danger, --text-on-color.
 */
(function () {
  "use strict";

  const KEY = "panel-theme";
  /** The panel's own items in the panel menu. */
  const own = [];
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
  inset: 0 auto auto 0;
  margin: 0;
  border: 0;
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
.pu-menu {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 950;
  min-width: 12rem;
  max-width: calc(100vw - 2rem);
  margin: 0;
  padding: var(--spacing-02) 0;
  list-style: none;
  border-radius: var(--radius);
  background: var(--layer-02);
  box-shadow: 0 2px 6px var(--shadow);
}
.pu-menu__item {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--control-md);
  padding: 0 var(--spacing-05);
  border: 0;
  background: none;
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.pu-menu__item:hover,
.pu-menu__item:focus-visible {
  background: var(--layer-hover-02);
  color: var(--text-primary);
}
.pu-menu__item[aria-current="page"] {
  font-weight: 600;
}
.pu-menu__item[aria-current="page"]::after {
  content: "";
  width: 0.375rem;
  height: 0.75rem;
  margin: -0.25rem 0.125rem 0 auto;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(45deg);
}
.pu-menu__item--danger {
  border-top: 1px solid var(--border-subtle-01);
  color: var(--text-error);
}
.pu-menu__item--danger:hover,
.pu-menu__item--danger:focus-visible {
  background: var(--button-danger);
  color: var(--text-on-color);
}
[data-pu-view-menu] {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-03);
  font-weight: 600;
}
/* Header chrome reads as part of the frame, not as an action: the text
   color, never the accent, whatever button class the page gives it. */
.btn[data-pu-view-menu],
.btn[data-pu-panel-menu] {
  border-color: var(--border-subtle-01);
  color: var(--text-primary);
}
.btn[data-pu-view-menu]:hover,
.btn[data-pu-panel-menu]:hover {
  color: var(--text-primary);
}
[data-pu-view-menu][hidden],
[data-pu-view][hidden] {
  display: none;
}
[data-pu-view-menu]::before {
  content: "";
  flex: none;
  width: 1rem;
  height: 0.75rem;
  background: linear-gradient(currentColor 0 0) top / 100% 2px no-repeat,
    linear-gradient(currentColor 0 0) center / 100% 2px no-repeat,
    linear-gradient(currentColor 0 0) bottom / 100% 2px no-repeat;
}
.pu-gear[data-pu-panel-menu] {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  padding: 0;
  aspect-ratio: 1;
}
.pu-gear svg {
  width: 1.25rem;
  height: 1.25rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media (prefers-reduced-motion: reduce) {
  .pu-tip { transition-duration: 0.01ms; }
}
`;

  const GEAR = '<svg viewBox="-1 -1 26 26" aria-hidden="true" ' +
      'focusable="false"><circle cx="12" cy="12" r="3"/><path d="' +
      'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 ' +
      '0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 ' +
      '1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 ' +
      '19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 ' +
      '0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 ' +
      '0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 ' +
      '9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 ' +
      '2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 ' +
      '1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 ' +
      '1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 ' +
      '2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 ' +
      '1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z' +
      '"/></svg>';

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
    hideTip();
    tipFor = el;
    tip.textContent = el.dataset.tooltip;
    // Opened anew each time, so it lands above a dialog opened since.
    tip.showPopover();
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
      if (tip.matches(":popover-open")) {
        tip.hidePopover();
      }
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
     MENU
     ================================ */
  let menu = null;
  let menuFor = null;

  /**
   * Opens the menu under a button.
   * @param {!HTMLElement} trigger The button.
   * @param {!Array<{label: string, fn: (function(): void|undefined),
   *     href: (string|undefined), view: (string|undefined),
   *     current: (boolean|undefined), danger: (boolean|undefined)}>} items
   *     The items, in order.
   * @param {{align: (string|undefined)}=} opts "start" opens from the
   *     button's left edge.
   * @return {void}
   */
  function openMenu(trigger, items, {align = "end"} = {}) {
    closeMenu(false);
    hideTip();
    menu.replaceChildren(...items.map((it) => {
      const li = document.createElement("li");
      li.setAttribute("role", "none");
      const item = document.createElement(it.href || it.view ? "a" : "button");
      item.className = `pu-menu__item${it.danger ? " pu-menu__item--danger" : ""}`;
      item.textContent = it.label;
      item.setAttribute("role", "menuitem");
      item.tabIndex = -1;
      if (it.view) {
        item.href = `#${it.view}`;
        if (it.current) {
          item.setAttribute("aria-current", "page");
        }
        item.addEventListener("click", (e) => {
          if (it.current) {
            e.preventDefault();
          }
          closeMenu(Boolean(it.current));
        });
      } else if (it.href) {
        item.href = it.href;
        item.target = "_blank";
        item.rel = "noopener";
        item.addEventListener("click", () => closeMenu(false));
      } else {
        item.type = "button";
        item.addEventListener("click", () => {
          closeMenu(true);
          if (it.fn) {
            it.fn();
          }
        });
      }
      li.append(item);
      return li;
    }));
    menu.hidden = false;
    menuFor = trigger;
    trigger.setAttribute("aria-expanded", "true");
    const r = trigger.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    const below = r.bottom + box.height + GAP < window.innerHeight;
    const top = below ? r.bottom + 2 : Math.max(GAP, r.top - box.height - 2);
    const from = align === "start" ? r.left : r.right - box.width;
    const left = Math.min(Math.max(GAP, from), window.innerWidth - box.width - GAP);
    menu.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    const first = menu.querySelector('[aria-current="page"]') ||
        menu.querySelector(".pu-menu__item");
    if (first) {
      first.focus();
    }
  }

  /**
   * @param {boolean=} refocus Return focus to the menu's button.
   * @return {void}
   */
  function closeMenu(refocus = false) {
    if (!menu || menu.hidden) {
      return;
    }
    menu.hidden = true;
    if (menuFor) {
      menuFor.setAttribute("aria-expanded", "false");
      if (refocus && menuFor.isConnected) {
        menuFor.focus();
      }
    }
    menuFor = null;
  }

  /* ================================
     VIEWS
     ================================ */
  let current = "";
  const baseTitle = document.title;

  /** @return {!Array<!HTMLElement>} Every view's root, in page order. */
  const views = () => [...document.querySelectorAll("[data-pu-view]")];

  /**
   * @param {!HTMLElement} v A view's root.
   * @return {string} Its shown name.
   */
  const titleOf = (v) => v.dataset.puViewTitle || v.dataset.puView;

  /**
   * Shows the view the address names, or the first.
   * @param {boolean} focus Move focus to its heading (a switch, not the
   *     first load).
   * @return {void}
   */
  function showView(focus) {
    const all = views();
    if (!all.length) {
      return;
    }
    const want = decodeURIComponent(location.hash.slice(1));
    const v = all.find((x) => x.dataset.puView === want) || all[0];
    const was = current;
    current = v.dataset.puView;
    all.forEach((x) => {
      x.hidden = x !== v;
    });
    document.querySelectorAll("[data-pu-view-menu]").forEach((btn) => {
      (btn.querySelector("[data-pu-view-name]") || btn).textContent = titleOf(v);
      btn.setAttribute("aria-label", `View: ${titleOf(v)}`);
    });
    document.title = baseTitle ? `${titleOf(v)}, ${baseTitle}` : titleOf(v);
    if (focus && was !== current) {
      const h = v.querySelector("h1, h2, h3");
      if (h) {
        if (!h.hasAttribute("tabindex")) {
          h.tabIndex = -1;
        }
        h.focus();
      }
    }
    if (was !== current) {
      window.dispatchEvent(new CustomEvent("panel:view",
          {detail: {view: current, was}}));
    }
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

  /**
   * Toggles light and dark, remembered in this browser.
   * @return {void}
   */
  function switchTheme() {
    root.dataset.theme = isDark() ? "light" : "dark";
    try {
      localStorage.setItem(KEY, root.dataset.theme);
    } catch (err) {
      /* this browser only, a convenience */
    }
    labelSwitches();
  }

  /**
   * Stops the panel, then says so in place of the page.
   * @return {!Promise<void>}
   */
  async function shutDown() {
    try {
      await fetch("/api/shutdown", {method: "POST"});
    } catch (e) {
      /* it closed the connection as it stopped */
    }
    document.body.textContent = "Panel shut down. Close this tab.";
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
    tip.setAttribute("popover", "manual");
    document.body.append(tip);

    menu = document.createElement("ul");
    menu.className = "pu-menu";
    menu.id = "pu-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    document.body.append(menu);
    menu.addEventListener("keydown", (e) => {
      const items = [...menu.querySelectorAll(".pu-menu__item")];
      const i = items.indexOf(document.activeElement);
      const to = {
        ArrowDown: (i + 1) % items.length,
        ArrowUp: (i - 1 + items.length) % items.length,
        Home: 0,
        End: items.length - 1,
      }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        items[to].focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === "Tab") {
        closeMenu(false);
      }
    });
    document.addEventListener("pointerdown", (e) => {
      if (!menu.hidden && !menu.contains(e.target) &&
          !(menuFor && menuFor.contains(e.target))) {
        closeMenu(false);
      }
    });
    window.addEventListener("resize", () => closeMenu(false));

    document.querySelectorAll("[data-pu-view-menu]").forEach((btn) => {
      // One view needs no menu; the button appears with the second.
      btn.hidden = views().length < 2;
      btn.setAttribute("aria-haspopup", "menu");
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", menu.id);
      btn.addEventListener("click", () => {
        if (menuFor === btn) {
          closeMenu(true);
          return;
        }
        openMenu(btn, views().map((v) => ({
          label: titleOf(v),
          view: v.dataset.puView,
          current: v.dataset.puView === current,
        })), {align: "start"});
      });
    });
    window.addEventListener("hashchange", () => showView(true));
    showView(false);

    document.querySelectorAll("[data-pu-panel-menu]").forEach((btn) => {
      btn.setAttribute("aria-haspopup", "menu");
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", menu.id);
      if (!btn.firstElementChild && !btn.textContent.trim()) {
        btn.classList.add("pu-gear");
        btn.innerHTML = GEAR;
        if (!btn.hasAttribute("aria-label")) {
          btn.setAttribute("aria-label", "Panel menu");
        }
        if (!btn.dataset.tooltip) {
          btn.dataset.tooltip = window.PanelReport ?
            "Panel menu: theme, report a problem, restart, shut down" :
            "Panel menu: theme, restart, shut down";
          btn.dataset.tooltipPos = "below";
        }
      }
      btn.addEventListener("click", () => {
        if (menuFor === btn) {
          closeMenu(true);
          return;
        }
        const fb = window.PanelFeedback;
        openMenu(btn, [
          {label: isDark() ? "Light theme" : "Dark theme", fn: switchTheme},
          ...(window.PanelReport ? [{label: "Report a problem", fn: () => window.PanelReport.open()}] : []),
          ...own,
          ...(fb && fb.restart ? [{label: "Restart panel", fn: () => fb.restart()}] : []),
          {label: "Shut down", danger: true, fn: shutDown},
        ]);
      });
    });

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
        // Always shows: a tap is a hover and then a click, so closing on
        // the click would close what the same tap opened.
        showTip(i);
        return;
      }
      const sw = e.target.closest && e.target.closest("[data-theme-switch]");
      if (sw) {
        switchTheme();
      }
    }, true);
    document.addEventListener("mouseover", (e) => {
      const el = e.target.closest && e.target.closest("[data-tooltip]");
      if (el && el !== tipFor) {
        showTip(el);
      } else if (!el && tipFor) {
        hideTip();
      }
    });
    // Off the edge of the window there is nothing new to point at.
    document.documentElement.addEventListener("mouseleave", hideTip);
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
    menu: (trigger, items, opts) => openMenu(trigger, items, opts),
    closeMenu,
    panelItem: (item) => own.push(item),
    view: () => current,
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
