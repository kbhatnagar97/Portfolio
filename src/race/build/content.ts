// Build time only: the game pages' hero, footer and Start slot templates are prerendered from content, which
// checkContent holds to the content rules before anything is built. The journey page has none of these markers.
import type { Plugin } from 'vite';
import { checkContent } from '../content/check';
import { renderFooter, renderIntro, renderTemplates } from '../content/render';

export const raceContent = (): Plugin => ({
  name: 'race-content',
  buildStart() {
    const problems = checkContent();
    if (problems.length) this.error(`race content:\n${problems.join('\n')}`);
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html
        .replace('<!--race-intro-->', renderIntro())
        .replace('<!--race-footer-->', renderFooter())
        .replace('<!--race-templates-->', renderTemplates()),
  },
});
