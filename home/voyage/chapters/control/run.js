// One workflow, running. The run is written as a list of small moves that can be played, held and stepped through one stage at a time.
// It follows the live site's lab: the same order of stages, the same side branches, the same fallbacks when a stage is knocked offline, the same human question.
const HOP = 0.72, BEAT = 0.5, FLASH = 0.9; // seconds a message travels, one beat of waiting, and a stage stays lit
const ANSWER = 3.4; // seconds before the room answers the human question by itself
const KEPT = 60; // lines of the log

const move = (kind, more) => ({ kind, ...more });

// every move of a run, in order. A question hands back the choice that was made
function* moves(flow, byId, offline) {
  const edgeKind = (from, to) => flow.edges.find(([a, b]) => a === from && b === to)?.[2];
  for (let n = 1; ; n++) {
    yield move('log', { text: `Run ${n} started`, tone: 'sys', fresh: true });
    let at, chaos = false, stopped = false, rerouted = false;
    for (let i = 0; i < flow.run.length; i++) {
      const step = flow.run[i], fallback = byId[step.node].fallback;
      if (offline.has(step.node) && fallback) {
        chaos = true;
        // a way round that leads to a later stage of this run jumps there, along that stage's own line
        const ahead = fallback.via && fallback.then !== 'end' ? flow.run.findIndex((s, k) => k > i && s.node === fallback.via) : -1;
        if (fallback.via && ahead < 0) { if (at) yield move('hop', { from: at, to: fallback.via, tone: 'alt' }); yield move('arrive', { node: fallback.via }); at = fallback.via; }
        yield move('log', { text: fallback.log, tone: 'alt' });
        if (ahead >= 0) { i = ahead - 1; rerouted = true; continue; }
        if (fallback.then !== 'end') continue;
        stopped = true;
        break;
      }
      if (at) yield move('hop', { from: at, to: step.node, tone: rerouted || edgeKind(at, step.node) === 'fallback' ? 'alt' : 'go' });
      rerouted = false;
      yield move('arrive', { node: step.node, text: step.log, stage: i + 1 });
      for (const b of step.branches || []) yield move('side', { from: step.node, to: b.to, text: b.log, tone: b.tone ?? (byId[b.to].kind === 'drop' ? 'drop' : 'go') });
      at = step.node;
      if (step.ask) {
        let choice, again;
        do {
          again = false;
          choice = yield move('ask', { node: step.node, ask: step.ask });
          yield move('log', { text: choice.log, tone: choice.tone });
          for (const hop of choice.route) {
            const way = byId[hop.node].fallback;
            // a stage on the chosen route that is offline takes its way round. One that leads back to the question asks again
            if (offline.has(hop.node) && way?.via) {
              chaos = true;
              yield move('hop', { from: at, to: hop.node, tone: 'alt' });
              yield move('arrive', { node: hop.node, text: way.log, tone: 'alt' });
              yield move('hop', { from: hop.node, to: way.via, tone: 'alt' });
              yield move('arrive', { node: way.via });
              at = way.via;
              again = at === step.node;
              break;
            }
            yield move('hop', { from: at, to: hop.node, tone: 'ok' });
            yield move('arrive', { node: hop.node, text: hop.log, tone: 'ok' });
            at = hop.node;
          }
        } while (choice.then === 'again' || again);
        if (choice.then !== 'next') break;
      }
      yield move('wait', { beats: 0.5 });
    }
    yield move('wait', { beats: 1 });
    yield move('log', { text: stopped ? 'Run stopped safely. The fallback held' : chaos ? 'Run complete. The fallback held' : 'Run complete', tone: 'sys' });
    yield move('ran', { chaos });
    if (!flow.loop) return;
    yield move('log', { text: flow.loop, tone: 'sys' });
    yield move('wait', { beats: 4 });
    yield move('clear');
  }
}

