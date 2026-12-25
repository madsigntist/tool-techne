/**
 * The page half of a panel's feedback: toasts, inline notifications and
 * the banner that says the panel is running old code.
 *
 * TOOL-KIT MODULE "panel-feedback". The source is tool-techne/kit/. Never
 * edit a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync --all`. The standard check fails
 * a tool whose copy differs from the source.
 *
 * Load it with <script src="/feedback.js"></script>; panelSelf() in
 * panel-core.mjs serves it, and answers /api/code and /api/restart.
 *
 * window.PanelFeedback:
 *   toast(text, action?)  Something that finished in the background.
 *                         Closes after 5 seconds; with an action
 *                         ({label, fn}, e.g. Undo) it stays until used or
 *                         closed. Never for an error that needs action.
 *   notify(where, {kind, title, text?, details?})
 *                         The result of what the person just did, shown
 *                         in the section they did it in (the closest
 *                         [data-notice-host], else <section>, else the
 *                         form or dialog it is in, else <main>; null
 *                         logs it and shows nothing). kind is
 *                         error, success, info or warning. Replaces that
 *                         section's last one; stays until closed. Raw
 *                         output goes behind Details.
 *   clearNotices(where)   Removes that section's notification.
 *   shape(kind)           A status shape span: ok, run, warn, error, todo.
 *   onLog(fn)             Every message also goes to fn(text), so one that
 *                         disappears can be found again in the output.
 *   restart()             Restarts the panel on the code on disk and
 *                         reloads the page; the panel menu's Restart panel.
 *
 * The banner starts on its own: it asks /api/code every 5 seconds. A check
 * that answers with an error shows it too: a panel that cannot say whether
 * its code is current is treated as old.
 *
 * Colors come only from the panel's tokens: --background-inverse,
 * --text-inverse, --notification-background-{error,success,info,warning},
 * --status-{red,green,blue,yellow,gray}, --status-yellow-outline,
 * --layer-02, --text-primary, --text-secondary, --link-primary, --shadow.
 */
