/**
 * The panel's own gate: the UI standard's review checklist, where a
 * browser can count it. Starts a private copy of the panel on a free
 * port, loads each page in headless Chromium with everything that folds
 * opened, in light and dark, and fails on:
 *
 *   - sideways scroll at any of 9 widths, 320 to 1920 (checklist 9)
 *   - a script error on the page
 *   - more than one primary button on screen (checklist 1)
 *   - a group of more than three peer buttons (checklist 2)
 *   - text cut short with an ellipsis and no tooltip, or a select that
 *     cuts its chosen text (checklist 11)
 *   - a form field stretched taller than its label and control
 *   - an image that drew nothing
 *   - a tooltip in a dialog that is drawn behind it, or one on an "i"
 *     that does not open under the pointer and close when it leaves
 *
 * TOOL-KIT MODULE "check-panel". The source is tool-techne/kit/. Never
 * edit a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync --all`. The standard check fails
 * a tool whose copy differs from the source. scripts/check.mjs runs it.
 *
 * Why a browser: reasoning about overflow from the CSS is unreliable, and
 * loading the HTML from disk shows a panel with no data, so its lists
 * never draw. Panels scrolled sideways from tooltips, long labels and
 * folded output for as long as nothing measured them, and the same
 * button and layout rules were broken again in tool after tool.
 *
 * Read-only: it only loads pages and opens folds. No button that runs a
 * job is pressed. Every request to another host is refused (an outside
 * image gets a 1x1 picture), so a slow website cannot time it out.
 *
 * tool.json "panelCheck", every key optional:
 *   pages    paths to load, default ["/"]. Add one per view the panel
 *            shows on its own address, e.g. "/?view=ads".
 *   open     a selector clicked until none is left, for folds that are
 *            not <details> (every <details> is opened anyway), e.g.
 *            ".card__toggle[aria-expanded=\"false\"]"
 *   field    the selector of a form field, default ".field"
 *   env      extra environment for the private copy; "{tmp}" in a value
 *            becomes a fresh empty folder, removed after
 *   ready    the address polled until the panel answers, default the
 *            first page
 *   pagesFrom  more pages from the panel's own data, one per record:
 *            {"url": "/api/clients", "pick": "clients.*.name",
 *             "page": "/?client={}"} loads the url, takes each value at
 *            pick (dots, with * for every item of a list) and adds page
 *            with {} replaced by it, URL-encoded
 *   watch    files beyond gui/ and the modules' views the panel draws
 *            from, for --changed
 *
 * Exempt from the button rules: dialogs and notifications (they may have
 * their own primary), and groups that are not peer actions: nav,
 * [role=tablist], [role=menu], [role=menubar], [role=radiogroup],
 * [role=toolbar] (a table toolbar holds up to five), or any element
 * marked data-check-exempt="reason".
 *
 * Usage:
 *   node scripts/check-panel.mjs            every page
 *   node scripts/check-panel.mjs --changed  only when gui/, a module's view,
 *                                           a watch file or tool.json
 *                                           changed since the last pass, or a page is new (what
 *                                           scripts/check.mjs runs)
 *
 * Exits 1 on any finding, or when Playwright is not installed.
 */
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTHS = [320, 360, 375, 390, 414, 768, 1024, 1280, 1920];
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tool.json'), 'utf8'));
const cfg = manifest.panelCheck || {};
const PAGES = Array.isArray(cfg.pages) && cfg.pages.length ? cfg.pages : ['/'];
const FIELD = cfg.field || '.field';
const STAMP = path.join(ROOT, 'gui', '.last-panel-check');

/**
 * With --changed: the pages the last full check passed, when no panel code
 * changed since. A new page (a record added to pagesFrom) still runs.
 * @return {?Array<string>} The pages proven, or null to check everything.
 */
