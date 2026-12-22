// The language link keeps the current result or tool.
const keep = document.querySelector('[data-keep-hash]');
const base = keep.getAttribute('href');
const follow = () => keep.setAttribute('href', base + location.hash);
addEventListener('hashchange', follow);
follow();