export function createRun(flow, { quick = false } = {}) {
  const byId = Object.fromEntries(flow.nodes.map((n) => [n.id, n])), offline = new Set();
  // what the screen shows. `version` goes up whenever something other than a message's place changed
  const run = { flow, byId, offline, visited: new Set(), hot: new Map(), packets: [], log: [], ask: null, running: false, paused: false, runs: 0, stage: 0, clock: 0, version: 0, auto: true, patience: 1, chaos: false, answered: false };
  let script = null, waiting = 0, main = null, stepping = false, answer = null, countdown = 0;
  const say = (text, tone) => { run.log.push({ t: run.clock, text, tone }); if (run.log.length > KEPT) run.log.shift(); };
  const light = (node) => { run.visited.add(node); run.hot.set(node, FLASH); };

  const next = (reply) => {
    for (;;) {
      const { value: m, done } = script.next(reply);
      reply = undefined;
      run.version++;
      if (done) { run.running = false; script = null; return; }
      if (m.kind === 'log') { if (m.fresh) { run.clock = 0; run.log.length = 0; } say(m.text, m.tone); continue; }
      if (m.kind === 'side') { run.packets.push({ from: m.from, to: m.to, tone: m.tone, k: 0, text: m.text }); continue; }
      if (m.kind === 'ran') { run.runs++; run.chaos = m.chaos; continue; }
      if (m.kind === 'clear') { run.visited.clear(); run.stage = 0; continue; }
      if (m.kind === 'arrive') {
        light(m.node);
        run.at = m.node;
        if (m.stage) run.stage = m.stage;
        if (m.text) say(m.text, m.tone);
        if (stepping) { stepping = false; run.paused = true; }
        continue;
      }
      if (m.kind === 'hop') { main = { from: m.from, to: m.to, tone: m.tone, k: 0 }; run.packets.push(main); return; }
      if (m.kind === 'wait') { waiting = m.beats * BEAT; return; }
      if (m.kind === 'ask') { run.ask = { node: m.node, ...m.ask }; countdown = ANSWER; answer = null; return; }
    }
  };

  Object.assign(run, {
    start() {
      if (run.running) return;
      script = moves(flow, byId, offline);
      Object.assign(run, { running: true, paused: false, stage: 0, ask: null });
      run.visited.clear();
      run.packets.length = 0;
      main = null;
      waiting = 0;
      next();
    },
    stop() { script = null; main = null; waiting = 0; Object.assign(run, { running: false, paused: false, ask: null }); run.packets.length = 0; run.version++; },
    pause(on = !run.paused) { if (run.running) { run.paused = on; run.version++; } },
    // one stage further, then hold
    step() { if (!run.running) run.start(); stepping = true; run.paused = false; run.version++; },
    reset() { run.stop(); run.visited.clear(); offline.clear(); run.log.length = 0; run.stage = 0; run.version++; },
    choose(choice, byHand = true) { if (!run.ask) return; answer = choice; if (byHand) run.answered = true; },
    setOffline(id, off) { if (off) offline.add(id); else offline.delete(id); run.version++; },
    secondsToAnswer: () => countdown * run.patience,
    tick(dt) {
      for (const [id, left] of run.hot) { if (left <= dt) { run.hot.delete(id); run.version++; } else run.hot.set(id, left - dt); }
      if (!run.running || run.paused) return;
      run.clock += dt;
      const speed = quick ? 1e3 : 1;
      for (let i = run.packets.length - 1; i >= 0; i--) {
        const p = run.packets[i];
        p.k += (dt / HOP) * speed;
        if (p.k < 1) continue;
        run.packets.splice(i, 1);
        run.version++;
        if (p === main) { main = null; next(); } else { light(p.to); say(p.text, p.tone); }
      }
      if (run.ask) {
        if (run.auto && !answer) { countdown -= dt / run.patience; if (countdown <= 0) answer = run.ask.choices[0]; }
        if (answer) { const reply = answer; answer = null; run.ask = null; next(reply); }
        return;
      }
      if (main || !script) return;
      if (waiting > 0) { waiting -= dt * speed; if (waiting <= 0) next(); }
    },
  });
  return run;
}
