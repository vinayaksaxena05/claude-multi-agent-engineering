import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createReader } from './reader.mjs';
import { costOf } from './prices.mjs';
import { NOW, ago, SID, SID2, makeEnv, prompt, use, say, result, launch, notice } from './fixtures/build.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const usage = (input, w5, w1h, read, output, extra) => ({ input_tokens: input, cache_creation_input_tokens: w5 + w1h, cache_creation: { ephemeral_5m_input_tokens: w5, ephemeral_1h_input_tokens: w1h }, cache_read_input_tokens: read, output_tokens: output, ...extra });
const reply = { model: 'claude-opus-5-6', input: 1e6, write5m: 1e6, write1h: 1e6, read: 1e6, output: 1e6, standard: true };

async function setup(t) {
  const env = await makeEnv();
  t.after(env.cleanup);
  return Object.assign(env, { reader: createReader({ projectRoot: env.root, configDir: env.configDir, now: () => NOW }) });
}

test('prices follow the published table, and an unknown price stays unknown', () => {
  near(costOf(reply), 4 + 5 + 8 + 0.2 + 20);
  near(costOf({ ...reply, us: true }), 1.1 * (4 + 5 + 8 + 0.2 + 20));
  near(costOf({ ...reply, model: 'claude-sonnet-5-6-20261001' }), 2 + 2.5 + 4 + 0.1 + 10);
  const haiku = { ...reply, model: 'claude-haiku-5-5', write5m: 0, write1h: 0, read: 0, output: 0 };
  near(costOf({ ...haiku, input: 100000 }), 0.01);
  near(costOf({ ...haiku, input: 100001 }), 0.0500005);
  for (const odd of [{ model: 'claude-next-9' }, { model: 'constructor' }, { model: null }, { standard: false }]) assert.equal(costOf({ ...reply, ...odd }), null);
});

test('statistics count each reply and call once, per role', async (t) => {
  const env = await setup(t);
  const model = 'claude-sonnet-5-6';
  const u = usage(10, 100, 200, 1000, 50);
  // One reply over two rows that repeat its usage and its call, as Claude Code writes them.
  const first = use(ago(90), 'Read', {}, { id: 'c1', msg: 'm1', model, usage: u });
  await env.main([prompt(ago(200)), launch(ago(100), 'aaa'), launch(ago(100), 'bbb'), say(ago(99), 'x', { msg: 'm0', model: 'mystery', usage: u }), notice(ago(70), 'aaa', 'completed')]);
  await env.agent('aaa', [
    say(ago(150), 'inherited', { msg: 'old', model, usage: u }),
    first, { ...first, timestamp: ago(89) }, result(ago(88), 'c1', { error: true }), result(ago(87), 'c1', { error: true }),
    use(ago(80), 'Write', { file_path: path.join(env.root, 'a.txt') }, { id: 'c2', msg: 'm2', model, usage: u }), result(ago(80), 'c2'),
  ]);
  await env.agent('bbb', [say(ago(90), 'x', { msg: 'm3', model, usage: u })]);
  const { sessions } = await env.reader.stats();
  assert.equal(sessions.length, 1);
  const main = sessions[0].rows.find((r) => r.role === 'orchestrator');
  const row = sessions[0].rows.find((r) => r.role === 'researcher');
  assert.deepEqual([main.replies, main.unpriced, main.costUsd], [1, 1, 0]);
  assert.deepEqual([row.agents, row.runs, row.replies, row.input, row.cacheWrite, row.cacheRead, row.output], [2, 2, 3, 30, 900, 3000, 150]);
  assert.deepEqual([row.calls, row.errors, row.files, row.tools], [2, 1, 1, { Read: [1, 1], Write: [1, 0] }]);
  assert.equal(row.activeMs, 30000 + 10000, 'a finished run to its end, an open one to its last activity');
  near(row.costUsd, 3 * (10 * 2 + 100 * 2.5 + 200 * 4 + 1000 * 0.1 + 50 * 10) / 1e6);
});

test('a forked session does not count the replies it copied', async (t) => {
  const env = await setup(t);
  const copied = say(ago(90), 'x', { msg: 'm1', usage: usage(5, 0, 0, 0, 5) });
  await env.main([copied], SID);
  await env.main([copied, say(ago(50), 'x', { msg: 'm2', usage: usage(5, 0, 0, 0, 5) })], SID2);
  const { sessions } = await env.reader.stats();
  // The fork is newer, but the shared reply belongs to the session it came from.
  assert.deepEqual(sessions.map((s) => [s.id, s.rows[0].replies]), [[SID2, 1], [SID, 1]]);
});

