// The program on the control room's main screen: his five automations as one working board. Pick one, run it, hold it, step through it,
// open any stage to read what it does, knock a stage offline and watch the run find its way round. On a phone the same run is a list read top to bottom.
import { FLOW } from '../../../content.js';
import { createRun } from './run.js';

export const KINDS = { trigger: ['Trigger', '#f3bd63'], source: ['Collect', '#7fe7ff'], ai: ['AI model', null], rule: ['Rules', '#a9a4ff'], human: ['Human', '#ffae42'], output: ['Output', '#6fe39a'], drop: ['Discard', '#ff7a7a'] };
const MISSIONS = [['run', 'Run the pipeline', 100], ['decide', 'Make the human call', 100], ['chaos', 'Knock a stage offline, then run it', 200], ['drag', 'Rewire the board: drag a stage', 50], ['inspect', 'Read every stage', 150]];
const RANKS = [[0, 'Visitor'], [100, 'Operator'], [250, 'Engineer'], [450, 'Architect'], [600, 'Full clearance']];
const READ = 15; // a large board asks for at most this many stages read
const TOP = 54, DOCK = 62, ROW = 60; // heights in the layout: tabs, controls, a stage in the list
const LINES = 8; // log lines kept in view
const PATIENCE = 4; // how many times longer the question waits once a visitor is at the controls

const h = (tag, name, text) => { const el = document.createElement(tag); if (name) el.className = name; if (text !== undefined) el.textContent = text; return el; };
const svg = (tag, name) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); if (name) el.setAttribute('class', name); return el; };
const button = (name, text, press) => { const b = h('button', name, text); b.type = 'button'; b.addEventListener('click', press); return b; };
const number = (v) => v.toLocaleString('en-IN');
const pagesOf = (text, most) => {
  const pages = [];
  let page = '';
  for (const sentence of text.match(/[^.]+\.?\s*/g) || [text]) { if (page && page.length + sentence.length > most) { pages.push(page.trim()); page = ''; } page += sentence; }
  if (page.trim()) pages.push(page.trim());
  return pages;
};

// the line between two stages, as the live lab draws it: straight across, bowing over a stage it skips, turning between the rows
function wire(a, b, kind, col, row) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if ((kind === 'fallback' || kind === 'skip') && Math.abs(dy) < row * 0.2) { const lift = Math.min(row * 0.8, Math.abs(dx) * 0.4); return `M${a.x},${a.y} C${a.x + dx * 0.2},${a.y - lift} ${b.x - dx * 0.2},${b.y - lift} ${b.x},${b.y}`; }
  const slanted = Math.abs(dy) >= row * 0.75 && Math.abs(dx) > col * 1.1;
  if (Math.abs(dx) >= Math.abs(dy) && !slanted) return `M${a.x},${a.y} C${a.x + dx / 2},${a.y} ${b.x - dx / 2},${b.y} ${b.x},${b.y}`;
  return `M${a.x},${a.y} C${a.x},${a.y + dy / 2} ${b.x},${b.y - dy / 2} ${b.x},${b.y}`;
}

