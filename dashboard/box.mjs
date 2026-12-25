// The closed box every project stage runs in. The only module that talks to Docker. See dashboard/docs/0004-run-projects-in-a-closed-box.md.
// By hand: node dashboard/box.mjs setup | signin
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';

const FILES = path.join(import.meta.dirname, 'box');
const [RUN, GATE, INSIDE, OUTSIDE, SIGN_IN] = ['run', 'gate', 'inside', 'outside', 'signin'].map((n) => `agent-floor-${n}`);
// Named after its contents, so a changed box is never mistaken for the one that was built before.
export const IMAGE = `agent-floor-box:${readdirSync(FILES).sort().reduce((hash, f) => hash.update(`${f}\0`).update(readFileSync(path.join(FILES, f))), createHash('sha256')).digest('hex').slice(0, 12)}`;

const LOCKS = ['--rm', '--pull', 'never', '--init', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--user', '1000:1000'];
const limits = (memory, processes) => ['--memory', memory, '--memory-swap', memory, '--pids-limit', String(processes)];
const STORE = ['--mount', `type=volume,source=${SIGN_IN},target=/config`];
const ROOM = [...limits('4g', 512), '--cpus', '4', '--tmpfs', '/tmp:rw,nosuid,nodev,size=512m', '--tmpfs', '/home/node:rw,nosuid,nodev,size=256m,uid=1000,gid=1000', '--log-driver', 'none', '--network', INSIDE, ...STORE,
  ...Object.entries({
    HTTPS_PROXY: 'http://gate:8080', CLAUDE_CONFIG_DIR: '/config', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    // Wait for background agents for up to three hours; the default gives up after 10 idle minutes.
    CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: String(3 * 3600000),
  }).flatMap(([k, v]) => ['--env', `${k}=${v}`])];

const fail = (code) => Object.assign(new Error(code), { code });
/** Where a project's folder is inside the box. */
export const placeOf = (name) => `/work/${name}`;
// Docker reads a mount as one line of CSV.
const bind = (source, target, ...more) => ['--mount', [`"source=${source.replaceAll('"', '""')}"`, 'type=bind', `target=${target}`, ...more].join(',')];

const mark = (owner) => ['--label', `agent-floor.owner=${owner}`];

/**
 * The full `docker run` line for one stage: everything the box can reach is on it.
 * `setup` is a copy of the project's .claude from outside the project. The original would not do: Windows also finds it as .CLAUDE or CLAUDE~1,
 * and by those names a program in the box can change it through the project folder.
 */
export const runLine = ({ name, folder, setup, records, command, owner }) => ['run', '-i', '--name', RUN, ...mark(owner), ...LOCKS, ...ROOM,
  ...bind(folder, placeOf(name)), ...bind(setup, `${placeOf(name)}/.claude`, 'readonly'), ...bind(records, '/config/projects'), '--workdir', placeOf(name), IMAGE, ...command];

/** Full path of a program on PATH. Given a bare name, Windows looks in the working directory first, where someone else could have put one. */
export function locate(name, dirs = (process.env.PATH ?? '').split(path.delimiter)) {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  return dirs.filter((dir) => path.isAbsolute(dir)).map((dir) => path.join(dir, file)).find((full) => statSync(full, { throwIfNoEntry: false })?.isFile()) ?? null;
}

/**
 * `owner` says whose the containers are; two that can run at the same time must differ, or one ends the other's box.
 * `before` comes before every argument: tests run a stand-in with it.
 */
export function createBox({ root, owner, program = locate('docker'), before = [], patience = 20000, cleaning = 60000 }) {
  const mine = ['ps', '--all', '--quiet', '--filter', `label=agent-floor.owner=${owner}`];
  let swept = null;
  let used = false;
  const within = (timeout, ...args) => new Promise((resolve) => {
    if (!program) return resolve({ code: 'ENOENT', out: '', err: '' });
    // A program that cannot be started at all throws here instead of reporting back.
    try {
      execFile(program, [...before, ...args], { windowsHide: true, timeout }, (error, out, err) => resolve({ code: error ? error.code ?? 'TIMEOUT' : 0, out, err }));
    } catch (error) { resolve({ code: error.code, out: '', err: '' }); }
  });
  const docker = (...args) => within(20000, ...args);
  const must = async (...args) => {
    const { code, err } = await docker(...args);
    if (code) { console.error(`Docker could not ${args.slice(0, 2).join(' ')}: ${err.trim().split('\n')[0].slice(0, 300)}`); throw fail('BOX_FAILED'); }
  };
  const configDir = (name) => path.join(root, '.agent-work', 'box-records', name);

  /** Everything up to the run itself: Docker, the image, a wiped settings store, and a fresh gate. */
  async function prepare({ signedIn = true } = {}) {
    await swept;
    if (!program) throw fail('NO_DOCKER');
    const engine = await docker('version', '--format', '{{.Server.Version}}');
    if (engine.code) throw fail('DOCKER_OFF');
    // Older versions silently ignore the option that closes the inside network towards this computer.
    if (!(parseInt(engine.out, 10) >= 28)) throw fail('DOCKER_OLD');
    if ((await docker('image', 'inspect', '--format', 'ok', IMAGE)).code) throw fail('NO_BOX');
    used = true;
    // Under the name of the run, so it can never wipe the store below a box that is still working.
    const clean = await within(cleaning, 'run', '--name', RUN, ...mark(owner), ...LOCKS, ...limits('256m', 64), '--network', 'none', ...STORE, IMAGE, 'node', '/opt/clean.mjs');
    if (/already in use/.test(clean.err)) throw fail('BOX_BUSY');
    // Only the wait ends here: the cleaning goes on in Docker.
    if (clean.code === 'TIMEOUT') throw fail('BOX_CLEANING');
    if (clean.code === 3) { if (signedIn) throw fail('NOT_SIGNED_IN'); } else if (clean.code) { console.error(`Docker could not clean the box: ${clean.err.trim().split('\n')[0].slice(0, 300)}`); throw fail('BOX_FAILED'); }
    // Made anew every time: whatever state they were in, these are the ones described here.
    await docker('rm', '-f', GATE);
    await docker('network', 'rm', INSIDE, OUTSIDE);
    await must('network', 'create', '--internal', '--ipv6=false', '--opt', 'com.docker.network.bridge.gateway_mode_ipv4=isolated', INSIDE);
    await must('network', 'create', OUTSIDE);
    await must('run', '-d', '--name', GATE, ...mark(owner), ...LOCKS, ...limits('256m', 64), '--log-opt', 'max-size=1m', '--network', OUTSIDE, '--network', `name=${INSIDE},alias=gate`, IMAGE, 'node', '/opt/gate.mjs');
  }

  const alive = (child) => child && child.exitCode === null && child.signalCode === null;
  return {
    configDir, prepare,
    run({ name, folder, command }) {
      const records = path.join(configDir(name), 'projects');
      mkdirSync(records, { recursive: true });
      // The full transcripts stay out of Git, whatever the project's own .gitignore says.
      writeFileSync(path.join(root, '.agent-work', 'box-records', '.gitignore'), '*\n');
      const setup = path.join(configDir(name), 'setup');
      rmSync(setup, { recursive: true, force: true });
      // Not cpSync: in Node 24.13 it ends the whole process when the path has a letter like é.
      const from = path.join(folder, '.claude');
      for (const entry of readdirSync(from, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) {
        const to = path.join(setup, path.relative(from, entry.parentPath));
        mkdirSync(to, { recursive: true });
        copyFileSync(path.join(entry.parentPath, entry.name), path.join(to, entry.name));
      }
      return spawn(program, [...before, ...runLine({ name, folder, setup, records, command, owner })], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    },
    /** Ends the whole box with everything in it, and says whether that worked. Again until Docker's own command is gone too: the box may have been about to start. */
    async stop(child) {
      const until = Date.now() + patience;
      for (;;) {
        await within(8000, 'rm', '-f', RUN);
        const left = await within(8000, ...mine, '--filter', `name=^${RUN}$`);
        const gone = !left.code && !left.out.trim();
        if (gone && !alive(child)) return true;
        if (Date.now() > until) {
          if (gone) child.kill();
          return gone;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    },
    /** For process exit: nothing asynchronous runs any more. */
    stopNow(child) {
      if (!used) return;
      const now = (args) => spawnSync(program, [...before, ...args], { encoding: 'utf8', windowsHide: true, timeout: 8000 }).stdout?.split(/\s+/).filter(Boolean) ?? [];
      if (alive(child)) child.kill();
      // Again until none is left: one may have been about to appear.
      for (let i = 0; i < 5; i++) {
        const ids = now(mine);
        if (ids.length) now(['rm', '-f', ...ids]);
        else if (i) return;
      }
    },
    /** Removes what an earlier run of the same owner left behind after a crash. */
    sweep: () => (swept = docker(...mine).then(({ out }) => { const ids = out.split(/\s+/).filter(Boolean); return ids.length ? docker('rm', '-f', ...ids) : null; })),
    build() { if (spawnSync(program, ['build', '--tag', IMAGE, FILES], { stdio: 'inherit' }).status) throw fail('BOX_FAILED'); },
    /** The user signs in; the code goes from this window straight to Claude Code in the box. `show` opens the page. */
    signIn(show) {
      const child = spawn(program, ['run', '-i', '--name', RUN, ...mark(owner), ...LOCKS, ...ROOM, '--workdir', '/tmp', IMAGE, 'claude', 'auth', 'login', '--claudeai'], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true, detached: true });
      let seen = '';
      let shown = false;
      child.stdin.on('error', () => { /* it ended before the code arrived; close reports it */ });
      child.stdout.setEncoding('utf8').on('data', (d) => {
        seen += d;
        const url = /https:\/\/claude\.(ai|com)\/\S+(?=\s)/.exec(seen)?.[0];
        if (url && !shown) { shown = true; show(url); }
        const said = /[^>\n]*(log in: |Login successful|Logged in)[^\n]*/i.exec(seen)?.[0];
        if (said) { console.log(said.trim()); seen = ''; }
      });
      createInterface({ input: process.stdin }).on('line', (line) => { if (line.trim()) child.stdin.write(`${line.trim()}\n`); });
      return Object.assign(new Promise((resolve) => child.on('close', (code) => resolve(code === 0))), { child });
    },
  };
}

export const PROBLEMS = {
  NO_DOCKER: 'Docker Desktop was not found. Projects run only in a closed Docker box, never directly on this computer. Install Docker Desktop, then run "node dashboard/box.mjs setup" in this project\'s folder.',
  DOCKER_OFF: 'Docker is not running. Open Docker Desktop, wait until it says it is running, then try again. If it reports an error, choose "Quit", not "Reset to factory defaults".',
  DOCKER_OLD: 'This version of Docker cannot close the box towards this computer. Update Docker Desktop to one with Docker Engine 28 or later.',
  NO_BOX: 'The box has not been built, or its files have changed. Run "node dashboard/box.mjs setup" in this project\'s folder.',
  NOT_SIGNED_IN: 'The box is not signed in to Claude. Run "node dashboard/box.mjs signin" in this project\'s folder.',
  BOX_BUSY: 'Another box is still running, from a dashboard on another port or a sign-in window. Stop that first. If none is open, it was left by a crash: start the dashboard once on the port it used, or restart Docker Desktop. After a project that left very many files it may still be being cleaned: then wait a few minutes.',
  BOX_CLEANING: 'The box is still being cleaned, because the last project left very much behind. Wait a few minutes, then try again.',
  NOT_STOPPED: 'The box could not be ended, so the agents may still be working. Quit Docker Desktop: that ends every box.',
  BOX_FAILED: 'Docker could not set up the box. The dashboard window shows the reason.',
};

if (import.meta.main) {
  const box = createBox({ root: path.join(import.meta.dirname, '..'), owner: `signin-${process.pid}` });
  const what = process.argv[2];
  let login = null;
  process.on('exit', () => box.stopNow(login?.child));
  for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1));
  try {
    if (!['setup', 'signin'].includes(what)) throw new Error('Use: node dashboard/box.mjs setup | signin');
    const ready = await box.prepare().catch((error) => error);
    if (ready?.code === 'NO_BOX' && what === 'setup') box.build();
    else if (ready && ready.code !== 'NOT_SIGNED_IN') throw ready;
    // Signed in already, and not asked to do it again?
    if (what === 'signin' || await box.prepare().then(() => false, (error) => { if (error.code !== 'NOT_SIGNED_IN') throw error; return true; })) {
      await box.prepare({ signedIn: false });
      process.on('SIGINT', () => console.log('\n(Ctrl+C is ignored here. Paste with Ctrl+V or a right-click. To give up, close this window.)'));
      login = box.signIn((url) => {
        if (process.platform === 'win32') spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', detached: true }).unref();
        console.log(`\n1. Sign in with your Claude account on the page that opens in your browser. If none opens, go to:\n${url}\n\n2. Copy the code it shows.\n3. Paste it here with Ctrl+V or a right-click, then press Enter.\n`);
      });
      if (!await login) throw new Error('Not signed in. Run the same command to try again.');
    }
    console.log('The box is ready.');
    process.exit(0);
  } catch (error) {
    console.error(PROBLEMS[error.code] ?? error.message);
    process.exit(1);
  }
}
