// The kit's problem log: what it keeps, what it never writes, and that the
// same fault gets the same code on two computers.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {cleaner, codeOf, createProblemLog, reasonIn} from '../kit/problem-log.mjs';

const LIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'problem-list.mjs');
const WHO = {home: 'C:\\Users\\Pat Doe', user: 'Pat Doe'};

/**
 * @param {!Object} t The test.
 * @return {string} A made-up tool folder, removed after.
 */
function toolFolder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-problem-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  fs.writeFileSync(path.join(root, 'tool.json'), JSON.stringify({name: 'demo', title: 'Demo', reportTo: 'Sam'}));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({version: '1.2.3'}));
  return root;
}

/**
 * Asks the log's route for something, as the page does.
 * @param {!Object} log The problem log.
 * @param {string} url Where.
 * @param {!Object} body What.
 * @return {!Promise<!Object>} The answer.
 */
async function ask(log, url, body) {
  const {Readable} = await import('node:stream');
  const req = Object.assign(Readable.from([JSON.stringify(body)]), {method: 'POST', url, headers: {}});
  let out = '';
  assert.ok(await log.route(req, {writeHead() {}, end: (s) => (out = s)}, new URL(url, 'http://localhost')));
  return JSON.parse(out);
}

test('private things are taken out, and an ordinary message is left alone', (t) => {
  const root = toolFolder(t);
  fs.writeFileSync(path.join(root, '.env'), 'SITE_KEY="hunter2-long"\nEMPTY=\nPORT=5000\n');
  const clean = cleaner(root, [/\$\d[\d,]*/g], WHO);
  for (const [text, want] of [
    ['no folder at C:\\Users\\Pat Doe\\Downloads\\x', 'no folder at ~\\Downloads\\x'],
    [JSON.stringify({p: 'C:\\Users\\Pat Doe\\x'}), '{"p":"~\\\\x"}'],
    ['at file:///C:/Users/Pat Doe/tool/a.mjs:3:1', 'at file:~/tool/a.mjs:3:1'],
    ['D:\\Users\\lee\\a and /home/lee/b', '~\\a and ~/b'],
    ['made by pat doe.', 'made by (user).'],
    ['GET https://files.example/a.png?sig=abc123&x=1 failed', 'GET https://files.example/a.png?(taken out) failed'],
    ['https://me:pw@example.test/a', 'https://example.test/a'],
    ['mail pat@example.test now', 'mail (email) now'],
    ['?to=pat%40example.test&x', '?to=(email)&x'],
    ['{"u":"https:\\/\\/files.example\\/a?sig=abc"}', '{"u":"https:\\/\\/files.example\\/a?(taken out)"}'],
    ['Authorization: Bearer abcdefghijkl', 'Authorization: (taken out) (taken out)'],
    ['{"apiKey":"abcd1234"}', '{"apiKey":"(taken out)"}'],
    ['sent hunter2-long to it', 'sent (taken out) to it'],
    ['cost $12,500 today', 'cost (taken out) today'],
    ['Stopped: 3 ads of "Alpha Beds" have no box. Runs 100% on C:\\tools\\demo', 'Stopped: 3 ads of "Alpha Beds" have no box. Runs 100% on C:\\tools\\demo'],
  ]) {
    assert.equal(clean(text), want);
    assert.equal(clean(clean(text)), want, `cleaned twice: ${text}`);
  }
});

test('the same fault has the same code whoever has it, and another fault another', () => {
  const a = codeOf('import', 'Stopped: no folder at ~\\Downloads\\May Sale\\a for "Alpha" (3 of 11)');
  assert.match(a, /^[2-9A-HJ-NP-Z]{6}$/);
  assert.notEqual(codeOf('import', 'Stopped: the file is not a sheet'), a);
  assert.notEqual(codeOf('stamp', 'x failed'), codeOf('import', 'x failed'));
  assert.equal(codeOf('server', 'TypeError: no box on "Alpha" at 12'), codeOf('server', 'TypeError: no box on "Bravo Co" at 7'));
  assert.equal(codeOf('server', 'no such file ~/a/b.png'), codeOf('server', 'no such file ~\\c\\d\\e.png'));
});

test('the reason is the line that says why, not the last line', () => {
  assert.equal(reasonIn('$ node a\n\nReading\n  Stopped: no ads found\n\nNothing was changed\n'), 'Stopped: no ads found');
  assert.equal(reasonIn('a.mjs:3\n  x()\n  ^\n\nTypeError: x is not a function\n    at a.mjs:3:1\n\nNode.js v26.15.1\n'), 'TypeError: x is not a function');
  assert.equal(reasonIn(''), '');
});

