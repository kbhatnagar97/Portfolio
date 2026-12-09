import { ROLES, type TRole } from '../roles';
import { createCursor, draw, showName, travel, type ICursor } from './cursor';
import { GESTURES, type IKit, type ITally } from './gestures';
import { chip, clear, drop, fade, layer, mark, putChip, setChipCap } from './layer';
import { clamp, HOLD_MAX_MS, type IStep, type TGesture } from './motion';
import { addToken, boxOf, DONE, dropToken, measure, readInner, scan, type IPiece, type IPlan, type ITask, type TKind } from './plan';

// The director: one requestAnimationFrame loop that unlocks work as the reader scrolls, sizes the crew and its tempo
// to scroll speed and backlog, hands tasks to cursors and steps their gestures. When the page is done the crew
// gathers round the pointer and follows it, and the loop sleeps whenever nothing moves.

interface IRun {
  c: ICursor;
  // none for a trip back to the bar
  task: ITask | null;
  gen: TGesture;
  step: IStep | null;
  t: number;
  held: number;
  marks: Set<HTMLElement>;
  styles: Map<HTMLElement, Set<string>>;
}

export interface IProgress {
  done: number;
  total: number;
  crew: number;
  shipped: number;
  sections: number;
}

export interface ISummary {
  ms: number;
  tasks: number;
  byCrew: number;
  peak: number;
  tally: ITally;
  skipped: boolean;
}

export interface ICrewEvents {
  progress(p: IProgress): void;
  finished(s: ISummary): void;
}

// type and copy cover for each other's text; every other job waits for its own cursor, so a colour always means one job
const HELPS: Partial<Record<TRole, TKind[]>> = { type: ['write'], copy: ['type'] };
const HELP_COST = 150;

// a loose ring round the pointer, every other cursor further out so the crew reads as a group, not a clock face
const SLOTS = ROLES.map((_, i) => {
  const a = (i / ROLES.length) * Math.PI * 2 - Math.PI / 2;
  const r = i % 2 ? 92 : 64;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
});

// how long the last ship tag shows before the curtain call, and how long the call holds the line up, names showing,
// before the crew follows the pointer
const CALL_DELAY_MS = 900;
const CALL_MS = 2000;

// the build bar is the crew's garage: cursors leave from it and go back to it
const garage = () => ({ x: scrollX + innerWidth / 2, y: scrollY + innerHeight - 40 });

function* homeTrip(c: ICursor): TGesture {
  const g = garage();
  yield* travel(c, g.x, g.y, 80);
}

