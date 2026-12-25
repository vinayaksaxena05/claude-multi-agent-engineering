// Builds throwaway Claude config dirs with invented transcripts. Nothing here touches ~/.claude.
import { mkdtemp, mkdir, writeFile, appendFile, rm, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const NOW = Date.parse('2026-06-01T12:00:00.000Z');
/** ISO time `sec` seconds before NOW. */
export const ago = (sec) => new Date(NOW - sec * 1000).toISOString();

export const SID = '11111111-1111-4111-8111-111111111111';
export const SID2 = '22222222-2222-4222-8222-222222222222';
export const SID3 = '33333333-3333-4333-8333-333333333333';

export const ROLES = {
  Discovery: ['researcher', 'product-analyst'],
  Implementation: ['backend-engineer', 'frontend-engineer', 'testing-engineer', 'automation-engineer', 'qa-engineer'],
  Verification: ['verifier'],
  Release: ['release-judge', 'security-auditor', 'documentation-engineer'],
  Memory: ['memory-curator'],
  Other: ['zymurgist'],
};

let seq = 0;
const next = (p) => `${p}_${++seq}`;

export const prompt = (at, text = 'invented task') => ({ type: 'user', timestamp: at, message: { role: 'user', content: text } });

export function use(at, name, input = {}, { id = next('toolu'), msg = next('msg'), model = 'claude-test-1', usage } = {}) {
  return {
    type: 'assistant', timestamp: at,
    message: {
      id: msg, model, role: 'assistant', content: [{ type: 'tool_use', id, name, input }],
      usage: usage ?? { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
  };
}

export function say(at, text = 'invented reply', opts = {}) {
  const row = use(at, 'x', {}, opts);
  row.message.content = [{ type: 'text', text }];
  return row;
}

export const result = (at, toolUseId, { error = false, content = 'ok' } = {}) => ({
  type: 'user', timestamp: at,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content, ...(error && { is_error: true }) }] },
});

export const launch = (at, agentId, extra = {}) => ({
  ...result(at, next('toolu'), { content: 'launched' }),
  toolUseResult: { status: 'async_launched', agentId, ...extra },
});

export const noticeText = (agentId, status) =>
  `<task-notification>\n<task-id>${agentId}</task-id>\n<status>${status}</status>\n<summary>invented</summary>\n</task-notification>`;

export const notice = (at, agentId, status, operation = 'enqueue') => ({
  type: 'queue-operation', operation, timestamp: at, content: noticeText(agentId, status),
});

export const lines = (rows) => rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r)) + '\n').join('');

export async function makeEnv() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dash-test-'));
  const root = path.join(dir, 'My Project.v2');
  const configDir = path.join(dir, 'config');
  const projectDir = path.join(configDir, 'projects', root.replace(/[^a-zA-Z0-9]/g, '-'));
  await mkdir(path.join(root, '.claude', 'agents'), { recursive: true });
  await mkdir(projectDir, { recursive: true });
  for (const name of Object.values(ROLES).flat()) {
    await writeFile(path.join(root, '.claude', 'agents', `${name}.md`), `---\nname: ${name}\n---\n`);
  }

  const mainFile = (sid = SID) => path.join(projectDir, `${sid}.jsonl`);
  const agentFile = (id, sid = SID, ext = 'jsonl') => path.join(projectDir, sid, 'subagents', `agent-${id}.${ext}`);
  const stamp = async (file, rows) => {
    const last = Math.max(...rows.map((r) => Date.parse(r?.timestamp)).filter(Number.isFinite));
    if (Number.isFinite(last)) await utimes(file, new Date(last), new Date(last));
  };
  const put = async (file, rows) => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, lines(rows));
    await stamp(file, rows);
  };

  return {
    dir, root, configDir, projectDir, mainFile, agentFile,
    main: (rows, sid) => put(mainFile(sid), rows),
    /** meta = null writes no meta.json; a string is written verbatim. */
    async agent(id, rows, meta = {}, sid) {
      await put(agentFile(id, sid), rows);
      if (meta === null) return;
      const body = typeof meta === 'string' ? meta : JSON.stringify({ agentType: 'researcher', description: 'invented job', ...meta });
      await writeFile(agentFile(id, sid, 'meta.json'), body);
    },
    append: (file, data) => appendFile(file, data),
    cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }),
  };
}

/** One session whose every sensitive field carries `canary`. */
export async function plantCanary(env, canary) {
  const c = (where) => `${canary}-${where}`;
  const inputs = [
    ['Bash', { command: `echo ${c('command')}`, description: c('bashdesc') }],
    ['WebFetch', { url: `https://example.invalid/${c('url')}`, prompt: c('fetchprompt') }],
    ['Grep', { pattern: c('pattern'), path: path.join(env.root, c('greppath')) }],
    ['WebSearch', { query: c('query') }],
    ['Write', { file_path: path.join(env.root, 'safe.txt'), content: c('filecontent') }],
    ['Edit', { file_path: path.join(env.dir, c('outsidedir'), 'other.txt'), old_string: c('old'), new_string: c('new') }],
    ['Agent', { prompt: c('agentprompt'), description: 'spawn helper' }],
  ];
  const rows = () => inputs.flatMap(([name, input], i) => {
    const call = use(ago(50 - i), name, input, { id: next('toolu') });
    const res = result(ago(50 - i), call.message.content[0].id, { content: c('output') });
    res.toolUseResult = { stdout: c('stdout'), content: c('resultfile') };
    return [call, res];
  });
  const note = notice(ago(1), 'aaa', 'completed');
  note.content += `\n<result>${c('noticeresult')}</result>`;
  await env.main([prompt(ago(90), c('userprompt')), launch(ago(80), 'aaa', { prompt: c('launchprompt') }), say(ago(60), c('maintext')), ...rows(), note, `{broken ${c('badline')}`]);
  await env.agent('aaa', [prompt(ago(79), c('agentfirstrow')), say(ago(70), c('agenttext')), ...rows(), `{broken ${c('badagentline')}`]);
}
