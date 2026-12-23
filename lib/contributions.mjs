// The contributions kept on the server, in SQLite, until a reviewer verifies them.
// pending -> verified -> published (its files are in the repository), or refused.
// published -> withdrawing -> withdrawn: a reviewer took it back; the row stays, with the reason.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { nodeProblems, toolProblems } from './validate.mjs';
import { findCycle } from './graph.mjs';
import { LANGS } from './text.mjs';

export const MAX_PENDING = 500;
export const clean = (s, max) => String(s ?? '').replace(/[\p{C}]+/gu, ' ').trim().slice(0, max);
export const now = () => new Date().toISOString();
/** What a result looked like when someone started to change it. */
export const fingerprint = (node) => createHash('sha256').update(JSON.stringify(node)).digest('hex').slice(0, 16);

export function slug(text) {
  return text.normalize('NFD').replace(/\$[^$]*\$/g, ' ').replace(/[^\p{ASCII}]/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

export function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS contributions (
      id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'published', 'refused', 'withdrawing', 'withdrawn')),
      node_id TEXT NOT NULL, payload TEXT NOT NULL, base TEXT, author TEXT NOT NULL, lang TEXT NOT NULL,
      created_at TEXT NOT NULL, reviewer TEXT, reviewed_at TEXT, note TEXT,
      commit_id TEXT, error TEXT, withdrawn_by TEXT, withdrawn_at TEXT, withdrawn_reason TEXT) STRICT;
    CREATE INDEX IF NOT EXISTS contributions_status ON contributions (status, id);`);
  migrate(db);
  const row = (r) => r && { ...r, payload: JSON.parse(r.payload) };
  return {
    close: () => db.close(),
    get: (id) => row(db.prepare('SELECT * FROM contributions WHERE id = ?').get(id)),
    list: (statuses, limit = 200) => db.prepare(
      `SELECT * FROM contributions WHERE status IN (${statuses.map(() => '?').join()}) ORDER BY id DESC LIMIT ?`,
    ).all(...statuses, limit).map(row),
    count: (status) => db.prepare('SELECT count(*) AS n FROM contributions WHERE status = ?').get(status).n,
    add: (c) => Number(db.prepare(`INSERT INTO contributions (node_id, payload, base, author, lang, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(c.payload.node.id, JSON.stringify(c.payload), c.base, c.author, c.lang, now()).lastInsertRowid),
    /** Verified with the reviewer's final text; false when it was no longer pending. */
    verify: (id, payload, reviewer) => db.prepare(`UPDATE contributions SET status = 'verified', node_id = ?, payload = ?,
      reviewer = ?, reviewed_at = ?, error = NULL WHERE id = ? AND status = 'pending'`)
      .run(payload.node.id, JSON.stringify(payload), reviewer, now(), id).changes === 1,
    refuse: (id, reviewer, note) => db.prepare(`UPDATE contributions SET status = 'refused', reviewer = ?, reviewed_at = ?,
      note = ? WHERE id = ? AND status IN ('pending', 'verified')`).run(reviewer, now(), clean(note, 500), id).changes === 1,
    /** Back to the reviewers, with the reason. */
    sendBack: (id, error) => db.prepare(`UPDATE contributions SET status = 'pending', error = ? WHERE id = ? AND status = 'verified'`)
      .run(clean(error, 1000), id),
    fail: (id, error) => db.prepare('UPDATE contributions SET error = ? WHERE id = ?').run(clean(error, 1000), id),
    /** A published contribution, taken back by a reviewer; false when it was not published (or the reason is empty). */
    withdraw: (id, reviewer, reason) => Boolean(clean(reason, 500)) && db.prepare(`UPDATE contributions SET status = 'withdrawing', withdrawn_by = ?,
      withdrawn_at = ?, withdrawn_reason = ?, error = NULL WHERE id = ? AND status = 'published'`).run(reviewer, now(), clean(reason, 500), id).changes === 1,
    withdrawn: (id) => db.prepare(`UPDATE contributions SET status = 'withdrawn', error = NULL WHERE id = ? AND status = 'withdrawing'`).run(id),
    /** The withdrawal could not be done: it stays published, and the reviewer reads why. */
    keepPublished: (id, error) => db.prepare(`UPDATE contributions SET status = 'published', withdrawn_by = NULL, withdrawn_at = NULL,
      withdrawn_reason = NULL, error = ? WHERE id = ? AND status = 'withdrawing'`).run(clean(error, 1000), id),
    published: (id, commit) => db.prepare(`UPDATE contributions SET status = 'published', commit_id = ?, error = NULL WHERE id = ?`).run(commit, id),
  };
}