function provenPages() {
  if (!process.argv.includes('--changed')) return null;
  let lines;
  let proven;
  try {
    lines = fs.readFileSync(STAMP, 'utf8').trim().split('\n');
    proven = fs.statSync(STAMP).mtimeMs;
  } catch {
    return null;
  }
  if (lines[0] !== 'PASS') return null;
  // A toolkit's views are drawn in the panel too (register 2.17).
  const modules = path.join(ROOT, 'modules');
  const views = !fs.existsSync(modules) ? [] : fs.readdirSync(modules, {withFileTypes: true})
    .filter((d) => d.isDirectory())
    .flatMap((d) => fs.readdirSync(path.join(modules, d.name))
      .filter((f) => /^view\.(html|css|js|mjs)$/.test(f)).map((f) => path.join('modules', d.name, f)));
  const watched = [
    ...views,
    ...fs.readdirSync(path.join(ROOT, 'gui')).filter((f) => /\.(html|css|js|mjs)$/.test(f)).map((f) => path.join('gui', f)),
    ...(Array.isArray(cfg.watch) ? cfg.watch : []),
    'tool.json',
  ].filter((f) => fs.existsSync(path.join(ROOT, f)));
  const newest = Math.max(0, ...watched.map((f) => fs.statSync(path.join(ROOT, f)).mtimeMs));
  return newest <= proven ? lines.slice(1) : null;
}
const PROVEN = provenPages();

/** A 1x1 transparent PNG, the answer to every outside image. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** @return {!Object} Playwright's chromium, or exits saying how to get it. */
function chromium() {
  const req = createRequire(path.join(ROOT, 'package.json'));
  for (const name of ['playwright', '@playwright/test']) {
    try {
      return req(name).chromium;
    } catch {
      /* try the next */
    }
  }
  console.log('FAIL  Playwright is not installed, so the panel cannot be checked.\n' +
    '      From this folder run:\n\n' +
    '        npm install --save-dev playwright\n' +
    '        npx playwright install chromium\n');
  process.exit(1);
}

/** @return {!Promise<number>} A port nothing is listening on. */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const {port} = s.address();
      s.close(() => resolve(port));
    });
  });
}

/**
 * Waits for the panel to answer.
 * @param {string} url The address to poll.
 * @return {!Promise<void>}
 */
