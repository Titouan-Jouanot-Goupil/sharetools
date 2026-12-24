import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { authorName, fingerprint, openStore, slug } from '../lib/contributions.mjs';
import { build } from '../scripts/build.mjs';
import { hash } from '../server/auth.mjs';
import { createPublisher } from '../server/publisher.mjs';
import { createPapers, phrase, readAnswer, WEEK } from '../server/papers.mjs';
import { createApp } from '../server/server.mjs';

const TOKEN = 'a-reviewer-token-of-enough-length';
const temp = () => mkdtemp(path.join(tmpdir(), 'server-'));
const both = (t) => ({ fr: `${t} (fr)`, en: t });
const good = (over = {}) => ({
  node: {
    title: { en: 'Limit of $\\frac{\\sin x}{x}$ at zero' }, kind: 'calculation', area: 'functions', level: 'L1', evidence: 'peer',
    statement: { en: '$\\frac{\\sin x}{x}\\to1$ as $x\\to0$.' }, proof_idea: { en: 'Squeeze it between $\\cos x$ and $1$.' },
    sources: [{ title: 'Squeeze theorem', url: 'https://en.wikipedia.org/wiki/Squeeze_theorem', kind: 'encyclopedia' }],
    uses: [{ node: 'squeeze-theorem', tools: ['bounding'], how: { en: 'Both bounds tend to 1.' } }], ...over,
  },
  tools: [], lang: 'en', author: 'Ada', consent: true,
});
const complete = (over = {}) => {
  const c = good(over);
  return { ...c, node: { ...c.node, id: 'sinc-limit', title: both('Sinc limit'), statement: both('$x=1$'), proof_idea: both('Squeeze.'), uses: [{ ...c.node.uses[0], how: both('Bounds.') }], ...over } };
};

async function start(t, options = {}) {
  const dir = await temp();
  const site = path.join(dir, 'site');
  await build('data', site, { contributions: true });
  const reviewersFile = path.join(dir, 'reviewers');
  await writeFile(reviewersFile, `prof ${hash(TOKEN)}\n`);
  const store = openStore(path.join(dir, 'c.db'));
  const server = createApp({ store, siteDir: site, basePath: '/maths', reviewersFile, trustProxy: true, ...options });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const root = `http://127.0.0.1:${server.address().port}/maths`;
  let visitor = 0;
  const call = async (method, url, body, headers = {}) => {
    visitor += 1;
    const r = await fetch(root + url, { method, redirect: 'manual', body: body && JSON.stringify(body),
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), 'x-forwarded-for': `1.1.1.${visitor}`, ...headers } });
    const text = await r.text();
    return { status: r.status, headers: r.headers, text, json: text.startsWith('{') ? JSON.parse(text) : null };
  };
  t.after(() => { server.close(); server.closeAllConnections(); store.close(); });
  return { call, store, dir, auth: { authorization: `Bearer ${TOKEN}` } };
}

test('the server gives the site under its path, and nothing else', async (t) => {
  const s = await start(t);
  assert.equal((await s.call('GET', '/fr/index.html')).status, 200);
  assert.equal((await s.call('GET', '/fr')).headers.get('location'), '/maths/fr/');
  assert.match((await s.call('GET', '/')).headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await s.call('GET', '/graph.json')).headers.get('access-control-allow-origin'), '*');
  for (const bad of ['/..%2f..%2fpackage.json', '/%2e%2e/c.db', '/fr/nothing', '/%zz']) assert.ok([400, 404].includes((await s.call('GET', bad)).status), bad);
  assert.equal((await s.call('DELETE', '/fr/index.html')).status, 405);
});

test('a contribution in one language waits for its review, with its banner', async (t) => {
  const s = await start(t);
  const sent = await s.call('POST', '/api/contributions', good());
  assert.equal(sent.status, 200, sent.text);
  const { items } = (await s.call('GET', '/api/contributions?lang=fr')).json;
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].status, items[0].author, items[0].node], ['pending', 'Ada', 'limit-of-at-zero']);
  assert.match(items[0].html, /index\.html#squeeze-theorem/);
  assert.equal((await s.call('GET', '/graph.json')).text.includes('limit-of-at-zero'), false, 'not in the map');
});

