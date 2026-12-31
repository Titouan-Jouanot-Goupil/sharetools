// The language link keeps the current result or tool.
const keep = document.querySelector('[data-keep-hash]');
const base = keep.getAttribute('href');
const follow = () => keep.setAttribute('href', base + location.hash);
addEventListener('hashchange', follow);
follow();

// The LaTeX source of a statement, to paste in a document. Without this script the buttons stay hidden.
for (const button of document.querySelectorAll('.copy-latex')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const { latex, done } = button.dataset;
    let copied = false;
    try { await navigator.clipboard.writeText(latex); copied = true; } catch { /* no https: the older way */ }
    if (!copied) {
      const box = document.createElement('textarea');
      box.value = latex;
      box.style.cssText = 'position:fixed;opacity:0';
      document.body.append(box);
      box.select();
      copied = document.execCommand('copy');
      box.remove();
      button.focus({ preventScroll: true });
    }
    const said = button.nextElementSibling;
    said.textContent = copied ? done : latex;      // refused by the browser: at least it can be selected
    if (copied) setTimeout(() => { said.textContent = ''; }, 2000);
  });
}
