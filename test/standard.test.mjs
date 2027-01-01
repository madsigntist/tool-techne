// Positive controls for tool-techne: scaffold real tools into a temp folder,
// prove they pass, then break one thing at a time and prove the right check
// goes red for exactly that reason.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {KIT, NODE_FLOOR, STANDARD, checkAll, checkTool, discover, nextPort, readManifest} from '../scripts/lib/standard.mjs';
import {applyUpgrades} from '../scripts/lib/upgrades.mjs';
import {extractZip} from '../scripts/lib/zip.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEW_TOOL = path.join(HERE, 'scripts', 'new-tool.mjs');

// Every child process runs with an empty home folder and its own git
// identity, as on a stranger's computer. A scaffold that reads anything from
// the author's home folder fails here (register 1.3).
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'techne-home-'));
const GITCONFIG = path.join(HOME, '.gitconfig');
fs.writeFileSync(GITCONFIG, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n');
// NODE_TEST_CONTEXT is set by this test runner for its children. A tool's own
// `node --test` that inherits it reports to this runner and exits 0 even when
// its tests fail, so a check that should go red would pass (register 1.7).
const {NODE_TEST_CONTEXT: _nodeTestContext, ...parentEnv} = process.env;
const ENV = {...parentEnv, HOME, USERPROFILE: HOME, GIT_CONFIG_GLOBAL: GITCONFIG};

/**
 * Makes a temp parent folder for tools.
 * @param {boolean=} git Whether the parent is itself a git repo.
 * @return {string} Its path.
 */
function parentFolder(git = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'techne-'));
  if (git) {
    spawnSync('git', ['init', '-q'], {cwd: root, env: ENV});
    // Windows line endings with a blank line: git check-ignore then calls
    // any `name/` ignored, and the scaffolder skipped its entry (register 1.11).
    fs.writeFileSync(path.join(root, '.gitignore'), '# parent\r\n/node_modules/\r\n\r\n');
  }
  return root;
}

/**
 * Scaffolds a tool with new-tool.mjs.
 * @param {string} root Parent folder.
 * @param {!Array<string>} extra More flags.
 * @return {{status: number, out: string, dir: string}} Result.
 */
function scaffold(root, extra) {
  const r = spawnSync(process.execPath, [NEW_TOOL, '--root', root, ...extra], {encoding: 'utf8', env: ENV});
  const name = extra[extra.indexOf('--name') + 1];
  return {status: r.status, out: r.stdout + r.stderr, dir: path.join(root, name)};
}

/**
 * Runs a script inside a tool.
 * @param {string} dir The tool.
 * @param {string} script Path relative to it.
 * @return {{status: number, out: string}} Result.
 */
function runIn(dir, script, ...args) {
  const r = spawnSync(process.execPath, [script, ...args], {cwd: dir, encoding: 'utf8', env: ENV});
  return {status: r.status, out: r.stdout + r.stderr};
}

const hasFail = (r, re) => r.fails.some((f) => re.test(f));

test('a static page tool meets the standard and passes its own check, outside any repo', () => {
  const root = parentFolder(false);
  const t = scaffold(root, ['--name', 'reading-list', '--profile', 'page', '--purpose', 'Tracks books I want to read.']);
  assert.equal(t.status, 0, t.out);
  const r = checkTool(t.dir);
  assert.deepEqual(r.fails, []);
  assert.deepEqual(r.warns, []);
  assert.equal(r.manifest.stack, 'static');
  assert.equal(r.manifest.port, null);
  assert.ok(fs.existsSync(path.join(t.dir, 'index.html')));
  assert.ok(!fs.existsSync(path.join(t.dir, 'package.json')), 'a static tool has no package.json');
  assert.ok(!fs.existsSync(path.join(root, '.gitignore')), 'no parent .gitignore when the parent is not a repo');
  assert.match(fs.readFileSync(path.join(t.dir, 'AGENTS.md'), 'utf8'), /Tracks books I want to read\./);
  assert.match(fs.readFileSync(path.join(t.dir, 'CLAUDE.md'), 'utf8'), /^@AGENTS\.md$/m);
  const readme = fs.readFileSync(path.join(t.dir, 'README.md'), 'utf8');
  assert.match(readme, /Open `index\.html` in your web browser/, 'a page README says how to open it');
  assert.match(readme, /To use it: a web browser, nothing else/);
  assert.doesNotMatch(readme, /localhost|\{\{|\[How to start/, 'no port, token or placeholder meant for another kind of tool');
  assert.equal(r.manifest.commands.prefix, 'rl', 'initials of reading-list');

  // A one-word name still gets a two-letter code.
  const one = scaffold(root, ['--name', 'plants', '--profile', 'page']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(one.dir, 'tool.json'), 'utf8')).commands.prefix, 'pl');
  const check = runIn(t.dir, 'scripts/check.mjs');
  assert.equal(check.status, 0, check.out);
  assert.match(check.out, /Everything passed/);
  const log = spawnSync('git', ['log', '--oneline'], {cwd: t.dir, encoding: 'utf8'});
  assert.match(log.stdout, /Start Reading List from tool-techne/);
});

test('a node panel tool meets the standard and passes its own check, inside a parent repo', () => {
  const root = parentFolder(true);
  const t = scaffold(root, ['--name', 'demo-panel', '--profile', 'panel', '--prefix', 'dp', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const r = checkTool(t.dir);
  assert.deepEqual(r.fails, []);
  assert.equal(r.manifest.stack, 'node');
  assert.equal(r.manifest.port, 4900);
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\/demo-panel\/$/m);
  // A same-named folder deeper in the parent (a feature plan) stays tracked.
  const plan = spawnSync('git', ['check-ignore', '-q', 'feature-work/demo-panel/plan.md'], {cwd: root, env: ENV});
  assert.equal(plan.status, 1, 'feature-work/demo-panel/ must not be ignored');
  assert.ok(fs.existsSync(path.join(t.dir, '.claude', 'commands', 'dp-panel.md')), 'command installed in the tool');
  // The panel command must exist and open the browser (register 2.11).
  const command = path.join(t.dir, 'commands', 'dp-panel.md');
  const commandText = fs.readFileSync(command, 'utf8');
  fs.writeFileSync(command, commandText.replace('Start-Process http://localhost:4900', ''));
  assert.ok(hasFail(checkTool(t.dir), /dp-panel\.md does not open the panel in the browser/));
  fs.rmSync(command);
  assert.ok(hasFail(checkTool(t.dir), /a panel needs commands\/dp-panel\.md/));
  fs.writeFileSync(command, commandText);
  assert.deepEqual(checkTool(t.dir).fails, []);
  const check = spawnSync('npm run check', {cwd: t.dir, encoding: 'utf8', env: ENV, shell: true});
  assert.equal(check.status, 0, check.stdout + check.stderr);

  // The UI gate's positive control, in a real browser: each break of the
  // standard put into the template fails it, and the clean page passed.
  const page = path.join(t.dir, 'gui', 'index.html');
  const clean = fs.readFileSync(page, 'utf8');
  const btn = (n, cls = 'btn') => Array.from({length: n}, (_, i) => `<button class="${cls}" type="button">B${i}</button>`).join('');
  const dialog = '<dialog id="tip-dialog"><label data-tooltip="What goes here">Field <input></label></dialog>\n<!-- RUN -->';
  const ui = path.join(t.dir, 'gui', 'panel-ui.js');
  const uiClean = fs.readFileSync(ui, 'utf8');
  // A tooltip outside the top layer is covered by the dialog (register 2.13).
  const uiOld = uiClean.replace('tip.showPopover();', '').replace('tip.setAttribute("popover", "manual");', '');
  assert.equal(uiClean.length - uiOld.length, 'tip.showPopover();tip.setAttribute("popover", "manual");'.length);
  // An "i" tooltip that ignored the pointer leaving (register 2.14).
  const leaves = '} else if (!el && tipFor) {';
  assert.ok(uiOld.includes(leaves));
  fs.writeFileSync(ui, uiOld.replace(leaves, '} else if (!el && tipFor && !tipFor.matches(".pu-info")) {'));
  fs.writeFileSync(page, clean.replace(' data-pu-panel-menu', '').replace('<!-- RUN -->', [
    '<div style="width: 40rem">wide</div>',
    `<div>${btn(2, 'btn btn--primary')}</div>`,
    `<div>${btn(4)}</div>`,
    '<p style="width: 5rem; overflow: hidden; white-space: nowrap; text-overflow: ellipsis">A label far too long to fit</p>',
    dialog,
  ].join('\n')));
  const gate = runIn(t.dir, 'scripts/check-panel.mjs');
  fs.writeFileSync(ui, uiClean);
  fs.writeFileSync(page, clean.replace('<!-- RUN -->', dialog));
  assert.equal(gate.status, 1, gate.out);
  assert.match(gate.out, /a tooltip in dialog #tip-dialog is drawn behind it/);
  assert.match(gate.out, /"i" tooltip in dialog #tip-dialog stays open after the pointer leaves/);
  assert.match(gate.out, /at 320px: scrolls \d+px sideways/);
  assert.match(gate.out, /2 primary buttons/);
  assert.match(gate.out, /more than three peer buttons in one group/);
  assert.match(gate.out, /is cut short with no tooltip/);
  assert.match(gate.out, /no panel menu/);
  // --changed (what check.mjs runs) re-runs after a failure, then skips
  // while nothing it checks has changed.
  const again = runIn(t.dir, 'scripts/check-panel.mjs', '--changed');
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /PASS +\d+ page loads/);
  const skip = runIn(t.dir, 'scripts/check-panel.mjs', '--changed');
  assert.equal(skip.status, 0, skip.out);
  assert.match(skip.out, /unchanged since the last full check/);
  // A module's view changed after the pass is checked again (register 2.17).
  const view = path.join(t.dir, 'modules', 'demo', 'view.html');
  fs.mkdirSync(path.dirname(view), {recursive: true});
  fs.writeFileSync(view, '<p>Demo</p>\n');
  const late = new Date(Date.now() + 5000);
  fs.utimesSync(view, late, late);
  const moved = runIn(t.dir, 'scripts/check-panel.mjs', '--changed');
  assert.match(moved.out, /PASS +\d+ page loads/);
});

test('panel-feedback: a result shows in the form it came from, and never nowhere', async (ctx) => {
  let chromium;
  try {
    ({chromium} = await import('playwright'));
  } catch {
    ctx.skip('Playwright is not installed here');
    return;
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setContent('<section id="s"><button id="plain">A</button><dialog id="d"><form id="f"><button id="b">B</button></form></dialog></section>');
    await page.addScriptTag({path: path.join(HERE, 'kit', 'panel-feedback.js')});
    const said = await page.evaluate(() => {
      const say = (at, title) => window.PanelFeedback.notify(at, {kind: 'error', title});
      say(document.getElementById('plain'), 'in section');
      document.getElementById('d').showModal();
      say(document.getElementById('f'), 'in form');
      say(null, 'log only');
      const quiet = !document.querySelector('.fb-toast');
      say(document.createElement('p'), 'homeless');
      return {
        quiet,
        section: document.querySelector('#s > .fb-notices')?.textContent,
        form: document.querySelector('#f > .fb-notices')?.textContent,
        toast: document.querySelector('.fb-toast')?.textContent,
      };
    });
    assert.match(said.section, /in section/);
    assert.match(said.form ?? '', /in form/);
    assert.equal(said.quiet, true, 'null means the log only');
    assert.match(said.toast ?? '', /homeless/);
    assert.match(errors.join('\n'), /nowhere to show it/);
  } finally {
    await browser.close();
  }
});

test('stacks: a profile the stack does not support is refused, by the scaffolder and the check', () => {
  const root = parentFolder();
  const bad = scaffold(root, ['--name', 'bad-mix', '--profile', 'panel', '--stack', 'static']);
  assert.equal(bad.status, 1);
  assert.match(bad.out, /static stack does not support the panel profile/);
  assert.ok(!fs.existsSync(bad.dir));

  const t = scaffold(root, ['--name', 'demo-cli', '--profile', 'cli', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const m = JSON.parse(fs.readFileSync(path.join(t.dir, 'tool.json'), 'utf8'));
  m.stack = 'static';
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify(m));
  assert.ok(hasFail(checkTool(t.dir), /static stack does not support the cli profile/));
  m.stack = 'cobol';
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify(m));
  assert.ok(hasFail(checkTool(t.dir), /stack must be one of/));
});

test('prefixes: a chosen one already in use is refused, a made-up one moves to a free one', () => {
  const root = parentFolder();
  assert.equal(scaffold(root, ['--name', 'first-one', '--profile', 'page', '--prefix', 'ab']).status, 0);
  const second = scaffold(root, ['--name', 'second-one', '--profile', 'page', '--prefix', 'ab']);
  assert.equal(second.status, 1);
  assert.match(second.out, /prefix "ab" is already used by first-one/);

  // A prefix the scaffolder made up is moved to a free one instead.
  const p1 = scaffold(root, ['--name', 'plant-tracker', '--profile', 'page']);
  const p2 = scaffold(root, ['--name', 'photo-tidy', '--profile', 'page']);
  assert.equal(p2.status, 0, p2.out);
  assert.equal(JSON.parse(fs.readFileSync(path.join(p1.dir, 'tool.json'), 'utf8')).commands.prefix, 'pt');
  assert.equal(JSON.parse(fs.readFileSync(path.join(p2.dir, 'tool.json'), 'utf8')).commands.prefix, 'pt2');
});

test('ports: the next tool takes the next free one, and a clash fails', () => {
  const root = parentFolder();
  scaffold(root, ['--name', 'tool-a', '--profile', 'panel', '--node', '18']);
  const b = scaffold(root, ['--name', 'tool-b', '--profile', 'panel', '--prefix', 'tb2', '--node', '18']);
  assert.equal(checkTool(b.dir).manifest.port, 5100, b.out);
  const m = JSON.parse(fs.readFileSync(path.join(b.dir, 'tool.json'), 'utf8'));
  m.port = 4900;
  fs.writeFileSync(path.join(b.dir, 'tool.json'), JSON.stringify(m));
  assert.ok(checkAll(root).some((r) => hasFail(r, /port 4900 is also claimed/)));
});

test('status: frozen and archived tools are left out of --all work, keep their port, and a bad value fails', () => {
  const root = parentFolder();
  const a = scaffold(root, ['--name', 'tool-a', '--profile', 'panel', '--node', '18']);
  const setStatus = (dir, status) => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'tool.json'), 'utf8'));
    m.status = status;
    fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify(m));
  };
  setStatus(a.dir, 'frozen');
  assert.deepEqual(discover(root), []);
  assert.deepEqual(discover(root, {resting: true}), [a.dir]);
  const b = scaffold(root, ['--name', 'tool-b', '--profile', 'panel', '--prefix', 'tb2', '--node', '18']);
  assert.equal(checkTool(b.dir).manifest.port, 5100, b.out);
  setStatus(a.dir, 'archived');
  assert.deepEqual(discover(root), [b.dir]);
  setStatus(b.dir, 'retired');
  assert.ok(hasFail(checkTool(b.dir), /status must be one of/));
  setStatus(b.dir, 'active');
  assert.ok(!hasFail(checkTool(b.dir), /status/));
});

