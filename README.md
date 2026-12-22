# ShareTools

A public map of mathematics, in French and English. Nodes are results (theorems, calculations, conjectures). A link goes from a result to one that uses it, and **carries the tools and tricks of the proof**: that is what makes this map different.

First version: about 50 results of first- and second-year university analysis, plus a few famous ones beyond. Later, MathsEditor (a site where people prove results with an AI) will use and extend this map.

| Colour | Meaning |
|---|---|
| White | Proved, and the proof is published and reviewed (article or reference book) |
| Green | Proved and checked by a machine, not yet peer-reviewed; or resting on such a result |
| Yellow | Would be proved if a result it rests on were proved |
| Red | Conjecture: no proof, strong belief that it is true |

- `data/`: the content, one JSON file per result and per tool (format: `docs/DATA.md`)
- `scripts/check.mjs`: checks the content; `scripts/build.mjs`: builds the static site into `out/`
- `site/`: the site's templates, styles and scripts

Commands: `npm run check`, `npm test`, `npm run build`. Dependencies: KaTeX (formulas, rendered at build time) and Cytoscape.js (the map).
