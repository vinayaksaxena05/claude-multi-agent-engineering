import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { createBox, IMAGE, locate, runLine } from './box.mjs';
import { createGate } from './box/gate.mjs';

test('the gate passes only the exact addresses on its list', async (t) => {
  const echo = net.createServer((s) => s.pipe(s)).listen(0, '127.0.0.1');
  await once(echo, 'listening');
  const seen = [];
  const gate = createGate({ allowed: ['good.test:443'], log: () => {}, connect: ({ host, port }, done) => { seen.push(`${host}:${port}`); return net.connect(echo.address().port, '127.0.0.1', done); } }).listen(0, '127.0.0.1');
  await once(gate, 'listening');
  t.after(() => { gate.close(); gate.closeAllConnections(); echo.close(); });
  const ask = async (line) => {
    const s = net.connect(gate.address().port, '127.0.0.1');
    s.write(`${line} HTTP/1.1\r\nHost: x\r\n\r\n`);
    const [first] = await once(s, 'data');
    return [s, String(first).split('\r\n')[0]];
  };
  for (const bad of ['CONNECT evil.test:443', 'CONNECT good.test:80', 'CONNECT good.test.evil.test:443', 'CONNECT xgood.test:443', 'CONNECT GOOD.test:443', 'CONNECT 127.0.0.1:443', 'CONNECT good.test:443@evil.test:443', 'GET http://good.test/', 'POST /']) {
    const [s, answer] = await ask(bad);
    assert.match(answer, /^HTTP\/1\.1 (403|400)/, bad);
    s.destroy();
  }
  assert.deepEqual(seen, []);
  const [s, answer] = await ask('CONNECT good.test:443');
  assert.match(answer, / 200 /);
  s.write('hello');
  assert.equal(String((await once(s, 'data'))[0]), 'hello');
  s.destroy();
});

test('the box gets the project, a read-only .claude and its records, and nothing else', () => {
  process.env.ANTHROPIC_API_KEY = 'invented';
  const line = runLine({ name: 'My App', folder: path.join('P:', 'a, "b"', 'My App'), setup: path.join('P:', 'setup'), records: path.join('P:', 'rec'), command: ['claude', '-p'], owner: 'port-1' });
  delete process.env.ANTHROPIC_API_KEY;
  const all = (flag) => line.flatMap((a, i) => (a === flag ? [line[i + 1]] : []));
  assert.deepEqual(all('--mount'), ['type=volume,source=agent-floor-signin,target=/config',
    `"source=${path.join('P:', 'a, ""b""', 'My App')}",type=bind,target=/work/My App`,
    `"source=${path.join('P:', 'setup')}",type=bind,target=/work/My App/.claude,readonly`,
    `"source=${path.join('P:', 'rec')}",type=bind,target=/config/projects`]);
  assert.deepEqual(all('--label'), ['agent-floor.owner=port-1']);
  assert.deepEqual([all('--network'), all('--cap-drop'), all('--security-opt'), all('--user'), all('--pull')], [['agent-floor-inside'], ['ALL'], ['no-new-privileges'], ['1000:1000'], ['never']]);
  for (const flag of ['--read-only', '--rm', '--memory', '--memory-swap', '--pids-limit', '--cpus']) assert.ok(line.includes(flag), flag);
  assert.ok(!line.some((a) => /^(--privileged|--volume|-v|--publish|-p=.*|--cap-add|--device|--pid|--add-host)$/.test(a) || /docker\.sock|invented/.test(a)));
  assert.deepEqual(line.slice(line.indexOf(IMAGE)), [IMAGE, 'claude', '-p']);
});

