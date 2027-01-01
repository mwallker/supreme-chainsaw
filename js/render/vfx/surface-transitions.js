// Live, per-cell versions of the showroom surface transitions (freeze, rain, ignition).
// Pure logic, no THREE: the renderer diffs the simulation's surfaces between rebuilds,
// asks classify() what kind of change each cell went through, plan() when it should start,
// and progress() how far along it is. The old surface fades out under the new one.

import { CHANGE } from '../enums.js';
import { SURFACE } from '../../gameplay/enums.js';

export const HOP_MS = 85;          // freeze front: time to cross one cell
export const MAX_SPREAD_MS = 1500; // a big lake never takes longer than this to finish starting
export const RAIN_SPREAD_MS = 1000; // rain puddles start at random moments within this window
export const FADE_MS = { freeze: 900, ignite: 700, rain: 1600 };
export const MAX_ANIMATED = 400;   // more changed cells than this means a level load, not an event

/** What kind of transition is this cell going through? `prevType` is undefined for an empty cell. */
export function classify(prevType, surface) {
  if (!surface) return null;
  if (prevType === SURFACE.WATER && surface.type === SURFACE.ICE) return CHANGE.FREEZE;
  if (prevType === SURFACE.OIL && surface.type === SURFACE.FIRE) return CHANGE.IGNITE;
  // New water without a spill delay (`h`): rain, melting snow. Spills already fade in hop by hop.
  if (prevType === undefined && surface.type === SURFACE.WATER && surface.h === undefined) return CHANGE.RAIN;
  return null;
}

/**
 * Cells whose surface changed since `prev` (Map tile -> { type, s }), as [{ tile, kind, from }].
 * `cur` is the simulation's surfaces object (tile -> surface).
 */
export function diff(prev, cur) {
  const out = [];
  for (const [key, s] of Object.entries(cur)) {
    const tile = +key, before = prev.get(tile);
    const kind = classify(before?.type, s);
    if (kind) out.push({ tile, kind, from: before?.s ?? null, h: s.h });
  }
  return out;
}

/**
 * Start delays for a set of changes. `origins` are [x, y] points the freeze front spreads from (recent
 * reaction events); without any, it starts from the changed cell nearest the group's centre. `dist` measures
 * between cells (in cells' widths, so HOP_MS is per cell) and `pos` gives a cell's position, both in real space
 * so the front runs out as a circle.
 * Returns Map tile -> { kind, from, delay, dur }.
 */
export function plan(changes, { W, origins = [], dist, hash, pos = (x, y) => [x, y] }) {
  const out = new Map();
  const at = (tile) => [tile % W, (tile / W) | 0];
  const freeze = changes.filter((c) => c.kind === CHANGE.FREEZE);
  if (freeze.length) {
    let sources = origins;
    if (!sources.length) {
      const pts = freeze.map((c) => at(c.tile)), wp = pts.map((p) => pos(...p));
      const cx = wp.reduce((a, p) => a + p[0], 0) / wp.length, cz = wp.reduce((a, p) => a + p[1], 0) / wp.length;
      let bi = 0;
      wp.forEach((p, i) => { if (Math.hypot(p[0] - cx, p[1] - cz) < Math.hypot(wp[bi][0] - cx, wp[bi][1] - cz)) bi = i; });
      sources = [pts[bi]];
    }
    const raw = freeze.map((c) => {
      const [x, y] = at(c.tile);
      return Math.min(...sources.map(([ox, oy]) => dist(x, y, ox, oy))) * HOP_MS + hash(x, y, 3) * 40;
    });
    const first = Math.min(...raw), span = Math.max(...raw) - first;
    const squeeze = span > MAX_SPREAD_MS ? MAX_SPREAD_MS / span : 1;
    freeze.forEach((c, i) => out.set(c.tile, { kind: CHANGE.FREEZE, from: c.from, delay: (raw[i] - first) * squeeze, dur: FADE_MS.freeze }));
  }
  for (const c of changes) {
    if (c.kind === CHANGE.IGNITE) out.set(c.tile, { kind: CHANGE.IGNITE, from: c.from, delay: c.h ?? 0, dur: FADE_MS.ignite });
    else if (c.kind === CHANGE.RAIN) { const [x, y] = at(c.tile); out.set(c.tile, { kind: CHANGE.RAIN, from: null, delay: hash(x, y, 5) * RAIN_SPREAD_MS, dur: FADE_MS.rain }); }
  }
  return out;
}

/** 0..1 (eased) at time `now` for a record that was planned at `t0`. */
export function progress(rec, now) {
  const u = Math.min(1, Math.max(0, (now - rec.t0 - rec.delay) / rec.dur));
  return u * u * (3 - 2 * u);
}
