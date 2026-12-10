import { createElement, StrictMode, type ComponentType } from 'react';
import react from '@vitejs/plugin-react';
import { caseCards } from '../cases/build/plugin';
import { automationCards } from './automation-cards';
import { withSsr } from './ssr';

// Build time only. The home and the race journey are React pages whose markup is rendered at build: React hydrates the
// same DOM, so crawlers and no-JS readers get the real page, not a copy.

const ROOT = '<div id="root"></div>';

/** The markup of the app module at appUrl (a default exported component), rendered the way the browser bundle sees it. */
export const renderApp = (root: string, appUrl: string) =>
  withSsr(root, [react(), automationCards(), caseCards()], async (load) => {
    const { renderToString } = await import('react-dom/server');
    const { default: App } = (await load(appUrl)) as { default: ComponentType };
    return renderToString(createElement(StrictMode, null, createElement(App)));
  });

/** The page with its #root filled. Throws instead of shipping an empty page: a failed build keeps the last deploy live. */
export const mountMarkup = (html: string, markup: string, name: string) => {
  if (!/<h1[^>]*>[\s\S]*Kshitij[\s\S]*<\/h1>/.test(markup)) throw new Error(`${name}: the prerendered page has no h1`);
  if (!html.includes(ROOT)) throw new Error(`${name}: #root placeholder not found`);
  // React emits resource hints (image and font preloads) ahead of the tree; they work best in the head
  const hints = markup.match(/^(?:<link [^>]*\/>)*/)?.[0] ?? '';
  return html.replace('</head>', () => `${hints}</head>`).replace(ROOT, () => `<div id="root">${markup.slice(hints.length)}</div>`);
};
