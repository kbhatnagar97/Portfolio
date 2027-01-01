// Build time only: the day the words of the site last changed, which every page and the sitemap state.
const CONTENT_FILES = 'src/content home/index.html home/quote/index.html home/shop/catalogue.js';

export const buildDay = () => new Date().toISOString().slice(0, 10);

// no @types/node in this repo, so the one node builtin loads untyped
export const contentDay = async () => {
  try {
    const cp = (await import('node:child_process' as string)) as { execSync: (cmd: string) => { toString(): string } };
    return cp.execSync(`git log -1 --format=%cs -- ${CONTENT_FILES}`).toString().trim() || buildDay();
  } catch {
    return buildDay();
  }
};
