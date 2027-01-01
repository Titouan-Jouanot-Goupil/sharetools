import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { layers, loadGraph } from '../lib/graph.mjs';
import { positions } from '../lib/layout.mjs';
import { build } from '../scripts/build.mjs';
import { TEXTS } from '../site/texts.mjs';
import { dataFolder, node, use } from './helpers.mjs';

const out = await mkdtemp(path.join(tmpdir(), 'site-'));
await build('data', out, { contributions: true });
const { nodes, tools } = await loadGraph('data');
const files = (await readdir(out, { recursive: true })).map((f) => f.split(path.sep).join('/'));
const pages = Object.fromEntries(await Promise.all(files.filter((f) => f.endsWith('.html')).map(async (f) => [f, await readFile(path.join(out, f), 'utf8')])));
const ids = (html) => new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));

test('the pages exist, with every result and tool', () => {
  assert.deepEqual(Object.keys(pages).sort(), [
    ...['en', 'fr'].flatMap((l) => ['contribute', 'contributions', 'index', 'review', 'tools'].map((p) => `${l}/${p}.html`)), 'index.html',
  ]);
  for (const lang of ['fr', 'en']) {
    for (const n of nodes) {
      assert.ok(ids(pages[`${lang}/index.html`]).has(n.id));
      assert.ok(pages[`${lang}/index.html`].includes(`<a href="#${n.id}"><span class="mark`), `${n.id} is in the plain list`);
    }
    for (const t of tools) assert.ok(ids(pages[`${lang}/tools.html`]).has(t.id));
  }
});

test('map filters have localized reset buttons', () => {
  for (const [lang, label] of [['fr', TEXTS.fr.reset], ['en', TEXTS.en.reset]]) {
    const html = pages[`${lang}/index.html`];
    assert.match(html, new RegExp(`<button type="button" id="reset">${label}</button>`));
    assert.match(html, /id="search"/);
    assert.match(html, /id="area"/);
    assert.match(html, /id="tool"/);
  }
});

test('every page has a localized skip link to its main content', () => {
  for (const [page, html] of Object.entries(pages)) {
    assert.match(html, /<a class="skip-link" href="#main-content">[^<]+<\/a>/, page);
    assert.match(html, /<main id="main-content">/, page);
    if (page !== 'index.html') assert.ok(html.indexOf('class="skip-link"') < html.indexOf('<header'), page);
    if (page.startsWith('fr/')) assert.ok(html.includes('Aller au contenu principal'), page);
    if (page.startsWith('en/')) assert.ok(html.includes('Skip to main content'), page);
  }
});

test('every page names the licences, and contributors see theirs before they send', async () => {
  for (const [name, html] of Object.entries(pages)) if (name !== 'index.html') assert.match(html, /rel="license">[^<]*CC BY-SA 4\.0[^<]*MIT/, name);
  for (const lang of ['fr', 'en']) assert.match(pages[`${lang}/contribute.html`], /id="consent">[^<]*CC BY-SA 4\.0/);
  assert.equal(JSON.parse(await readFile(path.join(out, 'graph.json'), 'utf8')).licence, 'CC-BY-SA-4.0');
});

test('every internal link and asset leads somewhere, no asset comes from elsewhere', () => {
  for (const [page, html] of Object.entries(pages)) {
    assert.doesNotMatch(html, /<(?:script|img|link)[^>]+(?:src|href)="(?:https?:|\/)/);
    assert.doesNotMatch(html, /<script(?![^>]*(?:src=|application\/json))/, 'no inline script');
    for (const [, target] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (target.startsWith('https://')) continue;
      const [file, hash] = target.split('#');
      const full = file ? path.posix.join(path.posix.dirname(page), file) : page;
      assert.ok(files.includes(full), `${page}: ${target}`);
      if (hash?.startsWith('edit=')) assert.ok(nodes.some((n) => `edit=${n.id}` === hash));
      else if (hash) assert.ok(ids(pages[full]).has(hash), `${page}: ${target}`);
    }
  }
});

test('a card shows its links with their tools', () => {
  const card = pages['fr/index.html'].split('id="wallis-integrals"')[1].split('</article>')[0];
  assert.ok(card.includes('href="#integration-by-parts"') && card.includes('tools.html#recurrence-relation') && card.includes('href="#stirling-formula"'));
});

test('tools are sorted by number of uses', () => {
  const counts = [...pages['en/tools.html'].matchAll(/Used (once|(\d+) times)/g)].map((m) => Number(m[2] ?? 1));
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
  assert.equal(counts.reduce((a, b) => a + b), nodes.flatMap((n) => n.uses.flatMap((u) => u.tools)).length);
});

test('a verified contribution says who wrote it and when it was verified', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'site-'));
  await build(await dataFolder([node('one', { contribution: { by: 'Ada <b>', verified: '2026-12-22' } })]), dir);
  const html = await readFile(path.join(dir, 'fr/index.html'), 'utf8');
  assert.match(html, /class="banner ok">Contribution vérifiée · proposée par Ada &#60;b&#62; · vérifiée le 2026-12-22</);
});

