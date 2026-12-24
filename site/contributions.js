// The list of contributions, each with its banner. The server sends the cards ready-made and escaped.
(async () => {
  const $ = (id) => document.getElementById(id);
  const t = JSON.parse($('strings').textContent);
  const lang = document.documentElement.lang;
  const make = (tag, text, name = '') => Object.assign(document.createElement(tag), { textContent: text, className: name });
  const date = (iso) => new Date(iso).toLocaleDateString(lang);
  let items;
  try {
    const response = await fetch(`../api/contributions?lang=${lang}`);
    if (!response.ok) throw new Error();
    ({ items } = await response.json());
  } catch { $('items').append(make('p', t.offline, 'banner')); return; }
  if (!items.length) $('items').append(make('p', t.empty));
  for (const c of items) {
    const box = make('section', '', 'contribution');
    const by = $('by').dataset;
    box.append(make('p', t[c.status], `banner ${c.status === 'pending' ? '' : 'ok'}`));
    if (c.withdrawn_at) box.append(make('p', t.withdrawnOn.replace('%d', () => date(c.withdrawn_at)).replace('%r', () => c.withdrawn_reason), 'banner'));
    const facts = make('p', (c.author ? by.named : by.anonymous).replace('%n', () => c.author).replace('%d', date(c.created_at)) + (c.change ? ` · ${t.isChange}` : ''), 'muted');
    if (c.status === 'published') facts.append(' · ', Object.assign(make('a', t.seen), { href: `index.html#${c.node}` }));
    const card = make('div', '');
    card.innerHTML = c.html || `<h2>${c.title}</h2>`;
    for (const e of card.querySelectorAll('[id]')) e.removeAttribute('id');       // the same result can be listed twice
    box.append(facts, card);
    $('items').append(box);
  }
})();
