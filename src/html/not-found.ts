import { analyticsHead } from './core';

// Build time only: the 404 page Vercel serves for any unknown path, emitted as 404.html.

export const notFound = () => `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />${analyticsHead()}
    <title>Page not found | Kshitij Bhatnagar</title>
    <meta name="description" content="This page does not exist. Find Kshitij Bhatnagar's work, products and contact details on the home and about pages." />
    <meta name="robots" content="noindex" />
    <meta name="theme-color" content="#0b0a09" />
    <link rel="icon" type="image/png" sizes="32x32" href="/icon-32.png" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <style>
      :root{--bg:#0b0a09;--text:#f2ebe1;--muted:#a89e92;--gold:#f0b44c;--line:rgba(255,240,225,.1);--sans:'Geist',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;--serif:'Instrument Serif',Georgia,serif;--mono:'Geist Mono',ui-monospace,'SF Mono',Menlo,monospace}
      *{box-sizing:border-box}html{color-scheme:dark;-webkit-text-size-adjust:100%}
      body{margin:0;background:var(--bg);color:var(--text);font:400 17px/1.65 var(--sans);overflow-wrap:anywhere}
      .wrap{max-width:760px;margin:0 auto;padding:0 16px}
      a{color:var(--gold);text-underline-offset:3px}a:hover{color:var(--text)}
      a:focus-visible{outline:2px solid var(--gold);outline-offset:3px;border-radius:2px}
      .eyebrow{font:500 12px/1.5 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--gold);margin:64px 0 4px}
      h1{font:400 clamp(48px,12vw,84px)/1 var(--serif);letter-spacing:-.01em;margin:0 0 16px}
      h2{font:400 clamp(24px,5vw,30px)/1.2 var(--serif);margin:40px 0 8px;padding-top:24px;border-top:1px solid var(--line)}
      p{margin:0 0 16px;color:var(--muted)}ul{padding-left:20px;margin:0 0 16px}li{margin:6px 0}
      .cta{display:flex;flex-wrap:wrap;gap:12px;margin:28px 0}
      .btn{display:inline-block;padding:10px 18px;border:1px solid rgba(255,240,225,.22);border-radius:999px;text-decoration:none}
      .btn--solid{background:var(--gold);border-color:var(--gold);color:var(--bg)}.btn--solid:hover{color:var(--bg);background:var(--text)}
    </style>
  </head>
  <body>
    <main class="wrap">
      <p class="eyebrow">Error 404</p>
      <h1>Page not found</h1>
      <p>The page you asked for does not exist or has moved.</p>
      <div class="cta">
        <a class="btn btn--solid" href="/">Go to the home page</a>
        <a class="btn" href="/case-studies/">Case studies</a>
        <a class="btn" href="/about/">About Kshitij Bhatnagar</a>
      </div>
      <h2>Some of his products</h2>
      <ul>
        <li><a href="/projects/orbitalspace/">OrbitalSpace</a></li>
        <li><a href="/projects/astrolenz/">Astrolenz</a></li>
        <li><a href="/projects/videonote/">VideoNote</a></li>
        <li><a href="/projects/contextbridge/">ContextBridge</a></li>
      </ul>
    </main>
  </body>
</html>
`;
