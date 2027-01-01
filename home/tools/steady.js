// what goes wrong before the bench can listen
self.early = [];
const aloud = console.error;
console.error = (...args) => { early.push(args.map((a) => a?.stack || String(a)).join(' ').slice(0, 1500)); aloud(...args); };
self.addEventListener('error', (e) => early.push(e.message));
// A hidden tab paints nothing and runs its timers once a minute, which stalls the lab.
// Here timers come from a worker, which keeps its pace, and a hidden page goes on painting. Only ?lab and its frames get this.
if (parent !== self && parent.steadyTimeout) {
  self.setTimeout = parent.steadyTimeout;
  self.clearTimeout = parent.clearTimeout;
} else {
  const clock = new Worker(URL.createObjectURL(new Blob(['onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms)'])));
  const due = new Map();
  const cancel = self.clearTimeout.bind(self);
  let next = 1e9; // far above the browser's own ids, so either kind can be cancelled
  clock.onmessage = ({ data }) => { const job = due.get(data); due.delete(data); job?.(); };
  self.steadyTimeout = (job, ms = 0, ...args) => { due.set(++next, () => job(...args)); clock.postMessage([next, ms]); return next; };
  self.setTimeout = self.steadyTimeout;
  self.clearTimeout = (id) => due.delete(id) || cancel(id);
}
self.reallyHidden = () => document.visibilityState === 'hidden';
Object.defineProperty(document, 'hidden', { get: () => false });
const nextPicture = self.requestAnimationFrame.bind(self);
self.requestAnimationFrame = (paint) => (reallyHidden() ? self.setTimeout(() => paint(performance.now()), 16) : nextPicture(paint));
