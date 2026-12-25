// Starts Claude Code in its closed box and keeps one small record per project.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, opendirSync, readFileSync, statSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { PROBLEMS } from './box.mjs';

const NAME = /^(?!(con|prn|aux|nul|com\d|lpt\d)(\.|$))[a-z0-9]([a-z0-9 ._-]{0,58}[a-z0-9])?$/i;
const MODELS = ['sonnet', 'opus', 'haiku'];
const COPIED = ['.claude/agents', '.claude/skills', '.claude/agent-workflow', '.claude/hooks', 'capabilities', '.gitignore'];
// What runs without a person, besides edits in the project folder and commands that only read. Everything else is refused and shown.
// A test runs whatever the agents wrote, so none of these run before the user has approved a plan.
const COMMANDS = ['node --test', 'node --check', 'npm test', 'npm run test', 'python -m pytest', 'python -m unittest'];
const allowed = (stage) => ['WebSearch', ...(stage === 'plan' ? [] : COMMANDS.map((c) => `Bash(${c} *)`))];
const rules = (stage) => `
You were started in the background from a dashboard. Nobody can answer questions or permission prompts while you work.
- You work in a closed Linux box with Node and Python. It has no internet connection: packages cannot be installed and web pages cannot be opened. There is no web browser.
- You are already in the project folder. Use the file tools to read and write files.
- Run one plain command at a time, such as "ls -la .agent-work/runs". Commands combined with cd, &&, ;, pipes or redirection are refused. ${stage === 'plan' ? 'In this stage only commands that just read can run.' : `Of the commands that do more than read, only these run: ${COMMANDS.join(', ')}. Put checks into test files instead of inline scripts.`}
- Web search works.
- A refused command is no reason to stop: go on with the file tools and with plain commands. Never try to reach what was refused in another way. If you cannot finish without it, finish the rest and say what you needed and why.
- The user approves with a button on the dashboard, so do not ask for a typed approval.
- If you need a decision from the user, finish what you can, then put the questions at the end of your final message.
- Your final message is all the user reads. Write it in short, plain Markdown and name the files that matter, with paths from the project folder.
- Keep research, planning and the number of agents in proportion to the size of the project.
- Never publish, deploy or push anything.`;
const REVIEW = '\n- The review is done by the reviewer agents this skill names, however small the project is, never by you. Keep their tasks short for a small project.';
// Without it a reviewer that finds no written approval reports "blocked"; with too much of it, one could wave findings through.
const APPROVED = 'The user approved the plan on the dashboard before the build, and has now pressed the button to go on to this stage. That accepts no finding, failed check or risk.';
const STAGES = {
  plan: (r) => `/project-kickoff ${r.name}: ${r.idea}\n${rules('plan')}\n- Stop after the plan. The user approves it on the dashboard.`,
  build: () => `/implement The user has read and approved the plan in the newest folder under .agent-work/runs/. The approval covers that plan only.\n${rules('build')}\n- Say in the final message how to open or start the result.`,
  check: () => `/verify ${APPROVED} Check the implementation against the approved plan in the newest folder under .agent-work/runs/.\n${rules('check')}${REVIEW}`,
  release: () => `/release ${APPROVED} Judge the implementation as it is now, with its plan and verification report in the newest folder under .agent-work/runs/. This is a local release only.\n${rules('release')}${REVIEW}`,
};
const ORDER = Object.keys(STAGES);

const NO_START = 'The box could not be started.';
const GONE = 'The project folder is missing.';
const SCANNED = 'Something on this computer or network, usually an antivirus that scans encrypted connections, replaced the certificate of api.anthropic.com. The box does not trust it. Select "Continue" to try again. If it keeps happening, see "Common problems" in the user guide.';
// In a real run about two of three starts were cut off, each after a second; ten tries take about a minute.
const RETRIES = 10;
const AGAIN = (n) => `Something replaced the certificate of api.anthropic.com, usually an antivirus. Trying again by itself, ${n} of ${RETRIES}.`;
const CHANGED = 'Nothing was started: the settings, hooks, agents or skills in this project\'s .claude folder, or its .mcp.json, are not as the dashboard left them. Look at what changed. If you did not change them, do not run this project.';
const TOUCHED = 'During this run something changed the project\'s .claude folder or added an .mcp.json. The box did not use the changes, but Claude Code on this computer would. Do not start Claude Code in this folder, and do not go on with this project, before you have looked at them.';
const fail = (code) => Object.assign(new Error(code), { code });
const text = (value, max) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw fail('BAD_INPUT');
  return value.trim();
};

