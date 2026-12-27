// Why frames take as long as they do, for the performance panel: which stage of a frame the processor spends its time on, what happened
// in a slow frame, and what holds the frame rate down. The renderer and the pages say what they are at; without a panel on the page, or
// while it is hidden, all of that does nothing.

/** What the processor is busy with. `stage()` takes these. */
export const STAGE = { REST: 0, SIMULATION: 1, LAND: 2, CREATURES: 3, SURFACES: 4, EFFECTS: 5, SHADOWS: 6, SCENE: 7, SMOOTHING: 8, INTERFACE: 9, MINIMAP: 10, PANEL: 11, VIEW: 12, PAINT: 13 };
export const STAGE_NAMES = ['Everything else', 'Simulation', 'Land', 'Creatures', 'Surfaces and fire', 'Effects', 'Drawing shadows', 'Drawing the scene', 'Smoothing', 'Interface', 'Minimap', 'This panel', 'Triangles or overdraw', 'Painted look'];
/**
 * The parts of a frame that the card is timed for, and which stage belongs to which. The scene, the painted look and the smoothing
 * are one: the card is still busy with the scene when the smoothing begins, and the same picture gave 0.9 + 2.0 ms at one time and 3.6 + 0.1 ms at another.
 */
export const PART_NAMES = ['Shadows', 'Scene, paint and smoothing', 'Everything else', 'Triangles or overdraw'];
const PART = STAGE_NAMES.map((_, stage) => stage === STAGE.SHADOWS ? 0 : stage === STAGE.SCENE || stage === STAGE.PAINT || stage === STAGE.SMOOTHING ? 1 : stage === STAGE.VIEW ? 3 : 2);
export const partOf = (stage) => PART[stage];

export const FRAMES = 240; // how many the graph shows
const HITCHES = 8, SLOW_MS = 25, MB = 2 ** 20;

const record = () => ({
  start: 0, ms: 0,          // when the frame began, and how long it was until the next one
  from: 0, to: 0,           // when its script ran. It begins late when the page is busy with something else
  stages: new Float64Array(STAGE_NAMES.length), cpu: 0,
  gpu: -1,                  // milliseconds of the card. They come some frames later, or never
  sent: 0, compiled: 0,     // bytes sent to the card, and shaders handed to its compiler
  shaders: 0, shader: '',   // shaders drawn with for the first time, and what was drawn with the first of them
  notes: [],                // { stage, text, ms }: work that is done now and then
  outside: 0, script: '', longest: 0, layout: 0, // scripts between the frames, the longest of them, and what the page needed for its layout
  forced: 0,                // the part of our own script that went into a layout, since something asked for a size
});
function clear(r, start) {
  r.start = start; r.ms = r.from = r.to = r.cpu = r.sent = r.compiled = r.shaders = r.outside = r.longest = r.layout = r.forced = 0;
  r.gpu = -1; r.shader = r.script = '';
  r.stages.fill(0);
  if (r.notes.length) r.notes.length = 0;
  return r;
}

/**
 * Keeps the last frames. What happens between two of them belongs to the first, unless it went on after the second should have begun: the
 * browser gives a frame the time of the picture it is for, also when it can only call us much later.
 */
