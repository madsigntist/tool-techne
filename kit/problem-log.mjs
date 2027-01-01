/**
 * Keeps what went wrong in a panel, and makes a problem report from it.
 *
 * TOOL-KIT MODULE "problem-log". The source is tool-techne/kit/. Never edit
 * a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync <tool>`. The standard check fails
 * a tool whose copy differs from the source.
 *
 * Why. A panel runs on someone else's computer. A run's output is gone when
 * the page closes, an error on the page or in the server is seen by nobody,
 * and panel.log is emptied at each start. So the person who can fix it gets
 * "it did not work".
 *
 * What it keeps, one line of JSON per event, in <dir>/<date>.jsonl for 30
 * days: each start, each run and its result, each request the panel refused
 * or failed, each error in the server or on the page, and each error
 * message the page showed.
 *
 * NOTHING IS SENT. A report is text the person reads first and saves; what
 * is shown is what the file holds. This module opens no connection. It goes
 * to Downloads, or with `saveTo` to a folder the person chose, such as one
 * their team shares; the page says which before they save.
 *
 * Taken out before a line is written, not when a report is made: the home
 * folder and the user's name, email addresses, everything after a "?" in a
 * web address (a signed link is a password), values that look like keys or
 * come from .env, and whatever the tool adds in `hide`. It cannot know a
 * customer's name or a number with no sign on it: the person reading the
 * report is the last check.
 *
 * In gui/server.mjs:
 *   const problems = createProblemLog({root: ROOT, dir: path.join(DATA, 'logs')});
 *   problems.watch(req, res);                  first, after localOnly()
 *   if (await problems.route(req, res, u)) return;
 *   catch (e) { problems.error(e, u.pathname); ... }
 *   jobs.start(res, label, argv, problems.run(label));
 * and in the page, after feedback.js:
 *   <script src="/problem-report.js"></script>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readBody, send} from './panel-core.mjs';

const KEEP_DAYS = 30;
/** A day's file stops growing here: an error in a loop must not fill a disk. */
const DAY_BYTES = 5 * 1024 * 1024;
/** Events in a report, the newest. */
const IN_REPORT = 40;
/** A report's file name, as report() makes it. */
const REPORT_RE = /^[a-z0-9-]+-problem-[0-9-]+-[A-Z0-9]+\.txt$/;
const FILE_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
/** Events that are a problem, not only something that happened. */
const PROBLEMS = new Set(['run-failed', 'server-error', 'page-error', 'crash']);

/**
 * @param {string} s Any text.
 * @return {string} It, safe inside a regular expression.
 */
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Builds the function that takes private things out of a text.
 * @param {string} root The tool folder, for its .env.
 * @param {!Array<!RegExp>=} hide More to take out, each with the g flag.
 * @param {{home: string, user: string}=} who Whose computer it is.
 * @return {function(*): string} The cleaner. Cleaning twice changes nothing.
 */