test('both languages have the same interface texts', () => {
  const keys = (o) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v).map((x) => `${k}.${x}`) : [k]));
  assert.deepEqual(keys(TEXTS.fr), keys(TEXTS.en));
});

test('the positions respect the layers, never overlap and are stable', () => {
  const at = positions(nodes);
  assert.deepEqual(at, positions([...nodes].reverse()));
  assert.equal(new Set([...at.values()].map((p) => `${p.x},${p.y}`)).size, nodes.length);
  for (const n of nodes) for (const u of n.uses) assert.ok(at.get(u.node).y < at.get(n.id).y, `${u.node} above ${n.id}`);
  assert.equal(layers(nodes).size, nodes.length);
});

test('a site of 60 results and one of 1 build', async () => {
  const many = Array.from({ length: 60 }, (_, i) => node(`r${i}`, { uses: i < 3 ? [] : [use(`r${i % 3}`), use(`r${i - 1}`)].slice(0, i % 3 === (i - 1) ? 1 : 2) }));
  for (const list of [many, [node('one')]]) {
    const result = await build(await dataFolder(list), await mkdtemp(path.join(tmpdir(), 'site-')));
    assert.equal(result.results, list.length);
  }
});

test('punctuation stays with its formula', async () => {
  const { renderText } = await import('../lib/text.mjs');
  assert.match(renderText('So $x$. Then $y$ ; and $z$ or'), /class="keep">.*<\/span>\.<\/span> Then .*&nbsp;;<\/span> and /);
});

test('a card lists everything a result rests on, each after those it uses, and says when nothing comes before', async () => {
  const { readingList } = await import('../lib/graph.mjs');
  const { graphOf } = await import('../lib/graph.mjs');
  const graph = graphOf({ nodes, tools });
  for (const n of nodes) {
    const { list } = readingList(graph, n.id);
    const place = new Map(list.map((x, i) => [x.node.id, i]));
    assert.ok(!place.has(n.id));
    for (const x of list) for (const u of x.node.uses) assert.ok(place.get(u.node) < place.get(x.node.id), `${u.node} before ${x.node.id}`);
    for (const u of n.uses) assert.ok(place.has(u.node));
  }
  const all = readingList(graph, 'e-irrational').list.map((x) => x.node.id);
  assert.ok(all.includes('real-completeness') || all.length > 2);
  assert.equal(readingList(graph, 'real-completeness').list.length, 0);
  assert.ok(pages['en/index.html'].split('id="real-completeness"')[1].split('</article>')[0].includes(TEXTS.en.nothingBefore));
  assert.ok(pages['fr/index.html'].split('id="e-irrational"')[1].split('</article>')[0].includes('links reading'));
});

test('a yellow result names the conjectures it depends on, first', async () => {
  const { readingList, graphOf } = await import('../lib/graph.mjs');
  const graph = graphOf({ nodes, tools });
  const yellow = nodes.find((n) => graph.colour.get(n.id) === 'yellow');
  const { conjectures } = readingList(graph, yellow.id);
  assert.ok(conjectures.length > 0 && conjectures.every((c) => c.node.evidence === 'conjecture'));
  for (const lang of ['fr', 'en']) {
    const card = pages[`${lang}/index.html`].split(`id="${yellow.id}"`)[1].split('</article>')[0];
    assert.ok(card.indexOf(TEXTS[lang].conjecturesFirst(conjectures.length)) < card.indexOf('links reading'));
    assert.ok(card.includes(`href="#${conjectures[0].node.id}"`));
    assert.ok(card.includes('class="show-rests"'));
  }
  assert.equal(readingList(graph, 'pi-normal').conjectures.length, 0);
});

test('every result gives the LaTeX source of its statement, exactly', async () => {
  for (const lang of ['fr', 'en']) {
    const html = await readFile(path.join(out, lang, 'index.html'), 'utf8');
    const sources = [...html.matchAll(/data-latex="([^"]*)"/g)].map((m) => m[1].replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)));
    assert.deepEqual(sources.sort(), nodes.map((n) => n.statement[lang]).sort());
  }
});