test('what a visitor sends is checked and escaped', async (t) => {
  const s = await start(t);
  const refuse = async (body, pattern) => { const r = await s.call('POST', '/api/contributions', body); assert.equal(r.status, 422, r.text); assert.match(r.text, pattern); };
  await refuse({ ...good(), consent: false }, /licence/);
  await refuse(good({ sources: [{ title: 'x', url: 'javascript:alert(1)', kind: 'article' }] }), /https URL/);
  await refuse(good({ uses: [{ node: 'ghost', tools: ['bounding'], how: { en: 'x' } }] }), /neither exists/);
  await refuse(good({ statement: { en: '$\\href{javascript:alert(1)}{x}$' } }), /formula/);
  await refuse(good({ statement: { fr: 'Seulement en français' } }), /\\"en\\" is missing/);
  await refuse(good({ id: 'squeeze-theorem' }), /exists already/);
  const html = '<img src=x onerror=alert(1)>';
  await s.call('POST', '/api/contributions', { ...good({ title: { en: html }, id: 'xss' }), author: `${html}@everyone` });
  const [item] = (await s.call('GET', '/api/contributions?lang=en')).json.items;
  assert.ok(!item.html.includes('<img') && !item.title.includes('<img') && !item.author.includes('<') && !item.author.includes('@'));
  assert.equal((await s.call('POST', '/api/contributions', good(), { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await s.call('POST', '/api/contributions', { x: 'y'.repeat(70_000) })).status, 413);
});

test('one address cannot flood the reviewers', async (t) => {
  const s = await start(t);
  const from = { 'x-forwarded-for': '9.9.9.9, 2.2.2.2' };
  for (let i = 0; i < 10; i += 1) await s.call('POST', '/api/contributions', good(), from);
  assert.equal((await s.call('POST', '/api/contributions', good(), from)).status, 429);
  assert.equal((await s.call('POST', '/api/contributions', good(), { 'x-forwarded-for': '9.9.9.9, 3.3.3.3' })).status, 200, 'the address is the one nginx saw');
});

test('only a reviewer verifies, and only complete texts', async (t) => {
  const s = await start(t);
  const { id } = (await s.call('POST', '/api/contributions', good())).json;
  assert.equal((await s.call('GET', '/api/review')).status, 401);
  assert.equal((await s.call('POST', `/api/review/${id}`, { action: 'verify', ...complete() }, { authorization: 'Bearer wrong-token-wrong-token-wrong' })).status, 401);
  assert.equal((await s.call('GET', '/api/review', null, s.auth)).json.reviewer, 'prof');
  assert.match((await s.call('POST', `/api/review/${id}`, { action: 'verify', ...good() }, s.auth)).text, /\\"fr\\" is missing/);
  assert.deepEqual((await s.call('POST', `/api/review/${id}`, { action: 'verify', ...complete() }, s.auth)).json, { ok: true });
  assert.equal((await s.call('POST', `/api/review/${id}`, { action: 'verify', ...complete() }, s.auth)).status, 409);
  const other = (await s.call('POST', '/api/contributions', good())).json.id;
  await s.call('POST', `/api/review/${other}`, { action: 'refuse', note: 'no' }, s.auth);
  assert.deepEqual((await s.call('GET', '/api/contributions')).json.items.map((c) => c.status), ['verified']);
});

test('contributions can be hidden until they are verified', async (t) => {
  const s = await start(t, { showPending: false });
  await s.call('POST', '/api/contributions', good());
  const answer = (await s.call('GET', '/api/contributions')).json;
  assert.deepEqual([answer.items.length, answer.waiting], [0, 1]);
});

async function remote() {
  const dir = await temp();
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } }).trim();
  const first = path.join(dir, 'first');
  await cp('data', path.join(first, 'data'), { recursive: true });
  git(first, 'init', '-q', '-b', 'main');
  git(first, 'add', '.');
  git(first, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'first');
  git(dir, 'clone', '-q', '--bare', first, 'remote.git');
  const store = openStore(path.join(dir, 'c.db'));
  const publisher = createPublisher({ store, repoUrl: path.join(dir, 'remote.git'), workDir: path.join(dir, 'work'), siteDir: path.join(dir, 'site'), log: () => {} });
  return { dir, git, store, publisher, bare: path.join(dir, 'remote.git') };
}
const queue = (store, payload, base = null) => {
  const id = store.add({ payload: { node: payload.node, tools: payload.tools }, base, author: 'Ada', lang: 'en' });
  store.verify(id, { node: payload.node, tools: payload.tools }, 'prof');
  return id;
};
const hasGit = await access('/usr/bin/git').then(() => true, () => false);

