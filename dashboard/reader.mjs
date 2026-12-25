// The only module that knows the Claude Code transcript format. Read-only under configDir.
import { open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readDeliverable, within } from './files.mjs';
import { costOf, PRICES_AS_OF } from './prices.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const GROUPS = {
  Discovery: ['researcher', 'product-analyst'],
  Implementation: ['backend-engineer', 'frontend-engineer', 'testing-engineer', 'automation-engineer', 'qa-engineer'],
  Verification: ['verifier'],
  Release: ['release-judge', 'security-auditor', 'documentation-engineer'],
  Memory: ['memory-curator'],
};
const NOTICE = { completed: 'completed', failed: 'failed', killed: 'stopped' };

const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
const latest = (times) => times.reduce((a, b) => (b != null && (a == null || b > a) ? b : a), null);
const newTail = () => ({
  offset: 0, pending: [], held: 0, entries: 0, parseErrors: 0,
  times: [], calls: new Map(), ok: new Set(), failed: new Set(), usage: new Map(), model: null, marks: [], launches: new Map(), notices: [], broke: new Set(),
});

// true: the turn is over; false: work is going on; null: says nothing (injected context, local commands like /model or !ls).
function endsTurn(row) {
  const { content, stop_reason: stop } = row.message ?? {};
  if (row.type === 'assistant') return !!stop && stop !== 'tool_use' && stop !== 'pause_turn';
  if (row.isMeta || row.isCompactSummary) return null;
  const text = typeof content === 'string' ? content : content?.[0]?.text ?? '';
  if (/^<(command-name|local-command-|bash-)/.test(text)) return null;
  return text.startsWith('[Request interrupted by user');
}

// A box can put anything in any field, and whatever is kept stays in memory.
const asText = (v) => (typeof v === 'string' ? v.slice(0, 200) : null);
const count = (v) => (Number.isFinite(v) ? v : 0);

// Keep only derived fields: rows can be tens of MB and hold prompts, commands and outputs.
function ingest(tail, line) {
  tail.entries++;
  if (!line.length) return;
  const row = JSON.parse(line.toString('utf8'));
  const at = Date.parse(row?.timestamp);
  if (Number.isNaN(at)) return;

  if (row.type === 'queue-operation') {
    const text = row.content;
    if (row.operation !== 'enqueue' || typeof text !== 'string' || !text.startsWith('<task-notification>')) return;
    const id = /<task-id>([^<]*)<\/task-id>/.exec(text)?.[1];
    const status = /<status>([^<]*)<\/status>/.exec(text)?.[1];
    if (id) tail.notices.push({ id: asText(id), at, status: Object.hasOwn(NOTICE, status) ? NOTICE[status] : 'unknown' });
    return;
  }
  if (row.type !== 'assistant' && row.type !== 'user') return;
  tail.times.push(at);
  const ended = endsTurn(row);
  if (ended !== null) tail.marks.push({ at, ended });

  const { message } = row;
  const result = row.toolUseResult;
  if (result?.status === 'async_launched' && asText(result.agentId) && !tail.launches.has(asText(result.agentId))) {
    tail.launches.set(asText(result.agentId), at);
  }
  // A foreground agent reports back in its own tool result instead of a notification.
  if (result?.status === 'completed' && asText(result.agentId)) tail.notices.push({ id: asText(result.agentId), at, status: 'completed' });
  // One that broke off names only the call that started it. Once per call: any number of agents can claim the same call.
  const call = typeof result === 'string' && result.startsWith('Error: Agent terminated early') ? asText(message?.content?.[0]?.tool_use_id) : null;
  if (call && !tail.broke.has(call)) {
    tail.broke.add(call);
    tail.notices.push({ call, at, status: 'failed' });
  }
  if (row.type === 'assistant') {
    if (asText(message?.model) && message.model !== '<synthetic>') {
      tail.model = asText(message.model);
      const u = message.usage;
      if (u) {
        // One reply spans several rows that repeat its usage, so it is kept once, by message id.
        const write1h = count(u.cache_creation?.ephemeral_1h_input_tokens);
        tail.usage.set(asText(message.id) ?? asText(row.uuid) ?? at, {
          at, model: tail.model, input: count(u.input_tokens), write5m: count(u.cache_creation_input_tokens) - write1h, write1h,
          read: count(u.cache_read_input_tokens), output: count(u.output_tokens), standard: (u.speed ?? 'standard') === 'standard', us: u.inference_geo === 'us',
        });
      }
    }
  }
  if (!Array.isArray(message?.content)) return;
  for (const block of message.content) {
    tail.entries++;
    if (block?.type === 'tool_use') {
      const file = block.input?.file_path ?? block.input?.notebook_path;
      tail.calls.set(asText(block.id), { id: asText(block.id), at, tool: String(block.name).slice(0, 200), file: typeof file === 'string' ? file : null });
    } else if (block?.type === 'tool_result') {
      (block.is_error ? tail.failed : tail.ok).add(asText(block.tool_use_id));
    }
  }
}

