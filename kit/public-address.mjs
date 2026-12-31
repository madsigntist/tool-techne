/**
 * Reads other people's websites without being led onto this computer or
 * the network it is on.
 *
 * Kit module `public-address` (tool-techne/kit/): never edit a tool's copy,
 * edit the kit and run `node scripts/kit.mjs sync <tool>`.
 *
 * Why: a tool that opens an address it was given, or found on a page, can
 * be sent to `localhost`, a router or a server on the office network, by
 * the address itself, by a name that leads there, or by a redirect. The
 * tool can reach those; the site that sent it cannot.
 *
 *   publicName()        the address's own text, with no lookup
 *   checkPublic()       and where its name leads
 *   fetchPublic()       a GET that checks every redirect before following
 *                       it, with a time limit and a size limit
 *   startPublicProxy()  the same for a browser: every connection the
 *                       browser makes goes through it and is checked
 *
 * Known limit of checkPublic() and fetchPublic(): the name is looked up
 * once here and again by fetch, so a site that changes its answer in
 * between is not caught. The proxy connects to the address it checked, and
 * has no such gap.
 *
 * On a network that gives every website a made-up private address (some
 * company web filters do), everything is refused, and the error says why.
 */
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';

/** Addresses that are never a public website (IANA special-purpose lists). */
const PRIVATE = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) {
  PRIVATE.addSubnet(ip, bits, 'ipv4');
}
for (const [ip, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(ip, bits, 'ipv6');

/** Names that only ever mean something on this computer or its network. */
const LOCAL_NAME = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|home\.arpa)$/;

/** Statuses that send the reader somewhere else. */
const MOVED = new Set([301, 302, 303, 307, 308]);

/**
 * @param {string} ip An IP address.
 * @return {boolean} Whether it is this computer's or a private network's.
 */
export function isPrivateAddress(ip) {
  const v = net.isIP(ip);
  // An IPv4 address written as IPv6 (::ffff:127.0.0.1) meets the IPv4 list.
  return !v || PRIVATE.check(ip, v === 6 ? 'ipv6' : 'ipv4');
}

/**
 * @param {string} hostname A URL's hostname.
 * @return {string} It without brackets or a last dot, in lowercase.
 */
const plainHost = (hostname) => hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();

/**
 * @param {string} host A host name or IP address.
 * @return {boolean} Whether its text alone says it is not public.
 */
function localHost(host) {
  const h = plainHost(host);
  return net.isIP(h) ? isPrivateAddress(h) : !h.includes('.') || LOCAL_NAME.test(h);
}

/**
 * Checks an address by its text alone.
 * @param {(string|!URL)} href The address.
 * @param {{https: (boolean|undefined)}=} opts https: true to refuse http.
 * @return {!URL} The address.
 * @throws {Error} When it may not be opened.
 */
export function publicName(href, {https = false} = {}) {
  let u;
  try {
    u = new URL(href);
  } catch {
    throw new Error('not a web address');
  }
  if (u.protocol !== 'https:' && (https || u.protocol !== 'http:')) throw new Error(https ? 'not an https address' : 'not http or https');
  if (u.username || u.password) throw new Error('an address with a sign-in in it, not opened');
  if (localHost(u.hostname)) throw new Error(`a local or private address, not opened: ${u.host}`);
  return u;
}

/**
 * Looks a host up and refuses it when any answer is private.
 * @param {string} hostname The host.
 * @param {function(string, !Object): !Promise<!Array<!Object>>} lookup
 * @return {!Promise<!Array<{address: string, family: number}>>} Where it is.
 */
async function resolvePublic(hostname, lookup) {
  const host = plainHost(hostname);
  if (localHost(host)) throw new Error(`a local or private address, not opened: ${host}`);
  const family = net.isIP(host);
  const found = family ? [{address: host, family}] : await lookup(host, {all: true});
  if (!found.length || found.some((a) => isPrivateAddress(a.address))) {
    throw new Error(`not opened: ${host} leads to an address on this computer or its network`);
  }
  return found;
}

/**
 * Checks an address, and where its name leads.
 * @param {(string|!URL)} href The address.
 * @param {{https: (boolean|undefined), lookup: (function(string, !Object):
 *     !Promise<!Array<!Object>>|undefined)}=} opts lookup: for tests.
 * @return {!Promise<!URL>} The address.
 * @throws {Error} When it may not be opened. A name that does not exist
 *     keeps its code (ENOTFOUND).
 */
export async function checkPublic(href, {https = false, lookup = dns.lookup} = {}) {
  const u = publicName(href, {https});
  await resolvePublic(u.hostname, lookup);
  return u;
}

/**
 * One GET, never repeated. Every redirect is checked before it is
 * followed, and the body is read up to a limit.
 * @param {(string|!URL)} href The address.
 * @param {{max: number, timeoutMs: (number|undefined),
 *     cut: (boolean|undefined),
 *     https: (boolean|undefined), headers: (!Object|undefined),
 *     allowLocal: (boolean|undefined), fetcher: (!Function|undefined),
 *     lookup: (!Function|undefined)}} opts max: the most bytes read.
 *     cut: give the first `max` bytes of a longer body, not an error.
 *     timeoutMs: for each hop, its body included. https: refuse http.
 *     allowLocal: for tests that serve their own pages. fetcher: for
 *     tests; its names are not looked up unless lookup is given.
 * @return {!Promise<{status: number, url: string, headers: !Headers,
 *     body: !Buffer}>} The last answer, whatever its status.
 * @throws {Error} When an address is refused, the site cannot be reached or
 *     the body is over the limit. No message holds more of an address than
 *     its host: a signed link is a password.
 */
export async function fetchPublic(href, {max, cut = false, timeoutMs = 20000, https = false, headers = {}, allowLocal = false,
  fetcher = fetch, lookup = fetcher === fetch ? dns.lookup : null}) {
  const check = async (to) => allowLocal ? new URL(to) : lookup ? checkPublic(to, {https, lookup}) : publicName(to, {https});
  let u = await check(href);
  for (let hop = 0; hop <= 5; hop++) {
    const res = await fetcher(u.href, {headers, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)});
    const next = MOVED.has(res.status) && res.headers.get('location');
    if (next) {
      await res.body?.cancel();
      u = await check(new URL(next, u));
      continue;
    }
    const over = () => new Error(`over ${Math.round(max / 1024 / 1024)} MB: ${u.host}`);
    if (!cut && Number(res.headers.get('content-length')) > max) {
      await res.body?.cancel();
      throw over();
    }
    const chunks = [];
    let size = 0;
    for await (const c of res.body ?? []) {
      size += c.length;
      // Counted as it arrives: a site need not say how much is coming.
      if (size > max && !cut) throw over();
      chunks.push(c);
      if (size > max) break;
    }
    return {status: res.status, url: u.href, headers: res.headers, body: Buffer.concat(chunks).subarray(0, max)};
  }
  throw new Error(`more than 5 redirects: ${u.host}`);
}

