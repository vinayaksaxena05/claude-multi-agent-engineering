import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createServer } from './server.mjs';
import { createReader } from './reader.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { NOW, ago, SID, SID2, SID3, makeEnv, prompt, use, result, plantCanary } from './fixtures/build.mjs';

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const directives = (s) => String(s).split(';').map((d) => d.trim()).filter(Boolean).sort();

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  s.close();
  await once(s, 'close');
  return port;
}

async function start(reader) {
  const port = await freePort();
  const server = createServer({ reader, port });
  assert.ok(server instanceof http.Server);
  assert.equal(server.listening, false, 'createServer must not start listening');
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const close = () => new Promise((done) => { server.closeAllConnections(); server.close(done); });
  return { port, close };
}

function request(port, path, { method = 'GET', host = `127.0.0.1:${port}`, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host, ...headers }, agent: false, timeout: 5000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
    req.end();
  });
}

let env, app;
const get = (path, opts) => request(app.port, path, opts);

before(async () => {
  env = await makeEnv();
  await plantCanary(env, 'CANARY');
  await env.main([prompt(ago(5))], SID2);
  app = await start(createReader({ projectRoot: env.root, configDir: env.configDir, now: () => NOW }));
});
after(async () => {
  await app?.close();
  await env?.cleanup();
});

function assertCommon(res) {
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(Object.keys(res.headers).filter((h) => h.startsWith('access-control-')), []);
}

function assertError(res, status) {
  assert.equal(res.status, status);
  assertCommon(res);
  const body = JSON.parse(res.body);
  assert.deepEqual(Object.keys(body), ['error']);
  assert.equal(typeof body.error, 'string');
  assert.ok(!/\\|[A-Za-z]:|\/\w+\/|\.m?js|\bat\s|dash-test|CANARY/.test(body.error), `leaky error: ${body.error}`);
}

test('GET / serves the page uncached with the exact CSP', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assertCommon(res);
  assert.match(res.headers['content-type'], /^text\/html/);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.deepEqual(directives(res.headers['content-security-policy']), directives(CSP));
  assert.match(res.body, /<html/i);
});

test('GET /api/sessions and /api/state return JSON; default session is the one with agents', async () => {
  const list = await get('/api/sessions');
  assert.equal(list.status, 200);
  assertCommon(list);
  assert.match(list.headers['content-type'], /^application\/json/);
  assert.deepEqual(JSON.parse(list.body).map((s) => [s.id, s.agentCount]), [[SID2, 0], [SID, 1]]);

  const state = await get('/api/state');
  assert.equal(state.status, 200);
  assertCommon(state);
  assert.match(state.headers['content-type'], /^application\/json/);
  assert.equal(JSON.parse(state.body).session, SID);
  assert.equal(JSON.parse((await get(`/api/state?session=${SID2}`)).body).session, SID2);
});

test('no response contains a canary', async () => {
  const paths = ['/', '/api/sessions', '/api/stats', '/api/state', `/api/state?session=${SID}`, '/api/state?session=CANARY-q', '/CANARY-path'];
  for (const path of paths) {
    const res = await get(path);
    if (!path.includes('CANARY')) assert.equal(res.status, 200, path);
    assert.ok(!/CANARY-(?!q\b|path\b)/.test(res.body + JSON.stringify(res.headers)), path);
    assert.ok(!res.body.includes('CANARY-q') && !res.body.includes('CANARY-path'), `echoed input: ${path}`);
  }
});

test('Host allow-list: localhost and 127.0.0.1 with the listening port only', async () => {
  const p = app.port;
  assert.equal((await get('/api/sessions', { host: `localhost:${p}` })).status, 200);
  assert.equal((await get('/api/sessions', { host: `127.0.0.1:${p}` })).status, 200);
  const bad = [`127.0.0.1:${p + 1}`, `localhost:80`, 'localhost', '127.0.0.1', `evil.example:${p}`, `localhost.evil.example:${p}`, `127.0.0.1.nip.io:${p}`, `0.0.0.0:${p}`, `localhost:${p}@evil.example`];
  for (const host of bad) {
    for (const path of ['/', '/api/state']) {
      const res = await get(path, { host });
      assert.equal(res.status, 403, `${JSON.stringify(host)} ${path}`);
      assertError(res, 403);
    }
  }
});

// http.request replaces an empty Host with its default, so this one is written to the socket by hand.
test('403 for an empty Host header', async () => {
  const socket = net.connect(app.port, '127.0.0.1');
  socket.end('GET /api/state HTTP/1.1\r\nHost: \r\nConnection: close\r\n\r\n');
  let reply = '';
  socket.setEncoding('utf8').on('data', (d) => { reply += d; });
  await once(socket, 'close');
  assert.match(reply, /^HTTP\/1\.1 403 /);
});

test('400 for a malformed session id, 404 for an unknown one', async () => {
  for (const id of ['abc', '..%2F..%2Fsecret', `${SID}x`]) assertError(await get(`/api/state?session=${id}`), 400);
  assertError(await get(`/api/state?session=${SID3}`), 404);
});

test('404 for unknown paths, including source files and traversal', async () => {
  for (const path of ['/nope', '/api', '/api/nope', '/server.mjs', '/reader.mjs', '/dashboard/index.html', '/../server.mjs', '/%2e%2e%2fserver.mjs']) {
    assertError(await get(path), 404);
  }
});

