// node scripts/reviewer.mjs add NAME | remove NAME | list : who may verify contributions.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { hash } from '../server/auth.mjs';

const file = process.env.REVIEWERS_FILE || 'secrets/reviewers';
const [action, name] = process.argv.slice(2);
const lines = (await readFile(file, 'utf8').catch(() => '')).split('\n').filter(Boolean);
const others = lines.filter((l) => l.split(' ')[0] !== name);
if (action === 'list') console.log(lines.map((l) => l.split(' ')[0]).join('\n') || 'no reviewer');
else if (!/^[A-Za-z0-9_-]{1,40}$/.test(name ?? '')) { console.error('usage: reviewer.mjs add|remove NAME (letters, digits, - and _), or list'); process.exitCode = 1; }
else if (action === 'add') {
  const token = randomBytes(24).toString('base64url');
  await writeFile(file, [...others, `${name} ${hash(token)}`, ''].join('\n'), { mode: 0o644 });
  console.log(`${name} can review with this token, shown once:\n${token}`);
} else if (action === 'remove') { await writeFile(file, [...others, ''].join('\n'), { mode: 0o644 }); console.log(`${name} removed`); }
