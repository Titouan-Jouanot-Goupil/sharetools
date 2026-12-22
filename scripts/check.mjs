// Checks the content (docs/DATA.md). Exit 1 on an error; --strict: a planned result not written is one.
import { pathToFileURL } from 'node:url';
import { colours, findCycle, readData } from '../lib/graph.mjs';
import { formulaProblems, LANGS } from '../lib/text.mjs';

const VALUES = {
  kind: ['axiom', 'definition', 'theorem', 'calculation', 'conjecture'],
  area: ['sequences', 'functions', 'series', 'integrals', 'beyond'],
  level: ['L1', 'L2', 'L3', 'research'],
  evidence: ['peer', 'machine', 'conditional', 'conjecture'],
};
const NODE_FIELDS = ['id', 'kind', 'area', 'level', 'title', 'statement', 'proof_idea', 'evidence', 'sources', 'uses'];
const SOURCE_KINDS = ['article', 'book', 'encyclopedia', 'formal'];
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function bilingual(value, field, err) {
  if (!isObject(value)) return err(`${field}: must have "fr" and "en"`);
  for (const key of Object.keys(value)) if (!LANGS.includes(key)) err(`${field}: unknown language "${key}"`);
  for (const lang of LANGS) {
    if (typeof value[lang] !== 'string' || !value[lang].trim()) err(`${field}: "${lang}" is missing`);
    else for (const p of formulaProblems(value[lang])) err(`${field}.${lang}: ${p}`);
  }
}

function fields(data, required, optional, err) {
  for (const f of required) if (!(f in data)) err(`field "${f}" is missing`);
  for (const f of Object.keys(data)) if (![...required, ...optional].includes(f)) err(`unknown field "${f}"`);
}

export async function check(root = 'data', { strict = false } = {}) {
  const { nodes, tools, plan } = await readData(root);
  const errors = [];
  const warnings = [];
  const planned = new Set(Object.values(plan).flat());
  const nodeIds = new Set(nodes.map((n) => n.id));
  const toolIds = new Set(tools.map((t) => t.id));

  for (const { file, id, data, error } of [...tools, ...nodes]) {
    const err = (message) => errors.push(`${file}: ${message}`);
    if (error || !isObject(data)) { err(error ?? 'must be a JSON object'); continue; }
    if (data.id !== id) err(`id "${data.id}" is not the file name`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) err('the file name must be lowercase letters, digits and dashes');
    if (file.startsWith('tools')) {
      fields(data, ['id', 'name'], ['description'], err);
      bilingual(data.name, 'name', err);
      if ('description' in data) bilingual(data.description, 'description', err);
      continue;
    }
    fields(data, NODE_FIELDS, [], err);
    for (const [f, allowed] of Object.entries(VALUES)) {
      if (f in data && !allowed.includes(data[f])) err(`${f}: "${data[f]}" is not one of ${allowed.join(', ')}`);
    }
    for (const f of ['title', 'statement', 'proof_idea']) if (f in data) bilingual(data[f], f, err);
    if (!Array.isArray(data.sources) || !data.sources.length) err('sources: at least one');
    else {
      for (const s of data.sources) {
        if (!isObject(s) || !s.title) err('sources: a title is missing');
        if (!/^https:\/\/[^\s]+$/.test(s?.url ?? '')) err(`sources: "${s?.url}" is not an https URL`);
        if (!SOURCE_KINDS.includes(s?.kind)) err(`sources: kind "${s?.kind}" is not one of ${SOURCE_KINDS.join(', ')}`);
      }
    }
    if (!Array.isArray(data.uses)) { err('uses: must be a list'); continue; }
    for (const u of data.uses) {
      if (!nodeIds.has(u.node) && !planned.has(u.node)) err(`uses: "${u.node}" neither exists nor is planned`);
      if (!Array.isArray(u.tools) || !u.tools.length) err(`uses ${u.node}: at least one tool`);
      else for (const t of u.tools) if (!toolIds.has(t)) err(`uses ${u.node}: unknown tool "${t}"`);
      bilingual(u.how, `uses ${u.node}: how`, err);
    }
    if (new Set(data.uses.map((u) => u.node)).size !== data.uses.length) err('uses: the same result twice');
  }

  const usable = nodes.map((n) => n.data).filter((d) => isObject(d) && Array.isArray(d.uses));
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