(function () {
  "use strict";

  const CSS = `
.fb-shape {
  display: inline-block;
  flex-shrink: 0;
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
  background: var(--status-gray);
}
.fb-shape--ok { background: var(--status-green); }
.fb-shape--run { border-radius: 0; background: var(--status-blue); }
.fb-shape--warn {
  width: 0;
  height: 0;
  border-left: 0.4375rem solid transparent;
  border-right: 0.4375rem solid transparent;
  border-bottom: 0.75rem solid var(--status-yellow-outline);
  border-radius: 0;
  background: none;
}
.fb-shape--error {
  border-radius: 0;
  background: var(--status-red);
  transform: rotate(45deg) scale(0.85);
}
.fb-shape--todo {
  border: 1px solid var(--status-gray);
  background: none;
}
.fb-notices:empty { display: none; }
.fb-notices { margin: 0 0 var(--spacing-05); }
.fb-notif {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--spacing-03) var(--spacing-05);
  padding: var(--spacing-04) var(--spacing-03) var(--spacing-04)
    var(--spacing-05);
  border: 1px solid var(--status-gray);
  border-radius: var(--radius);
  background: var(--layer-02);
  color: var(--text-primary);
}
.fb-notif--error {
  border-color: var(--status-red);
  background: var(--notification-background-error);
}
.fb-notif--success {
  border-color: var(--status-green);
  background: var(--notification-background-success);
}
.fb-notif--info {
  border-color: var(--status-blue);
  background: var(--notification-background-info);
}
.fb-notif--warning {
  border-color: var(--status-yellow-outline);
  background: var(--notification-background-warning);
}
.fb-notif__text {
  flex: 1 1 16rem;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
.fb-notif__title {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-03);
  margin-right: var(--spacing-02);
  font-weight: 600;
}
.fb-notif__body { white-space: pre-line; }
.fb-notif__details {
  flex-basis: 100%;
  color: var(--text-secondary);
}
.fb-notif__details summary {
  cursor: pointer;
  color: var(--link-primary);
}
.fb-notif__details pre {
  max-height: 16rem;
  margin: var(--spacing-03) 0 0;
  overflow: auto;
  font-family: var(--mono, monospace);
  font-size: 0.75rem;
  line-height: 1rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.fb-close {
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
}
.fb-close:focus-visible,
.fb-btn:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.fb-btn {
  flex-shrink: 0;
  min-height: 2rem;
  padding: 0 var(--spacing-04);
  border: 1px solid currentColor;
  border-radius: var(--radius);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.fb-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.fb-banner {
  position: sticky;
  top: 0;
  z-index: 950;
  padding: var(--spacing-03) var(--spacing-05);
}
.fb-banner[hidden], .fb-toast[hidden], .fb-btn[hidden] { display: none; }
.fb-toast {
  position: fixed;
  top: var(--spacing-05);
  right: var(--spacing-05);
  z-index: 960;
  display: flex;
  align-items: flex-start;
  gap: var(--spacing-03);
  width: min(24rem, calc(100vw - 2rem));
  padding: var(--spacing-04) var(--spacing-03) var(--spacing-04)
    var(--spacing-05);
  border-radius: var(--radius);
  background: var(--background-inverse);
  color: var(--text-inverse);
  box-shadow: 0 2px 6px var(--shadow);
}
.fb-toast__text {
  flex: 1;
  min-width: 0;
  margin: var(--spacing-02) 0 0;
  overflow-wrap: anywhere;
}
`;

  const KINDS = ["error", "success", "info", "warning"];
  const SHAPE = { error: "error", success: "ok", info: "run", warning: "warn" };
  const logs = [];
  let toastTimer = 0;
  let toastBox = null;
  let banner = null;

  /**
   * @param {string} tag Element name.
   * @param {string=} cls Class names.
   * @param {string=} text Text content.
   * @return {!HTMLElement}
   */
  function el(tag, cls = "", text = "") {
    const e = document.createElement(tag);
    if (cls) {
      e.className = cls;
    }
    if (text) {
      e.textContent = text;
    }
    return e;
  }

  /**
   * @param {string} text Sent to every onLog listener.
   * @return {void}
   */
  function log(text) {
    logs.forEach((fn) => fn(text));
  }

  /**
   * @param {string} kind ok, run, warn, error or todo.
   * @return {!HTMLElement} A decorative status shape.
   */
  function shape(kind) {
    const s = el("span", `fb-shape fb-shape--${kind}`);
    s.setAttribute("aria-hidden", "true");
    return s;
  }

  /**
   * @param {function(): void} onClose Runs when it is pressed.
   * @return {!HTMLButtonElement} A close button.
   */
  function closeButton(onClose) {
    const b = el("button", "fb-close", "×");
    b.type = "button";
    b.setAttribute("aria-label", "Close notification");
    b.title = "Close";
    b.addEventListener("click", onClose);
    return b;
  }

  /**
   * Builds one notification.
   * @param {{kind: string, title: string, text?: string,
   *     details?: string}} n The message.
   * @return {!HTMLElement}
   */
  function notification({ kind, title, text = "", details = "" }) {
    const k = KINDS.includes(kind) ? kind : "info";
    const box = el("div", `fb-notif fb-notif--${k}`);
    box.setAttribute("role", k === "error" ? "alert" : "status");
    const p = el("p", "fb-notif__text");
    const t = el("span", "fb-notif__title");
    t.append(shape(SHAPE[k]), document.createTextNode(title));
    p.append(t);
    if (text) {
      p.append(el("span", "fb-notif__body", text));
    }
    box.append(p);
    if (details) {
      const det = el("details", "fb-notif__details");
      det.append(el("summary", "", "Details"), el("pre", "", details));
      box.append(det);
    }
    return box;
  }

  /**
   * @param {?Element} where Anything inside the section.
   * @return {?HTMLElement} The section's notices box, made if missing.
   */
  function noticesOf(where) {
    let host = where && where.closest
      ? where.closest("[data-notice-host], section")
      : null;
    // A section around an open dialog is behind it, where nobody can read.
    const dialog = where && where.closest && where.closest("dialog[open]");
    if (where && where.closest && (!host || (dialog && !dialog.contains(host)))) {
      host = where.closest("form, dialog, main");
    }
    if (!host) {
      return null;
    }
    const found = [...host.children].find((c) =>
      c.classList.contains("fb-notices"));
    if (found) {
      return found;
    }
    const box = el("div", "fb-notices");
    box.setAttribute("aria-live", "polite");
    const head = [...host.children].find((c) => /^H[1-6]$/.test(c.tagName)
      || c.querySelector(":scope > h1, :scope > h2, :scope > h3"));
    if (head) {
      head.after(box);
    } else {
      host.prepend(box);
    }
    return box;
  }

  /**
   * Shows the result of what the person just did, where they did it.
   * @param {?Element} where The section, or anything inside it.
   * @param {{kind: string, title: string, text?: string,
   *     details?: string}} n The message. kind is error, success, info
   *     or warning.
   * @return {void}
   */
  function notify(where, n) {
    log(`${n.title}. ${n.text || ""}`.trim());
    const box = noticesOf(where);
    if (!where) {
      return; // Asked for the log only.
    }
    if (!box) {
      // Said somewhere rather than nowhere (register 2.16).
      console.error("notify: nowhere to show it. Pass an element that is on the page.", n);
      toast(`${n.title}. ${n.text || ""}`.trim());
      return;
    }
    const item = notification(n);
    const p = item.querySelector(".fb-notif__text");
    p.after(closeButton(() => item.remove()));
    box.replaceChildren(item);
  }

  /**
   * @param {?Element} where The section, or anything inside it.
   * @return {void}
   */
  function clearNotices(where) {
    const box = noticesOf(where);
    if (box) {
      box.replaceChildren();
    }
  }

  /**
   * Shows a toast for something that finished. It closes after 5 seconds;
   * with an action it stays until used or closed.
   * @param {string} text The message.
   * @param {?{label: string, fn: function(): void}=} action One action.
   * @return {void}
   */
  function toast(text, action = null) {
    if (!toastBox) {
      toastBox = el("div", "fb-toast");
      toastBox.setAttribute("role", "status");
      toastBox.append(el("p", "fb-toast__text"), el("button", "fb-btn"),
        closeButton(() => {
          toastBox.hidden = true;
        }));
      document.body.append(toastBox);
    }
    const [p, act] = toastBox.children;
    p.textContent = text;
    act.type = "button";
    act.hidden = !action;
    act.textContent = action ? action.label : "";
    act.onclick = action
      ? () => {
        toastBox.hidden = true;
        action.fn();
      }
      : null;
    toastBox.hidden = false;
    log(text);
    clearTimeout(toastTimer);
    if (!action) {
      toastTimer = setTimeout(() => {
        toastBox.hidden = true;
      }, 5000);
    }
  }

  /**
   * @param {string} text The banner's body.
   * @return {void}
   */
  function showBanner(text) {
    if (!banner) {
      banner = el("div", "fb-banner");
      const n = notification({
        kind: "warning",
        title: "The panel is running old code",
        text: " ",
      });
      n.setAttribute("role", "alert");
      const btn = el("button", "fb-btn", "Restart panel");
      btn.type = "button";
      btn.title = "Start a fresh copy of the panel on the code on disk, "
        + "then reload this page. Refused while a job runs.";
      btn.addEventListener("click", () => restart(btn));
      n.append(btn);
      banner.append(n);
      document.body.prepend(banner);
    }
    banner.querySelector(".fb-notif__body").textContent = ` ${text}`;
    banner.hidden = false;
  }

  /**
   * @param {!Array<string>} changed Files changed since the panel started.
   * @return {string} The banner's body.
   */
  function changedText(changed) {
    const more = changed.length > 3 ? ` and ${changed.length - 3} more` : "";
    return `Changed since it started: ${changed.slice(0, 3).join(", ")}`
      + `${more}. What it shows may be out of date.`;
  }

  /**
   * Shows or hides the banner from /api/code.
   * @return {!Promise<void>}
   */
  async function pollCode() {
    try {
      const res = await fetch("/api/code");
      // A panel that answers but cannot say is old or broken: say so, and
      // offer the restart (register 2.8). Only a dropped connection, a
      // panel stopping or restarting, stays silent.
      if (!res.ok) {
        showBanner(`It could not check its own code (HTTP ${res.status}). `
          + "Restart it to be sure what it shows is current.");
        return;
      }
      const { changed } = await res.json();
      if (changed.length) {
        showBanner(changedText(changed));
      } else if (banner) {
        banner.hidden = true;
      }
    } catch {
      // The panel is stopping or restarting; the next poll tries again.
    }
  }

  /**
   * Starts a fresh copy of the panel, then reloads once it answers. The
   * panel menu (kit panel-ui) calls it too, with no button.
   * @param {?HTMLButtonElement=} btn The button, disabled meanwhile.
   * @return {!Promise<void>}
   */
  async function restart(btn = null) {
    const busy = (on) => {
      if (btn) {
        btn.disabled = on;
      }
    };
    busy(true);
    try {
      const res = await fetch("/api/restart", { method: "POST" });
      if (!res.ok) {
        const body = await res.json();
        showBanner(body.error || "The panel refused to restart.");
        busy(false);
        return;
      }
    } catch {
      // The old copy closed the connection as it stopped.
    }
    showBanner("Restarting. The page reloads when it is back.");
    log("Restarting the panel on the code on disk.");
    const until = Date.now() + 15000;
    const wait = async () => {
      try {
        const res = await fetch("/api/code");
        const { changed } = await res.json();
        if (!changed.length) {
          location.reload();
          return;
        }
      } catch {
        // Not up yet.
      }
      if (Date.now() < until) {
        setTimeout(wait, 500);
      } else {
        showBanner("The panel did not come back. Start it again from "
          + "Claude Code or the terminal.");
        busy(false);
      }
    };
    setTimeout(wait, 800);
  }

  /** @return {void} */
  function start() {
    const style = el("style");
    style.textContent = CSS;
    document.head.append(style);
    pollCode();
    setInterval(pollCode, 5000);
  }

  window.PanelFeedback = {
    toast,
    notify,
    clearNotices,
    shape,
    restart,
    onLog: (fn) => logs.push(fn),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
