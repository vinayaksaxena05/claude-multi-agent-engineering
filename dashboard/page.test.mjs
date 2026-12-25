import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The page's time and status functions sit between <pure> markers and touch no DOM.
const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const pure = page.split('//<pure>')[1].split('//</pure>')[0];
const { prep, agentAt, mainAt, span, cratesAt, filesIn, callsMade } = new Function(pure + 'return{prep,agentAt,mainAt,span,cratesAt,filesIn,callsMade}')();
const T = Date.parse('2026-06-01T12:00:00Z');
const iso = (min) => new Date(T + min * 60000).toISOString();
const at = (min) => T + min * 60000;

const D = prep({
  generatedAt: iso(60), lastActivity: iso(50), quietAfterMs: 300000, deliverables: [],
  orchestrator: { status: 'idle', calls: [{ at: iso(9), tool: 'mcp__a_b__run_it', target: null }], turns: [{ startedAt: iso(0), endedAt: iso(10) }, { startedAt: iso(40), endedAt: iso(50) }] },
  agents: [{ id: 'a', status: 'completed', calls: [{ at: iso(12), tool: 'Read', target: 'x' }, { at: iso(31), tool: 'Read', target: 'y' }],
    runs: [{ startedAt: iso(11), endedAt: iso(20), status: 'stopped' }, { startedAt: iso(30), endedAt: iso(38), status: 'completed' }] }],
});

test('the main session in the past is running only inside a turn', () => {
  const seen = [5, 11, 45, 55].map((m) => mainAt(D.main, at(m), false).status);
  assert.deepEqual(seen, ['running', 'idle', 'running', 'idle']);
  assert.equal(mainAt(D.main, at(60), true).status, 'idle');
  assert.equal(D.main.calls[0][1], 'run_it');
});

test('an agent in the past shows the run it was in', () => {
  const seen = [5, 13, 18, 25, 32, 39].map((m) => agentAt(D.agents[0], at(m), D.quiet, false)?.status);
  assert.deepEqual(seen, [undefined, 'running', 'quiet', 'stopped', 'running', 'completed']);
  assert.deepEqual(span(D, at(60)), [at(0), at(50)]);
});

test('one file changed by two agents is two crates but one file', () => {
  const crates = cratesAt([['src/One.txt', 'a'], ['src/one.txt', 'b'], ['lib/one.txt', 'a']]
    .map(([path, agentId]) => ({ path, agentId, role: 'r', changes: [at(1)] })), at(2));
  assert.deepEqual([crates.length, filesIn(crates)], [3, 2]);
});

test('tool calls of a resumed agent say how many runs they cover', () => {
  const seen = (m) => callsMade(agentAt(D.agents[0], at(m), D.quiet, false), at(m));
  assert.deepEqual([seen(13), seen(39)], ['1 tool call', '2 tool calls in 2 runs']);
});

const { rollup, tokensOf, markdown, target } = new Function(pure + 'return{rollup,tokensOf,markdown,target}')();

test('statistics add up over sessions, per role and per tool', () => {
  const row = (role, n, tools) => ({ role, models: ['m' + n], tools, agents: 1, runs: 1, activeMs: n, input: n, cacheWrite: n, cacheRead: n, output: n, costUsd: n, replies: 1, unpriced: 0, calls: 1, errors: 0, files: 1 });
  const [a, b] = rollup([{ rows: [row('x', 1, { Read: [1, 0] }), row('y', 5, {})] }, { rows: [row('x', 2, { Read: [2, 1], ['__proto__']: [1, 1] })] }]);
  assert.deepEqual([a.role, a.agents, a.costUsd, tokensOf(a), a.models, Object.entries(a.tools)], ['x', 2, 3, 12, ['m1', 'm2'], [['Read', [3, 1]], ['__proto__', [1, 1]]]]);
  assert.equal(b.costUsd, 5);
});

test('Markdown: blocks', () => {
  const src = '# Title\n\nOne\ntwo\n\n| a | b |\n|---|---|\n| `x\\|y` | 2 |\n\n1. first\n   - inner\n2. second\n\n```js\n# not a title\n```\n\n    code\n\n> said\n\n---';
  assert.deepEqual(markdown(src), [
    ['h1', {}, ['Title']], ['p', {}, ['One\ntwo']],
    ['div', { cls: 't' }, [['table', {}, [['thead', {}, [['tr', {}, [['th', {}, ['a']], ['th', {}, ['b']]]]]], ['tbody', {}, [['tr', {}, [['td', {}, [['code', {}, ['x|y']]]], ['td', {}, ['2']]]]]]]]]],
    ['ol', {}, [['li', {}, ['first', ['ul', {}, [['li', {}, ['inner']]]]]], ['li', {}, ['second']]]],
    ['pre', {}, [['code', {}, ['# not a title']]]], ['pre', {}, [['code', {}, ['code']]]],
    ['blockquote', {}, [['p', {}, ['said']]]], ['hr', {}, []],
  ]);
});

test('Markdown: a numbered list keeps its first number', () => assert.deepEqual(markdown('4. four'), [['ol', { start: 4 }, [['li', {}, ['four']]]]]));

test('Markdown: HTML stays text, and only known tags come out', () => {
  assert.deepEqual(markdown('<img src=x onerror=alert(1)> **b** _i_ a_b_c'), [['p', {}, ['<img src=x onerror=alert(1)> ', ['strong', {}, ['b']], ' ', ['em', {}, ['i']], ' a_b_c']]]);
  assert.deepEqual(markdown('[go](javascript:alert)'), [['p', {}, [['link', { to: 'javascript:alert' }, ['go']]]]]);
  assert.equal(target('docs/a.md', 'javascript:alert'), null);
});

