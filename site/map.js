// The map, the filters and the panel. Without it the page is still a readable list of cards.
(() => {
  const $ = (id) => document.getElementById(id);
  const data = JSON.parse($('graph').textContent);
  const cards = [...document.querySelectorAll('.card')];
  const items = [...$('results').children];
  document.documentElement.classList.add('js');

  const FILL = { white: '#ffffff', green: '#b9e3b4', yellow: '#ffe48a', red: '#f5b5ad' };
  const LINE = { white: 'solid', green: 'double', yellow: 'dashed', red: 'dotted' };
  const cy = window.cytoscape({
    container: $('map'),
    elements: [
      ...data.nodes.map(({ x, y, ...n }) => ({ data: { ...n, fill: FILL[n.colour], line: LINE[n.colour] }, position: { x, y } })),
      ...data.links.map((l) => ({ data: { ...l, id: `${l.source}>${l.target}` } })),
    ],
    layout: { name: 'preset' },
    autoungrabify: true,
    boxSelectionEnabled: false,
    minZoom: 0.15,
    maxZoom: 2.5,
    style: [
      { selector: 'node', style: { shape: 'round-rectangle', width: 164, height: 62, 'background-color': 'data(fill)', 'border-width': 3, 'border-color': '#333', 'border-style': 'data(line)', label: 'data(label)', 'font-family': 'Georgia, "Times New Roman", serif', 'font-size': 14, 'text-wrap': 'wrap', 'text-max-width': 150, 'text-valign': 'center', color: '#000' } },
      { selector: 'edge', style: { width: 1.5, 'line-color': '#999', 'curve-style': 'bezier', 'target-arrow-shape': 'triangle', 'target-arrow-color': '#999' } },
      { selector: '.faded', style: { opacity: 0.15 } },
      { selector: 'edge.near', style: { width: 3, 'line-color': '#1f4e8c', 'target-arrow-color': '#1f4e8c', label: 'data(label)', 'font-size': 13, 'text-wrap': 'wrap', color: '#1f4e8c', 'text-background-color': '#fff', 'text-background-opacity': 0.92, 'text-background-padding': 3, 'z-index': 10 } },
      { selector: 'edge.rest', style: { width: 3, 'line-color': '#1f4e8c', 'target-arrow-color': '#1f4e8c' } },
      { selector: 'node.rest', style: { 'border-width': 5, 'border-color': '#1f4e8c' } },
      { selector: 'node.chosen', style: { 'border-width': 6, 'border-color': '#1f4e8c' } },
    ],
  });
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Show these results; when they do not all fit at a readable size, centre on one of them.
  const READABLE = 0.7;
  function look(eles, centre, animate = true) {
    const box = eles.boundingBox();
    const zoom = Math.min((cy.width() - 40) / box.w, (cy.height() - 40) / box.h, 1.2);
    const view = !centre || zoom >= READABLE ? { zoom, center: { eles } } : { zoom: READABLE, center: { eles: centre } };
    if (still || !animate) { cy.zoom(view.zoom); cy.center(view.center.eles); } else cy.animate(view, { duration: 350 });
  }
  const simple = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let matching = new Set(data.nodes.map((n) => n.id));

  // The reading list shown on the map: { id, ids } while 'Show on the map' is on.
  let reading = null;
  const stopReading = () => { reading = null; };

  function paint() {
    const id = decodeURIComponent(location.hash.slice(1));
    const node = cy.getElementById(id);
    cy.batch(() => {
      cy.elements().removeClass('faded near chosen rest');
      if (node.nonempty() && reading?.id === node.id()) {
        const set = cy.nodes().filter((n) => reading.ids.has(n.id())).union(node);
        const inside = set.edgesWith(set);
        cy.elements().difference(set.union(inside)).addClass('faded');
        set.addClass('rest');
        inside.addClass('rest');
        node.addClass('chosen');
      } else if (node.nonempty()) {
        const kept = node.predecessors().union(node.successors()).union(node);
        cy.elements().difference(kept).addClass('faded');
        node.addClass('chosen').connectedEdges().addClass('near');
      } else {
        cy.nodes().filter((n) => !matching.has(n.id())).addClass('faded');
        cy.edges().filter((e) => !matching.has(e.source().id()) && !matching.has(e.target().id())).addClass('faded');
      }
    });
    return node;
  }

  function show() {
    const node = paint();
    const open = node.nonempty();
    for (const c of cards) {
      c.hidden = !open || c.id !== node.id();
      for (const b of c.querySelectorAll('.show-rests')) {
        const on = !c.hidden && reading?.id === c.id;
        b.setAttribute('aria-pressed', String(on));
        b.nextElementSibling.hidden = !on;
      }
    }
    $('close').hidden = !open;
    document.body.classList.toggle('open', open);
    cy.resize();
    if (!open) return;
    look(reading ? cy.nodes().filter((n) => reading.ids.has(n.id())).union(node) : node.closedNeighborhood(), node);
    const card = $(node.id());
    card.focus({ preventScroll: true });
    if (card.getBoundingClientRect().top < 0 || card.getBoundingClientRect().top > innerHeight * 0.8) card.scrollIntoView({ block: 'start' });
  }

  function filter() {
    const words = simple($('search').value).split(/\s+/).filter(Boolean);
    const [area, tool] = [$('area').value, $('tool').value];
    matching = new Set();
    for (const li of items) {
      const name = simple(li.dataset.name);
      li.hidden = !(words.every((w) => name.includes(w)) && (!area || li.dataset.area === area) && (!tool || li.dataset.tools.split(' ').includes(tool)));
      if (!li.hidden) matching.add(li.querySelector('a').hash.slice(1));
    }
    $('none').hidden = matching.size > 0;
    stopReading();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    show();
    const found = cy.nodes().filter((n) => matching.has(n.id()));
    if (found.nonempty()) look(found, found.first());
  }

  cy.on('tap', 'node', (e) => { location.hash = e.target.id(); });
  $('fit').addEventListener('click', () => look(cy.elements()));
  for (const b of document.querySelectorAll('.show-rests')) {
    b.addEventListener('click', () => {
      const id = b.closest('.card').id;
      reading = reading?.id === id ? null : { id, ids: new Set(b.dataset.ids.split(' ')) };
      show();
    });
  }
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (reading) {
      const button = document.querySelector(`[id="${reading.id}"] .show-rests`);
      stopReading();
      show();
      button?.focus({ preventScroll: true });
    } else if (location.hash) {
      stopReading();
      history.pushState(null, '', location.pathname + location.search);
      show();
    }
  });
  $('close').addEventListener('click', () => { stopReading(); history.pushState(null, '', location.pathname + location.search); show(); });
  $('search').addEventListener('input', filter);
  $('area').addEventListener('change', filter);
  $('tool').addEventListener('change', filter);
  $('reset').addEventListener('click', () => {
    $('search').value = '';
    $('area').value = '';
    $('tool').value = '';
    filter();
  });
  document.querySelector('.filters').addEventListener('submit', (e) => {
    e.preventDefault();
    const first = items.find((li) => !li.hidden);
    if (first && $('search').value) location.hash = first.querySelector('a').hash;
  });
  addEventListener('hashchange', () => { stopReading(); show(); });
  addEventListener('popstate', () => { stopReading(); show(); });
  // Start at the top, at a readable size.
  look(cy.elements(), cy.nodes().first(), false);
  if (cy.zoom() === READABLE) {
    const box = cy.elements().boundingBox();
    cy.pan({ x: cy.width() / 2 - READABLE * (box.x1 + box.w / 2), y: 15 - READABLE * box.y1 });
  }
  show();
})();
