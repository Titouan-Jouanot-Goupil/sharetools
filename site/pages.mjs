// The HTML of the pages. Every link is relative; no inline script.
import { escapeHtml as esc, parts, renderText } from '../lib/text.mjs';
import { TEXTS } from './texts.mjs';

/** A title for the map's canvas, which cannot show KaTeX. */
export function plain(text) {
  return parts(text).map((p) => (p.text ?? p.tex
    .replace(/\\left|\\right|\\,/g, '').replace(/\\frac(\w)(\w)/g, '$1/$2').replace(/\^n/g, 'ⁿ')
    .replace(/\\pi/g, 'π').replace(/\\gamma/g, 'γ').replace(/[\\{}]/g, ''))).join('');
}

const mark = (colour, t) => `<span class="mark ${colour}" aria-hidden="true"></span>${esc(t.colours[colour][0])}`;

function layout({ lang, page, title, body, scripts = [] }) {
  const t = TEXTS[lang];
  const other = lang === 'fr' ? 'en' : 'fr';
  const current = (p) => (p === page ? ' aria-current="page"' : '');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(t.tagline)}">
<link rel="stylesheet" href="../assets/katex/katex.min.css">
<link rel="stylesheet" href="../assets/style.css">
${scripts.map((s) => `<script src="../assets/${s}" defer></script>`).join('\n')}
</head>
<body>
<header class="top">
<a class="brand" href="index.html">${esc(t.name)}</a>
<nav><a href="index.html"${current('index.html')}>${esc(t.map)}</a><a href="tools.html"${current('tools.html')}>${esc(t.tools)}</a><a href="../${other}/${page}" lang="${other}" hreflang="${other}" data-keep-hash>${esc(t.other)}</a></nav>
</header>
<main>
${body}
</main>
</body>
</html>
`;
}

function toolLinks(ids, graph, lang) {
  return ids.map((id) => `<a class="tool" href="tools.html#${id}">${renderText(graph.tool.get(id).name[lang])}</a>`).join(' ');
}

function card(node, graph, lang) {
  const t = TEXTS[lang];
  const link = (n) => `<a href="#${n.id}">${renderText(n.title[lang])}</a>`;
  const rests = node.uses.map((u) => `<li>${link(graph.node.get(u.node))}<div class="tools">${toolLinks(u.tools, graph, lang)}</div><p>${renderText(u.how[lang])}</p></li>`);
  const leads = graph.usedBy.get(node.id).map(({ from, use }) => `<li>${link(from)}<div class="tools">${toolLinks(use.tools, graph, lang)}</div></li>`);
  const list = (items) => (items.length ? `<ul class="links">${items.join('')}</ul>` : `<p class="muted">${esc(t.nothing)}</p>`);
  const colour = graph.colour.get(node.id);
  return `<article class="card" id="${node.id}" tabindex="-1">
