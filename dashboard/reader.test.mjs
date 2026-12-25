import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { createReader } from './reader.mjs';
import { NOW, ago, SID, SID2, SID3, ROLES, makeEnv, prompt, use, say, result, launch, notice, noticeText, lines, plantCanary } from './fixtures/build.mjs';

async function setup(t) {
  const env = await makeEnv();
  t.after(env.cleanup);
  const clock = { now: NOW };
  env.clock = clock;
  env.reader = createReader({ projectRoot: env.root, configDir: env.configDir, now: () => clock.now });
  return env;
}
const only = (state) => {
  assert.equal(state.agents.length, 1);
  return state.agents[0];
};
const ms = (iso) => (iso === null ? null : Date.parse(iso));
const runs = (agent) => agent.runs.map((r) => [ms(r.startedAt), ms(r.endedAt), r.status]);
const at = (sec) => NOW - sec * 1000;
const targets = (agent) => agent.calls.map((c) => c.target);

/** One launched agent with the given rows; returns the agent from a fresh snapshot. */
async function one(t, { main = [], rows, meta }) {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa'), ...main]);
  await env.agent('aaa', rows, meta);
  return only(await env.reader.state());
}

// ---------- status ----------

test('open run with recent activity is running', async (t) => {
  const a = await one(t, { rows: [use(ago(5), 'Read')] });
  assert.equal(a.status, 'running');
  assert.deepEqual(runs(a), [[at(500), null, 'running']]);
});

test('quietAfterMs boundary separates running from quiet', async (t) => {
  assert.equal((await one(t, { rows: [use(ago(299), 'Read')] })).status, 'running');
  const q = await one(t, { rows: [use(ago(301), 'Read')] });
  assert.equal(q.status, 'quiet');
  assert.deepEqual(runs(q), [[at(500), null, 'quiet']]);
});

test('quietAfterMs option is honoured and reported', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(30), 'Read')]);
  const s = await createReader({ projectRoot: env.root, configDir: env.configDir, now: () => NOW, quietAfterMs: 10000 }).state();
  assert.equal(s.quietAfterMs, 10000);
  assert.equal(s.agents[0].status, 'quiet');
});

for (const [word, status] of [['completed', 'completed'], ['failed', 'failed'], ['killed', 'stopped'], ['exploded', 'unknown']]) {
  test(`notice "${word}" ends the run as ${status} at the notice time`, async (t) => {
    const a = await one(t, { rows: [use(ago(40), 'Read')], main: [notice(ago(39.9), 'aaa', word)] });
    assert.equal(a.status, status);
    assert.deepEqual(runs(a), [[at(500), at(39.9), status]]);
  });
}

test('notice for another agent does not end this run', async (t) => {
  const a = await one(t, { rows: [use(ago(5), 'Read')], main: [notice(ago(2), 'bbb', 'failed')] });
  assert.equal(a.status, 'running');
});

test('finished meta without notice is ended at last activity, after 10 s of silence', async (t) => {
  const a = await one(t, { rows: [use(ago(60), 'Read'), say(ago(30))], meta: { finished: true } });
  assert.equal(a.status, 'ended');
  assert.deepEqual(runs(a), [[at(500), at(30), 'ended']]);
});

test('an agent that broke off is failed, and only that one', async (t) => {
  // As Claude Code 2.1.355 wrote it when the connection of a real agent failed.
  const row = { ...result(ago(20), 'toolu_x', { error: true }), toolUseResult: 'Error: Agent terminated early due to an API error: API Error' };
  const a = await one(t, { rows: [use(ago(60), 'Read')], main: [row], meta: { finished: true, toolUseId: 'toolu_x' } });
  assert.deepEqual([a.status, runs(a)], ['failed', [[at(500), at(20), 'failed']]]);
  const other = await one(t, { rows: [use(ago(60), 'Read')], main: [row], meta: { finished: true, toolUseId: 'toolu_y' } });
  assert.equal(other.status, 'ended');
});

test('a call that breaks off again and again is one failure', async (t) => {
  const row = (sec) => ({ ...result(ago(sec), 'toolu_x', { error: true }), toolUseResult: 'Error: Agent terminated early due to an API error' });
  // Activity after each one would otherwise make a new run every time.
  const a = await one(t, { rows: [60, 50, 40, 30].map((s) => use(ago(s), 'Read')), main: [55, 45, 35].map(row), meta: { finished: true, toolUseId: 'toolu_x' } });
  assert.equal(runs(a).filter((r) => r[2] === 'failed').length, 1);
});

test('finished meta with activity in the last 10 s stays running', async (t) => {
  const a = await one(t, { rows: [use(ago(8), 'Read')], meta: { finished: true } });
  assert.equal(a.status, 'running');
});