async function ready(url) {
  for (let i = 0; i < 75; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('the panel did not start within 15 seconds (gui/panel-check.log says why)');
}

/**
 * The pages panelCheck.pagesFrom adds, from the panel's own data.
 * @return {!Promise<!Array<string>>} Paths.
 */
async function morePages() {
  const from = cfg.pagesFrom;
  if (!from || !from.url || !from.page) return [];
  const data = await (await fetch(`${base}${from.url}`)).json();
  let values = [data];
  for (const key of String(from.pick || '').split('.').filter(Boolean)) {
    values = values.flatMap((v) => (key === '*' ? (Array.isArray(v) ? v : []) : v == null ? [] : [v[key]]));
  }
  return values.filter((v) => v != null && v !== '')
    .map((v) => from.page.replaceAll('{}', encodeURIComponent(String(v))));
}

/**
 * Sideways scroll and stretched fields, at every width.
 * @param {!Object} page A loaded page.
 * @param {string} what What it shows, for the report.
 * @return {!Promise<!Array<string>>} Findings.
 */
async function widths(page, what) {
  const fails = [];
  for (const w of WIDTHS) {
    await page.setViewportSize({width: w, height: 900});
    await page.waitForTimeout(150);
    const r = await page.evaluate((field) => {
      const d = document.documentElement;
      const over = d.scrollWidth - d.clientWidth;
      let el = '';
      if (over > 0) {
        // The element whose right edge is the page's scroll width: the one
        // that widens it. Fixed elements cannot, and are skipped.
        const at = [...document.querySelectorAll('body *')].filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 0 && Math.abs(b.right + window.scrollX - d.scrollWidth) <= 1 &&
            getComputedStyle(e).position !== 'fixed';
        });
        const e = at[at.length - 1];
        el = e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${[...e.classList].map((c) => `.${c}`).join('')}` : '?';
      }
      // A field taller than its label and control: a row-layout flex basis
      // read as a height in a column.
      const tall = [...document.querySelectorAll(field)].flatMap((f) => {
        const b = f.getBoundingClientRect();
        const kids = [...f.children].map((k) => k.getBoundingClientRect()).filter((k) => k.height > 0);
        if (!b.height || !kids.length) return [];
        const extra = Math.round(b.bottom - Math.max(...kids.map((k) => k.bottom)));
        const label = f.querySelector('label');
        return extra > 8 ? [`"${label ? label.textContent.trim().slice(0, 40) : f.className}" has ${extra}px of empty space`] : [];
      });
      return {over, el, tall};
    }, FIELD);
    if (r.over > 0) fails.push(`${what} at ${w}px: scrolls ${r.over}px sideways (widened by ${r.el})`);
    for (const t of r.tall) fails.push(`${what} at ${w}px: field ${t}`);
  }
  return fails;
}

/**
 * The checklist's button and truncation lines, at one width.
 * @param {!Object} page A loaded page.
 * @param {string} what What it shows, for the report.
 * @return {!Promise<!Array<string>>} Findings.
 */
async function layout(page, what) {
  const r = await page.evaluate(() => {
    const EXEMPT = 'dialog, [role=dialog], [role=alertdialog], [data-check-exempt], .fb-toast, .fb-notices, .fb-banner';
    const GROUPS = 'nav, [role=tablist], [role=menu], [role=menubar], [role=radiogroup], [role=toolbar], [data-check-exempt]';
    const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const label = (e) => (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 40);
    const name = (e) => e.id || e.getAttribute('aria-label') || e.className.toString().split(' ')[0] || e.tagName.toLowerCase();
    const isBtn = (e) => e.matches('button, a.btn, [role=button]') && !e.matches('[role=tab], [role=menuitem], [role=radio]');

    const primaries = [...document.querySelectorAll('.btn--primary, .btn--danger-primary')]
      .filter((b) => shown(b) && !b.closest(EXEMPT)).map(label);

    // Peer buttons in one group: the buttons that are children of one
    // parent. A row that wraps still reads as one group.
    const parents = new Set([...document.querySelectorAll('button, a.btn, [role=button]')]
      .filter((b) => shown(b) && isBtn(b) && !b.closest(EXEMPT)).map((b) => b.parentElement));
    const rows = [...parents].filter((p) => p && !p.closest(GROUPS)).flatMap((p) => {
      const kids = [...p.children].filter((k) => shown(k) && isBtn(k));
      return kids.length > 3 ? [`${name(p)}: ${kids.map(label).join(', ')}`] : [];
    });

    // Text cut short with nothing to read it in.
    const tipOf = (e) => e.closest('[data-tooltip], [title]');
    const cut = [...document.querySelectorAll('body *')].filter((e) => {
      if (!shown(e) || e.closest(EXEMPT) || !e.firstChild) return false;
      const cs = getComputedStyle(e);
      return cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !tipOf(e);
    }).map((e) => `${name(e)} ("${e.textContent.trim().slice(0, 40)}")`);
    const ctx2d = document.createElement('canvas').getContext('2d');
    const cutSelects = [...document.querySelectorAll('select')]
      .filter((s) => shown(s) && s.selectedIndex >= 0 && !tipOf(s)).filter((s) => {
        const cs = getComputedStyle(s);
        ctx2d.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        // The arrow sits in the right padding, so the text has the rest.
        const room = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return ctx2d.measureText(s.options[s.selectedIndex].text).width > room + 1;
      }).map((s) => `${name(s)} ("${s.options[s.selectedIndex].text.slice(0, 40)}")`);

    const broken = [...document.images]
      .filter((i) => shown(i) && i.getAttribute('src') && i.complete && i.naturalWidth === 0)
      .map((i) => i.getAttribute('src').slice(0, 80));
    const panelMenu = Boolean(document.querySelector('[data-pu-panel-menu], [data-panel-menu]'));
    return {primaries, rows, cut, cutSelects, broken, panelMenu};
  });
  const fails = [];
  if (r.primaries.length > 1) {
    fails.push(`${what}: ${r.primaries.length} primary buttons (${r.primaries.join(', ')}); the standard allows one per screen`);
  }
  for (const row of r.rows) fails.push(`${what}: more than three peer buttons in one group (${row}); put the rest in a menu`);
  for (const c of r.cut) fails.push(`${what}: ${c} is cut short with no tooltip; let it wrap, or give it the full text as data-tooltip`);
  for (const s of r.cutSelects) fails.push(`${what}: select ${s} cuts its chosen text; widen it or give it data-tooltip`);
  if (!r.panelMenu) {
    fails.push(`${what}: no panel menu; add <button class="btn" type="button" data-pu-panel-menu></button> at the far right of the header (Theme, Restart panel, Shut down)`);
  }
  for (const src of r.broken) fails.push(`${what}: an image drew nothing (${src}); show an empty state instead`);
  return fails;
}

/**
 * Opens every fold: each <details>, and whatever panelCheck.open selects,
 * clicked until none is left (each click can redraw).
 * @param {!Object} page A loaded page.
 * @return {!Promise<void>}
 */
async function openAll(page) {
  if (cfg.open) {
    for (let i = 0; i < 200; i++) {
      const t = await page.$(cfg.open);
      if (!t || !(await t.isVisible())) break;
      await t.click();
    }
  }
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => {
    d.open = true;
  }));
  await page.waitForTimeout(300);
}

/**
 * Points at the first "i" in each dialog with a real mouse move, then
 * moves off it: the tooltip must open, then close.
 * @param {!Object} page A loaded page.
 * @param {string} what The page, for the message.
 * @return {!Promise<!Array<string>>} What is wrong.
 */
async function infoTips(page, what) {
  const out = [];
  const isOn = () => page.evaluate(() => Boolean(document.querySelector('.pu-tip--on')));
  for (const d of await page.$$('dialog:not([open])')) {
    await d.evaluate((el) => el.showModal());
    const info = await d.$('.pu-info');
    if (info && await info.isVisible()) {
      const name = `${what}: the "i" tooltip in dialog #${await d.getAttribute('id')}`;
      await info.scrollIntoViewIfNeeded();
      // Scrolling hides a tooltip, so let it settle first.
      await page.waitForTimeout(300);
      await info.hover();
      if (!await isOn()) out.push(`${name} does not open when pointed at`);
      const box = await d.boundingBox();
      await page.mouse.move(box.x + 3, box.y + 3);
      if (await isOn()) out.push(`${name} stays open after the pointer leaves`);
    }
    await d.evaluate((el) => el.close());
  }
  return out;
}

/**
 * Shows the first tooltip in each dialog and compares the screen with and
 * without it: a tooltip drawn behind the dialog changes nothing. Measured
 * in pixels because the page reports a covered tooltip as visible. Runs
 * last on a page: it leaves the dialogs' contents hidden.
 * @param {!Object} page A loaded page.
 * @param {string} what The page, for the message.
 * @return {!Promise<!Array<string>>} What is wrong.
 */
async function dialogTips(page, what) {
  const out = [];
  for (const d of await page.$$('dialog:not([open])')) {
    const clip = await d.evaluate(async (el) => {
      if (!window.PanelUI || !window.PanelUI.tip) return null;
      el.showModal();
      const from = [...el.querySelectorAll('[data-tooltip]')].find((e) => e.getClientRects().length);
      if (!from) return null;
      from.scrollIntoView({block: 'center'});
      // Text is smoothed differently over a tooltip, even a covered one, so
      // the contents are hidden. That moves focus, and scrolling and moving
      // focus both hide a tooltip: let them settle first.
      for (const child of el.children) child.style.visibility = 'hidden';
      await new Promise((done) => setTimeout(done, 300));
      window.PanelUI.tip(from);
      // Moved onto the dialog, and measured only there: past its edge or
      // rounded corner a covered tooltip still shows, dimmed, through the
      // backdrop.
      const box = el.getBoundingClientRect();
      const tip = document.getElementById('pu-tip');
      tip.style.transform = `translate(${box.x}px, ${box.y}px)`;
      const r = tip.getBoundingClientRect();
      return {
        x: box.x + 8,
        y: box.y + 8,
        width: Math.min(r.width, box.width) - 16,
        height: Math.min(r.height, box.height) - 16,
      };
    });
    if (clip) {
      const shot = () => page.screenshot({clip, animations: 'disabled'});
      const on = clip.width > 0 && clip.height > 0 ? await shot() : null;
      await page.evaluate(() => window.PanelUI.hideTip());
      if (!on || on.equals(await shot())) {
        out.push(`${what}: a tooltip in dialog #${await d.getAttribute('id')} is drawn behind it or not at all`);
      }
    }
    await d.evaluate((el) => el.close());
  }
  return out;
}

const tmps = [];
const env = {...process.env, PANEL_CHECK: '1'};
for (const [k, v] of Object.entries(cfg.env || {})) {
  let val = String(v);
  if (val.includes('{tmp}')) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-check-'));
    tmps.push(dir);
    val = val.replaceAll('{tmp}', dir);
  }
  env[k] = val;
}
const browserType = chromium();
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
if (manifest.portEnv) env[manifest.portEnv] = String(port);
else env.PORT = String(port);
const logFd = fs.openSync(path.join(ROOT, 'gui', 'panel-check.log'), 'w');
const server = spawn(process.execPath, ['gui/server.mjs', '--no-open'], {
  cwd: ROOT,
  env,
  stdio: ['ignore', logFd, logFd],
  windowsHide: true,
});
fs.closeSync(logFd);

