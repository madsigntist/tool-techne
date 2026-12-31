/**
 * "Report a problem" in the panel menu: shows a report, takes a sentence
 * from the person, and saves it as a file they send themselves.
 *
 * TOOL-KIT MODULE "problem-report". The source is tool-techne/kit/. Never
 * edit a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync <tool>`. The standard check fails
 * a tool whose copy differs from the source.
 *
 * The page's half of kit module "problem-log", which keeps the log, writes
 * the report's text and takes private things out of it. Load it after
 * feedback.js. kit panel-ui adds the menu item when this file is loaded.
 *
 * It also tells the log about errors on this page, and about each message
 * the page showed, so a report says what the person saw.
 *
 * The file is a download the browser makes, so the panel writes nothing
 * outside its own folder, and nothing is sent. When the panel has a reports
 * folder (createProblemLog's saveTo) the file goes there instead, and the
 * dialog names it: a shared folder is how the report reaches someone.
 */
(function () {
  "use strict";

  /** Errors told to the log per page load: one in a loop is one problem. */
  const MOST = 20;
  /** The width matches the panel's own wide dialogs. */
  const CSS = `
.pr-dialog { width: min(48rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem);
  padding: 0; border: 0; border-radius: var(--radius); background: var(--layer-01);
  color: var(--text-primary); }
.pr-dialog[open] { display: flex; flex-direction: column; }
.pr-dialog::backdrop { background: var(--overlay); }
.pr-body { display: flex; flex-direction: column; gap: var(--spacing-05);
  padding: var(--spacing-05); overflow: auto; }
.pr-body h2, .pr-body p { margin: 0; }
.pr-body h2 { font-size: 1.25rem; font-weight: 400; line-height: 1.75rem; }
.pr-body p { color: var(--text-secondary); font-size: 0.875rem; line-height: 1.25rem; }
.pr-field { display: flex; flex-direction: column; gap: var(--spacing-03); }
.pr-field label { color: var(--text-secondary); font-size: 0.75rem; line-height: 1rem; }
.pr-field textarea { box-sizing: border-box; width: 100%; min-height: 5rem;
  padding: var(--spacing-04) var(--spacing-05); border: 0;
  border-bottom: 1px solid var(--border-strong-01); background: var(--background);
  color: var(--text-primary); font: inherit; font-size: 0.875rem; resize: vertical; }
.pr-text { box-sizing: border-box; max-height: 16rem; margin: 0; overflow: auto;
  padding: var(--spacing-05); border: 1px solid var(--border-subtle-01);
  background: var(--background); font-size: 0.75rem; line-height: 1rem;
  white-space: pre-wrap; overflow-wrap: anywhere; }
.pr-field textarea:focus-visible, .pr-text:focus-visible {
  outline: 2px solid var(--focus); outline-offset: -2px; }
.pr-actions { display: grid; grid-template-columns: 1fr 1fr; flex: none; }
.pr-actions .btn { min-height: 4rem; border-radius: 0; justify-content: flex-start; }
`;

  let dialog = null;
  let told = 0;
  /** The report with a place for the person's words, from the panel. */
  let made = null;

  /**
   * @param {string} url Where.
   * @param {!Object} body What.
   * @return {!Promise<!Object>} The answer.
   */
  async function ask(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  /** @return {string} Which view and step the person is on. */
  const here = () => location.pathname + location.search + location.hash;

  /**
   * Tells the log. When the panel has stopped there is nobody to tell.
   * @param {!Object} note kind, message and stack.
   * @return {void}
   */
  function tell(note) {
    if (told < MOST || note.kind === "shown") {
      told += note.kind === "shown" ? 0 : 1;
      ask("/api/problem/note", {
        ...note,
        message: String(note.message).slice(0, 2000),
        stack: String(note.stack || "").slice(0, 4000),
        page: here(),
      }).catch(() => {});
    }
  }

  window.addEventListener("error", (e) => {
    // A picture that did not load is not a script error, and has no message.
    if (e.message) {
      tell({ kind: "error", message: e.message, stack: e.error?.stack || `${e.filename}:${e.lineno}` });
    }
  });
  window.addEventListener("unhandledrejection", (e) => {
    if (e.reason?.name !== "AbortError") {
      tell({ kind: "error", message: e.reason?.message || String(e.reason), stack: e.reason?.stack });
    }
  });
  window.PanelFeedback?.onLog((text) => tell({ kind: "shown", message: text }));

  /**
   * Makes the dialog, once.
   * @return {void}
   */
  function build() {
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.append(style);
    dialog = document.createElement("dialog");
    dialog.className = "pr-dialog";
    dialog.id = "problem-report";
    dialog.setAttribute("aria-labelledby", "pr-h");
    dialog.innerHTML = `
      <div class="pr-body" data-notice-host>
        <h2 id="pr-h">Report a problem</h2>
        <p id="pr-where"></p>
        <div class="pr-field">
          <label for="pr-doing">What were you doing, and what went wrong?</label>
          <textarea id="pr-doing" maxlength="4000"></textarea>
        </div>
        <div class="pr-field">
          <p id="pr-what">What the file holds. Read it first: passwords,
            emails and your user name are taken out, but a customer's name
            can still be in it.</p>
          <pre class="pr-text" id="pr-text" tabindex="0" role="region"
            aria-labelledby="pr-what"></pre>
        </div>
      </div>
      <div class="pr-actions">
        <button class="btn" type="button" id="pr-cancel">Cancel</button>
        <button class="btn btn--primary" type="button" id="pr-save">Save
          file</button>
      </div>`;
    document.body.append(dialog);
    const $ = (id) => document.getElementById(id);
    let timer = 0;
    $("pr-doing").addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => show().catch(() => {}), 250);
    });
    $("pr-cancel").addEventListener("click", () => dialog.close());
    $("pr-save").addEventListener("click", save);
  }

  /**
   * Shows the file as it will be saved, with the person's words in it.
   * @return {!Promise<void>}
   */
  async function show() {
    const doing = document.getElementById("pr-doing").value.trim();
    const { text } = doing ? await ask("/api/problem/clean", { text: doing }) :
      { text: "(nothing written)" };
    document.getElementById("pr-text").textContent =
        made.text.replace("{{doing}}", () => text);
  }

  /**
   * Saves exactly what is shown.
   * @return {!Promise<void>}
   */
  async function save() {
    const btn = document.getElementById("pr-save");
    if (btn.disabled) {
      return;
    }
    btn.disabled = true;
    try {
      await show();
      const text = document.getElementById("pr-text").textContent;
      let missed = "";
      if (made.folder) {
        try {
          await ask("/api/problem/save", { name: made.name, text });
          dialog.close();
          window.PanelFeedback?.toast(`${made.name} saved to ${made.folder}.`);
          return;
        } catch {
          missed = `${made.folder} could not be reached. `;
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      a.download = made.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      dialog.close();
      window.PanelFeedback?.toast(`${missed}${made.name} saved to Downloads. Send it${made.to ? ` to ${made.to}` : " on"}.`);
    } catch (e) {
      failed(e);
    } finally {
      btn.disabled = false;
    }
  }

  /**
   * @param {!Error} e Why there is no report.
   * @return {void}
   */
  function failed(e) {
    window.PanelFeedback?.notify(dialog.querySelector(".pr-body"), {
      kind: "error",
      title: "No report yet",
      text: "The panel is not answering. Start it again, then report the "
        + "problem: what happened is kept.",
      details: e.message,
    });
  }

  /**
   * Opens the dialog on a fresh report.
   * @return {!Promise<void>}
   */
  async function open() {
    if (!dialog) {
      build();
    }
    const save = document.getElementById("pr-save");
    window.PanelFeedback?.clearNotices(dialog.querySelector(".pr-body"));
    document.getElementById("pr-text").textContent = "Making the report";
    save.disabled = true;
    dialog.showModal();
    document.getElementById("pr-doing").focus();
    try {
      made = await ask("/api/problem/report", { page: here() });
      const to = made.to ? `, to ${made.to}` : "";
      document.getElementById("pr-where").textContent = made.folder ?
        `This saves a file to the ${made.folder} folder. Everyone who can open that folder can read it.` :
        `This saves a file to your Downloads folder. Nothing is sent: you send the file yourself${to}.`;
      await show();
      save.disabled = false;
    } catch (e) {
      document.getElementById("pr-text").textContent = "";
      failed(e);
    }
  }

  window.PanelReport = { open };
})();