for (const [first, status] of [['killed', 'stopped'], ['completed', 'completed']]) {
  test(`resume after ${status} gives two runs; leftover finished:true does not end the second`, async (t) => {
    const a = await one(t, {
      rows: [use(ago(300), 'Read'), prompt(ago(60), 'carry on'), use(ago(3), 'Grep')],
      main: [notice(ago(299), 'aaa', first), notice(ago(298), 'aaa', first, 'remove')],
      meta: { finished: true },
    });
    assert.equal(a.status, 'running');
    assert.deepEqual(runs(a), [[at(500), at(299), status], [at(60), null, 'running']]);
  });
}

test('resumed run that completes keeps both runs', async (t) => {
  const a = await one(t, {
    rows: [use(ago(300), 'Read'), prompt(ago(60)), say(ago(40))],
    main: [notice(ago(299), 'aaa', 'killed'), notice(ago(39.99), 'aaa', 'completed')],
    meta: { finished: true },
  });
  assert.equal(a.status, 'completed');
  assert.deepEqual(runs(a), [[at(500), at(299), 'stopped'], [at(60), at(39.99), 'completed']]);
});

for (const [delta, count] of [[0.9, 1], [1.0, 1], [1.1, 2]]) {
  test(`activity ${delta * 1000} ms after an end gives ${count} run(s)`, async (t) => {
    const a = await one(t, { rows: [use(ago(101), 'Read'), say(ago(100 - delta))], main: [notice(ago(100), 'aaa', 'completed')] });
    assert.equal(a.runs.length, count);
    assert.equal(a.status, count === 1 ? 'completed' : 'running');
  });
}

test('notice written before the last rows are flushed is not latched', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa'), notice(ago(20), 'aaa', 'completed')]);
  await env.agent('aaa', [use(ago(40), 'Read')]);
  assert.equal(only(await env.reader.state()).status, 'completed');
  await env.append(env.agentFile('aaa'), lines([say(ago(19.5))]));
  const a = only(await env.reader.state());
  assert.deepEqual(runs(a), [[at(500), at(20), 'completed']]);
});

test('notice appended on a later poll ends a running agent', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(5), 'Read')]);
  assert.equal(only(await env.reader.state()).status, 'running');
  await env.append(env.mainFile(), lines([notice(ago(4), 'aaa', 'failed')]));
  assert.equal(only(await env.reader.state()).status, 'failed');
});

test('status moves from running to quiet as the clock advances, without file changes', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(5), 'Read')]);
  assert.equal(only(await env.reader.state()).status, 'running');
  env.clock.now = NOW + 300000;
  const s = await env.reader.state();
  assert.equal(only(s).status, 'quiet');
  assert.equal(ms(s.generatedAt), env.clock.now);
});

// ---------- traps ----------

test('inherited rows older than the launch are not activity', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(100), 'aaa')]);
  await env.agent('aaa', [prompt(ago(450)), use(ago(440), 'Read', { file_path: '/x/inherited.txt' }), use(ago(20), 'Read', { file_path: '/x/own.txt' })]);
  const a = only(await env.reader.state());
  assert.deepEqual(runs(a), [[at(100), null, 'running']]);
  assert.deepEqual(targets(a), ['own.txt']);
});

test('attachment and system rows after an end do not resume the run', async (t) => {
  const a = await one(t, {
    rows: [
      use(ago(200), 'Read'),
      { type: 'attachment', timestamp: ago(400), attachment: { type: 'invented' } },
      { type: 'attachment', timestamp: ago(3), attachment: { type: 'invented' } },
      { type: 'system', timestamp: ago(2), content: 'invented' },
    ],
    main: [notice(ago(199), 'aaa', 'completed')],
  });
  assert.equal(a.status, 'completed');
  assert.equal(a.runs.length, 1);
});

test('activity is judged by timestamp, not by position in the file', async (t) => {
  const a = await one(t, { rows: [use(ago(5), 'Read'), use(ago(300), 'Read')] });
  assert.equal(a.status, 'running');
});

test('notice text in a tool result, user row, assistant text or attachment is ignored', async (t) => {
  const text = noticeText('aaa', 'failed');
  const a = await one(t, {
    rows: [use(ago(5), 'Read'), result(ago(4), 'toolu_z', { content: text })],
    main: [
      result(ago(4), 'toolu_y', { content: text }),
      prompt(ago(4), text),
      say(ago(4), text),
      { type: 'attachment', timestamp: ago(4), content: text },
      { type: 'queue-operation', operation: 'enqueue', timestamp: ago(4), content: `the user typed: ${text}` },
    ],
  });
  assert.equal(a.status, 'running');
  assert.equal(a.runs.length, 1);
});