const fails = [];
let browser;
let loads = 0;
let pages = [];
let skipped = false;
try {
  await ready(`${base}${cfg.ready || PAGES[0]}`);
  pages = [...PAGES, ...await morePages()];
  if (PROVEN && pages.every((p) => PROVEN.includes(p))) {
    skipped = true;
  } else {
    browser = await browserType.launch();
  }
  for (const scheme of skipped ? [] : ['light', 'dark']) {
    for (const p of pages) {
      const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, colorScheme: scheme});
      await ctx.route((url) => url.hostname !== '127.0.0.1', (route) => (route.request().resourceType() === 'image'
        ? route.fulfill({status: 200, contentType: 'image/png', body: PIXEL})
        : route.abort()));
      const page = await ctx.newPage();
      const what = `${p} (${scheme})`;
      page.on('pageerror', (e) => fails.push(`${what}: script error: ${e.message}`));
      await page.goto(`${base}${p}`, {waitUntil: 'networkidle'});
      await page.waitForTimeout(500);
      await openAll(page);
      fails.push(...await layout(page, what));
      fails.push(...await widths(page, what));
      fails.push(...await infoTips(page, what));
      fails.push(...await dialogTips(page, what));
      loads += 1;
      await ctx.close();
    }
  }
} catch (e) {
  fails.push(`could not run: ${e.message}`);
} finally {
  if (browser) await browser.close();
  server.kill();
  for (const d of tmps) fs.rmSync(d, {recursive: true, force: true});
}

// process.exitCode, never process.exit(), after a fetch(): on Windows,
// Node can abort while fetch's sockets close.
if (skipped && !fails.length) {
  console.log(`PASS  the panel and its ${pages.length} page(s) are unchanged since the last full check, not re-run`);
} else if (fails.length) {
  fs.writeFileSync(STAMP, `${['FAIL', ...pages].join('\n')}\n`);
  console.log(`FAIL  the panel breaks the UI standard (${fails.length}):\n${[...new Set(fails)].map((f) => `  ${f}`).join('\n')}`);
  process.exitCode = 1;
} else {
  fs.writeFileSync(STAMP, `${['PASS', ...pages].join('\n')}\n`);
  console.log(`PASS  ${loads} page loads, light and dark, ${WIDTHS.length} widths each: no sideways scroll, ` +
    'no script error, one primary at most, no group over three, nothing cut short');
}