test('405 for every method but GET', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
    for (const path of ['/', '/api/state']) {
      const res = await get(path, { method, headers: { origin: 'https://evil.example' } });
      assert.equal(res.status, 405, `${method} ${path}`);
      assertCommon(res);
      if (method !== 'HEAD') assertError(res, 405);
    }
  }
});

test('a foreign Origin gets no CORS header', async () => {
  assertCommon(await get('/api/state', { headers: { origin: 'https://evil.example' } }));
});

test('an unexpected reader failure gives a 500 without paths or stack traces', async (t) => {
  const boom = async () => { throw new Error("EACCES: open 'C:\\Users\\someone\\.claude\\CANARY-fail.jsonl'"); };
  const broken = await start({ sessions: boom, state: boom, stats: boom, file: boom });
  t.after(broken.close);
  for (const path of ['/api/sessions', '/api/state', '/api/stats', '/api/file?path=x']) assertError(await request(broken.port, path), 500);
});

test('run directly: listens on loopback only, on PORT, and logs the address', { timeout: 15000 }, async (t) => {
  const port = await freePort();
  const child = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: String(port), CLAUDE_CONFIG_DIR: env.configDir, HOME: env.dir, USERPROFILE: env.dir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });
  let log = '';
  await new Promise((resolve, reject) => {
    const onData = (d) => { log += d; if (log.includes(String(port))) resolve(); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => reject(new Error(`server exited ${code}: ${log}`)));
  });
  assert.match(log, /127\.0\.0\.1|localhost/);
  assert.equal((await request(port, '/api/sessions')).status, 200);

  const outside = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  for (const host of [...outside, '::1']) {
    const reached = await new Promise((resolve) => {
      const s = net.connect({ host, port, timeout: 500 });
      s.on('connect', () => { s.destroy(); resolve(true); });
      s.on('timeout', () => { s.destroy(); resolve(false); });
      s.on('error', () => resolve(false));
    });
    assert.equal(reached, false, `reachable on a non-loopback-IPv4 address (${host.includes(':') ? 'IPv6' : 'network interface'})`);
  }
});

test('the API refuses requests made by other sites and is never stored', async () => {
  for (const [site, status] of [['cross-site', 403], ['same-site', 403], ['same-origin', 200], ['none', 200]]) {
    assert.equal((await get('/api/state', { headers: { 'sec-fetch-site': site } })).status, status, site);
  }
  assert.equal((await get('/', { headers: { 'sec-fetch-site': 'cross-site' } })).status, 200, 'a link to the page still opens');
  assert.equal((await get('/api/state')).headers['cache-control'], 'no-store');
});

test('a busy port gives a plain message, not a crash', async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))],
    { env: { ...process.env, PORT: String(app.port) }, stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  child.stderr.on('data', (d) => { said += d; });
  const [code] = await once(child, 'close');
  assert.equal(code, 1);
  assert.match(said, /^Port \d+ is in use\. The dashboard may already be running/);
  assert.ok(!said.includes('    at '));
});

test('/api/file opens listed deliverables as JSON and explains every refusal', async (t) => {
  const other = await makeEnv();
  t.after(other.cleanup);
  const saved = (name) => { const call = use(ago(50), 'Write', { file_path: `${other.root}/${name}` }); return [call, result(ago(49), call.message.content[0].id)]; };
  const names = ['page.html', '.env', 'gone.txt', 'data.bin', 'huge.txt'];
  await other.main([prompt(ago(60)), ...names.flatMap(saved)]);
  const put = (name, body) => writeFile(`${other.root}/${name}`, body);
  await mkdir(`${other.root}/src`);
  await Promise.all([put('page.html', '<script>1</script>'), put('.env', 'CANARY-secret'), put('data.bin', Buffer.from([1, 0, 2])), put('huge.txt', 'x'.repeat((2 << 20) + 1)), put('unlisted.txt', 'CANARY-unlisted')]);
  const own = await start(createReader({ projectRoot: other.root, configDir: other.configDir, now: () => NOW }));
  t.after(own.close);
  const open = (path, extra) => request(own.port, `/api/file?session=${SID}&path=${encodeURIComponent(path)}`, extra);

  const page = await open('page.html');
  assert.equal(page.status, 200);
  assertCommon(page);
  assert.match(page.headers['content-type'], /^application\/json/, 'never served as a page of its own');
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.deepEqual([JSON.parse(page.body).kind, JSON.parse(page.body).text], ['html', '<script>1</script>']);

  const refused = [['.env', 403], ['gone.txt', 404], ['data.bin', 415], ['huge.txt', 413], ['unlisted.txt', 404], ['../config', 404], ['', 404], ['src', 404],
    [`${other.root}/page.html`, 404], ['src/../page.html', 404], ['page.html\0', 404], ['page.html::$DATA', 404]];
  for (const [path, status] of refused) assertError(await open(path), status);
  assertError(await request(own.port, '/api/file'), 404);
  assertError(await request(own.port, '/api/file?session=nope&path=page.html'), 400);
  assertError(await request(own.port, `/api/file?session=${SID3}&path=page.html`), 404);
  assertError(await open('page.html', { headers: { 'sec-fetch-site': 'cross-site' } }), 403);
  assertError(await open('page.html', { method: 'POST' }), 405);
});
