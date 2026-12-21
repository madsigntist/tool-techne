/**
 * Adds a module to a tool that exists: a toolkit's next tool, in its own
 * modules/<name>/ folder. new-tool.mjs --module runs it.
 *
 * Writes skeleton/module/ (README.md, the module's guide, and a first
 * script) and, in a panel tool, skeleton/module-panel/ (actions.mjs and
 * view.html), then lists the module in the tool's tool.json "modules".
 * Writes nothing else and never commits.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readManifest} from './standard.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * @param {string} t Text the person typed.
 * @return {string} It, safe inside HTML and quoted strings.
 */
const clean = (t) => t.replace(/[\r\n]+/g, ' ').replace(/"/g, '\'').replace(/[\\<>]/g, '').trim();

/**
 * @param {string} from A skeleton folder.
 * @param {string} to Where its files go.
 * @param {!Object<string, string>} tokens Filled into every file.
 * @return {!Array<string>} The files written, relative to `to`.
 */
function copyFilled(from, to, tokens) {
  const out = [];
  for (const e of fs.readdirSync(from, {withFileTypes: true})) {
    const src = path.join(from, e.name);
    const dest = path.join(to, e.name);
    if (e.isDirectory()) {
      fs.mkdirSync(dest, {recursive: true});
      out.push(...copyFilled(src, dest, tokens).map((f) => `${e.name}/${f}`));
      continue;
    }
    const text = fs.readFileSync(src, 'utf8')
        .replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in tokens ? tokens[k] : m));
    fs.writeFileSync(dest, text);
    out.push(e.name);
  }
  return out;
}

/**
 * @param {{name: string, tool: string, title: (string|undefined),
 *     purpose: (string|undefined), dry: boolean}} o The module's name, the
 *     tool's folder, and the words the person gave.
 * @return {{error: (string|undefined), done: !Array<string>,
 *     todo: (!Array<string>|undefined), readme: string, tool: string}}
 *     What was written, what is left for the person, or why not.
 */
export function addModule({name, tool, title, purpose, dry}) {
  const fail = (error) => ({error, done: [], readme: '', tool});
  if (!name || !/^[a-z][a-z0-9-]{0,62}$/.test(name)) {
    return fail('--module needs a name: lowercase letters, digits and hyphens, like "photo-picker".');
  }
  if (!tool) return fail('--tool is required: the folder of the tool the module joins.');
  let m;
  try {
    m = readManifest(tool);
  } catch (e) {
    return fail(e.message);
  }
  if (!m) return fail(`${tool} has no tool.json. Is it a tool?`);
  const dir = path.join(tool, 'modules', name);
  if (fs.existsSync(dir)) return fail(`modules/${name}/ already exists in ${m.name || path.basename(tool)}.`);
  if (m.modules && m.modules[name]) return fail(`tool.json already lists a module ${name}.`);
  const moduleTitle = clean(title || name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '));
  const modulePurpose = clean(purpose || `[One sentence: what ${moduleTitle} does.]`);
  const panel = m.profile === 'panel';
  const done = [];
  const todo = [];
  if (!dry) {
    fs.mkdirSync(dir, {recursive: true});
    const tokens = {MODULE: name, MODULE_TITLE: moduleTitle, MODULE_PURPOSE: modulePurpose, TITLE: m.title || m.name, NAME: m.name};
    copyFilled(path.join(HERE, 'skeleton', 'module'), dir, tokens).forEach((f) => done.push(`modules/${name}/${f}`));
    if (panel) copyFilled(path.join(HERE, 'skeleton', 'module-panel'), dir, tokens).forEach((f) => done.push(`modules/${name}/${f}`));
    const file = path.join(tool, 'tool.json');
    const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    const parsed = JSON.parse(raw);
    parsed.modules = {...(parsed.modules || {}), [name]: {title: moduleTitle, purpose: modulePurpose}};
    fs.writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`);
    done.push(`tool.json lists module ${name}`);
    if (panel && !fs.readFileSync(path.join(tool, 'gui', 'index.html'), 'utf8').includes('<!-- MODULE VIEWS -->')) {
      todo.push('gui/index.html has no <!-- MODULE VIEWS --> yet: add it where views go, and a data-pu-view-menu button to the header');
    }
  } else {
    done.push(`would write modules/${name}/ and list it in tool.json`);
  }
  return {done, todo, readme: `modules/${name}/README.md`, tool};
}
