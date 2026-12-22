// Positions of the map, worked out at build time: one row per layer, the same at every build.
import { layers } from './graph.mjs';

const STEP_X = 190;
const STEP_Y = 115;
const MAX_ROW = 7;           // a longer layer is folded into several rows

/** id -> {x, y}. A result is always lower than the results it uses. */
export function positions(nodes) {
  const layer = layers(nodes);
  const users = new Map(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const u of n.uses) users.get(u.node)?.push(n.id);
  const used = new Map(nodes.map((n) => [n.id, n.uses.map((u) => u.node).filter((id) => users.has(id))]));

  const rows = [];
  for (const n of [...nodes].sort((a, b) => a.area.localeCompare(b.area) || a.id.localeCompare(b.id))) (rows[layer.get(n.id)] ??= []).push(n.id);

  // Put each result near its neighbours: average position of the row above, then below, a few times.
  const place = new Map();
  const number = (row) => row.forEach((id, i) => place.set(id, i - (row.length - 1) / 2));
  rows.forEach(number);
  const sortBy = (row, neighbours) => {
    const key = new Map(row.map((id) => {
      const near = neighbours.get(id).map((x) => place.get(x));
      return [id, near.length ? near.reduce((a, b) => a + b, 0) / near.length : place.get(id)];
    }));
    row.sort((a, b) => key.get(a) - key.get(b) || a.localeCompare(b));
    number(row);
  };
  for (let i = 0; i < 8; i += 1) {
    rows.forEach((row) => sortBy(row, used));
    [...rows].reverse().forEach((row) => sortBy(row, users));
  }

  const out = new Map();
  let y = 0;
  for (const row of rows) {
    const lines = Math.ceil(row.length / MAX_ROW);
    for (let l = 0; l < lines; l += 1) {
      const line = row.filter((_, i) => i % lines === l);          // neighbours stay above each other
      const shift = lines > 1 ? (l - (lines - 1) / 2) * (STEP_X / lines) : 0;
      line.forEach((id, i) => out.set(id, { x: Math.round((i - (line.length - 1) / 2) * STEP_X + shift), y }));
      y += STEP_Y;
    }
  }
  return out;
}
