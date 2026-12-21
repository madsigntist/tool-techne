/**
 * Says which tools already do something like what you are about to build.
 *
 * Run it before starting a new tool or a feature: a second copy of a job
 * costs twice the upkeep, and memory of what each tool does is exactly
 * what goes stale as tools grow into toolkits. This reads, it never writes.
 *
 * What it searches, in every active tool beside tool-techne (frozen and
 * archived ones only with --all):
 *   - tool.json "purpose", and each module's purpose
 *   - the opening comment of each script (scripts/, modules/, gui/*.mjs)
 *   - each slash command's description (commands/*.md)
 *   - each guide's title and first paragraph (guides/*.md), and each
 *     module's (modules/<name>/README.md)
 *   - RUNBOOK.md's section headings
 *
 * Words are matched loosely (photos matches photo, uploading matches
 * upload), and a word every tool uses counts for less than a rare one.
 *
 * Usage (from the folder that holds your tools):
 *   node tool-techne/scripts/overlap.mjs "<words>"
 *   ... --all            frozen and archived tools too
 *   ... --top <n>        how many matches to show (default 12)
 *   ... --root <folder>  a folder other than the one beside tool-techne
 *
 * Exits 0 either way: it informs a decision, it does not make one.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {discover, readManifest, statusOf} from './lib/standard.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
};
const ROOT = opt('--root') ? path.resolve(opt('--root')) : path.dirname(HERE);
const TOP = Number(opt('--top')) || 12;
const ALL = args.includes('--all');
const query = args.filter((a, i) => !a.startsWith('--') &&
    !['--root', '--top'].includes(args[i - 1])).join(' ');

const STOP = new Set(('a an and are as at be by can do for from has have how in into is it its ' +
    'of on or that the this to was what when where which with without you your ' +
    'tool tools file files script scripts run runs').split(' '));
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.venv', 'data', 'test', 'tests']);

/**
 * @param {string} word A lowercase word.
 * @return {string} A rough stem, so photo and photos, upload and uploading
 *     meet.
 */
function stem(word) {
  return word
      .replace(/(?:ies)$/, 'y')
      .replace(/(?:ing|ed|es|s)$/, '')
      .replace(/(.)\1$/, '$1');
}

/**
 * @param {string} text Any text.
 * @return {!Set<string>} Its stemmed words, stop words left out.
 */
function terms(text) {
  return new Set((text.toLowerCase().match(/[a-z][a-z0-9]+/g) || [])
      .filter((w) => !STOP.has(w) && w.length > 2)
      .map(stem));
}

/**
 * @param {string} text A script's source.
 * @return {string} Its opening comment: a JSDoc or // block, or a Python
 *     docstring, as plain text.
 */