test('a verified contribution is committed, pushed and on the site', { skip: !hasGit && 'no git here' }, async () => {
  const r = await remote();
  const payload = complete({ uses: [{ node: 'squeeze-theorem', tools: ['new-trick'], how: both('Bounds.') }] });
  payload.tools = [{ id: 'new-trick', name: both('New trick') }];
  const id = queue(r.store, payload);
  assert.equal(await r.publisher.step(), 1);
  const saved = JSON.parse(r.git(r.bare, 'show', 'main:data/nodes/sinc-limit.json'));
  assert.equal(saved.contribution.by, 'Ada');
  assert.match(r.git(r.bare, 'log', '-1', '--format=%B', 'main'), /^Add sinc-limit \(contribution \d+\)\n\nBy: Ada\nVerified by: prof$/);
  assert.ok(r.git(r.bare, 'ls-tree', '--name-only', 'main', 'data/tools/').includes('new-trick.json'));
  assert.equal(r.store.get(id).status, 'published');
  assert.match(await readFile(path.join(r.dir, 'site/current/fr/index.html'), 'utf8'), /id="sinc-limit"[\s\S]*Contribution vérifiée/);
  assert.equal(await r.publisher.step(), 0, 'nothing twice');
  r.store.close();
});

test('a conflict goes back to the reviewers and does not stop the others', { skip: !hasGit && 'no git here' }, async () => {
  const r = await remote();
  const bad = queue(r.store, complete({ id: 'squeeze-theorem' }), 'an-old-version');
  const fine = queue(r.store, complete());
  assert.equal(await r.publisher.step(), 1);
  assert.equal(r.store.get(bad).status, 'pending');
  assert.match(r.store.get(bad).error, /changed in the repository/);
  assert.equal(r.store.get(fine).status, 'published');
  r.store.close();
});

