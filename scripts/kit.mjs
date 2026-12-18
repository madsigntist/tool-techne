/**
 * Copies the shared kit into tools: the single source for code every tool
 * needs the same, so a fix lands once.
 *
 * A tool lists the modules it uses in tool.json "kit". Each module is one
 * file in kit/, copied to a fixed path in the tool (see KIT in
 * lib/standard.mjs). Tools stay self-contained, which a zipped hand-over
 * needs; the standard check fails a tool whose copy has drifted.
 *
 * Usage:
 *   node scripts/kit.mjs status              every tool: which copies differ
 *   node scripts/kit.mjs sync <tool>         copy the kit into one tool
 *   node scripts/kit.mjs sync --all          into every tool
 *   ... --force                              also replace copies ahead of the kit
 *   ... --root <folder>                      a folder other than ../
 *
 * A copy that differs is replaced only when it matches a version the kit
 * has had in git, so it is known to be old. A copy that matches none was
 * changed in the tool first: replacing it would delete that change without
 * a word, which happened to two tools at once (register 2.4). Sync keeps
 * it, names it and exits 1, and --force replaces it anyway. Without git
 * history (a zip download) the age of a copy cannot be told, and it is
 * kept the same way.
 *
 * Exits 1 from status when any copy differs, and from sync when any copy
 * was kept.
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {KIT, KIT_DIR, discover, kitFile, kitState, readManifest} from './lib/standard.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const rootAt = args.indexOf('--root');
const ROOT = rootAt === -1 ? path.dirname(HERE) : path.resolve(args[rootAt + 1]);
const FORCE = args.includes('--force');
const [cmd, target] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--root');

/**
 * @param {string} dir A tool folder.
 * @return {!Array<string>} The kit modules its tool.json lists.
 */
function modulesOf(dir) {
  try {
    return readManifest(dir)?.kit || [];
  } catch {
    return [];
  }
}

/** @type {!Map<string, ?Set<string>>} */
const history = new Map();

/**
 * Every version of a kit module tool-techne's git history holds, renames
 * followed, with line endings normalized as the check does.
 *
 * @param {string} module A kit module name.
 * @return {?Set<string>} The versions' texts, or null when there is no
 *     history to read.
 */
function pastVersions(module) {
  if (history.has(module)) return history.get(module);
  const git = (...a) => spawnSync('git', ['-C', HERE, ...a],
      {encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024});
  const log = git('log', '--follow', '--name-only', '--format=%H', '--',
      `kit/${kitFile(module)}`);
  const lines = log.status === 0 ? log.stdout.split('\n').filter(Boolean) : [];
  let found = null;
  if (lines.length) {
    found = new Set();
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const shown = git('show', `${lines[i]}:${lines[i + 1]}`);
      if (shown.status === 0) found.add(shown.stdout.replace(/\r\n/g, '\n'));
    }
  }
  history.set(module, found);
  return found;
}

/**
 * @param {string} file A tool's copy.
 * @param {string} module Its kit module.
 * @return {string} 'behind' when it matches a past kit version, 'ahead'
 *     when it matches none, 'untold' when there is no history to ask.
 */
function age(file, module) {
  const past = pastVersions(module);
  if (!past) return 'untold';
  return past.has(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
    ? 'behind' : 'ahead';
}

const tools = args.includes('--all') || cmd === 'status'
  ? discover(ROOT)
  : target ? [path.resolve(ROOT, target)] : [];
if (!['status', 'sync'].includes(cmd) || !tools.length) {
  console.error('Usage: node scripts/kit.mjs status | sync <tool> | sync --all');
  process.exit(1);
}

let drift = 0;
let kept = 0;
for (const dir of tools) {
  const states = kitState(dir, modulesOf(dir));
  if (!states.length) continue;
  console.log(`\n  ${path.basename(dir)}`);
  for (const s of states) {
    if (s.state === 'unknown') {
      console.log(`    ??    ${s.module}: not a kit module (known: ${Object.keys(KIT).join(', ')})`);
      drift += 1;
      continue;
    }
    const to = path.join(dir, s.dest);
    const how = s.state === 'differs' ? age(to, s.module) : s.state;
    if (cmd === 'sync' && how !== 'same' && how !== 'behind' &&
        how !== 'missing' && !FORCE) {
      kept += 1;
      console.log(`    kept  ${s.dest}  (${s.module}): ${how === 'ahead'
        ? 'matches no version of the kit, so it holds a change the kit lacks'
        : 'no git history here to tell whether it is older or newer'}.`);
      console.log(`          Move the change into kit/${s.module}.mjs, or pass --force to replace it.`);
      continue;
    }
    if (cmd === 'sync' && s.state !== 'same') {
      fs.mkdirSync(path.dirname(to), {recursive: true});
      fs.copyFileSync(path.join(KIT_DIR, kitFile(s.module)), to);
      console.log(`    sync  ${s.dest}  (${s.module}, was ${how})`);
    } else {
      if (s.state !== 'same') drift += 1;
      console.log(`    ${s.state === 'same' ? 'ok  ' : how.padEnd(5)} ${s.dest}  (${s.module})`);
    }
  }
}
console.log('');
if (kept) {
  console.log(`  ${kept} copy(ies) kept. Nothing in them was replaced.\n`);
}
process.exit((cmd === 'status' && drift) || kept ? 1 : 0);