test('remove and dequeue operations are ignored', async (t) => {
  const a = await one(t, {
    rows: [use(ago(5), 'Read')],
    main: [notice(ago(4), 'aaa', 'failed', 'remove'), notice(ago(3), 'aaa', 'killed', 'dequeue')],
  });
  assert.equal(a.status, 'running');
});

test('agent with no launch row and no notice starts at first own activity', async (t) => {
  const env = await setup(t);
  await env.main([prompt(ago(100))]);
  await env.agent('aaa', [prompt(ago(90)), use(ago(5), 'Read')]);
  assert.deepEqual(runs(only(await env.reader.state())), [[at(90), null, 'running']]);
});

for (const [name, meta] of [['missing', null], ['unparseable', '{not json']]) {
  test(`${name} meta.json gives role unknown and a derived status`, async (t) => {
    const a = await one(t, { rows: [use(ago(5), 'Read')], meta });
    assert.equal(a.role, 'unknown');
    assert.equal(a.status, 'running');
  });
}

test('one message split over several rows: every call listed, tokens counted once', async (t) => {
  const usage = { input_tokens: 10, cache_read_input_tokens: 200, cache_creation_input_tokens: 30, output_tokens: 4 };
  const a = await one(t, {
    rows: [
      say(ago(12), 'thinking it over', { msg: 'msg_split', usage }),
      use(ago(11), 'Read', { file_path: '/x/a.txt' }, { msg: 'msg_split', usage }),
      use(ago(10), 'Read', { file_path: '/x/b.txt' }, { msg: 'msg_split', usage }),
    ],
  });
  assert.equal(a.tokens, 244);
  assert.deepEqual(targets(a).sort(), ['a.txt', 'b.txt']);
});

// ---------- agent fields ----------

test('tokens come from the last assistant message only, and are null without one', async (t) => {
  const u = (n) => ({ usage: { input_tokens: n, cache_read_input_tokens: n * 2, cache_creation_input_tokens: n * 3, output_tokens: n * 4 } });
  const a = await one(t, { rows: [say(ago(30), 'a', u(1000)), say(ago(20), 'b', u(7)), result(ago(10), 'toolu_q')] });
  assert.equal(a.tokens, 70);
  assert.equal((await one(t, { rows: [prompt(ago(5))] })).tokens, null);
});

test('targets are basenames of file_path or notebook_path only, and calls carry UTC times', async (t) => {
  const a = await one(t, {
    rows: [
      use(ago(9), 'Read', { file_path: 'C:\\deep\\dir\\win.txt' }),
      use(ago(8), 'Read', { file_path: '/deep/dir/posix.txt' }),
      use(ago(7), 'NotebookEdit', { notebook_path: '/deep/nb.ipynb' }),
      use(ago(6), 'Bash', { command: 'ls /deep' }),
      use(ago(5), 'Grep', { pattern: 'needle', path: '/deep/dir' }),
    ],
  });
  const calls = [...a.calls].sort((x, y) => ms(x.at) - ms(y.at));
  assert.deepEqual(calls.map((c) => [c.tool, c.target]), [['Read', 'win.txt'], ['Read', 'posix.txt'], ['NotebookEdit', 'nb.ipynb'], ['Bash', null], ['Grep', null]]);
  assert.equal(calls[0].at, ago(9));
});

test('two agents of one role stay separate, ordered by first start; role, description, model reported', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(100), 'zzz'), launch(ago(50), 'aaa'), launch(ago(40), 'ggg')]);
  await env.agent('aaa', [say(ago(5), 'x', { model: 'claude-test-b' })], { description: 'second job' });
  await env.agent('zzz', [say(ago(5), 'x', { model: 'claude-test-a' })], { description: 'first job' });
  await env.agent('ggg', [say(ago(5))], { agentType: 'general-purpose' });
  const s = await env.reader.state();
  assert.deepEqual(s.agents.map((a) => [a.id, a.role, a.description, a.model]), [
    ['zzz', 'researcher', 'first job', 'claude-test-a'],
    ['aaa', 'researcher', 'second job', 'claude-test-b'],
    ['ggg', 'general-purpose', 'invented job', 'claude-test-1'],
  ]);
  assert.ok(!s.roles.some((r) => r.name === 'general-purpose' && r.group !== 'Other'));
});

test('all project roles are listed with their groups, even unused', async (t) => {
  const env = await setup(t);
  await env.main([prompt(ago(5))]);
  const s = await env.reader.state();
  const expected = Object.entries(ROLES).flatMap(([group, names]) => names.map((n) => `${n}:${group}`)).sort();
  assert.deepEqual(s.roles.map((r) => `${r.name}:${r.group}`).sort(), expected);
  assert.deepEqual(s.agents, []);
});

