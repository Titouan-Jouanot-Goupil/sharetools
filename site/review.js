// The reviewers' list. The token stays in this tab only.
(() => {
  const $ = (id) => document.getElementById(id);
  const t = JSON.parse($('strings').textContent);
  const lang = document.documentElement.lang;
  async function load() {
    const response = await fetch(`../api/review?lang=${lang}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('token')}` } });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) { sessionStorage.removeItem('token'); $('message').textContent = `${t.failed} ${answer.error ?? response.status}`; return; }
    $('enter').hidden = true;
    $('message').textContent = answer.items.length ? answer.reviewer : `${answer.reviewer} · ${t.nothingToReview}`;
    $('waiting').replaceChildren(...answer.items.map((c) => {
      const li = document.createElement('li');
      const title = document.createElement('span');
      title.innerHTML = c.title;                                   // escaped by the server
      const info = document.createElement('span');
      info.className = 'muted';
      info.textContent = [c.author, new Date(c.created_at).toLocaleString(lang), c.change && t.isChange, c.status === 'verified' && t.verified].filter(Boolean).join(' · ');
      li.append(title, ' ', info);
      if (c.status === 'pending') li.append(' ', Object.assign(document.createElement('a'), { href: `contribute.html#review=${c.id}`, textContent: t.open }));
      if (c.error) li.append(Object.assign(document.createElement('p'), { className: 'banner', textContent: c.error }));
      return li;
    }));
  }
  $('enter').addEventListener('submit', (e) => { e.preventDefault(); sessionStorage.setItem('token', $('token').value.trim()); load(); });
  if (sessionStorage.getItem('token')) load();
})();
