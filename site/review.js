// The reviewers' list. The token stays in this tab only.
(() => {
  const $ = (id) => document.getElementById(id);
  const t = JSON.parse($('strings').textContent);
  const lang = document.documentElement.lang;
  const headers = () => ({ Authorization: `Bearer ${sessionStorage.getItem('token')}` });
  function withdrawal(c) {
    const form = document.createElement('p');
    const reason = Object.assign(document.createElement('input'), { maxLength: 500, placeholder: t.withdrawReason, size: 40 });
    reason.setAttribute('aria-label', t.withdrawReason);
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: t.withdraw });
    const result = document.createElement('span');
    let armed = false;
    button.addEventListener('click', async () => {
      if (!reason.value.trim()) { result.textContent = ` ${t.withdrawReason}`; return; }
      if (!armed) { armed = true; button.textContent = t.sure; return; }
      const response = await fetch(`../api/review/${c.id}`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'withdraw', reason: reason.value }) });
      const answer = await response.json().catch(() => ({}));
      armed = false;
      button.textContent = t.withdraw;
      if (response.ok) { result.textContent = ` ${t.withdrawDone}`; button.disabled = true; } else result.textContent = ` ${t.failed} ${answer.error ?? response.status}`;
    });
    form.append(reason, ' ', button, result);
    return form;
  }
  async function load() {
    const response = await fetch(`../api/review?lang=${lang}`, { headers: headers() });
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
    $('published-title').hidden = !answer.published.length;
    $('published').replaceChildren(...answer.published.map((c) => {
      const li = document.createElement('li');
      const title = document.createElement('span');
      title.innerHTML = c.title;                                   // escaped by the server
      li.append(title, ' ', Object.assign(document.createElement('span'), { className: 'muted', textContent: [c.author, c.status === 'withdrawing' && t.withdrawing].filter(Boolean).join(' · ') }));
      if (c.status === 'published') li.append(withdrawal(c));
      if (c.error) li.append(Object.assign(document.createElement('p'), { className: 'banner', textContent: c.error }));
      return li;
    }));
  }
  $('enter').addEventListener('submit', (e) => { e.preventDefault(); sessionStorage.setItem('token', $('token').value.trim()); load(); });
  if (sessionStorage.getItem('token')) load();
})();
