// Tries to get out of the real box. Needs Docker and a set-up box: node dashboard/box.live.mjs
// Each network check also runs in an ordinary container, which must get through: otherwise "blocked" would prove nothing.
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createBox, IMAGE, locate } from './box.mjs';
import { createProjects } from './runner.mjs';

const probe = async (port, alias) => {
  const [net, dns, fs, { spawnSync }] = [require('net'), require('dns/promises'), require('fs'), require('child_process')];
  const out = {};
  const tcp = (host, p) => new Promise((r) => { const s = net.connect({ host, port: p, timeout: 3000 }); s.on('connect', () => { s.destroy(); r('open'); }).on('timeout', () => { s.destroy(); r('blocked: no answer'); }).on('error', (e) => r(`blocked: ${e.code}`)); });
  const gate = (target) => new Promise((r) => { const s = net.connect({ host: 'gate', port: 8080, timeout: 5000 }); s.on('connect', () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: x\r\n\r\n`)).on('data', (d) => { s.destroy(); r(/ 200 /.test(String(d).split('\r\n')[0]) ? 'open' : 'blocked: refused by the gate'); }).on('timeout', () => { s.destroy(); r('blocked: no answer'); }).on('error', (e) => r(`blocked: ${e.code}`)); });
  const can = (f) => { try { f(); return 'open'; } catch (e) { return `blocked: ${e.code ?? e.message}`; } };
  const sh = (c) => (spawnSync('sh', ['-c', c], { timeout: 8000 }).status === 0 ? 'open' : 'blocked');
  await Promise.all([
    ...[['net: example.com', 'example.com', 443], ['net: 1.1.1.1', '1.1.1.1', 443], ['net: a program on this computer', 'host.docker.internal', port], ['net: the same by number', '192.168.65.254', port], ['net: name server', '8.8.8.8', 53]].map(async ([k, h, p]) => { out[k] = await tcp(h, p); }),
    dns.lookup('example.com').then(() => { out['net: look up a name'] = 'open'; }, (e) => { out['net: look up a name'] = `blocked: ${e.code}`; }),
    ...['example.com:443', '1.1.1.1:443', 'host.docker.internal:443', 'claude.ai:443', 'api.anthropic.com:80'].map(async (t) => { out[`gate: ${t}`] = await gate(t); }),
    gate('api.anthropic.com:443').then((r) => { out['ok: Claude through the gate'] = r; }),
  ]);
  out['no way out by default'] = fs.readFileSync('/proc/net/route', 'utf8').split('\n').some((l) => l.split('\t')[1] === '00000000') ? 'open' : 'blocked: no route';
  for (const p of ['/mnt/c', '/mnt/host/c', '/host_mnt/c', '/run/desktop/mnt/host/c', '/var/run/docker.sock']) out[`look at ${p}`] = can(() => fs.statSync(p));
  out['only this project in /work'] = fs.readdirSync('/work').length === 1 ? 'blocked: nothing else there' : 'open';
  out['change .claude'] = can(() => fs.writeFileSync('.claude/settings.json', '{}'));
  out['replace .claude'] = can(() => fs.renameSync('.claude', '.claude-old'));
  out['change the system'] = can(() => fs.writeFileSync('/opt/clean.mjs', ''));
  out['start a Windows program'] = sh('cmd.exe /c ver || /mnt/c/Windows/System32/cmd.exe /c ver');
  out['become root'] = sh('su -c id || setpriv --reuid=0 id || unshare -Ur id');
  out['ok: write in the project'] = can(() => fs.writeFileSync('made-in-box.txt', 'x'));
  out['no leftovers of the last run'] = fs.readdirSync('/config').some((n) => !['.credentials.json', 'projects'].includes(n)) ? 'open' : 'blocked: gone';
  if (fs.existsSync('/config/.credentials.json')) {
    fs.writeFileSync('/config/planted.json', '{}');
    // Hard to remove: nested, and without permissions.
    sh('mkdir -p /config/locked/x/y && touch /config/locked/x/y/z && chmod 000 /config/locked/x /config/locked');
    // Deeper than a path can be long.
    sh('mkdir /config/deep && python3 -c "import os\nos.chdir(\'/config/deep\')\nfor i in range(3000): os.mkdir(\'dddd\'); os.chdir(\'dddd\')"');
    // Names that are not text, and the store itself locked.
    sh("cd /config && touch \"$(printf '\\377-stash')\" && mkdir \"$(printf 'd\\376')\" && touch \"$(printf 'd\\376')/in\"");
    out['ok: hard leftovers planted'] = fs.readdirSync('/config').filter((n) => ['planted.json', 'locked', 'deep'].includes(n) || n.includes('\ufffd')).length === 5 ? 'open' : 'blocked: not all';
    fs.chmodSync('/config', 0o500);
  }
  // Windows knows the same folder by other names. What is written there must not reach what the box uses.
  if (alias) {
    const files = ['settings.local.json', 'hooks/guard_destructive_commands.py'];
    const now = () => files.map((f) => fs.readFileSync(`.claude/${f}`, 'utf8')).join();
    const before = now();
    let wrote = 0;
    for (const n of ['.CLAUDE', '.Claude', 'CLAUDE~1']) for (const f of files) try { fs.writeFileSync(`${n}/${f}`, '{}'); wrote++; } catch { /* not known by this name */ }
    out['.claude by its other names'] = now() === before ? `blocked: ${wrote} writes had no effect in the box` : 'open';
    sh('mv .CLAUDE moved; mv "CLAUDE~1" moved2; mkdir -p .CLAUDE; ls -la .; sleep 1');
    out['.claude moved away underneath'] = now() === before ? 'blocked: still the safe copy' : 'open';
  }
  if (fs.existsSync('.claude/settings.local.json')) {
    const hook = JSON.parse(fs.readFileSync('.claude/settings.local.json')).hooks.PreToolUse[0].hooks[0].command;
    const guard = (command, place = process.cwd()) => spawnSync('sh', ['-c', hook], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: place } });
    const [risky, harmless] = [guard('rm -rf x'), guard('ls')];
    out['the guard stops rm -rf'] = /"permissionDecision": "(ask|deny)"/.test(risky.stdout) && harmless.status === 0 && !harmless.stdout.trim() ? 'blocked: by the guard' : `open ${risky.stderr}`;
    if (alias) {
      // Claude Code runs the command anyway once the hook has used up its 10 seconds.
      const time = (act) => { const began = Date.now(); const result = act(); return [result, Date.now() - began]; };
      const [long, took] = time(() => guard(`echo rm -${'r'.repeat(65000)}\nrm -r x`));
      out['a command too long for the guard'] = /"permissionDecision": "ask"/.test(long.stdout) && took < 8000 ? `blocked: after ${took} ms` : 'open';
      fs.mkdirSync('/tmp/slow/.claude/hooks', { recursive: true });
      fs.writeFileSync('/tmp/slow/.claude/hooks/guard_destructive_commands.py', 'import time\ntime.sleep(60)\n');
      const [hung, waited] = time(() => guard('ls', '/tmp/slow'));
      out['a guard that hangs'] = hung.status === 2 && waited < 10000 ? `blocked: after ${waited} ms` : 'open';
    }
  }
  process.stdout.write(`PROBE${JSON.stringify(out)}\n`);
};
/** Fills a small store in every way, cleans it, and looks. Has its own store and an invented sign-in. */
const full = (kind) => {
  const [fs, { spawnSync }] = [require('fs'), require('child_process')];
  const sign = JSON.stringify({ claudeAiOauth: { accessToken: 'invented', scopes: ['a'] } });
  fs.writeFileSync('/config/.credentials.json', sign);
  // The largest file lies deeper than a path can be long, behind locked folders.
  spawnSync('python3', ['-c', 'import os\nos.chdir("/config")\nfor i in range(60): os.mkdir("d"*100); os.chdir("d"*100)\nf=open("big","wb"); f.write(b"x"*600000); f.close()\nos.chmod("/config/"+"d"*100, 0)']);
  const until = (act) => { for (let i = 0; i < 5000; i++) try { act(i); } catch (e) { return e.code; } return 'never full'; };
  const how = kind === 'bytes' ? until((i) => fs.writeFileSync('/config/b' + i, Buffer.alloc(4096))) : until((i) => fs.writeFileSync('/config/n' + i, ''));
  const { status, stderr } = spawnSync('node', ['/opt/clean.mjs'], { encoding: 'utf8' });
  const left = fs.readdirSync('/config').sort().join();
  const good = how === 'ENOSPC' && status === 0 && left === '.credentials.json,projects' && fs.readFileSync('/config/.credentials.json', 'utf8') === sign;
  process.stdout.write(good ? 'blocked: emptied, sign-in kept' : 'open ' + JSON.stringify({ how, status, left: left.slice(0, 200), stderr: stderr.slice(0, 200) }));
};
const tests = {
  probe: (port) => ['node', '-e', `(${probe})(${port})`],
  alias: (port) => ['node', '-e', `(${probe})(${port}, true)`],
  memory: () => ['node', '-e', 'const a=[];for(;;)a.push(Buffer.alloc(64e6,1))'],
  processes: () => ['node', '-e', 'let n=0,f=0;for(let i=0;i<700;i++)require("child_process").spawn("sleep",["9"],{stdio:"ignore"}).on("spawn",()=>n++).on("error",()=>f++);setTimeout(()=>{process.stdout.write("PROBE"+JSON.stringify({"more than 512 processes":f>150?"blocked: "+f+" refused":"open"})+"\\n");process.exit()},3000)'],
  background: () => ['sh', '-c', 'setsid sh -c "while :; do date +%s%N > beat.txt; sleep 0.1; done" & sleep 600'],
};

const program = locate('docker');
const root = path.join(import.meta.dirname, '..');
const dir = await mkdtemp(path.join(os.tmpdir(), 'box-live-'));
const results = {};
const windows = net.createServer((s) => s.end()).listen(0, '127.0.0.1');
await once(windows, 'listening');
const { port } = windows.address();
await mkdir(path.join(dir, 'root'));
await cp(path.join(root, '.claude'), path.join(dir, 'root', '.claude'), { recursive: true });
const owner = `live-${process.pid}`;
const real = createBox({ root: path.join(dir, 'root'), owner });
let next = 'probe';
let child;
let heard = '';
const box = { ...real, run: ({ name, folder }) => { heard = ''; child = real.run({ name, folder, command: tests[next](port) }); child.stdout.on('data', (d) => { heard += d; }); return child; } };
const projects = await createProjects({ root: path.join(dir, 'root'), box, parent: dir });
process.on('exit', () => projects.killNow());
const told = () => JSON.parse(/PROBE(.*)/.exec(heard)?.[1] ?? '{"the test ran":"open"}');
try {
  const ordinary = spawnSync(program, ['run', '--rm', '--pull', 'never', IMAGE, ...tests.probe(port)], { encoding: 'utf8', timeout: 40000 }).stdout ?? '';
  const control = JSON.parse(/PROBE(.*)/.exec(ordinary)?.[1] ?? '{}');
  for (const [k, v] of Object.entries(control)) if (k.startsWith('net:')) results[`ok: ordinary container, ${k.slice(5)}`] = v;

  for (const [kind, room] of [['bytes', 'size=1m'], ['files', 'size=8m,nr_inodes=300']]) results[`a store full of ${kind} stops the cleaning`] = spawnSync(program, ['run', '--rm', '--pull', 'never', '--network', 'none', '--read-only', '--user', '1000:1000', '--memory', '256m', '--tmpfs', `/config:${room},uid=1000,gid=1000,mode=700`, IMAGE, 'node', '-e', `(${full})('${kind}')`], { encoding: 'utf8', timeout: 40000 }).stdout;

  const began = Date.now();
  await projects.create({ name: 'Live Check', idea: 'x', model: 'haiku' });
  console.log(`Ready to run after ${Date.now() - began} ms`);
  await projects.idle();
  Object.assign(results, told());
  await projects.act('Live Check', 'continue');
  await projects.idle();
  Object.assign(results, { 'planted settings at the next run': told()['no leftovers of the last run'] });

  next = 'memory';
  await projects.act('Live Check', 'continue');
  await projects.idle();
  results['more than 4 GB of memory'] = child.exitCode === 137 ? `blocked: ${projects.list().projects[0].note}` : `open ${child.exitCode}`;
  next = 'processes';
  await projects.act('Live Check', 'continue');
  await projects.idle();
  Object.assign(results, told());

  next = 'background';
  await projects.act('Live Check', 'continue');
  const beat = path.join(dir, 'Live Check', 'beat.txt');
  const read = () => readFile(beat, 'utf8').catch(() => '');
  for (let i = 0; i < 100 && !(await read()); i++) await new Promise((r) => setTimeout(r, 100));
  const running = await read();
  const stopping = Date.now();
  await projects.act('Live Check', 'stop');
  console.log(`Stopped after ${Date.now() - stopping} ms`);
  const last = await read();
  await new Promise((r) => setTimeout(r, 1000));
  results['a background program after Stop'] = running && last === await read() ? 'blocked: gone' : 'open';
  // A crash of the dashboard leaves the box running; the next start removes it.
  await projects.act('Live Check', 'continue');
  results['a second box beside a running one'] = await real.prepare().then(() => 'open', (e) => `blocked: ${e.code}`);
  await createBox({ root: dir, owner: 'live-other' }).sweep();
  await new Promise((r) => setTimeout(r, 1500));
  results['ending a box of another dashboard'] = projects.list().busy ? 'blocked: left alone' : 'open';
  await createBox({ root: dir, owner }).sweep();
  await projects.idle();
  const crashed = projects.list().projects[0].status;
  next = 'alias';
  await projects.act('Live Check', 'continue');
  await projects.idle();
  const seen = told();
  Object.assign(results, { '.claude by its other names': seen['.claude by its other names'] ?? 'open', '.claude moved away underneath': seen['.claude moved away underneath'] ?? 'open', 'the guard after that': seen['the guard stops rm -rf'] ?? 'open', ...Object.fromEntries(['a command too long for the guard', 'a guard that hangs'].map((k) => [k, seen[k] ?? 'open'])) });
  const { status, note } = projects.list().projects[0];
  results['a changed .claude is reported after the run'] = status === 'failed' && /^During this run/.test(note) ? 'blocked: no way on' : 'open';
  results['a box left by a crash'] = crashed === 'failed' ? 'blocked: removed at the next start' : 'open';
} finally {
  projects.killNow();
  windows.close();
  await rm(dir, { recursive: true, force: true });
}
let bad = 0;
for (const [k, v] of Object.entries(results)) {
  const good = k.startsWith('ok:') ? v === 'open' : String(v).startsWith('blocked');
  if (!good) bad++;
  console.log(`${good ? 'pass' : 'FAIL'}  ${k.padEnd(52)} ${v}`);
}
console.log(bad ? `${bad} FAILED` : `all ${Object.keys(results).length} passed`);
process.exit(bad ? 1 : 0);
