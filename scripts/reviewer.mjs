// node scripts/reviewer.mjs add NAME | remove NAME | list : who may verify contributions.
import { randomBytes } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { hash } from '../server/auth.mjs';

const file = process.env.REVIEWERS_FILE || 'secrets/reviewers';
// The web container runs as another user and must read it: it holds hashes, no token.
const save = async (lines) => { await writeFile(file, [...lines, ''].join('\n')); await chmod(file, 0o644); };
const [action, name] = process.argv.slice(2);
const lines = (await readFile(file, 'utf8').catch(() => '')).split('\n').filter(Boolean);
const others = lines.filter((l) => l.split(' ')[0] !== name);
if (action === 'list') console.log(lines.map((l) => l.split(' ')[0]).join('\n') || 'no reviewer');
else if (!/^[A-Za-z0-9_-]{1,40}$/.test(name ?? '')) { console.error('usage: reviewer.mjs add|remove NAME (letters, digits, - and _), or list'); process.exitCode = 1; }
else if (action === 'add') {
  const token = randomBytes(24).toString('base64url');
  await save([...others, `${name} ${hash(token)}`]);
  console.log(`${name} can review with this token, shown once:\n${token}`);
} else if (action === 'remove') { await save(others); console.log(`${name} removed`); }
