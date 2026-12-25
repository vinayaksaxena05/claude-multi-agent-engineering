// Runs before every stage, with no project and no network: only the sign-in may pass from one run to the next.
// Ends with 3 when there is no usable sign-in. A program in the box could have left anything here, in any shape and number.
import { randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, opendirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const store = process.argv[2] ?? '/config';
const SIGN_IN = '.credentials.json';
const file = path.join(store, SIGN_IN);

/** The sign-in with next to no room for anything else, or null. A field this does not know is kept if it is small: Claude Code may need it. */
function signIn() {
  try {
    const info = lstatSync(file);
    if (!info.isFile() || info.size > 32768) return null;
    chmodSync(file, 0o600);
    const short = (v, max) => typeof v === 'string' && v.length <= max && /^[ -~]*$/.test(v);
    const plain = (k, v) => v === null || typeof v === 'number' || typeof v === 'boolean' || short(v, /^(access|refresh)Token$/.test(k) ? 4096 : 100) || (k === 'scopes' && Array.isArray(v) && v.length <= 20 && v.every((x) => short(x, 100)));
    const kept = Object.entries(JSON.parse(readFileSync(file, 'utf8')).claudeAiOauth).filter(([k, v]) => /^[a-z]{1,40}$/i.test(k) && plain(k, v)).slice(0, 16);
    return kept.length ? JSON.stringify({ claudeAiOauth: Object.fromEntries(kept) }) : null;
  } catch { return null; }
}

// Names stay bytes, as they need not be text, and are read a few at a time, as there may be millions.
const inside = (dir, name) => Buffer.concat([Buffer.from(dir), Buffer.from('/'), Buffer.from(name)]);
function each(dir, act) {
  const list = opendirSync(dir, { encoding: 'buffer' });
  try { for (let entry; (entry = list.readSync());) act(entry, inside(dir, entry.name)); } finally { list.closeSync(); }
}

const id = randomUUID();
let done = 0;
let problem = null;
const attempt = (act) => { try { act(); done++; } catch (error) { problem = error; } };

/**
 * Deletes everything in `dir`. Needs no free space, as the disk may be full, and little memory.
 * What cannot be deleted yet is left for the next pass; a folder too deep down is moved to the top for it.
 */
function empty(dir, keep = []) {
  each(dir, (entry, place) => {
    if (keep.includes(entry.name.toString('latin1'))) return;
    if (!entry.isDirectory()) return attempt(() => unlinkSync(place));
    attempt(() => {
      chmodSync(place, 0o700);
      if (place.length > 1000) return renameSync(place, inside(store, `${id}-${done}`));
      empty(place);
      rmdirSync(place);
    });
  });
}

/** Replaces the sign-in in one step: cleaning can be cut off at any moment, and it must never be missing. */
function renew() {
  const fresh = path.join(store, id);
  writeFileSync(fresh, kept, { mode: 0o600, flag: 'wx' });
  renameSync(fresh, file);
}

// The box user owns the store too, and may have locked it.
chmodSync(store, 0o700);
const kept = signIn();
const keep = kept ? [SIGN_IN] : [];
let renewed = !kept;
// On a full disk this fails, and works once the rest is gone.
if (kept) try { renew(); renewed = true; } catch { /* below */ }
for (let before = -1; done > before;) {
  before = done;
  empty(store, keep);
}
each(store, (entry) => { if (!keep.includes(entry.name.toString('latin1'))) throw new Error(`The settings store could not be emptied: ${problem?.code}`); });
if (!renewed) renew();
// Where a run's own records are mounted.
mkdirSync(path.join(store, 'projects'));
if (!kept) process.exitCode = 3;