test('a push that fails is tried again, and a change made by hand in the repository is kept', { skip: !hasGit && 'no git here' }, async () => {
  const r = await remote();
  await r.publisher.step();
  const id = queue(r.store, complete());
  await writeFile(path.join(r.bare, 'hooks/pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  await assert.rejects(r.publisher.step());
  assert.equal(r.store.get(id).status, 'verified');
  await writeFile(path.join(r.bare, 'hooks/pre-receive'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const hand = path.join(r.dir, 'hand');
  r.git(r.dir, 'clone', '-q', r.bare, hand);
  await writeFile(path.join(hand, 'NOTE'), 'by hand');
  r.git(hand, 'add', '.');
  r.git(hand, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'by hand');
  r.git(hand, 'push', '-q', 'origin', 'main');
  assert.equal(await r.publisher.step(), 1);
  assert.deepEqual(r.git(r.bare, 'log', '--format=%s', 'main').split('\n').length, 3);
  assert.ok(r.git(r.bare, 'ls-tree', '--name-only', 'main').includes('NOTE'));
  r.store.close();
});

test('names and ids are made safe', () => {
  assert.equal(slug('Théorème de Cesàro : $\\frac1n$ !'), 'theoreme-de-cesaro');
  assert.equal(authorName('  Ada\nLovelace <x@y> '), 'Ada Lovelace xy');
});

const withdraw = (s, id, reason = 'wrong proof', headers = s.auth) => s.call('POST', `/api/review/${id}`, { action: 'withdraw', reason }, headers);

test('only a reviewer withdraws, with a reason, and not what other results rest on', async (t) => {
  const s = await start(t);
  const id = s.store.add({ payload: complete(), base: null, author: 'Ada', lang: 'en' });
  s.store.verify(id, complete(), 'prof');
  assert.equal((await withdraw(s, id)).status, 409, 'not published yet');
  s.store.published(id, 'abc');
  assert.equal((await withdraw(s, id, 'x', {})).status, 401);
  assert.equal((await withdraw(s, id, 'x', { authorization: 'Bearer wrong-token-wrong-token-wrong' })).status, 401);
  assert.equal(s.store.get(id).status, 'published');
  assert.equal((await withdraw(s, id, '  ')).status, 422);
  const used = s.store.add({ payload: complete({ id: 'squeeze-theorem' }), base: 'x', author: 'Bob', lang: 'en' });
  s.store.verify(used, complete({ id: 'squeeze-theorem' }), 'prof');
  s.store.published(used, 'def');
  const refused = await withdraw(s, used);
  assert.equal(refused.status, 200, 'a change has its earlier version to go back to');
  assert.equal(s.store.get(used).status, 'withdrawing');
  assert.deepEqual((await withdraw(s, id)).json, { ok: true });
  const listed = (await s.call('GET', '/api/contributions')).json.items.find((c) => c.id === id);
  assert.equal(listed.status, 'withdrawing');
  assert.equal(listed.withdrawn_reason, 'wrong proof');
  assert.equal((await s.call('GET', '/api/review', null, s.auth)).json.published.length, 2);
});

test('a withdrawn result is removed, a changed one goes back, and what rests on it stops it', { skip: !hasGit && 'no git here' }, async (t) => {
  const r = await remote();
  const fresh = queue(r.store, complete());
  const above = queue(r.store, complete({ id: 'above', uses: [{ node: 'sinc-limit', tools: ['bounding'], how: both('Uses it.') }] }));
  const before = JSON.parse(r.git(r.bare, 'show', 'main:data/nodes/squeeze-theorem.json'));
  await r.publisher.step();
  const edited = queue(r.store, { ...complete({ id: 'squeeze-theorem' }), node: { ...before, statement: both('Changed.') } }, fingerprint(before));
  await r.publisher.step();
  assert.equal(JSON.parse(r.git(r.bare, 'show', 'main:data/nodes/squeeze-theorem.json')).statement.en, 'Changed.');

  assert.equal(r.store.withdraw(fresh, 'prof', 'wrong licence'), true);
  await r.publisher.step();
  assert.equal(r.store.get(fresh).status, 'published', 'refused: "above" rests on it');
  assert.match(r.store.get(fresh).error, /rest on it: above/);

  r.store.withdraw(above, 'prof', 'wrong proof');
  r.store.withdraw(fresh, 'prof', 'wrong licence');
  r.store.withdraw(edited, 'prof', 'wrong statement');
  assert.equal(await r.publisher.step(), 3);
  assert.equal(r.git(r.bare, 'ls-tree', '--name-only', 'main', 'data/nodes/').includes('sinc-limit.json'), false);
  assert.equal(r.git(r.bare, 'ls-tree', '--name-only', 'main', 'data/nodes/').includes('above.json'), false);
  assert.deepEqual(JSON.parse(r.git(r.bare, 'show', 'main:data/nodes/squeeze-theorem.json')), before);
  assert.match(r.git(r.bare, 'log', '-1', '--format=%B', 'main'), /^Withdraw /);
  const row = r.store.get(fresh);
  assert.deepEqual([row.status, row.withdrawn_reason, row.withdrawn_by, typeof row.withdrawn_at, row.payload.node.id], ['withdrawn', 'wrong licence', 'prof', 'string', 'sinc-limit']);
  assert.doesNotMatch(await readFile(path.join(r.dir, 'site/current/fr/index.html'), 'utf8'), /id="sinc-limit"/);
  r.store.close();
});

test('a database made before withdrawals is widened without losing a row', async () => {
  const file = path.join(await temp(), 'old.db');
  const { DatabaseSync } = await import('node:sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE contributions (id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'published', 'refused')), node_id TEXT NOT NULL, payload TEXT NOT NULL, base TEXT, author TEXT NOT NULL,
    lang TEXT NOT NULL, created_at TEXT NOT NULL, reviewer TEXT, reviewed_at TEXT, note TEXT, commit_id TEXT, error TEXT) STRICT;
    INSERT INTO contributions (status, node_id, payload, author, lang, created_at) VALUES ('published', 'n', '{"node":{}}', 'Ada', 'en', 'now')`);
  old.close();
  const store = openStore(file);
  assert.equal(store.get(1).status, 'published');
  assert.equal(store.withdraw(1, 'prof', 'why'), true);
  store.close();
});

test('without contributions there are only pages', async (t) => {
  const s = await start(t, { store: null });
  assert.equal((await s.call('GET', '/fr/index.html')).status, 200);
  assert.equal((await s.call('GET', '/health')).status, 200);
  for (const [method, url, body] of [['GET', '/api/contributions'], ['GET', '/api/review'], ['GET', '/papers.json']]) assert.equal((await s.call(method, url, body)).status, 404, url);
  assert.equal((await s.call('POST', '/api/contributions', good())).status, 405);
  const site = path.join(s.dir, 'plain');
  await build('data', site);
  const pages = (await readFile(path.join(site, 'en/index.html'), 'utf8')) + await readFile(path.join(site, 'en/tools.html'), 'utf8');
  assert.doesNotMatch(pages, /contribut(e|ions)\.html|papers/);
  for (const gone of ['fr/contribute.html', 'fr/contributions.html', 'fr/review.html', 'assets/review.js', 'assets/papers.js']) await assert.rejects(access(path.join(site, gone)), gone);
});

const paper = (id, year, over = {}) => ({ document_type: { code: 'j' }, msc: [{ code: '26A24' }], zbmath_url: `https://zbmath.org/${id}`, title: { title: `Paper ${id}` }, year: String(year),
  contributors: { authors: [{ name: 'Noether, E.' }] }, source: { source: `J. ${year}` }, ...over });

test('reviewed papers: only journal articles, the newest first, nothing unsafe', () => {
  const kept = readAnswer({ result: [paper(1, 2020), paper(2, 2025), paper(3, 2024, { document_type: { code: 'a' } }), paper(4, 2024, { zbmath_url: 'javascript:alert(1)' }), paper(6, 2026, { msc: [{ code: '62L10' }] }),
    paper(5, 2023, { title: { title: 'zbMATH Open Web Interface contents unavailable due to conflicting licenses.' } })] });
  assert.deepEqual(kept.map((p) => p.title), ['Paper 2', 'Paper 1']);
  assert.deepEqual(kept[0], { title: 'Paper 2', authors: ['Noether, E.'], where: 'J. 2025', year: 2025, url: 'https://zbmath.org/2' });
  assert.deepEqual(readAnswer(null), []);
  assert.equal(phrase({ title: { en: 'Cauchy criterion (completeness of R)' } }), 'Cauchy criterion');
  assert.equal(phrase({ title: { en: '$e$ is irrational' } }), null);
});

test('papers are looked up once a week, and a silent service loses nothing', async (t) => {
  const file = path.join(await temp(), 'papers.json');
  let time = new Date('2026-12-24T12:00:00Z');
  let answer = () => ({ result: [paper(9, 2026)] });
  const nodes = async () => [{ id: 'a', title: { en: 'Rolle' } }, { id: 'b', title: { en: '$x$' } }, { id: 'c', title: { en: 'Taylor' } }];
  const papers = createPapers({ file, nodes, pause: 0, now: () => time, log: () => {}, fetchJson: async (url) => answer(url) });
  assert.equal(await papers.due(), true);
  await papers.update();
  assert.deepEqual(Object.keys((await papers.read()).results), ['a', 'c']);
  assert.equal(await papers.due(), false);
  time = new Date(+time + WEEK);
  assert.equal(await papers.due(), true);
  answer = () => { throw new Error('down'); };
  await assert.rejects(papers.update(), /down/);
  assert.equal((await papers.read()).results.a.length, 1);
  answer = (url) => { if (url.includes('Rolle')) throw new Error('down'); return { result: [] }; };
  await papers.update();
  assert.deepEqual(Object.keys((await papers.read()).results), ['a']);

  const s = await start(t, { store: null, papers: papers.read });
  const got = await s.call('GET', '/papers.json');
  assert.equal(got.json.results.a[0].url, 'https://zbmath.org/9');
  const site = path.join(s.dir, 'with');
  await build('data', site, { papers: true });
  assert.match(await readFile(path.join(site, 'en/index.html'), 'utf8'), /class="papers" data-id="rolle-theorem" hidden/);
  await access(path.join(site, 'assets/papers.js'));
});