<h2>${renderText(node.title[lang])}</h2>
<p class="facts">${mark(colour, t)} · ${esc(t.kinds[node.kind])} · ${esc(t.areas[node.area])} · ${esc(t.levels[node.level])}</p>
<h3>${esc(t.statement)}</h3><div class="maths statement">${renderText(node.statement[lang])}</div>
<h3>${esc(node.kind === 'conjecture' ? t.belief : t.idea)}</h3><div class="maths">${renderText(node.proof_idea[lang])}</div>
<h3>${esc(t.rests)}</h3>${list(rests)}
<h3>${esc(t.leads)}</h3>${list(leads)}
<h3>${esc(t.sources)}</h3><ul class="sources">${node.sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ul>
</article>`;
}

export function mapPage(graph, lang) {
  const t = TEXTS[lang];
  const options = (pairs) => `<option value="">${esc(t.all)}</option>${pairs.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}`;
  const byName = (a, b) => a[1].localeCompare(b[1], lang);
  const data = {
    nodes: graph.nodes.map((n) => ({ id: n.id, label: plain(n.title[lang]), colour: graph.colour.get(n.id), ...graph.position.get(n.id) })),
    links: graph.nodes.flatMap((n) => n.uses.map((u) => ({ source: u.node, target: n.id, label: u.tools.map((x) => plain(graph.tool.get(x).name[lang])).join('\n') }))),
  };
  const items = [...graph.nodes].map((n) => [n, plain(n.title[lang])]).sort(byName).map(([n, label]) => {
    const tools = [...new Set(n.uses.flatMap((u) => u.tools))];
    return `<li data-area="${n.area}" data-tools="${tools.join(' ')}" data-name="${esc(label)}"><a href="#${n.id}"><span class="mark ${graph.colour.get(n.id)}" aria-hidden="true"></span>${renderText(n.title[lang])}<span class="hidden-text"> (${esc(t.colours[graph.colour.get(n.id)][0])})</span></a></li>`;
  });
  const body = `<h1>${esc(t.tagline)}</h1>
<p class="muted">${esc(t.help)}</p>
<form class="filters" role="search">
<label>${esc(t.search)}<input type="search" id="search" autocomplete="off"></label>
<label>${esc(t.area)}<select id="area">${options(Object.entries(t.areas))}</select></label>
<label>${esc(t.tool)}<select id="tool">${options(graph.tools.map((x) => [x.id, plain(x.name[lang])]).sort(byName))}</select></label>
</form>
<div class="stage">
<div class="map-box"><div id="map" role="img" aria-label="${esc(t.mapLabel)}"></div><button type="button" id="fit">${esc(t.fit)}</button></div>
<section class="cards" id="cards" aria-live="polite"><button type="button" id="close" hidden>${esc(t.close)}</button>
${graph.nodes.map((n) => card(n, graph, lang)).join('\n')}
</section>
</div>
<section class="legend"><h2>${esc(t.legend)}</h2><ul>${Object.keys(t.colours).map((c) => `<li>${mark(c, t)} <span class="muted">: ${esc(t.colours[c][1])}</span></li>`).join('')}</ul></section>
<section class="list"><h2>${esc(t.results)}</h2><p id="none" hidden>${esc(t.none)}</p><ul id="results">${items.join('')}</ul></section>
<script type="application/json" id="graph">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  return layout({ lang, page: 'index.html', title: `${t.name} · ${t.map}`, body, scripts: ['cytoscape.min.js', 'common.js', 'map.js'] });
}

export function toolsPage(graph, lang) {
  const t = TEXTS[lang];
  const uses = new Map(graph.tools.map((x) => [x.id, []]));
  for (const n of graph.nodes) for (const u of n.uses) for (const id of u.tools) uses.get(id).push({ from: graph.node.get(u.node), to: n, how: u.how });
  const sorted = [...graph.tools].sort((a, b) => uses.get(b.id).length - uses.get(a.id).length || a.name[lang].localeCompare(b.name[lang], lang));
  const link = (n) => `<a href="index.html#${n.id}">${renderText(n.title[lang])}</a>`;
  const body = `<h1>${esc(t.tools)}</h1>
<p class="muted">${esc(t.toolsIntro)}</p>
<ul class="index">${sorted.map((x) => `<li><a class="tool" href="#${x.id}">${renderText(x.name[lang])} <span class="muted">${uses.get(x.id).length}</span></a></li>`).join('')}</ul>
${sorted.map((x) => `<section class="tool-section" id="${x.id}"><h2>${renderText(x.name[lang])}</h2>${x.description ? `<p>${renderText(x.description[lang])}</p>` : ''}
<p class="muted">${esc(uses.get(x.id).length ? t.used(uses.get(x.id).length) : t.unused)}</p>
<ul class="links">${uses.get(x.id).map((u) => `<li>${link(u.from)} → ${link(u.to)}<p>${renderText(u.how[lang])}</p></li>`).join('')}</ul></section>`).join('\n')}`;
  return layout({ lang, page: 'tools.html', title: `${t.name} · ${t.tools}`, body, scripts: ['common.js'] });
}

export const startPage = () => `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ShareTools</title>
<link rel="stylesheet" href="assets/style.css"><script src="assets/start.js" defer></script></head>
<body><main><h1>ShareTools</h1><p>${esc(TEXTS.fr.choose)} · <span lang="en">${esc(TEXTS.en.choose)}</span></p>
<ul class="index"><li><a class="tool" href="fr/index.html" lang="fr">Français</a></li><li><a class="tool" href="en/index.html" lang="en">English</a></li></ul></main></body>
</html>
`;
