# ShareTools

A public map of mathematics, in French and English. Nodes are results (theorems, calculations, conjectures). A link goes from a result to one that uses it, and **carries the tools and tricks of the proof**: that is what makes this map different.

First version: about 50 results of first- and second-year university analysis, plus a few famous ones beyond. Later, MathsEditor (a site where people prove results with an AI) will use and extend this map.

| Colour | Meaning |
|---|---|
| White | Proved, and the proof is published and reviewed (article or reference book) |
| Green | Proved and checked by a machine, not yet peer-reviewed; or resting on such a result |
| Yellow | Would be proved if a result it rests on were proved |
| Red | Conjecture: no proof, strong belief that it is true |

## How it is updated

The site is static: its content is `data/`, and an update is a commit there. Two features are in the code but **off**; `.env` turns each one on (then `docker compose up -d --build`):

- `PAPERS=true`: once a week the server looks up recent journal articles on each result in [zbMATH Open](https://zbmath.org/) and lists them on its page. It adds reading, nothing else: a result, a proof or a colour only changes by a commit.
- `CONTRIBUTIONS=true`: anyone can propose a result or a change on the site; a reviewer verifies it, and the publisher commits it here.

How to host it: `docs/DEPLOY.md`.

## Licences

- **Content** (`data/`: results, tools and their explanations): [CC BY-SA 4.0](LICENSE-CONTENT). Reuse it by crediting ShareTools and its contributors, and share what you adapt under the same licence. Whoever contributes accepts this licence. The lists of papers come from zbMATH Open, under the same licence.
- **Code** (everything else): [MIT](LICENSE).

KaTeX and Cytoscape.js are under their own MIT licences.

## Files

- `data/`: the content, one JSON file per result and per tool (format: `docs/DATA.md`)
- `scripts/check.mjs`: checks the content; `scripts/build.mjs`: builds the static site into `out/`
- `server/`: the public server, the weekly look-up of papers, and the contributions (reviews, publisher)
- `site/`: the site's templates, styles and scripts. A result's panel lists everything it rests on as a reading list (`readingList` in `lib/graph.mjs`).

Commands: `npm run check`, `npm test`, `npm run build`. Dependencies: KaTeX (formulas, rendered at build time) and Cytoscape.js (the map).
