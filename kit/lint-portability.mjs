/**
 * Fails when code in this tool depends on a file outside its folder, or
 * takes more power over the computer than a tool needs.
 *
 * TOOL-KIT MODULE "lint-portability". The source is tool-techne/kit/. Never
 * edit a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync --all`. The standard check fails a
 * tool whose copy differs from the source.
 *
 * Why: a tool is handed over as a folder. A path to a sibling folder works
 * on the computer it was written on and fails on every other one, partway
 * through someone's first job. One tool broke this way three times before
 * this was a gate, and never once locally: the missing file is there while
 * you look. Reasoning about it does not work, so this measures it.
 *
 * What counts as an escape, in tracked code files (.mjs .js .cjs .ts .py
 * .ps1 .sh .vbs .cmd .bat), skipping whole-line comments:
 *   - climbing above the resolved root: path.join(ROOT, '..') or '../x'
 *   - climbing from the file's own folder past the tool's root:
 *     dirname(fileURLToPath(import.meta.url)), '..', '..' from scripts/,
 *     __dirname, new URL('../../x', import.meta.url), an import or require
 *     of '../../x', Path(__file__).parent.parent...
 *   - a string that starts with ../ handed to a path or file call
 *     (path.join, readFileSync, existsSync, open, Path...): scripts run
 *     from the tool's root, so it resolves outside it
 *   - a hardcoded home folder: 'C:\Users\name\...', '/home/name/...',
 *     '/c/Users/name/...' (Git Bash)
 *
 *   - PowerShell that skips its script policy, hides its window or runs an
 *     encoded command, and code that calls Windows directly to press keys
 *     or take over windows (standard, "Safe by design"). Security software
 *     can take it for malware, stop the tool and delete files it wrote.
 *
 * Test files (under test/ or tests/, or named *.test.*, *.spec.* or
 * test-*) are held to the first two only: a ../ or home-folder string in a
 * test is almost always an input it expects to be refused.
 *
 * A line the rule should not apply to carries `portability-ok: <why>` in
 * a comment, on the line itself or the line above. tool.json
 * "portabilitySkip" lists folders that are templates, not running code
 * (their files land at another depth).
 *
 * Declared reads are not failures. A script that reads outside the folder
 * on purpose names it in tool.json "reads" as an object, saying which files
 * read it and why the tool still works without it (an override flag and a
 * clear message, or a clean skip):
 *
 *   "reads": [
 *     {"path": "../library/x", "by": ["scripts/sync-x.mjs"],
 *      "why": "sync source only. Skips with exit 0 when absent; --source"}
 *   ]
 *
 * A plain string in "reads" records a path without declaring any code.
 *
 * Usage:
 *   node scripts/lint-portability.mjs
 *
 * Exits 1 on any undeclared escape.
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE_RE = /\.(mjs|cjs|js|ts|py|ps1|sh|vbs|cmd|bat)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.venv', 'venv', '__pycache__']);

/**
 * @return {!Array<string>} Code files git would keep, relative to the root
 *     with forward slashes. Without git, every code file outside SKIP_DIRS.
 */
function codeFiles() {
  const r = spawnSync('git', ['-C', ROOT, 'ls-files', '-co', '--exclude-standard'],
      {encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024});
  if (r.status === 0 && r.stdout.trim()) {
    return r.stdout.split('\n').filter((f) => CODE_RE.test(f) &&
        !f.split('/').some((p) => SKIP_DIRS.has(p)));
  }
  const walk = (rel) => fs.readdirSync(path.join(ROOT, rel), {withFileTypes: true})
      .flatMap((e) => {
        const next = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : walk(next);
        return CODE_RE.test(e.name) ? [next] : [];
      });
  return walk('');
}

/**
 * @param {string} s A path written in code.
 * @return {number} How many ../ it starts with.
 */
function ups(s) {
  return (/^(?:\.\.(?:[\\/]|$))+/.exec(s) || [''])[0].split('..').length - 1;
}