/** A database made before withdrawals has a narrower list of statuses: copy it into the wider table, nothing is lost. */
function migrate(db) {
  const { sql } = db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'contributions'`).get();
  if (sql.includes("'withdrawn'")) return;
  const columns = 'id, status, node_id, payload, base, author, lang, created_at, reviewer, reviewed_at, note, commit_id, error';
  db.exec(`BEGIN; ALTER TABLE contributions RENAME TO contributions_old;
    CREATE TABLE contributions (
      id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'published', 'refused', 'withdrawing', 'withdrawn')),
      node_id TEXT NOT NULL, payload TEXT NOT NULL, base TEXT, author TEXT NOT NULL, lang TEXT NOT NULL,
      created_at TEXT NOT NULL, reviewer TEXT, reviewed_at TEXT, note TEXT,
      commit_id TEXT, error TEXT, withdrawn_by TEXT, withdrawn_at TEXT, withdrawn_reason TEXT) STRICT;
    INSERT INTO contributions (${columns}) SELECT ${columns} FROM contributions_old;
    DROP TABLE contributions_old;
    CREATE INDEX IF NOT EXISTS contributions_status ON contributions (status, id); COMMIT;`);
}

const text = (v) => Object.fromEntries(LANGS.filter((l) => typeof v?.[l] === 'string' && v[l].trim()).map((l) => [l, v[l].trim()]));

/** Only the known fields of what a visitor sent, in the order of the files. */
export function tidy(input) {
  const n = input?.node ?? {};
  const title = text(n.title);
  return {
    node: {
      id: clean(n.id, 60) || slug(title.en ?? title.fr ?? ''), kind: n.kind, area: n.area, level: n.level, title,
      statement: text(n.statement), proof_idea: text(n.proof_idea), evidence: n.evidence,
      sources: (Array.isArray(n.sources) ? n.sources : []).slice(0, 10).map((s) => ({ title: clean(s?.title, 200), url: clean(s?.url, 500), kind: s?.kind })),
      uses: (Array.isArray(n.uses) ? n.uses : []).slice(0, 30).map((u) => ({
        node: clean(u?.node, 60), tools: (Array.isArray(u?.tools) ? u.tools : []).slice(0, 10).map((t) => clean(t, 60)), how: text(u?.how),
      })),
    },
    tools: (Array.isArray(input?.tools) ? input.tools : []).slice(0, 5).map((t) => ({ id: clean(t?.id, 60) || slug(t?.name?.en ?? t?.name?.fr ?? ''), name: text(t?.name) })),
  };
}

/** The problems of a contribution against the current graph. `oneLanguage`: see nodeProblems. */
export function contributionProblems({ node, tools }, graph, { oneLanguage = null, editing = false } = {}) {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const toolIds = new Set([...graph.tools.map((t) => t.id), ...tools.map((t) => t.id)]);
  const errors = nodeProblems(node, { known: (id) => ids.has(id), toolIds, oneLanguage });
  if (!editing && ids.has(node.id)) errors.push(`"${node.id}" exists already: propose a change to it instead`);
  for (const t of tools) {
    if (graph.tools.some((x) => x.id === t.id)) errors.push(`the tool "${t.id}" exists already`);
    const problems = toolProblems(t).filter((p) => !oneLanguage || !p.includes('is missing') || p.includes(`"${oneLanguage}"`));
    errors.push(...problems.map((p) => `tool ${t.id}: ${p}`));
  }
  const cycle = errors.length ? null : findCycle([...graph.nodes.filter((n) => n.id !== node.id), node]);
  if (cycle) errors.push(`these results would rest on each other: ${cycle.join(' -> ')}`);
  return errors;
}

export const authorName = (s) => clean(s, 60).replace(/[@<>]/g, '');

/** The results that rest directly on this one, as ids: what stops it from being withdrawn. */
export const dependentsOf = (graph, id) => (graph.usedBy.get(id) ?? []).map((u) => u.from.id).sort();