test('snapshot shape, orchestrator model, activity and status', async (t) => {
  const env = await setup(t);
  await env.main([use(ago(6), 'Read', { file_path: '/x/m.txt' }, { model: 'claude-test-main' }), result(ago(5), 'toolu_q')]);
  const s = await env.reader.state();
  assert.equal(s.session, SID);
  assert.equal(s.sourceError, null);
  assert.equal(s.parseErrors, 0);
  assert.equal(s.quietAfterMs, 300000);
  assert.equal(s.generatedAt, new Date(NOW).toISOString());
  assert.equal(ms(s.lastActivity), at(5));
  assert.equal(s.orchestrator.model, 'claude-test-main');
  assert.equal(s.orchestrator.status, 'running');
  assert.deepEqual(s.orchestrator.calls.map((c) => [c.tool, c.target]), [['Read', 'm.txt']]);
  env.clock.now = NOW + 86400000;
  assert.equal((await env.reader.state()).orchestrator.status, 'idle');
});

test('every orchestrator call is kept, so totals are true', async (t) => {
  const env = await setup(t);
  await env.main(Array.from({ length: 230 }, (_, i) => use(ago(300 - i), 'Read', { file_path: `/x/f${i}.txt` })));
  const names = (await env.reader.state()).orchestrator.calls.map((c) => c.target);
  assert.equal(names.length, 230);
});

// ---------- deliverables ----------

/** write call plus its result */
function wrote(sec, file, { tool = 'Write', error = false } = {}) {
  const call = use(ago(sec), tool, tool === 'NotebookEdit' ? { notebook_path: file } : { file_path: file });
  return [call, result(ago(sec - 0.5), call.message.content[0].id, { error })];
}

test('deliverables: successful writes inside the project, by agents and the main session', async (t) => {
  const env = await setup(t);
  const inside = (...p) => path.join(env.root, ...p);
  const pending = use(ago(20), 'Write', { file_path: inside('pending.txt') });
  await env.main([launch(ago(500), 'aaa'), ...wrote(60, inside('by-orchestrator.txt'))]);
  await env.agent('aaa', [
    ...wrote(90, inside('src', 'a.js')),
    ...wrote(80, inside('src', 'a.js'), { tool: 'Edit' }),
    ...wrote(70, inside('multi.js'), { tool: 'MultiEdit' }),
    ...wrote(65, inside('nb.ipynb'), { tool: 'NotebookEdit' }),
    ...wrote(60, inside('..hidden-but-inside.txt')),
    ...wrote(50, inside('failed.txt'), { error: true }),
    ...wrote(45, path.join(env.dir, 'elsewhere', 'out.txt')),
    ...wrote(40, `${env.root}${path.sep}..${path.sep}escaped.txt`),
    ...wrote(35, `${env.root}-old${path.sep}sibling.txt`),
    ...wrote(30, inside('read-only.txt'), { tool: 'Read' }),
    pending,
  ]);
  const s = await env.reader.state();
  assert.deepEqual(s.deliverables.map((d) => d.path).sort(), ['..hidden-but-inside.txt', 'by-orchestrator.txt', 'multi.js', 'nb.ipynb', 'src/a.js']);
  const own = s.deliverables.find((d) => d.path === 'by-orchestrator.txt');
  assert.deepEqual([own.agentId, own.role], ['main', 'orchestrator']);
  const a = s.deliverables.find((d) => d.path === 'src/a.js');
  assert.equal(a.agentId, 'aaa');
  assert.equal(a.role, 'researcher');
  assert.equal(a.changes.length, 2);
  assert.ok(ms(a.changes[0]) < ms(a.changes[1]));

  await env.append(env.agentFile('aaa'), lines([result(ago(10), pending.message.content[0].id)]));
  assert.ok((await env.reader.state()).deliverables.some((d) => d.path === 'pending.txt'), 'listed once its result arrives');
});

test('deliverables: two agents on one file give one entry each', async (t) => {
  const env = await setup(t);
  const file = path.join(env.root, 'shared.md');
  await env.main([launch(ago(500), 'aaa'), launch(ago(400), 'bbb')]);
  await env.agent('aaa', wrote(90, file));
  await env.agent('bbb', wrote(80, file, { tool: 'Edit' }), { agentType: 'verifier' });
  const s = await env.reader.state();
  assert.deepEqual(s.deliverables.map((d) => [d.path, d.agentId, d.role, d.changes.length]).sort(), [
    ['shared.md', 'aaa', 'researcher', 1], ['shared.md', 'bbb', 'verifier', 1],
  ]);
});