export class FrameCost {
  #ring = Array.from({ length: FRAMES }, record); #next = 0; #open = null; #inside = false; #stage = 0; #at = 0; #typical = 0; #between = []; #sent = 0; #compiled = 0;
  constructor() {
    this.count = 0;       // frames in the ring
    this.hitches = [];    // the slowest moments, the latest first
    this.onStage = null;  // told of each stage, to time the card along with it
    this.work = null;     // what is sent to the card, see trackGpuWork
  }
  /** The frame that is under way. */
  get open() { return this.#open; }
  get stageNow() { return this.#stage; }
  /** Start a frame at `now`, the time that requestAnimationFrame gives. */
  begin(now) {
    const at = performance.now(), late = at - now > 5, last = this.#open;
    if (last && !late) this.#count(last);
    for (const w of this.#between) if (last && now - w.from >= w.to - now) this.#put(last, w);
    this.#close(now);
    if (this.hitches.includes(this.#ring[this.#next])) this.#ring[this.#next] = record(); // the list of slow frames keeps that one
    this.#open = clear(this.#ring[this.#next], now);
    for (const w of this.#between) if (!last || now - w.from < w.to - now) this.#put(this.#open, w);
    this.#between.length = 0;
    if (last && late) this.#count(this.#open); else this.#count(null);
    this.#inside = true;
    this.#stage = STAGE.REST;
    this.#at = this.#open.from = at;
  }
  /** From here on the time belongs to another stage. Returns the one before, to go back to it. */
  stage(stage) {
    const before = this.#stage;
    if (!this.#inside || stage === before) return before;
    this.#lap();
    this.#stage = stage;
    this.onStage?.(stage);
    return before;
  }
  #lap() {
    const t = performance.now();
    this.#open.stages[this.#stage] += t - this.#at;
    this.#at = t;
  }
  end() {
    if (!this.#inside) return;
    this.#lap();
    this.#open.to = this.#at;
    this.#inside = false;
    this.#count(this.#open);
  }
  /** Book what was sent since the last call. */
  #count(r) {
    if (!this.work) return;
    const { sent, compiled } = this.work;
    if (r) { r.sent += sent - this.#sent; r.compiled += compiled - this.#compiled; }
    this.#sent = sent; this.#compiled = compiled;
  }
  #put(r, { stage, text, from, to }) { if (text) note(r, -1, text, to - from); else r.stages[stage] += to - from; }
  /** Nobody looks, or nothing was drawn for a while: the frame that is under way says nothing. */
  stop() { this.#open = null; this.#inside = false; this.#between.length = 0; }
  /** Begin the graph anew. The slow frames stay. */
  forget() { this.count = 0; }

  /** The time, for did() and between(). Costs nothing while nobody measures. */
  mark() { return this.#open ? performance.now() : 0; }
  /** Work that is not done in every frame, and began at `from` = mark(). It is named when it was what made a frame slow. */
  did(text, from) {
    if (!this.#open || !from) return;
    const to = performance.now();
    if (this.#inside) note(this.#open, this.#stage, text, to - from); else this.#between.push({ stage: -1, text, from, to });
  }
  /** Work of a stage between two frames that began at `from` = mark(). */
  between(stage, from) { if (this.#open && from) this.#between.push({ stage, text: '', from, to: performance.now() }); }
  /** Something was drawn with a shader for the first time. `source` is a group and a thing, see draw-list.js. */
  firstUse(count, source) {
    const r = this.#open;
    if (!r) return;
    r.shaders += count;
    if (!r.shader) r.shader = source.join('/');
  }

  #close(now) {
    const r = this.#open;
    if (!r) return;
    r.ms = now - r.start;
    for (const ms of r.stages) r.cpu += ms;
    if (r.ms > SLOW_MS && this.#typical && r.ms > 2 * this.#typical) {
      this.hitches.unshift(r); // the record itself, for its time on the card is still to come
      if (this.hitches.length > HITCHES) this.hitches.pop();
    }
    this.#next = (this.#next + 1) % FRAMES;
    this.count = Math.min(FRAMES, this.count + 1);
  }
  /** The frame `back` frames ago, 0 for the last that is over. */
  frame(back) { return this.#ring[(this.#next - 1 - back + 2 * FRAMES) % FRAMES]; }
  /** The last frames, that is `most` or as many as there are, in order of time. */
  last(most = FRAMES) { return Array.from({ length: Math.min(most, this.count) }, (_, i) => this.frame(i)).reverse(); }
  /** The usual length of a frame, against which a slow one stands out. The panel sets it whenever it writes its numbers. */
  set typical(ms) { this.#typical = ms; }

  /** What a script or the layout of the page took in a long frame, as the browser reports it afterwards (a PerformanceLongAnimationFrameTiming). */
  longFrame(entry) {
    const all = [...this.last(), ...(this.#open ? [this.#open] : [])];
    const shared = (r, from, to) => Math.min(to, r === this.#open ? Infinity : r.start + r.ms) - Math.max(from, r.start);
    const at = (from, to) => { let best = null, most = 0; for (const r of all) { const ms = shared(r, from, to); if (ms > most) { most = ms; best = r; } } return best; };
    for (const s of entry.scripts || []) {
      const end = s.startTime + s.duration, own = all.find((f) => f.to && Math.min(end, f.to) - Math.max(s.startTime, f.from) > 0.5 * s.duration);
      if (own) { own.forced += s.forcedStyleAndLayoutDuration || 0; continue; } // our own frame is timed already
      const r = at(s.startTime, end);
      if (!r) continue;
      if (s.duration > r.longest) { r.longest = s.duration; r.script = nameOf(s); }
      r.outside += s.duration;
    }
    const end = entry.startTime + entry.duration, layout = entry.styleAndLayoutStart && end - entry.styleAndLayoutStart, r = layout && at(entry.styleAndLayoutStart, end);
    if (r) r.layout += layout;
  }
}
function note({ notes }, stage, text, ms) {
  const same = notes.find((n) => n.text === text && n.stage === stage);
  if (same) same.ms += ms; else notes.push({ stage, text, ms });
}
const nameOf = ({ sourceURL, sourceFunctionName, invoker }) => [sourceFunctionName || invoker || 'a script', sourceURL && sourceURL.split('?')[0].split('/').pop()].filter(Boolean).join(' in ');

/** The one of the page: the renderer writes into it, the panel reads it. */
export const frameCost = new FrameCost();

export const part = (numbers, share) => {
  if (!numbers.length) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
};

/** Give the shadow map, which three.js draws in the middle of a picture, a stage of its own. */
export function timeShadows({ shadowMap }, cost = frameCost) {
  if (!shadowMap) return;
  const own = shadowMap.render;
  shadowMap.render = (lights, ...rest) => {
    // It is asked for in every picture, also in those of the smoothing, but not always drawn.
    const drawn = cost.stageNow === STAGE.SCENE && lights.length && shadowMap.enabled && (shadowMap.autoUpdate || shadowMap.needsUpdate);
    if (!drawn) return own.call(shadowMap, lights, ...rest);
    cost.stage(STAGE.SHADOWS);
    own.call(shadowMap, lights, ...rest);
    cost.stage(STAGE.SCENE);
  };
}

const SLOWEST_SCREEN = 1000 / 48;
/**
 * Finds out how often the screen shows a new picture: the page is not told, but no frame is shorter. So this is the fastest pace seen, and
 * it never goes back up by itself: frames that are evenly slow look just like a slow screen, and would be excused by it.
 */
export class Refresh {
  #seen = false;
  ms = 1000 / 60;
  learn(lengths) {
    if (lengths.length < 30) return;
    const short = part(lengths, 0.25);
    this.ms = Math.min(short, this.#seen ? this.ms : SLOWEST_SCREEN);
    this.#seen = true;
  }
  /** The window may be on another screen now. */
  reset() { this.#seen = false; this.ms = 1000 / 60; }
}

/**
 * What keeps frames from being shorter: 'cpu', 'gpu', 'screen', 'other', or 'unknown' when the card cannot be asked and nothing else
 * explains it. Shares of the frame alone would not do: a card that needs 18 ms misses every second picture of a screen with 60 of them,
 * and so is busy for only half of the frame.
 */
export function limitOf({ frame, cpu, gpu, refresh }) {
  // While the page computes, the card waits in the middle of a frame for more to draw, and its clock runs on. So a tie is no sign of a slow card.
  const card = gpu ?? 0, more = 0.85 * card > cpu ? 'gpu' : 'cpu', most = Math.max(card, cpu);
  if (most >= 0.85 * frame) return more;
  if (frame <= 1.15 * refresh) return 'screen';
  if (most >= 0.85 * refresh) return more;
  return gpu === null ? 'unknown' : 'other';
}

const ms = (time) => `${Math.round(time)} ms`;
/** What happened in a slow frame, as a list of short texts, the most important first. */
export function causesOf(r) {
  const timed = [], enough = 0.25 * r.ms;
  const add = (text, time) => { if (time >= enough) timed.push({ text, ms: time }); };
  r.stages.forEach((time, stage) => {
    // Rather what was done than the name of the stage, if that is most of it.
    const note = r.notes.filter((n) => n.stage === stage).sort((a, b) => b.ms - a.ms)[0];
    add(note && note.ms >= 0.6 * time ? note.text : r.forced >= 0.6 * time ? `${STAGE_NAMES[stage]}, by a page layout` : STAGE_NAMES[stage], time);
  });
  let named = r.stages[STAGE.SIMULATION];
  for (const n of r.notes) if (n.stage < 0) { add(n.text, n.ms); named += n.ms; }
  add(r.script, r.outside - named); // the browser counts the steps of the simulation too
  add('Page layout', r.layout);
  const busy = timed.reduce((sum, t) => sum + t.ms, 0), late = r.from - r.start - named - Math.max(0, r.outside - named);
  add('Page busy before the frame', late);
  if (0.8 * r.gpu > busy) add('GPU', r.gpu); // see limitOf
  timed.sort((a, b) => b.ms - a.ms);
  const known = timed.reduce((sum, t) => sum + t.ms, 0), list = timed.map((t) => `${t.text} ${ms(t.ms)}`), more = [];
  if (r.shaders) more.push(`${r.shaders} new shader${r.shaders > 1 ? 's' : ''} (${r.shader}${r.shaders > 1 ? ' and others' : ''})`);
  else if (r.compiled) more.push(`${r.compiled} shader${r.compiled > 1 ? 's' : ''} compiled`);
  if (r.sent >= MB) more.push(`${Math.round(r.sent / MB)} MB sent to the GPU`);
  // The driver compiles while the page waits, so no clock of ours sees that time.
  const all = known < 0.5 * r.ms ? [...more, ...list] : [...list, ...more];
  return all.length ? all.slice(0, 3) : ['Cause not seen: garbage collection, the driver or a short script'];
}
