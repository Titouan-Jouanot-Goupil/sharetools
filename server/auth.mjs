// Reviewers: a file with one "name sha256(token)" per line (scripts/reviewer.mjs writes it).
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const hash = (token) => createHash('sha256').update(token).digest('hex');

export async function reviewerOf(request, file) {
  const token = /^Bearer (\S{20,200})$/.exec(request.headers.authorization ?? '')?.[1];
  if (!token || !file) return null;
  const lines = await readFile(file, 'utf8').catch(() => '');
  const wanted = Buffer.from(hash(token));
  let found = null;
  for (const line of lines.split('\n')) {
    const [name, digest] = line.trim().split(/\s+/);
    if (digest?.length === 64 && timingSafeEqual(Buffer.from(digest), wanted)) found = name;
  }
  return found;
}
