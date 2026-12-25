import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBox, placeOf, PROBLEMS } from './box.mjs';
import { createReader, defaultConfigDir } from './reader.mjs';
import { createProjects } from './runner.mjs';

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; "
  + "img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PAGE = new URL('./index.html', import.meta.url);
const MAX_BODY = 64 * 1024;
const ERRORS = { BAD_SESSION: [400, 'Invalid session id'], NO_SESSION: [404, 'Unknown session'], ERR_INVALID_URL: [400, 'Bad request'],
  FILE_UNKNOWN: [404, 'This file is not a deliverable of this session.'],
  FILE_GONE: [404, 'This file no longer exists.'],
  FILE_SECRET: [403, 'This file is kept closed because its name suggests it holds secrets.'],
  FILE_OUTSIDE: [403, 'This file is kept closed because it links to a place outside the project.'],
  FILE_BIG: [413, 'This file is larger than 2 MB, so it cannot be shown here.'],
  FILE_BINARY: [415, 'This file is not text or a picture, so it cannot be shown here.'],
  NO_PROJECT: [404, 'Unknown project'], NO_ACTION: [404, 'Not found'],
  BAD_INPUT: [400, 'Something is missing or too long.'],
  BAD_NAME: [400, 'Use letters, digits, spaces, dots, dashes or underscores for the name, starting and ending with a letter or digit. Windows keeps a few names for itself, such as CON and NUL.'],
  EXISTS: [409, 'A folder with this name already exists. Choose another name.'],
  NO_FOLDER: [500, 'The project folder could not be created.'],
  HALF_MADE: [500, 'The folder was created, but the agent team could not be copied into it. Remove the folder or choose another name.'],
  NO_GUARD: [500, 'This project has no safety guard to give to a new project: .claude/hooks/guard_destructive_commands.py is missing or empty. If it is there, delete it. Then install the agent scaffold here again. Nothing was created.'],
  BUSY: [409, 'Another project is running. Wait for it to stop, or stop it first.'],
  NOT_NOW: [409, 'The project has moved on. Look at its current state and try again.'],
  TOO_LARGE: [413, 'The text is too long.'],
  ...Object.fromEntries(Object.entries(PROBLEMS).map(([code, message]) => [code, [503, message]])) };

const fail = (code) => Object.assign(new Error(code), { code });
const same = (a, b) => { const [x, y] = [Buffer.from(String(a)), Buffer.from(b)]; return x.length === y.length && timingSafeEqual(x, y); };

async function readJson(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw fail('TOO_LARGE');
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw fail('BAD_INPUT'); }
}

/** `projects` is optional: without it the dashboard only reads. */
export function createServer({ reader, port, projects = null, readerFor = null }) {
  // Never served: any program here can read what the server serves, including code an agent wrote. The user carries it to the page in the address.
  const key = randomBytes(32).toString('hex');
  const server = http.createServer(async (req, res) => {
    const send = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache', ...headers });
      res.end(body);
    };
    const json = (status, value) => send(status, 'application/json; charset=utf-8', JSON.stringify(value), { 'Cache-Control': 'no-store' });
    try {
      // Host allow-list blocks DNS rebinding. localPort is the real port even when listening on 0.
      const listening = req.socket.localPort ?? port;
      const hosts = [`localhost:${listening}`, `127.0.0.1:${listening}`];
      if (!hosts.includes(req.headers.host)) return json(403, { error: 'Forbidden' });
      const post = req.method === 'POST' && projects && /^\/api\/projects(\/|$)/.test(req.url);
      if (req.method !== 'GET' && !post) return send(405, 'application/json; charset=utf-8', '{"error":"Method not allowed"}', { Allow: 'GET' });
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      if (pathname === '/') {
        let page;
        try { page = await readFile(PAGE, 'utf8'); } catch { return send(503, 'text/plain; charset=utf-8', 'Dashboard page is not available.'); }
        return send(200, 'text/html; charset=utf-8', page, { 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' });
      }
      // Browsers label requests made by other sites; do no work for them.
      if (!['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return json(403, { error: 'Forbidden' });
      if (post) {
        // Three separate locks on anything that acts: our own origin, a type other sites cannot send unasked, and the key.
        if (req.headers.origin !== `http://${req.headers.host}` || !/^application\/json(;|$)/i.test(req.headers['content-type'] ?? '')) return json(403, { error: 'Forbidden' });
        if (!same(req.headers['x-dashboard-key'], key)) return json(403, { error: 'This page has no valid key. The key changes at every start of the dashboard.' });
        const body = await readJson(req);
        const [, name, action, extra] = /^\/api\/projects(?:\/([^/]+)\/([a-z]+))?(\/?.*)$/.exec(pathname);
        if (extra) throw fail('NO_ACTION');
        if (name === undefined) await projects.create(body);
        else await projects.act(decodeURIComponent(name), action, body);
        return json(200, projects.list());
      }
      if (pathname === '/api/projects') return json(200, projects ? projects.list() : { projects: [], stages: [], limits: null, busy: null, parent: null });
      const project = searchParams.get('project');
      if (project !== null && !projects?.has(project)) throw fail('NO_PROJECT');
      const source = project === null ? reader : readerFor(project);
      const session = searchParams.get('session') ?? undefined;
      if (pathname === '/api/sessions') return json(200, await source.sessions());
      if (pathname === '/api/state') return json(200, await source.state(session));
      if (pathname === '/api/stats') return json(200, await source.stats());
      if (pathname === '/api/file') return json(200, await source.file(session, searchParams.get('path')));
      return json(404, { error: 'Not found' });
    } catch (error) {
      const known = error instanceof URIError ? [400, 'Bad request'] : Object.hasOwn(ERRORS, error.code) ? ERRORS[error.code] : null;
      if (!known) console.error(`Request failed: ${error.code ?? error.name}`);
      if (error.code === 'TOO_LARGE') res.setHeader('Connection', 'close');
      return json(known?.[0] ?? 500, { error: known?.[1] ?? 'Internal error' });
    }
  });
  return Object.assign(server, { key });
}

if (import.meta.main === undefined) {
  console.error(`The dashboard needs Node 24.2 or later. This is ${process.version}.`);
  process.exitCode = 1;
} else if (import.meta.main) {
  const port = Number(process.env.PORT || 4317);
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const configDir = defaultConfigDir();
  // Whoever has the port is the only one with it, so what an earlier dashboard on this port left behind is safe to remove.
  const box = createBox({ root, owner: `port-${port || randomUUID()}` });
  const projects = await createProjects({ root, box, parent: path.resolve(process.env.PROJECTS_DIR || path.dirname(root)) });
  const readers = new Map();
  const readerFor = (name) => {
    if (!readers.has(name)) readers.set(name, createReader({ projectRoot: path.join(projects.parent, name), configDir: box.configDir(name), seenAs: placeOf(name), newest: true }));
    return readers.get(name);
  };
  // Agents must not go on unseen once the dashboard is gone.
  process.on('exit', () => projects.killNow());
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit());
  const server = createServer({ reader: createReader({ projectRoot: root, configDir }), port, projects, readerFor });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is in use. The dashboard may already be running at http://127.0.0.1:${port}. To use another port, set PORT.`
      : `Could not start: ${error.code ?? error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    // Only now: a second dashboard that cannot have the port must not end the first one's run.
    box.sweep().then(projects.recheck);
    const address = `http://127.0.0.1:${server.address().port}`;
    console.log(`Dashboard at ${address}\nTo order and approve projects, open ${address}/#key=${server.key}\nKeep that address to yourself. It changes at every start.`);
  });
}
