// The reviewed papers found by the server (PAPERS=true). Nothing shows when there are none.
fetch('../papers.json').then((r) => (r.ok ? r.json() : null)).then((found) => {
  if (!found) return;
  for (const box of document.querySelectorAll('.papers')) {
    const list = found.results[box.dataset.id] ?? [];
    for (const p of list) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = p.url;
      a.rel = 'noopener nofollow';
      a.textContent = p.title;
      li.append(a, ` ${[p.authors.join(', '), p.where || p.year].filter(Boolean).join('. ')}`);
      box.querySelector('ul').append(li);
    }
    box.hidden = !list.length;
  }
}).catch(() => {});