test('ports: each tool with a port owns a hundred, skipping round thousands, and nothing else may sit in it', () => {
  assert.equal(nextPort([4870, 4871]), 4900);
  assert.equal(nextPort([4870, 4900]), 5100, '5000 is skipped');
  assert.equal(nextPort([4870, 4900, 5100, 5150]), 5200);

  const root = parentFolder();
  const a = scaffold(root, ['--name', 'app-one', '--profile', 'app', '--stack', 'node', '--prefix', 'ao', '--node', '18']);
  assert.equal(a.status, 0, a.out);
  const b = scaffold(root, ['--name', 'app-two', '--profile', 'app', '--stack', 'node', '--prefix', 'at', '--node', '18']);
  assert.equal(checkTool(a.dir).manifest.port, 4900, a.out);
  assert.equal(checkTool(b.dir).manifest.port, 5100, b.out);
  assert.deepEqual(checkAll(root).flatMap((r) => r.fails), []);

  // A panel takes a hundred of its own. Moved into another tool's hundred,
  // it fails, and so does the tool already there.
  const p = scaffold(root, ['--name', 'side-panel', '--profile', 'panel', '--prefix', 'sp', '--node', '18']);
  assert.equal(checkTool(p.dir).manifest.port, 5200, p.out);
  const m = JSON.parse(fs.readFileSync(path.join(p.dir, 'tool.json'), 'utf8'));
  m.port = 4950;
  fs.writeFileSync(path.join(p.dir, 'tool.json'), JSON.stringify(m));
  const results = checkAll(root);
  assert.ok(results.some((r) => hasFail(r, /owns its hundred, and 4900 to 4999 also holds app-one/)));
  assert.ok(results.some((r) => hasFail(r, /owns its hundred, and 4900 to 4999 also holds side-panel/)));

  // A tool alone in a lower hundred (a shipped 4870) keeps it.
  m.port = 4870;
  fs.writeFileSync(path.join(p.dir, 'tool.json'), JSON.stringify(m));
  // Its command follows the port, or the check says so.
  assert.ok(checkAll(root).some((r) => hasFail(r, /sp-panel\.md does not open the panel in the browser/)));
  for (const d of ['commands', path.join('.claude', 'commands')]) {
    const file = path.join(p.dir, d, 'sp-panel.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('5200', '4870'));
  }
  assert.deepEqual(checkAll(root).flatMap((r) => r.fails), []);
});

test('each broken part is caught', () => {
  const root = parentFolder(true);
  const t = scaffold(root, ['--name', 'demo-cli', '--profile', 'cli', '--prefix', 'dc', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const cmdSrc = path.join(t.dir, 'commands', 'dc-run.md');
  fs.writeFileSync(cmdSrc, 'v1\n');

  // Installed copy drifts from its source.
  assert.ok(hasFail(checkTool(t.dir), /installed command\(s\) in .*differ/));
  assert.equal(runIn(t.dir, 'scripts/install.mjs').status, 0);
  assert.deepEqual(checkTool(t.dir).fails, []);

  // The source edited twice with no commit between still installs. A copy
  // edited in place is named and kept, until --force (register 2.18).
  const installed = path.join(t.dir, '.claude', 'commands', 'dc-run.md');
  fs.writeFileSync(cmdSrc, 'v2\n');
  assert.equal(runIn(t.dir, 'scripts/install.mjs').status, 0);
  assert.equal(fs.readFileSync(installed, 'utf8'), 'v2\n');
  fs.writeFileSync(installed, 'v2\r\n');
  assert.equal(runIn(t.dir, 'scripts/install.mjs').status, 0, 'line endings alone are not an edit');
  fs.writeFileSync(installed, 'v2, better\n');
  const kept = runIn(t.dir, 'scripts/install.mjs');
  assert.equal(kept.status, 1);
  assert.match(kept.out, /dc-run\.md in .* edited there/);
  assert.equal(fs.readFileSync(installed, 'utf8'), 'v2, better\n');
  assert.equal(runIn(t.dir, 'scripts/install.mjs', '--force').status, 0);
  assert.equal(fs.readFileSync(installed, 'utf8'), 'v2\n');

  // A command without the prefix.
  fs.writeFileSync(path.join(t.dir, 'commands', 'other.md'), 'x\n');
  assert.ok(hasFail(checkTool(t.dir), /does not start with "dc-"/));
  fs.rmSync(path.join(t.dir, 'commands', 'other.md'));

  // A doc the manifest names is gone.
  fs.renameSync(path.join(t.dir, 'AGENTS.md'), path.join(t.dir, 'A.md'));
  assert.ok(hasFail(checkTool(t.dir), /docs\.agents: AGENTS\.md does not exist/));
  fs.renameSync(path.join(t.dir, 'A.md'), path.join(t.dir, 'AGENTS.md'));

  // The register's Stop hook is removed.
  const sp = path.join(t.dir, '.claude', 'settings.json');
  const settings = fs.readFileSync(sp, 'utf8');
  const s = JSON.parse(settings);
  delete s.hooks.Stop;
  fs.writeFileSync(sp, JSON.stringify(s));
  assert.ok(hasFail(checkTool(t.dir), /no Stop hook running lint-register/));
  fs.writeFileSync(sp, settings);

  // A required kit module is dropped from the manifest.
  const mp = path.join(t.dir, 'tool.json');
  const manifest = fs.readFileSync(mp, 'utf8');
  const m = JSON.parse(manifest);
  m.kit = m.kit.filter((k) => k !== 'check-secrets');
  fs.writeFileSync(mp, JSON.stringify(m));
  assert.ok(hasFail(checkTool(t.dir), /every tool uses "check-secrets"/));
  fs.writeFileSync(mp, manifest);

  // The check command points at a file that is gone.
  fs.renameSync(path.join(t.dir, 'scripts', 'check.mjs'), path.join(t.dir, 'scripts', 'c.mjs'));
  assert.ok(hasFail(checkTool(t.dir), /scripts\/check\.mjs does not exist/));
  fs.renameSync(path.join(t.dir, 'scripts', 'c.mjs'), path.join(t.dir, 'scripts', 'check.mjs'));

  // Not ignored by the parent repo.
  fs.writeFileSync(path.join(root, '.gitignore'), '');
  assert.ok(hasFail(checkTool(t.dir), /parent folder's repo would track it/));

  // Not its own repo.
  fs.rmSync(path.join(t.dir, '.git'), {recursive: true, force: true});
  assert.ok(hasFail(checkTool(t.dir), /not its own git repo/));
});

test('warnings: long AGENTS.md, a missing AI pointer, vendored drift, shared without guard', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-shared', '--profile', 'cli', '--shared', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  let r = checkTool(t.dir);
  assert.ok(r.warns.some((w) => /without the edit guard/.test(w)));
  assert.ok(fs.existsSync(path.join(t.dir, 'SECURITY.md')));

  fs.appendFileSync(path.join(t.dir, 'AGENTS.md'), 'x\n'.repeat(300));
  fs.writeFileSync(path.join(t.dir, 'CLAUDE.md'), 'Read the other file.\n');
  fs.rmSync(path.join(t.dir, 'GEMINI.md'));
  fs.writeFileSync(path.join(root, 'source.txt'), 'a\n');
  fs.writeFileSync(path.join(t.dir, 'copy.txt'), 'b\n');
  const m = JSON.parse(fs.readFileSync(path.join(t.dir, 'tool.json'), 'utf8'));
  m.vendored = [{path: 'copy.txt', from: '../source.txt'}];
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify(m));
  r = checkTool(t.dir);
  assert.ok(r.warns.some((w) => /AGENTS\.md is \d+ lines/.test(w)));
  assert.ok(r.warns.some((w) => /CLAUDE\.md does not point at AGENTS\.md/.test(w)));
  assert.ok(r.warns.some((w) => /no GEMINI\.md/.test(w)));
  assert.ok(r.warns.some((w) => /vendored copy\.txt differs/.test(w)));

  m.vendored[0].forked = true;
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify(m));
  assert.ok(!checkTool(t.dir).warns.some((w) => /vendored/.test(w)));

  // "guard": false is a decided no and stops the warning; null keeps it.
  assert.ok(checkTool(t.dir).warns.some((w) => /without the edit guard/.test(w)));
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify({...m, guard: false}));
  assert.ok(!checkTool(t.dir).warns.some((w) => /without the edit guard/.test(w)));
});

test('GitHub: a missing Dependabot file, a missing package entry and a missing check workflow each warn', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-updates', '--profile', 'cli']);
  assert.equal(t.status, 0, t.out);
  const warns = () => checkTool(t.dir).warns;
  const github = /dependabot|check\.yml/;
  assert.ok(!warns().some((w) => github.test(w)), 'a new tool carries both files');
  const dependabot = path.join(t.dir, '.github', 'dependabot.yml');
  assert.match(fs.readFileSync(dependabot, 'utf8'), /package-ecosystem: npm/, 'the node stack layer replaced the core file');

  // A package is listed, and the file updates only GitHub Actions.
  const pkgPath = path.join(t.dir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  fs.writeFileSync(pkgPath, JSON.stringify({...pkg, devDependencies: {typescript: '5.9.3'}}));
  fs.copyFileSync(path.join(HERE, 'skeleton', 'core', '.github', 'dependabot.yml'), dependabot);
  assert.ok(warns().some((w) => /dependabot\.yml has no npm entry/.test(w)));
  fs.writeFileSync(pkgPath, JSON.stringify(pkg));
  assert.ok(!warns().some((w) => github.test(w)), 'no packages, so no npm entry is needed');

  fs.rmSync(dependabot);
  assert.ok(warns().some((w) => /no \.github\/dependabot\.yml/.test(w)));
  fs.rmSync(path.join(t.dir, '.github', 'workflows', 'check.yml'));
  assert.ok(warns().some((w) => /no \.github\/workflows\/check\.yml/.test(w)));
});

test('secrets: the scan fails on each kind of secret, and the whole check fails with it', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-keys', '--profile', 'page']);
  assert.equal(t.status, 0, t.out);
  const scan = () => runIn(t.dir, 'scripts/check-secrets.mjs');
  assert.equal(scan().status, 0, scan().out);

  // Built from parts so this test file does not itself look like a key.
  const awsKey = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
  const pemHead = ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ');
  const cases = [
    {file: 'app.js', text: `const key = '${awsKey}';\n`, re: /app\.js:1: looks like an AWS access key/},
    {file: 'notes.md', text: `${pemHead}\nabc\n`, re: /notes\.md:1: looks like a private key/},
    {file: 'secrets/token.txt', text: 'x\n', re: /secrets\/token\.txt: secrets\/ is for credentials/},
  ];
  for (const c of cases) {
    const p = path.join(t.dir, c.file);
    fs.mkdirSync(path.dirname(p), {recursive: true});
    fs.writeFileSync(p, c.text);
    // secrets/ is gitignored, so force git to see it as a tracked file.
    if (c.file.startsWith('secrets/')) spawnSync('git', ['add', '-f', c.file], {cwd: t.dir});
    const r = scan();
    assert.equal(r.status, 1, `${c.file} should fail`);
    assert.match(r.out, c.re);
    spawnSync('git', ['rm', '-q', '--cached', '--ignore-unmatch', c.file], {cwd: t.dir});
    fs.rmSync(p);
  }

  // A committed .env fails; .env.example does not; an ignored .env is not scanned.
  fs.writeFileSync(path.join(t.dir, '.env'), 'PASSWORD=hunter2\n');
  assert.equal(scan().status, 0, 'an ignored .env is not in what git keeps');
  spawnSync('git', ['add', '-f', '.env'], {cwd: t.dir});
  assert.match(scan().out, /\.env: an \.env file holds settings and passwords/);
  spawnSync('git', ['rm', '-q', '--cached', '.env'], {cwd: t.dir});

  // A known false alarm can be allowed on its own line.
  fs.writeFileSync(path.join(t.dir, 'example.js'), `const sample = '${awsKey}'; // secret-scan: allow\n`);
  assert.equal(scan().status, 0);

  // Harvested third-party data can be skipped by pattern; nothing else is.
  const mp = path.join(t.dir, 'tool.json');
  const manifest = fs.readFileSync(mp, 'utf8');
  fs.writeFileSync(mp, JSON.stringify({...JSON.parse(manifest), secretsIgnore: ['sites/*/_source/**']}));
  fs.mkdirSync(path.join(t.dir, 'sites', 'acme', '_source', 'deep'), {recursive: true});
  fs.writeFileSync(path.join(t.dir, 'sites', 'acme', '_source', 'deep', 'page.json'), `{"k":"${awsKey}"}\n`);
  const skippedRun = scan();
  assert.equal(skippedRun.status, 0, skippedRun.out);
  assert.match(skippedRun.out, /1 file\(s\) skipped by tool\.json secretsIgnore/);
  fs.writeFileSync(path.join(t.dir, 'sites', 'acme', 'built.json'), `{"k":"${awsKey}"}\n`);
  assert.match(scan().out, /sites\/acme\/built\.json:1: looks like an AWS access key/, 'outside the pattern is still scanned');
  fs.rmSync(path.join(t.dir, 'sites'), {recursive: true});
  fs.writeFileSync(mp, manifest);

  fs.writeFileSync(path.join(t.dir, 'leak.js'), `const k = '${awsKey}';\n`);
  const check = runIn(t.dir, 'scripts/check.mjs');
  assert.equal(check.status, 1);
  assert.match(check.out, /FAIL {2}No secrets in files git would keep/);
});

