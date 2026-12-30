/**
 * The safety-critical half of a control panel, shared by every panel tool.
 *
 * TOOL-KIT MODULE "panel-core". The source is tool-techne/kit/. Never edit
 * a tool's copy: edit the source, then run
 * `node tool-techne/scripts/kit.mjs sync --all`. The standard check fails
 * a tool whose copy differs from the source.
 *
 * What lives here is what must be identical in every panel, because a bug
 * in it is a security bug in all of them:
 *   - localOnly(): refuses any Host that is not localhost (DNS rebinding)
 *     and any cross-origin POST, so a web page elsewhere cannot drive it.
 *   - readBody(): a size-capped JSON body.
 *   - createJobs(): one job at a time, spawned as `node <argv>` with no
 *     shell, output streamed back, Stop ending the whole process tree.
 *   - detach(): `--detach` relaunches the panel as its own process.
 *   - panelSelf(): the old-code check, Restart panel, and the kit's page
 *     files (feedback.js, panel-ui.js, tokens.css).
 *   - loadModules(): a toolkit's modules (tool.json "modules"), their
 *     actions and their views.
 *
 * What stays in each tool's gui/server.mjs: its ACTIONS table, input
 * validation, LIVE set, routes and anything it does when a job ends.
 */
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * With `--detach`, relaunches this script as its own background process,
 * its output written to logFile, and reports that the caller should exit.
 *
 * Why: Claude Code kills a background command at its time limit (30
 * minutes by default, 2 hours at most, from v2.1.285). A panel started that
 * way died mid-job, and restarting it opened a second browser tab. A
 * detached panel outlives the command that launched it and runs until Shut
 * down. Node's own detach, so it behaves the same on Windows and macOS.
 * @param {string} logFile Where the panel's output goes, replaced per start.
 * @return {boolean} True in the launcher, which must exit. False in the
 *     panel itself, and whenever `--detach` was not passed.
 */
export function detach(logFile) {
  if (!process.argv.includes('--detach')) return false;
  const args = process.argv.slice(1).filter((a) => a !== '--detach');
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, [...process.execArgv, ...args], {
    cwd: process.cwd(),
    env: {...process.env, PANEL_DETACHED: '1'},
    detached: true,
    stdio: ['ignore', fd, fd],
    windowsHide: true,
  });
  child.unref();
  fs.closeSync(fd);
  console.log(`Panel started on its own (pid ${child.pid}). Output: ${logFile}`);
  return true;
}

/**
 * @param {!http.ServerResponse} res Response.
 * @param {number} code Status.
 * @param {!Object} obj JSON body.
 * @return {void}
 */
export function send(res, code, obj) {
  res.writeHead(code, {'Content-Type': 'application/json'});
  res.end(JSON.stringify(obj));
}

/**
 * Refuses a request from anywhere but this machine, and a change from any
 * page but this panel's own. Call first in the request handler; when it
 * returns false the response is already sent.
 *
 * Another port on this computer is another site: a page there, such as one
 * another tool previews, could run this panel's actions (register 9.1). A
 * request with no Origin is not a browser page's (curl, a script), and
 * passes.
 * @param {!http.IncomingMessage} req Request.
 * @param {!http.ServerResponse} res Response.
 * @param {{framed: (boolean|undefined)}=} opts framed: true only for a
 *     server whose pages a page on another port shows in a frame.
 * @return {boolean} Whether the request may go on.
 */
export function localOnly(req, res, {framed = false} = {}) {
  // No other site may show the panel in a frame and have its buttons
  // pressed unseen, and a file is only ever what its type says.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!framed) res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  // A page on another site that resolves its own hostname to 127.0.0.1
  // still sends its own Host header, and is refused here.
  const host = (req.headers.host || '').split(':')[0];
  if (host !== 'localhost' && host !== '127.0.0.1') {
    send(res, 403, {error: 'localhost only'});
    return false;
  }
  const {origin} = req.headers;
  if (!['GET', 'HEAD'].includes(req.method) && origin && origin !== `http://${req.headers.host}`) {
    send(res, 403, {error: 'cross-origin request refused'});
    return false;
  }
  return true;
}

/**
 * Reads a JSON request body.
 * @param {!http.IncomingMessage} req Request.
 * @param {number=} limit Largest body accepted, in characters.
 * @return {!Promise<!Object>} Parsed body.
 */
