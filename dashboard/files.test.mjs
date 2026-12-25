import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readDeliverable } from './files.mjs';
import { makeEnv } from './fixtures/build.mjs';

async function project(t) {
  const env = await makeEnv();
  t.after(env.cleanup);
  return { ...env, put: async (name, body) => { await mkdir(path.dirname(path.join(env.root, name)), { recursive: true }); await writeFile(path.join(env.root, name), body); } };
}

test('kinds: text, Markdown, HTML, pictures and UTF-16 text', async (t) => {
  const { root, put } = await project(t);
  await put('a.md', '# Hé'); await put('b.HTML', '<p>'); await put('c.py', 'x = 1'); await put('d.svg', '<svg/>'); await put('e.txt', Buffer.from('\ufeffhi', 'utf16le')); await put('f.txt', '');
  const read = async (name) => { const f = await readDeliverable(root, name); return [f.kind, f.text ?? f.src]; };
  assert.deepEqual(await read('a.md'), ['markdown', '# Hé']);
  assert.deepEqual(await read('b.HTML'), ['html', '<p>']);
  assert.deepEqual(await read('c.py'), ['text', 'x = 1']);
  assert.deepEqual(await read('d.svg'), ['image', `data:image/svg+xml;base64,${btoa('<svg/>')}`]);
  assert.deepEqual(await read('e.txt'), ['text', 'hi']);
  assert.deepEqual(await read('f.txt'), ['text', '']);
});

test('names that suggest secrets stay closed, in any folder and letter case', async (t) => {
  const { root, put } = await project(t);
  for (const name of ['.env', '.env.local', '.ENV', 'a/.env/b.txt', 'server.pem', 'x.KEY', 'id_ed25519', 'credentials.json', 'secrets/a.txt', '.aws/config', '.git/config', 'prod.tfvars', '.claude/settings.local.json',
    'prod.env', 'app.env.local', '.git-credentials', '.pypirc', '.docker/config.json', '.kube/config', 'client_secret_123.json', 'my-credentials.json', 'gcp-service-account.json', 'terraform.tfstate.backup', 'prod.tfvars.json', 'token.txt', 'token.json', 'kubeconfig', '.claude.json', 'my-secrets.yaml', 'github-token.txt']) {
    await assert.rejects(readDeliverable(root, name), { code: 'FILE_SECRET' }, name);
  }
  for (const name of ['environment.md', 'keyboard.txt', 'secretary.md', 'monkey.py', 'tokens.json', 'security-report.md', 'tokenizer.py', 'service.md']) {
    await put(name, 'ok');
    assert.equal((await readDeliverable(root, name)).text, 'ok', name);
  }
});

test('links: refused when they lead outside the project or to a secret, allowed inside', async (t) => {
  const { root, dir, put } = await project(t);
  await put('real/notes.txt', 'inside'); await put('secrets/notes.txt', 'CANARY');
  await mkdir(path.join(dir, 'elsewhere')); await writeFile(path.join(dir, 'elsewhere', 'notes.txt'), 'CANARY');
  // Junctions need no special rights on Windows.
  for (const [name, to] of [['ok', path.join(root, 'real')], ['hidden', path.join(root, 'secrets')], ['out', path.join(dir, 'elsewhere')]]) await symlink(to, path.join(root, name), 'junction');
  assert.equal((await readDeliverable(root, 'ok/notes.txt')).text, 'inside');
  await assert.rejects(readDeliverable(root, 'hidden/notes.txt'), { code: 'FILE_SECRET' });
  await assert.rejects(readDeliverable(root, 'out/notes.txt'), { code: 'FILE_OUTSIDE' });
  await assert.rejects(readDeliverable(root, '../elsewhere/notes.txt'), { code: 'FILE_OUTSIDE' });
  await assert.rejects(readDeliverable(root, 'real'), { code: 'FILE_GONE' });
});
