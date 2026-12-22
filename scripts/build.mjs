// Builds the static site into out/. Links are relative, so it works under any path.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';

const count = (await readdir('data/nodes')).filter((f) => f.endsWith('.json')).length;
await rm('out', { recursive: true, force: true });
await mkdir('out', { recursive: true });
await writeFile('out/index.html', `<!doctype html><html lang="fr"><meta charset="utf-8"><title>ShareTools</title><h1>ShareTools</h1><p>${count} résultats · results</p></html>\n`);
console.log(`built out/ (${count} nodes)`);