export function readBody(req, limit = 1e5) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', (d) => {
      s += d;
      if (s.length > limit) reject(new Error('body too large'));
    });
    req.on('end', () => {
      try {
        resolve(s ? JSON.parse(s) : {});
      } catch {
        reject(new Error('body is not JSON'));
      }
    });
  });
}

/**
 * One job at a time, run as `node <argv>` from root.
 * @param {string} root The tool folder, the job's working directory.
 * @return {{
 *   running: function(): ?string,
 *   start: function(!http.ServerResponse, string, !Array<string>,
 *       function(?number)=): boolean,
 *   stop: function(): boolean,
 * }} The job controls.
 */
export function createJobs(root) {
  let job = null;

  /**
   * Ends the running job and every process it started. On Windows killing
   * the script leaves its children running, so taskkill /T ends the tree.
   * Fixed arguments, a numeric pid, no shell.
   * @return {boolean} Whether there was a job to stop.
   */
  function stop() {
    if (!job) return false;
    job.stopped = true;
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(job.child.pid), '/T', '/F'], {stdio: 'ignore', windowsHide: true});
    } else {
      try {
        process.kill(-job.child.pid, 'SIGTERM');
      } catch {
        job.child.kill('SIGTERM');
      }
    }
    return true;
  }

  /**
   * Starts a job, streaming its output into the response. Answers 409 when
   * one is already running.
   * @param {!http.ServerResponse} res Response to stream into.
   * @param {string} label Shown while it runs.
   * @param {!Array<string>} argv Script and arguments, validated already.
   * @param {function(?number, string)=} onClose Called with the exit code,
   *     or null when it was stopped, and the output's last 6000 characters,
   *     before the response ends.
   * @return {boolean} Whether it started.
   */
  function start(res, label, argv, onClose) {
    if (job) {
      send(res, 409, {error: `already running: ${job.label}. Wait, or press Stop.`});
      return false;
    }
    // An action named for something every object has (toString) builds no
    // list. Refused before the answer starts: after it, the error ended the
    // panel (register 9.2).
    if (!Array.isArray(argv) || !argv.every((a) => typeof a === 'string')) throw new Error('unknown action');
    res.writeHead(200, {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache'});
    res.write(`$ node ${argv.join(' ')}\n\n`);
    // Its own process group off Windows, so Stop can end everything it starts.
    const child = spawn(process.execPath, argv, {
      cwd: root,
      env: {...process.env, FORCE_COLOR: '0'},
      detached: process.platform !== 'win32',
      windowsHide: true,
    });
    job = {label, child, started: Date.now()};
    // The end of the output goes to onClose, for the run's plain result.
    let tail = '';
    const out = (d) => {
      const text = d.toString().replace(/\x1b\[[0-9;]*m/g, '');
      tail = (tail + text).slice(-6000);
      res.write(text);
    };
    child.stdout.on('data', out);
    child.stderr.on('data', out);
    child.on('close', (exit) => {
      // taskkill ends a job with exit 1, like a failure (register 2.15). A
      // job that got to its end before Stop took hold still reports 0.
      const code = job.stopped && exit !== 0 ? null : exit;
      const secs = Math.round((Date.now() - job.started) / 1000);
      job = null;
      if (onClose) {
        try {
          onClose(code, tail);
        } catch {
          /* a follow-up must never leave the response open */
        }
      }
      res.end(`\n[exit ${code === null ? 'stopped' : code}, ${secs}s]\n`);
    });
    return true;
  }

  return {running: () => (job ? job.label : null), start, stop};
}

/**
 * The kit's page files panelSelf() serves from gui/, when the tool has
 * them: the address, then the file and its type.
 */
const KIT_PAGE_FILES = {
  '/feedback.js': ['feedback.js', 'text/javascript'],
  '/panel-ui.js': ['panel-ui.js', 'text/javascript'],
  '/tokens.css': ['tokens.css', 'text/css'],
};

/**
 * Tells the page when the panel's own code changed on disk since it
 * started, and restarts the panel on the new code from a button.
 *
 * Why: a panel imports its modules once, so a change to them is invisible
 * until it restarts. Panels have shown old results after a change, and a
 * new feature has looked missing because the panel on screen was the one
 * from before it (register 2.5). The page
 * (gui/feedback.js, kit module "panel-feedback") asks /api/code and shows
 * a banner with Restart panel.
 *
 * Handles these routes, so each server adds one line:
 *   GET  /api/code      {changed: [files changed since start]}
 *   POST /api/restart   starts a fresh copy once this one lets go of the
 *                       port; 409 while a job runs
 *   GET  /feedback.js   the kit's page files, from gui/, when the tool
 *   GET  /panel-ui.js   has them (kit modules panel-feedback, panel-ui
 *   GET  /tokens.css    and panel-tokens)
 *
 * @param {{root: string, server: !http.Server, logFile: string,
 *     running: function(): ?string, dirs: (!Array<string>|undefined)}} o
 *     dirs are the folders, relative to root, whose .mjs and .js files
 *     the panel loads once (default gui, lib, scripts/lib; missing ones
 *     are skipped).
 * @return {function(!http.IncomingMessage, !http.ServerResponse, !URL):
 *     boolean} Handles the request and returns true when it is one of
 *     these, else returns false.
 */
export function panelSelf({root, server, logFile, running, dirs = ['gui', 'lib', 'scripts/lib']}) {
  const watched = dirs.map((d) => path.join(root, d)).filter((d) => fs.existsSync(d));
  const rel = (f) => path.relative(root, f).replaceAll('\\', '/');
  const files = () => watched.filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d)
    .filter((n) => /\.(mjs|js)$/.test(n))
    .map((n) => path.join(d, n)));
  // The newest file at start, not the clock: a file dated ahead of the
  // clock would otherwise read as changed in every fresh copy.
  const started = Math.max(0, ...files().map((f) => fs.statSync(f).mtimeMs));
  // A watched folder that is gone was moved or removed: the code changed
  // most of all. Counting it, and never throwing, keeps the banner up when
  // the check matters most (register 2.8: a moved lib/ made the check
  // fail on every poll, and the page read the failure as no change).
  const changed = () => {
    try {
      return [
        ...watched.filter((d) => !fs.existsSync(d)).map((d) => `${rel(d)}/ (moved or removed)`),
        ...files().filter((f) => !fs.existsSync(f) || fs.statSync(f).mtimeMs > started).map(rel),
      ];
    } catch (e) {
      return [`the panel's code (the check failed: ${e.code || e.message})`];
    }
  };

  // A copy started by /api/restart, or by --detach right after a shut
  // down, may find the port still held for a moment by the one it
  // replaces: it tries again for up to 10 seconds. Then, or at once when
  // someone is watching the terminal, it says so in plain words: nobody
  // reads a stack trace in panel.log (register 2.12).
  const patient = process.env.PANEL_RESTART || process.env.PANEL_DETACHED;
  let tries = 0;
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    if (patient && tries++ < 33) {
      setTimeout(() => server.listen(e.port, e.address), 300);
      return;
    }
    console.error(`Port ${e.port} is in use, so this panel did not start. Another copy of it, ` +
      `or another program, is running there: open http://localhost:${e.port} to see which.`);
    process.exit(1);
  });

  return (req, res, u) => {
    if (req.method === 'GET' && u.pathname === '/api/code') {
      send(res, 200, {changed: changed()});
      return true;
    }
    const kitFile = KIT_PAGE_FILES[u.pathname];
    if (req.method === 'GET' && kitFile && fs.existsSync(path.join(root, 'gui', kitFile[0]))) {
      res.writeHead(200, {'Content-Type': `${kitFile[1]}; charset=utf-8`, 'Cache-Control': 'no-cache'});
      fs.createReadStream(path.join(root, 'gui', kitFile[0])).pipe(res);
      return true;
    }
    if (req.method === 'POST' && u.pathname === '/api/restart') {
      const job = running();
      if (job) {
        send(res, 409, {error: `${job} is running. Wait for it, or stop it, then restart.`});
        return true;
      }
      send(res, 200, {restarting: true});
      console.log('\n  Restarting from the panel on the code on disk.\n');
      const args = process.argv.slice(1).filter((a) => a !== '--detach');
      server.close(() => {
        const fd = fs.openSync(logFile, 'w');
        spawn(process.execPath, [...process.execArgv, ...args, '--no-open'], {
          cwd: process.cwd(),
          env: {...process.env, PANEL_DETACHED: '1', PANEL_RESTART: '1'},
          detached: true,
          stdio: ['ignore', fd, fd],
          windowsHide: true,
        }).unref();
        fs.closeSync(fd);
        process.exit(0);
      });
      server.closeAllConnections();
      return true;
    }
    return false;
  };
}

