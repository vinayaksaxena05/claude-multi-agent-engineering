// Reads one deliverable for the page. The caller must already have checked that the path is on the session's list.
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

export const MAX_BYTES = 2 << 20;
const IMAGES = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', avif: 'avif', svg: 'svg+xml' };
// shortcut: judges by name only; scan contents if agents ever start writing secrets into ordinary files.
const SECRET = new RegExp(`^(${[
  String.raw`\.env.*|.*\.env(\..*)?|\.(git|ssh|aws|azure|docker|kube|gnupg)|\.(npmrc|netrc|pgpass|htpasswd|pypirc|git-credentials)|_netrc|kubeconfig|\.claude\.json`,
  String.raw`id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|jks|keystore|ppk|kdbx|tfvars|tfstate)(\..*)?`,
  String.raw`.*(secrets?|credentials?)([._-].*)?|.*service[-_]?account.*\.json|(.*[._-])?token(\.(txt|json))?|tokens\.txt|settings\.local\.json`,
].join('|')})$`, 'i');

const fail = (code) => Object.assign(new Error(code), { code });
const secret = (relative) => relative.split(/[\\/]/).some((part) => SECRET.test(part));

/** `target` relative to `root`, or null when it is the root itself or outside it. */
export function within(root, target) {
  const relative = path.relative(root, target);
  return !relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) ? null : relative;
}

export async function readDeliverable(root, shown) {
  if (secret(shown)) throw fail('FILE_SECRET');
  let real, info;
  try {
    real = await realpath(path.join(root, shown));
    info = await stat(real);
  } catch { throw fail('FILE_GONE'); }
  // Judge the file a link leads to, not the link.
  const relative = within(await realpath(root), real);
  if (!relative) throw fail('FILE_OUTSIDE');
  if (secret(relative)) throw fail('FILE_SECRET');
  if (!info.isFile()) throw fail('FILE_GONE');
  if (info.size > MAX_BYTES) throw fail('FILE_BIG');
  const bytes = await readFile(real);
  const base = { path: shown, size: info.size, modified: info.mtime.toISOString() };
  const ext = path.extname(shown).slice(1).toLowerCase();
  if (Object.hasOwn(IMAGES, ext)) return { ...base, kind: 'image', src: `data:image/${IMAGES[ext]};base64,${bytes.toString('base64')}` };
  // Windows PowerShell writes UTF-16 when output is redirected to a file.
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  if (!utf16 && bytes.includes(0)) throw fail('FILE_BINARY');
  const text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(bytes);
  return { ...base, kind: ext === 'md' ? 'markdown' : ext === 'html' || ext === 'htm' ? 'html' : 'text', text };
}
