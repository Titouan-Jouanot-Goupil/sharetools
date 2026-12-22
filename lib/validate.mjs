// The rules of docs/DATA.md for one file. Used by the checks, the server and the publisher.
import { formulaProblems, LANGS } from './text.mjs';

export const VALUES = {
  kind: ['axiom', 'definition', 'theorem', 'calculation', 'conjecture'],
  area: ['sequences', 'functions', 'series', 'integrals', 'beyond'],
  level: ['L1', 'L2', 'L3', 'research'],
  evidence: ['peer', 'machine', 'conditional', 'conjecture'],
};
export const NODE_FIELDS = ['id', 'kind', 'area', 'level', 'title', 'statement', 'proof_idea', 'evidence', 'sources', 'uses'];
const SOURCE_KINDS = ['article', 'book', 'encyclopedia', 'formal'];
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function bilingual(value, field, err, missing = err) {
  if (!isObject(value)) return err(`${field}: must have "fr" and "en"`);
  for (const key of Object.keys(value)) if (!LANGS.includes(key)) err(`${field}: unknown language "${key}"`);
  for (const lang of LANGS) {
    if (typeof value[lang] !== 'string' || !value[lang].trim()) missing(`${field}: "${lang}" is missing`);
    else for (const p of formulaProblems(value[lang])) err(`${field}.${lang}: ${p}`);
  }
}

function fields(data, required, optional, err) {
  for (const f of required) if (!(f in data)) err(`field "${f}" is missing`);
  for (const f of Object.keys(data)) if (![...required, ...optional].includes(f)) err(`unknown field "${f}"`);
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The problems of a tool, as messages. */
export function toolProblems(data) {
  const errors = [];
  const err = (m) => errors.push(m);
  if (!isObject(data)) return ['must be a JSON object'];
  if (!ID.test(data.id ?? '')) err('the id must be lowercase letters, digits and dashes');
  fields(data, ['id', 'name'], ['description'], err);
  bilingual(data.name, 'name', err);
  if ('description' in data) bilingual(data.description, 'description', err);
  return errors;
}

/** The problems of a result. `known(id)`: is this result written or planned? With `oneLanguage`,
 *  a text may lack its translation (a contribution, before a reviewer completes it). */
export function nodeProblems(data, { known, toolIds, oneLanguage = null }) {
  const errors = [];
  const err = (m) => errors.push(m);
  if (!isObject(data)) return ['must be a JSON object'];
  const missing = (m) => { if (!oneLanguage || m.includes(`"${oneLanguage}"`)) err(m); };
  if (!ID.test(data.id ?? '')) err('the id must be lowercase letters, digits and dashes');
  fields(data, NODE_FIELDS, ['contribution'], err);
  for (const [f, allowed] of Object.entries(VALUES)) {
    if (f in data && !allowed.includes(data[f])) err(`${f}: "${data[f]}" is not one of ${allowed.join(', ')}`);
  }
  for (const f of ['title', 'statement', 'proof_idea']) if (f in data) bilingual(data[f], f, err, missing);
  if (!Array.isArray(data.sources) || !data.sources.length) err('sources: at least one');
  else {
    for (const s of data.sources) {
      if (!isObject(s) || typeof s.title !== 'string' || !s.title.trim()) err('sources: a title is missing');
      if (!/^https:\/\/[^\s"<>]+$/.test(s?.url ?? '')) err(`sources: "${s?.url}" is not an https URL`);
      if (!SOURCE_KINDS.includes(s?.kind)) err(`sources: kind "${s?.kind}" is not one of ${SOURCE_KINDS.join(', ')}`);
    }
  }
  if ('contribution' in data) {
    const c = data.contribution;
    if (!isObject(c) || typeof c.by !== 'string' || !DATE.test(c.verified ?? '')) err('contribution: needs "by" and "verified" (a date)');
  }
  if (!Array.isArray(data.uses)) return [...errors, 'uses: must be a list'];
  for (const u of data.uses) {
    if (!isObject(u)) { err('uses: each link is an object'); continue; }
    if (u.node === data.id) err('uses: a result cannot rest on itself');
    if (!known(u.node)) err(`uses: "${u.node}" neither exists nor is planned`);
    if (!Array.isArray(u.tools) || !u.tools.length) err(`uses ${u.node}: at least one tool`);
    else for (const t of u.tools) if (!toolIds.has(t)) err(`uses ${u.node}: unknown tool "${t}"`);
    bilingual(u.how, `uses ${u.node}: how`, err, missing);
  }
  if (new Set(data.uses.map((u) => u?.node)).size !== data.uses.length) err('uses: the same result twice');
  return errors;
}