/** Where gui/index.html takes the modules' views. */
const VIEWS_MARK = '<!-- MODULE VIEWS -->';

/**
 * Loads a toolkit's modules: tool.json "modules" names them, each in
 * modules/<name>/. A module's actions.mjs exports ACTIONS (name to a
 * function building an argument list) and LIVE (names); they join the
 * panel's as "<module>.<name>", so two modules may reuse a name. Its
 * view.html is put into the page where gui/index.html has
 * <!-- MODULE VIEWS -->, in tool.json order. Its view.js, if any, is
 * served at /modules/<name>/view.js and loaded at the end of the page,
 * after the page's own script, so it can use what that script shares
 * (window.PanelPage in the template). Its routes.mjs, if any, exports
 * handle(req, res, u, ctx), which answers the module's own requests and
 * returns true, or returns false (sync or as a promise) to pass. ctx is
 * what the server passed to loadModules, such as {running}.
 *
 * Why here: every toolkit panel needs the same wiring, and a module is
 * meant to be added or removed by its folder and one tool.json entry,
 * without editing the server or the page.
 *
 * @param {string} root The tool folder.
 * @param {!Object=} ctx Handed to each module's handle(), e.g.
 *     {running: jobs.running} so a route can refuse while a job runs.
 * @return {!Promise<{actions: !Object<string, function(!Object):
 *     !Array<string>>, live: !Array<string>, dirs: !Array<string>,
 *     page: function(string): string, route: function(!Object, !Object,
 *     !URL): !Promise<boolean>}>} The modules' actions and live names;
 *     their folders (for panelSelf's dirs); page(html), which puts their
 *     views and scripts into the page's HTML; and route(req, res, u),
 *     which answers a module's request and resolves true, or false.
 * @throws {Error} When a listed module's folder is missing, or its
 *     actions.mjs exports something that is not a function.
 */
