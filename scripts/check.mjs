// Checks the content (docs/DATA.md). Exit 1 on an error; --strict: a planned result not written is one.
import { pathToFileURL } from 'node:url';
import { colours, findCycle, readData } from '../lib/graph.mjs';
import { nodeProblems, toolProblems } from '../lib/validate.mjs';

export async function check(root = 'data', { strict = false } = {}) {
  const { nodes, tools, plan } = await readData(root);
  const errors = [];
  const warnings = [];
  const planned = new Set(Object.values(plan).flat());
  const nodeIds = new Set(nodes.map((n) => n.id));
  const toolIds = new Set(tools.map((t) => t.id));

  const known = (id) => nodeIds.has(id) || planned.has(id);
  for (const { file, id, data, error } of [...tools, ...nodes]) {
    const problems = error ? [error] : file.startsWith('tools') ? toolProblems(data) : nodeProblems(data, { known, toolIds });
    if (!error && data?.id !== id) problems.unshift(`id "${data?.id}" is not the file name`);
    errors.push(...problems.map((p) => `${file}: ${p}`));
  }

  const usable = nodes.map((n) => n.data).filter((d) => Array.isArray(d?.uses));
  const cycle = findCycle(usable);
  if (cycle) errors.push(`cycle: ${cycle.join(' -> ')}`);
  else {
    const colour = colours(usable);
    for (const d of usable) {
      if (d.evidence === 'conditional' && !d.uses.some((u) => ['yellow', 'red'].includes(colour.get(u.node)))) {
        const waiting = d.uses.some((u) => !nodeIds.has(u.node) && planned.has(u.node));
        (waiting ? warnings : errors).push(`nodes/${d.id}.json: conditional, but no result it uses is unproved`);
      }
    }
  }
  for (const id of planned) if (!nodeIds.has(id)) (strict ? errors : warnings).push(`plan: "${id}" is not written yet`);
  return { errors, warnings, count: nodes.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { errors, warnings, count } = await check('data', { strict: process.argv.includes('--strict') });
  warnings.forEach((w) => console.log(`warning  ${w}`));
  errors.forEach((e) => console.log(`ERROR    ${e}`));
  console.log(`${count} results: ${errors.length} errors, ${warnings.length} warnings`);
  process.exitCode = errors.length ? 1 : 0;
}