test('Markdown: hostile input finishes quickly', () => {
  const start = performance.now();
  for (const s of ['# a' + ' '.repeat(50000) + 'x', '# ' + '#'.repeat(50000) + 'x', '>'.repeat(50000), '- '.repeat(20000), '['.repeat(50000), '*'.repeat(50000), '`'.repeat(19000) + 'x', '**a '.repeat(5000), '![a]('.repeat(3000), '- a\n\n'.repeat(20000), '|a'.repeat(5000) + '\n' + '|-'.repeat(5000) + '|', '- x\n' + '\n'.repeat(20000), '- a\n' + '\n'.repeat(80000) + '  b']) markdown(s);
  assert.ok(performance.now() - start < 3000, `took ${Math.round(performance.now() - start)} ms`);
});

test('relative links resolve inside the project only', () => {
  assert.deepEqual(['b.md', '../x/c.md#part', './d%20e.md', '../../up.md', '/abs.md', 'mailto:a@b', 'C:/x', '%zz', '#part'].map((l) => target('docs/a.md', l)),
    ['docs/b.md', 'x/c.md', 'docs/d e.md', null, null, null, null, null, null]);
});

test('Markdown: closing marks go, C# stays, and a year at the start of a line is not a list', () => {
  assert.deepEqual(markdown('## Learning C#\n# Title ##'), [['h2', {}, ['Learning C#']], ['h1', {}, ['Title']]]);
  assert.deepEqual(markdown('It began in\n1986. Then it grew.'), [['p', {}, ['It began in\n1986. Then it grew.']]]);
  assert.equal(markdown('Steps:\n1. one\n2. two')[1][2].length, 2);
});

test('run-folder file times do not stretch the shift', () => {
  const d = { ...D, deliverables: [{ agentId: null, changes: [at(-9000), at(9000)] }, { agentId: 'a', changes: [at(15)] }] };
  assert.deepEqual(span(d, at(60)), span(D, at(60)));
});

test('Markdown: a small file cannot ask for millions of table cells', () => {
  const out = markdown('|a'.repeat(2000) + '|\n' + '|-'.repeat(2000) + '|\n' + '|\n'.repeat(2000));
  assert.equal(out[0][0], 'pre');
});

// Just enough of a browser to run the page's whole script: it finds errors at load, not wrong drawings.
function element() {
  const own = { children: [], childNodes: [], dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, textContent: '', value: '', hidden: false, open: false, clientWidth: 0, clientHeight: 0,
    scrollTop: 0, scrollHeight: 0, max: '0', querySelectorAll: () => [], querySelector: () => null, closest: () => null, contains: () => false, getAttribute: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };
  return new Proxy(own, { get: (o, k) => (k in o || typeof k === 'symbol' ? o[k] : () => element()), set: (o, k, v) => { o[k] = v; return true; } });
}
for (const hash of ['', '#floor', '#statistics', '#projects', `#key=${'a'.repeat(64)}`]) {
  test(`the whole page script loads and asks for its data at "${hash.slice(0, 11)}"`, async () => {
    const script = /<script>([^]*)<\/script>/.exec(page)[1];
    const ids = new Map();
    const asked = [];
    const answers = {
      '/api/state': { session: 's', generatedAt: iso(60), lastActivity: iso(59), quietAfterMs: 300000, parseErrors: 0, sourceError: null, roles: [], agents: [], deliverables: [], orchestrator: { status: 'idle', model: null, calls: [], turns: [], lastActivity: iso(59) } },
      '/api/sessions': [{ id: 's', lastActivity: iso(59), agentCount: 0 }],
      '/api/stats': { sessions: [], pricesAsOf: '2026-01-01' },
      '/api/projects': { projects: [], stages: ['plan'], limits: null, busy: null, parent: 'C:\\x' },
    };
    const location = { hash };
    const stored = {};
    const env = {
      document: Object.assign(element(), { title: '', activeElement: null, documentElement: element(), createElement: element, createElementNS: element, createDocumentFragment: element,
        getElementById: (id) => { if (!page.includes(`id="${id}"`)) return null; if (!ids.has(id)) ids.set(id, element()); return ids.get(id); } }),
      location, history: { replaceState: (_, __, to) => { location.hash = to; } }, sessionStorage: { getItem: () => null, setItem: (k, v) => { stored[k] = v; }, removeItem() {} },
      matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, scrollTo() {}, devicePixelRatio: 1, getComputedStyle: () => ({ getPropertyValue: () => '' }), navigator: {}, getSelection: () => ({ isCollapsed: true, toString: () => '' }),
      setInterval() {}, setTimeout() {}, clearTimeout() {}, AbortSignal: { timeout() {} },
      fetch: async (url) => { asked.push(url); return { ok: true, status: 200, json: async () => structuredClone(answers[url]) }; },
    };
    new Function(...Object.keys(env), script)(...Object.values(env));
    await new Promise((resolve) => setImmediate(() => setImmediate(resolve)));
    for (const url of ['/api/state', '/api/sessions', '/api/projects']) assert.ok(asked.includes(url), `${url} was not asked for`);
    assert.equal(ids.get('floor-page').hidden, ['#statistics', '#projects'].includes(location.hash));
    if (hash.startsWith('#key=')) assert.deepEqual([location.hash, stored.key], ['#projects', 'a'.repeat(64)]);
  });
}