test('deliverables: Windows paths compare case-insensitively', { skip: process.platform !== 'win32' }, async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [...wrote(90, path.join(env.root.toUpperCase(), 'Case.txt')), ...wrote(80, path.join(env.root.toLowerCase(), 'case.txt'))]);
  const s = await env.reader.state();
  assert.equal(s.deliverables.length, 1);
  assert.equal(s.deliverables[0].path.toLowerCase(), 'case.txt');
  assert.equal(s.deliverables[0].changes.length, 2);
});

// ---------- sessions ----------

test('sessions are newest first with agent counts; default is newest with agents', async (t) => {
  const env = await setup(t);
  await env.main([prompt(ago(900))], SID);
  await env.agent('aaa', [say(ago(890))], {}, SID);
  await env.main([prompt(ago(600))], SID2);
  await env.agent('bbb', [say(ago(590))], {}, SID2);
  await env.agent('ccc', [say(ago(580))], {}, SID2);
  await env.main([prompt(ago(5))], SID3);
  await writeFile(path.join(env.projectDir, 'notes.jsonl'), 'junk\n');
  await mkdir(path.join(env.projectDir, 'model-calls'));
  await writeFile(path.join(env.projectDir, 'model-calls', 'x.jsonl'), 'junk\n');

  const list = await env.reader.sessions();
  assert.deepEqual(list.map((s) => [s.id, s.agentCount]), [[SID3, 0], [SID2, 2], [SID, 1]]);
  assert.ok(list.every((s) => new Date(s.lastActivity).toISOString() === s.lastActivity));
  assert.equal((await env.reader.state()).session, SID2);
  assert.equal((await env.reader.state(SID)).agents[0].id, 'aaa');
  assert.equal((await env.reader.state(SID3)).parseErrors, 0);
});

test('default session is the newest one when none has agents', async (t) => {
  const env = await setup(t);
  await env.main([prompt(ago(900))], SID);
  await env.main([prompt(ago(5))], SID2);
  assert.equal((await env.reader.state()).session, SID2);
});

test('bad and unknown session ids throw coded errors', async (t) => {
  const env = await setup(t);
  await env.main([prompt(ago(5))]);
  for (const bad of ['nope', '../secret', `${SID}/..`]) {
    await assert.rejects(env.reader.state(bad), { code: 'BAD_SESSION' }, bad);
  }
  await assert.rejects(env.reader.state(SID3), { code: 'NO_SESSION' });
});

test('missing project folder gives a plain sourceError and empty arrays', async (t) => {
  const env = await setup(t);
  await rm(env.projectDir, { recursive: true });
  const s = await env.reader.state();
  assert.equal(typeof s.sourceError, 'string');
  assert.ok(s.sourceError.length > 0);
  assert.ok(!/[\\/]|dash-test|ENOENT|\n/.test(s.sourceError), s.sourceError);
  assert.deepEqual([s.agents, s.deliverables, s.orchestrator.calls, s.roles], [[], [], [], []]);
  assert.deepEqual(await env.reader.sessions(), []);
});

// ---------- tailing ----------

async function live(t) {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(60), 'Read', { file_path: '/x/one.txt' })]);
  env.file = env.agentFile('aaa');
  env.poll = async () => {
    const s = await env.reader.state();
    return { targets: targets(only(s)), errors: s.parseErrors };
  };
  assert.deepEqual(await env.poll(), { targets: ['one.txt'], errors: 0 });
  return env;
}
const readRow = (sec, name) => use(ago(sec), 'Read', { file_path: `/x/${name}` });

test('appended rows appear once', async (t) => {
  const env = await live(t);
  await env.append(env.file, lines([readRow(30, 'two.txt')]));
  assert.deepEqual((await env.poll()).targets, ['one.txt', 'two.txt']);
  assert.deepEqual((await env.poll()).targets, ['one.txt', 'two.txt']);
});

test('a partial last line is kept and completed later without a parse error', async (t) => {
  const env = await live(t);
  const line = lines([readRow(30, 'two.txt')]);
  await env.append(env.file, line.slice(0, 25));
  assert.deepEqual(await env.poll(), { targets: ['one.txt'], errors: 0 });
  await env.append(env.file, line.slice(25));
  assert.deepEqual(await env.poll(), { targets: ['one.txt', 'two.txt'], errors: 0 });
});

