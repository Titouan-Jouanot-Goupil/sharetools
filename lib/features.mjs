// What .env turns on. Without a word both are off: the site is then only pages, updated by a commit.
export const featuresOf = (env) => ({ contributions: env.CONTRIBUTIONS === 'true', papers: env.PAPERS === 'true' });
