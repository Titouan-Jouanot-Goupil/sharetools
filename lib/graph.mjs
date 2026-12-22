// Loads data/ and works out what is never written there: colours, layers, cycles.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

async function readFolder(folder) {
  const items = [];
  for (const file of (await readdir(folder)).filter((f) => f.endsWith('.json')).sort()) {
    const name = path.join(path.basename(folder), file);
    try {
      items.push({ file: name, id: file.slice(0, -5), data: JSON.parse(await readFile(path.join(folder, file), 'utf8')) });
    } catch (e) {
      items.push({ file: name, id: file.slice(0, -5), error: e.message });
    }
  }
  return items;
}

/** The raw files, for the checks. */
export async function readData(root = 'data') {
  return {
    nodes: await readFolder(path.join(root, 'nodes')),
    tools: await readFolder(path.join(root, 'tools')),
    plan: JSON.parse(await readFile(path.join(root, 'plan.json'), 'utf8')),
  };
}

export async function loadGraph(root = 'data') {
  const { nodes, tools, plan } = await readData(root);
  const bad = [...nodes, ...tools].find((x) => x.error);
  if (bad) throw new Error(`${bad.file}: ${bad.error}`);
  return { nodes: nodes.map((x) => x.data), tools: tools.map((x) => x.data), plan };
}

/** The lookups the pages need: colours, results and tools by id, who uses what. */
export function graphOf({ nodes, tools }) {
  const graph = { nodes, tools, colour: colours(nodes), node: new Map(nodes.map((n) => [n.id, n])),
    tool: new Map(tools.map((t) => [t.id, t])), usedBy: new Map(nodes.map((n) => [n.id, []])) };
  for (const n of nodes) for (const use of n.uses) graph.usedBy.get(use.node)?.push({ from: n, use });
  return graph;
}

/** One cycle of `uses`, as a list of ids, or null. */
export function findCycle(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const state = new Map();
  const trail = [];
  const visit = (id) => {
    if (!byId.has(id) || state.get(id) === 'done') return null;
    if (state.get(id) === 'open') return [...trail.slice(trail.indexOf(id)), id];
    state.set(id, 'open');
    trail.push(id);
    for (const u of byId.get(id).uses ?? []) {
      const cycle = visit(u.node);
      if (cycle) return cycle;
    }
    trail.pop();
    state.set(id, 'done');
    return null;
  };
  for (const n of nodes) {
    const cycle = visit(n.id);
    if (cycle) return cycle;
  }
  return null;
}

/** Call `rule(node, valuesOfUsedNodes)` on every node, the used ones first (no cycle allowed). */
function fold(nodes, rule) {
  const cycle = findCycle(nodes);
  if (cycle) throw new Error(`cycle: ${cycle.join(' -> ')}`);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const values = new Map();
  const value = (id) => {
    if (!values.has(id)) {
      const node = byId.get(id);
      values.set(id, rule(node, node.uses.filter((u) => byId.has(u.node)).map((u) => value(u.node))));
    }
    return values.get(id);
  };
  nodes.forEach((n) => value(n.id));
  return values;
}

/** id -> white | green | yellow | red: the rules of docs/DATA.md, in order. */
export const colours = (nodes) => fold(nodes, (node, used) => {
  if (node.evidence === 'conjecture') return 'red';
  if (node.evidence === 'conditional' || used.includes('yellow') || used.includes('red')) return 'yellow';
  if (node.evidence === 'machine' || used.includes('green')) return 'green';
  return 'white';
});

/** id -> layer: 0 for the most basic results, always more than the results it uses. */
export const layers = (nodes) => fold(nodes, (_node, used) => (used.length ? Math.max(...used) + 1 : 0));

/**
 * Everything a result rests on, following `uses` all the way back: the earlier results, each after those it uses
 * (by layer, then id, so the order is stable), with its colour and the tools its own proof uses.
 * `conjectures`: the conjectures among them, only for a yellow result (they are what makes it yellow).
 */
export function readingList(graph, id) {
  const seen = new Set();
  const visit = (n) => n.uses.forEach((u) => { const m = graph.node.get(u.node); if (m && !seen.has(m.id)) { seen.add(m.id); visit(m); } });
  visit(graph.node.get(id));
  const layer = layers(graph.nodes);
  const list = [...seen].map((x) => graph.node.get(x))
    .sort((a, b) => layer.get(a.id) - layer.get(b.id) || a.id.localeCompare(b.id))
    .map((node) => ({ node, colour: graph.colour.get(node.id), tools: [...new Set(node.uses.flatMap((u) => u.tools))] }));
  const conjectures = graph.colour.get(id) === 'yellow' ? list.filter((x) => x.node.evidence === 'conjecture') : [];
  return { list, conjectures };
}
