// Stands in for the docker program in tests. The first argument is a folder with `answers.json` (first words of a command -> [exit code, output, error]);
// every command line is added to `calls.jsonl`. A run with -i lasts until `rm`, unless the answers make `rm` fail.
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [, , dir, ...args] = process.argv;
appendFileSync(path.join(dir, 'calls.jsonl'), `${JSON.stringify(args)}\n`);
const running = path.join(dir, 'running');
const answers = { version: [0, '29.1.0\n'], ...JSON.parse(readFileSync(path.join(dir, 'answers.json'), 'utf8')) };
const key = Object.keys(answers).find((k) => args.join(' ').startsWith(k) || (k === 'clean' && args.includes('/opt/clean.mjs')) || (k === 'gate' && args.includes('/opt/gate.mjs')));
const [code, out = '', err = ''] = answers[key] ?? [0];
process.stdout.write(out);
process.stderr.write(err);
if (args[0] === 'ps' && existsSync(running)) process.stdout.write('0123abcd\n');
if (args[0] === 'rm' && !code) rmSync(running, { force: true });
if (code === 'slow') setTimeout(() => {}, 20000);
else if (args[0] === 'run' && args[1] === '-i') {
  writeFileSync(running, '');
  setInterval(() => { if (!existsSync(running)) process.exit(137); }, 20);
} else process.exitCode = code;
