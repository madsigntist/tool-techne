// The kit's public-address module: nothing it opens may be this computer
// or its network, however the address gets there.
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import {checkPublic, fetchPublic, isPrivateAddress, publicName, startPublicProxy} from '../kit/public-address.mjs';

/** Serves one answer per path on this computer, and lists what was asked. */
async function site(answers) {
  const asked = [];
  const server = http.createServer((req, res) => {
    asked.push(req.url);
    answers(req, res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${server.address().port}`;
  // Stands in for the internet: any public name reaches this server.
  const fetcher = (href, opts) => fetch(`${at}${new URL(href).pathname}`, opts);
  return {asked, fetcher, at, port: server.address().port, close: () => server.close(() => {}) && server.closeAllConnections()};
}

test('an address that is not public is refused by its text', () => {
  for (const bad of ['localhost', 'localhost.', 'x.localhost', 'nas.local', 'nas.home', 'router.home.arpa', 'intranet', '127.0.0.1',
    '127.1', '2130706433', '0x7f.1', '0.0.0.0', '0.0.0.1', '10.1.2.3', '100.64.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '224.0.0.1',
    '[::1]', '[::]', '[::ffff:127.0.0.1]', '[::ffff:10.0.0.1]', '[fc00::1]', '[fd12::1]', '[fe80::1]']) {
    assert.throws(() => publicName(`http://${bad}/`), /local or private/, bad);
  }
  for (const bad of ['ftp://a.com', 'file:///c:/x', 'javascript:1', 'a.com']) assert.throws(() => publicName(bad), /not/, bad);
  assert.throws(() => publicName('https://user:pw@a.com'), /sign-in/);
  assert.throws(() => publicName('http://a.com', {https: true}), /https/);
  // Names that only start like a private IPv6 address are websites.
  for (const good of ['fcfurniture.com', 'fdhome.com', 'fe80store.com', '8.8.8.8', '172.32.0.1', '[2606:4700::1111]']) {
    assert.ok(publicName(`https://${good}/`), good);
  }
  assert.equal(isPrivateAddress('not an address'), true);
});

test('a public name that leads to a private address is refused', async () => {
  const to = (...ips) => async () => ips.map((address) => ({address, family: net.isIP(address)}));
  for (const ip of ['127.0.0.1', '100.100.1.1', '::1', '::ffff:192.168.0.1']) {
    await assert.rejects(checkPublic('https://shop.example.com/', {lookup: to(ip)}), /leads to an address on this computer/, ip);
  }
  await assert.rejects(checkPublic('https://shop.example.com/', {lookup: to('8.8.8.8', '10.0.0.1')}), /leads to/, 'one of two');
  assert.equal((await checkPublic('https://shop.example.com/x', {lookup: to('8.8.8.8')})).pathname, '/x');
});

test('a redirect is checked before it is followed', async () => {
  const s = await site((req, res) => {
    const to = {'/in': 'http://127.0.0.1/secret', '/name': 'https://nas.local/secret', '/on': '/page', '/round': '/round'}[req.url];
    res.writeHead(to ? 302 : 200, to ? {location: to} : {});
    res.end('page');
  });
  try {
    const get = (p) => fetchPublic(`https://shop.example.com${p}`, {max: 1000, fetcher: s.fetcher});
    await assert.rejects(get('/in'), /local or private/);
    await assert.rejects(get('/name'), /local or private/);
    assert.deepEqual(s.asked, ['/in', '/name'], 'the private address was never asked');
    const ok = await get('/on');
    assert.equal(ok.url, 'https://shop.example.com/page');
    assert.equal(ok.body.toString(), 'page');
    await assert.rejects(get('/round'), /more than 5 redirects/);
  } finally {
    s.close();
  }
});

test('a body over the limit is refused, whether or not its size is given', async () => {
  let sent = 0;
  const s = await site((req, res) => {
    if (req.url === '/said') {
      res.writeHead(200, {'content-length': 5e6});
      return res.write('x');
    }
    if (req.url === '/slow') return;
    if (req.url.startsWith('/long')) res.setHeader('content-length', 50003968);
    const more = () => {
      while (sent < 50e6 && res.write(Buffer.alloc(65536))) sent += 65536;
      if (sent < 50e6) res.once('drain', more);
      else res.end();
    };
    more();
  });
  try {
    const get = (p, opts) => fetchPublic(`https://shop.example.com${p}?token=topsecret`, {max: 1e6, fetcher: s.fetcher, ...opts});
    for (const p of ['/said', '/unsaid']) {
      await assert.rejects(get(p), (e) => /over 1 MB/.test(e.message) && !e.message.includes('topsecret'), p);
    }
    assert.ok(sent < 40e6, 'it stopped reading');
    for (const p of ['/long', '/unsaid']) {
      sent = 0;
      assert.equal((await get(p, {cut: true})).body.length, 1e6, p);
      assert.ok(sent < 40e6, 'it stopped reading a cut one too');
    }
    await assert.rejects(get('/slow', {timeoutMs: 200}), {name: 'TimeoutError'});
  } finally {
    s.close();
  }
});

test('the proxy connects a browser to public addresses only', async () => {
  const s = await site((req, res) => res.end('INSIDE'));
  const real = {'shop.example.com': '127.0.0.1', 'pub.example.com': '203.0.113.9'};
  const proxy = await startPublicProxy({lookup: async (h) => [{address: real[h], family: 4}]});
  const {port} = new URL(proxy.server);
  const ask = (opts) => new Promise((ok) => {
    const r = http.request({host: '127.0.0.1', port, ...opts}, (res) => ok(res.resume().statusCode));
    r.on('connect', (res, socket) => {
      socket.destroy();
      ok(res.statusCode);
    });
    r.on('error', (e) => ok(e.code));
    r.end();
  });
  try {
    for (const host of ['127.0.0.1', 'localhost', '[::1]', 'shop.example.com']) {
      assert.equal(await ask({path: `http://${host}:${s.port}/`}), 403, host);
      assert.equal(await ask({method: 'CONNECT', path: `${host}:${s.port}`}), 403, `CONNECT ${host}`);
    }
    assert.deepEqual(s.asked, [], 'nothing on this computer was asked');
    assert.ok(proxy.refused.includes('shop.example.com'));
  } finally {
    proxy.close();
    s.close();
  }
});