export async function loadModules(root, ctx = {}) {
  let names = [];
  try {
    const m = JSON.parse(fs.readFileSync(path.join(root, 'tool.json'), 'utf8').replace(/^\uFEFF/, ''));
    names = Object.keys(m.modules || {});
  } catch {
    names = [];
  }
  const actions = {};
  const live = [];
  const dirs = [];
  const views = [];
  const scripts = [];
  const handlers = [];
  for (const name of names) {
    const dir = path.join(root, 'modules', name);
    if (!fs.existsSync(dir)) throw new Error(`tool.json lists module ${name}, and modules/${name}/ is missing`);
    // Its own folder and lib/, which routes.mjs imports: a change to
    // either is code the running panel does not have (register 2.9).
    // scripts/ run as fresh processes, so they need no restart.
    dirs.push(`modules/${name}`, `modules/${name}/lib`);
    const file = path.join(dir, 'actions.mjs');
    if (fs.existsSync(file)) {
      const mod = await import(pathToFileURL(file).href);
      for (const [k, fn] of Object.entries(mod.ACTIONS || {})) {
        if (typeof fn !== 'function') throw new Error(`modules/${name}/actions.mjs: ACTIONS.${k} is not a function`);
        actions[`${name}.${k}`] = fn;
      }
      for (const k of mod.LIVE || []) live.push(`${name}.${k}`);
    }
    const view = path.join(dir, 'view.html');
    if (fs.existsSync(view)) views.push(view);
    if (fs.existsSync(path.join(dir, 'view.js'))) scripts.push(name);
    const routes = path.join(dir, 'routes.mjs');
    if (fs.existsSync(routes)) {
      const mod = await import(pathToFileURL(routes).href);
      if (typeof mod.handle !== 'function') throw new Error(`modules/${name}/routes.mjs must export handle(req, res, u)`);
      handlers.push(mod.handle);
    }
  }
  return {
    actions,
    live,
    dirs,
    page: (html) => html
        // Read on each page load, like gui/index.html, so a view edit
        // shows on reload with no restart.
        .replace(VIEWS_MARK, () => views.map((v) => fs.readFileSync(v, 'utf8')).join('\n'))
        .replace(/<\/body>/i, (end) => `${scripts.map((n) => `<script src="/modules/${n}/view.js"></script>\n`).join('')}${end}`),
    route: async (req, res, u) => {
      const js = /^\/modules\/([a-z][a-z0-9-]{0,62})\/view\.js$/.exec(u.pathname);
      if (req.method === 'GET' && js && scripts.includes(js[1])) {
        res.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache'});
        fs.createReadStream(path.join(root, 'modules', js[1], 'view.js')).pipe(res);
        return true;
      }
      for (const handle of handlers) {
        if (await handle(req, res, u, ctx)) return true;
      }
      return false;
    },
  };
}
