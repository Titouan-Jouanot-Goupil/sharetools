// Builds the static site into out/ (or $OUT_DIR). Links are relative, so it works under any path.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { graphOf, loadGraph } from '../lib/graph.mjs';
import { positions } from '../lib/layout.mjs';
import { LANGS } from '../lib/text.mjs';
import { contributePage, contributionsPage, mapPage, reviewPage, startPage, toolsPage } from '../site/pages.mjs';
import { check } from './check.mjs';

export async function build(data = 'data', out = 'out') {
  const { errors } = await check(data, { strict: true });
  if (errors.length) throw new Error(`the content has errors:\n${errors.join('\n')}`);
  const { nodes, tools } = await loadGraph(data);
  const graph = { ...graphOf({ nodes, tools }), position: positions(nodes) };

  await rm(out, { recursive: true, force: true });
  const assets = path.join(out, 'assets');
  await mkdir(path.join(assets, 'katex'), { recursive: true });
  for (const file of ['style.css', 'common.js', 'map.js', 'start.js', 'contributions.js', 'contribute.js', 'review.js']) await cp(path.join('site', file), path.join(assets, file));
  await cp('node_modules/cytoscape/dist/cytoscape.min.js', path.join(assets, 'cytoscape.min.js'));
  await cp('node_modules/katex/dist/katex.min.css', path.join(assets, 'katex/katex.min.css'));
  await cp('node_modules/katex/dist/fonts', path.join(assets, 'katex/fonts'), { recursive: true, filter: (f) => !/\.(ttf|woff)$/.test(f) });
  await writeFile(path.join(out, 'index.html'), startPage());
  await writeFile(path.join(out, 'graph.json'), JSON.stringify({ licence: 'CC-BY-SA-4.0', nodes, tools }));      // for the server, and for MathsEditor
  for (const lang of LANGS) {
    await mkdir(path.join(out, lang), { recursive: true });
    await writeFile(path.join(out, lang, 'index.html'), mapPage(graph, lang));
    await writeFile(path.join(out, lang, 'tools.html'), toolsPage(graph, lang));
    await writeFile(path.join(out, lang, 'contributions.html'), contributionsPage(lang));
    await writeFile(path.join(out, lang, 'contribute.html'), contributePage(graph, lang));
    await writeFile(path.join(out, lang, 'review.html'), reviewPage(lang));
  }
  return { results: nodes.length, tools: tools.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const out = process.env.OUT_DIR || 'out';
  const { results, tools } = await build('data', out);
  console.log(`built ${out}/ (${results} results, ${tools} tools, ${LANGS.length} languages)`);
}