test('register: a wrong count fails the whole check', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-reg', '--profile', 'page']);
  const reg = path.join(t.dir, 'DEFECT-REGISTER.md');
  fs.writeFileSync(reg, fs.readFileSync(reg, 'utf8').replace('| Defects recorded | 0 |', '| Defects recorded | 2 |'));
  const check = runIn(t.dir, 'scripts/check.mjs');
  assert.equal(check.status, 1);
  assert.match(check.out, /"Defects recorded" says 2, 0/);
});

test('guard: scaffolded guard locks tool files and opens data/', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-guard', '--profile', 'cli', '--guard', '--prefix', 'dg', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  assert.deepEqual(checkTool(t.dir).fails, []);
  const hook = path.join(t.dir, 'scripts', 'hooks', 'tool-guard.mjs');
  const call = (input) => spawnSync(process.execPath, [hook], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: {...process.env, CLAUDE_PROJECT_DIR: t.dir},
  }).stdout;
  const edit = (p) => call({hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: {file_path: path.join(t.dir, p)}});
  assert.match(edit('scripts/install.mjs'), /"deny"/);
  assert.equal(edit('data/rec/a.json'), '');
  call({hook_event_name: 'UserPromptSubmit', prompt: '/dg-tool fix it'});
  assert.equal(edit('scripts/install.mjs'), '');
  assert.match(call({hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: {command: 'rm .claude/tool-unlock.json'}}), /"deny"/);

  // Reached through a symlink (macOS temp folders always are), the tool is
  // still locked. A junction on Windows needs no admin rights.
  fs.rmSync(path.join(t.dir, '.claude', 'tool-unlock.json'));
  const link = path.join(root, 'via-link');
  fs.symlinkSync(t.dir, link, process.platform === 'win32' ? 'junction' : 'dir');
  const viaLink = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({hook_event_name: 'PreToolUse', tool_name: 'Edit',
      tool_input: {file_path: path.join(link, 'scripts', 'install.mjs')}}),
    encoding: 'utf8',
    env: {...process.env, CLAUDE_PROJECT_DIR: link},
  }).stdout;
  assert.match(viaLink, /"deny"/, 'an edit through a symlink got past the guard');
});

test('kit: an edited copy fails the check, sync keeps it, --force repairs it', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-kit', '--profile', 'panel', '--prefix', 'dk', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const m = JSON.parse(fs.readFileSync(path.join(t.dir, 'tool.json'), 'utf8'));
  assert.deepEqual(m.kit, ['check', 'check-secrets', 'install', 'lint-register-table', 'setup-check', 'release', 'brief', 'lint-portability', 'panel-core', 'panel-feedback', 'panel-ui', 'panel-tokens', 'check-colors', 'check-panel', 'problem-log', 'problem-report', 'problem-list']);
  fs.appendFileSync(path.join(t.dir, 'gui', 'panel-core.mjs'), '\n// local edit\n');
  assert.ok(hasFail(checkTool(t.dir), /kit: gui\/panel-core\.mjs differs from the kit/));
  fs.rmSync(path.join(t.dir, 'scripts', 'check-secrets.mjs'));
  assert.ok(hasFail(checkTool(t.dir), /kit: scripts\/check-secrets\.mjs is missing/));
  m.kit.push('no-such-module');
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify(m));
  assert.ok(hasFail(checkTool(t.dir), /no module named "no-such-module"/));
  m.kit.pop();
  fs.writeFileSync(path.join(t.dir, 'tool.json'), JSON.stringify(m));
  const kitSync = (...extra) => spawnSync(process.execPath, [path.join(HERE, 'scripts', 'kit.mjs'), 'sync', 'demo-kit', '--root', root, ...extra], {encoding: 'utf8'});
  // Register 2.4: a copy matching no kit version holds a change the kit
  // lacks. Sync restores what is missing and keeps the edit, and says so.
  const edited = fs.readFileSync(path.join(t.dir, 'gui', 'panel-core.mjs'), 'utf8');
  const kept = kitSync();
  assert.equal(kept.status, 1, kept.stdout + kept.stderr);
  assert.match(kept.stdout, /kept {2}gui\/panel-core\.mjs/);
  assert.equal(fs.readFileSync(path.join(t.dir, 'gui', 'panel-core.mjs'), 'utf8'), edited, 'sync overwrote a copy ahead of the kit');
  assert.ok(fs.existsSync(path.join(t.dir, 'scripts', 'check-secrets.mjs')), 'a missing copy is still restored');
  const forced = kitSync('--force');
  assert.equal(forced.status, 0, forced.stdout + forced.stderr);
  assert.ok(!checkTool(t.dir).fails.some((f) => /^kit:/.test(f)), JSON.stringify(checkTool(t.dir).fails));
});

test('kit: sync replaces a copy that matches an older kit version without --force', (ctx) => {
  const git = (...a) => spawnSync('git', ['-C', HERE, ...a], {encoding: 'utf8'});
  const commits = git('log', '--format=%H', '--', 'kit/panel-core.mjs').stdout.split('\n').filter(Boolean);
  if (commits.length < 2) {
    ctx.skip('kit/panel-core.mjs has only one version in this checkout');
    return;
  }
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-old', '--profile', 'panel', '--prefix', 'do', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const old = git('show', `${commits.at(-1)}:kit/panel-core.mjs`).stdout;
  const copy = path.join(t.dir, 'gui', 'panel-core.mjs');
  fs.writeFileSync(copy, old);
  assert.notEqual(old.replace(/\r\n/g, '\n'), fs.readFileSync(path.join(HERE, 'kit', 'panel-core.mjs'), 'utf8').replace(/\r\n/g, '\n'), 'the oldest version should differ from the current one');
  const sync = spawnSync(process.execPath, [path.join(HERE, 'scripts', 'kit.mjs'), 'sync', 'demo-old', '--root', root], {encoding: 'utf8'});
  assert.equal(sync.status, 0, sync.stdout + sync.stderr);
  assert.match(sync.stdout, /was behind/);
  assert.ok(!checkTool(t.dir).fails.some((f) => /^kit:/.test(f)), JSON.stringify(checkTool(t.dir).fails));
});

test('colors: a color value outside the token block fails, a token does not', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-colors', '--profile', 'panel', '--prefix', 'dc', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  assert.equal(runIn(t.dir, 'scripts/check-colors.mjs').status, 0, 'the panel template keeps its colors in tokens');
  const page = path.join(t.dir, 'gui', 'index.html');
  const clean = fs.readFileSync(page, 'utf8');
  // A new token, light and dark, is allowed.
  const withStyle = (css) => clean.replace('</style>', `${css}\n  </style>`);
  fs.writeFileSync(page, withStyle(':root { --brand: #123456; }\n' +
      ':root[data-theme="dark"] { --brand: rgb(1 2 3); }'));
  assert.equal(runIn(t.dir, 'scripts/check-colors.mjs').status, 0, 'tokens in :root and [data-theme] pass');
  // The same value in a component rule, inside @media, or inline, fails.
  for (const bad of [
    withStyle('.btn:hover { color: #bfdbfe; }'),
    withStyle('@media (min-width: 40rem) { .panel { background: hsl(0 0% 10%); } }'),
    clean.replace('<main class="panel">', '<main class="panel" style="color: rgba(0, 0, 0, 0.5)">'),
  ]) {
    fs.writeFileSync(page, bad);
    const r = runIn(t.dir, 'scripts/check-colors.mjs');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /1 color value\(s\) outside the token block/);
    assert.ok(hasFail(checkTool(t.dir), /^colors: 1 color value/));
  }
  // A comment that names a color is not a finding.
  fs.writeFileSync(page, withStyle('.x { /* was #fff */ color: var(--text-primary); }'));
  assert.equal(runIn(t.dir, 'scripts/check-colors.mjs').status, 0);

  // A token used with no value anywhere fails; a fallback does not.
  fs.writeFileSync(page, withStyle('.x { color: var(--no-such-token); }'));
  let r = runIn(t.dir, 'scripts/check-colors.mjs');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /var\(--no-such-token\)/);
  fs.writeFileSync(page, withStyle('.x { color: var(--no-such-token, var(--text-primary)); }'));
  assert.equal(runIn(t.dir, 'scripts/check-colors.mjs').status, 0);
  // The kit's page files use only tokens the kit's tokens.css defines:
  // take one away and the panel fails.
  fs.writeFileSync(page, clean);
  const tokens = path.join(t.dir, 'gui', 'tokens.css');
  const css = fs.readFileSync(tokens, 'utf8');
  fs.writeFileSync(tokens, css.replace(/^ *--background-inverse:.*\n/m, ''));
  r = runIn(t.dir, 'scripts/check-colors.mjs');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /gui\/(feedback|panel-ui)\.js:\d+ +var\(--background-inverse\)/);
  fs.writeFileSync(tokens, css);
});

test('check: a panel runs its UI gate, except in --quick', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-gate', '--profile', 'panel', '--prefix', 'dg', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  assert.match(fs.readFileSync(path.join(t.dir, 'package.json'), 'utf8'), /"playwright"/);
  // A stand-in gate that fails, so the test needs no browser.
  fs.writeFileSync(path.join(t.dir, 'scripts', 'check-panel.mjs'), 'process.exit(1);\n');
  const full = runIn(t.dir, 'scripts/check.mjs');
  assert.equal(full.status, 1, full.out);
  assert.match(full.out, /FAIL +The panel meets the UI standard in a browser/);
  const quick = runIn(t.dir, 'scripts/check.mjs', '--quick');
  assert.doesNotMatch(quick.out, /UI standard in a browser/);
});