export const createCrew = (events: ICrewEvents) => {
  const root = document.documentElement;
  const phone = matchMedia('(pointer: coarse), (max-width: 640px)').matches;
  setChipCap(phone ? 1 : 4);
  document.body.append(layer);
  const cursors = ROLES.map(createCursor);
  const tally: ITally = { boxes: 0, chars: 0, copies: 0, checks: 0 };
  const runs = new Map<ICursor, IRun>();
  const ready = new Set<ITask>();
  let plan: IPlan = { sections: [], pieces: [], tasks: [] };
  let order: IPiece[] = [];
  let frontier = 0;
  let mode: 'off' | 'build' | 'done' = 'off';
  let paused = false;
  let elapsed = 0;
  let done = 0;
  let byCrew = 0;
  let shipped = 0;
  let peak = 0;
  let velocity = 0;
  let tempo = 1;
  let target = 3;
  let lastLaunch = -Infinity;
  let lastReport = -Infinity;
  let raf = 0;
  let last = 0;
  let lastY = scrollY;
  let lastScroll = 0;
  let settle = 0;
  let callTimer = 0;
  let followAt = 0;
  let pointer: { x: number; y: number } | null = null;
  // the curtain call's places, one per cursor, before the crew follows the pointer
  let team = ROLES.map(() => ({ x: 0, y: 0 }));

  const outCount = () => cursors.reduce((n, c) => n + (c.out ? 1 : 0), 0);
  const crewOf = new Map(cursors.map((c) => [c.role.id, c]));

  // #region Runs: one gesture per cursor, stepped in crew time
  const kit = (run: IRun): IKit => ({
    c: run.c,
    phone,
    tally,
    mark: (kind, text) => {
      const el = mark(kind, run.c.role.colour, text);
      run.marks.add(el);
      return el;
    },
    chip: (text, x, y) => {
      const el = chip(run.c.role.colour, text);
      putChip(el, x, y);
      run.marks.add(el);
      return el;
    },
    linger: (el, ms) => {
      run.marks.delete(el);
      if (ms > 0) setTimeout(() => fade(el), ms);
      else fade(el);
    },
    keep: (el) => {
      run.marks.delete(el);
      run.task?.piece.section.marks.push(el);
    },
    style: (el, property, value) => {
      el.style.setProperty(property, value);
      const props = run.styles.get(el) ?? new Set<string>();
      props.add(property);
      run.styles.set(el, props);
    },
    token: addToken,
  });

  const startRun = (c: ICursor, task: ITask | null) => {
    const run: IRun = { c, task, gen: homeTrip(c), step: null, t: 0, held: 0, marks: new Set(), styles: new Map() };
    if (task) {
      run.gen = GESTURES[task.kind](kit(run), task);
      task.state = 'running';
      ready.delete(task);
      c.el.classList.add('is-working');
    }
    runs.set(c, run);
    c.idle = 0;
  };

  const complete = (task: ITask, crew: boolean) => {
    if (task.state === 'done') return;
    task.state = 'done';
    ready.delete(task);
    done++;
    if (crew) byCrew++;
    const { el, section } = task.piece;
    if (DONE[task.kind]) addToken(el, DONE[task.kind]);
    if (task.kind === 'type') dropToken(el, 'typing');
    if (task.kind === 'write') dropToken(el, 'writing');
    for (const after of task.after) if (--after.waiting <= 0 && after.state === 'idle') ready.add(after);
    if (task.kind === 'ship') {
      shipped++;
      section.marks.forEach(fade);
      section.marks.length = 0;
    }
  };

  // a cut run leaves nothing behind: its inline styles go, its marks go, and its task counts as done
  const endRun = (run: IRun, cut: boolean) => {
    runs.delete(run.c);
    if (cut) run.gen.return();
    run.c.el.classList.remove('is-working', 'is-pressed');
    for (const [el, props] of run.styles) for (const p of props) el.style.removeProperty(p);
    for (const el of run.marks) (cut ? drop : fade)(el);
    if (run.task) complete(run.task, !cut);
    else {
      run.c.out = false;
      run.c.el.classList.add('is-home');
    }
  };

  const finishNow = (task: ITask) => {
    const run = task.state === 'running' ? [...runs.values()].find((r) => r.task === task) : undefined;
    if (run) endRun(run, true);
    else complete(task, false);
  };

  const advance = (run: IRun, ms: number) => {
    let budget = ms;
    for (;;) {
      if (!run.step) {
        const next = run.gen.next();
        if (next.done) return endRun(run, false);
        run.step = next.value;
        run.t = 0;
        run.held = 0;
      }
      const step = run.step;
      const left = step.ms - run.t;
      if (budget < left) {
        run.t += budget;
        step.tick?.(run.t / step.ms);
        return;
      }
      budget -= Math.max(0, left);
      run.t = step.ms;
      step.tick?.(1);
      if (step.until && !step.until() && run.held < HOLD_MAX_MS) {
        run.held += budget;
        return;
      }
      run.step = null;
      if (budget <= 0) return;
    }
  };
  // #endregion

  // #region Scheduling
  const launch = (c: ICursor) => {
    const g = garage();
    c.out = true;
    c.idle = 0;
    c.x = g.x + (c.index - 4.5) * 12;
    c.y = g.y;
    c.vx = 0;
    c.vy = 0;
    c.el.classList.remove('is-home');
    if (!c.named) {
      c.named = true;
      showName(c, 1400);
    }
  };

  // whoever owns the most waiting work leaves the garage next, one every 70 ms; nobody goes out with nothing to do
  const callOut = (work: ITask[], crew: number) => {
    if (crew >= target || elapsed - lastLaunch < 70) return;
    let best: ICursor | null = null;
    let most = 0;
    for (const c of cursors) {
      if (c.out) continue;
      const load = work.reduce((n, t) => n + (t.role === c.role.id ? 1 : 0), 0);
      if (load > most) {
        most = load;
        best = c;
      }
    }
    if (!best) return;
    launch(best);
    lastLaunch = elapsed;
  };

  // owners first and on screen first; then owners below the fold, and help for text whose owner is busy or away
  const assign = (work: ITask[]) => {
    const top = scrollY;
    const bottom = top + innerHeight;
    const urgency = (t: ITask) => {
      const b = t.piece.box;
      if (b.y + b.h > top && b.y < bottom) return (Math.max(b.y, top) - top) * 0.01;
      return b.y >= bottom ? 1000 + b.y - bottom : 2000 + top - b.y - b.h;
    };
    for (const strict of [true, false]) {
      const free = cursors.filter((c) => c.out && !runs.has(c));
      const idleRoles = new Set(free.map((c) => c.role.id));
      for (const c of free) {
        let best: ITask | null = null;
        let score = Infinity;
        for (const t of work) {
          if (t.state !== 'idle') continue;
          const own = t.role === c.role.id;
          if (!own && !HELPS[c.role.id]?.includes(t.kind)) continue;
          const u = urgency(t);
          if (strict ? !own || u >= 1000 : !own && idleRoles.has(t.role)) continue;
          const s = u + (own ? 0 : HELP_COST) + Math.hypot(c.x - t.piece.box.x, c.y - t.piece.box.y) * 0.002;
          if (s < score) {
            score = s;
            best = t;
          }
        }
        if (best) startRun(c, best);
      }
    }
  };

  // a cursor with nothing to do drives back to the garage: at once when a full crew keeps a cursor with work waiting
  // there, after a breath when the page is built up to the reader, and slowly when the crew shrinks
  const retire = (c: ICursor, dt: number, pending: boolean, swap: boolean, crew: number) => {
    c.idle += dt;
    if ((swap && c.idle > 400) || (!pending && c.idle > 1200) || (crew > target && c.idle > 2500)) startRun(c, null);
  };

  const sortOrder = () => {
    order = [...plan.pieces].sort((a, b) => a.box.y - b.box.y);
    frontier = 0;
  };
  // #endregion

  // #region The loop
  const report = (force = false) => {
    const now = performance.now();
    if (!force && now - lastReport < 200) return;
    lastReport = now;
    events.progress({ done, total: plan.tasks.length, crew: outCount(), shipped, sections: plan.sections.length });
  };

  const build = (dt: number) => {
    velocity *= Math.exp(-dt / 350);
    const top = scrollY;
    while (frontier < order.length && order[frontier].box.y < top + innerHeight * 1.05) order[frontier++].unlocked = true;
    let pending = false;
    for (const task of plan.tasks) {
      if (task.state === 'done') continue;
      const { box, unlocked } = task.piece;
      // scrolled past, or not laid out at this width: finished at once, so nothing above the reader stays unbuilt
      if (box.y + box.h < top - 100 || (unlocked && !box.w && !box.h && task.state === 'idle')) finishNow(task);
      else if (unlocked) pending = true;
    }
    const work = [...ready].filter((t) => t.piece.unlocked);
    const backlog = work.length + runs.size;
    target = clamp(3 + Math.floor(velocity / 200) + Math.floor(backlog / 3), 3, phone ? 7 : ROLES.length);
    tempo = clamp(1 + velocity / 1300 + backlog / (target * 5), 1, 3);
    if (!paused) {
      elapsed += dt;
      // cursors driving home no longer count as crew
      let crew = outCount() - [...runs.values()].filter((r) => !r.task).length;
      callOut(work, crew);
      assign(work);
      peak = Math.max(peak, outCount());
      const waiting = work.some((t) => t.state === 'idle' && !crewOf.get(t.role)?.out);
      for (const c of cursors) {
        const run = runs.get(c);
        if (!run && !c.out) continue;
        const x = c.x;
        const y = c.y;
        if (run) advance(run, dt * tempo);
        else {
          retire(c, dt, pending, waiting && crew >= target, crew);
          if (runs.has(c)) crew--;
        }
        c.vx = ((c.x - x) / dt) * 1000;
        c.vy = ((c.y - y) / dt) * 1000;
        draw(c, dt);
      }
    }
    report();
    if (done >= plan.tasks.length) {
      finish(false);
      return true;
    }
    return !paused && (runs.size > 0 || work.length > 0 || outCount() > 0);
  };

  // the curtain call: two rows of five with names up, beside the receipt when it is on screen and there is room
  const lineUp = () => {
    const gap = phone ? 68 : 88;
    const width = gap * 4 + 76;
    const receipt = document.querySelector<HTMLElement>('[data-receipt]');
    const r = receipt && !receipt.hidden ? boxOf(receipt) : null;
    let x = scrollX + (innerWidth - width) / 2;
    let y = scrollY + innerHeight * 0.4;
    if (receipt && r && r.y + r.h > scrollY + 80 && r.y < scrollY + innerHeight - 160) {
      const room = readInner(receipt.closest<HTMLElement>('[data-sec]') ?? receipt).right - (r.x + r.w);
      if (room >= width + 96) {
        x = r.x + r.w + (room - width) / 2;
        y = r.y + r.h / 2 - 50;
      } else {
        x = r.x + (r.w - width) / 2;
        y = clamp(r.y - 124, scrollY + 16, scrollY + innerHeight - 220);
      }
    }
    return ROLES.map((_, i) => ({ x: x + (i % 5) * gap, y: y + Math.floor(i / 5) * 56 }));
  };

  // springs, slightly underdamped, each cursor a little stiffer than the last so they arrive one after another
  const flock = (dt: number) => {
    const s = dt / 1000;
    const follow = pointer && !phone && performance.now() >= followAt ? { x: pointer.x + scrollX, y: pointer.y + scrollY } : null;
    let moving = false;
    for (const c of cursors) {
      if (!c.out) continue;
      const k = 60 + c.index * 3;
      const damping = 2 * Math.sqrt(k) * 0.7;
      const tx = follow ? follow.x + SLOTS[c.index].x : team[c.index].x;
      const ty = follow ? follow.y + SLOTS[c.index].y : team[c.index].y;
      c.vx += (k * (tx - c.x) - damping * c.vx) * s;
      c.vy += (k * (ty - c.y) - damping * c.vy) * s;
      c.x += c.vx * s;
      c.y += c.vy * s;
      draw(c, dt);
      if (Math.abs(c.vx) + Math.abs(c.vy) > 2 || Math.abs(tx - c.x) + Math.abs(ty - c.y) > 0.5) moving = true;
    }
    return moving;
  };

  const loop = (now: number) => {
    raf = 0;
    const dt = last ? clamp(now - last, 1, 50) : 16;
    last = now;
    let busy = false;
    try {
      busy = mode === 'build' ? build(dt) : mode === 'done' ? flock(dt) : false;
    } catch (error) {
      bail(error);
    }
    if (busy && !raf) raf = requestAnimationFrame(loop);
    else if (!busy) last = 0;
  };

  const wake = () => {
    if (!raf && mode !== 'off') raf = requestAnimationFrame(loop);
  };
  // #endregion

  // #region Start, finish, skip, replay
  // curtain call: the stage clears, the whole crew comes out and lines up with its names, then follows the pointer
  const curtainCall = () => {
    for (const el of layer.querySelectorAll<HTMLElement>('.mark')) fade(el);
    team = lineUp();
    followAt = performance.now() + CALL_MS;
    callTimer = window.setTimeout(wake, CALL_MS);
    for (const c of cursors) {
      c.named = true;
      if (!c.out) launch(c);
      showName(c, CALL_MS);
    }
    wake();
  };

  const finish = (skipped: boolean) => {
    mode = 'done';
    for (const run of [...runs.values()]) endRun(run, true);
    report(true);
    events.finished({ ms: elapsed, tasks: plan.tasks.length, byCrew, peak, tally: { ...tally }, skipped });
    // the blueprint rules go once the last transitions have played
    settle = window.setTimeout(() => root.classList.remove('crew-build'), skipped ? 0 : 1200);
    if (skipped) {
      clear();
      for (const c of cursors) {
        c.out = false;
        c.el.classList.add('is-home');
      }
      return;
    }
    // the last ship tag has its moment while the crew stands still
    team = cursors.map((c) => ({ x: c.x, y: c.y }));
    followAt = Infinity;
    callTimer = window.setTimeout(curtainCall, CALL_DELAY_MS);
  };

  const start = () => {
    plan = scan();
    for (const t of plan.tasks) if (!t.waiting) ready.add(t);
    measure(plan);
    sortOrder();
    mode = 'build';
    report(true);
    wake();
  };

  const skip = () => {
    if (mode !== 'build') return;
    for (const run of [...runs.values()]) endRun(run, true);
    for (const task of plan.tasks) complete(task, false);
    finish(true);
  };

  const replay = () => {
    clearTimeout(settle);
    clearTimeout(callTimer);
    root.classList.add('crew-build');
    scrollTo({ top: 0, behavior: 'instant' });
    if (!plan.tasks.length) return start();
    for (const run of [...runs.values()]) endRun(run, true);
    clear();
    for (const s of plan.sections) s.marks.length = 0;
    for (const p of plan.pieces) {
      p.el.removeAttribute('data-b');
      p.unlocked = false;
    }
    ready.clear();
    for (const t of plan.tasks) {
      t.state = 'idle';
      t.waiting = t.deps.length;
      if (!t.waiting) ready.add(t);
    }
    Object.assign(tally, { boxes: 0, chars: 0, copies: 0, checks: 0 });
    elapsed = done = byCrew = shipped = peak = velocity = 0;
    lastLaunch = -Infinity;
    paused = false;
    for (const c of cursors) {
      c.out = false;
      c.named = false;
      c.el.classList.add('is-home');
      c.el.classList.remove('is-working', 'is-named');
    }
    mode = 'build';
    // measured after the scroll lands, then the crew starts again from the hero
    requestAnimationFrame(() => {
      measure(plan);
      sortOrder();
      report(true);
      wake();
    });
  };

  const pause = (on: boolean) => {
    paused = on;
    wake();
  };

  // a frame that throws must never leave unbuilt sections hidden: the rest lands at once, as Skip does
  const bail = (error: unknown) => {
    try {
      skip();
    } catch {
      mode = 'off';
      root.classList.remove('crew-build');
    }
    console.error(error);
  };
  // #endregion

  // #region Page events
  let resizeTimer = 0;
  // a resize finishes any gesture in flight, since its geometry is stale, then everything is measured again
  const remeasure = () => {
    if (mode !== 'build') return;
    for (const run of [...runs.values()]) if (run.task) endRun(run, true);
    measure(plan);
    sortOrder();
    wake();
  };
  const later = () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(remeasure, 200);
  };
  let known = '';
  new ResizeObserver(([entry]) => {
    const key = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`;
    if (known && key !== known) later();
    known = key;
  }).observe(document.body);
  document.fonts.addEventListener('loadingdone', later);

  addEventListener(
    'scroll',
    () => {
      const now = performance.now();
      const gap = Math.max(16, now - lastScroll);
      // a long pause starts a new gesture, whose first step says nothing about speed
      if (gap < 300) velocity = Math.max(velocity, (Math.abs(scrollY - lastY) / gap) * 1000);
      lastY = scrollY;
      lastScroll = now;
      wake();
    },
    { passive: true },
  );

  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      pointer = { x: e.clientX, y: e.clientY };
      if (mode === 'done') wake();
    },
    { passive: true },
  );

  // keyboard and selection never land on unbuilt text: the section they enter finishes first
  const reveal = (e: Event) => {
    if (mode !== 'build') return;
    const node = e.target instanceof Node ? e.target : null;
    const section = plan.sections.find((s) => node && s.el.contains(node));
    if (!section) return;
    for (const t of section.tasks) if (t.state !== 'done') finishNow(t);
    wake();
  };
  document.addEventListener('focusin', reveal);
  document.addEventListener('selectstart', reveal);
  // #endregion

  return {
    start,
    skip,
    replay,
    pause,
    get mode() {
      return mode;
    },
  };
};