// A line longer than this holds nothing the page needs, and parsing it could take all memory.
const MAX_LINE = 16 << 20;
// A box writes its own records, so their amount is not to be trusted.
// Far above real projects (the largest here: 23,000 entries), and low enough that every answer, and so Stop, stays quick.
const MAX_BOXED = { bytes: 128 << 20, files: 2000, entries: 100000 };

// Byte-level newline split, so a multi-byte character cut between two polls stays intact.
async function follow(cache, file, limit = null) {
  const { size } = await stat(file);
  let tail = cache.get(file);
  // What was read before the limit was reached stays readable.
  if (limit && !tail && cache.size >= limit.files) throw new Error('too many records');
  if (!tail || size < tail.offset) cache.set(file, (tail = newTail()));
  const sum = (key) => [...cache.values()].reduce((n, t) => n + t[key], 0);
  const full = () => limit && sum('entries') > limit.entries;
  if (size === tail.offset) return tail;
  if (limit && (size - tail.offset + sum('offset') > limit.bytes)) throw new Error('too many records');
  const handle = await open(file, 'r');
  try {
    while (tail.offset < size) {
      if (full()) throw new Error('too many records');
      const buffer = Buffer.allocUnsafe(Math.min(1 << 20, size - tail.offset));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, tail.offset);
      if (!bytesRead) break;
      tail.offset += bytesRead;
      const chunk = buffer.subarray(0, bytesRead);
      let from = 0;
      for (let end; (end = chunk.indexOf(10, from)) !== -1; from = end + 1) {
        const piece = chunk.subarray(from, end);
        const long = tail.held + piece.length > MAX_LINE;
        const line = !long && tail.pending.length ? Buffer.concat([...tail.pending, piece]) : piece;
        tail.pending = [];
        tail.held = 0;
        if (long) { tail.parseErrors++; continue; }
        // Malformed or oddly shaped: count it and go on, or the rest of the chunk is lost.
        try { ingest(tail, line); } catch { tail.parseErrors++; }
      }
      if (from < chunk.length) {
        tail.held += chunk.length - from;
        if (tail.held > MAX_LINE) tail.pending = [];
        else tail.pending.push(Buffer.from(chunk.subarray(from)));
      }
    }
  } finally {
    await handle.close();
  }
  return tail;
}

const tokensOf = (u) => u.input + u.write5m + u.write1h + u.read + u.output;

const names = async (dir) => {
  try { return await readdir(dir); } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
};