test('a multi-byte character split across reads is decoded intact', async (t) => {
  const env = await live(t);
  const name = 'r\u00e9sum\u00e9-\u65e5\u{1F600}.txt';
  const bytes = Buffer.from(lines([readRow(30, name)]));
  const cut = bytes.indexOf(Buffer.from('\u{1F600}')) + 2;
  await env.append(env.file, bytes.subarray(0, cut));
  await env.poll();
  await env.append(env.file, bytes.subarray(cut));
  assert.deepEqual(await env.poll(), { targets: ['one.txt', name], errors: 0 });
});

test('a truncated file is read again from the start', async (t) => {
  const env = await live(t);
  await env.append(env.file, lines([readRow(40, 'two.txt'), readRow(35, 'three.txt')]));
  await env.poll();
  await writeFile(env.file, lines([readRow(10, 'new.txt')]));
  assert.deepEqual(await env.poll(), { targets: ['new.txt'], errors: 0 });
});

test('malformed lines are counted once and skipped', async (t) => {
  const env = await live(t);
  await env.append(env.file, lines(['{oops', readRow(30, 'two.txt')]));
  await env.append(env.mainFile(), 'not json at all\n');
  assert.deepEqual(await env.poll(), { targets: ['one.txt', 'two.txt'], errors: 2 });
  assert.deepEqual(await env.poll(), { targets: ['one.txt', 'two.txt'], errors: 2 });
});

test('a main transcript with a large embedded blob is read', async (t) => {
  const env = await setup(t);
  await env.main([prompt(ago(60), 'A'.repeat(3_000_000)), launch(ago(50), 'aaa'), notice(ago(1), 'aaa', 'completed')]);
  await env.agent('aaa', [say(ago(2))]);
  assert.equal(only(await env.reader.state()).status, 'completed');
  assert.equal(only(await env.reader.state()).status, 'completed');
});

async function fingerprint(dir) {
  const out = [];
  for (const name of (await readdir(dir, { recursive: true })).sort()) {
    const s = await stat(path.join(dir, name));
    out.push([name, s.isFile() ? (await readFile(path.join(dir, name))).toString('base64') : 'dir', s.isFile() ? s.mtimeMs : 0]);
  }
  return out;
}

test('reading changes nothing under the config dir', async (t) => {
  const env = await setup(t);
  await plantCanary(env, 'CANARY');
  const before = await fingerprint(env.configDir);
  await env.reader.sessions();
  await env.reader.state();
  await env.reader.state(SID);
  assert.deepEqual(await fingerprint(env.configDir), before);
});

// ---------- privacy ----------

test('canary in prompts, commands, URLs, patterns, outputs, contents and text never leaves the reader', async (t) => {
  const env = await setup(t);
  await plantCanary(env, 'CANARY');
  const s = await env.reader.state();
  // guard against passing because nothing was read
  assert.ok(only(s).calls.length >= 7);
  assert.ok(s.orchestrator.calls.length >= 7);
  assert.deepEqual(s.deliverables.map((d) => d.path), ['safe.txt', 'safe.txt']);
  const out = JSON.stringify([s, await env.reader.sessions(), await env.reader.stats()]);
  assert.deepEqual(out.match(/CANARY-\w+/g), null);
});

test('the main session is idle as soon as its turn ends, and running again on the next row', async (t) => {
  const env = await setup(t);
  const done = say(ago(3));
  done.message.stop_reason = 'end_turn';
  await env.main([done]);
  assert.equal((await env.reader.state()).orchestrator.status, 'idle');
  await env.main([done, prompt(ago(1))]);
  assert.equal((await env.reader.state()).orchestrator.status, 'running');
});

test('main session: rows that end a turn, and rows that say nothing about it', async (t) => {
  const env = await setup(t);
  const status = async (...rows) => {
    await env.main(rows);
    // A fresh reader per case: real transcripts only grow, these files are rewritten.
    const reader = createReader({ projectRoot: env.root, configDir: env.configDir, now: () => NOW });
    return (await reader.state()).orchestrator.status;
  };
  const end = (sec) => { const row = say(ago(sec)); row.message.stop_reason = 'end_turn'; return row; };
  const apiError = say(ago(2));
  Object.assign(apiError, { isApiErrorMessage: true });
  Object.assign(apiError.message, { stop_reason: 'stop_sequence', model: '<synthetic>' });
  const interrupt = { type: 'user', timestamp: ago(2), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } };
  assert.equal(await status(prompt(ago(9)), interrupt), 'idle');
  assert.equal(await status(prompt(ago(9)), apiError), 'idle');
  assert.equal(await status(end(9), prompt(ago(2), '<command-name>/model</command-name>')), 'idle');
  assert.equal(await status(end(9), { ...prompt(ago(2)), isMeta: true }), 'idle');
  assert.equal(await status(prompt(ago(9)), { ...prompt(ago(2)), isMeta: true }), 'running');
  assert.equal(await status(end(9), { ...prompt(ago(2)), isCompactSummary: true }), 'idle');
  assert.equal(await status(end(9), prompt(ago(2), '<bash-input>ls</bash-input>')), 'idle');
  const working = use(ago(2), 'Read');
  working.message.stop_reason = 'tool_use';
  assert.equal(await status(prompt(ago(9)), working), 'running');
});