/**
 * Builds a tool in the older standard's shape: docs.claude, a check that
 * chains the register lint with its own gates, a custom installer, a git
 * repo with one commit.
 * @param {string} root Parent folder.
 * @param {string} name Folder name.
 * @param {{checkScript: string, ownRegister: boolean}} o The old check's
 *     package.json script name, and whether the register lint is the tool's
 *     own rather than a kit copy.
 * @return {string} The tool folder.
 */
function oldTool(root, name, {checkScript = 'check', ownRegister = false} = {}) {
  const d = path.join(root, name);
  const w = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(d, rel)), {recursive: true});
    fs.writeFileSync(path.join(d, rel), text);
  };
  w('tool.json', JSON.stringify({
    standard: 1, name, title: 'Old Tool', purpose: 'An old tool.', profile: 'cli', shared: false, port: null,
    commands: null,
    docs: {readme: 'README.md', runbook: 'RUNBOOK.md', architecture: 'ARCHITECTURE.md', roadmap: 'ROADMAP.md',
      claude: 'CLAUDE.md', register: 'DEFECT-REGISTER.md'},
    check: `npm run ${checkScript}`, reads: [], vendored: [], guard: null,
    ...(ownRegister ? {} : {kit: ['lint-register-table']}),
  }, null, 2));
  w('package.json', JSON.stringify({
    name, private: true, type: 'module', engines: {node: `>=${NODE_FLOOR}`},
    scripts: {[checkScript]: 'node scripts/lint-register.mjs && npm test', test: 'node --test', install: 'node scripts/install.mjs',
      ...(checkScript === 'check' ? {} : {check: 'node scripts/something-else.mjs'})},
  }, null, 2));
  w('CLAUDE.md', '# Old Tool\n\nThe workspace file does not apply here.\n\n## Rules\n\n- Keep it working.\n');
  for (const f of ['README.md', 'RUNBOOK.md', 'ARCHITECTURE.md']) w(f, `# ${f}\n`);
  w('ROADMAP.md', '# Roadmap\n\n## Decisions\n');
  w('DEFECT-REGISTER.md', fs.readFileSync(path.join(HERE, 'skeleton', 'core', 'DEFECT-REGISTER.md'), 'utf8').replaceAll('{{TITLE}}', 'Old Tool'));
  const lint = fs.readFileSync(path.join(HERE, 'kit', 'lint-register-table.mjs'), 'utf8');
  w('scripts/lint-register.mjs', ownRegister ? `${lint}\n// counts this tool's own numbers too\n` : lint.replace('See AGENTS.md', 'See CLAUDE.md'));
  w('scripts/install.mjs', "if (process.argv.includes('--check')) console.log('custom check');\nelse console.log('custom setup step ran');\n");
  w('test/a.test.mjs', "import test from 'node:test';\ntest('works', () => {});\n");
  w('.claude/settings.json', fs.readFileSync(path.join(HERE, 'skeleton', 'core', '.claude', 'settings.json'), 'utf8'));
  w('.gitignore', 'node_modules/\n');
  const git = (...a) => spawnSync('git', a, {cwd: d, env: ENV});
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'old tool');
  return d;
}

test('migrate: an old-standard tool moves over, keeps its gates and setup, and passes', () => {
  const root = parentFolder();
  const d = oldTool(root, 'old-tool');
  fs.writeFileSync(path.join(d, 'my-notes.txt'), 'not part of this\n');
  const run = (dir, ...a) => spawnSync(process.execPath, [path.join(HERE, 'scripts', 'migrate.mjs'), dir, ...a], {encoding: 'utf8', env: ENV});
  const r = run(d);
  assert.equal(r.status, 0, r.stdout + r.stderr);

  const m = JSON.parse(fs.readFileSync(path.join(d, 'tool.json'), 'utf8'));
  assert.equal(m.stack, 'node');
  assert.equal(m.docs.agents, 'AGENTS.md');
  assert.equal(m.docs.claude, undefined);
  assert.equal(m.check, 'node scripts/check.mjs');
  assert.equal(m.test, 'npm test', 'its own gates, without the register lint');
  assert.deepEqual(m.setupExtra, ['scripts/setup-tool.mjs']);
  assert.deepEqual(m.kit, ['check', 'check-secrets', 'install', 'lint-register-table', 'setup-check', 'release', 'lint-portability']);
  assert.equal(m.standard, STANDARD, 'migrated straight to the current standard');
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).scripts.check, 'node scripts/check.mjs');
  assert.equal(fs.readFileSync(path.join(d, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
  const agents = fs.readFileSync(path.join(d, 'AGENTS.md'), 'utf8');
  assert.match(agents, /The workspace file does not apply here\.\n\nInstructions for any AI assistant/, 'note after the first paragraph');
  assert.match(agents, /## Rules\n\n- Keep it working\./, 'rules carried over word for word');
  assert.deepEqual(checkTool(d).fails, []);

  const setup = runIn(d, 'scripts/install.mjs');
  assert.equal(setup.status, 0, setup.out);
  assert.match(setup.out, /custom setup step ran/, 'its own installer still runs');
  assert.match(runIn(d, 'scripts/check.mjs').out, /Everything passed/);
  assert.match(r.stdout, /Left alone[\s\S]*my-notes\.txt/);
  assert.doesNotMatch(r.stdout.split('Commit only')[1], /my-notes\.txt/, 'not listed to commit');

  // Refusals: already moved, and uncommitted changes.
  spawnSync('git', ['add', '-A'], {cwd: d, env: ENV});
  spawnSync('git', ['commit', '-q', '-m', 'moved'], {cwd: d, env: ENV});
  assert.match(run(d).stderr, /already has "stack"/);
  const d2 = oldTool(root, 'dirty-tool');
  fs.appendFileSync(path.join(d2, 'README.md'), 'edit\n');
  assert.match(run(d2).stderr, /commit or discard these changes first/);

  // A baseline that fails stops it before anything changes.
  const d3 = oldTool(root, 'broken-tool');
  fs.writeFileSync(path.join(d3, 'test', 'a.test.mjs'), "import test from 'node:test';\ntest('fails', () => { throw new Error('x'); });\n");
  spawnSync('git', ['commit', '-qam', 'break it'], {cwd: d3, env: ENV});
  const broken = run(d3);
  assert.equal(broken.status, 1, broken.stdout + broken.stderr);
  assert.match(broken.stderr, /fails its own check before migration/);
  assert.ok(fs.existsSync(path.join(d3, 'CLAUDE.md')) && !fs.existsSync(path.join(d3, 'AGENTS.md')), 'nothing changed');
});

test('migrate: a tool whose CLAUDE.md already imports AGENTS.md keeps both files', () => {
  const root = parentFolder();
  const d = oldTool(root, 'agents-first');
  const agents = '# Agents First\n\nTool-agnostic procedures.\n';
  const claude = '# Agents First\n\nClaude-only note.\n\n@AGENTS.md\n';
  fs.writeFileSync(path.join(d, 'AGENTS.md'), agents);
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), claude);
  spawnSync('git', ['add', '-A'], {cwd: d, env: ENV});
  spawnSync('git', ['commit', '-qm', 'agents first'], {cwd: d, env: ENV});
  const r = spawnSync(process.execPath, [path.join(HERE, 'scripts', 'migrate.mjs'), d], {encoding: 'utf8', env: ENV});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(path.join(d, 'AGENTS.md'), 'utf8'), agents, 'AGENTS.md untouched');
  assert.equal(fs.readFileSync(path.join(d, 'CLAUDE.md'), 'utf8'), claude, 'CLAUDE.md untouched');
  assert.match(r.stdout, /CLAUDE\.md holds more than "@AGENTS\.md"/);
  // No rename here, so git's first status line starts with a space: the
  // case where trimming the output cut a character off the first path.
  const toCommit = r.stdout.split('Commit only')[1];
  for (const f of ['package.json', 'tool.json', 'scripts/check.mjs']) {
    assert.match(toCommit, new RegExp(`^ {6}${f.replace(/\./g, '\\.')}$`, 'm'), `${f} listed whole`);
  }
  assert.deepEqual(checkTool(d).fails, []);

  // An AGENTS.md that CLAUDE.md does not import is still refused.
  const d2 = oldTool(root, 'two-files');
  fs.writeFileSync(path.join(d2, 'AGENTS.md'), agents);
  spawnSync('git', ['add', '-A'], {cwd: d2, env: ENV});
  spawnSync('git', ['commit', '-qm', 'two files'], {cwd: d2, env: ENV});
  assert.match(spawnSync(process.execPath, [path.join(HERE, 'scripts', 'migrate.mjs'), d2], {encoding: 'utf8', env: ENV}).stderr,
    /does not import it/);
});

test('migrate: a check under another script name, and a register lint of its own, are kept', () => {
  const root = parentFolder();
  const d = oldTool(root, 'own-lint', {checkScript: 'check:tool', ownRegister: true});
  const ownLint = fs.readFileSync(path.join(d, 'scripts', 'lint-register.mjs'), 'utf8');
  const r = spawnSync(process.execPath, [path.join(HERE, 'scripts', 'migrate.mjs'), d], {encoding: 'utf8', env: ENV});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const pkg = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['check:tool'], 'node scripts/check.mjs');
  assert.equal(pkg.scripts.check, 'node scripts/something-else.mjs', 'an unrelated "check" script is left alone');
  assert.equal(fs.readFileSync(path.join(d, 'scripts', 'lint-register.mjs'), 'utf8'), ownLint, 'its own lint is not replaced');
  assert.ok(!JSON.parse(fs.readFileSync(path.join(d, 'tool.json'), 'utf8')).kit.some((k) => k.startsWith('lint-register')));
  assert.deepEqual(checkTool(d).fails, []);
});

test('upgrade: a tool on standard 1 gets every step, and a second run changes nothing', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'old-std', '--profile', 'page']);
  assert.equal(t.status, 0, t.out);
  // Make it look like a tool made by an early tool-techne: standard 1, no
  // hook, no pointers, no release script.
  const mp = path.join(t.dir, 'tool.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  m.standard = 1;
  m.kit = m.kit.filter((k) => k !== 'release' && k !== 'lint-portability');
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  for (const f of ['.githooks/pre-commit', 'GEMINI.md', 'scripts/release.mjs', 'guides/build-a-feature.md', 'guides/design-choices.md', 'scripts/lint-portability.mjs']) {
    fs.rmSync(path.join(t.dir, f));
  }
  fs.writeFileSync(path.join(t.dir, '.gitignore'), fs.readFileSync(path.join(t.dir, '.gitignore'), 'utf8').replace(/^dist\/$/m, ''));
  const git = (...a) => spawnSync('git', a, {cwd: t.dir, env: ENV});
  git('config', '--unset', 'core.hooksPath');
  git('add', '-A');
  git('commit', '-qm', 'an old tool');
  assert.ok(checkTool(t.dir).warns.some((w) => /meets standard 1; the current one is 4: run node tool-techne\/scripts\/upgrade\.mjs/.test(w)));

  const up = (...a) => spawnSync(process.execPath, [path.join(HERE, 'scripts', 'upgrade.mjs'), t.dir, ...a], {encoding: 'utf8', env: ENV});
  const r = up();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /added \.githooks\/pre-commit/);
  assert.match(r.stdout, /added GEMINI\.md/);
  assert.match(r.stdout, /\.gitignore: dist\//);
  assert.match(r.stdout, /added guides[\\/]build-a-feature\.md/);
  assert.match(r.stdout, /added scripts\/lint-portability\.mjs/);
  const after = JSON.parse(fs.readFileSync(mp, 'utf8'));
  assert.equal(after.standard, 4);
  assert.ok(after.kit.includes('release'));
  assert.ok(after.kit.includes('lint-portability'));
  assert.ok(fs.existsSync(path.join(t.dir, 'scripts', 'release.mjs')));
  assert.equal(spawnSync('git', ['config', '--get', 'core.hooksPath'], {cwd: t.dir, encoding: 'utf8'}).stdout.trim(), '.githooks');
  assert.deepEqual(checkTool(t.dir).fails, []);
  assert.ok(!checkTool(t.dir).warns.some((w) => /meets standard/.test(w)));

  git('add', '-A');
  git('commit', '-qm', 'upgraded');
  assert.match(up().stdout, /already on standard 4/, 'idempotent');
});