export function createScreen({ small, calm, act }) {
  const root = h('section', 'cr');
  root.dataset.mode = small ? 'list' : 'board';
  root.setAttribute('aria-label', 'Control room. Five automations you can run');

  // ---- the parts ----
  const tabs = h('div', 'cr-tabs'), chip = button('cr-chip', '', () => { cleared.hidden = !cleared.hidden; chip.setAttribute('aria-expanded', String(!cleared.hidden)); }), cleared = h('div', 'cr-missions');
  const board = h('div', 'cr-board'), wires = svg('svg', 'cr-wires'), nodes = h('div', 'cr-nodes'), flying = svg('svg', 'cr-flying'), legend = h('p', 'cr-legend');
  const side = h('aside', 'cr-side'), about = h('div', 'cr-about'), reader = h('div', 'cr-reader'), log = h('div', 'cr-log');
  const dock = h('footer', 'cr-dock'), status = h('p', 'cr-status'), question = h('div', 'cr-ask');
  const runButton = button('cr-button cr-run', '', () => (run.running ? run.stop() : run.start())), holdButton = button('cr-button', 'Pause', () => run.pause()), stepButton = button('cr-button', 'Step', () => run.step());
  const resetButton = button('cr-button', 'Reset', () => { run.reset(); places[index] = null; choose(null); draw(); }), pageButton = button('cr-button cr-link', small ? 'Its page' : 'How it is built', () => act({ page: 'automations', at: run.flow.id }));
  const before = button('cr-step', '\u2039', () => select((index + FLOW.length - 1) % FLOW.length)), after = button('cr-step', '\u203a', () => select((index + 1) % FLOW.length)), named = h('p', 'cr-named');
  before.setAttribute('aria-label', 'Previous automation');
  after.setAttribute('aria-label', 'Next automation');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Choose an automation');
  const tabButtons = FLOW.map((flow, i) => { const b = button('cr-tab', flow.name, () => select(i)); tabs.append(b); return b; });
  chip.setAttribute('aria-expanded', 'false');
  cleared.hidden = true;
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', 'Run log');
  question.hidden = reader.hidden = true;
  board.append(wires, nodes, flying, legend, question);
  side.append(about, reader, log);
  dock.append(runButton, holdButton, stepButton, resetButton, status, pageButton);
  const top = h('header', 'cr-top');
  if (small) top.append(before, named, after); else top.append(tabs, chip, cleared);
  const main = h('div', 'cr-main');
  main.append(board, side);
  root.append(top, main, dock, h('div', 'cr-glass'));

  // ---- what it remembers ----
  const runs = FLOW.map((flow) => createRun(flow)), places = FLOW.map(() => null), read = new Set(), done = new Set();
  let index = 0, run = runs[0], chosen = null, page = 0, touched = false, drawn = -1, size = [0, 0], spots = {}, col = 1, row = 1, measure = new Map(), dots = [], toast = '', toastLeft = 0, dragged = null, asked = null, pulse = -9, passed = 0;

  const xp = () => MISSIONS.reduce((sum, [id, , worth]) => sum + (done.has(id) ? worth : 0), 0);
  const complete = (id) => { if (done.has(id) || !touched) return; done.add(id); const m = MISSIONS.find(([key]) => key === id); toast = `Mission complete: ${m[1]}. +${m[2]} XP`; toastLeft = 3.2; drawn = -1; };

  // ---- laying a workflow out ----
  const layout = () => {
    const [W, H] = size, flow = run.flow;
    spots = {};
    if (small) { flow.nodes.forEach((n, i) => { spots[n.id] = { x: 22, y: i * ROW + ROW / 2 }; }); return; }
    const sideWide = Math.min(330, Math.max(270, W * 0.27)), w = W - sideWide - 2, hh = H - TOP - DOCK - 30, xs = flow.nodes.map((n) => n.at[0]), ys = flow.nodes.map((n) => n.at[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cols = Math.round((x1 - x0) / 250) + 1, rows = Math.round((y1 - y0) / 200) + 1;
    col = (w - 16) / cols;
    row = (hh - 12) / rows;
    const wide = Math.min(168, col - 12);
    root.style.setProperty('--node', `${wide.toFixed(0)}px`);
    for (const n of flow.nodes) spots[n.id] = places[index]?.[n.id] || { x: 8 + col / 2 + ((n.at[0] - x0) / 250) * col, y: 6 + row / 2 + ((n.at[1] - y0) / 200) * row };
  };
  const pathOf = (from, to) => wire(spots[from], spots[to], run.flow.edges.find(([a, b]) => a === from && b === to)?.[2], col, row);

  // ---- building the board of one workflow ----
  const build = () => {
    const flow = run.flow;
    root.style.setProperty('--flow', flow.accent);
    layout();
    nodes.textContent = '';
    wires.textContent = '';
    flying.textContent = '';
    measure = new Map();
    dots = [];
    flow.nodes.forEach((n, i) => {
      const b = button(`cr-node cr-node--${n.kind}`, '', () => { if (dragged === n.id) { dragged = null; return; } choose(chosen === n.id ? null : n.id); });
      b.dataset.id = n.id;
      b.style.setProperty('--c', KINDS[n.kind][1] || flow.accent);
      b.append(h('span', 'cr-node-n', String(i + 1).padStart(2, '0')), h('span', 'cr-node-label', n.label));
      if (small) b.append(h('span', 'cr-node-sub', n.sub));
      b.setAttribute('aria-label', `Stage ${i + 1}, ${KINDS[n.kind][0]}: ${n.label}. ${n.sub}. Press to read what it does`);
      if (!small) { b.addEventListener('pointerdown', (e) => grab(e, n.id)); b.addEventListener('keydown', (e) => nudge(e, n.id)); b.addEventListener('pointerenter', () => { hint = n; drawn = -1; }); b.addEventListener('pointerleave', () => { if (hint === n) { hint = null; drawn = -1; } }); }
      nodes.append(b);
    });
    if (!small) for (const [a, b, kind] of flow.edges) { const p = svg('path', `cr-edge cr-edge--${kind || 'main'}`); p.dataset.a = a; p.dataset.b = b; wires.append(p); }
    legend.textContent = '';
    for (const [kind, [label, color]] of Object.entries(KINDS)) { const count = flow.nodes.filter((n) => n.kind === kind).length; if (count) { const item = h('span', '', `${label} ${count}`); item.style.setProperty('--c', color || flow.accent); legend.append(item); } }
    about.textContent = '';
    const stats = h('dl', 'cr-stats');
    for (const s of flow.stats) { const cell = h('div'); cell.append(h('dd', '', number(s.value)), h('dt', '', s.label)); stats.append(cell); }
    about.append(h('p', 'cr-live', `live \u00b7 ${flow.cadence}`), h('h3', 'cr-name', flow.name), h('p', 'cr-line', flow.tagline), stats);
    named.textContent = `${flow.name}  ${index + 1}/${FLOW.length}`;
    tabButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    place();
    drawn = -1;
  };
  // put every stage and line where the layout says
  const place = () => {
    measure.clear();
    for (const b of nodes.children) { const s = spots[b.dataset.id]; if (!small) b.style.transform = `translate(${(s.x).toFixed(1)}px, ${(s.y).toFixed(1)}px) translate(-50%, -50%)`; }
    for (const p of wires.children) p.setAttribute('d', pathOf(p.dataset.a, p.dataset.b));
  };

  // ---- reading one stage ----
  let hint = null;
  const choose = (id) => {
    chosen = id;
    page = 0;
    if (id) { read.add(`${index}:${id}`); if ([...read].filter((key) => key.startsWith(`${index}:`)).length >= Math.min(READ, run.flow.nodes.length)) complete('inspect'); }
    drawn = -1;
  };
  const drawReader = () => {
    const n = chosen && run.byId[chosen];
    reader.hidden = !n;
    about.hidden = !!n && !small;
    if (!n) return;
    const flow = run.flow, pages = pagesOf(n.body, small ? 300 : 430), off = run.offline.has(n.id), links = h('div', 'cr-next');
    reader.textContent = '';
    reader.style.setProperty('--c', KINDS[n.kind][1] || flow.accent);
    const close = button('cr-close', 'Close', () => choose(null));
    reader.append(close, h('p', 'cr-live', `Stage ${flow.nodes.indexOf(n) + 1} of ${flow.nodes.length} \u00b7 ${KINDS[n.kind][0]}`), h('h3', 'cr-name', n.label), h('p', 'cr-line', n.sub), h('p', 'cr-body', pages[Math.min(page, pages.length - 1)]));
    if (pages.length > 1) reader.append(button('cr-button', `More, ${(page % pages.length) + 1} of ${pages.length}`, () => { page = (page + 1) % pages.length; drawn = -1; }));
    if (n.fallback) {
      const test = h('div', 'cr-chaos');
      test.append(h('p', 'cr-live', 'Chaos test'), h('p', 'cr-body', `If this goes down: ${n.fallback.log}.`), button(`cr-button${off ? ' is-on' : ''}`, off ? 'Bring it back online' : 'Knock it offline', () => run.setOffline(n.id, !off)));
      reader.append(test);
    }
    for (const [, to] of flow.edges.filter(([a]) => a === n.id)) links.append(button('cr-button', `To ${run.byId[to].label}`, () => choose(to)));
    reader.append(links);
  };

  // ---- drawing what the run is doing ----
  const draw = () => {
    drawn = run.version;
    const flow = run.flow, asking = run.ask?.node;
    for (const b of nodes.children) {
      const id = b.dataset.id;
      b.classList.toggle('is-hot', run.hot.has(id));
      b.classList.toggle('is-visited', run.visited.has(id));
      b.classList.toggle('is-offline', run.offline.has(id));
      b.classList.toggle('is-chosen', chosen === id);
      b.classList.toggle('is-asking', asking === id);
      b.classList.toggle('is-read', read.has(`${index}:${id}`));
    }
    for (const p of wires.children) { p.classList.toggle('is-live', run.visited.has(p.dataset.a) && run.visited.has(p.dataset.b)); p.classList.toggle('is-dead', run.offline.has(p.dataset.a) || run.offline.has(p.dataset.b)); }
    root.classList.toggle('is-running', run.running && !run.paused);
    runButton.textContent = run.running ? (flow.loop ? (small ? 'Stop' : 'Stop the loop') : 'Running') : run.runs ? (small ? 'Run again' : 'Run it again') : small ? 'Run' : 'Run the pipeline';
    holdButton.textContent = run.paused ? 'Resume' : 'Pause';
    holdButton.disabled = !run.running;
    status.textContent = toastLeft > 0 ? toast : hint ? `${KINDS[hint.kind][0]} \u00b7 ${hint.label}: ${hint.sub}` : run.paused ? `Held at stage ${run.stage} of ${flow.run.length}. Step goes one stage on` : run.running ? `Run ${run.runs + 1} \u00b7 stage ${run.stage} of ${flow.run.length}` : 'Standing by. Run it and watch the data move';
    const rank = RANKS.findLast(([least]) => xp() >= least)[1];
    chip.textContent = `Clearance \u00b7 ${rank} \u00b7 ${xp()} XP`;
    cleared.textContent = '';
    for (const [id, label, worth] of MISSIONS) cleared.append(h('p', done.has(id) ? 'is-done' : '', `${done.has(id) ? 'Done' : `+${worth}`}  ${label}`));
    log.textContent = '';
    for (const line of run.log.slice(small ? -3 : -LINES)) { const p = h('p', line.tone ? `is-${line.tone}` : ''); p.append(h('span', '', `T+${line.t.toFixed(2).padStart(5, '0')}`), line.text); log.append(p); }
    if (!run.log.length) log.append(h('p', 'is-sys', 'Standing by.'));
    // the human question
    if (run.ask !== asked) {
      asked = run.ask;
      question.hidden = !asked;
      question.textContent = '';
      if (asked) {
        const choices = h('div', 'cr-choices');
        asked.choices.forEach((c, i) => choices.append(button(`cr-button${i ? '' : ' is-first'}`, c.label, () => { run.choose(c); complete('decide'); })));
        question.append(h('p', 'cr-live', `Incoming \u00b7 ${run.byId[asked.node].label}`), h('p', 'cr-prompt', asked.prompt), choices, h('p', 'cr-auto', ''));
      }
    }
    drawReader();
    if (small && run.at && spots[run.at]) nodes.style.transform = `translateY(${Math.min(0, Math.max(-(flow.nodes.length * ROW - listHigh()), listHigh() * 0.4 - spots[run.at].y)).toFixed(0)}px)`;
  };
  const listHigh = () => Math.max(120, size[1] - TOP - DOCK - 150);

  // ---- messages on the move ----
  const fly = () => {
    while (dots.length < run.packets.length) { const g = svg('g', 'cr-dot'); g.append(svg('circle'), svg('circle')); g.firstChild.setAttribute('r', '11'); g.lastChild.setAttribute('r', '5'); flying.append(g); dots.push(g); }
    dots.forEach((g, i) => {
      const p = run.packets[i];
      if (!p || !spots[p.from] || !spots[p.to] || p.from === p.to) { g.style.display = 'none'; return; }
      const k = p.k * p.k * (3 - 2 * p.k);
      let x, y;
      if (small) { x = spots[p.from].x; y = spots[p.from].y + (spots[p.to].y - spots[p.from].y) * k; }
      else {
        const key = `${p.from}>${p.to}`;
        if (!measure.has(key)) { const path = svg('path'); path.setAttribute('d', pathOf(p.from, p.to)); measure.set(key, [path, path.getTotalLength()]); }
        const [path, long] = measure.get(key), at = path.getPointAtLength(long * k);
        x = at.x; y = at.y;
      }
      g.style.display = '';
      g.setAttribute('class', `cr-dot is-${p.tone}`);
      g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    });
  };

  // ---- hands on the board ----
  const grab = (e, id) => {
    if (e.pointerType !== 'mouse' || e.button) return;
    const from = [e.clientX, e.clientY], start = { ...spots[id] }, box = board.getBoundingClientRect(), scale = board.offsetWidth / box.width;
    const drag = (ev) => {
      const dx = (ev.clientX - from[0]) * scale, dy = (ev.clientY - from[1]) * scale;
      if (!dragged && Math.hypot(dx, dy) < 6) return;
      dragged = id;
      places[index] = { ...spots, [id]: { x: Math.min(board.offsetWidth - 40, Math.max(40, start.x + dx)), y: Math.min(board.offsetHeight - 50, Math.max(24, start.y + dy)) } };
      spots = places[index];
      place();
    };
    const drop = () => { removeEventListener('pointermove', drag); removeEventListener('pointerup', drop); if (dragged) complete('drag'); };
    addEventListener('pointermove', drag);
    addEventListener('pointerup', drop);
  };
  const nudge = (e, id) => {
    const way = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (!way) return;
    e.preventDefault();
    places[index] = { ...spots, [id]: { x: spots[id].x + way[0], y: spots[id].y + way[1] } };
    spots = places[index];
    place();
    complete('drag');
  };
  const select = (i, byHand = true) => {
    if (i === index && byHand) return;
    run.stop();
    index = i;
    run = runs[i];
    chosen = null;
    hint = null;
    asked = null;
    question.hidden = true;
    build();
    if (!calm) run.start();
  };
  const touch = () => { touched = true; };
  root.addEventListener('pointerdown', touch);
  root.addEventListener('keydown', touch);

  build();
  return {
    element: root,
    get run() { return run; },
    get index() { return index; },
    get touched() { return touched; },
    get pulse() { return pulse; },
    get passed() { return passed; },
    spots: () => spots,
    size: () => size,
    // the layout's size in pixels, once the camera has settled in front of the screen
    fit(w, hh) {
      if (Math.abs(w - size[0]) < 2 && Math.abs(hh - size[1]) < 2) return;
      size = [Math.round(w), Math.round(hh)];
      root.style.width = `${size[0]}px`;
      root.style.height = `${size[1]}px`;
      layout();
      place();
      drawn = -1;
    },
    // scroll picks the workflow until a visitor touches the screen
    // a visitor chose this one, on a side monitor
    pick(i) { touched = true; select(i); },
    steer(i) { if (!touched && i !== index) select(i, false); },
    // a picture that stands still shows a run half way through
    warm(seconds) { run.start(); for (let i = 0; i < seconds * 10; i++) run.tick(0.1); run.pause(true); },
    tick(dt, t) {
      if (!touched && !run.running && !calm && run.runs === 0) run.start();
      run.patience = touched ? PATIENCE : 1;
      const stage = run.at;
      run.tick(dt);
      if (run.at !== stage) { pulse = t; passed++; }
      if (run.runs && touched) complete('run');
      if (run.runs && run.chaos && touched) complete('chaos');
      if (toastLeft > 0) { toastLeft -= dt; if (toastLeft <= 0) drawn = -1; }
    },
    show() {
      if (drawn !== run.version) draw();
      fly();
      if (run.ask && !question.hidden) { const left = Math.ceil(run.secondsToAnswer()), note = question.lastChild, text = `Picks \u201c${run.ask.choices[0].label}\u201d by itself in ${Math.max(0, left)} s`; if (note.textContent !== text) note.textContent = text; }
    },
  };
}