/** The narrow rule that lets one refused action through, or null when it cannot be expressed exactly. */
export function ruleFor(tool, input, reason = '') {
  // The guard hook is asked again whatever the rules say, so allowing would not help.
  if (/Potentially irreversible/.test(reason)) return null;
  const command = input?.command;
  // In a rule, * matches anything, and an invisible character can make a command read as another one.
  return tool === 'Bash' && typeof command === 'string' && command.length <= 2000 && !/[*\p{Cc}\p{Cf}\u2028\u2029]/u.test(command) ? `Bash(${command})` : null;
}

/**
 * Fingerprint of everything in a project that can run or grant something at the next start without asking: settings, hooks, agents, skills.
 * It stops a project that was tampered with, not a program that also rewrites the dashboard's own records.
 */
export function setupOf(folder) {
  const hash = createHash('sha256').update(String(existsSync(path.join(folder, '.mcp.json'))));
  const base = path.join(folder, '.claude');
  let room = 64 << 20;
  // A box may have put huge or countless files there; no real setup is this large.
  let left = 5000;
  const entries = [];
  const walk = (dir) => {
    const list = opendirSync(dir);
    try {
      for (let e; (e = list.readSync());) {
        if (!left--) throw new Error('.claude has too many files');
        if (e.isDirectory()) walk(path.join(dir, e.name));
        else entries.push([path.join(dir, e.name), e.isFile()]);
      }
    } finally { list.closeSync(); }
  };
  walk(base);
  const read = (file) => { if ((room -= statSync(file).size) < 0) throw new Error('.claude is too large'); return readFileSync(file); };
  for (const [file, plain] of entries.sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(`\0${path.relative(base, file)}\0`).update(plain ? createHash('sha256').update(read(file)).digest() : 'link');
  return hash.digest('hex');
}

const touched = (folder, setup) => { try { return setupOf(folder) !== setup; } catch { return true; } };

// Always the same entry, started with the Python of the box: this computer's own settings may lack it, and name a Python the box does not have.
// Exit code 2 blocks the command; any other failure of the guard would let it through, and so would running out of its 10 seconds.
const GUARD = '.claude/hooks/guard_destructive_commands.py';
export const SETTINGS = { hooks: { PreToolUse: [{ matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: `timeout 8 python3 -I -S -B "$CLAUDE_PROJECT_DIR/${GUARD}" || exit 2`, timeout: 10 }] }] } };