test('upgrade: standard 4 leads a tool to the design guide, keeps its own wording, and says when it finds no place', () => {
  const t = scaffold(parentFolder(), ['--name', 'grown', '--profile', 'cli']);
  const at = (f) => path.join(t.dir, f);
  const [build, agents] = ['guides/build-a-feature.md', 'AGENTS.md'].map((f) => ({f, now: fs.readFileSync(at(f), 'utf8')}));
  // As it was on standard 3, with a line of the tool's own, in Windows line endings.
  const old = {
    build: build.now.replace(/\*\*Check this tool does not already do it[\s\S]*?(?=## 2\. )/, 'Our own line.\n\n').replace(/\n/g, '\r\n'),
    agents: agents.now.replace(/^\| \[guides\/design-choices\.md\].*\n/m, ''),
  };
  assert.doesNotMatch(old.build + old.agents, /design-choices/);
  fs.writeFileSync(at(build.f), old.build);
  fs.writeFileSync(at(agents.f), old.agents);
  fs.rmSync(at('guides/design-choices.md'));
  const m = {...readManifest(t.dir), standard: 3};

  applyUpgrades(t.dir, m);
  assert.equal(m.standard, 4);
  const got = fs.readFileSync(at(build.f), 'utf8');
  assert.match(got, /Our own line\.\r\n\r\n\*\*Check this tool does not already do it[\s\S]*continue\.\r\n\r\n## 2\. /);
  assert.doesNotMatch(got, /[^\r]\n/, 'line endings kept');
  assert.equal(fs.readFileSync(at(agents.f), 'utf8'), agents.now, 'the row goes back where the skeleton has it');

  applyUpgrades(t.dir, {...m, standard: 3});
  assert.equal(fs.readFileSync(at(build.f), 'utf8'), got, 'a second run changes nothing');

  // A read-first table that never named the feature guide (two real tools).
  fs.writeFileSync(at(agents.f), old.agents.replace(/^\| \[guides\/build-a-feature\.md\].*\n/m, ''));
  applyUpgrades(t.dir, {...m, standard: 3});
  assert.match(fs.readFileSync(at(agents.f), 'utf8'), /^\| \[ARCHITECTURE\.md\].*\n\| \[guides\/design-choices\.md\]/m);

  fs.writeFileSync(at(build.f), '# Our own guide\n');
  const [step] = applyUpgrades(t.dir, {...m, standard: 3});
  assert.ok(step.done.some((d) => /build-a-feature\.md: add a line .* by hand/.test(d)));
  assert.equal(fs.readFileSync(at(build.f), 'utf8'), '# Our own guide\n');
});

test('design: an app with none written is reported, and so is a tool without the guide', () => {
  const root = parentFolder();
  const app = scaffold(root, ['--name', 'svc', '--profile', 'app', '--stack', 'node']);
  const file = path.join(app.dir, 'ARCHITECTURE.md');
  const blank = fs.readFileSync(file, 'utf8');
  const noDesign = () => checkTool(app.dir).warns.some((w) => /no design written/.test(w));
  assert.ok(noDesign(), 'the placeholder row does not count');
  fs.writeFileSync(file, blank.replace(/^\| \[storage.*$/m, '| Storage | SQLite | Embedded database |'));
  assert.ok(!noDesign());
  fs.writeFileSync(file, blank.replace(/## Design[\s\S]*?(?=## Parts)/, ''));
  assert.ok(noDesign(), 'no section at all');
  assert.deepEqual(checkTool(app.dir).fails, [], 'a warning, never a failure');

  const cli = scaffold(root, ['--name', 'small', '--profile', 'cli']);
  assert.ok(!checkTool(cli.dir).warns.some((w) => /design/.test(w)), 'only an app has to write one');
  fs.rmSync(path.join(cli.dir, 'guides', 'design-choices.md'));
  assert.ok(checkTool(cli.dir).warns.some((w) => /no guides\/design-choices\.md/.test(w)));
});

test('release: a tool builds a ZIP that works on its own, leaving out releaseExclude', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'shareable', '--profile', 'cli']);
  assert.equal(t.status, 0, t.out);
  fs.mkdirSync(path.join(t.dir, 'sites', 'acme'), {recursive: true});
  fs.writeFileSync(path.join(t.dir, 'sites', 'acme', 'page.html'), '<p>client work</p>\n');
  const mp = path.join(t.dir, 'tool.json');
  fs.writeFileSync(mp, JSON.stringify({...JSON.parse(fs.readFileSync(mp, 'utf8')), releaseExclude: ['sites']}, null, 2));
  spawnSync('git', ['add', '-A'], {cwd: t.dir, env: ENV});
  spawnSync('git', ['commit', '-qm', 'client work and an exclusion'], {cwd: t.dir, env: ENV});

  const r = spawnSync(process.execPath, ['scripts/release.mjs', '1.0.0'], {cwd: t.dir, encoding: 'utf8', env: ENV});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /the unzipped copy passes its full check/);
  assert.match(r.stdout, /left out \(releaseExclude\): sites/);
  const names = extractZip(path.join(t.dir, 'dist', 'shareable.zip'), parentFolder());
  assert.ok(names.every((n) => n.startsWith('shareable/')));
  assert.ok(!names.some((n) => n.startsWith('shareable/sites/')), 'client work left out');
  assert.ok(names.includes('shareable/AGENTS.md'));
  // dist/ is ignored, so a second build is not refused as uncommitted work.
  // This one shows its user a file to double-click and one folder.
  fs.mkdirSync(path.join(t.dir, 'launchers'));
  fs.writeFileSync(path.join(t.dir, 'launchers', 'Set up.cmd'), '@echo off\r\n');
  const layout = (more) => {
    fs.writeFileSync(mp, JSON.stringify({...JSON.parse(fs.readFileSync(mp, 'utf8')), releaseFolder: 'Tool files', releaseTop: ['launchers/Set up.cmd'], ...more}, null, 2));
    spawnSync('git', ['add', '-A'], {cwd: t.dir, env: ENV});
    spawnSync('git', ['commit', '-qm', 'a folder for the tool'], {cwd: t.dir, env: ENV});
    return spawnSync(process.execPath, ['scripts/release.mjs', '1.0.1'], {cwd: t.dir, encoding: 'utf8', env: ENV});
  };
  const two = layout({});
  assert.equal(two.status, 0, two.stdout + two.stderr);
  const all = extractZip(path.join(t.dir, 'dist', 'shareable.zip'), parentFolder());
  assert.deepEqual([...new Set(all.map((n) => n.split('/')[1]).filter(Boolean))].sort(), ['Set up.cmd', 'Tool files']);
  assert.ok(all.includes('shareable/Tool files/AGENTS.md') && !all.some((n) => n.includes('/sites/')));
  const gone = layout({releaseTop: ['launchers/gone.cmd']});
  assert.equal(gone.status, 1);
  assert.match(gone.stderr, /git does not track: launchers\/gone\.cmd/);
});

test('vendor: a copied file follows its source, and a source that is not here is quiet', () => {
  const root = parentFolder();
  fs.mkdirSync(path.join(root, 'standards'));
  fs.writeFileSync(path.join(root, 'standards', 'build.md'), '# Build standards\n\nv1\n');
  const t = scaffold(root, ['--name', 'uses-standards', '--profile', 'page']);
  assert.equal(t.status, 0, t.out);
  fs.mkdirSync(path.join(t.dir, 'reference'));
  fs.copyFileSync(path.join(root, 'standards', 'build.md'), path.join(t.dir, 'reference', 'build-standards.md'));
  const mp = path.join(t.dir, 'tool.json');
  fs.writeFileSync(mp, JSON.stringify({...JSON.parse(fs.readFileSync(mp, 'utf8')),
    vendored: [{path: 'reference/build-standards.md', from: '../standards/build.md'}]}, null, 2));
  assert.ok(!checkTool(t.dir).warns.some((w) => /vendored/.test(w)));

  // The source changes: the check says which tool is behind, sync fixes it.
  fs.writeFileSync(path.join(root, 'standards', 'build.md'), '# Build standards\n\nv2\n');
  assert.ok(checkTool(t.dir).warns.some((w) => /vendored reference\/build-standards\.md differs[\s\S]*vendor\.mjs sync uses-standards/.test(w)));
  const v = (...a) => spawnSync(process.execPath, [path.join(HERE, 'scripts', 'vendor.mjs'), ...a, '--root', root], {encoding: 'utf8'});
  assert.equal(v('status').status, 1);
  assert.match(v('sync', 'uses-standards').stdout, /sync {3}reference\/build-standards\.md/);
  assert.match(fs.readFileSync(path.join(t.dir, 'reference', 'build-standards.md'), 'utf8'), /v2/);
  assert.equal(v('status').status, 0);

  // --commit commits only the synced copy; other work in progress stays put.
  const git = (...a) => spawnSync('git', a, {cwd: t.dir, encoding: 'utf8', env: ENV});
  git('add', '-A');
  git('commit', '-qm', 'vendored standards');
  fs.appendFileSync(path.join(t.dir, 'README.md'), 'work in progress\n');
  fs.writeFileSync(path.join(root, 'standards', 'build.md'), '# Build standards\n\nv3\n');
  const vEnv = (...a) => spawnSync(process.execPath, [path.join(HERE, 'scripts', 'vendor.mjs'), ...a, '--root', root], {encoding: 'utf8', env: ENV});
  const hooked = vEnv('sync', '--all', '--commit', '--hook');
  assert.equal(hooked.status, 0, hooked.stderr);
  assert.match(JSON.parse(hooked.stdout).systemMessage, /Synced shared files into tools and committed them: uses-standards\/reference\/build-standards\.md/);
  assert.match(git('log', '-1', '--name-only', '--format=%s').stdout, /^Sync shared files from their source\n\nreference\/build-standards\.md/);
  assert.match(git('status', '--porcelain').stdout, /^ M README\.md$/m, 'work in progress left uncommitted');
  assert.equal(vEnv('sync', '--all', '--commit', '--hook').stdout, '', 'silent when nothing changed');

  // On a feature branch nothing is copied or committed until it is merged.
  const main = git('symbolic-ref', '--short', 'HEAD').stdout.trim();
  assert.ok(['main', 'master'].includes(main));
  git('checkout', '-q', '-b', 'feat/x');
  fs.writeFileSync(path.join(root, 'standards', 'build.md'), '# Build standards\n\nv3b\n');
  const before = git('rev-parse', 'HEAD').stdout;
  assert.equal(vEnv('sync', '--all', '--commit', '--hook').stdout, '', 'a branch waits without a message');
  assert.match(vEnv('sync', '--all', '--commit').stdout, /waits {2}reference\/build-standards\.md {2}\(uses-standards is on feat\/x/);
  assert.equal(git('rev-parse', 'HEAD').stdout, before);
  assert.match(fs.readFileSync(path.join(t.dir, 'reference', 'build-standards.md'), 'utf8'), /v3\n/);
  git('checkout', '-q', main);
  assert.match(vEnv('sync', '--all', '--commit', '--hook').stdout, /committed them/, 'back on main it syncs');

  // A copy edited in place is held, never overwritten.
  fs.writeFileSync(path.join(t.dir, 'reference', 'build-standards.md'), 'my own edit\n');
  fs.writeFileSync(path.join(root, 'standards', 'build.md'), '# Build standards\n\nv4\n');
  const held = vEnv('sync', '--all', '--commit', '--hook');
  assert.match(JSON.parse(held.stdout).systemMessage, /Needs you: uses-standards\/reference\/build-standards\.md has uncommitted edits/);
  assert.equal(fs.readFileSync(path.join(t.dir, 'reference', 'build-standards.md'), 'utf8'), 'my own edit\n');
  git('checkout', '--', 'reference/build-standards.md');
  fs.writeFileSync(path.join(root, 'standards', 'build.md'), '# Build standards\n\nv2\n');
  vEnv('sync', '--all', '--commit');

  // Handed over: the whole standards folder is absent, which is normal.
  fs.rmSync(path.join(root, 'standards'), {recursive: true});
  assert.ok(!checkTool(t.dir).warns.some((w) => /vendored/.test(w)), 'quiet without the source folder');
  assert.match(v('status').stdout, /skip {3}reference\/build-standards\.md/);
  // But a source folder that exists without the file means it moved.
  fs.mkdirSync(path.join(root, 'standards'));
  assert.ok(checkTool(t.dir).warns.some((w) => /its source \.\.\/standards\/build\.md is gone/.test(w)));
});

test('agentsMaxLines: a tool can set its own limit for AGENTS.md', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'big-rules', '--profile', 'page']);
  fs.appendFileSync(path.join(t.dir, 'AGENTS.md'), 'rule\n'.repeat(300));
  assert.ok(checkTool(t.dir).warns.some((w) => /AGENTS\.md is \d+ lines \(over 250\)/.test(w)));
  const mp = path.join(t.dir, 'tool.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  fs.writeFileSync(mp, JSON.stringify({...m, agentsMaxLines: 600}, null, 2));
  assert.ok(!checkTool(t.dir).warns.some((w) => /AGENTS\.md is/.test(w)));
  fs.writeFileSync(mp, JSON.stringify({...m, agentsMaxLines: 'lots'}, null, 2));
  assert.ok(hasFail(checkTool(t.dir), /agentsMaxLines" must be a whole number/));
});

test('session documents: size budgets, finished work and Decisions order are reported, docMaxKB raises a budget', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'grown-docs', '--profile', 'page']);
  const warns = () => checkTool(t.dir).warns;
  assert.ok(!warns().some((w) => /KB \(over|ticked boxes|Decisions is section/.test(w)), 'a new tool is clean');

  const rp = path.join(t.dir, 'ROADMAP.md');
  const fresh = fs.readFileSync(rp, 'utf8');
  fs.appendFileSync(rp, '\n## Done\n\n' + '- [x] a finished item\n'.repeat(11) + 'history line\n'.repeat(4000));
  assert.ok(warns().some((w) => /ROADMAP\.md is \d+ KB without its Decisions \(over 40\)/.test(w)));
  assert.ok(warns().some((w) => /ROADMAP\.md holds 11 ticked boxes/.test(w)));

  fs.writeFileSync(rp, fresh.replace(/^(## .*[Dd]ecision.*\n)/m, `$1\n${'| a | settled row |\n'.repeat(4000)}`));
  assert.ok(!warns().some((w) => /ROADMAP\.md is \d+ KB/.test(w)), 'Decisions do not count toward the ROADMAP budget');
  fs.writeFileSync(rp, `${fresh}\n## Later\n\n${'history line\n'.repeat(4000)}`);
  assert.ok(warns().some((w) => /ROADMAP\.md is \d+ KB without its Decisions \(over 40\)/.test(w)), 'a section after Decisions still counts');

  fs.writeFileSync(rp, `# Roadmap\n\n## Start here\n\n## Next\n\n## Known gaps\n\n## Later\n\n${fresh.replace(/^# Roadmap\n/, '')}`);
  assert.ok(warns().some((w) => /Decisions is section \d+; it belongs among the first 3/.test(w)));

  const gp = path.join(t.dir, 'DEFECT-REGISTER.md');
  fs.appendFileSync(gp, '\n<!-- padding -->\n' + 'x'.repeat(160 * 1024));
  assert.ok(warns().some((w) => /DEFECT-REGISTER\.md is \d+ KB \(over 150\)/.test(w)));

  const mp = path.join(t.dir, 'tool.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  fs.writeFileSync(mp, JSON.stringify({...m, docMaxKB: {register: 400}}, null, 2));
  assert.ok(!warns().some((w) => /DEFECT-REGISTER\.md is/.test(w)), 'docMaxKB raises the register budget');
  fs.writeFileSync(mp, JSON.stringify({...m, docMaxKB: {roadmap: 'big'}}, null, 2));
  assert.ok(hasFail(checkTool(t.dir), /docMaxKB" takes whole numbers/));
});

test('brief: a new tool carries it, and it reads both register shapes', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'briefed', '--profile', 'cli']);
  assert.equal(t.status, 0, t.out);
  assert.ok(JSON.parse(fs.readFileSync(path.join(t.dir, 'tool.json'), 'utf8')).kit.includes('brief'));
  assert.match(fs.readFileSync(path.join(t.dir, '.claude', 'settings.json'), 'utf8'), /scripts\/brief\.mjs/);

  const gp = path.join(t.dir, 'DEFECT-REGISTER.md');
  fs.writeFileSync(gp, [
    '# Defect Register', '', '## 1. Table shape', '',
    '| # | Problem | Root cause | Fix | Tag | Found by | Again? |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| 1.1 | Gated thing | c | f | GATE | gate | no |',
    '| 1.2 | Remembered thing | c | f | RULE | eye | yes |', '',
    '## 2. Fields shape', '', '### A fixed-once thing', '',
    '| Field | Detail |', '| --- | --- |', '| **Tag** | **POINT** |', '',
    '## Recurrence audit', '', '| 1.2 | RULE | built a gate next |', '',
  ].join('\n'));
  const r = runIn(t.dir, 'scripts/brief.mjs');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Start here/);
  assert.match(r.out, /DEFECT-REGISTER\.md: 3 defects/, 'the audit table is not counted');
  assert.match(r.out, /By tag: GATE 1, RULE 1, POINT 1/);
  assert.match(r.out, /RULE\s+1\. Table shape > 1\.2 Remembered thing/);
  assert.match(r.out, /POINT\s+2\. Fields shape > A fixed-once thing/);
  assert.doesNotMatch(r.out, /Gated thing/, 'a gated row is counted, not listed');

  // A register with 38 rows that can recur once had 8 of them left out.
  const many = Array.from({length: 40}, (_, i) => `| 1.${i + 1} | Rule ${i + 1} | c | f | RULE | eye | no |`);
  fs.writeFileSync(gp, ['# Defect Register', '', '## 1. Many', '', ...many, ''].join('\n'));
  const all = runIn(t.dir, 'scripts/brief.mjs');
  assert.match(all.out, /1\.40 Rule 40/, 'every one of 40 is named');
});

test('fields register: closed rows in defects/ are counted, and each way to disagree fails', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'techne-reg-'));
  const main = path.join(dir, 'DEFECT-REGISTER.md');
  const closed = path.join(dir, 'defects', 'panel.md');
  fs.mkdirSync(path.dirname(closed));
  const row = (title, tag, again = 'No.') => [`### ${title}`, '', '| Field | Detail |', '| --- | --- |',
    '| **Symptom** | s |', '| **Root cause** | c |', '| **Fix** | f |', `| **Tag** | **${tag}** |`,
    '| **Found by** | gate |', `| **Again?** | ${again} |`, ''].join('\n');
  const register = (index, total = 3, gate = 1) => [
    '# Defect Register', '', '## Current counts', '', `- Total defects recorded: **${total}**`,
    `- By tag: GATE ${gate}, GEN 1, RULE 1, POINT 0`, '- Recurrences: 0', '', '## Panel', '',
    row('An open rule', 'RULE'), 'Closed, in full in `defects/panel.md`:', '',
    '| # | Defect | Tag |', '| --- | --- | --- |', ...index, ''].join('\n');
  const INDEX = ['| 1 | A gated one | GATE |', '| 2 | One with a \\| in it | GEN |'];
  const CLOSED = [row('A gated one', 'GATE'), row('One with a | in it', 'GEN', 'Not since.')];
  const lint = (reg, rows) => {
    fs.writeFileSync(main, reg);
    fs.writeFileSync(closed, ['# Panel: closed defects', '', ...rows].join('\n'));
    const r = spawnSync(process.execPath, [path.join(HERE, 'kit', 'lint-register-fields.mjs'), '--file', main], {encoding: 'utf8', env: ENV});
    return {status: r.status, out: r.stdout + r.stderr};
  };

  const good = lint(register(INDEX), CLOSED);
  assert.equal(good.status, 0, good.out);
  assert.match(good.out, /3 defect\(s\): GATE 1, GEN 1, RULE 1, POINT 0/);

  const bad = [
    [register(INDEX, 4), CLOSED, /"Total defects recorded" says 4, 3 Tag row/],
    [register(INDEX, 2, 0), CLOSED.slice(1), /the index names "panel\.md > A gated one", and defects\/ has no such row/],
    [register(INDEX.slice(1)), CLOSED, /"panel\.md > A gated one" has no index line/],
    [register(['| 1 | A gated one | GEN |', INDEX[1]]), CLOSED, /is GATE, its index line says GEN/],
    [register(INDEX), [row('A gated one', 'GATE', 'Could, on a slow computer.'), CLOSED[1]], /does not answer "Again\?" with no/],
    [register(INDEX), [row('A gated one', 'POINT'), CLOSED[1]], /is tagged POINT: it can recur/],
  ];
  for (const [reg, rows, re] of bad) {
    const r = lint(reg, rows);
    assert.equal(r.status, 1, `should fail: ${re}`);
    assert.match(r.out, re);
  }

  // Without the folder, a register is read as it always was.
  fs.rmSync(path.dirname(closed), {recursive: true});
  fs.writeFileSync(main, ['- Total defects recorded: **1**', '- By tag: GATE 1, GEN 0, RULE 0, POINT 0', '- Recurrences: 0', '', '## Panel', '', row('Alone', 'GATE')].join('\n'));
  const r = spawnSync(process.execPath, [path.join(HERE, 'kit', 'lint-register-fields.mjs'), '--file', main], {encoding: 'utf8', env: ENV});
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('portability: each way out of the folder fails, a declared read or a marked line passes', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'portable', '--profile', 'cli']);
  assert.equal(t.status, 0, t.out);
  const lint = () => runIn(t.dir, 'scripts/lint-portability.mjs');
  assert.equal(lint().status, 0, lint().out);
  const mp = path.join(t.dir, 'tool.json');
  const base = fs.readFileSync(mp, 'utf8');
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(t.dir, rel)), {recursive: true});
    fs.writeFileSync(path.join(t.dir, rel), text);
  };
  const HEAD = "const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');\n";

  // Each escape, alone, fails the lint and the quick check.
  const escapes = {
    'scripts/a.mjs': `${HEAD}const lib = path.join(ROOT, '..', 'library');\n`,
    'scripts/b.mjs': "const x = fs.readFileSync('../library/financing/x.json');\n",
    'scripts/c.mjs': "const up = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');\n",
    'scripts/d.mjs': "import {x} from '../../shared/x.mjs';\n",
    'scripts/e.py': 'ROOT = Path(__file__).resolve().parent.parent.parent\n',
    'scripts/f.mjs': "const vault = 'C:/Users/someone/Documents/vault';\n",
    'scripts/f2.vbs': 'Script = "/c/Users/someone/tools/x/run.sh"\n',
    'scripts/f3.mjs': "spawn('powershell.exe', ['-ExecutionPolicy', 'Bypass', '-File', file]);\n",
    'scripts/f4.ps1': '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);\n',
    'test/g.test.mjs': `${HEAD}const src = path.join(ROOT, '..', 'other-tool', 'x');\n`,
  };
  for (const [rel, text] of Object.entries(escapes)) {
    put(rel, text);
    const r = lint();
    assert.equal(r.status, 1, `${rel} should fail:\n${r.out}`);
    assert.match(r.out, new RegExp(`${rel.replace(/[.]/g, '\\.')}:\\d`));
    if (rel === 'scripts/a.mjs') {
      const q = runIn(t.dir, 'scripts/check.mjs', '--quick');
      assert.equal(q.status, 1, q.out);
      assert.match(q.out, /FAIL +Nothing outside the folder is required/);
    }
    fs.rmSync(path.join(t.dir, rel));
  }

  // Inside the folder, a test's refusal input and a marked line all pass.
  // The fixture lines below are what the lint looks for, so they carry its
  // marker in this file.
  // portability-ok: fixture
  put('scripts/hooks/h.mjs', "const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');\n");
  // portability-ok: fixture
  put('scripts/i.mjs', "import {x} from '../lib/x.mjs';\n// const old = path.join(ROOT, '..', 'old');\n");
  put('test/j.test.mjs', "assert.equal(safe(dir, '../outside.txt'), null);\nconst p = 'C:\\\\Users\\\\me\\\\Downloads';\n");
  put('scripts/k.mjs', `${HEAD}// portability-ok: writes the person's chosen copy, never reads it\nconst out = path.join(ROOT, '..', '.claude');\n`);
  assert.equal(lint().status, 0, lint().out);

  // A declared read passes, and says so; one without a why fails the check.
  // portability-ok: fixture
  put('scripts/sync.mjs', `${HEAD}const src = path.join(ROOT, '..', 'library');\n`);
  assert.equal(lint().status, 1);
  const m = JSON.parse(base);
  m.reads = [{path: '../library', by: ['scripts/sync.mjs'], why: 'sync source only; skips with exit 0 when absent'}];
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  const ok = lint();
  assert.equal(ok.status, 0, ok.out);
  assert.match(ok.out, /1 declared read\(s\)[\s\S]*skips with exit 0/);
  m.reads = [{path: '../library', by: ['scripts/sync.mjs']}];
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  assert.equal(lint().status, 1, 'a read without why declares nothing');
  assert.ok(hasFail(checkTool(t.dir), /reads: .* must be a path or/));

  // portabilitySkip leaves template folders out.
  m.reads = [];
  m.portabilitySkip = ['scripts'];
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  assert.equal(lint().status, 0, lint().out);
  m.portabilitySkip = 'scripts';
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  assert.ok(hasFail(checkTool(t.dir), /"portabilitySkip" must be a list/));

  // Standard 3 requires the module.
  const m3 = JSON.parse(base);
  m3.kit = m3.kit.filter((k) => k !== 'lint-portability');
  fs.writeFileSync(mp, JSON.stringify(m3, null, 2));
  assert.ok(hasFail(checkTool(t.dir), /standard 3 requires "lint-portability"/));
});

