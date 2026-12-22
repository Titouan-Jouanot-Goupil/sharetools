import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const both = (text) => ({ fr: text, en: text });
export const node = (id, over = {}) => ({
  id, kind: 'theorem', area: 'series', level: 'L1', title: both(id), statement: both('$x=1$'), proof_idea: both('Idea.'),
  evidence: 'peer', sources: [{ title: 'S', url: 'https://example.com/', kind: 'book' }], uses: [], ...over,
});
export const use = (id, tools = ['trick']) => ({ node: id, tools, how: both('So.') });

/** A temporary data folder. */
export async function dataFolder(nodes, { tools = [{ id: 'trick', name: both('Trick') }], plan = {} } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'sharetools-'));
  await mkdir(path.join(root, 'nodes'));
  await mkdir(path.join(root, 'tools'));
  for (const n of nodes) await writeFile(path.join(root, 'nodes', `${n.id}.json`), JSON.stringify(n));
  for (const t of tools) await writeFile(path.join(root, 'tools', `${t.id}.json`), JSON.stringify(t));
  await writeFile(path.join(root, 'plan.json'), JSON.stringify(plan));
  return root;
}
