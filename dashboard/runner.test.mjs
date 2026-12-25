import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createProjects, ruleFor, SETTINGS, setupOf } from './runner.mjs';
import { createReader } from './reader.mjs';
import { createServer } from './server.mjs';
import { makeEnv } from './fixtures/build.mjs';
import { fakeBox } from './fixtures/fake-box.mjs';

async function setup(t, options = {}) {
  const env = await makeEnv();
  await writeFile(path.join(env.root, '.claude', 'settings.local.json'), JSON.stringify({ hooks: { PreToolUse: ['guard'] }, permissions: { allow: ['Bash(personal *)'] } }));
  await mkdir(path.join(env.root, '.claude', 'hooks'));
  await writeFile(path.join(env.root, '.claude', 'hooks', 'guard_destructive_commands.py'), 'guard');
  const box = fakeBox(options);
  const make = () => createProjects({ root: env.root, box, pause: options.pause ?? 10 });
  const projects = await make();
  t.after(async () => { projects.killNow(); await projects.idle(); await env.cleanup(); });
  const show = (name = 'One') => projects.list().projects.find((p) => p.name === name);
  const calls = async (name = 'One') => (await readFile(path.join(env.dir, name, 'fake-calls.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
  const act = async (action, body, name = 'One') => { await projects.act(name, action, { seen: show(name).runs.length, ...body }); await projects.idle(); return show(name); };
  const create = async (idea = 'a tiny page', name = 'One') => { await projects.create({ name, idea, model: 'sonnet' }); await projects.idle(); return show(name); };
  return { env, box, projects, make, show, calls, act, create };
}
const after = (args, flag) => args[args.indexOf(flag) + 1];

test('a new project gets the scaffold, runs the kickoff and waits for approval', async (t) => {
  const { env, projects, create, calls } = await setup(t);
  const p = await create('a tiny page; "quotes" & $(echo no) `x`');
  assert.deepEqual([p.stage, p.status, p.runs.length, p.runs[0].kind], ['plan', 'waiting', 1, 'start']);
  assert.match(p.runs[0].reply, /^Done: \/project-kickoff One: a tiny page; "quotes" & \$\(echo no\) `x`$/, 'the idea arrives unchanged, as data');
  assert.deepEqual([projects.list().limits.fiveHour.used, projects.list().limits.week.used], [0.25, 0.5]);
  const folder = path.join(env.dir, 'One');
  await stat(path.join(folder, '.claude', 'agents', 'verifier.md'));
  assert.deepEqual(JSON.parse(await readFile(path.join(folder, '.claude', 'settings.local.json'), 'utf8')), SETTINGS, 'its own guard entry, nothing of this project\'s');
  const [call] = await calls();
  assert.ok(!call.args.some((a) => a.includes('tiny page')), 'project text is never on the command line');
  assert.ok(!call.args.some((a) => /bypass|dangerously/i.test(a)));
  assert.deepEqual([after(call.args, '--permission-mode'), after(call.args, '--permission-prompts'), after(call.args, '--session-id')], ['acceptEdits', 'none', p.session]);
  assert.equal(JSON.parse(after(call.args, '--settings')).permissions.blockWritesOutsideWorkingDirectories, true);
});

test('names, models and existing folders are checked before anything is created', async (t) => {
  const { env, projects } = await setup(t);
  for (const name of ['../x', 'a/b', 'a\\b', '.hidden', 'dot.', 'con', 'NUL.txt', 'a:b', '-x', 'é']) await assert.rejects(projects.create({ name, idea: 'x', model: 'sonnet' }), { code: 'BAD_NAME' }, name);
  for (const bad of [{ name: 'a', idea: '', model: 'sonnet' }, { name: 'a', idea: 'x', model: '--help' }, { idea: 'x', model: 'sonnet' }, { name: 'a', idea: ['x'], model: 'sonnet' }, null]) await assert.rejects(projects.create(bad), { code: 'BAD_INPUT' });
  await mkdir(path.join(env.dir, 'Taken'));
  await assert.rejects(projects.create({ name: 'Taken', idea: 'x', model: 'sonnet' }), { code: 'EXISTS' });
  assert.deepEqual(projects.list().projects, []);
});

test('changes resume the same session; each approval starts the next stage in a fresh one, up to done', async (t) => {
  const { create, act, calls } = await setup(t);
  const plan = await create();
  const changed = await act('change', { text: 'use blue' });
  assert.deepEqual([changed.stage, changed.status, changed.session], ['plan', 'waiting', plan.session]);
  const seen = [];
  for (let i = 0; i < 4; i++) { const p = await act('approve'); seen.push([p.stage, p.status]); }
  assert.deepEqual(seen, [['build', 'waiting'], ['check', 'waiting'], ['release', 'waiting'], ['release', 'done']]);
  const all = await calls();
  for (const c of all) if (/^\/(verify|release)/.test(c.prompt)) assert.match(c.prompt, /approved the plan.*accepts no finding/);
  assert.deepEqual(all.map((c) => /^\/([a-z-]+)|^(The user answers)/.exec(c.prompt)?.[0]), ['/project-kickoff', 'The user answers', '/implement', '/verify', '/release']);
  assert.equal(after(all[1].args, '--resume'), plan.session);
  assert.equal(new Set(all.map((c) => after(c.args, c.args.includes('--resume') ? '--resume' : '--session-id'))).size, 4);
});

test('a usage limit pauses, a crash fails, and both can continue', async (t) => {
  const { create, act } = await setup(t);
  const limited = await create('LIMIT');
  assert.deepEqual([limited.status, limited.resetsAt], ['paused', new Date(1800000000000).toISOString()]);
  await assert.rejects(act('approve'), { code: 'NOT_NOW' });
  const back = await act('continue');
  assert.deepEqual([back.status, back.resetsAt, back.runs.at(-1).kind], ['waiting', null, 'continue']);
  const crashed = await create('CRASH', 'Two');
  assert.deepEqual([crashed.status, crashed.note], ['failed', 'it broke']);
});

test('one project at a time; stop ends the process; a restart remembers', async (t) => {
  const { env, projects, make, show, calls } = await setup(t);
  await projects.create({ name: 'One', idea: 'HANG', model: 'haiku' });
  while (!show().runs[0].reply) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([show().status, show().runs[0].reply, projects.list().busy], ['running', 'Working on it', 'One']);
  await assert.rejects(projects.create({ name: 'Two', idea: 'x', model: 'haiku' }), { code: 'BUSY' });
  await assert.rejects(projects.act('One', 'change', { text: 'x' }), { code: 'NOT_NOW' });
  assert.equal((await make()).list().projects[0].status, 'stopped', 'a run that outlived its dashboard is not shown as running');
  await projects.act('One', 'stop');
  assert.deepEqual([show().status, projects.list().busy], ['stopped', null]);
  await assert.rejects(projects.act('One', 'stop'), { code: 'NOT_NOW' });
  assert.equal((await calls()).length, 1);
  const saved = (await make()).list().projects[0];
  assert.deepEqual([saved.status, saved.stage, saved.session], ['stopped', 'plan', show().session]);
  await writeFile(path.join(env.root, '.agent-work', 'projects', 'bad.json'), '{');
  assert.equal((await make()).list().projects.length, 1, 'a damaged record does not hide the others');
});

test('refused actions are listed once, and only an exact one can be allowed', async (t) => {
  const { create, act, calls } = await setup(t);
  const p = await create('REFUSED');
  assert.deepEqual(p.runs[0].denied, [{ tool: 'Bash', detail: 'npm test', rule: 'Bash(npm test)' }, { tool: 'Bash', detail: 'del *.tmp', rule: null }]);
  for (const index of [1, 5, -1, '0', undefined]) await assert.rejects(act('allow', { index }), { code: 'BAD_INPUT' });
  await act('allow', { index: 0 });
  assert.deepEqual(JSON.parse(after((await calls()).at(-1).args, '--settings')).permissions.allow, ['WebSearch', 'Bash(npm test)'], 'no command runs unasked before a plan is approved');
  await act('approve');
  const built = JSON.parse(after((await calls()).at(-1).args, '--settings')).permissions.allow;
  assert.ok(built.includes('Bash(node --test *)') && !built.includes('WebFetch'));
  assert.ok(!JSON.parse(after((await calls())[0].args, '--settings')).permissions.allow.some((r) => /^(Bash|PowerShell)(\(\*|$)/.test(r)), 'no rule allows every command');
  assert.equal(ruleFor('Bash', { command: 'terraform destroy' }, 'Potentially irreversible operation detected'), null);
  assert.equal(ruleFor('Bash', { command: 'a\nb' }), null);
  assert.equal(ruleFor('WebFetch', { url: 'https://example.com/a?b' }), null, 'the box cannot open pages, so allowing one would not help');
  for (const odd of ['\u202e', '\u200b', '\t', '\u2028']) assert.equal(ruleFor('Bash', { command: `npm ${odd}test` }), null);
  assert.equal(ruleFor('Write', { file_path: 'x' }), null);
});

test('without a working box nothing is created, changed or started', async (t) => {
  const { env, box, projects, create, act, calls, show } = await setup(t);
  box.problem = 'DOCKER_OFF';
  await assert.rejects(create(), { code: 'DOCKER_OFF' });
  await assert.rejects(stat(path.join(env.dir, 'One')), { code: 'ENOENT' });
  assert.deepEqual(projects.list().projects, []);
  box.problem = null;
  await create('REFUSED');
  box.problem = 'NOT_SIGNED_IN';
  const before = JSON.stringify(show());
  for (const [action, body] of [['approve'], ['change', { text: 'x' }], ['allow', { index: 0 }]]) await assert.rejects(act(action, body), { code: 'NOT_SIGNED_IN' }, action);
  assert.deepEqual([JSON.stringify(show()), (await calls()).length, projects.list().busy], [before, 1, null]);
  box.problem = null;
  assert.equal((await act('approve')).stage, 'build');
});

test('a second order while the box is being prepared is refused', async (t) => {
  const { box, projects } = await setup(t);
  const first = projects.create({ name: 'One', idea: 'x', model: 'haiku' });
  await assert.rejects(projects.create({ name: 'Two', idea: 'x', model: 'haiku' }), { code: 'BUSY' });
  await first;
  assert.equal(box.prepared, 1);
});

test('a project always gets the guard, or is not made at all', async (t) => {
  const { env, projects, create } = await setup(t);
  await rm(path.join(env.root, '.claude', 'settings.local.json'));
  await create();
  assert.deepEqual(JSON.parse(await readFile(path.join(env.dir, 'One', '.claude', 'settings.local.json'), 'utf8')), SETTINGS);
  assert.equal(await readFile(path.join(env.root, '.agent-work', 'projects', '.gitignore'), 'utf8'), '*\n', 'ideas and reports stay out of Git');
  const guard = path.join(env.root, '.claude', 'hooks', 'guard_destructive_commands.py');
  for (const without of [() => writeFile(guard, ''), () => rm(guard)]) {
    await without();
    await assert.rejects(projects.create({ name: 'Two', idea: 'x', model: 'sonnet' }), { code: 'NO_GUARD' });
  }
  await assert.rejects(stat(path.join(env.dir, 'Two')), { code: 'ENOENT' });
});

test('a replaced certificate gets advice the user can follow', async (t) => {
  const { create, calls } = await setup(t);
  const { status, note, runs } = await create('SCANNED');
  assert.deepEqual([status, runs.length, (await calls()).length], ['failed', 1, 1], 'not repeated after the first reply');
  assert.match(note, /antivirus/);
  assert.doesNotMatch(note, /NODE_EXTRA_CA_CERTS/);
});

test('a start cut off by a replaced certificate is repeated, as the same run', async (t) => {
  const { box, projects, create, act, calls } = await setup(t);
  const p = await create('CUT_OFF_3');
  assert.deepEqual([p.status, p.note, p.runs.length, p.runs[0].kind, projects.list().busy], ['waiting', null, 1, 'start', null]);
  const all = await calls();
  assert.deepEqual([all.length, box.prepared, new Set(all.map((c) => c.prompt)).size], [4, 4, 1], 'the same order each time, from a fresh box');
  assert.equal(new Set(all.map((c) => after(c.args, '--session-id'))).size, 4);
  assert.equal(p.session, after(all[3].args, '--session-id'));
  await act('change', { text: 'CUT_OFF_6' });
  const later = (await calls()).slice(4);
  assert.deepEqual(later.map((c) => after(c.args, '--resume')), Array(3).fill(p.session), 'a run that had begun is resumed');
});

test('repeating a start ends after ten times, and does not double the order', async (t) => {
  const { create, act, calls } = await setup(t);
  const p = await create('CUT_OFF_12');
  assert.deepEqual([p.status, /antivirus/.test(p.note), p.runs.length, (await calls()).length], ['failed', true, 1, 11]);
  const changed = await act('change', { text: 'use blue' });
  assert.deepEqual([changed.status, changed.runs.length], ['waiting', 2]);
  const { prompt } = (await calls()).at(-1);
  assert.deepEqual([(await calls()).length, prompt.split('/project-kickoff').length, prompt.split('use blue').length], [13, 2, 2]);
});

test('no other failure is repeated, nor a start that changed the agent setup', async (t) => {
  const { create, calls } = await setup(t);
  const other = await create('CUT_OFF_1 OVERLOADED');
  assert.deepEqual([other.status, other.note, other.runs.length, (await calls()).length], ['failed', 'API Error: 529 Overloaded', 1, 1]);
  const changed = await create('CUT_OFF_1 PLANT', 'Two');
  assert.deepEqual([changed.status, /^During this run/.test(changed.note), changed.runs.length, (await calls('Two')).length], ['failed', true, 1, 1]);
});

test('while a start is waiting to be repeated, Stop works, nothing else starts and a crash is noticed', async (t) => {
  const { box, projects, make, show, calls } = await setup(t, { pause: 600 });
  await projects.create({ name: 'One', idea: 'CUT_OFF_20', model: 'haiku' });
  while (!show().note) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual([show().status, /1 of 10/.test(show().note), show().runs[0].reply], ['running', true, '']);
  await assert.rejects(projects.create({ name: 'Two', idea: 'x', model: 'haiku' }), { code: 'BUSY' });
  assert.equal((await make()).list().projects[0].status, 'stopped');
  await projects.act('One', 'stop');
  assert.deepEqual([show().status, show().note, show().runs[0].reply, projects.list().busy, (await calls()).length, box.stopped], ['stopped', 'You stopped it.', '', null, 1, 0]);
});

test('a box that is gone when a start is repeated is reported', async (t) => {
  const { box, projects, show } = await setup(t, { pause: 300 });
  await projects.create({ name: 'One', idea: 'CUT_OFF_20', model: 'haiku' });
  while (!show().note) await new Promise((r) => setTimeout(r, 10));
  box.problem = 'DOCKER_OFF';
  await projects.idle();
  assert.deepEqual([show().status, /^Docker is not running/.test(show().note), projects.list().busy], ['failed', true, null]);
});

test('a box that floods the dashboard is stopped', async (t) => {
  const { box, create } = await setup(t);
  const p = await create('FLOOD');
  assert.equal(box.stopped, 1);
  assert.deepEqual([p.status, p.note], ['failed', 'The box sent more than the dashboard can read, so it was stopped.']);
});

test('an expired sign-in says what to do', async (t) => {
  const { create } = await setup(t);
  assert.match((await create('EXPIRED')).note, /box\.mjs signin/);
});

test('only our own page can act', async (t) => {
  const { env, projects } = await setup(t);
  const readerFor = (name) => createReader({ projectRoot: path.join(env.dir, name), configDir: env.configDir, newest: true });
  const server = createServer({ reader: createReader({ projectRoot: env.root, configDir: env.configDir }), port: 0, projects, readerFor });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port } = server.address();
  const call = (url, { method = 'POST', headers = {}, body = '{}' } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: { host: `127.0.0.1:${port}`, ...headers }, agent: false }, (res) => {
      let out = ''; res.setEncoding('utf8').on('data', (d) => { out += d; }).on('end', () => resolve({ status: res.statusCode, body: out, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(method === 'GET' ? undefined : body);
  });
  const page = await call('/', { method: 'GET' });
  const token = server.key;
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(page.body + JSON.stringify(page.headers), /[0-9a-f]{64}/, 'nothing served carries the key');
  const good = { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json', 'x-dashboard-key': token };
  const body = JSON.stringify({ name: 'One', idea: 'x', model: 'sonnet' });
  const bad = [{ origin: 'https://evil.example' }, { origin: undefined }, { origin: 'null' }, { origin: `http://localhost:${port}` }, { 'content-type': 'text/plain' }, { 'content-type': undefined },
    { 'x-dashboard-key': undefined }, { 'x-dashboard-key': '0'.repeat(64) }, { 'x-dashboard-key': token.slice(1) }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { host: 'evil.example' }];
  for (const change of bad) {
    const headers = Object.fromEntries(Object.entries({ ...good, ...change }).filter(([, v]) => v !== undefined));
    assert.equal((await call('/api/projects', { headers, body })).status, 403, JSON.stringify(change));
  }
  assert.deepEqual(projects.list().projects, [], 'nothing was started');
  assert.equal((await call('/api/projects', { headers: good, body: '{' })).status, 400);
  assert.equal((await call('/api/projects', { headers: good, body: `"${'x'.repeat(70000)}"` })).status, 413);
  for (const [url, status] of [['/api/projects/Nope/stop', 404], ['/api/projects/%zz/stop', 400], ['/api/projects/One', 404], ['/api/projects/a/b/c', 404]]) assert.equal((await call(url, { headers: good })).status, status, url);
  for (const url of ['/', '/api/state', '/api/file']) assert.equal((await call(url, { headers: good })).status, 405, url);

  const made = await call('/api/projects', { headers: good, body });
  assert.equal(made.status, 200);
  await projects.idle();
  assert.equal((await call('/api/projects/One/constructor', { headers: good })).status, 404);
  const list = JSON.parse((await call('/api/projects', { method: 'GET' })).body);
  assert.deepEqual([list.projects[0].name, list.projects[0].status], ['One', 'waiting']);
  for (const key of ['allow', 'order', 'sessions']) assert.ok(!(key in list.projects[0]), key);
  assert.equal((await call('/api/state?project=One', { method: 'GET' })).status, 200);
  for (const name of ['Two', '..', '']) assert.equal((await call(`/api/state?project=${name}`, { method: 'GET' })).status, 404);
});

test('a run that ended before its first reply starts its stage again instead of resuming nothing', async (t) => {
  const { create, act, calls } = await setup(t);
  const p = await create('EARLY');
  assert.equal(p.status, 'failed');
  await act('continue');
  await act('change', { text: 'in blue' });
  const all = await calls();
  assert.ok(all.every((c) => c.args.includes('--session-id') && c.prompt.startsWith('/project-kickoff One: EARLY')));
  assert.match(all[2].prompt, /in blue/);
  assert.equal(new Set(all.map((c) => after(c.args, '--session-id'))).size, 3);
});

test('closing the dashboard mid-run keeps the session, so Continue resumes it', async (t) => {
  const { env, projects, make } = await setup(t);
  await projects.create({ name: 'One', idea: 'HANG', model: 'haiku' });
  // What counts after a crash is what was saved.
  const saved = () => readFile(path.join(env.root, '.agent-work', 'projects', 'One.json'), 'utf8').then((s) => JSON.parse(s).runs[0]?.began, () => false);
  while (!await saved()) await new Promise((r) => setTimeout(r, 20));
  projects.killNow();
  const again = await make();
  const cut = again.list().projects[0];
  assert.deepEqual([cut.status, cut.runs[0].began, cut.runs[0].endedAt], ['stopped', true, cut.runs[0].startedAt]);
  await again.act('One', 'continue');
  await again.idle();
  const p = again.list().projects[0];
  assert.deepEqual([p.status, p.session], ['waiting', cut.session]);
});

test('a program left behind does not keep the project running', async (t) => {
  const { create, projects } = await setup(t);
  assert.equal((await create('LEFTOVER')).status, 'waiting');
  assert.equal(projects.list().busy, null);
});

test('a start that throws is a failure the user can retry', async (t) => {
  const { create, projects } = await setup(t, { command: ['bad\0name'] });
  const p = await create();
  assert.deepEqual([p.status, p.note, projects.list().busy], ['failed', 'The box could not be started.', null]);
});

test('a stale tab cannot approve or allow what it has not shown', async (t) => {
  const { create, act } = await setup(t);
  await create('REFUSED');
  for (const seen of [0, 2, undefined]) {
    await assert.rejects(act('approve', { seen }), { code: 'NOT_NOW' });
    await assert.rejects(act('allow', { index: 0, seen }), { code: 'NOT_NOW' });
  }
  assert.equal((await act('approve')).stage, 'build');
});

test('a project whose agent setup was changed does not start again', async (t) => {
  const { env, create, act, calls, show } = await setup(t);
  await create();
  const folder = path.join(env.dir, 'One');
  const before = setupOf(folder);
  const plant = { '.mcp.json': '{}', '.claude/settings.json': '{}', '.claude/skills/x/SKILL.md': 'x' };
  for (const [file, content] of Object.entries(plant)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
    await writeFile(path.join(folder, file), content);
    await act('change', { text: 'x' });
    assert.deepEqual([show().status, (await calls()).length], ['failed', 1], file);
    assert.match(show().note, /^Nothing was started/);
    await rm(path.join(folder, file));
  }
  assert.equal(setupOf(folder), before);
  await act('continue');
  assert.equal(show().status, 'waiting');
});

test('a usage line without a time does not break the dashboard', async (t) => {
  const { create, projects } = await setup(t);
  assert.equal((await create('ODD')).status, 'waiting');
  assert.deepEqual([projects.list().limits.fiveHour, projects.list().limits.week], [null, null]);
});

test('a setup changed during the run is reported at its end, even after the last stage, and at the next start of the dashboard', async (t) => {
  const { env, make, create, act, show } = await setup(t);
  await create();
  const planted = path.join(env.dir, 'One', '.claude', 'settings.json');
  for (let i = 0; i < 2; i++) await act('approve');
  await act('approve', { text: 'PLANT' });
  assert.deepEqual([show().stage, show().status], ['release', 'failed']);
  assert.match(show().note, /^During this run something changed/);
  await assert.rejects(act('approve'), { code: 'NOT_NOW' });
  await act('continue');
  assert.match(show().note, /^Nothing was started/);
  await rm(planted);
  assert.equal((await act('continue')).status, 'waiting');
  // Cut off by a crash, with something left behind.
  const file = path.join(env.root, '.agent-work', 'projects', 'One.json');
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), status: 'running' }));
  await writeFile(planted, '{}');
  const next = await make();
  assert.match(next.list().projects[0].note, /^During this run something changed/);
  await next.idle();
  // Left behind only after the start, by a box that was still at work.
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), status: 'running' }));
  await rm(planted);
  const later = await make();
  assert.equal(later.list().projects[0].status, 'stopped');
  await writeFile(planted, '{}');
  later.recheck();
  assert.deepEqual([later.list().projects[0].status, /^During this run/.test(later.list().projects[0].note)], ['failed', true]);
  await later.idle();
});

