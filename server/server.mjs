// The public website: the built pages, and the API that takes contributions.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { authorName, clean, contributionProblems, dependentsOf, fingerprint, MAX_PENDING, openStore, tidy } from '../lib/contributions.mjs';
import { featuresOf } from '../lib/features.mjs';
import { graphOf } from '../lib/graph.mjs';
import { LANGS, renderText } from '../lib/text.mjs';
import { card } from '../site/pages.mjs';
import { reviewerOf } from './auth.mjs';
import { createPapers } from './papers.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
};
const MAX_BODY = 64 * 1024;
const LIMITS = { preview: [60, 60_000], contribute: [10, 3_600_000], review: [20, 60_000] };     // [requests, per ms], per address

class Refused extends Error { constructor(status, message, extra = {}) { super(message); Object.assign(this, { status, extra }); } }

/** Without a `store` there are no contributions, and without `papers` (a function) no papers: only the pages. */
export function createApp({ store = null, papers = null, siteDir, basePath = '', reviewersFile = '', showPending = true, trustProxy = false }) {
  const hits = new Map();
  let loaded = { mtime: 0, graph: null };
  /** Where the pages are: the last publication, or what the image was built with. */
  const root = async () => (typeof siteDir === 'function' ? siteDir() : siteDir);

  /** The graph the site shows now; read again when the publisher has built a new one. */
  async function current() {
    const file = path.join(await root(), 'graph.json');
    const { mtimeMs } = await stat(file);
    if (mtimeMs !== loaded.mtime) loaded = { mtime: mtimeMs, graph: graphOf(JSON.parse(await readFile(file, 'utf8'))) };
    return loaded.graph;
  }

  function limit(request, name) {
    const forwarded = trustProxy ? String(request.headers['x-forwarded-for'] ?? '').split(',').pop().trim() : '';
    const key = `${name} ${forwarded || request.socket.remoteAddress}`;
    const [max, span] = LIMITS[name];
    const t = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.until < t) hits.delete(k);
    const hit = hits.get(key);
    if (!hit || hit.until < t) hits.set(key, { n: 1, until: t + span });
    else if ((hit.n += 1) > max) throw new Refused(429, 'too many requests: try again later');
  }

  async function body(request) {
    if (!/^application\/json\b/.test(request.headers['content-type'] ?? '')) throw new Refused(415, 'send JSON');
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BODY) throw new Refused(413, 'too large');
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Refused(400, 'invalid JSON'); }
  }

  /** The card of a contribution, as the map would show it. Missing translations fall back. */
  function show({ node, tools }, graph, lang) {
    const both = (t) => ({ fr: t?.fr ?? t?.en ?? '', en: t?.en ?? t?.fr ?? '' });
    const full = { ...node, title: both(node.title), statement: both(node.statement), proof_idea: both(node.proof_idea),
      uses: node.uses.map((u) => ({ ...u, how: both(u.how) })) };
    const merged = graphOf({ nodes: [...graph.nodes.filter((n) => n.id !== node.id), full],
      tools: [...graph.tools, ...tools.map((t) => ({ ...t, name: both(t.name) }))] });
    return card(full, merged, lang, 'index.html');
  }
  const safeShow = (payload, graph, lang) => { try { return show(payload, graph, lang); } catch { return ''; } };

  const summary = (c, graph, lang) => ({
    id: c.id, status: c.status, node: c.node_id, author: c.author, created_at: c.created_at, verified_at: c.status === 'pending' ? null : c.reviewed_at,
    commit: c.commit_id,
    withdrawn_at: c.withdrawn_at, withdrawn_reason: c.withdrawn_reason, change: Boolean(c.base), html: safeShow(c.payload, graph, lang),
    title: renderText(c.payload.node.title[lang] ?? Object.values(c.payload.node.title)[0] ?? c.node_id),
  });

  async function api(request, url) {
    const lang = LANGS.includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'fr';
    const route = `${request.method} ${url.pathname}`;
    const graph = await current();
    if (route === 'GET /api/contributions') {
      const statuses = ['verified', 'published', 'withdrawing', 'withdrawn', ...(showPending ? ['pending'] : [])];
      return { items: store.list(statuses).map((c) => summary(c, graph, lang)), waiting: store.count('pending') };
    }
    if (route === 'POST /api/preview' || route === 'POST /api/contributions') {
      const saving = route.endsWith('contributions');
      limit(request, saving ? 'contribute' : 'preview');
      const input = await body(request);
      const payload = tidy(input);
      const existing = input.base ? graph.node.get(payload.node.id) : null;
      if (input.base && !existing) throw new Refused(400, 'the result to change does not exist');
      const problems = contributionProblems(payload, graph, { oneLanguage: LANGS.includes(input.lang) ? input.lang : 'fr', editing: Boolean(existing) });
      if (!saving) return { problems, html: problems.length ? '' : show(payload, graph, lang) };
      if (problems.length) throw new Refused(422, 'the contribution has problems', { problems });
      if (input.consent !== true) throw new Refused(422, 'the licence must be accepted');
      if (store.count('pending') >= MAX_PENDING) throw new Refused(503, 'too many contributions are waiting: try again later');
      return { id: store.add({ payload, base: existing ? fingerprint(existing) : null, author: authorName(input.author), lang: input.lang }) };
    }
    const review = /^\/api\/review(?:\/(\d{1,9}))?$/.exec(url.pathname);
    if (review) {
      limit(request, 'review');
      const reviewer = await reviewerOf(request, reviewersFile);
      if (!reviewer) throw new Refused(401, 'unknown reviewer token');
      if (request.method === 'GET' && !review[1]) {
        const full = (c) => ({ ...summary(c, graph, lang), error: c.error });
        return { reviewer, items: store.list(['pending', 'verified']).map(full), published: store.list(['published', 'withdrawing']).map(full) };
      }
      const c = review[1] && store.get(Number(review[1]));
      if (!c) throw new Refused(404, 'no such contribution');
      if (request.method === 'GET') return { ...c, reviewer };
      if (request.method === 'POST') {
        const input = await body(request);
        if (input.action === 'refuse') return { ok: store.refuse(c.id, reviewer, input.note) };
        if (input.action === 'withdraw') {
          if (c.status !== 'published') throw new Refused(409, 'only a published contribution can be withdrawn');
          if (!clean(input.reason)) throw new Refused(422, 'the reason is required');
          const rests = c.base ? [] : dependentsOf(graph, c.node_id);
          if (rests.length) throw new Refused(422, `other results rest on it: ${rests.join(', ')}`, { dependents: rests });
          if (!store.withdraw(c.id, reviewer, input.reason)) throw new Refused(409, 'it is no longer published');
          return { ok: true };
        }
        if (input.action === 'verify') {
          const payload = tidy(input);
          if (c.base && payload.node.id !== c.node_id) throw new Refused(422, 'the id of an existing result cannot change');
          const problems = contributionProblems(payload, graph, { editing: Boolean(c.base) });
          if (problems.length) throw new Refused(422, 'the contribution has problems', { problems });
          if (!store.verify(c.id, payload, reviewer)) throw new Refused(409, 'it is no longer waiting for a review');
          return { ok: true };
        }
      }
    }
    throw new Refused(404, 'not found');
  }

  async function file(pathname) {
    const base = path.resolve(await root());
    const full = path.resolve(base, `.${decodeURIComponent(pathname)}`);
    if (full !== base && !full.startsWith(base + path.sep)) throw new Refused(404, 'not found');
    const info = await stat(full).catch(() => null);
    return info?.isDirectory() ? { full: path.join(full, 'index.html'), directory: true } : { full: info?.isFile() ? full : null };
  }

  return createServer(async (request, response) => {
    const send = (status, value, extra = {}) => {
      const text = JSON.stringify(value);
      response.writeHead(status, { ...HEADERS, 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', ...extra });
      response.end(text);
    };
    const open = { 'Access-Control-Allow-Origin': '*' };      // public data and anonymous contributions: MathsEditor runs elsewhere
    let shared = {};
    try {
      const url = new URL(request.url, 'http://localhost');
      if (basePath && url.pathname === basePath) { response.writeHead(308, { Location: `${basePath}/` }); response.end(); return; }
      if (!url.pathname.startsWith(`${basePath}/`)) throw new Refused(404, 'not found');
      url.pathname = url.pathname.slice(basePath.length);
      if (url.pathname === '/health') { await current(); send(200, { ok: true }); return; }
      if (store && url.pathname.startsWith('/api/')) {
        if (!url.pathname.startsWith('/api/review')) shared = open;
        if (request.method === 'OPTIONS' && shared === open) {
          response.writeHead(204, { ...open, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400' });
          response.end();
          return;
        }
        send(200, await api(request, url), shared);
        return;
      }
      if (!['GET', 'HEAD'].includes(request.method)) throw new Refused(405, 'not allowed');
      if (papers && url.pathname === '/papers.json') {
        const found = await papers();
        if (!found) throw new Refused(404, 'not found');
        send(200, found, open);
        return;
      }
      const { full, directory } = await file(url.pathname);
      if (directory && !url.pathname.endsWith('/')) { response.writeHead(308, { Location: `${basePath}${url.pathname}/` }); response.end(); return; }
      if (!full) throw new Refused(404, 'not found');
      const { size } = await stat(full);
      response.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[path.extname(full)] ?? 'application/octet-stream', 'Content-Length': size,
        'Cache-Control': 'no-cache', ...(url.pathname === '/graph.json' ? open : {}) });
      if (request.method === 'HEAD') response.end(); else createReadStream(full).pipe(response);
    } catch (e) {
      const known = e instanceof Refused || e instanceof URIError;
      if (!known) console.error(e);
      if (response.headersSent) response.destroy();
      else send(known ? e.status ?? 400 : 500, { error: known ? e.message : 'the server failed', ...e.extra }, shared);
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { env } = process;
  const features = featuresOf(env);
  const store = features.contributions ? openStore(env.DB_FILE || 'contributions.db') : null;
  // With contributions, the site the publisher built last; otherwise always the one of this image.
  const site = path.join(env.SITE_DIR || 'none', 'current');
  const siteDir = async () => (store && (await stat(path.join(site, 'graph.json')).catch(() => null)) ? site : 'out');
  const papers = features.papers ? createPapers({ file: env.PAPERS_FILE || 'papers.json',
    nodes: async () => JSON.parse(await readFile(path.join(await siteDir(), 'graph.json'), 'utf8')).nodes }) : null;
  const server = createApp({ store, papers: papers?.read, siteDir, basePath: (env.BASE_PATH ?? '').replace(/\/+$/, ''), reviewersFile: env.REVIEWERS_FILE,
    showPending: env.SHOW_PENDING !== 'false', trustProxy: env.TRUST_PROXY === 'true' });
  server.requestTimeout = 20_000;
  server.listen(Number(env.PORT || 3000), env.HOST || '127.0.0.1', () => console.log(`listening on ${env.PORT || 3000}${env.BASE_PATH ?? ''}/ (contributions ${store ? 'on' : 'off'}, papers ${papers ? 'on' : 'off'})`));
  if (papers) {
    const look = async () => { try { if (await papers.due()) await papers.update(); } catch (e) { console.error(`papers: ${e.message}`); } };
    look();
    setInterval(look, 6 * 3_600_000).unref();
  }
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { server.close(() => { store?.close(); process.exit(0); }); server.closeIdleConnections(); });
}