test('the standard, its example and the skeleton name the same version and every kit module', () => {
  // A standard raise and a kit module were once made without the matching
  // edit to TOOL-STANDARD.md and the skeleton (register 7.2).
  const doc = fs.readFileSync(path.join(HERE, 'TOOL-STANDARD.md'), 'utf8');
  assert.match(doc, new RegExp(`Standard version: \\*\\*${STANDARD}\\*\\*`));
  assert.match(doc, new RegExp(`"standard": ${STANDARD},`), 'the example tool.json');
  assert.match(fs.readFileSync(path.join(HERE, 'skeleton', 'core', 'tool.json'), 'utf8'), new RegExp(`"standard": ${STANDARD},`));
  assert.match(doc, new RegExp(`\\n\\| ${STANDARD} \\|`), 'a row in the upgrade table');
  for (const module of Object.keys(KIT)) {
    assert.match(doc, new RegExp(`\\| \`${module}\` \\| \`${KIT[module]}\` \\|`), `kit table row for ${module}`);
  }
});

test('overlap: finds the tool that already does a job, leaves resting tools out unless asked', () => {
  const root = parentFolder();
  const a = scaffold(root, ['--name', 'photo-desk', '--profile', 'cli', '--prefix', 'pd']);
  const b = scaffold(root, ['--name', 'note-pad', '--profile', 'cli', '--prefix', 'np']);
  assert.equal(a.status, 0, a.out);
  assert.equal(b.status, 0, b.out);
  fs.writeFileSync(path.join(a.dir, 'scripts', 'fetch-photos.mjs'),
      '/**\n * Downloads brand photos from the asset library into a job folder.\n */\n');
  fs.writeFileSync(path.join(b.dir, 'commands', 'np-write.md'),
      '---\ndescription: "Use when: writing a note."\n---\n\nWrite a note.\n');
  const overlap = (...x) => spawnSync(process.execPath, [path.join(HERE, 'scripts', 'overlap.mjs'), ...x, '--root', root],
      {encoding: 'utf8', env: ENV});

  const r = overlap('download brand photo');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /photo-desk +scripts\/fetch-photos\.mjs/, 'stems meet: photos, downloads');
  assert.doesNotMatch(r.stdout, /note-pad +commands/);
  assert.match(overlap('write a note').stdout, /note-pad +commands\/np-write\.md/);
  assert.match(overlap('juggle flaming torches').stdout, /Nothing found/);

  const mp = path.join(a.dir, 'tool.json');
  fs.writeFileSync(mp, JSON.stringify({...JSON.parse(fs.readFileSync(mp, 'utf8')), status: 'archived'}, null, 2));
  assert.doesNotMatch(overlap('download brand photo').stdout, /fetch-photos/, 'an archived tool is left out');
  assert.match(overlap('download brand photo', '--all').stdout, /photo-desk \(archived\) +scripts\/fetch-photos/);
  assert.equal(overlap().status, 1, 'no words is a usage error');
});