test('a rules folder with countless or huge files counts as changed without being read', async (t) => {
  const { env, create } = await setup(t);
  await create();
  const folder = path.join(env.dir, 'One');
  const before = setupOf(folder);
  await Promise.all(Array.from({ length: 5001 }, (_, i) => writeFile(path.join(folder, '.claude', `x${i}`), '')));
  assert.throws(() => setupOf(folder), /too many/);
  await Promise.all(Array.from({ length: 5001 }, (_, i) => rm(path.join(folder, '.claude', `x${i}`))));
  assert.equal(setupOf(folder), before);
  await writeFile(path.join(folder, '.claude', 'big'), Buffer.alloc(65 << 20));
  assert.throws(() => setupOf(folder), /too large/);
});

test('whatever the box prints, the record stays small', async (t) => {
  const { env, create } = await setup(t);
  const p = await create('HUGE');
  assert.ok(p.runs[0].denied.length <= 100 && p.runs[0].denied.every((d) => d.tool.length <= 100));
  assert.ok((await stat(path.join(env.root, '.agent-work', 'projects', 'One.json'))).size < 1 << 20);
});

test('well-formed nonsense from the box does not break the dashboard', async (t) => {
  const { create, projects } = await setup(t);
  await create('HOSTILE');
  assert.equal(projects.list().busy, null);
  assert.equal((await create('fine', 'Two')).status, 'waiting');
});

test('a stop that did not work is not called a stop', async (t) => {
  const { box, projects, show } = await setup(t);
  await projects.create({ name: 'One', idea: 'HANG', model: 'haiku' });
  while (!show().runs[0].reply) await new Promise((r) => setTimeout(r, 20));
  box.stuck = true;
  await assert.rejects(projects.act('One', 'stop'), { code: 'NOT_STOPPED' });
  assert.deepEqual([show().status, projects.list().busy], ['running', 'One']);
  box.stuck = false;
  await projects.act('One', 'stop');
  assert.equal(show().status, 'stopped');
});

test('a stage whose session is lost can start again', async (t) => {
  const { create, act, calls } = await setup(t);
  await create();
  assert.equal((await act('change', { text: 'LOST' })).status, 'failed');
  assert.equal((await act('continue')).status, 'waiting');
  // Only an error says that, not a report that quotes it.
  await act('change', { text: 'QUOTE' });
  await act('change', { text: 'x' });
  assert.deepEqual((await calls()).map((c) => c.args.includes('--resume')), [false, true, false, true, true]);
  assert.ok((await calls()).every((c) => after(c.args, '--setting-sources') === 'project,local'));
});
