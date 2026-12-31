/**
 * The checkable parts of TOOL-STANDARD.md, as functions.
 *
 * Each finding is a FAIL (the tool does not meet the standard, or something
 * has drifted that will bite) or a WARN (judgment the person should see).
 * Nothing here changes a file.
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const STANDARD = 4;
export const INSTALL_SCOPES = ['tool', 'parent', 'user', 'none'];
// Each tool with a port (a panel or an app) owns a hundred of ports (4900 to
// 4999, then 5100 to 5199...): an app can add services beside its main
// port, and no two tools sit a digit apart, where one is easily mistaken for
// the other. A tool already alone in a lower hundred (4870) keeps it.
export const PORT_START = 4900;
export const AGENTS_MD_MAX_LINES = 250;
/**
 * Size budgets, in KB, for the documents a session is pointed at first.
 * Set from the spread across six real tools (2026-11-11): ROADMAP 4 to 133
 * KB, the register 11 to 290 KB. Over budget is a warning; a tool raises
 * its own with tool.json docMaxKB and says why in its ROADMAP decisions.
 * kit/brief.mjs keeps the same numbers.
 */
export const DOC_MAX_KB = {roadmap: 40, register: 150};
/** Ticked boxes ROADMAP may hold before finished work is reported. */
export const ROADMAP_MAX_TICKED = 10;
/** Decisions must be among ROADMAP's first this-many sections. */
export const DECISIONS_WITHIN = 3;

/**
 * Splits ROADMAP into its Decisions section and the rest. Decisions grow
 * for as long as a tool lives and are searched, not read whole (the brief
 * prints only their count), so the ROADMAP budget measures the rest.
 * kit/brief.mjs keeps the same rule.
 * @param {string} text ROADMAP's text.
 * @return {{working: string, decisions: string}} The text outside the
 *     first "## ...Decisions..." section, and that section.
 */
