import { analyticsHead } from './core';
import { DISPLAY_FONT, siteFooter, siteHeader, type TPageShell } from './shell';

// Build time only: the 404 page Vercel serves for any unknown path, emitted as 404.html. It keeps the site header and
// footer, so a lost visitor can still go anywhere, but takes no canonical and asks not to be indexed.

const OWN_CSS =
  '.nf{padding-block:clamp(56px,10vw,120px) 0}.nf h1{margin:0 0 20px;font-size:clamp(56px,11vw,128px)}.nf p{color:var(--soft);font-size:19px}.nf__go{display:flex;flex-wrap:wrap;gap:12px;margin:32px 0 56px}.nf__more{display:flex;flex-wrap:wrap;gap:8px}';

const PRODUCTS: [name: string, path: string][] = [
  ['OrbitalSpace', '/projects/orbitalspace/'],
  ['Astrolenz', '/projects/astrolenz/'],
  ['VideoNote', '/projects/videonote/'],
  ['ContextBridge', '/projects/contextbridge/'],
];

export const notFound = ({ css, today }: TPageShell) => `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />${analyticsHead()}
    <title>Page not found | Kshitij Bhatnagar</title>
    <meta name="description" content="This page does not exist. Find Kshitij Bhatnagar's work, products and contact details on the home and about pages." />
    <meta name="robots" content="noindex" />
    <meta name="theme-color" content="#070a14" />
    <link rel="icon" type="image/png" sizes="32x32" href="/icon-32.png" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Geist+Mono:wght@400;500&display=swap" />
    ${DISPLAY_FONT}
    <style>${css}${OWN_CSS}</style>
  </head>
  <body>
    ${siteHeader('/404')}
    <main class="pg nf">
      <div>
        <p class="eyebrow">Error 404</p>
        <h1 class="display">Off track</h1>
        <p>The page you asked for does not exist or has moved.</p>
        <div class="nf__go">
          <a class="btn btn--red" href="/">Back to the home page</a>
          <a class="btn" href="/automations/">Automations</a>
          <a class="btn" href="/about/">About Kshitij Bhatnagar</a>
        </div>
        <p class="eyebrow">Products by Kshitij Bhatnagar</p>
        <ul class="nf__more">${PRODUCTS.map(([name, path]) => `<li><a class="pill" href="${path}">${name}</a></li>`).join('')}</ul>
      </div>
    </main>
    ${siteFooter(today)}
  </body>
</html>
`;
