# The content format

One file per result, `data/nodes/<id>.json`. Copy `monotone-convergence.json` as a model.

| Field | Content |
|---|---|
| `id` | the file name; lowercase, digits, dashes. Planned ids: `data/plan.json` |
| `kind` | `axiom`, `definition`, `theorem`, `calculation` or `conjecture` |
| `area` | `sequences`, `functions`, `series`, `integrals` or `beyond` |
| `level` | `L1`, `L2`, `L3` or `research` |
| `title`, `statement`, `proof_idea` | `{"fr": ..., "en": ...}`; formulas in LaTeX between `$...$` (`$$...$$` for a displayed one). The statement gives every hypothesis. The proof idea is 2 to 6 sentences, in your own words, never copied. For a conjecture it says why people believe it |
| `evidence` | `peer` (reviewed proof), `machine` (proof checked by a proof assistant, no peer review yet), `conditional` (proof that assumes an unproved result), `conjecture` |
| `sources` | at least one `{"title", "url", "kind"}`; `kind`: `article`, `book`, `encyclopedia` or `formal`. The author of the file opened the page and it states this result |
| `uses` | the results the proof rests on: `{"node": id, "tools": [ids of data/tools], "how": {"fr", "en"}}`. At least one tool; `how` is one sentence saying what the used result brings. A result needed only to state this one (a conjecture has no proof) uses the tool `needed-by-statement` |
| `contribution` | only for a contribution from the site, written by the publisher: `{"by": names, "verified": date}` |

One file per tool or trick, `data/tools/<id>.json`: `id`, `name` and optionally `description` (`{"fr", "en"}`). Reuse a tool before adding one.

## Colour of a result (computed, never written)

1. `conjecture` → red.
2. `conditional`, or a used result is yellow or red → yellow.
3. `machine`, or a used result is green → green.
4. `peer` → white.

## Checks

`npm run check` fails on: a missing or unknown field, a value outside its list, a missing language, a formula KaTeX cannot read, an unknown tool, a used result that neither exists nor is planned, a cycle, a `conditional` result with no yellow or red result in `uses`, a source without an https URL. A planned result not written yet is a warning, and an error with `--strict`.