test('what could not be read is counted, not hidden', async (t) => {
  const env = await setup(t);
  await env.main([say(ago(50)), '{broken'], SID);
  await env.main([say(ago(20))], SID2);
  await mkdir(path.join(env.projectDir, SID2));
  await writeFile(path.join(env.projectDir, SID2, 'subagents'), 'not a folder');
  const { sessions, skipped } = await env.reader.stats();
  assert.deepEqual([sessions.length, skipped], [1, { sessions: 1, lines: 1 }]);
});

test('no transcripts gives empty statistics', async () => {
  const s = await createReader({ projectRoot: '/nowhere/at/all', configDir: '/nowhere', now: () => NOW }).stats();
  assert.deepEqual(s.sessions, []);
});

test('files in a run folder the session wrote to are deliverables too; other run folders are not', async (t) => {
  const env = await setup(t);
  const run = '.agent-work/runs/one';
  for (const name of [`${run}/report.md`, `${run}/sub/shell.txt`, '.agent-work/runs/two/other.md', 'src/shell.js']) {
    await mkdir(path.dirname(path.join(env.root, name)), { recursive: true });
    await writeFile(path.join(env.root, name), 'x');
  }
  const call = use(ago(50), 'Write', { file_path: path.join(env.root, run, 'report.md') });
  await env.main([launch(ago(100), 'aaa')]);
  await env.agent('aaa', [call, result(ago(49), call.message.content[0].id)]);
  const list = (await env.reader.state()).deliverables;
  assert.deepEqual(list.map((d) => [d.path, d.agentId]), [[`${run}/report.md`, 'aaa'], [`${run}/sub/shell.txt`, null]]);
  assert.equal((await env.reader.file(SID, `${run}/sub/shell.txt`)).text, 'x');
  await assert.rejects(env.reader.file(SID, 'src/shell.js'), { code: 'FILE_UNKNOWN' });
});

test('a very full run folder keeps its reports and says how many files are not listed', async (t) => {
  const env = await setup(t);
  const run = path.join(env.root, '.agent-work/runs/one');
  await mkdir(run, { recursive: true });
  await Promise.all([...Array(510).keys()].map((i) => writeFile(path.join(run, `a${i}.bin`), 'x')));
  await writeFile(path.join(run, 'z-report.md'), 'x');
  const call = use(ago(50), 'Write', { file_path: path.join(run, 'a0.bin') });
  await env.main([call, result(ago(49), call.message.content[0].id)]);
  const s = await env.reader.state();
  assert.ok(s.deliverables.some((d) => d.path.endsWith('z-report.md')));
  assert.equal(s.unlisted, 11);
});

test('a run folder that links outside the project is not listed', async (t) => {
  const env = await setup(t);
  await mkdir(path.join(env.dir, 'outside')); await writeFile(path.join(env.dir, 'outside', 'private-name.txt'), 'x');
  await mkdir(path.join(env.root, '.agent-work/runs'), { recursive: true });
  await symlink(path.join(env.dir, 'outside'), path.join(env.root, '.agent-work/runs/r1'), 'junction');
  const call = use(ago(50), 'Write', { file_path: path.join(env.root, '.agent-work/runs/r1/a.md') });
  await env.main([call, result(ago(49), call.message.content[0].id)]);
  assert.deepEqual((await env.reader.state()).deliverables.map((d) => d.path), ['.agent-work/runs/r1/a.md']);
});

test('in a project run from the dashboard, files of the other stages stay in reach', async (t) => {
  const env = await setup(t);
  await writeFile(path.join(env.root, 'page.html'), 'x');
  const call = use(ago(90), 'Write', { file_path: path.join(env.root, 'page.html') });
  await env.main([call, result(ago(89), call.message.content[0].id)], SID);
  await env.main([prompt(ago(5))], SID2);
  const stages = createReader({ projectRoot: env.root, configDir: env.configDir, now: () => NOW, newest: true });
  const s = await stages.state();
  assert.deepEqual([s.session, s.deliverables.map((d) => [d.path, d.agentId, d.role])], [SID2, [['page.html', null, 'earlier']]]);
  assert.equal((await stages.file(SID2, 'page.html')).text, 'x');
  assert.deepEqual((await env.reader.state(SID2)).deliverables, [], 'separate sessions of an ordinary project stay separate');
  await assert.rejects(env.reader.file(SID2, 'page.html'), { code: 'FILE_UNKNOWN' });
});