test('views: a new panel carries the view menu, which appears with a second view', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'view-panel', '--profile', 'panel', '--prefix', 'vp', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const page = fs.readFileSync(path.join(t.dir, 'gui', 'index.html'), 'utf8');
  assert.match(page, /<button[^>]*data-pu-view-menu/, 'the menu button is in the header');
  assert.match(page, /data-pu-view="run"\s+data-pu-view-title="Run"/, 'the starter view is marked');
  assert.match(page, /<button[^>]*data-pu-panel-menu><\/button>/, 'the panel menu button is empty, so the kit draws the gear');
  const ui = fs.readFileSync(path.join(t.dir, 'gui', 'panel-ui.js'), 'utf8');
  assert.match(ui, /setAttribute\("aria-label", "Panel menu"\)/, 'the gear has a name');
  // The behavior itself was driven in Chromium when it was added; this
  // pins the contract the page and the kit share.
  for (const part of ['menu:', 'closeMenu', 'view: () => current', '"panel:view"', 'btn.hidden = views().length < 2',
    'addEventListener("hashchange"', '[data-pu-view][hidden]']) {
    assert.ok(ui.includes(part), `panel-ui.js has ${part}`);
  }
});

test('modules: --module adds one the panel loads, the brief lists and the check holds to its folder', async () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'kit-box', '--profile', 'panel', '--prefix', 'kb', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const add = (...x) => spawnSync(process.execPath, [NEW_TOOL, '--root', root, ...x], {encoding: 'utf8', env: ENV});
  const r = add('--module', 'photo-picker', '--tool', 'kit-box', '--purpose', 'Picks photos for a job.');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /TODO/, 'the panel template already has a place for views');
  for (const f of ['README.md', 'scripts/status.mjs', 'actions.mjs', 'view.html']) {
    assert.ok(fs.existsSync(path.join(t.dir, 'modules', 'photo-picker', f)), f);
  }
  const m = JSON.parse(fs.readFileSync(path.join(t.dir, 'tool.json'), 'utf8'));
  assert.deepEqual(m.modules['photo-picker'], {title: 'Photo Picker', purpose: 'Picks photos for a job.'});
  assert.deepEqual(checkTool(t.dir).fails, []);
  assert.equal(add('--module', 'photo-picker', '--tool', 'kit-box').status, 1, 'a second with the same name is refused');
  assert.equal(add('--module', 'Bad Name', '--tool', 'kit-box').status, 1);

  // The panel loads its action under the module's name, and its view.
  const core = await import(`${new URL(`file:///${path.join(t.dir, 'gui', 'panel-core.mjs').replace(/\\/g, '/')}`).href}?${Date.now()}`);
  const mods = await core.loadModules(t.dir);
  assert.deepEqual(Object.keys(mods.actions), ['photo-picker.status']);
  const argv = mods.actions['photo-picker.status']({});
  const ran = runIn(t.dir, ...argv);
  assert.equal(ran.status, 0, ran.out);
  assert.match(ran.out, /Photo Picker: Picks photos for a job\./);
  const page = mods.page(fs.readFileSync(path.join(t.dir, 'gui', 'index.html'), 'utf8'));
  assert.match(page, /data-pu-view="photo-picker" data-pu-view-title="Photo Picker"/);
  assert.match(page, /data-action="photo-picker\.status"/);
  // Register 2.9: the code check watches the module's lib/, which its
  // routes import, and a view edited after start shows on the next load.
  assert.deepEqual(mods.dirs, ['modules/photo-picker', 'modules/photo-picker/lib']);
  const viewFile = path.join(t.dir, 'modules', 'photo-picker', 'view.html');
  const viewWas = fs.readFileSync(viewFile, 'utf8');
  fs.writeFileSync(viewFile, `${viewWas}<p id="edited-after-start"></p>\n`);
  assert.match(mods.page(fs.readFileSync(path.join(t.dir, 'gui', 'index.html'), 'utf8')), /edited-after-start/);
  fs.writeFileSync(viewFile, viewWas);

  // A module's own script and routes: the page loads view.js after its
  // own script, and the panel answers the module's requests.
  fs.writeFileSync(path.join(t.dir, 'modules', 'photo-picker', 'view.js'), 'window.picked = true;\n');
  fs.writeFileSync(path.join(t.dir, 'modules', 'photo-picker', 'routes.mjs'),
      "export function handle(req, res, u) {\n  if (u.pathname !== '/api/photos') return false;\n  res.end('[]');\n  return true;\n}\n");
  const mods2 = await core.loadModules(t.dir);
  const page2 = mods2.page(fs.readFileSync(path.join(t.dir, 'gui', 'index.html'), 'utf8'));
  assert.ok(page2.indexOf('<script src="/modules/photo-picker/view.js"></script>') > page2.indexOf('window.PanelPage'),
      'view.js loads after the page script');
  const {PassThrough} = await import('node:stream');
  const reply = async (pathname) => {
    const res = new PassThrough();
    let body = '';
    res.on('data', (c) => (body += c));
    res.writeHead = () => res;
    const handled = await mods2.route({method: 'GET'}, res, new URL(pathname, 'http://localhost'));
    await new Promise((r) => (res.writableEnded ? setImmediate(r) : res.on('finish', r)));
    return {handled, body};
  };
  assert.deepEqual(await reply('/api/photos'), {handled: true, body: '[]'});
  assert.deepEqual(await reply('/modules/photo-picker/view.js'), {handled: true, body: 'window.picked = true;\n'});
  assert.equal((await mods2.route({method: 'GET'}, {}, new URL('/modules/other/view.js', 'http://localhost'))), false);

  // The brief lists it.
  assert.match(runIn(t.dir, 'scripts/brief.mjs').out, /Modules: 1[\s\S]*photo-picker: Picks photos for a job\. \(modules\/photo-picker\/README\.md\)/);

  // Each broken part fails the check.
  assert.equal(add('--module', 'order-desk', '--tool', 'kit-box').status, 0);
  const reach = path.join(t.dir, 'modules', 'order-desk', 'scripts', 'reach.mjs');
  // portability-ok: fixture
  fs.writeFileSync(reach, "import {x} from '../../photo-picker/scripts/status.mjs';\n");
  assert.ok(hasFail(checkTool(t.dir), /modules\.order-desk: modules\/order-desk\/scripts\/reach\.mjs reaches into another module/));
  fs.rmSync(reach);
  const readme = path.join(t.dir, 'modules', 'order-desk', 'README.md');
  fs.renameSync(readme, `${readme}.x`);
  assert.ok(hasFail(checkTool(t.dir), /modules\.order-desk: modules\/order-desk\/README\.md is missing/));
  fs.renameSync(`${readme}.x`, readme);
  const pagePath = path.join(t.dir, 'gui', 'index.html');
  const html = fs.readFileSync(pagePath, 'utf8');
  fs.writeFileSync(pagePath, html.replace('<!-- MODULE VIEWS -->', ''));
  assert.ok(hasFail(checkTool(t.dir), /has a view, and gui\/index\.html has no <!-- MODULE VIEWS -->/));
  fs.writeFileSync(pagePath, html);
  fs.mkdirSync(path.join(t.dir, 'modules', 'stray'));
  fs.writeFileSync(path.join(t.dir, 'modules', 'stray', 'README.md'), '# Stray\n');
  assert.ok(checkTool(t.dir).warns.some((w) => /modules\/stray is not in tool\.json "modules"/.test(w)));
  assert.deepEqual(checkTool(t.dir).fails, []);
});

test('tool-techne meets its own standard, with or without .git', () => {
  // A downloaded ZIP has no .git, and is still a working copy.
  const fails = checkTool(HERE).fails.filter((f) => !/not its own git repo/.test(f));
  assert.deepEqual(fails, []);
});

test('release ZIP: one tool-techne/ folder, and a tool made from the unzipped copy passes its check', {
  skip: !fs.existsSync(path.join(HERE, '.git')) && 'not a git repo, so there is no commit to archive',
}, () => {
  const tmp = parentFolder();
  const zip = path.join(tmp, 'tool-techne.zip');
  const a = spawnSync('git', ['archive', '--format=zip', '--prefix=tool-techne/', '-o', zip, 'HEAD'], {cwd: HERE, encoding: 'utf8'});
  assert.equal(a.status, 0, a.stderr);
  const names = extractZip(zip, tmp);
  assert.deepEqual(names.filter((n) => !n.startsWith('tool-techne/')), []);
  for (const f of ['START-HERE.md', 'AGENTS.md', 'LICENSE', 'scripts/new-tool.mjs', 'skeleton/core/tool.json']) {
    assert.ok(names.includes(`tool-techne/${f}`), `${f} is in the ZIP`);
  }
  const copy = path.join(tmp, 'tool-techne');
  const r = spawnSync(process.execPath, ['scripts/new-tool.mjs', '--name', 'from-zip', '--profile', 'page'], {cwd: copy, encoding: 'utf8', env: ENV});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(runIn(path.join(tmp, 'from-zip'), 'scripts/check.mjs').status, 0);
  const all = spawnSync(process.execPath, ['scripts/check-standard.mjs', '--all'], {cwd: copy, encoding: 'utf8'});
  assert.equal(all.status, 0, all.stdout);
  assert.match(all.stdout, /from-zip/);
  assert.doesNotMatch(all.stdout, /(OK|FAIL) {2}tool-techne\b/, '--all leaves tool-techne itself out');
});

/**
 * @return {boolean} Whether this computer has Python 3.
 */
function hasPython() {
  return [['python'], ['python3'], ['py', '-3']].some(([c, ...a]) => {
    const r = spawnSync(c, [...a, '--version'], {encoding: 'utf8'});
    return r.status === 0 && /^Python 3\./.test(`${r.stdout}${r.stderr}`.trim());
  });
}