/** `seenAs` is the project's folder as its sessions saw it, when they ran in a box: always a Linux path. */
export function createReader({ projectRoot, configDir, now = Date.now, quietAfterMs = 300000, newest = false, seenAs = null }) {
  const root = path.resolve(projectRoot);
  const projectDir = path.join(configDir, 'projects', (seenAs ?? root).replace(/[^a-zA-Z0-9]/g, '-'));
  // What lies outside the box's folder keeps its .. and is dropped by `within` like any other outside file.
  const place = (file) => path.resolve(root, seenAs ? path.posix.relative(seenAs, path.posix.resolve(seenAs, file)) : file);
  const cache = new Map();
  const limit = seenAs ? MAX_BOXED : null;

  // The main session's working periods. One that just goes silent ends after quietAfterMs.
  function turnsOf(marks) {
    const turns = [];
    let turn = null;
    let last = 0;
    const lapse = (at) => {
      if (turn && at - last > quietAfterMs) {
        turn.endedAt = last + quietAfterMs;
        turn = null;
      }
    };
    for (const { at, ended } of marks) {
      lapse(at);
      if (!turn && !ended) turns.push((turn = { startedAt: at, endedAt: null }));
      if (turn && ended) {
        turn.endedAt = at;
        turn = null;
      }
      last = at;
    }
    lapse(now());
    return turns;
  }

  function runsOf(start, activity, notices, finished) {
    const events = [...activity.map((at) => ({ at })), ...notices].sort((a, b) => a.at - b.at);
    const runs = [];
    let openRun = { startedAt: start, last: start };
    let endedAt = null;
    for (const event of events) {
      if (event.status) {
        if (!openRun) continue;
        runs.push({ startedAt: openRun.startedAt, endedAt: event.at, status: event.status });
        openRun = null;
        endedAt = event.at;
      } else if (openRun) {
        openRun.last = event.at;
      } else if (event.at - endedAt > 1000) {
        openRun = { startedAt: event.at, last: event.at };
      }
    }
    if (openRun) {
      const idle = now() - openRun.last;
      const status = finished && idle >= 10000 ? 'ended' : idle <= quietAfterMs ? 'running' : 'quiet';
      runs.push({ startedAt: openRun.startedAt, endedAt: status === 'ended' ? openRun.last : null, status });
    }
    return runs;
  }

  async function load(id) {
    const main = await follow(cache, path.join(projectDir, `${id}.jsonl`), limit);
    const { birthtimeMs: born } = await stat(path.join(projectDir, `${id}.jsonl`));
    const dir = path.join(projectDir, id, 'subagents');
    const agents = [];
    const compactions = [];
    for (const name of await names(dir)) {
      if (/^agent-acompact-.+\.jsonl$/.test(name)) compactions.push(await follow(cache, path.join(dir, name), limit));
      const agentId = /^agent-(?!acompact-)(.+)\.jsonl$/.exec(name)?.[1];
      if (!agentId) continue;
      const tail = await follow(cache, path.join(dir, name), limit);
      const meta = {};
      const about = path.join(dir, `agent-${agentId}.meta.json`);
      try {
        // Real ones are below 1 KB.
        const said = (await stat(about)).size < 16384 ? JSON.parse(await readFile(about, 'utf8')) : null;
        for (const key of ['agentType', 'description', 'model', 'toolUseId']) if (typeof said?.[key] === 'string') meta[key] = said[key].slice(0, 1000);
        meta.finished = said?.finished === true;
      } catch { /* role stays unknown */ }
      const launch = main.launches.get(agentId);
      const start = launch ?? tail.times.reduce((a, b) => Math.min(a, b), Infinity);
      if (!Number.isFinite(start)) continue;
      // Rows older than the launch are inherited from the parent.
      const activity = tail.times.filter((at) => at >= start);
      const notices = main.notices.filter((n) => (n.call ? n.call === meta.toolUseId : n.id === agentId) && n.at >= start);
      agents.push({ agentId, tail, meta, start, activity, notices });
    }
    agents.sort((a, b) => a.start - b.start);
    const lastActivity = latest([...main.times, ...agents.map((a) => latest(a.activity))]);
    return { id, born, main, agents, compactions, lastActivity };
  }

  async function loadAll() {
    // shortcut: every session is parsed once (later polls read only new bytes); load lazily if first load gets slow.
    const ids = (await readdir(projectDir)).filter((n) => n.endsWith('.jsonl') && UUID.test(n.slice(0, -6)));
    const all = [];
    for (const name of ids) {
      const id = name.slice(0, -6);
      // One unreadable session must not hide the others.
      try { all.push(await load(id)); } catch { all.push({ id, unreadable: true, agents: [], lastActivity: null }); }
    }
    return all.sort((a, b) => (b.lastActivity ?? 0) - (a.lastActivity ?? 0));
  }

  // Overlapping polls would advance the same byte offsets twice.
  let queue = Promise.resolve();
  const serial = (task) => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };

  async function roles() {
    const found = (await names(path.join(root, '.claude', 'agents'))).filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3));
    const known = Object.entries(GROUPS).flatMap(([group, list]) => list.filter((n) => found.includes(n)).map((name) => ({ name, group })));
    const other = found.filter((n) => !known.some((r) => r.name === n)).map((name) => ({ name, group: 'Other' }));
    return [...known, ...other];
  }

  const toCall = ({ at, tool, file }) => ({ at: iso(at), tool, target: file ? path.win32.basename(file) : null });

  const key = (shown) => (process.platform === 'win32' ? shown.toLowerCase() : shown);

  async function deliverablesOf({ main, agents }) {
    const found = new Map();
    const writers = [...agents, { agentId: 'main', tail: main, meta: { agentType: 'orchestrator' }, start: -Infinity }];
    for (const { agentId, tail, meta, start } of writers) {
      for (const call of tail.calls.values()) {
        if (call.at < start || !call.file || !WRITERS.has(call.tool) || !tail.ok.has(call.id)) continue;
        const relative = within(root, place(call.file));
        if (!relative) continue;
        const shown = relative.split(path.sep).join('/');
        const id = `${agentId}\n${key(shown)}`;
        if (!found.has(id)) found.set(id, { path: shown, agentId, role: meta.agentType ?? 'unknown', changes: [] });
        found.get(id).changes.push(iso(call.at));
      }
    }
    for (const item of found.values()) item.changes.sort();
    const list = [...found.values()];
    // Shell commands leave no file names in the transcript, so also list what else is in the run folders this session wrote to.
    const listed = new Set(list.map((d) => key(d.path)));
    let unlisted = 0;
    for (const run of new Set(list.map((d) => /^\.agent-work\/runs\/[^/]+(?=\/)/.exec(d.path)?.[0]).filter(Boolean))) {
      // A run folder may be a link; never walk outside the project.
      if (!within(await realpath(root), await realpath(path.join(root, run)).catch(() => root))) continue;
      const entries = await readdir(path.join(root, run), { withFileTypes: true, recursive: true }).catch(() => []);
      // Reports first, so a very full folder never hides one behind build output.
      const report = (e) => /\.(md|html?)$/i.test(e.name);
      const all = entries.filter((e) => e.isFile()).sort((a, b) => report(b) - report(a));
      unlisted += Math.max(0, all.length - 500);
      for (const entry of all.slice(0, 500)) {
        const file = path.join(entry.parentPath, entry.name);
        const shown = path.relative(root, file).split(path.sep).join('/');
        if (listed.has(key(shown))) continue;
        const info = await stat(file).catch(() => null);
        if (info) list.push({ path: shown, agentId: null, role: null, changes: [iso(info.mtimeMs)] });
      }
    }
    return { list, unlisted };
  }

  // In a project run from the dashboard every session is one stage, so files of the other stages stay in reach.
  async function filesFor(session, all) {
    const { list, unlisted } = await deliverablesOf(session);
    if (!newest) return { list, unlisted };
    const listed = new Set(list.map((d) => key(d.path)));
    for (const other of all) {
      if (other === session || other.unreadable) continue;
      for (const d of (await deliverablesOf(other)).list) {
        if (listed.has(key(d.path))) continue;
        listed.add(key(d.path));
        list.push({ path: d.path, agentId: null, role: 'earlier', changes: d.changes.slice(-1) });
      }
    }
    return { list, unlisted };
  }

  async function snapshot(session, sourceError, all = []) {
    const main = session?.main ?? newTail();
    const agents = session?.agents ?? [];
    const mainLast = latest(main.times);
    const turns = turnsOf(main.marks);
    const { list, unlisted } = session ? await filesFor(session, all) : { list: [], unlisted: 0 };
    return {
      session: session?.id ?? null,
      generatedAt: iso(now()),
      quietAfterMs,
      lastActivity: iso(session?.lastActivity),
      sourceError,
      parseErrors: agents.reduce((sum, a) => sum + a.tail.parseErrors, main.parseErrors),
      orchestrator: {
        model: main.model,
        status: turns.length && turns.at(-1).endedAt === null ? 'running' : 'idle',
        lastActivity: iso(mainLast),
        calls: [...main.calls.values()].sort((a, b) => a.at - b.at).map(toCall),
        turns: turns.map((r) => ({ startedAt: iso(r.startedAt), endedAt: iso(r.endedAt) })),
      },
      roles: sourceError ? [] : await roles(),
      agents: agents.map(({ agentId, tail, meta, start, activity, notices }) => {
        const runs = runsOf(start, activity, notices, meta.finished);
        return {
          id: agentId,
          role: meta.agentType ?? 'unknown',
          description: meta.description ?? null,
          model: tail.model ?? meta.model ?? null,
          status: runs.at(-1).status,
          runs: runs.map((r) => ({ startedAt: iso(r.startedAt), endedAt: iso(r.endedAt), status: r.status })),
          calls: [...tail.calls.values()].filter((c) => c.at >= start).sort((a, b) => a.at - b.at).map(toCall),
          tokens: lastTokens(tail, start),
        };
      }),
      deliverables: list,
      unlisted,
    };
  }

  function lastTokens(tail, start) {
    const last = [...tail.usage.values()].reduce((a, u) => (u.at >= start && (!a || u.at >= a.at) ? u : a), null);
    return last && tokensOf(last);
  }

  // One row per role. `counted` spans every session: a forked session repeats the rows of the one it came from.
  async function usageOf(session, counted) {
    const { id, main, agents, compactions, lastActivity } = session;
    const { list: files } = await deliverablesOf(session);
    const rows = new Map();
    const add = (role, agentId, tails, start, runs) => {
      if (!rows.has(role)) {
        rows.set(role, { role, agents: 0, runs: 0, activeMs: 0, models: [], input: 0, cacheWrite: 0, cacheRead: 0, output: 0,
          costUsd: 0, replies: 0, unpriced: 0, calls: 0, errors: 0, files: 0, tools: {} });
      }
      const row = rows.get(role);
      row.agents++;
      row.runs += runs.length;
      row.activeMs += runs.reduce((sum, r) => sum + Math.max(0, r.endedAt - r.startedAt), 0);
      row.files += files.filter((f) => f.agentId === agentId).length;
      for (const tail of tails) {
        for (const [messageId, u] of tail.usage) {
          if (u.at < start || counted.has(messageId)) continue;
          counted.add(messageId);
          const cost = costOf(u);
          if (cost === null) row.unpriced++; else row.costUsd += cost;
          row.replies++;
          row.input += u.input;
          row.cacheWrite += u.write5m + u.write1h;
          row.cacheRead += u.read;
          row.output += u.output;
          if (!row.models.includes(u.model)) row.models.push(u.model);
        }
        for (const call of tail.calls.values()) {
          if (call.at < start || counted.has(call.id)) continue;
          counted.add(call.id);
          const tool = Object.hasOwn(row.tools, call.tool) ? row.tools[call.tool] : [0, 0];
          const failed = tail.failed.has(call.id) ? 1 : 0;
          Object.defineProperty(row.tools, call.tool, { value: [tool[0] + 1, tool[1] + failed], enumerable: true, configurable: true });
          row.calls++;
          row.errors += failed;
        }
      }
    };
    const mainLast = latest(main.times);
    add('orchestrator', 'main', [main, ...compactions], -Infinity, turnsOf(main.marks).map((r) => ({ ...r, endedAt: r.endedAt ?? mainLast })));
    for (const { agentId, tail, meta, start, activity, notices } of agents) {
      const last = latest(activity) ?? start;
      add(meta.agentType ?? 'unknown', agentId, [tail], start, runsOf(start, activity, notices, meta.finished).map((r) => ({ ...r, endedAt: r.endedAt ?? last })));
    }
    return { id, lastActivity: iso(lastActivity), agentCount: agents.length, rows: [...rows.values()] };
  }

  const pick = (all, sessionId) => (sessionId === undefined ? (!newest && all.find((s) => s.agents.length)) || all[0] : all.find((s) => s.id === sessionId));
  const fail = (code) => Object.assign(new Error(code), { code });

  return {
    sessions: () => serial(async () => {
      let all;
      try { all = await loadAll(); } catch { return []; }
      return all.map((s) => ({ id: s.id, lastActivity: iso(s.lastActivity), agentCount: s.agents.length }));
    }),
    state: (sessionId) => serial(async () => {
      if (sessionId !== undefined && !UUID.test(sessionId)) throw fail('BAD_SESSION');
      let all;
      try {
        all = await loadAll();
      } catch (error) {
        return snapshot(null, error.code === 'ENOENT'
          ? 'No Claude Code transcripts were found for this project.'
          : 'The Claude Code transcripts could not be read.');
      }
      if (!all.length) return snapshot(null, 'No Claude Code transcripts were found for this project.');
      const session = pick(all, sessionId);
      if (!session) throw fail('NO_SESSION');
      if (session.unreadable) return snapshot(null, 'This session could not be read.');
      return snapshot(session, null, all);
    }),
    /** The path must be on the session's own list, so a request can never name an arbitrary file. */
    file: (sessionId, wanted) => serial(async () => {
      if (sessionId !== undefined && !UUID.test(sessionId)) throw fail('BAD_SESSION');
      const all = await loadAll().catch(() => []);
      const session = pick(all, sessionId);
      if (!session || session.unreadable) throw fail('NO_SESSION');
      if (!(await filesFor(session, all)).list.some((d) => d.path === wanted)) throw fail('FILE_UNKNOWN');
      return readDeliverable(root, wanted);
    }),
    stats: () => serial(async () => {
      const counted = new Set();
      const all = await loadAll().catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
      const readable = all.filter((s) => !s.unreadable);
      const usage = new Map();
      // Oldest first: a forked session repeats its original's replies, and they belong to the original.
      // Files made in the same clock tick tie on birth time; the one that went quiet first is the original.
      for (const session of [...readable].sort((a, b) => a.born - b.born || (a.lastActivity ?? 0) - (b.lastActivity ?? 0))) usage.set(session.id, await usageOf(session, counted));
      const lines = readable.flatMap((s) => [s.main, ...s.compactions, ...s.agents.map((a) => a.tail)]).reduce((sum, tail) => sum + tail.parseErrors, 0);
      return { generatedAt: iso(now()), pricesAsOf: PRICES_AS_OF, skipped: { sessions: all.length - readable.length, lines }, sessions: readable.map((s) => usage.get(s.id)) };
    }),
  };
}

export const defaultConfigDir = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