/** `box` is what createBox gives: the only way anything runs. `pause` is the wait before a start that was cut off is repeated. */
export async function createProjects({ root, box, parent = path.dirname(root), now = Date.now, pause = 3000 }) {
  const store = path.join(root, '.agent-work', 'projects');
  const records = new Map();
  const cut = [];
  let active = null;
  let starting = false;
  let limits = null;

  for (const file of (await readdir(store).catch(() => [])).filter((f) => f.endsWith('.json'))) {
    try {
      const record = JSON.parse(await readFile(path.join(store, file), 'utf8'));
      if (`${record.name}.json` !== file || !NAME.test(record.name) || !ORDER.includes(record.stage)) continue;
      if (record.status === 'running') {
        Object.assign(record, { status: 'stopped', note: 'The dashboard was closed while this was running.' });
        // When it really ended is not known.
        const last = record.runs.at(-1);
        if (last) last.endedAt ??= last.startedAt;
        cut.push(record);
      }
      records.set(record.name, record);
    } catch { console.error(`Skipped an unreadable project record: ${file}`); }
  }

  /** For runs cut off by a crash. Their box may still be at work until it is swept away, so this is asked again after that. */
  const recheck = () => { for (const record of cut) if (record.status === 'stopped' && touched(path.join(parent, record.name), record.setup)) { Object.assign(record, { status: 'failed', note: TOUCHED }); save(record); } };
  let saving = Promise.resolve();
  function save(record) {
    const body = JSON.stringify(record, null, 2);
    const file = path.join(store, `${record.name}.json`);
    // Write beside and rename, so a crash never leaves half a record.
    saving = saving.then(async () => {
      await mkdir(store, { recursive: true });
      // Ideas and reports stay out of Git, whatever the project's own .gitignore says.
      await writeFile(path.join(store, '.gitignore'), '*\n');
      await writeFile(`${file}.tmp`, body);
      await rename(`${file}.tmp`, file);
    }).catch((error) => console.error(`Could not save a project record: ${error.code ?? error.name}`));
    return saving;
  }

  recheck();

  async function launch(record, kind, order, retry = 0) {
    let prompt = order;
    // A run that ended before its first reply left nothing to resume, so the stage starts again with its own order.
    const resume = kind !== 'start' && record.runs.some((r) => r.stage === record.stage && r.began);
    if (kind === 'start') record.order = prompt;
    else if (!resume) prompt = kind === 'change' ? `${record.order}\n\n${prompt}` : record.order;
    const session = resume ? record.sessions[record.stage] : randomUUID();
    const settings = { permissions: { allow: [...allowed(record.stage), ...record.allow], blockWritesOutsideWorkingDirectories: true, blockReadsOutsideWorkingDirectories: true } };
    const command = ['claude', '-p', '--model', record.model, '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--strict-mcp-config',
      // Without "user": those settings lie where a program in the box can write, and could switch the guard off.
      '--setting-sources', 'project,local',
      '--settings', JSON.stringify(settings), '--output-format', 'stream-json', '--verbose', resume ? '--resume' : '--session-id', session];
    const run = { stage: record.stage, kind, startedAt: new Date(now()).toISOString(), endedAt: null, began: false, reply: '', denied: [] };
    record.sessions[record.stage] = session;
    record.runs.push(run);
    Object.assign(record, { status: 'running', note: retry ? AGAIN(retry) : null, resetsAt: null });

    let child;
    try {
      const folder = path.join(parent, record.name);
      if (!existsSync(folder)) throw fail('GONE');
      if (touched(folder, record.setup)) throw fail('CHANGED');
      child = box.run({ name: record.name, folder, command });
    } catch (error) {
      console.error(`Could not start the box: ${error.code ?? error.name}`);
      run.endedAt = run.startedAt;
      Object.assign(record, { status: 'failed', note: { GONE, CHANGED }[error.code] ?? NO_START });
      return save(record);
    }
    const job = { child, record, stopping: false };
    active = job;
    const inputs = new Map();
    let last = null;
    let resetsAt = null;
    let errors = '';
    let failed = null;

    child.stdin.on('error', () => { /* the process ended before reading its prompt; close reports it */ });
    child.stdin.end(prompt);
    // A program in the box can write to this output too. Whatever it sends, only a little is kept here.
    let open = 0;
    child.stdout.on('data', (d) => {
      const end = d.lastIndexOf(10);
      open = end < 0 ? open + d.length : d.length - end - 1;
      if (open > 16e6) { child.stdout.destroy(); failed = 'The box sent more than the dashboard can read, so it was stopped.'; box.stop(child); }
    });
    child.stderr.setEncoding('utf8').on('data', (d) => { errors = (errors + d).slice(-600); });
    createInterface({ input: child.stdout }).on('line', (line) => {
      // Not only malformed lines: a program in the box can send well-formed ones with anything in them.
      try { hear(JSON.parse(line)); } catch { /* not a row this understands */ }
    });
    function hear(row) {
      if (row?.type === 'rate_limit_event') {
        const windows = row.rate_limit_info?.unifiedWindows ?? {};
        const time = (s) => (Number.isFinite(s) && Math.abs(s) < 8e12 ? new Date(s * 1000).toISOString() : null);
        const pick = (w) => (Number.isFinite(w?.utilization) && time(w.resetsAt) ? { used: w.utilization, resetsAt: time(w.resetsAt) } : null);
        limits = { at: new Date(now()).toISOString(), fiveHour: pick(windows.five_hour), week: pick(windows.seven_day) };
        resetsAt = row.rate_limit_info?.status === 'rejected' ? time(row.rate_limit_info.resetsAt) : null;
      } else if (row?.type === 'assistant') {
        if (row.message?.model !== '<synthetic>' && !run.began) {
          run.began = true;
          record.note = null;
          // Saved at once: after a crash this is how Continue knows there is a session to resume.
          save(record);
        }
        for (const block of row.message?.content ?? []) {
          if (block.type === 'tool_use') {
            inputs.set(String(block.id).slice(0, 100), Object.fromEntries(['command', 'file_path', 'url', 'query'].filter((k) => typeof block.input?.[k] === 'string').map((k) => [k, block.input[k].slice(0, 2001)])));
            if (inputs.size > 1000) inputs.delete(inputs.keys().next().value);
          } else if (block.type === 'text' && !row.parent_tool_use_id && block.text.trim()) run.reply = block.text.slice(0, 200000);
        }
      } else if (row?.subtype === 'permission_denied') {
        const input = inputs.get(String(row.tool_use_id).slice(0, 100));
        const tool = String(row.tool_name).slice(0, 100);
        const reason = String(row.message ?? row.decision_reason ?? '');
        const detail = String(input?.command ?? input?.file_path ?? input?.url ?? input?.query ?? '').slice(0, 2000);
        if (run.denied.length < 100 && !run.denied.some((d) => d.tool === tool && d.detail === detail)) run.denied.push({ tool, detail, rule: ruleFor(tool, input, reason) });
      } else if (row?.type === 'result') last = { is_error: row.is_error === true, result: typeof row.result === 'string' ? row.result : '' };
    }
    child.on('error', () => { failed = NO_START; finish(); });
    child.on('close', () => finish());
    child.on('exit', () => setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); finish(); }, 2000));
    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      const cause = last?.result || errors;
      const scanned = /SELF_SIGNED_CERT|UNABLE_TO_(GET_ISSUER|VERIFY)/.test(cause);
      // Before the first reply nothing was done or used, so the same order can simply be given again.
      if (scanned && last?.is_error && !run.began && !failed && !job.stopping && retry < RETRIES && !touched(path.join(parent, record.name), record.setup)) return void again();
      settle(cause, scanned);
    }
    /** Still counts as this run: nothing else can start meanwhile, and Stop works. */
    async function again() {
      job.waiting = true;
      last = null;
      run.reply = '';
      record.note = AGAIN(retry + 1);
      save(record);
      await new Promise((r) => setTimeout(r, pause));
      // The same way in as any start: a wiped settings store and a new gate.
      if (!job.stopping) await box.prepare().catch((error) => { failed = PROBLEMS[error.code] ?? NO_START; });
      if (job.stopping || failed) return settle('', false);
      record.runs.pop();
      active = null;
      const started = launch(record, kind, order, retry + 1);
      const next = active;
      job.done(started.then(() => next?.ended));
    }
    function settle(cause, scanned) {
      active = null;
      run.endedAt = new Date(now()).toISOString();
      if (last?.result.trim()) run.reply = last.result;
      run.reply = run.reply.slice(0, 200000);
      const why = cause.trim().slice(-600);
      // Nothing to resume after all, so the next start of this stage begins anew.
      if (!job.stopping && (!last || last.is_error) && /No conversation found/i.test(why)) for (const r of record.runs) if (r.stage === record.stage) r.began = false;
      const limited = resetsAt || /hit your .{0,20}limit/i.test(last?.is_error ? last.result : '');
      if (job.stopping) Object.assign(record, { status: 'stopped', note: 'You stopped it.' });
      else if (limited) Object.assign(record, { status: 'paused', resetsAt, note: 'The Claude plan has reached its usage limit.' });
      else if (failed || !last || last.is_error) Object.assign(record, { status: 'failed', note: failed ?? (scanned ? SCANNED : /\/login|authentication_error|OAuth/i.test(why) ? PROBLEMS.NOT_SIGNED_IN : why || (child.exitCode === 137 ? 'The box was ended from outside, or used more than its 4 GB of memory.' : 'Claude Code ended without an answer.')) });
      else Object.assign(record, { status: 'waiting', note: null });
      if (touched(path.join(parent, record.name), record.setup)) Object.assign(record, { status: 'failed', resetsAt: null, note: existsSync(path.join(parent, record.name)) ? TOUCHED : GONE });
      job.done(save(record));
    }
    job.ended = new Promise((resolve) => { job.done = resolve; });
    await save(record);
  }

  async function prepare(folder) {
    if (!statSync(path.join(root, GUARD), { throwIfNoEntry: false })?.size) throw fail('NO_GUARD');
    // Not recursive: an existing folder is never reused.
    await mkdir(folder).catch((error) => { throw fail(error.code === 'EEXIST' ? 'EXISTS' : 'NO_FOLDER'); });
    try {
      for (const item of COPIED) {
        await cp(path.join(root, item), path.join(folder, item), { recursive: true, filter: (from) => path.basename(from) !== '__pycache__' }).catch((error) => { if (error.code !== 'ENOENT') throw error; });
      }
      await writeFile(path.join(folder, 'CLAUDE.md'), '@.claude/agent-workflow/CLAUDE.md\n');
      await writeFile(path.join(folder, '.claude', 'settings.local.json'), `${JSON.stringify(SETTINGS, null, 2)}\n`);
      return setupOf(folder);
    } catch (error) {
      console.error(`Could not prepare a project folder: ${error.code ?? error.name}`);
      throw fail('HALF_MADE');
    }
  }

  /** Runs one start at a time, and only once the box is ready: without it nothing changes and nothing runs. */
  async function start(begin) {
    if (active || starting) throw fail('BUSY');
    starting = true;
    try {
      await box.prepare();
      return await begin();
    } finally { starting = false; }
  }
  const known = (name) => records.get(name) ?? (() => { throw fail('NO_PROJECT'); })();
  // A second tab may show an older report; approving or allowing something unread must not work.
  const current = (record, body) => { if (body?.seen !== record.runs.length) throw fail('NOT_NOW'); };
  const ready = (record, ...statuses) => { if (!statuses.includes(record.status)) throw fail('NOT_NOW'); };

  const actions = {
    async approve(record, body) {
      ready(record, 'waiting');
      current(record, body);
      const note = body?.text ? `\n\nThe user adds:\n${text(body.text, 20000)}` : '';
      const next = ORDER[ORDER.indexOf(record.stage) + 1];
      if (!next) { record.status = 'done'; return save(record); }
      return start(() => {
        record.stage = next;
        return launch(record, 'start', STAGES[next](record) + note);
      });
    },
    async change(record, body) {
      ready(record, 'waiting', 'stopped', 'failed', 'paused', 'done');
      const wanted = text(body?.text, 20000);
      return start(() => launch(record, 'change', `The user answers on the dashboard:\n\n${wanted}\n\nThis is not an approval to go on to the next stage.\n${rules(record.stage)}`));
    },
    async continue(record) {
      ready(record, 'stopped', 'failed', 'paused');
      return start(() => launch(record, 'continue', `Continue this stage where it stopped. First check what is already done.\n${rules(record.stage)}`));
    },
    async allow(record, body) {
      ready(record, 'waiting', 'stopped', 'failed', 'paused');
      current(record, body);
      const item = record.runs.at(-1)?.denied[body?.index];
      if (!Number.isInteger(body?.index) || !item?.rule) throw fail('BAD_INPUT');
      return start(() => {
        if (!record.allow.includes(item.rule)) record.allow.push(item.rule);
        // Windows limits a command line to 32,767 characters; the oldest permissions make room.
        while (JSON.stringify(record.allow).length > 16000) record.allow.shift();
        return launch(record, 'continue', `The user now allows this one action: ${item.tool} ${item.detail}\nContinue with the parts that were waiting for it.\n${rules(record.stage)}`);
      });
    },
    async stop(record) {
      if (active?.record !== record) throw fail('NOT_NOW');
      const job = active;
      job.stopping = true;
      // Nothing of ours runs between two starts, and a box found under that name could be another dashboard's.
      if (job.waiting) return job.ended;
      if (await box.stop(job.child)) return job.ended;
      job.stopping = false;
      // Docker's command is gone, but not the box: the end was already written down as a stop.
      if (active !== job) { Object.assign(record, { status: 'failed', note: PROBLEMS.NOT_STOPPED }); await save(record); }
      throw fail('NOT_STOPPED');
    },
  };

  return {
    parent,
    has: (name) => records.has(name),
    list: () => ({
      parent, limits, busy: active?.record.name ?? null, stages: ORDER,
      projects: [...records.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ allow, order, sessions, setup, ...r }) => ({ ...r, session: sessions[r.stage] ?? null })),
    }),
    async create(body) {
      const name = text(body?.name, 60);
      const idea = text(body?.idea, 20000);
      if (!NAME.test(name)) throw fail('BAD_NAME');
      if (!MODELS.includes(body.model)) throw fail('BAD_INPUT');
      await start(async () => {
        const setup = await prepare(path.join(parent, name));
        const record = { name, idea, model: body.model, createdAt: new Date(now()).toISOString(), stage: 'plan', status: 'running', note: null, resetsAt: null, sessions: {}, allow: [], setup, runs: [] };
        records.set(name, record);
        await launch(record, 'start', STAGES.plan(record));
      });
    },
    async act(name, action, body) {
      const record = known(name);
      if (!Object.hasOwn(actions, action)) throw fail('NO_ACTION');
      await actions[action](record, body);
    },
    /** For process exit: nothing asynchronous runs any more. */
    recheck,
    killNow: () => box.stopNow(active?.child),
    /** Resolves once nothing runs and every record is on disk. */
    async idle() {
      await active?.ended;
      await saving;
    },
  };
}