export function cleaner(root, hide = [], who = {home: os.homedir(), user: os.userInfo().username}) {
  const rules = [];
  // The same path is written with \, with \\ inside JSON, and with /.
  const home = who.home.split(/[\\/]+/).filter(Boolean).map(literal).join('[\\\\/]+');
  if (home) rules.push([new RegExp(`(?:[\\\\/]+)?${home}(?![\\w.-])`, 'gi'), '~']);
  rules.push([/\b[a-z]:[\\/]+users[\\/]+[^\\/\s"'<>|:]+/gi, '~']);
  rules.push([/(?<![\w.])\/(?:home|Users)\/[^/\s"'<>|:]+/g, '~']);
  rules.push([/\b(https?:\/\/)[^\s/@"']+@/gi, '$1']);
  // In JSON an address may be written https:\/\/.
  rules.push([/(\bhttps?:(?:\\?\/){2}[^\s"'<>?#]+)[?#](?!\(taken out\))[^\s"'<>]*/gi, '$1?(taken out)']);
  rules.push([/[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/gi, '(email)']);
  rules.push([/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 (taken out)']);
  rules.push([/\b([\w-]*(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|authorization)["']?\s*[:=]\s*["']?)(?!\(taken out\))[^\s"',;]{4,}/gi, '$1(taken out)']);
  try {
    for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
      const v = /^\s*[\w.]+\s*=\s*["']?(.*?)["']?\s*$/.exec(line)?.[1];
      if (v && v.length >= 6) rules.unshift([new RegExp(literal(v), 'g'), '(taken out)']);
    }
  } catch {
    /* no .env */
  }
  // Last, so a folder above already became ~ in one piece.
  if (who.user.length >= 3) rules.push([new RegExp(`(?<![\\p{L}\\p{N}])${literal(who.user)}(?![\\p{L}\\p{N}])`, 'giu'), '(user)']);
  hide.forEach((re) => rules.push([re, '(taken out)']));
  return (v) => rules.reduce((t, [re, to]) => t.replace(re, to), String(v ?? ''));
}

/**
 * A short code for a problem, the same each time it happens, on any
 * computer: what differs between two people (names in quotes, numbers,
 * paths, addresses) is left out of it.
 * @param {string} kind What failed: a run's action, or where the error was.
 * @param {string} message What it said.
 * @return {string} Six letters and digits, such as "7K3F2A".
 */
export function codeOf(kind, message) {
  const plain = message.replace(/https?:\/\/\S+/gi, '@').replace(/(?:~|\b[a-z]:|\.{0,2})(?:[\\/]+[^\\/\s"':]+)+/gi, '@')
      .replace(/(["'`]).*?\1/g, '@').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  const n = crypto.createHash('sha256').update(`${kind}|${plain}`).digest();
  // No 0, 1, I or O: a code is read out over the phone.
  return [...n.subarray(0, 6)].map((b) => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 32]).join('');
}

/**
 * The line of a run's output that says why it failed.
 * @param {string} tail The end of its output.
 * @return {string} That line, or '' when it said nothing.
 */
export function reasonIn(tail) {
  const lines = tail.split(/\r?\n/).map((l) => l.trim())
      .filter((l) => l && !/^(at |\[exit |Node\.js v|\^+$|[{}\])]+;?$)/.test(l));
  return lines.findLast((l) => /\b(?:\w*error|stopped|failed|cannot|could not)\b/i.test(l)) || lines.at(-1) || '';
}

/**
 * @param {!Date} d A time.
 * @return {string} Its date on this computer, 2031-02-03.
 */
const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * @param {{root: string, dir: string, hide: (!Array<!RegExp>|undefined),
 *     saveTo: (function(): (string|{dir: string, name: string})|undefined)}} o
 *     root is the tool folder; dir is where the log goes, a folder git
 *     ignores; hide is what else this tool must keep out of it; saveTo
 *     gives the folder reports are saved to, or '' for Downloads; with a
 *     name when the page should call it something else than its own.
 * @return {!Object} watch, run, error and route, as the file's top says.
 */
export function createProblemLog({root, dir, hide = [], saveTo = () => ''}) {
  /** @return {?{dir: string, name: string}} Where reports go, when that folder is there now. */
  const reportsFolder = () => {
    const to = saveTo();
    const {dir: at, name} = typeof to === 'string' ? {dir: to, name: path.basename(to)} : to;
    return at && fs.existsSync(at) ? {dir: at, name} : null;
  };
  const clean = cleaner(root, hide);
  const read = (f) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      return {};
    }
  };
  const tool = {title: read('tool.json').title || read('tool.json').name || 'Tool', name: read('tool.json').name || 'tool',
    version: read('package.json').version || 'unknown', to: read('tool.json').reportTo || ''};
  let last = '';
  let day = '';

  /** Removes the days past keeping. Only files this module named. */
  function prune() {
    const oldest = dayOf(new Date(Date.now() - KEEP_DAYS * 864e5));
    for (const f of fs.readdirSync(dir)) {
      const d = FILE_RE.exec(f)?.[1];
      if (d && d < oldest) fs.rmSync(path.join(dir, f), {force: true});
    }
  }

  /**
   * Writes one event. Never throws: a log that cannot be written must not
   * stop the work it watches.
   * @param {string} kind What sort of event.
   * @param {!Object<string, *>} fields Its details, cleaned here.
   * @return {void}
   */
  function write(kind, fields) {
    try {
      const now = new Date();
      const e = {kind};
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== '') e[k] = typeof v === 'number' ? v : clean(v).slice(-6000);
      }
      if (PROBLEMS.has(kind)) e.code = codeOf(e.what || kind, e.message || '');
      // The page asks some things every few seconds: said once is enough.
      const same = JSON.stringify(e);
      if (kind === 'refused' && same === last) return;
      last = same;
      fs.mkdirSync(dir, {recursive: true});
      const today = dayOf(now);
      if (today !== day) {
        day = today;
        prune();
      }
      const file = path.join(dir, `${today}.jsonl`);
      if (fs.existsSync(file) && fs.statSync(file).size > DAY_BYTES) return;
      fs.appendFileSync(file, `${JSON.stringify({at: now.toISOString(), ...e})}\n`);
    } catch {
      /* as above */
    }
  }

  /** @return {!Array<!Object>} The newest events, oldest first. */
  function recent() {
    let out = [];
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => FILE_RE.test(f)).sort().reverse();
    } catch {
      return out;
    }
    for (const f of files) {
      const events = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').flatMap((l) => {
        try {
          return l ? [JSON.parse(l)] : [];
        } catch {
          return []; // A line cut short when the computer stopped.
        }
      });
      out = [...events, ...out];
      if (out.length >= IN_REPORT && out.some((e) => e.code)) break;
    }
    // The last problem is in it, however much happened since.
    const newest = out.slice(-IN_REPORT);
    const problem = out.findLast((e) => e.code);
    return problem && !newest.includes(problem) ? [problem, ...newest] : newest;
  }

  /**
   * The report's text. "{{doing}}" is where the page puts what the person
   * types.
   * @param {string} where The page's address, for the step it was on.
   * @return {{text: string, name: string, code: string, to: string}} name is
   *     the file's; to is tool.json "reportTo", who gets it.
   */
  function report(where) {
    const events = recent();
    const problem = events.findLast((e) => e.code);
    const code = problem?.code || 'NONE';
    const now = new Date();
    const at = (iso) => new Date(iso).toLocaleString('en-US', {dateStyle: 'short', timeStyle: 'medium'});
    const text = [
      `${tool.title}: problem report`,
      '',
      `Code: ${code}`,
      `Tool: ${tool.name} ${tool.version}`,
      `Made: ${now.toISOString()}`,
      `Node: ${process.version}`,
      `Computer: ${os.type()} ${os.release()} ${process.arch}`,
      `Page: ${clean(where)}`,
      '',
      'What I was doing',
      '{{doing}}',
      '',
      'Last problem',
      ...(problem ? [`${at(problem.at)}  ${problem.what || problem.kind}`, problem.message || '(it gave no message)',
        ...(problem.output ? ['', problem.output] : []), ...(problem.stack ? ['', problem.stack] : [])] : ['None in the log.']),
      '',
      'What happened, newest last',
      ...events.map((e) => `${at(e.at)}  ${e.kind}${e.what ? `  ${e.what}` : ''}${e.seconds === undefined ? '' : `  ${e.seconds}s`}` +
          `${e.message ? `  ${e.message.replace(/\s+/g, ' ').slice(0, 300)}` : ''}${e.code ? `  [${e.code}]` : ''}`),
      '',
    ].join('\n');
    const stamp = `${dayOf(now)}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    return {text, name: `${tool.name}-problem-${stamp}-${code}.txt`, code, to: tool.to};
  }

  // Sees what ends the panel, and changes nothing about how it ends.
  process.on('uncaughtExceptionMonitor', (e) => write('crash', {what: 'panel', message: e?.message || e, stack: e?.stack}));
  write('start', {message: `${tool.name} ${tool.version}, Node ${process.version}, ${os.type()} ${os.release()}`});

  return {
    /**
     * Notes each request answered with an error, and what it said. Not one
     * another website's page made: it is not the person's problem, and
     * enough of them would fill the day's log.
     * @param {!Object} req Request.
     * @param {!Object} res Response.
     * @return {void}
     */
    watch(req, res) {
      const end = res.end;
      res.end = function(body, ...rest) {
        if (res.statusCode >= 400 && !/^(?:cross|same)-site$/.test(req.headers['sec-fetch-site'] || '')) {
          write('refused', {what: `${req.method} ${String(req.url).split('?')[0]}`, message: `${res.statusCode} ${
            typeof body === 'string' ? body.slice(0, 500) : ''}`.trim()});
        }
        return end.call(this, body, ...rest);
      };
    },
    /**
     * @param {string} label The run, as the panel names it. Its first word
     *     is the action; what follows is the record, left out of the code.
     * @param {function(?number, string)=} then Called after, as onClose.
     * @return {function(?number, string): void} For createJobs' onClose.
     */
    run(label, then) {
      const from = Date.now();
      return (code, tail) => {
        const f = {what: label.split(' ')[0], record: label.split(' ').slice(1).join(' '), seconds: Math.round((Date.now() - from) / 1000)};
        if (code === 0) write('run', f);
        else if (code === null) write('run-stopped', f);
        else write('run-failed', {...f, exit: code, message: reasonIn(tail), output: tail});
        if (then) then(code, tail);
      };
    },
    /**
     * Notes an error in the server. One thrown to refuse bad input is
     * noted by watch() as well, with the answer the person saw.
     * @param {!Error} e The error.
     * @param {string} where The address asked for.
     * @return {void}
     */
    error(e, where) {
      // A plain Error is this tool saying no, in words; the rest are faults.
      if (e?.constructor === Error && !e.code) return;
      write('server-error', {what: where, message: `${e?.name || 'Error'}: ${e?.message || e}`, stack: e?.stack});
    },
    /**
     * Answers the page's part (gui/problem-report.js).
     * @param {!Object} req Request.
     * @param {!Object} res Response.
     * @param {!URL} u The parsed address.
     * @return {!Promise<boolean>} Whether it was one of these.
     */
    async route(req, res, u) {
      if (req.method === 'GET' && u.pathname === '/problem-report.js') {
        res.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache'});
        res.end(fs.readFileSync(path.join(root, 'gui', 'problem-report.js')));
        return true;
      }
      if (req.method === 'POST' && u.pathname === '/api/problem/note') {
        const b = await readBody(req, 2e4);
        const shown = b.kind === 'shown';
        write(shown ? 'shown' : 'page-error', {what: shown ? undefined : 'page', message: b.message, stack: shown ? undefined : b.stack, page: b.page});
        send(res, 200, {ok: true});
        return true;
      }
      if (req.method === 'POST' && u.pathname === '/api/problem/report') {
        send(res, 200, {...report(String((await readBody(req)).page || '')), folder: reportsFolder()?.name || ''});
        return true;
      }
      if (req.method === 'POST' && u.pathname === '/api/problem/save') {
        const b = await readBody(req, 1e6);
        const folder = reportsFolder();
        if (!folder) throw new Error('the reports folder is not there');
        if (!REPORT_RE.test(b.name) || !b.name.startsWith(`${tool.name}-problem-`)) throw new Error('not a report name');
        // Cleaned again: the text came back from the page. wx: a report
        // never replaces a file.
        fs.writeFileSync(path.join(folder.dir, b.name), clean(b.text), {flag: 'wx'});
        send(res, 200, {folder: folder.name});
        return true;
      }
      if (req.method === 'POST' && u.pathname === '/api/problem/clean') {
        send(res, 200, {text: clean((await readBody(req)).text)});
        return true;
      }
      return false;
    },
  };
}