export function splitDecisions(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^## .*decision/i.test(l));
  if (start < 0) {
    return {working: text, decisions: ''};
  }
  const rel = lines.slice(start + 1).findIndex((l) => /^## /.test(l));
  const end = rel < 0 ? lines.length : start + 1 + rel;
  return {
    working: [...lines.slice(0, start), ...lines.slice(end)].join('\n'),
    decisions: lines.slice(start, end).join('\n'),
  };
}

/**
 * @param {string} text An ARCHITECTURE.md.
 * @return {boolean} Whether its "Design" section says anything: a table row
 *     filled in, past the header, with no bracketed placeholder left in it.
 */
export function hasDesign(text) {
  const at = text.search(/^## Design\b.*$/m);
  if (at === -1) return false;
  const section = text.slice(at).split(/\r?\n/).slice(1);
  const end = section.findIndex((l) => /^## /.test(l));
  const rows = (end === -1 ? section : section.slice(0, end))
    .filter((l) => /^\|/.test(l) && !/^\|[\s|:-]+$/.test(l)).slice(1);
  return rows.some((l) => !/\[[^\]]+\](?!\()/.test(l));
}

/**
 * Sizes and ticked boxes of a tool's session documents.
 * @param {string} dir A tool folder.
 * @param {?Object} m Its manifest.
 * @return {{agentsLines: number, roadmapKB: number, decisionsKB: number,
 *     registerKB: number, ticked: number, decisionsAt: number}} roadmapKB
 *     leaves out the Decisions section, which decisionsKB measures;
 *     decisionsAt is the 1-based section number of the Decisions heading,
 *     or 0 when there is none.
 */
export function docStats(dir, m) {
  const docs = (m && m.docs) || {};
  const at = (rel) => path.join(dir, String(rel || '').split('#')[0]);
  const kb = (rel) => (rel ? Math.round(Buffer.byteLength(readText(at(rel))) / 1024) : 0);
  const road = docs.roadmap ? readText(at(docs.roadmap)) : '';
  const heads = road.split('\n').filter((l) => /^## /.test(l));
  const {working, decisions} = splitDecisions(road);
  return {
    agentsLines: docs.agents ? readText(at(docs.agents)).split('\n').length : 0,
    roadmapKB: Math.round(Buffer.byteLength(working) / 1024),
    decisionsKB: Math.round(Buffer.byteLength(decisions) / 1024),
    registerKB: kb(docs.register),
    ticked: (road.match(/^\s*[-*] \[[xX]\]/gm) || []).length,
    decisionsAt: heads.findIndex((h) => /decision/i.test(h)) + 1,
  };
}

/**
 * How a tool is used. Plain-language labels are what START-HERE.md asks.
 */
export const PROFILES = {
  page: 'a page you open in your browser',
  panel: 'a dashboard with buttons that runs tasks on your computer',
  cli: 'commands you type',
  app: 'a service that runs all the time',
};

/**
 * What a tool is written in. Each stack lists the profiles it supports,
 * the first being its default, and the test command its tools start with.
 * A new stack is a folder in stacks/ plus an entry here.
 */
export const STACKS = {
  static: {profiles: ['page'], test: 'node --test', label: 'HTML, CSS and JavaScript, nothing to install'},
  node: {profiles: ['cli', 'panel', 'app'], test: 'node --test', label: 'Node.js'},
  python: {profiles: ['cli', 'app'], test: '{python} -m unittest discover -s tests -t .', label: 'Python'},
};

/**
 * The oldest Node.js tools are made for, and the oldest Python. An exact
 * release: 26 before 26.15.1 has a critical flaw (CVE-2026-143945).
 */
export const NODE_FLOOR = '26.15.1';
export const PYTHON_FLOOR = '3.10';

/**
 * @param {string} profile A profile.
 * @return {string|undefined} The first stack that supports it.
 */
export function defaultStack(profile) {
  return Object.keys(STACKS).find((s) => STACKS[s].profiles.includes(profile));
}

/** Where the shared kit lives, and where each module lands in a tool. */
export const KIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'kit');
export const KIT = {
  'check': 'scripts/check.mjs',
  'check-secrets': 'scripts/check-secrets.mjs',
  'check-colors': 'scripts/check-colors.mjs',
  'install': 'scripts/install.mjs',
  'lint-register-table': 'scripts/lint-register.mjs',
  'lint-register-fields': 'scripts/lint-register.mjs',
  'setup-check': 'scripts/hooks/setup-check.mjs',
  'tool-guard': 'scripts/hooks/tool-guard.mjs',
  'panel-core': 'gui/panel-core.mjs',
  'panel-feedback': 'gui/feedback.js',
  'panel-ui': 'gui/panel-ui.js',
  'panel-tokens': 'gui/tokens.css',
  'check-panel': 'scripts/check-panel.mjs',
  'release': 'scripts/release.mjs',
  'brief': 'scripts/brief.mjs',
  'lint-portability': 'scripts/lint-portability.mjs',
  'public-address': 'lib/public-address.mjs',
  'problem-log': 'gui/problem-log.mjs',
  'problem-report': 'gui/problem-report.js',
  'problem-list': 'scripts/problems.mjs',
};
/**
 * @param {string} module A kit module name.
 * @return {string} Its source file in kit/, named for the module with the
 *     extension of where it lands (.mjs, or .js for page code).
 */
export function kitFile(module) {
  return `${module}${path.extname(KIT[module] || '.mjs')}`;
}
/**
 * Every tool carries these. The register lint is required too, but may be
 * one of the two kit modules or the tool's own (one that also counts the
 * tool's own numbers), so it is checked as a file, not a kit entry.
 */
export const KIT_REQUIRED = ['check', 'check-secrets', 'install'];
/** What a new tool starts with. */
export const KIT_DEFAULT = ['check', 'check-secrets', 'install', 'lint-register-table', 'setup-check', 'release', 'brief', 'lint-portability'];
/** Required from standard 3: no code depends on a file outside the folder. */
export const KIT_REQUIRED_3 = ['lint-portability'];

/** Files that point other AI assistants at AGENTS.md. */
export const AI_POINTERS = ['CLAUDE.md', 'GEMINI.md', '.github/copilot-instructions.md'];

/**
 * Compares a tool's kit copies with the kit.
 * @param {string} dir A tool folder.
 * @param {!Array<string>} modules The kit modules its tool.json lists.
 * @return {!Array<{module: string, dest: string, state: string}>} One entry
 *     per module: 'same', 'differs', 'missing' or 'unknown'.
 */
export function kitState(dir, modules) {
  return modules.map((module) => {
    const dest = KIT[module];
    if (!dest) return {module, dest: '', state: 'unknown'};
    const mine = path.join(dir, dest);
    if (!fs.existsSync(mine)) return {module, dest, state: 'missing'};
    const same = readText(mine) === readText(path.join(KIT_DIR, kitFile(module)));
    return {module, dest, state: same ? 'same' : 'differs'};
  });
}

/**
 * @param {string} file Path.
 * @return {string} Its text with line endings normalized, or '' if absent.
 */
function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
}

/**
 * @param {string} dir A tool folder.
 * @return {?Object} Its parsed tool.json, or null when there is none.
 * @throws {Error} When tool.json exists but is not valid JSON.
 */
export function readManifest(dir) {
  const file = path.join(dir, 'tool.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new Error(`tool.json is not valid JSON: ${e.message}`);
  }
}

/** A tool's state. Frozen and archived tools are left out of --all work. */
export const STATUSES = ['active', 'frozen', 'archived'];

/**
 * A tool's status from its tool.json: "active" when unset or unreadable.
 * @param {string} dir A tool folder.
 * @return {string} active, frozen or archived.
 */
export function statusOf(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'tool.json'), 'utf8').replace(/^\uFEFF/, ''));
    return STATUSES.includes(m.status) ? m.status : 'active';
  } catch {
    return 'active';
  }
}

