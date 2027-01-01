// Serves the home on this computer only, unbuilt: node home/tools/serve.mjs [port]. With DIST=dist it serves the built site instead.
// Open /?bench and that tab takes orders from the command line, so the page can photograph and time itself. look.mjs sends them.
// The bench opens the page in frames of any size and throws them away when nobody asks for a while. /?lab does the same inside the whole page.
// Pictures land in the folder named by SHOTS, or in the system's temporary folder.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SITE = join(HERE, '../..');
// where a file may lie, in this order
const ROOTS = (process.env.DIST ? [process.env.DIST] : ['home', 'home/public', 'public', 'node_modules']).map((folder) => normalize(join(SITE, folder) + sep));
// a browser cannot find "three" by its name without this. The build needs no such help
const THREE_AT = '<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/examples/jsm/":"/three/examples/jsm/"}}</script>';
const PORT = Number(process.argv[2]) || 4173;
const SHOTS = process.env.SHOTS || join(tmpdir(), 'orbit-shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.txt': 'text/plain', '.png': 'image/png', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2' };
const ORDER_TIMEOUT = 110_000;

const waiting = []; // orders nobody has picked up yet
const answers = new Map(); // order id to the request that is waiting for its answer
let page = null; // the lab page's open request for its next order
let nextId = 1;
let newest = 0; // when the newest lab page was opened. Only that one gets orders

const body = async (req) => {
  const parts = [];
  for await (const part of req) parts.push(part);
  return Buffer.concat(parts);
};
const reply = (res, code, text, type = 'text/plain') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(text);
};
const handOver = () => {
  if (!page || !waiting.length) return;
  const res = page;
  page = null;
  reply(res, 200, JSON.stringify(waiting.shift()), 'application/json');
};

async function lab(req, res, url) {
  // another website cannot send this header without asking first, and we never say yes
  if (req.headers['x-lab'] !== '1') return reply(res, 403, 'lab only');
  if (url.pathname === '/__do') {
    const id = nextId++;
    waiting.push({ id, code: String(await body(req)) });
    answers.set(id, res);
    // whoever asked has gone, so the page need not start on it
    res.on('close', () => { const at = waiting.findIndex((order) => order.id === id); if (at >= 0) waiting.splice(at, 1); });
    setTimeout(() => answers.delete(id) && reply(res, 504, 'no answer from the page'), ORDER_TIMEOUT).unref();
    return handOver();
  }
  if (url.pathname === '/__next') {
    const born = Number(url.searchParams.get('born'));
    // an older tab would take orders and use the graphics chip, so it empties itself
    const retire = (old) => reply(old, 200, JSON.stringify({ id: 0, code: "location.replace('about:blank')" }), 'application/json');
    if (born < newest) return retire(res);
    if (page && born > newest) retire(page);
    newest = born;
    page = res;
    req.on('close', () => page === res && (page = null));
    return handOver();
  }
  if (url.pathname === '/__answer') {
    const id = Number(url.searchParams.get('id'));
    const asked = answers.get(id);
    answers.delete(id);
    if (asked) reply(asked, 200, String(await body(req)) + '\n');
    return reply(res, 200, 'ok');
  }
  if (url.pathname === '/__shot') {
    const file = join(SHOTS, basename(url.searchParams.get('name') || 'shot') + (url.searchParams.has('sound') ? '.wav' : '.jpg'));
    await mkdir(SHOTS, { recursive: true });
    await writeFile(file, await body(req));
    return reply(res, 200, file);
  }
  return reply(res, 404, 'no such order');
}

async function file(req, res, url) {
  const asked = decodeURIComponent(url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
  let path, info;
  for (const root of ROOTS) {
    path = normalize(join(root, asked));
    if (!path.startsWith(root)) return reply(res, 403, 'outside');
    info = await stat(path).catch(() => null);
    if (info?.isFile()) break;
  }
  if (!info?.isFile()) return reply(res, 404, 'not found');
  const type = TYPES[extname(path)] || 'application/octet-stream';
  const isBench = url.searchParams.has('bench'), isLab = isBench || url.searchParams.has('lab');
  if (type === 'text/html') {
    const script = async (name, kind = '') => `<script${kind}>${await readFile(join(HERE, name))}</script>`;
    let html = String(await readFile(isBench ? join(HERE, 'bench.html') : path));
    if (!process.env.DIST) html = html.replace('<head>', '<head>' + THREE_AT);
    if (isLab || url.searchParams.has('frame')) html = html.replace('<head>', '<head>' + (await script('steady.js')));
    if (isLab) html = html.replace('</body>', (await script('lab.js', ' type="module"')) + '</body>');
    return reply(res, 200, html, type);
  }
  // films ask for one stretch of the file at a time
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const from = range ? Number(range[1]) : 0;
  const to = range && range[2] ? Number(range[2]) : info.size - 1;
  res.writeHead(range ? 206 : 200, { 'content-type': type, 'content-length': to - from + 1, 'accept-ranges': 'bytes', 'cache-control': process.env.DIST ? 'max-age=600' : 'no-store', ...(range && { 'content-range': `bytes ${from}-${to}/${info.size}` }) });
  createReadStream(path, { start: from, end: to }).pipe(res);
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  (url.pathname.startsWith('/__') ? lab : file)(req, res, url).catch((err) => reply(res, 500, String(err)));
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/  pictures in ${SHOTS}`));
