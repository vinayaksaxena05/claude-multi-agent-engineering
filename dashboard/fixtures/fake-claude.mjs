// Stands in for Claude Code in tests: answers in its stream format, driven by words in the prompt.
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { text } from 'node:stream/consumers';

const args = process.argv.slice(2);
const after = (flag) => args[args.indexOf(flag) + 1];
const prompt = await text(process.stdin);
const session = args.includes('--resume') ? after('--resume') : after('--session-id');
appendFileSync('fake-calls.jsonl', `${JSON.stringify({ args, prompt })}\n`);
const out = (row) => process.stdout.write(`${JSON.stringify({ session_id: session, ...row })}\n`);
const limit = (status) => out({ type: 'rate_limit_event', rate_limit_info: { status, resetsAt: 1800000000, unifiedWindows: { five_hour: { utilization: 0.25, resetsAt: 1800000000 }, seven_day: { utilization: 0.5, resetsAt: 1800000000 } } } });
const end = (result, extra) => out({ type: 'result', subtype: 'success', is_error: false, result, ...extra });

if (prompt.includes('EARLY') && !process.argv.includes('--resume')) process.exit(4);
out({ type: 'system', subtype: 'init' });
// CUT_OFF_2: an antivirus gets in the way of the first two starts, as Claude Code really reports it.
if (readFileSync('fake-calls.jsonl', 'utf8').trim().split('\n').length <= Number(/CUT_OFF_(\d+)/.exec(prompt)?.[1] ?? 0)) {
  const said = prompt.includes('OVERLOADED') ? 'API Error: 529 Overloaded' : 'API Error: Unable to connect to API: Self-signed certificate detected (SELF_SIGNED_CERT_IN_CHAIN).';
  if (prompt.includes('PLANT')) writeFileSync('.claude/settings.json', '{}');
  out({ type: 'assistant', parent_tool_use_id: null, message: { model: '<synthetic>', content: [{ type: 'text', text: said }] } });
  end(said, { is_error: true });
  process.exit(1);
}
process.stdout.write('not json\n');
limit('allowed');
if (prompt.includes('ODD')) out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', unifiedWindows: { five_hour: { utilization: 0.25 }, seven_day: null } } });
out({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Working on it' }] } });
out({ type: 'assistant', parent_tool_use_id: 'x', message: { content: [{ type: 'text', text: 'agent chatter' }] } });
if (prompt.includes('REFUSED')) {
  for (const [id, command] of [['1', 'npm test'], ['2', 'del *.tmp']]) {
    out({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
    out({ type: 'system', subtype: 'permission_denied', tool_name: 'Bash', tool_use_id: id, message: 'needs approval' });
  }
}
if (prompt.includes('LEFTOVER')) spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { detached: true, cwd: path.dirname(process.execPath), stdio: ['ignore', 'inherit', 'inherit'] }).unref();
if (prompt.includes('HANG')) setInterval(() => {}, 1000);
else if (prompt.includes('LIMIT')) { limit('rejected'); end("You've hit your session limit", { is_error: true }); process.exitCode = 1; }
else if (prompt.includes('FLOOD')) { const part = 'x'.repeat(1 << 20); const more = () => process.stdout.write(part, () => setImmediate(more)); more(); }
else if (prompt.includes('HUGE')) {
  const big = 'x'.repeat(2 << 20);
  for (let i = 0; i < 20; i++) out({ type: 'system', subtype: 'permission_denied', tool_name: `${i}${big}`, tool_use_id: `${i}${big}`, message: big });
  end(big);
} else if (prompt.includes('PLANT')) { writeFileSync('.claude/settings.json', '{}'); end('done'); }
else if (prompt.includes('LOST') && args.includes('--resume')) { end('No conversation found with session ID: x', { is_error: true }); process.exitCode = 1; }
else if (prompt.includes('QUOTE')) end('The page shows "No conversation found" as asked.');
else if (prompt.includes('HOSTILE')) {
  for (const message of [{ content: 1 }, { content: [null] }, { content: [{ type: 'text', text: 5 }] }, null, 7]) out({ type: 'assistant', message });
  for (const odd of [{ toString: 1 }, null, [[]]]) { out({ type: 'system', subtype: 'permission_denied', tool_name: odd, message: odd }); out({ type: 'rate_limit_event', rate_limit_info: odd }); out({ type: 'result', result: odd }); }
  process.stdout.write('null\n[]\n5\n');
} else if (prompt.includes('SCANNED')) { end('API Error: Unable to connect to API: Self-signed certificate detected (SELF_SIGNED_CERT_IN_CHAIN). The certificate comes from an authority Claude Code doesn\'t trust. Set NODE_EXTRA_CA_CERTS.', { is_error: true }); process.exitCode = 1;
} else if (prompt.includes('EXPIRED')) { end('OAuth token has expired. Please run /login', { is_error: true }); process.exitCode = 1; }
else if (prompt.includes('CRASH')) { process.stderr.write('it broke'); process.exitCode = 3; }
else end(`Done: ${prompt.split('\n')[0]}`);