function header(text) {
  const t = text.replace(/^#!.*\n/, '');
  const block = /^\s*\/\*\*?([\s\S]*?)\*\//.exec(t);
  if (block) return block[1].replace(/^\s*\* ?/gm, '');
  const py = /^\s*(?:"""|''')([\s\S]*?)(?:"""|''')/.exec(t);
  if (py) return py[1];
  const lines = /^(?:\s*(?:\/\/|#).*\n)+/.exec(t);
  return lines ? lines[0].replace(/^\s*(?:\/\/|#) ?/gm, '') : '';
}

/**
 * @param {string} dir A folder.
 * @param {!RegExp} re File names to keep.
 * @return {!Array<string>} Matching files at or under it.
 */
function files(dir, re) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : files(p, re);
    return re.test(e.name) ? [p] : [];
  });
}

/**
 * @param {string} md A Markdown file's text.
 * @return {string} Its frontmatter description, title and first paragraph.
 */
function mdSummary(md) {
  const desc = (/^description:\s*"?(.*?)"?\s*$/m.exec(md) || [])[1] || '';
  const body = md.replace(/^---[\s\S]*?---\s*/, '');
  const title = (/^#\s+(.*)$/m.exec(body) || [])[1] || '';
  const para = body.replace(/^#.*$/gm, '').trim().split(/\n\s*\n/)[0] || '';
  return [desc, title, para].filter(Boolean).join(' ').replace(/\s+/g, ' ');
}

/**
 * Everything one tool says it does, one entry per place it says it.
 * @param {string} dir A tool folder.
 * @return {!Array<{tool: string, where: string, text: string}>} Entries.
 */
function entries(dir) {
  const tool = path.basename(dir);
  const out = [];
  const add = (where, text) => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean) out.push({tool, where, text: clean});
  };
  let m = null;
  try {
    m = readManifest(dir);
  } catch {
    m = null;
  }
  if (m) {
    add('tool.json purpose', m.purpose);
    for (const [name, mod] of Object.entries(m.modules || {})) {
      add(`module ${name}`, typeof mod === 'string' ? mod : mod && mod.purpose);
    }
  }
  const rel = (f) => path.relative(dir, f).split(path.sep).join('/');
  const code = /\.(mjs|cjs|js|ts|py)$/;
  for (const f of [...files(path.join(dir, 'scripts'), code), ...files(path.join(dir, 'modules'), code),
    ...files(path.join(dir, 'gui'), /\.mjs$/)]) {
    add(rel(f), header(fs.readFileSync(f, 'utf8')).split(/\n\s*\n/).slice(0, 2).join(' '));
  }
  for (const f of [...files(path.join(dir, 'commands'), /\.md$/), ...files(path.join(dir, 'guides'), /\.md$/),
    ...files(path.join(dir, 'modules'), /^README\.md$/)]) {
    add(rel(f), mdSummary(fs.readFileSync(f, 'utf8')));
  }
  const runbook = path.join(dir, (m && m.docs && m.docs.runbook) || 'RUNBOOK.md');
  if (fs.existsSync(runbook)) {
    for (const h of fs.readFileSync(runbook, 'utf8').match(/^#{2,3} .*$/gm) || []) {
      add(`${rel(runbook)} > ${h.replace(/^#+ /, '')}`, h.replace(/^#+ /, ''));
    }
  }
  return out;
}

if (!query.trim()) {
  console.error('\n  Usage: node tool-techne/scripts/overlap.mjs "<what you want to build>" [--all] [--top n]\n');
  process.exit(1);
}

const tools = discover(ROOT, {resting: ALL});
const all = tools.flatMap(entries).map((e) => ({...e, terms: terms(`${e.where} ${e.text}`)}));
const want = [...terms(query)];
// A word in nearly every entry says little; a rare one says a lot.
const idf = Object.fromEntries(want.map((w) => {
  const n = all.filter((e) => e.terms.has(w)).length;
  return [w, Math.log((all.length + 1) / (n + 1)) + 1];
}));
const scored = all
    .map((e) => {
      const hit = want.filter((w) => e.terms.has(w));
      return {...e, hit, score: hit.reduce((s, w) => s + idf[w], 0)};
    })
    .filter((e) => e.hit.length >= Math.min(2, want.length))
    .sort((a, b) => b.score - a.score || b.hit.length - a.hit.length);

console.log(`\n=== overlap: "${query}" ===`);
console.log(`${tools.length} tool(s), ${all.length} places searched${ALL ? ', frozen and archived included' : ''}\n`);
if (!want.length) {
  console.log('  No words to search for. Use the words that say what it does.\n');
  process.exit(0);
}
if (!scored.length) {
  console.log('  Nothing found. No tool says it does this.\n');
  process.exit(0);
}
const byTool = new Map();
for (const e of scored) byTool.set(e.tool, (byTool.get(e.tool) || 0) + e.score);
console.log('  By tool: ' + [...byTool].sort((a, b) => b[1] - a[1])
    .map(([t, s]) => `${t} ${s.toFixed(1)}`).join(', ') + '\n');
for (const e of scored.slice(0, TOP)) {
  const status = statusOf(path.join(ROOT, e.tool));
  const tag = status === 'active' ? '' : ` (${status})`;
  console.log(`  ${e.score.toFixed(1).padStart(5)}  ${e.tool}${tag}  ${e.where}`);
  console.log(`         ${e.text.slice(0, 110)}${e.text.length > 110 ? '...' : ''}`);
}
if (scored.length > TOP) console.log(`\n  ${scored.length - TOP} more: --top ${scored.length}`);
console.log('\nRead the top matches before building. Extend the tool that already');
console.log('does it, or say why a new one is better.\n');
