// Turns verified contributions into the repository's files, commits and pushes them, then
// rebuilds the site. The only process with the repository's key; it opens no port.
import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { contributionProblems, dependentsOf, fingerprint, openStore } from '../lib/contributions.mjs';
import { featuresOf } from '../lib/features.mjs';
import { graphOf, loadGraph } from '../lib/graph.mjs';
import { build } from '../scripts/build.mjs';
import { check } from '../scripts/check.mjs';

const run = promisify(execFile);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

export function createPublisher({ store, repoUrl, branch = 'main', workDir, siteDir, name = 'ShareTools', email = 'sharetools@localhost', sshKey = '', features = { contributions: true }, log = console.log }) {
  const repo = path.join(workDir, 'repo');
  const data = path.join(repo, 'data');
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email,
    ...(sshKey ? { GIT_SSH_COMMAND: `ssh -i ${sshKey} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=${workDir}/known_hosts` } : {}) };
  const git = async (...args) => (await run('git', args, { cwd: args[0] === 'clone' ? workDir : repo, env, timeout: 120_000, maxBuffer: 1 << 24 })).stdout.trim();

  /** The clone as the remote is now. What it had and could not push is done again from the database. */
  async function sync() {
    await mkdir(workDir, { recursive: true });
    if (!(await readdir(workDir)).includes('repo')) await git('clone', '--quiet', '--branch', branch, '--single-branch', repoUrl, 'repo');
    await git('fetch', '--quiet', 'origin', branch);
    await git('reset', '--quiet', '--hard', `origin/${branch}`);
    await git('clean', '-fdq');
  }

  /** Writes one contribution's files and commits them. Throws what the reviewers must read. */
  async function apply(c) {
    const graph = graphOf(await loadGraph(data));
    const { node, tools } = c.payload;
    const before = graph.node.get(node.id);
    if (c.base && !before) throw new Error('the result it changes is no longer in the repository');
    if (c.base && fingerprint(before) !== c.base) throw new Error('the result changed in the repository since this contribution was written: check it again');
    const problems = contributionProblems(c.payload, graph, { editing: Boolean(c.base) });
    if (problems.length) throw new Error(problems.join('; '));
    const by = [...new Set([...(before?.contribution?.by.split(', ') ?? []), c.author].filter(Boolean))].join(', ');
    await writeFile(path.join(data, 'nodes', `${node.id}.json`), json({ ...node, contribution: { by, verified: c.reviewed_at.slice(0, 10) } }));
    for (const t of tools) await writeFile(path.join(data, 'tools', `${t.id}.json`), json(t));
    const { errors } = await check(data, { strict: true });
    if (errors.length) throw new Error(errors.join('; '));
    await git('add', '--', 'data/nodes', 'data/tools');
    await git('commit', '--quiet', '-m', `${c.base ? 'Change' : 'Add'} ${node.id} (contribution ${c.id})`, '-m', `By: ${c.author || 'anonymous'}\nVerified by: ${c.reviewer}`);
    return git('rev-parse', 'HEAD');
  }

  /** Takes one published contribution back: a new result is removed, a changed one returns to its earlier version. */
  async function withdraw(c) {
    const graph = graphOf(await loadGraph(data));
    const { node, tools } = c.payload;
    const file = `data/nodes/${node.id}.json`;
    if (!c.commit_id) throw new Error('its commit is not known');
    const then = await git('show', `${c.commit_id}:${file}`).catch(() => null);
    const now = await readFile(path.join(repo, file), 'utf8').catch(() => null);
    if (then === null || now === null || now.trim() !== then) throw new Error('the result changed in the repository since this contribution was published: withdraw the later change first');
    if (c.base) {
      await writeFile(path.join(repo, file), `${await git('show', `${c.commit_id}^:${file}`)}\n`);
    } else {
      const rests = dependentsOf(graph, node.id);
      if (rests.length) throw new Error(`other results rest on it: ${rests.join(', ')}`);
      await rm(path.join(repo, file));
      const used = new Set(graph.nodes.filter((n) => n.id !== node.id).flatMap((n) => n.uses.flatMap((u) => u.tools)));
      for (const t of tools) {
        const added = await git('cat-file', '-e', `${c.commit_id}^:data/tools/${t.id}.json`).then(() => false, () => true);
        if (added && !used.has(t.id)) await rm(path.join(data, 'tools', `${t.id}.json`), { force: true });
      }
    }
    const { errors } = await check(data, { strict: true });
    if (errors.length) throw new Error(errors.join('; '));
    await git('add', '--all', '--', 'data/nodes', 'data/tools');
    await git('commit', '--quiet', '-m', `Withdraw ${node.id} (contribution ${c.id})`, '-m', `Reason: ${c.withdrawn_reason}\nWithdrawn by: ${c.withdrawn_by}`);
    return git('rev-parse', 'HEAD');
  }

  /** The site of a commit, swapped in at once: a visitor never sees half of it. */
  async function site(commit) {
    await mkdir(siteDir, { recursive: true });
    const target = path.join(siteDir, commit);
    if (!(await readdir(siteDir)).includes(commit)) {
      await build(data, `${target}.tmp`, features);
      await rename(`${target}.tmp`, target);
    }
    await rm(path.join(siteDir, 'next'), { force: true });
    await symlink(commit, path.join(siteDir, 'next'));
    await rename(path.join(siteDir, 'next'), path.join(siteDir, 'current'));
    for (const old of await readdir(siteDir)) if (/^[0-9a-f]{40}(\.tmp)?$/.test(old) && old !== commit) await rm(path.join(siteDir, old), { recursive: true });
    await writeFile(path.join(siteDir, 'commit'), commit);
  }

  async function step() {
    // Withdrawals newest first: what rests on a result goes before it.
    const waiting = [...store.list(['verified'], 50).reverse(), ...store.list(['withdrawing'], 50)];
    await sync();
    const done = [];
    for (const c of waiting) {
      const start = await git('rev-parse', 'HEAD');
      const taking = c.status === 'withdrawing';
      try {
        done.push([c.id, await (taking ? withdraw(c) : apply(c)), taking]);
      } catch (e) {
        await git('reset', '--quiet', '--hard', start);
        await git('clean', '-fdq');
        if (taking) store.keepPublished(c.id, `not withdrawn: ${e.message}`); else store.sendBack(c.id, e.message);
        log(`contribution ${c.id}: ${taking ? 'still published' : 'back to the reviewers'}: ${e.message}`);
      }
    }
    if (done.length) {
      try {
        await git('push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`);
      } catch (e) {
        for (const [id] of done) store.fail(id, `not pushed yet, tried again soon: ${String(e.stderr || e.message).trim()}`);
        throw e;
      }
      for (const [id, commit, taking] of done) { if (taking) store.withdrawn(id); else store.published(id, commit); }
      log(`pushed ${done.length} contribution(s)`);
    }
    const head = await git('rev-parse', 'HEAD');
    if (await readFile(path.join(siteDir, 'commit'), 'utf8').catch(() => '') !== head) { await site(head); log(`site built from ${head.slice(0, 10)}`); }
    return done.length;
  }
  return { step };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { env } = process;
  if (!featuresOf(env).contributions) throw new Error('contributions are off (CONTRIBUTIONS in .env): stop this service with docker compose --profile publish down publisher');
  if (!env.REPO_URL) throw new Error('REPO_URL is not set');
  const store = openStore(env.DB_FILE);
  const publisher = createPublisher({ store, repoUrl: env.REPO_URL, branch: env.REPO_BRANCH || 'main', workDir: env.WORK_DIR, siteDir: env.SITE_DIR,
    features: featuresOf(env), sshKey: env.SSH_KEY_FILE, name: env.GIT_NAME || 'ShareTools', email: env.GIT_EMAIL || 'sharetools@localhost' });
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { stopping = true; });
  let last = 0;
  let wait = 0;
  while (!stopping) {
    // New work at once; otherwise a look at the repository every ten minutes, for changes made by hand.
    if (Date.now() > wait && (store.count('verified') || store.count('withdrawing') || Date.now() - last > 600_000)) {
      try { await publisher.step(); last = Date.now(); } catch (e) {
        console.error(`publisher: ${String(e.stderr || e.message).trim()}`);
        wait = Date.now() + 120_000;
      }
    }
    await new Promise((r) => { setTimeout(r, 5000); });
  }
  store.close();
}
