// The reviewed papers on each result (PAPERS=true): journal articles of zbMATH Open, looked up once
// a week. They are shown as further reading. They never change a statement, a proof or a colour:
// a program cannot tell what a paper proves.
import { readFile, rename, writeFile } from 'node:fs/promises';

const API = 'https://api.zbmath.org/v1/document/_search';
export const WEEK = 7 * 86_400_000;
const YEARS = 10;
const KEPT = 5;
const SUBJECTS = /^(11|26|28|30|33|40|97)/;            // number theory, real and complex analysis, measure, special functions, series, teaching
const HIDDEN = 'contents unavailable due to conflicting licenses';      // zbMATH Open's words for what it may not share

/** The words to look for in the titles of papers; null when the title is a formula. */
export function phrase(node) {
  const words = node.title.en.replace(/\([^)]*\)/g, ' ').replace(/["\\&|!*]/g, ' ').replace(/\s+/g, ' ').trim();
  return words.includes('$') || !words ? null : words;
}

const query = (words, year) => `${API}?${new URLSearchParams({ search_string: `ti:"${words}" & dt:j & py:${year - YEARS}-${year}`, page: '0', results_per_page: '50' })}`;

/** The newest articles of an answer whose main subject is the map's (the same words mean other things in statistics
 *  or algebra), with only what the page shows. */
export function readAnswer(answer) {
  const text = (x) => (typeof x === 'string' && x && !x.includes(HIDDEN) ? x.slice(0, 400) : '');
  return (Array.isArray(answer?.result) ? answer.result : [])
    .filter((d) => d?.document_type?.code === 'j' && SUBJECTS.test(d.msc?.[0]?.code ?? '') && /^https:\/\/zbmath\.org\/\d+$/.test(d.zbmath_url ?? '') && text(d.title?.title))
    .map((d) => ({ title: text(d.title.title), authors: (d.contributors?.authors ?? []).map((a) => text(a?.name)).filter(Boolean).slice(0, 6),
      where: text(d.source?.source), year: Number(d.year) || 0, url: d.zbmath_url }))
    .sort((a, b) => b.year - a.year || (a.url < b.url ? 1 : -1)).slice(0, KEPT);
}

async function ask(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'ShareTools', accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (r.status === 404) return { result: [] };                          // its answer when nothing matches
  if (!r.ok) throw new Error(`zbMATH Open answered ${r.status}`);
  return r.json();
}

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

export function createPapers({ file, nodes, fetchJson = ask, pause = 2000, now = () => new Date(), log = console.log }) {
  const read = async () => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; } };

  /** Looks every result up. One that fails keeps what it had; if all fail, nothing is written. */
  async function update() {
    const before = (await read())?.results ?? {};
    const results = {};
    let [asked, failed, why] = [0, 0, ''];
    for (const node of await nodes()) {
      const words = phrase(node);
      if (!words) continue;
      if (asked) await sleep(pause);
      asked += 1;
      let found = before[node.id] ?? [];
      try { found = readAnswer(await fetchJson(query(words, now().getUTCFullYear()))); } catch (e) { failed += 1; why = e.message; }
      if (found.length) results[node.id] = found;
    }
    if (asked && failed === asked) throw new Error(`no answer: ${why}`);
    await writeFile(`${file}.new`, JSON.stringify({ updated: now().toISOString(), source: 'https://zbmath.org/', licence: 'CC-BY-SA-4.0', results }));
    await rename(`${file}.new`, file);
    log(`papers: ${Object.keys(results).length} of ${asked} results have some${failed ? `, ${failed} not answered (${why})` : ''}`);
  }

  const due = async () => !(now() - new Date((await read())?.updated ?? 0) < WEEK);
  return { read, update, due };
}