/**
 * Every immediate subfolder of root that has a tool.json. Frozen and
 * archived tools are left out unless asked for, so syncs, upgrades and
 * hooks never write into a tool nobody is working on.
 * @param {string} root The folder that holds the tools.
 * @param {{resting: (boolean|undefined)}=} opts resting: include frozen
 *     and archived tools too.
 * @return {!Array<string>} Absolute tool folders, sorted.
 */
export function discover(root, {resting = false} = {}) {
  return fs
    .readdirSync(root, {withFileTypes: true})
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'tool.json')))
    .map((d) => path.join(root, d.name))
    .filter((d) => resting || statusOf(d) === 'active')
    .sort();
}

/**
 * @param {number} port A port.
 * @return {number} The first port of the hundred it sits in.
 */
export function hundredOf(port) {
  return Math.floor(port / 100) * 100;
}

/**
 * The first port of the next hundred no tool uses, for a new panel or app.
 * Round thousands (5000, 6000, 8000...) are skipped: other software claims
 * them by default.
 * @param {!Array<number>} used Ports already taken, by any tool.
 * @return {number} The new tool's port.
 */
export function nextPort(used) {
  const taken = new Set(used.map(hundredOf));
  let p = PORT_START;
  while (taken.has(p) || p % 1000 === 0) p += 100;
  return p;
}

/**
 * @param {string} dir A tool folder.
 * @return {!Object} The hooks in its .claude/settings.json, keyed by event.
 */
function hooksOf(dir) {
  try {
    return JSON.parse(readText(path.join(dir, '.claude', 'settings.json'))).hooks || {};
  } catch {
    return {};
  }
}

/**
 * Checks one tool against the standard.
 * @param {string} dir The tool folder.
 * @param {{ports: !Map<number, string>,
 *     hundreds: (!Map<number, !Array<{name: string, profile: string}>>|undefined)}=} ctx
 *     Ports claimed by other tools, and which tools sit in each hundred,
 *     for the checks across the parent folder.
 * @return {{dir: string, name: string, fails: !Array<string>,
 *     warns: !Array<string>, manifest: ?Object}} The findings.
 */