test('cleaning keeps the sign-in and nothing else', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dash-clean-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const clean = () => spawnSync(process.execPath, [path.join(import.meta.dirname, 'box', 'clean.mjs'), dir]).status;
  await writeFile(path.join(dir, 'settings.json'), '{}');
  await mkdir(path.join(dir, 'skills', 'x'), { recursive: true });
  await mkdir(path.join(dir, 'projects'));
  assert.equal(clean(), 3, 'not signed in');
  const file = path.join(dir, '.credentials.json');
  const good = { accessToken: 'a-b_c.1', refreshToken: 'r', expiresAt: 5, scopes: ['user:inference', 'user:profile'], subscriptionType: null };
  await writeFile(file, JSON.stringify({ claudeAiOauth: { ...good, 'odd key': 'x', stash: 'x'.repeat(101), deep: { a: 1 }, lines: 'a\nb' }, stash: 'data from another project' }));
  await writeFile(path.join(dir, '.claude.json'), '{}');
  assert.equal(clean(), 0);
  assert.deepEqual((await readdir(dir)).sort(), ['.credentials.json', 'projects']);
  assert.deepEqual(await readdir(path.join(dir, 'projects')), []);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { claudeAiOauth: good }, 'nothing rides along with the sign-in');
  assert.equal(clean(), 0, 'cleaning twice changes nothing');
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { claudeAiOauth: good });
  // Many files, and folders in folders: nothing of it may stay, and the sign-in may.
  await writeFile(file, JSON.stringify({ claudeAiOauth: { ...good, list: ['data'] } }));
  await mkdir(path.join(dir, ...Array(40).fill('d')), { recursive: true });
  await mkdir(path.join(dir, 'many', '0'), { recursive: true });
  for (let i = 0; i < 10; i++) await Promise.all(Array.from({ length: 200 }, (_, j) => writeFile(path.join(dir, i % 2 ? 'many' : 'd', `f${i}-${j}`), '')));
  assert.equal(clean(), 0);
  assert.deepEqual((await readdir(dir)).sort(), ['.credentials.json', 'projects']);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { claudeAiOauth: good }, 'lists only where they belong');
  for (const odd of ['{', '{}', 'null', '{"claudeAiOauth":{}}', JSON.stringify({ claudeAiOauth: good, x: 'x'.repeat(40000) })]) { await writeFile(file, odd); assert.equal(clean(), 3, odd.slice(0, 30)); }
  await symlink(path.join(dir, 'projects'), path.join(dir, '.credentials.json'), 'junction');
  assert.equal(clean(), 3, 'a link is not a sign-in');
  assert.deepEqual(await readdir(dir), ['projects']);
});

test('Docker is found by full path, never in a relative folder; without it nothing is prepared', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dash-path-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, process.platform === 'win32' ? 'docker.exe' : 'docker');
  await writeFile(file, 'x');
  assert.equal(locate('docker', ['', '.', 'bin']), null);
  assert.equal(locate('docker', ['.', dir]), file);
  await assert.rejects(createBox({ root: dir, program: null }).prepare(), { code: 'NO_DOCKER' });
  await assert.rejects(createBox({ root: dir, program: file }).prepare(), { code: 'DOCKER_OFF' });
});

