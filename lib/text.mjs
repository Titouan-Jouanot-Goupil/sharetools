// Texts with formulas: $...$ inline, $$...$$ displayed. KaTeX renders them at build time.
import katex from 'katex';

// Anyone can write a formula: no \href, \includegraphics or HTML in it.
const noTrust = ({ command }) => { throw new Error(`${command} is not allowed`); };
const KATEX = { throwOnError: true, strict: 'error', trust: noTrust, maxSize: 10, maxExpand: 200 };
export const LANGS = ['fr', 'en'];

/** Split a text into {tex, display} and {text} parts. */
export function parts(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ tex: m[1] ?? m[2], display: m[1] !== undefined });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderText(text) {
  const all = parts(text);
  let out = '';
  for (let i = 0; i < all.length; i += 1) {
    const p = all[i];
    if (p.text !== undefined) { out += escapeHtml(p.text); continue; }
    const formula = katex.renderToString(p.tex, { displayMode: p.display, ...KATEX });
    // Punctuation stays on the line of its formula.
    const glued = !p.display && /^[.,;:)]+|^ [;:]/.exec(all[i + 1]?.text ?? '')?.[0];
    if (glued) all[i + 1] = { text: all[i + 1].text.slice(glued.length) };
    out += glued ? `<span class="keep">${formula}${glued.replace(' ', '&nbsp;')}</span>` : formula;
  }
  return out;
}

/** The problems of a text's formulas, as messages. */
export function formulaProblems(text) {
  const problems = [];
  for (const p of parts(text)) {
    if (p.text !== undefined) {
      if (p.text.includes('$')) problems.push('a $ has no partner');
      continue;
    }
    try {
      katex.renderToString(p.tex, { displayMode: p.display, ...KATEX });
    } catch (e) {
      problems.push(`formula "${p.tex}": ${e.message}`);
    }
  }
  return problems;
}
