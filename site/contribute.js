// The form: a new result, a change (#edit=<result>), or a review (#review=<contribution>).
(async () => {
  const $ = (id) => document.getElementById(id);
  const t = JSON.parse($('strings').textContent);
  const lang = document.documentElement.lang;
  const other = lang === 'fr' ? 'en' : 'fr';
  const auth = { Authorization: `Bearer ${sessionStorage.getItem('token')}` };
  const [mode, target] = location.hash.slice(1).split('=');
  let id = '';
  let editing = false;

  const say = (...nodes) => $('result').replaceChildren(...nodes);
  const make = (tag, text, name = '') => Object.assign(document.createElement(tag), { textContent: text, className: name });
  const complain = (answer, status) => {
    if (!answer?.problems?.length) { say(make('p', `${t.failed} ${answer?.error ?? status}`, 'banner')); return; }
    const list = make('ul', '');
    list.append(...answer.problems.map((p) => make('li', p)));
    say(make('p', t.problems, 'banner'), list);
  };
  async function call(path, body, headers = {}) {
    try {
      const response = await fetch(`../api/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) } : { headers });
      const answer = await response.json();
      if (response.ok) return answer;
      complain(answer, response.status);
    } catch (e) { complain(null, e.message); }
    return null;
  }

  function add(template, box, fill) {
    const item = $(template).content.firstElementChild.cloneNode(true);
    item.querySelector('.remove').addEventListener('click', () => { item.remove(); offerTools(); });
    $(box).append(item);
    fill?.(item);
    return item;
  }
  const slug = (s) => s.normalize('NFD').replace(/[^\x20-\x7e]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const newTools = () => [...$('new-tools').children].map((e) => {
    const name = { [lang]: e.querySelector('.name').value, [other]: e.querySelector('.other-name').value };
    return { id: e.dataset.tool || slug(name.en || name.fr), name };
  }).filter((x) => x.id);
  /** A new tool can be ticked in each link, like the known ones. */
  function offerTools() {
    for (const checks of document.querySelectorAll('#uses .checks')) {
      const ticked = new Set([...checks.querySelectorAll('.new input:checked')].map((e) => e.value));
      for (const e of checks.querySelectorAll('.new')) e.remove();
      for (const tool of newTools()) {
        const label = make('label', '', 'check new');
        label.append(Object.assign(document.createElement('input'), { type: 'checkbox', value: tool.id, checked: ticked.has(tool.id) }), ` ${tool.name[lang] || tool.id}`);
        checks.append(label);
      }
    }
  }
  const addUse = (u) => add('use', 'uses', (e) => {
    offerTools();
    if (!u) return;
    e.querySelector('.node').value = u.node;
    e.querySelector('.how').value = u.how?.[lang] ?? '';
    e.querySelector('.other-how').value = u.how?.[other] ?? '';
    for (const box of e.querySelectorAll('.checks input')) box.checked = u.tools.includes(box.value);
  });
  const addSource = (s) => add('source', 'sources', (e) => { if (s) for (const f of ['title', 'url', 'kind']) e.querySelector(`.${f}`).value = s[f]; });
  const addTool = (x) => add('new-tool', 'new-tools', (e) => {
    if (x) { e.dataset.tool = x.id; e.querySelector('.name').value = x.name[lang] ?? ''; e.querySelector('.other-name').value = x.name[other] ?? ''; }
    e.addEventListener('change', offerTools);
  });

  function fill({ node, tools = [] }) {
    id = node.id;
    for (const f of ['kind', 'area', 'level', 'evidence']) $(f).value = node[f];
    for (const f of ['title', 'statement', 'proof_idea']) { $(f).value = node[f][lang] ?? ''; $(`other-${f}`).value = node[f][other] ?? ''; }
    tools.forEach(addTool);
    node.uses.forEach(addUse);
    node.sources.forEach(addSource);
    $('translation').open = true;
  }
  const both = (f) => ({ [lang]: $(f).value, [other]: $(`other-${f}`).value });
  const read = () => ({
    node: {
      id, kind: $('kind').value, area: $('area').value, level: $('level').value, evidence: $('evidence').value,
      title: both('title'), statement: both('statement'), proof_idea: both('proof_idea'),
      sources: [...$('sources').children].map((e) => ({ title: e.querySelector('.title').value, url: e.querySelector('.url').value.trim(), kind: e.querySelector('.kind').value })),
      uses: [...$('uses').children].map((e) => ({ node: e.querySelector('.node').value, tools: [...e.querySelectorAll('.checks input:checked')].map((x) => x.value),
        how: { [lang]: e.querySelector('.how').value, [other]: e.querySelector('.other-how').value } })),
    },
    tools: newTools(), lang, base: editing,
  });

  $('add-use').addEventListener('click', () => addUse());
  $('add-source').addEventListener('click', () => addSource());
  $('add-tool').addEventListener('click', () => addTool());
  $('preview').addEventListener('click', async () => {
    $('shown').replaceChildren();
    const answer = await call(`preview?lang=${lang}`, read());
    if (!answer) return;
    if (answer.problems.length) { complain(answer); return; }
    say();
    $('shown').innerHTML = answer.html;                            // escaped by the server
    $('shown').scrollIntoView({ block: 'start' });
  });
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (mode === 'review') return;
    const answer = await call('contributions', { ...read(), author: $('author').value, consent: $('consent').checked });
    if (!answer) return;
    $('send').disabled = true;
    say(make('p', t.sent, 'banner ok'), Object.assign(make('a', t.seeAll), { href: 'contributions.html' }));
  });
  /** Two presses: a sandboxed page has no confirmation dialog. */
  const twice = (button, act) => {
    const label = button.textContent;
    button.addEventListener('click', async () => {
      if (button.textContent !== t.sure) { button.textContent = t.sure; setTimeout(() => { button.textContent = label; }, 4000); return; }
      button.textContent = label;
      const done = await act();
      if (done) { $('review-actions').hidden = true; say(make('p', done, 'banner ok'), Object.assign(make('a', t.review), { href: 'review.html' })); }
    });
  };
  twice($('verify'), async () => (await call(`review/${target}`, { action: 'verify', ...read() }, auth)) && t.verifyDone);
  twice($('refuse'), async () => (await call(`review/${target}`, { action: 'refuse', note: $('note').value }, auth)) && t.refuseDone);

  if (mode === 'edit') {
    const graph = await (await fetch('../graph.json')).json();
    const node = graph.nodes.find((n) => n.id === target);
    if (node) { editing = true; $('heading').textContent = t.change; fill({ node }); }
  } else if (mode === 'review') {
    $('heading').textContent = t.review;
    $('about-you').hidden = true;
    $('send').hidden = true;
    const c = await call(`review/${target}`, null, auth);
    if (c) { editing = Boolean(c.base); fill(c.payload); $('review-actions').hidden = c.status !== 'pending'; if (c.error) say(make('p', c.error, 'banner')); }
  } else { addUse(); addSource(); }
  if (!(await fetch('../api/contributions').then((r) => r.ok, () => false))) { $('offline').hidden = false; $('send').disabled = true; $('preview').disabled = true; }
})();