async function standIn(t, answers = {}, options = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dash-docker-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const answer = (a) => writeFile(path.join(dir, 'answers.json'), JSON.stringify(a));
  await answer(answers);
  await mkdir(path.join(dir, 'P', '.claude', 'hooks'), { recursive: true });
  await writeFile(path.join(dir, 'P', '.claude', 'hooks', 'g.py'), 'guard');
  const box = createBox({ root: dir, owner: 'port-1', program: process.execPath, before: [path.join(import.meta.dirname, 'fixtures', 'fake-docker.mjs'), dir], ...options });
  const calls = async () => (await readFile(path.join(dir, 'calls.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { dir, box, answer, calls };
}
const quiet = (t) => t.mock.method(console, 'error', () => {});

test('preparing cleans the store first, then makes the gate and its networks anew', async (t) => {
  const { box, calls } = await standIn(t);
  await box.sweep();
  await box.prepare();
  const all = await calls();
  const line = (...words) => all.findIndex((c) => words.every((w) => c.includes(w)));
  const order = [line('ps'), line('version'), line('image', IMAGE), line('/opt/clean.mjs'), line('rm', 'agent-floor-gate'), line('network', 'rm'), line('network', 'create', 'agent-floor-inside'), line('/opt/gate.mjs')];
  assert.ok(order.every((n, i) => n >= 0 && (!i || n > order[i - 1])), String(order));
  const has = (call, ...flags) => { for (const f of flags) assert.ok(call.join(' ').includes(f), f); };
  has(all[line('/opt/clean.mjs')], '--name agent-floor-run', '--network none', 'agent-floor.owner=port-1', '--read-only', '--cap-drop ALL');
  has(all[line('create', 'agent-floor-inside')], '--internal', '--ipv6=false', 'gateway_mode_ipv4=isolated');
  has(all[line('/opt/gate.mjs')], '--network agent-floor-outside', 'name=agent-floor-inside,alias=gate', 'agent-floor.owner=port-1', '--read-only', '--cap-drop ALL');
  assert.ok(!all[line('/opt/gate.mjs')].includes('--mount'), 'the gate gets no files');
});

test('every step that fails stops the preparation with its own message', async (t) => {
  quiet(t);
  const cases = { DOCKER_OFF: { version: [1] }, DOCKER_OLD: { version: [0, '27.5.1'] }, NO_BOX: { image: [1] }, NOT_SIGNED_IN: { clean: [3] }, BOX_BUSY: { clean: [125, '', 'The container name is already in use by x'] } };
  await Promise.all([...Object.entries(cases), ...[{ clean: [1] }, { 'network create --internal': [1] }, { 'network create agent': [1] }, { gate: [125] }].map((a) => ['BOX_FAILED', a])].map(async ([code, answers]) => {
    const { box } = await standIn(t, answers);
    await assert.rejects(box.prepare(), { code }, JSON.stringify(answers));
  }));
});

test('a run uses a fresh copy of .claude; stop removes the box and says so only when it is gone', async (t) => {
  quiet(t);
  const { dir, box, answer, calls } = await standIn(t, { rm: [1] }, { patience: 600 });
  const setup = path.join(box.configDir('P'), 'setup');
  await mkdir(setup, { recursive: true });
  await writeFile(path.join(setup, 'old.txt'), 'x');
  const child = box.run({ name: 'P', folder: path.join(dir, 'P'), command: ['claude'] });
  assert.equal(await readFile(path.join(dir, '.agent-work', 'box-records', '.gitignore'), 'utf8'), '*\n', 'transcripts stay out of Git');
  assert.deepEqual([await readdir(setup), await readFile(path.join(setup, 'hooks', 'g.py'), 'utf8')], [['hooks'], 'guard']);
  while (!(await calls()).length) await new Promise((r) => setTimeout(r, 20));
  assert.ok((await calls())[0].some((a) => a.includes(setup.replaceAll('"', '""')) && a.endsWith('/work/P/.claude,readonly')));
  assert.equal(await box.stop(child), false);
  assert.equal(child.exitCode, null, 'still there, so still shown');
  await answer({});
  assert.equal(await box.stop(child), true);
});

test('sweeping and leaving touch only boxes of the same owner', async (t) => {
  const { dir, box, calls } = await standIn(t);
  box.stopNow();
  assert.deepEqual(await calls(), [], 'nothing was used, so nothing is removed');
  await writeFile(path.join(dir, 'running'), '');
  // Not awaited: preparing has to wait for it by itself.
  box.sweep();
  await box.prepare();
  const first = (await calls()).map((c) => c[0]);
  assert.deepEqual(first.slice(0, 3), ['ps', 'rm', 'version']);
  await writeFile(path.join(dir, 'running'), '');
  box.stopNow();
  const all = (await calls()).filter((c) => c[0] === 'ps' || (c[0] === 'rm' && !c.includes('agent-floor-gate')));
  const ps = ['ps', '--all', '--quiet', '--filter', 'label=agent-floor.owner=port-1'];
  const rm = ['rm', '-f', '0123abcd'];
  assert.deepEqual(all, [ps, rm, ps, rm, ps]);
});

test('a run starts from a folder with letters beyond ASCII', async (t) => {
  const { dir, answer, calls } = await standIn(t);
  await answer({});
  const root = path.join(dir, 'Zoë 名');
  const folder = path.join(root, 'José');
  await mkdir(path.join(folder, '.claude', 'hooks', 'é'), { recursive: true });
  await writeFile(path.join(folder, '.claude', 'hooks', 'é', 'g.py'), 'guard');
  const box = createBox({ root, owner: 'port-1', program: process.execPath, before: [path.join(import.meta.dirname, 'fixtures', 'fake-docker.mjs'), dir] });
  for (let i = 0; i < 2; i++) {
    const child = box.run({ name: 'P', folder, command: ['claude'] });
    assert.equal(await readFile(path.join(box.configDir('P'), 'setup', 'hooks', 'é', 'g.py'), 'utf8'), 'guard');
    while ((await calls()).filter((c) => c[0] === 'run').length <= i) await new Promise((r) => setTimeout(r, 20));
    assert.equal(await box.stop(child), true);
  }
});

test('cleaning that takes too long says so and goes on', async (t) => {
  const { box, calls } = await standIn(t, { clean: ['slow'] }, { cleaning: 1500 });
  await assert.rejects(box.prepare(), { code: 'BOX_CLEANING' });
  assert.ok(!(await calls()).some((c) => c[0] === 'rm'), 'it is not cut off');
});