test('a report says what failed and holds nothing private; old days go', async (t) => {
  const root = toolFolder(t);
  const dir = path.join(root, 'data', 'logs');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, '2001-01-01.jsonl'), '{}\n');
  fs.writeFileSync(path.join(dir, 'mine.txt'), 'kept');
  const log = createProblemLog({root, dir});
  assert.deepEqual(fs.readdirSync(dir).filter((f) => !f.startsWith('20')), ['mine.txt'], 'only its own old files go');
  assert.ok(!fs.existsSync(path.join(dir, '2001-01-01.jsonl')));

  let after = 0;
  log.run('import may-sale', () => after++)(0, 'fine');
  log.run('import may-sale')(1, `Stopped: could not read ${os.homedir()}${path.sep}ads and https://x.test/a?sig=SECRETSIG\n`);
  assert.equal(after, 1);
  // Many things after it: the problem is still in the report.
  for (let i = 0; i < 60; i++) log.run(`status ${i}`)(0, '');
  let r = await ask(log, '/api/problem/report', {page: '/?step=boxes'});
  assert.match(r.name, /^demo-problem-\d{4}-\d\d-\d\d-\d{6}-[2-9A-Z]{6}\.txt$/);
  assert.equal(r.to, 'Sam');
  for (const part of [`Code: ${r.code}`, 'Tool: demo 1.2.3', `Node: ${process.version}`, 'Page: /?step=boxes', 'Stopped: could not read ~', '{{doing}}']) {
    assert.ok(r.text.includes(part), part);
  }
  const all = r.text + fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  assert.ok(!all.includes('SECRETSIG'));
  assert.ok(!all.includes(os.homedir()) && !all.includes(JSON.stringify(os.homedir()).slice(1, -1)));

  // A refusal in plain words is not a fault; a TypeError is.
  log.error(new Error('type a name first'), '/api/x');
  assert.equal((await ask(log, '/api/problem/report', {})).code, r.code);
  log.error(new TypeError('x is not a function'), '/api/x');
  r = await ask(log, '/api/problem/report', {});
  assert.match(r.text, /Last problem\n.*\/api\/x\nTypeError: x is not a function/);
  await ask(log, '/api/problem/note', {kind: 'error', message: 'y is not defined', stack: 's', page: '/'});
  assert.match((await ask(log, '/api/problem/report', {})).text, /Last problem\n.*page\ny is not defined/);
});

test('a request another website made is not logged, and the panel\'s own is', (t) => {
  const root = toolFolder(t);
  const dir = path.join(root, 'logs');
  const log = createProblemLog({root, dir});
  for (const [url, from] of [['/theirs', 'cross-site'], ['/next-port', 'same-site'], ['/ours', 'same-origin'], ['/typed', undefined]]) {
    const res = {statusCode: 404, end() {}};
    log.watch({method: 'GET', url, headers: {'sec-fetch-site': from}}, res);
    res.end('{"error":"not found"}');
  }
  const text = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  assert.deepEqual(text.match(/GET \/[\w-]+/g), ['GET /ours', 'GET /typed']);
});

test('a log that cannot be written stops nothing', (t) => {
  const root = toolFolder(t);
  fs.writeFileSync(path.join(root, 'data'), 'a file where the folder should be');
  const log = createProblemLog({root, dir: path.join(root, 'data', 'logs')});
  log.run('import x')(1, 'failed');
  log.error(new TypeError('x'), '/');
});

test('a report goes to the folder the person chose, cleaned, and only there', async (t) => {
  const root = toolFolder(t);
  const box = path.join(root, 'Reports');
  let to = '';
  const log = createProblemLog({root, dir: path.join(root, 'logs'), saveTo: () => to});
  assert.equal((await ask(log, '/api/problem/report', {})).folder, '', 'none chosen: Downloads');
  to = box;
  assert.equal((await ask(log, '/api/problem/report', {})).folder, '', 'one that is gone: Downloads');
  fs.mkdirSync(box);
  const r = await ask(log, '/api/problem/report', {});
  assert.equal(r.folder, 'Reports', 'its name, never its path');
  to = {dir: box, name: 'Team reports'};
  assert.equal((await ask(log, '/api/problem/report', {})).folder, 'Team reports');
  await ask(log, '/api/problem/save', {name: r.name, text: 'mail pat@example.test'});
  assert.equal(fs.readFileSync(path.join(box, r.name), 'utf8'), 'mail (email)');
  await assert.rejects(ask(log, '/api/problem/save', {name: r.name, text: 'again'}), /EEXIST/);
  for (const name of ['../x.txt', `../${r.name}`, 'other-problem-2031-01-01-1-AB.txt', 'demo.txt', undefined]) {
    await assert.rejects(ask(log, '/api/problem/save', {name, text: 'x'}), /not a report name/, String(name));
  }
  assert.deepEqual(fs.readdirSync(box), [r.name]);
});

test('reports are listed by problem, the most common first', async (t) => {
  const root = toolFolder(t);
  const box = path.join(root, 'reports');
  fs.mkdirSync(path.join(box, 'done'), {recursive: true});
  const log = createProblemLog({root, dir: path.join(root, 'logs')});
  const save = async (into, doing) => {
    const r = await ask(log, '/api/problem/report', {});
    fs.writeFileSync(path.join(box, into, `${Math.random()}-${r.name}`), r.text.replace('{{doing}}', doing));
    return r.code;
  };
  log.run('import a')(1, 'Stopped: one');
  const one = await save('', 'Importing June');
  log.run('stamp a')(1, 'Stopped: two');
  const two = await save('', 'Stamping');
  await save('', 'Stamping again');
  await save('done', 'An old one');
  fs.writeFileSync(path.join(box, 'notes.txt'), 'not a report');
  const run = (...a) => spawnSync(process.execPath, [LIST, ...a], {encoding: 'utf8'});
  const out = run(box).stdout;
  assert.match(out, /3 reports, 2 different problems/);
  assert.ok(out.indexOf(`${two}  2 times`) > 0 && out.indexOf(`${two}  2 times`) < out.indexOf(`${one}  1 time`), out);
  assert.match(out, /Stopped: two[\s\S]*"Stamping again"/);
  assert.match(run(box, one.toLowerCase()).stdout, /Importing June/);
  assert.equal(run(path.join(box, 'nowhere')).status, 1);
});
