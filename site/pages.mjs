// The HTML of the pages. Every link is relative; no inline script.
import { escapeHtml as esc, parts, renderText } from '../lib/text.mjs';
import { readingList } from '../lib/graph.mjs';
import { TEXTS } from './texts.mjs';

/** A title for the map's canvas, which cannot show KaTeX. */
export function plain(text) {
  return parts(text).map((p) => (p.text ?? p.tex
    .replace(/\\left|\\right|\\,/g, '').replace(/\\frac(\w)(\w)/g, '$1/$2').replace(/\^n/g, 'ⁿ')
    .replace(/\\pi/g, 'π').replace(/\\gamma/g, 'γ').replace(/[\\{}]/g, ''))).join('');
}

const mark = (colour, t) => `<span class="mark ${colour}" aria-hidden="true"></span>${esc(t.colours[colour][0])}`;

function layout({ lang, page, title, body, scripts = [], features = {} }) {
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
<a class="skip-link" href="#main-content">${esc(t.skipLink)}</a>
<header class="top">
<a class="brand" href="index.html">${esc(t.name)}</a>
<nav><a href="index.html"${current('index.html')}>${esc(t.map)}</a><a href="tools.html"${current('tools.html')}>${esc(t.tools)}</a>${features.contributions ? `<a href="contributions.html"${current('contributions.html')}>${esc(t.contributions)}</a><a href="contribute.html"${current('contribute.html')}>${esc(t.contribute)}</a>` : ''}<a href="../${other}/${page}" lang="${other}" hreflang="${other}" data-keep-hash>${esc(t.other)}</a></nav>
</header>
<main id="main-content">
${body}
</main>
<footer class="licence"><a href="${t.licenceUrl}" rel="license">${esc(t.licence)}</a></footer>
</body>
</html>
`;
}

function toolLinks(ids, graph, lang) {
  return ids.map((id) => `<a class="tool" href="tools.html#${id}">${renderText(graph.tool.get(id).name[lang])}</a>`).join(' ');
}

/** `page`: where the map is, when the card is shown on another page. */
export function card(node, graph, lang, page = '', features = {}) {
  const t = TEXTS[lang];
  const link = (n) => `<a href="${page}#${n.id}">${renderText(n.title[lang])}</a>`;
  const rests = node.uses.map((u) => `<li>${link(graph.node.get(u.node))}<div class="tools">${toolLinks(u.tools, graph, lang)}</div><p>${renderText(u.how[lang])}</p></li>`);
  const leads = graph.usedBy.get(node.id).map(({ from, use }) => `<li>${link(from)}<div class="tools">${toolLinks(use.tools, graph, lang)}</div></li>`);
  const list = (items) => (items.length ? `<ul class="links">${items.join('')}</ul>` : `<p class="muted">${esc(t.nothing)}</p>`);
  const colour = graph.colour.get(node.id);
  const { list: before, conjectures } = readingList(graph, node.id);
  const step = ({ node: n, colour: c, tools }) => `<li>${link(n)} <span class="muted">(${mark(c, t)})</span>${tools.length ? `<div class="tools"><span class="muted">${esc(t.toolsUsed)}</span> ${toolLinks(tools, graph, lang)}</div>` : ''}</li>`;
  const reading = before.length
    ? `${conjectures.length ? `<p class="why">${esc(t.conjecturesFirst(conjectures.length))}</p><ul class="links conjectures">${conjectures.map(step).join('')}</ul>` : ''}<p class="muted small">${esc(t.restsOrder)}</p><ol class="links reading">${before.map(step).join('')}</ol><p><button type="button" class="show-rests" data-ids="${before.map((x) => x.node.id).join(' ')}" aria-pressed="false">${esc(t.showMap)}</button> <span class="hint small muted" hidden>${esc(t.showing(before.length))}</span></p>`
    : `<p class="muted">${esc(t.nothingBefore)}</p>`;
  return `<article class="card" id="${node.id}" tabindex="-1">
<h2>${renderText(node.title[lang])}</h2>
${node.contribution ? `<p class="banner ok">${esc(t.verifiedBy(node.contribution.by, node.contribution.verified))}</p>` : ''}
<p class="facts">${mark(colour, t)} · ${esc(t.kinds[node.kind])} · ${esc(t.areas[node.area])} · ${esc(t.levels[node.level])}</p>
<h3>${esc(t.statement)}</h3><div class="maths statement">${renderText(node.statement[lang])}</div>
${page ? '' : `<p class="copy"><button type="button" class="copy-latex" data-latex="${esc(node.statement[lang])}" data-done="${esc(t.copied)}" hidden>${esc(t.copyLatex)}</button> <span role="status"></span></p>
`}<h3>${esc(node.kind === 'conjecture' ? t.belief : t.idea)}</h3><div class="maths">${renderText(node.proof_idea[lang])}</div>
<h3>${esc(t.restsAll)}</h3>${reading}
<h3>${esc(t.directly)}</h3>${list(rests)}
<h3>${esc(t.leads)}</h3>${list(leads)}
<h3>${esc(t.sources)}</h3><ul class="sources">${node.sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener nofollow ugc">${esc(s.title)}</a></li>`).join('')}</ul>
${features.papers && !page ? `<div class="papers" data-id="${node.id}" hidden><h3>${esc(t.papers)}</h3><p class="muted small">${esc(t.papersHelp)}</p><ul class="sources"></ul></div>` : ''}
${page || !features.contributions ? '' : `<p><a href="contribute.html#edit=${node.id}">${esc(t.change)}</a></p>`}
</article>`;
}

export function mapPage(graph, lang, features = {}) {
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
<button type="button" id="reset">${esc(t.reset)}</button>
</form>
<div class="stage">
<div class="map-box"><div id="map" role="img" aria-label="${esc(t.mapLabel)}"></div><button type="button" id="fit">${esc(t.fit)}</button></div>
<section class="cards" id="cards" aria-live="polite"><button type="button" id="close" hidden>${esc(t.close)}</button>
${graph.nodes.map((n) => card(n, graph, lang, '', features)).join('\n')}
</section>
</div>
<section class="legend"><h2>${esc(t.legend)}</h2><ul>${Object.keys(t.colours).map((c) => `<li>${mark(c, t)} <span class="muted">: ${esc(t.colours[c][1])}</span></li>`).join('')}</ul></section>
<section class="list"><h2>${esc(t.results)}</h2><p id="none" hidden>${esc(t.none)}</p><ul id="results">${items.join('')}</ul></section>
<script type="application/json" id="graph">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  return layout({ lang, page: 'index.html', title: `${t.name} · ${t.map}`, body, scripts: ['cytoscape.min.js', 'common.js', 'map.js', ...(features.papers ? ['papers.js'] : [])], features });
}

export function toolsPage(graph, lang, features = {}) {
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
  return layout({ lang, page: 'tools.html', title: `${t.name} · ${t.tools}`, body, scripts: ['common.js'], features });
}

/** The strings a script needs, as data. */
const data = (id, value) => `<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;
const strings = (lang, names) => Object.fromEntries(names.map((n) => [n, TEXTS[lang][n]]));

export function contributionsPage(lang, features) {
  const t = TEXTS[lang];
  const body = `<h1>${esc(t.contributions)}</h1>
<p>${esc(t.contributionsIntro)}</p>
<p><a class="action" href="contribute.html">${esc(t.contribute)}</a> <a href="review.html">${esc(t.review)}</a></p>
<div id="items" aria-live="polite"></div>
${data('strings', strings(lang, ['pending', 'verified', 'published', 'isChange', 'empty', 'offline', 'seen', 'withdrawing', 'withdrawn', 'withdrawnOn']))}
<template id="by" data-anonymous="${esc(t.byName('', '%d'))}" data-named="${esc(t.byName('%n', '%d'))}"></template>`;
  return layout({ lang, page: 'contributions.html', title: `${t.name} · ${t.contributions}`, body, scripts: ['common.js', 'contributions.js'], features });
}

export function contributePage(graph, lang, features) {
  const t = TEXTS[lang];
  const other = lang === 'fr' ? 'en' : 'fr';
  const options = (o) => Object.entries(o).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  const sorted = (items, key) => items.map((x) => [x.id, plain(x[key][lang])]).sort((a, b) => a[1].localeCompare(b[1], lang));
  const { axiom, ...kinds } = t.kinds;
  const area = (id, label, rows, help = '', l = lang, required = true) => `<label for="${id}">${esc(label)}</label>${help ? `<p class="muted small" id="${id}-help">${esc(help)}</p>` : ''}<textarea id="${id}" rows="${rows}" lang="${l}"${required ? ' required' : ''}${help ? ` aria-describedby="${id}-help"` : ''}></textarea>`;
  const body = `<h1 id="heading">${esc(t.contribute)}</h1>
<p id="offline" class="banner" hidden>${esc(t.offline)}</p>
<p>${esc(t.formIntro)}</p>
<form id="form" class="wide" novalidate>
<label for="title">${esc(t.title)}</label><input id="title" lang="${lang}" maxlength="200" required>
<div class="row"><label>${esc(t.kind)}<select id="kind">${options({ ...kinds, axiom })}</select></label>
<label>${esc(t.area)}<select id="area">${options(t.areas)}</select></label>
<label>${esc(t.level)}<select id="level">${options(t.levels)}</select></label>
<label>${esc(t.evidence)}<select id="evidence">${options(t.evidences)}</select></label></div>
${area('statement', t.statement, 4, t.statementHelp)}
${area('proof_idea', t.idea, 6, t.ideaHelp)}
<fieldset><legend>${esc(t.rests)}</legend><p class="muted small">${esc(t.linkHelp)}</p><div id="uses"></div><button type="button" id="add-use">${esc(t.addLink)}</button></fieldset>
<fieldset><legend>${esc(t.newTool)}</legend><div id="new-tools"></div><button type="button" id="add-tool">${esc(t.addTool)}</button></fieldset>
<fieldset><legend>${esc(t.sources)}</legend><div id="sources"></div><button type="button" id="add-source">${esc(t.addSource)}</button></fieldset>
<details id="translation"><summary>${esc(t.translation)}</summary>
<label for="other-title">${esc(t.other_name)}</label><input id="other-title" lang="${other}" maxlength="200">
${area('other-statement', t.other_statement, 4, '', other, false)}
${area('other-proof_idea', t.other_idea, 6, '', other, false)}</details>
<div id="about-you"><label for="author">${esc(t.author)}</label><input id="author" maxlength="60" autocomplete="name">
<label class="check"><input type="checkbox" id="consent"> ${esc(t.consent)}</label>
<p class="small"><a href="${t.licenceUrl}" target="_blank" rel="noopener">${esc(t.readLicence)}</a></p></div>
<div class="actions"><button type="button" id="preview">${esc(t.preview)}</button><button type="submit" id="send" class="main">${esc(t.send)}</button>
<span id="review-actions" hidden><button type="button" id="verify" class="main">${esc(t.verify)}</button> <button type="button" id="refuse">${esc(t.refuse)}</button><label for="note">${esc(t.refuseNote)}</label><input id="note" maxlength="500"></span></div>
<div id="result" role="status"></div>
</form>
<div id="shown" class="shown"></div>
<template id="use"><div class="item"><label>${esc(t.link)}<select class="node" required><option value=""></option>${sorted(graph.nodes, 'title').map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
<details open><summary>${esc(t.tools)}</summary><div class="checks">${sorted(graph.tools, 'name').map(([v, l]) => `<label class="check"><input type="checkbox" value="${v}"> ${esc(l)}</label>`).join('')}</div></details>
<label>${esc(t.how)}<input class="how" lang="${lang}" maxlength="500" required></label><label>${esc(t.otherHow)}<input class="other-how" lang="${other}" maxlength="500"></label>
<button type="button" class="remove">${esc(t.remove)}</button></div></template>
<template id="source"><div class="item row"><label>${esc(t.sourceTitle)}<input class="title" maxlength="200" required></label><label>${esc(t.sourceUrl)}<input class="url" type="url" maxlength="500" placeholder="https://" required></label>
<label>${esc(t.sourceKind)}<select class="kind">${options(t.sourceKinds)}</select></label><button type="button" class="remove">${esc(t.remove)}</button></div></template>
<template id="new-tool"><div class="item row"><label>${esc(t.toolName)}<input class="name" lang="${lang}" maxlength="100" required></label><label>${esc(t.otherToolName)}<input class="other-name" lang="${other}" maxlength="100"></label><button type="button" class="remove">${esc(t.remove)}</button></div></template>
${data('strings', strings(lang, ['change', 'review', 'sent', 'seeAll', 'problems', 'failed', 'verifyDone', 'refuseDone', 'sure']))}`;
  return layout({ lang, page: 'contribute.html', title: `${t.name} · ${t.contribute}`, body, scripts: ['common.js', 'contribute.js'], features });
}

export function reviewPage(lang, features) {
  const t = TEXTS[lang];
  const body = `<h1>${esc(t.review)}</h1>
<p>${esc(t.reviewIntro)}</p>
<form id="enter" class="wide"><label for="token">${esc(t.token)}</label><input id="token" type="password" autocomplete="current-password" required><button type="submit">${esc(t.enter)}</button></form>
<p id="message" role="status"></p><ul id="waiting" class="links"></ul>
<h2 id="published-title" hidden>${esc(t.publishedList)}</h2><ul id="published" class="links"></ul>
${data('strings', strings(lang, ['open', 'nothingToReview', 'failed', 'isChange', 'verified', 'withdraw', 'withdrawReason', 'withdrawDone', 'withdrawing', 'sure']))}`;
  return layout({ lang, page: 'review.html', title: `${t.name} · ${t.review}`, body, scripts: ['common.js', 'review.js'], features });
}

export const startPage = () => `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ShareTools</title>
<link rel="stylesheet" href="assets/style.css"><script src="assets/start.js" defer></script></head>
<body><a class="skip-link" href="#main-content">${esc(TEXTS.fr.skipLink)}</a><main id="main-content"><h1>ShareTools</h1><p>${esc(TEXTS.fr.choose)} · <span lang="en">${esc(TEXTS.en.choose)}</span></p>
<ul class="index"><li><a class="tool" href="fr/index.html" lang="fr">Français</a></li><li><a class="tool" href="en/index.html" lang="en">English</a></li></ul></main></body>
</html>
`;