const ROOT_NAME = String.raw`\b(?:[A-Z]+_)*ROOT\b|\broot\b|\bTOOL_DIR\b`;
const ROOT_CLIMB = new RegExp(String.raw`(?:${ROOT_NAME})\s*,\s*(['"\`])\.\.(?:[\\/][^'"\`]*)?\1`);
const FILE_BASE = /(?:import\.meta\.url\)\)|__dirname)((?:\s*,\s*(['"`])[^'"`]*\2)+)/;
const URL_BASE = /new URL\(\s*(['"`])([^'"`]+)\1\s*,\s*import\.meta\.url/;
const MODULE_SPEC = /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(['"`])(\.\.[\\/][^'"`]*)\1/;
const PY_FILE = /__file__\)?((?:\.resolve\(\))?(?:\.parent\b|\.parents\[\d+\])+)/;
const PY_DIRNAME = /((?:os\.path\.dirname\(\s*)+)(?:os\.path\.(?:abspath|realpath)\(\s*)?__file__/;
const DOTDOT_STR = /(['"`])(\.\.[\\/][^'"`]*)\1/g;
const HOME = /(?<!placeholder=)(['"`])(?:[A-Za-z]:[\\/]{1,2}(?:Users|home|Documents and Settings)[\\/]{1,2}|\/(?:[a-z]\/)?(?:home|Users)\/)(?![$%{])[^\\/'"`]+/;
const PATH_CALL = /\b(?:join|resolve|normpath|abspath|readFileSync|readFile|existsSync|statSync|readdirSync|createReadStream|copyFileSync|open|Path|Join-Path|Get-Content|Test-Path)\s*\(/;
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__)\/|(?:^|\/)test-[^/]*$|\.(?:test|spec)\.[^/]+$/;

// portability-ok: these are the words it looks for
const OVERREACH = /-ExecutionPolicy\b|-EncodedCommand\b|-WindowStyle['"`,\s]+Hidden\b|\bDllImport\b|\bkeybd_event\b|\bSendKeys\b/i;

/**
 * @param {string} line One line of code, comments already dropped.
 * @param {number} depth How many folders below the root its file sits.
 * @param {boolean} isTest Whether the file is a test.
 * @return {?string} Why the line escapes the folder, or null.
 */
function escapeOf(line, depth, isTest) {
  if (ROOT_CLIMB.test(line)) return 'climbs above the root';
  const fb = FILE_BASE.exec(line);
  if (fb) {
    const n = [...fb[1].matchAll(/(['"`])([^'"`]*)\1/g)]
        .reduce((sum, [, , s]) => sum + s.split(/[\\/]/).filter((p) => p === '..').length, 0);
    if (n > depth) return `climbs ${n} folder(s) from a file ${depth} below the root`;
    return null;
  }
  const url = URL_BASE.exec(line);
  if (url) return ups(url[2]) > depth ? 'URL climbs past the root' : null;
  const mod = MODULE_SPEC.exec(line);
  if (mod) return ups(mod[2]) > depth ? 'imports from outside the folder' : null;
  const py = PY_FILE.exec(line);
  if (py) {
    const n = [...py[1].matchAll(/\.parent\b|\.parents\[(\d+)\]/g)]
        .reduce((sum, m) => sum + (m[1] === undefined ? 1 : Number(m[1]) + 1), 0);
    return n - 1 > depth ? '__file__ parents climb past the root' : null;
  }
  const pd = PY_DIRNAME.exec(line);
  if (pd) {
    const n = (pd[1].match(/dirname/g) || []).length;
    return n - 1 > depth ? '__file__ dirnames climb past the root' : null;
  }
  if (isTest) return null;
  if (OVERREACH.test(line)) return 'more power than a tool needs, and may be taken for malware';
  if (HOME.test(line)) return 'hardcoded home folder';
  if (PATH_CALL.test(line) && [...line.matchAll(DOTDOT_STR)].some((m) => ups(m[2]) >= 1)) {
    return 'a ../ path, which resolves outside the root';
  }
  return null;
}

/**
 * @param {string} line A line of a code file.
 * @return {string} The line, or '' when the whole line is a comment.
 */
function code(line) {
  return /^\s*(?:\/\/|\/\*|\*|#|'|REM\b|::)/i.test(line) ? '' : line;
}

/** @return {!Object} tool.json, or {} when it cannot be read. */
function manifest() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'tool.json'), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return {};
  }
}

/**
 * @param {!Object} m tool.json.
 * @return {!Array<{path: string, by: !Array<string>, why: string}>} The
 *     declared reads, object entries only.
 */
function declared(m) {
  return (Array.isArray(m.reads) ? m.reads : [])
      .filter((r) => r && typeof r === 'object' && Array.isArray(r.by))
      .map((r) => ({path: String(r.path || ''), by: r.by.map(String), why: String(r.why || '')}));
}

const MANIFEST = manifest();
const reads = declared(MANIFEST);
const skip = (Array.isArray(MANIFEST.portabilitySkip) ? MANIFEST.portabilitySkip : [])
    .map((d) => String(d).replace(/\\/g, '/').replace(/\/+$/, ''));
const findings = [];
for (const rel of codeFiles()) {
  if (skip.some((d) => rel === d || rel.startsWith(`${d}/`))) continue;
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) continue;
  const depth = rel.split('/').length - 1;
  const isTest = TEST_FILE.test(rel);
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/portability-ok:/.test(line) || /portability-ok:/.test(lines[i - 1] || '')) return;
    const why = escapeOf(code(line), depth, isTest);
    if (why) findings.push({rel, line: i + 1, why, text: line.trim().slice(0, 88)});
  });
}

const isDeclared = (f) => reads.some((r) => r.why && r.by.includes(f.rel));
const bad = findings.filter((f) => !isDeclared(f));
const soft = reads.filter((r) => r.by.some((b) => findings.some((f) => f.rel === b)));
const noWhy = reads.filter((r) => !r.why);

console.log('\n=== portability ===');
console.log('does any code here depend on a file outside the folder?\n');

if (soft.length) {
  console.log(`  ${soft.length} declared read(s) outside the folder:`);
  for (const r of soft) console.log(`    ${r.path} (${r.by.join(', ')})\n      ${r.why}`);
  console.log('');
}
for (const r of noWhy) {
  console.log(`  tool.json reads ${r.path}: "by" without "why" declares nothing.`);
}

if (bad.length) {
  console.log(`  ${bad.length} problem(s):\n`);
  for (const f of bad) console.log(`    ${f.rel}:${f.line}  ${f.why}\n      ${f.text}`);
  console.log('\nCopy what it needs into the folder (tool.json "vendored"), or make');
  console.log('the dependency soft (an override flag and a clear message, or a clean');
  console.log('skip) and declare it in tool.json "reads" with "by" and "why".');
  console.log('Code with more power than it needs: find a plainer way, or mark the');
  console.log('line portability-ok and say who allowed it.');
  console.log('\nFAIL  this folder does not work on its own');
  process.exit(1);
}
console.log('PASS  nothing outside the folder is required to run it');