test('a python tool meets the standard and passes its own check', {skip: !hasPython() && 'no Python 3 here'}, () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'receipt-sorter', '--profile', 'cli', '--stack', 'python',
    '--purpose', 'Sorts "receipts" into <folders> \\ by month']);
  assert.equal(t.status, 0, t.out);
  const r = checkTool(t.dir);
  assert.deepEqual(r.fails, []);
  assert.deepEqual(r.warns, []);
  assert.equal(r.manifest.purpose, 'Sorts \'receipts\' into folders  by month', 'quotes, brackets and backslashes made safe');
  assert.match(fs.readFileSync(path.join(t.dir, '.python-version'), 'utf8'), /^3\.\d+\n$/, 'version filled in');
  assert.ok(!fs.existsSync(path.join(t.dir, 'package.json')));
  assert.match(fs.readFileSync(path.join(t.dir, '.gitignore'), 'utf8'), /^__pycache__\/$/m, '.gitignore.append applied');
  const check = runIn(t.dir, 'scripts/check.mjs');
  assert.equal(check.status, 0, check.out);
  assert.match(check.out, /OK +Tests \(.*-m unittest/);

  // Missing requires-python fails.
  fs.writeFileSync(path.join(t.dir, 'pyproject.toml'), '[project]\nname = "x"\n');
  assert.ok(hasFail(checkTool(t.dir), /requires-python is not set/));
});

test('pre-commit hook: a commit with a secret is stopped, with any AI or none', () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-hook', '--profile', 'page']);
  assert.equal(t.status, 0, t.out);
  const git = (...a) => spawnSync('git', a, {cwd: t.dir, encoding: 'utf8', env: ENV});
  assert.equal(git('config', '--get', 'core.hooksPath').stdout.trim(), '.githooks');

  const awsKey = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
  fs.writeFileSync(path.join(t.dir, 'leak.js'), `const k = '${awsKey}';\n`);
  git('add', 'leak.js');
  const blocked = git('commit', '-m', 'add leak');
  assert.notEqual(blocked.status, 0, 'the commit went through');
  assert.match(blocked.stdout + blocked.stderr, /Commit stopped: a check failed/);

  fs.writeFileSync(path.join(t.dir, 'leak.js'), 'const k = process.env.KEY;\n');
  git('add', 'leak.js');
  const clean = git('commit', '-m', 'read the key from the environment');
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);

  // Turned off, the standard check says so.
  git('config', '--unset', 'core.hooksPath');
  assert.ok(checkTool(t.dir).warns.some((w) => /pre-commit hook is not turned on/.test(w)));
});

test('a tools folder inside OneDrive gets a warning', () => {
  const root = path.join(parentFolder(), 'OneDrive - Example', 'tools');
  fs.mkdirSync(root, {recursive: true});
  const t = scaffold(root, ['--name', 'synced-tool', '--profile', 'page']);
  assert.equal(t.status, 0, t.out);
  assert.match(t.out, /WARN {2}this folder is inside OneDrive/);

  const dl = path.join(parentFolder(), 'Downloads');
  fs.mkdirSync(dl);
  assert.match(scaffold(dl, ['--name', 'from-downloads', '--profile', 'page']).out, /WARN {2}this folder is inside Downloads/);
});

test('panel-core: refuses other hosts and origins, runs one job', async () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-live', '--profile', 'panel', '--prefix', 'dl', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  fs.mkdirSync(path.join(t.dir, 'data', 'acme'), {recursive: true});
  // A job that would run for a minute, to prove one-at-a-time and Stop.
  const serverFile = path.join(t.dir, 'gui', 'server.mjs');
  fs.writeFileSync(serverFile, fs.readFileSync(serverFile, 'utf8')
    .replace('const ACTIONS = {\n', 'const ACTIONS = {\n  wait: () => [\'-e\', \'setTimeout(() => {}, 60000)\'],\n'));
  const port = 4990 + Math.floor(Math.random() * 9);
  const {spawn} = await import('node:child_process');
  const http = await import('node:http');
  const server = spawn(process.execPath, ['gui/server.mjs'], {cwd: t.dir, env: {...process.env, DL_PORT: String(port)}});
  await new Promise((r) => server.stdout.once('data', r));
  const req = (method, p, headers = {}, body = '') => new Promise((resolve) => {
    const r = http.request({host: '127.0.0.1', port, method, path: p, headers}, (res) => {
      let s = '';
      res.on('data', (d) => (s += d));
      res.on('end', () => resolve({status: res.statusCode, body: s, headers: res.headers}));
    });
    r.end(body);
  });
  try {
    assert.equal((await req('GET', '/api/state', {Host: 'evil.example'})).status, 403);
    assert.equal((await req('POST', '/api/run', {Origin: 'http://evil.example'}, '{}')).status, 403);
    // Another port on this computer is another site (register 9.1).
    const status = JSON.stringify({action: 'status'});
    for (const Origin of [`http://localhost:${port + 1}`, 'http://localhost', 'null', `https://localhost:${port}`]) {
      assert.equal((await req('POST', '/api/run', {Host: `localhost:${port}`, Origin}, status)).status, 403, Origin);
    }
    for (const host of ['localhost', '127.0.0.1']) {
      const own = {Host: `${host}:${port}`, Origin: `http://${host}:${port}`};
      assert.equal((await req('POST', '/api/run', own, status)).status, 200, 'the panel\'s own page');
    }
    const {headers} = await req('GET', '/');
    assert.equal(headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(headers['x-content-type-options'], 'nosniff');
    // Names every object has are not actions, and never end the panel (9.2).
    for (const action of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
      assert.equal((await req('POST', '/api/run', {}, JSON.stringify({action}))).status, 400, action);
    }
    // An address that cannot be read: any web page may ask for it (9.3).
    for (const p of ['//', 'http://[']) assert.equal((await req('GET', p)).status, 400, p);
    assert.equal((await req('GET', '/api/state')).status, 200, 'the panel is still up');
    assert.equal((await req('POST', '/api/run', {}, JSON.stringify({action: 'status', record: '../x'}))).status, 400);
    const ok = await req('POST', '/api/run', {}, JSON.stringify({action: 'status', record: 'acme'}));
    assert.match(ok.body, /acme: 0 file\(s\)[\s\S]*\[exit 0/);

    const started = Date.now();
    const waiting = req('POST', '/api/run', {}, JSON.stringify({action: 'wait'}));
    await new Promise((r) => setTimeout(r, 500));
    assert.equal((await req('POST', '/api/run', {}, JSON.stringify({action: 'status'}))).status, 409, 'one job at a time');
    assert.equal(JSON.parse((await req('POST', '/api/stop')).body).stopped, true);
    // Windows taskkill /F ends it with code 1, which is not a failure (register 2.15).
    assert.match((await waiting).body, /\[exit stopped,/);
    assert.ok(Date.now() - started < 15_000, 'Stop ended the job, not its own timer');
  } finally {
    await req('POST', '/api/shutdown');
    server.kill();
  }
});

test('panel-core: a detached start waits for a port still held, and says so when it stays held', async () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-port', '--profile', 'panel', '--prefix', 'po', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const http = await import('node:http');
  const port = 4970 + Math.floor(Math.random() * 9);
  const env = {...ENV, PO_PORT: String(port)};
  const log = path.join(t.dir, 'gui', 'panel.log');
  const start = () => spawnSync(process.execPath, ['gui/server.mjs', '--detach'], {cwd: t.dir, env, encoding: 'utf8'});
  const hold = async () => {
    const s = http.createServer((q, r) => r.end('old'));
    await new Promise((r) => s.listen(port, '127.0.0.1', r));
    return s;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // The old panel lets go of the port two seconds after the new one starts.
  const old = await hold();
  assert.equal(start().status, 0);
  await wait(2000);
  old.closeAllConnections();
  await new Promise((r) => old.close(r));
  const ask = (p, method = 'GET') => fetch(`http://127.0.0.1:${port}${p}`, {method}).then((r) => r.status, () => 0);
  let status = 0;
  for (let i = 0; i < 20 && status !== 200; i++) {
    await wait(250);
    status = await ask('/api/code');
  }
  await ask('/api/shutdown', 'POST');
  assert.equal(status, 200, fs.readFileSync(log, 'utf8'));
  await wait(1000);
  // A port that is never let go ends in one plain sentence, not a stack.
  const other = await hold();
  try {
    assert.equal(start().status, 0);
    let text = '';
    for (let i = 0; i < 60 && !text; i++) {
      await wait(250);
      text = fs.readFileSync(log, 'utf8');
    }
    assert.match(text, new RegExp(`Port ${port} is in use`));
    assert.doesNotMatch(text, /at Server|EADDRINUSE/);
  } finally {
    other.close();
  }
});

test('panel-core: says when its code changed, and restarts on the new code', async () => {
  const root = parentFolder();
  const t = scaffold(root, ['--name', 'demo-restart', '--profile', 'panel', '--prefix', 'dr', '--node', '18']);
  assert.equal(t.status, 0, t.out);
  const serverFile = path.join(t.dir, 'gui', 'server.mjs');
  fs.writeFileSync(serverFile, fs.readFileSync(serverFile, 'utf8')
    .replace('const ACTIONS = {\n', 'const ACTIONS = {\n  wait: () => [\'-e\', \'setTimeout(() => {}, 60000)\'],\n'));
  const libDir = path.join(t.dir, 'lib');
  fs.mkdirSync(libDir);
  fs.writeFileSync(path.join(libDir, 'helper.mjs'), 'export const x = 1;\n');
  fs.utimesSync(path.join(libDir, 'helper.mjs'), new Date(1000), new Date(1000));
  const port = 4980 + Math.floor(Math.random() * 9);
  const {spawn} = await import('node:child_process');
  const http = await import('node:http');
  const server = spawn(process.execPath, ['gui/server.mjs', '--no-open'], {cwd: t.dir, env: {...process.env, DR_PORT: String(port)}});
  await new Promise((r) => server.stdout.once('data', r));
  const req = (method, p, body = '') => new Promise((resolve, reject) => {
    const r = http.request({host: '127.0.0.1', port, method, path: p}, (res) => {
      let s = '';
      res.on('data', (d) => (s += d));
      res.on('end', () => resolve({status: res.statusCode, body: s}));
    });
    r.on('error', reject);
    r.end(body);
  });
  const changed = async () => JSON.parse((await req('GET', '/api/code')).body).changed;
  try {
    assert.deepEqual(await changed(), []);
    const page = await req('GET', '/feedback.js');
    assert.equal(page.status, 200);
    assert.match(page.body, /window\.PanelFeedback/);
    const ui = await req('GET', '/panel-ui.js');
    assert.equal(ui.status, 200);
    assert.match(ui.body, /window\.PanelUI/);
    const tokens = await req('GET', '/tokens.css');
    assert.equal(tokens.status, 200);
    assert.match(tokens.body, /--background-inverse: light-dark\(/);
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(serverFile, later, later);
    assert.deepEqual(await changed(), ['gui/server.mjs']);
    // Register 2.8: a watched folder moved away counts as changed, and the
    // check still answers 200 rather than failing on every poll.
    fs.renameSync(libDir, path.join(t.dir, 'lib-moved'));
    const code = await req('GET', '/api/code');
    assert.equal(code.status, 200, 'the check answers after a folder moves');
    assert.deepEqual(JSON.parse(code.body).changed, ['lib/ (moved or removed)', 'gui/server.mjs']);
    fs.renameSync(path.join(t.dir, 'lib-moved'), libDir);
    fs.utimesSync(path.join(libDir, 'helper.mjs'), new Date(1000), new Date(1000));

    const waiting = req('POST', '/api/run', JSON.stringify({action: 'wait'}));
    await new Promise((r) => setTimeout(r, 500));
    assert.equal((await req('POST', '/api/restart')).status, 409, 'no restart while a job runs');
    await req('POST', '/api/stop');
    await waiting;

    assert.equal((await req('POST', '/api/restart')).status, 200);
    await new Promise((r) => server.once('exit', r));
    let fresh = null;
    for (let i = 0; i < 40 && fresh === null; i++) {
      await new Promise((r) => setTimeout(r, 250));
      fresh = await changed().catch(() => null);
    }
    assert.deepEqual(fresh, [], 'the new copy answers and has no changed code');
  } finally {
    await req('POST', '/api/shutdown').catch(() => {});
    server.kill();
  }
});

test('the Node.js floor is the same in every file that names it (register 3.2)', () => {
  const read = (file) => fs.readFileSync(path.join(HERE, file), 'utf8');
  assert.match(NODE_FLOOR, /^\d+\.\d+\.\d+$/, 'an exact release');
  assert.equal(JSON.parse(read('package.json')).engines.node, `>=${NODE_FLOOR}`);
  assert.equal(read('.nvmrc').trim(), NODE_FLOOR);
  for (const file of ['README.md', 'START-HERE.md', 'ARCHITECTURE.md', 'GOING-FURTHER.md', 'TOOL-STANDARD.md',
    '.github/workflows/check.yml', 'skeleton/core/.github/workflows/check.yml']) {
    assert.ok(read(file).includes(NODE_FLOOR), `${file} must name Node.js ${NODE_FLOOR}`);
  }
});
