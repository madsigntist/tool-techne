/**
 * Lists the problem reports in a folder, the same problem counted together,
 * the most common first. For whoever fixes the tool.
 *
 * TOOL-KIT MODULE "problem-list". The source is tool-techne/kit/. Never
 * edit a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync <tool>`. The standard check fails
 * a tool whose copy differs from the source.
 *
 * Usage:
 *   node scripts/problems.mjs <folder>          every report in it
 *   node scripts/problems.mjs <folder> <code>   the newest of that code, whole
 *
 * Reads only .txt files the panel's Report a problem made, for any tool.
 * Reports in a subfolder are not counted: move a fixed one into done/.
 */
import fs from 'node:fs';
import path from 'node:path';

const [folder, code] = process.argv.slice(2);
if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
  console.error(`\n  Stopped: ${folder ? `no folder at ${folder}` : 'give the folder the reports are in'}. ` +
    'node scripts/problems.mjs <folder>\n');
  process.exit(1);
}

/**
 * @param {string} name A file in the folder.
 * @return {!Array<!Object>} The report in it, or nothing.
 */
function read(name) {
  const text = fs.readFileSync(path.join(folder, name), 'utf8').replace(/\r\n/g, '\n');
  const field = (f) => new RegExp(`^${f}: (.+)$`, 'm').exec(text)?.[1].trim();
  if (!/: problem report$/m.test(text) || !field('Code')) return [];
  const part = (h) => (text.split(`\n${h}\n`)[1] || '').split('\n\n')[0].trim();
  return [{name, text, code: field('Code'), tool: field('Tool') || '', made: field('Made') || '',
    doing: part('What I was doing'), problem: part('Last problem').split('\n').slice(1).join(' ')}];
}

const reports = fs.readdirSync(folder).filter((f) => /\.txt$/i.test(f)).flatMap(read)
    .sort((a, b) => b.made.localeCompare(a.made));

if (code) {
  const r = reports.find((x) => x.code === code.toUpperCase());
  if (!r) {
    console.error(`\n  No report with code ${code} in ${folder}.\n`);
    process.exit(1);
  }
  console.log(`${r.name}\n\n${r.text}`);
} else {
  const groups = Map.groupBy(reports, (r) => r.code);
  console.log(`\n  ${reports.length} report${reports.length === 1 ? '' : 's'}, ${groups.size} different problem${groups.size === 1 ? '' : 's'}\n`);
  for (const [c, list] of [...groups].sort((a, b) => b[1].length - a[1].length || b[1][0].made.localeCompare(a[1][0].made))) {
    console.log(`  ${c}  ${list.length} time${list.length === 1 ? '' : 's'}, last ${list[0].made.slice(0, 10)}  (${[...new Set(list.map((r) => r.tool))].join(', ')})`);
    console.log(`          ${c === 'NONE' ? 'No error in the log: read what they wrote' : list[0].problem.slice(0, 160)}`);
    for (const r of list.slice(0, 3)) console.log(`          "${r.doing.replace(/\s+/g, ' ').slice(0, 120)}"  ${r.name}`);
    console.log('');
  }
}
