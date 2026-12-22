// Texts with formulas: $...$ inline, $$...$$ displayed. KaTeX renders them at build time.
import katex from 'katex';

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
  return parts(text).map((p) => (p.text !== undefined
    ? escapeHtml(p.text)
    : katex.renderToString(p.tex, { displayMode: p.display, throwOnError: true, strict: 'error' }))).join('');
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
      katex.renderToString(p.tex, { displayMode: p.display, throwOnError: true, strict: 'error' });
    } catch (e) {
      problems.push(`formula "${p.tex}": ${e.message}`);
    }
  }
  return problems;
}