test('main session turns: idle gaps, and a turn that just goes silent', async (t) => {
  const env = await setup(t);
  const end = say(ago(5000));
  end.message.stop_reason = 'end_turn';
  await env.main([prompt(ago(5100)), end, prompt(ago(4000)), prompt(ago(1000)), use(ago(5), 'Read')]);
  const { turns } = (await env.reader.state()).orchestrator;
  assert.deepEqual(turns.map((r) => [ms(r.startedAt), ms(r.endedAt)]),
    [[at(5100), at(5000)], [at(4000), at(3700)], [at(1000), at(700)], [at(5), null]]);
});

test('overlapping polls read appended rows once', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(9), 'Read')]);
  await env.reader.state();
  await env.append(env.agentFile('aaa'), lines(Array.from({ length: 50 }, () => use(ago(5), 'Read'))) + '{broken}\n');
  const all = await Promise.all(Array.from({ length: 20 }, () => env.reader.state()));
  for (const s of all) assert.deepEqual([only(s).calls.length, s.parseErrors], [51, 1]);
});

test('rows inherited from the parent add no tokens and no deliverables', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [say(ago(900)), ...wrote(800, path.join(env.root, 'parent.txt')), prompt(ago(499))]);
  const s = await env.reader.state();
  assert.deepEqual([only(s).tokens, only(s).calls, s.deliverables], [null, [], []]);
});

test('one unreadable session does not hide the others', async (t) => {
  const env = await setup(t);
  await env.main([launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(9), 'Read')]);
  await env.main([prompt(ago(2))], SID2);
  await mkdir(path.join(env.projectDir, SID2));
  await writeFile(path.join(env.projectDir, SID2, 'subagents'), 'not a folder');
  assert.equal((await env.reader.state()).session, SID);
  assert.match((await env.reader.state(SID2)).sourceError, /could not be read/);
});

test('a notice from before the launch is ignored, and compaction files are not agents', async (t) => {
  const env = await setup(t);
  await env.main([notice(ago(600), 'aaa', 'failed'), launch(ago(500), 'aaa')]);
  await env.agent('aaa', [use(ago(5), 'Read')]);
  await env.agent('acompact-1', [use(ago(5), 'Read')], null);
  assert.deepEqual(runs(only(await env.reader.state())), [[at(500), null, 'running']]);
});

test('an oddly shaped row is counted and the rows after it are kept', async (t) => {
  const env = await setup(t);
  const odd = { type: 'user', timestamp: ago(9), message: { role: 'user', content: [{ type: 'text', text: 7 }] } };
  await env.main([launch(ago(500), 'aaa'), odd, 'null', use(ago(5), 'Read')]);
  const s = await env.reader.state();
  assert.deepEqual([s.sourceError, s.parseErrors, s.orchestrator.calls.length], [null, 1, 1]);
});

