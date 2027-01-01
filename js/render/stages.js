// Plays the stages of an ability (data/casts.js) with the effects of effects.js and the motions of motions.js.
// The simulation says when an ability begins ('cast') and when it lands ('impact'); this is all it says about looks.
import { FX } from '../gameplay/enums.js';
import { MOTION } from '../data/enums.js';
import { CASTS, castTiming } from '../data/casts.js';
import { effect } from './effects.js';
import { move, windingUp } from './motions.js';

const play = (r, stage, f, at, now) => {
  const { effect: name, ...changes } = typeof stage === 'string' ? { effect: stage } : stage;
  const { fx, fy, tx, ty, c } = f;
  r.addFx(effect(name, { fx, fy, tx, ty, r: f.r || undefined, c, ...changes, ...at }), now);
};

/** Events with a moment of their own, by type: (renderer, event, time in ms). */
export const STAGES = {
  cast(r, f, now) {
    const { windup, release = [], flight } = CASTS[f.id], body = r.creatures.get(f.by);
    if (body) {
      const from = r.rpos.get(f.by), [x, z] = r.spot(f.tx, f.ty), dx = x - from.x, dz = z - from.z;
      if (body.e.yaw == null && dx * dx + dz * dz > 0.01) body.face = Math.atan2(dx, dz);
      move(body, windup.anim, now, f.windup);
    }
    if (release.length || flight) r.later(now + f.windup, (at, landed) => {
      for (const stage of release) play(r, stage, f, { x: f.fx, y: f.fy }, at);
      if (flight && !landed) play(r, flight.effect, f, { ms: f.flight }, at);
    }, f.by);
  },
  impact(r, f, now) {
    const { impact = [], receive } = CASTS[f.id], body = receive && r.creatures.get(f.to);
    // Over the network the beginning can come late. Then a bolt still strikes before it hurts, and nothing flies after it has landed.
    if (f.by != null) r.hurry(f.by, now);
    for (const stage of impact) play(r, stage, f, { x: f.tx, y: f.ty }, now);
    if (body) move(body, receive, now, 200);
  },
};

/** Whoever was hurt recoils from where the blow came from, in the way the ability names. */
export function recoil(r, f, now) {
  const body = r.creatures.get(f.to);
  if (!body || windingUp(body, now)) return;
  const [x, z] = r.spot(f.x, f.y), [fx, fz] = f.fx == null ? [x, z] : r.spot(f.fx, f.fy), far = Math.hypot(x - fx, z - fz);
  move(body, CASTS[f.id]?.hurt || MOTION.HIT, now, 0, far ? (x - fx) / far : 0, far ? (z - fz) / far : 0);
}

/** Plays an ability from beginning to end without a simulation, for the playground. `at` is the event; `hurt` adds the blow. */
export function rehearse(r, id, at, metres, now, { windup, hurt } = {}) {
  const time = castTiming(id, metres), f = { ...at, id, windup: windup ?? time.windup, flight: time.flight };
  r.addFx({ ...f, type: FX.CAST }, now);
  r.later(now + f.windup + f.flight, (then) => {
    r.addFx({ ...f, type: FX.IMPACT }, then);
    if (hurt) r.addFx({ type: FX.HIT, x: f.tx, y: f.ty, fx: f.fx, fy: f.fy, to: f.to, id }, then);
  });
}