/**
 * Starts a proxy on this computer that connects a browser to public
 * addresses only. The browser itself follows redirects and loads what a
 * page names, so checking the page's address alone is not enough.
 *
 *   const proxy = await startPublicProxy();
 *   const browser = await chromium.launch({proxy: {server: proxy.server}});
 *   ...
 *   await browser.close();
 *   proxy.close();
 *
 * Playwright sends requests for this computer through it too, which
 * Chromium alone would not. https passes through unread.
 * @param {{lookup: (!Function|undefined)}=} opts For tests.
 * @return {!Promise<{server: string, refused: !Array<string>,
 *     close: function(): void}>} refused: the hosts it turned away.
 */
export async function startPublicProxy({lookup = dns.lookup} = {}) {
  const refused = [];
  const open = new Set();
  const track = (socket) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    socket.on('error', () => socket.destroy());
    return socket;
  };
  /** Connects to the very addresses that were checked. */
  const connectTo = async (host, port) => {
    let found;
    try {
      found = await resolvePublic(host, lookup);
    } catch (e) {
      if (!e.code) refused.push(host);
      throw e;
    }
    return track(net.connect({host: plainHost(host), port, autoSelectFamily: true,
      lookup: (h, o, done) => o.all ? done(null, found) : done(null, found[0].address, found[0].family)}));
  };
  const server = http.createServer(async (req, res) => {
    try {
      const u = publicName(req.url);
      if (u.protocol !== 'http:') throw new Error('http only');
      const socket = await connectTo(u.hostname, Number(u.port) || 80);
      const {'proxy-connection': drop, ...headers} = req.headers;
      const out = http.request({createConnection: () => socket, method: req.method, path: u.pathname + u.search,
        headers: {...headers, connection: 'close'}}, (back) => {
        res.writeHead(back.statusCode, back.headers);
        back.pipe(res);
      });
      out.on('error', () => res.destroy());
      req.pipe(out);
    } catch {
      res.writeHead(403).end();
    }
  });
  server.on('connection', track);
  server.on('connect', async (req, client, head) => {
    try {
      const u = new URL(`http://${req.url}`);
      const socket = await connectTo(u.hostname, Number(u.port) || (req.url.endsWith(':80') ? 80 : 443));
      socket.on('connect', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) socket.write(head);
        socket.pipe(client).pipe(socket);
      });
      socket.on('close', () => client.destroy());
      client.on('close', () => socket.destroy());
    } catch {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  return {
    server: `http://127.0.0.1:${server.address().port}`,
    refused,
    close() {
      server.close();
      for (const s of open) s.destroy();
    },
  };
}
