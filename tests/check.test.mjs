import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { colours, layers } from '../lib/graph.mjs';
import { check } from '../scripts/check.mjs';
import { both, dataFolder, node, use } from './helpers.mjs';

const { sources: [source] } = node('x');
const without = (field) => { const n = node('a'); delete n[field]; return n; };
const BAD = {
  'a missing field': [[without('level')], /"level" is missing/],
  'an unknown field': [[node('a', { colour: 'red' })], /unknown field "colour"/],
  'a value outside its list': [[node('a', { kind: 'lemma' })], /kind: "lemma"/],
  'a missing language': [[node('a', { title: { fr: 'A' } })], /title: "en" is missing/],
  'a wrong formula': [[node('a', { statement: both('$\\frac{1$') })], /formula/],
  'a lone dollar': [[node('a', { statement: both('5 $ only') })], /no partner/],
  'an unknown tool': [[node('b'), node('a', { uses: [use('b', ['magic'])] })], /unknown tool "magic"/],
  'a link without a tool': [[node('b'), node('a', { uses: [use('b', [])] })], /at least one tool/],
  'an unknown used result': [[node('a', { uses: [use('ghost')] })], /"ghost" neither exists nor is planned/],
  'a cycle': [[node('a', { uses: [use('b')] }), node('b', { uses: [use('a')] })], /cycle: a -> b -> a/],
  'conditional on nothing unproved': [[node('b'), node('a', { evidence: 'conditional', uses: [use('b')] })], /conditional/],
  'a source without https': [[node('a', { sources: [{ ...source, url: 'http://example.com' }] })], /not an https URL/],
  'no source': [[node('a', { sources: [] })], /sources: at least one/],
};
for (const [name, [nodes, message]] of Object.entries(BAD)) {
  test(`check refuses ${name}`, async () => {
    const { errors } = await check(await dataFolder(nodes));
    assert.match(errors.join('\n'), message);
  });
}

test('check refuses broken JSON', async () => {
  const root = await dataFolder([node('a')]);
  await writeFile(path.join(root, 'nodes', 'b.json'), '{');
  assert.match((await check(root)).errors.join('\n'), /nodes\/b\.json/);
});

test('a planned result is a warning, an error with --strict', async () => {
  const root = await dataFolder([node('a', { uses: [use('later')] })], { plan: { series: ['a', 'later'] } });
  assert.equal((await check(root)).errors.length, 0);
  assert.equal((await check(root)).warnings.length, 1);
  assert.equal((await check(root, { strict: true })).errors.length, 1);
});

test('the content of the repository is right', async () => {
  assert.deepEqual((await check('data')).errors, []);
});

test('the four colours', () => {
  const c = colours([
    node('white'), node('red', { evidence: 'conjecture' }), node('green', { evidence: 'machine', uses: [use('white')] }),
    node('on-green', { uses: [use('green')] }), node('yellow', { evidence: 'conditional', uses: [use('red')] }),
    node('chain', { uses: [use('yellow'), use('green')] }), node('machine-on-red', { evidence: 'machine', uses: [use('red')] }),
  ]);
  assert.deepEqual(Object.fromEntries(c), {
    white: 'white', red: 'red', green: 'green', 'on-green': 'green', yellow: 'yellow', chain: 'yellow', 'machine-on-red': 'yellow',
  });
});

test('a result is on a later layer than those it uses', () => {
  const l = layers([node('c', { uses: [use('a'), use('b')] }), node('b', { uses: [use('a')] }), node('a')]);
  assert.deepEqual([l.get('a'), l.get('b'), l.get('c')], [0, 1, 2]);
});