test('records made in a box are read by the paths the box used, and nothing outside the project gets in', async (t) => {
  const env = await makeEnv();
  t.after(env.cleanup);
  const seenAs = '/work/My Project.v2';
  const dir = path.join(env.dir, 'boxed', 'projects', '-work-My-Project-v2');
  await mkdir(dir, { recursive: true });
  const files = [`${seenAs}/src/a.txt`, 'src/b.txt', '/work/other/x.txt', '/etc/passwd', '../../up.txt', `${seenAs}/..\\..\\up.txt`, `${seenAs}/C:\\Windows\\win.ini`];
  const rows = files.flatMap((file_path, i) => [use(ago(50 - i), 'Write', { file_path }, { id: `w${i}` }), result(ago(50 - i), `w${i}`)]);
  await writeFile(path.join(dir, `${SID}.jsonl`), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  const reader = createReader({ projectRoot: env.root, configDir: path.join(env.dir, 'boxed'), seenAs, newest: true, now: () => NOW });
  const shown = (await reader.state()).deliverables.map((d) => d.path);
  // On Linux a backslash is an ordinary character in a name, so only Windows can be led out by one.
  assert.deepEqual(shown.filter((p) => !p.includes('\\')), ['src/a.txt', 'src/b.txt']);
  if (process.platform === 'win32') assert.equal(shown.length, 2);
});

test('hostile records of a box cannot take all memory', async (t) => {
  const env = await makeEnv();
  t.after(env.cleanup);
  const dir = path.join(env.dir, 'boxed', 'projects', '-work-x');
  await mkdir(dir, { recursive: true });
  const make = () => createReader({ projectRoot: env.root, configDir: path.join(env.dir, 'boxed'), seenAs: '/work/x', now: () => NOW });
  // One endless line between two good ones: skipped and counted, however it is cut into chunks.
  await writeFile(path.join(dir, `${SID}.jsonl`), lines([say(ago(50)), { ...say(ago(45)), extra: 'x'.repeat(17 << 20) }, say(ago(40))]));
  const reader = make();
  assert.equal((await reader.state()).parseErrors, 1);
  assert.equal((await reader.stats()).sessions[0].rows[0].replies, 2);
  await writeFile(path.join(dir, `${SID2}.jsonl`), Buffer.alloc(120 << 20, 'x'));
  const { sessions, skipped } = await make().stats();
  assert.equal(sessions.length + skipped.sessions, 2);
  assert.equal(skipped.sessions, 1, 'over the limit is not read');
});

test('agent files of a box are limited too: large notes are not read, and empty ones count', async (t) => {
  const env = await makeEnv();
  t.after(env.cleanup);
  const dir = path.join(env.dir, 'boxed', 'projects', '-work-x', SID, 'subagents');
  await mkdir(dir, { recursive: true });
  await writeFile(`${path.dirname(dir)}.jsonl`, lines([say(ago(50))]));
  const add = async (id, meta) => { await writeFile(path.join(dir, `agent-${id}.jsonl`), lines([say(ago(40))])); await writeFile(path.join(dir, `agent-${id}.meta.json`), JSON.stringify(meta)); };
  await add('a1', { agentType: 'verifier', description: 'd'.repeat(5000), finished: true, x: [1] });
  await add('a2', { agentType: 'verifier', x: 'x'.repeat(20000) });
  await add('a3', { agentType: { toString: 1 }, description: 5 });
  const make = () => createReader({ projectRoot: env.root, configDir: path.join(env.dir, 'boxed'), seenAs: '/work/x', now: () => NOW });
  const { agents } = await make().state();
  assert.deepEqual(agents.map((a) => [a.role, a.description?.length ?? null]).sort(), [['unknown', null], ['unknown', null], ['verifier', 1000]]);
  for (let i = 0; i < 2000; i += 100) await Promise.all(Array.from({ length: 100 }, (_, j) => writeFile(path.join(dir, `agent-e${i + j}.jsonl`), '')));
  assert.equal((await make().stats()).skipped.sessions, 1);
});

test('a box cannot slow the page down with countless entries', async (t) => {
  const env = await makeEnv();
  t.after(env.cleanup);
  const dir = path.join(env.dir, 'boxed', 'projects', '-work-x');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${SID}.jsonl`), lines([say(ago(50))]));
  const reader = createReader({ projectRoot: env.root, configDir: path.join(env.dir, 'boxed'), seenAs: '/work/x', now: () => NOW });
  assert.equal((await reader.stats()).skipped.sessions, 0);
  await writeFile(path.join(dir, `${SID2}.jsonl`), '\n'.repeat(3 << 20));
  for (let i = 0; i < 2; i++) {
    const { sessions, skipped } = await reader.stats();
    assert.deepEqual([sessions.length, skipped.sessions], [1, 1], 'what was read before stays');
  }
});

test('fields of the wrong kind in a record are not kept', async (t) => {
  const env = await makeEnv();
  t.after(env.cleanup);
  const dir = path.join(env.dir, 'boxed', 'projects', '-work-x');
  await mkdir(dir, { recursive: true });
  const odd = { deep: ['stowaway'] };
  const row = (message, more) => ({ type: 'assistant', timestamp: new Date(ago(50)).toISOString(), message, ...more });
  await writeFile(path.join(dir, `${SID}.jsonl`), lines([
    row({ id: odd, model: 'm', usage: { input_tokens: odd, output_tokens: 7, cache_creation: { ephemeral_1h_input_tokens: 'stowaway' } }, content: [{ type: 'tool_use', id: odd, name: 'Bash', input: {} }, { type: 'tool_result', tool_use_id: odd }] }),
    row({ model: odd, content: [] }, { toolUseResult: { status: 'completed', agentId: odd } }),
  ]));
  const reader = createReader({ projectRoot: env.root, configDir: path.join(env.dir, 'boxed'), seenAs: '/work/x', now: () => NOW });
  const all = JSON.stringify([await reader.state(), await reader.stats()]);
  assert.ok(!all.includes('stowaway'));
  assert.equal((await reader.stats()).sessions[0].rows[0].replies, 1);
});