export function checkTool(dir, ctx = {ports: new Map()}) {
  const fails = [];
  const warns = [];
  const folder = path.basename(dir);
  let m;
  try {
    m = readManifest(dir);
  } catch (e) {
    return {dir, name: folder, fails: [e.message], warns, manifest: null};
  }
  if (!m) return {dir, name: folder, fails: ['no tool.json'], warns, manifest: null};
  const name = m.name || folder;
  const at = (p) => path.join(dir, String(p).split('#')[0]);

  // Manifest shape.
  for (const k of ['name', 'title', 'purpose', 'profile', 'stack', 'docs', 'check']) {
    if (m[k] === undefined || m[k] === '') fails.push(`tool.json: "${k}" is missing`);
  }
  if (typeof m.standard !== 'number') fails.push('tool.json: "standard" must be a number');
  else if (m.standard < STANDARD) {
    warns.push(`meets standard ${m.standard}; the current one is ${STANDARD}: run node tool-techne/scripts/upgrade.mjs ${folder}`);
  }
  if (m.name && m.name !== folder) warns.push(`tool.json name "${m.name}" differs from the folder "${folder}"`);
  if (m.status !== undefined && !STATUSES.includes(m.status)) fails.push(`tool.json: status must be one of ${STATUSES.join(', ')}`);
  if (m.profile && !PROFILES[m.profile]) fails.push(`tool.json: profile must be one of ${Object.keys(PROFILES).join(', ')}`);
  if (m.stack && !STACKS[m.stack]) {
    fails.push(`tool.json: stack must be one of ${Object.keys(STACKS).join(', ')}`);
  } else if (m.stack && PROFILES[m.profile] && !STACKS[m.stack].profiles.includes(m.profile)) {
    fails.push(`tool.json: the ${m.stack} stack does not support the ${m.profile} profile (it supports ${STACKS[m.stack].profiles.join(', ')})`);
  }

  // Own repo, and a parent repo does not track it.
  if (!fs.existsSync(path.join(dir, '.git'))) fails.push('not its own git repo (no .git)');
  const parent = path.dirname(dir);
  if (fs.existsSync(path.join(parent, '.git'))) {
    const r = spawnSync('git', ['-C', parent, 'check-ignore', '-q', `${folder}/`], {encoding: 'utf8'});
    if (r.status === 1) fails.push(`the parent folder's repo would track it: add "${folder}/" to ${path.join(parent, '.gitignore')}`);
  }

  // Docs.
  const docs = m.docs || {};
  for (const [key, rel] of Object.entries(docs)) {
    if (rel && !fs.existsSync(at(rel))) fails.push(`docs.${key}: ${rel} does not exist`);
  }
  for (const key of ['readme', 'runbook', 'architecture', 'roadmap', 'agents', 'register']) {
    if (!docs[key]) fails.push(`docs.${key} is not set`);
  }
  if (m.shared && !docs.security) fails.push('shared tool: docs.security (SECURITY.md) is required');
  if (docs.agents) {
    const lines = readText(at(docs.agents)).split('\n').length;
    // A tool can set its own limit, with a reason, when its rules are
    // genuinely needed most sessions (a complex tool has more of them).
    const max = Number.isInteger(m.agentsMaxLines) ? m.agentsMaxLines : AGENTS_MD_MAX_LINES;
    if (lines > max) {
      warns.push(`${docs.agents} is ${lines} lines (over ${max}): it loads every session; move detail to ARCHITECTURE, or set tool.json agentsMaxLines with a reason`);
    }
  }
  if (docs.roadmap && !/^#+ .*decision/im.test(readText(at(docs.roadmap)))) {
    warns.push(`${docs.roadmap} has no "Decisions" heading`);
  }
  // The design guide, and a design written down by the tools whose choices
  // are the hardest to undo (§14).
  if (m.standard >= 4) {
    // tool-techne itself holds the source, not a copy.
    if (!['guides', 'skeleton/core/guides'].some((g) => fs.existsSync(at(`${g}/design-choices.md`)))) {
      warns.push('no guides/design-choices.md: nothing asks for a design choice when the tool grows');
    }
    if (m.profile === 'app' && docs.architecture && !hasDesign(readText(at(docs.architecture)))) {
      warns.push(`${docs.architecture} has no design written under "## Design": follow guides/design-choices.md with the person`);
    }
  }
  // Session documents stay small enough to start from (§5).
  const stats = docStats(dir, m);
  const budget = {...DOC_MAX_KB, ...(m.docMaxKB && typeof m.docMaxKB === 'object' ? m.docMaxKB : {})};
  if (m.docMaxKB !== undefined && !(m.docMaxKB && typeof m.docMaxKB === 'object' &&
      Object.entries(m.docMaxKB).every(([k, v]) => k in DOC_MAX_KB && Number.isInteger(v) && v > 0))) {
    fails.push(`tool.json: "docMaxKB" takes whole numbers for ${Object.keys(DOC_MAX_KB).join(' and ')}`);
  }
  if (docs.roadmap && stats.roadmapKB > budget.roadmap) {
    warns.push(`${docs.roadmap} is ${stats.roadmapKB} KB without its Decisions (over ${budget.roadmap}): keep where to start, next steps and known gaps; delete finished work (git keeps it), or set tool.json docMaxKB with a reason`);
  }
  if (docs.register && stats.registerKB > budget.register) {
    warns.push(`${docs.register} is ${stats.registerKB} KB (over ${budget.register}): sessions should start from scripts/brief.mjs, not the whole file; set tool.json docMaxKB with a reason`);
  }
  if (docs.roadmap && stats.ticked > ROADMAP_MAX_TICKED) {
    warns.push(`${docs.roadmap} holds ${stats.ticked} ticked boxes (over ${ROADMAP_MAX_TICKED}): finished work is deleted, not kept as history`);
  }
  if (docs.roadmap && stats.decisionsAt > DECISIONS_WITHIN) {
    warns.push(`${docs.roadmap}: Decisions is section ${stats.decisionsAt}; it belongs among the first ${DECISIONS_WITHIN}, after "Start here"`);
  }

  // Every AI assistant finds AGENTS.md.
  for (const p of AI_POINTERS) {
    const text = readText(path.join(dir, p));
    if (!text) warns.push(`no ${p}: that AI assistant will not find AGENTS.md on its own`);
    else if (!text.includes('AGENTS.md')) warns.push(`${p} does not point at AGENTS.md`);
  }
  if (!readText(path.join(dir, 'CLAUDE.md')).match(/^@AGENTS\.md\s*$/m)) {
    warns.push('CLAUDE.md does not import AGENTS.md with an "@AGENTS.md" line');
  }

  // Register and its gate.
  const hooks = hooksOf(dir);
  if (docs.register && !fs.existsSync(path.join(dir, 'scripts', 'lint-register.mjs'))) {
    fails.push('no scripts/lint-register.mjs: the register is not checked');
  }
  if (docs.register && !JSON.stringify(hooks.Stop || []).includes('lint-register')) {
    fails.push('no Stop hook running lint-register in .claude/settings.json');
  }
  if (m.agentsMaxLines !== undefined && !(Number.isInteger(m.agentsMaxLines) && m.agentsMaxLines > 0)) {
    fails.push('tool.json: "agentsMaxLines" must be a whole number');
  }
  if (m.releaseExclude !== undefined && !(Array.isArray(m.releaseExclude) && m.releaseExclude.every((x) => typeof x === 'string'))) {
    fails.push('tool.json: "releaseExclude" must be a list of path patterns');
  }
  if (m.releaseFolder !== undefined && !(typeof m.releaseFolder === 'string' && /^[\w][\w -]*$/.test(m.releaseFolder))) {
    fails.push('tool.json: "releaseFolder" must be one folder name, letters, digits, spaces and hyphens');
  }
  if (m.releaseTop !== undefined && !(m.releaseFolder && Array.isArray(m.releaseTop) && m.releaseTop.every((x) => typeof x === 'string'))) {
    fails.push('tool.json: "releaseTop" must be a list of files, and needs "releaseFolder"');
  }
  if (Array.isArray(m.kit) && m.kit.includes('release') && !/^\/?dist\/?$/m.test(readText(path.join(dir, '.gitignore')))) {
    warns.push('the release script builds into dist/, and .gitignore does not list it');
  }
  if (m.secretsIgnore !== undefined && !(Array.isArray(m.secretsIgnore) && m.secretsIgnore.every((s) => typeof s === 'string'))) {
    fails.push('tool.json: "secretsIgnore" must be a list of path patterns');
  }
  if (m.setupExtra !== undefined) {
    if (!Array.isArray(m.setupExtra)) fails.push('tool.json: "setupExtra" must be a list of script paths');
    else {
      for (const s of m.setupExtra) {
        if (!fs.existsSync(path.join(dir, String(s)))) fails.push(`setupExtra: ${s} does not exist`);
      }
    }
  }

  // The check command exists.
  const pkg = (() => {
    try {
      return JSON.parse(readText(path.join(dir, 'package.json')));
    } catch {
      return null;
    }
  })();
  const check = String(m.check || '').trim();
  const npmRun = /^npm run (\S+)$/.exec(check);
  const nodeRun = /^node (\S+\.m?js)\b/.exec(check);
  if (npmRun && !(pkg && pkg.scripts && pkg.scripts[npmRun[1]])) {
    fails.push(`check is "${m.check}" but package.json has no "${npmRun[1]}" script`);
  }
  if (nodeRun && !fs.existsSync(path.join(dir, nodeRun[1]))) {
    fails.push(`check is "${m.check}" but ${nodeRun[1]} does not exist`);
  }

  // Runtime pinned, per stack.
  if (m.stack === 'node') {
    if (!(pkg && pkg.engines && pkg.engines.node)) fails.push('package.json: engines.node is not set');
    if (!fs.existsSync(path.join(dir, '.nvmrc'))) warns.push('no .nvmrc');
  }
  if (m.stack === 'python') {
    if (!/requires-python\s*=/.test(readText(path.join(dir, 'pyproject.toml')))) {
      fails.push('pyproject.toml: requires-python is not set');
    }
    if (!fs.existsSync(path.join(dir, '.python-version'))) warns.push('no .python-version');
  }

  // On GitHub: dependency updates as pull requests, and the full check on
  // every push, so an update that breaks a test is red before it is merged.
  const dependabot = readText(path.join(dir, '.github', 'dependabot.yml'));
  if (!dependabot) {
    warns.push('no .github/dependabot.yml: pinned packages are never updated, even with a known security problem');
  } else {
    const deps = pkg && Object.keys({...pkg.dependencies, ...pkg.devDependencies}).length;
    const needs = m.stack === 'node' && deps ? 'npm'
      : m.stack === 'python' && readText(path.join(dir, 'requirements.txt')).trim() ? 'pip' : null;
    if (needs && !new RegExp(`package-ecosystem:\\s*"?${needs}"?`).test(dependabot)) {
      warns.push(`.github/dependabot.yml has no ${needs} entry: the tool's packages are never updated`);
    }
  }
  if (!fs.existsSync(path.join(dir, '.github', 'workflows', 'check.yml'))) {
    warns.push('no .github/workflows/check.yml: a Dependabot pull request goes green without the tests being run');
  }

  // The pre-commit hook runs the quick check with any AI, or none.
  if (!readText(path.join(dir, '.githooks', 'pre-commit')).includes('check.mjs')) {
    warns.push('no .githooks/pre-commit running scripts/check.mjs: commits are not checked unless someone remembers');
  } else if (fs.existsSync(path.join(dir, '.git'))) {
    const hp = spawnSync('git', ['config', '--get', 'core.hooksPath'], {cwd: dir, encoding: 'utf8'}).stdout.trim();
    if (hp !== '.githooks') warns.push('the pre-commit hook is not turned on here: run node scripts/install.mjs');
  }
  if (!JSON.stringify(hooks.SessionStart || []).match(/setup-check|install\.mjs/)) {
    warns.push('no SessionStart setup check: a cold copy will not say what is missing');
  }

  // Port.
  if (m.port !== null && m.port !== undefined) {
    if (!Number.isInteger(m.port)) fails.push('tool.json: port must be a whole number or null');
    else if (ctx.ports.has(m.port) && ctx.ports.get(m.port) !== name) {
      fails.push(`port ${m.port} is also claimed by ${ctx.ports.get(m.port)}`);
    } else {
      const h = hundredOf(m.port);
      const range = `${h} to ${h + 99}`;
      const others = ((ctx.hundreds && ctx.hundreds.get(h)) || []).filter((t) => t.name !== name);
      if (others.length) {
        fails.push(`each tool with a port owns its hundred, and ${range} also holds ${others.map((t) => t.name).join(', ')}. Move one to the first port of a free hundred`);
      }
    }
  } else if (m.profile === 'panel' || m.profile === 'app') {
    fails.push(`${m.profile} profile needs a port`);
  }

  // Commands: prefix, and installed copies that match their source.
  const cmd = m.commands;
  if (cmd && cmd.prefix) {
    const src = path.join(dir, 'commands');
    if (!fs.existsSync(src)) {
      fails.push('commands.prefix is set but there is no commands/ folder');
    } else {
      const files = fs.readdirSync(src).filter((f) => f.endsWith('.md'));
      for (const f of files) {
        if (!f.startsWith(`${cmd.prefix}-`)) fails.push(`commands/${f} does not start with "${cmd.prefix}-"`);
      }
      if (cmd.install && !INSTALL_SCOPES.includes(cmd.install)) {
        fails.push(`commands.install must be one of ${INSTALL_SCOPES.join(', ')}`);
      }
      const dests = [];
      if (['tool', 'parent'].includes(cmd.install)) dests.push(path.join(dir, '.claude', 'commands'));
      if (cmd.install === 'parent') dests.push(path.join(parent, '.claude', 'commands'));
      for (const d of dests) {
        const stale = files.filter((f) => readText(path.join(d, f)) !== readText(path.join(src, f)));
        if (stale.length) {
          fails.push(
            `${stale.length} installed command(s) in ${path.relative(parent, d) || d} differ from commands/ ` +
              `(${stale.join(', ')}): run node scripts/install.mjs`,
          );
        }
      }
    }
  }

  // A panel has a command that starts it and opens it in the browser. A
  // frozen or archived tool is left as it is.
  if (m.profile === 'panel' && statusOf(dir) === 'active') {
    const file = `${(cmd && cmd.prefix) || '<prefix>'}-panel.md`;
    const text = cmd && cmd.prefix ? readText(path.join(dir, 'commands', file)) : '';
    if (!text) fails.push(`a panel needs commands/${file}, the command that starts it and opens it in the browser`);
    else if (!text.includes(`Start-Process http://localhost:${m.port}`)) {
      fails.push(`commands/${file} does not open the panel in the browser: copy step 4 from tool-techne/profiles/panel/commands/, with port ${m.port}`);
    }
  }

  // Vendored copies and outside reads.
  for (const v of m.vendored || []) {
    if (!v.path || !v.from) {
      fails.push('vendored entries need "path" and "from"');
      continue;
    }
    if (!fs.existsSync(at(v.path))) {
      fails.push(`vendored ${v.path} does not exist`);
      continue;
    }
    const from = path.resolve(dir, v.from);
    // A source that is not on this computer at all (its folder is missing)
    // is normal in a handed-over copy. A folder that exists without the file
    // means the source moved or was renamed.
    if (!fs.existsSync(from)) {
      if (fs.existsSync(path.dirname(from))) warns.push(`vendored ${v.path}: its source ${v.from} is gone`);
    }
    else if (!v.forked && readText(from) !== readText(at(v.path))) {
      warns.push(`vendored ${v.path} differs from ${v.from}: run node tool-techne/scripts/vendor.mjs sync ${folder}, or mark it "forked": true`);
    }
  }
  // A read is a path, or {path, by, why}: the files that read it and why
  // the tool still works without it, which lint-portability accepts.
  if (m.reads !== undefined && !Array.isArray(m.reads)) fails.push('tool.json: "reads" must be a list');
  for (const r of Array.isArray(m.reads) ? m.reads : []) {
    const p = typeof r === 'string' ? r : r && r.path;
    if (typeof r !== 'string' && !(r && typeof r === 'object' && typeof r.path === 'string' &&
        Array.isArray(r.by) && typeof r.why === 'string' && r.why.trim())) {
      fails.push(`reads: ${JSON.stringify(r)} must be a path or {"path", "by": [files], "why"}`);
      continue;
    }
    if (!fs.existsSync(path.resolve(dir, p))) warns.push(`reads: ${p} does not exist`);
    for (const b of typeof r === 'string' ? [] : r.by) {
      if (!fs.existsSync(at(b))) warns.push(`reads ${p}: "by" names ${b}, which does not exist`);
    }
  }
  if (m.portabilitySkip !== undefined &&
      !(Array.isArray(m.portabilitySkip) && m.portabilitySkip.every((d) => typeof d === 'string'))) {
    fails.push('tool.json: "portabilitySkip" must be a list of folders');
  }

  // Kit modules: the required ones are listed, each copy matches the kit,
  // and two may not share a path.
  if (m.kit !== undefined && !Array.isArray(m.kit)) fails.push('tool.json: "kit" must be a list of module names');
  const kit = Array.isArray(m.kit) ? m.kit : [];
  for (const k of KIT_REQUIRED) {
    if (!kit.includes(k)) fails.push(`kit: every tool uses "${k}", and tool.json does not list it`);
  }
  if (m.standard >= 3) {
    for (const k of KIT_REQUIRED_3) {
      if (!kit.includes(k)) fails.push(`kit: standard 3 requires "${k}", and tool.json does not list it`);
    }
  }
  const dests = kit.map((k) => KIT[k]).filter(Boolean);
  if (new Set(dests).size !== dests.length) fails.push('tool.json: two kit modules write the same file');
  for (const k of kitState(dir, kit)) {
    if (k.state === 'unknown') fails.push(`kit: no module named "${k.module}" (known: ${Object.keys(KIT).join(', ')})`);
    else if (k.state !== 'same') {
      fails.push(`kit: ${k.dest} ${k.state === 'missing' ? 'is missing' : 'differs from the kit'}: run node tool-techne/scripts/kit.mjs sync ${path.basename(dir)}`);
    }
  }

  // Colors: a tool that carries check-colors keeps every color value in
  // its token block. Run here so the tools check fails on it.
  if (kit.includes('check-colors') && fs.existsSync(path.join(dir, KIT['check-colors']))) {
    const r = spawnSync(process.execPath, [KIT['check-colors']], {cwd: dir, encoding: 'utf8'});
    if (r.status !== 0) {
      const n = (/(\d+) color value/.exec(r.stdout) || [])[1] || 'some';
      fails.push(`colors: ${n} color value(s) outside the token block: run node scripts/check-colors.mjs in ${folder}`);
    }
  }

  // Modules: each listed one has its folder and guide, a view has a place
  // in the page, and none reaches into another's folder.
  if (m.modules !== undefined) {
    if (!m.modules || typeof m.modules !== 'object' || Array.isArray(m.modules)) {
      fails.push('tool.json: "modules" must be an object of name: {"title", "purpose"}');
    } else {
      const names = Object.keys(m.modules);
      const page = readText(path.join(dir, 'gui', 'index.html'));
      for (const name of names) {
        const mod = m.modules[name];
        const mdir = path.join(dir, 'modules', name);
        if (!/^[a-z][a-z0-9-]{0,62}$/.test(name)) fails.push(`modules: "${name}" must be lowercase letters, digits and hyphens`);
        if (!mod || typeof mod.purpose !== 'string' || !mod.purpose.trim()) fails.push(`modules.${name}: "purpose" is missing`);
        if (!fs.existsSync(path.join(mdir, 'README.md'))) fails.push(`modules.${name}: modules/${name}/README.md is missing`);
        if (fs.existsSync(path.join(mdir, 'view.html')) && !page.includes('<!-- MODULE VIEWS -->')) {
          fails.push(`modules.${name} has a view, and gui/index.html has no <!-- MODULE VIEWS --> to put it in`);
        }
        const others = names.filter((n) => n !== name).map((n) => n.replace(/[-]/g, '\\-'));
        if (!others.length || !fs.existsSync(mdir)) continue;
        const reach = new RegExp(`(['"\`])[^'"\`]*(?:modules/|\\.\\./)(?:${others.join('|')})/`);
        const code = (d) => fs.readdirSync(d, {withFileTypes: true}).flatMap((e) => {
          const p = path.join(d, e.name);
          if (e.isDirectory()) return e.name === 'node_modules' ? [] : code(p);
          return /\.(mjs|cjs|js|ts|py)$/.test(e.name) ? [p] : [];
        });
        for (const f of code(mdir)) {
          if (readText(f).split('\n').some((l) => reach.test(l))) {
            fails.push(`modules.${name}: ${path.relative(dir, f).split(path.sep).join('/')} reaches into another module; move what both need to scripts/lib/`);
          }
        }
      }
      const mroot = path.join(dir, 'modules');
      if (fs.existsSync(mroot)) {
        for (const e of fs.readdirSync(mroot, {withFileTypes: true})) {
          if (e.isDirectory() && !names.includes(e.name) && fs.existsSync(path.join(mroot, e.name, 'README.md'))) {
            warns.push(`modules/${e.name} is not in tool.json "modules"`);
          }
        }
      }
    }
  }

  // Guard.
  if (m.guard) {
    if (!fs.existsSync(path.join(dir, 'scripts', 'hooks', 'tool-guard.mjs'))) fails.push('guard is set but scripts/hooks/tool-guard.mjs is missing');
    if (!JSON.stringify(hooks.PreToolUse || []).includes('tool-guard')) fails.push('guard is set but no PreToolUse hook runs tool-guard');
  } else if (m.shared && m.guard !== false) {
    // null is undecided and warns; false is the person's decided no.
    warns.push('shared tool without the edit guard: one-off fixes can turn into tool changes (set "guard": false if that is decided)');
  }

  return {dir, name, fails, warns, manifest: m};
}

/**
 * Checks every tool under root, including port clashes across tools.
 * @param {string} root The folder that holds the tools.
 * @return {!Array<!Object>} One result per tool, as checkTool returns.
 */
export function checkAll(root) {
  const dirs = discover(root);
  const ports = new Map();
  const hundreds = new Map();
  for (const d of dirs) {
    try {
      const m = readManifest(d);
      if (m && Number.isInteger(m.port)) {
        const tool = {name: m.name || path.basename(d), profile: m.profile};
        if (!ports.has(m.port)) ports.set(m.port, tool.name);
        const h = hundredOf(m.port);
        hundreds.set(h, [...(hundreds.get(h) || []), tool]);
      }
    } catch {
      /* reported by checkTool */
    }
  }
  return dirs.map((d) => checkTool(d, {ports, hundreds}));
}
