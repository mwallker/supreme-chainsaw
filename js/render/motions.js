// How a whole body moves when it acts or is hurt: for every creature without limbs to move. People have
// them: they play the `clip` of vfx/dummy-motion.js instead, in the same time, and only a motion without one moves them as a whole. Each number pair is how far the body draws back during the
// wind-up, and how far it goes at the moment of release, from where it settles again.
//
//   lean  radians, forwards    push  metres, forwards    turn  radians    lift  metres    spin  whole turns
import { CLIP } from './enums.js';

export const MOTIONS = {
  attack: { clip: CLIP.ATTACK, lean: [-0.16, 0.3], push: [-0.08, 0.2], turn: [0.45, -0.4] },
  cleave: { clip: CLIP.CLEAVE, lean: [-0.06, 0.14], turn: [0.6, 0], spin: 1 },
  slam: { clip: CLIP.SLAM, lean: [-0.28, 0.42], push: [-0.1, 0.16], lift: [0.12, 0] },
  bash: { clip: CLIP.SHIELD_BASH, lean: [-0.1, 0.24], push: [-0.12, 0.3] },
  shoot: { clip: CLIP.SHOOT, lean: [-0.08, -0.05], push: [-0.03, -0.06], turn: [0.25, 0.2] },
  throw: { clip: CLIP.THROW, lean: [-0.24, 0.32], push: [-0.06, 0.1], turn: [0.35, -0.25] },
  cast: { clip: CLIP.FIREBOLT, lean: [-0.15, 0.2], push: [-0.06, 0.1], lift: [0.04, 0] },
  spit: { lean: [-0.24, 0.34], push: [-0.04, 0.08] },
  burst: { clip: CLIP.FROST_NOVA, lean: [0.2, -0.14], lift: [0, 0.1] },
  raise: { clip: CLIP.RAIN, lean: [0.12, -0.2], lift: [0, 0.08] },
  heal: { clip: CLIP.MEND, lean: [0.12, -0.08], lift: [0, 0.05] },
  spin: { clip: CLIP.WHIRLWIND, lift: [0, 0.12], spin: 1 },
  dash: { lean: [0, 0.3], push: [0, 0.1] },
  hit: { lean: [0, 0.3], push: [0, 0.14] }, // away from the blow, as the next
  stagger: { lean: [0, 0.55], push: [0, 0.26], turn: [0, 0.35] },
};
const SETTLE = 380, STRIKE = 0.3; // ms after the release, and the part of the wind-up in which the body lets go
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const STILL = [0, 0];

/** Begins a motion of the creature record `r`. (dx, dz) is its direction in the world; `at` its start, in ms. */
export function move(r, name, at, windup, dx = 0, dz = 0) {
  if (!MOTIONS[name]) return;
  r.act = { m: MOTIONS[name], at, windup: Math.max(60, windup), dx, dz, pitch: 0, yaw: 0, x: 0, z: 0 };
}
/** Whether the creature is still winding up: a blow does not cut that short. */
export const windingUp = (r, now) => !!r.act && now < r.act.at + r.act.windup;

/** Ends a motion at once and puts the body straight. */
export function endMotion(r) {
  if (!r.act) return;
  r.act = null;
  r.inner.rotation.x = r.inner.rotation.y = r.inner.position.x = r.inner.position.z = 0;
}
/** Poses the body for this frame, after everything else has placed it. `free` is false for those who cannot move. */
export function pose(r, now, free) {
  const { act, inner } = r;
  if (!act) return;
  const after = Math.max(now, act.at) - act.at - act.windup; // (the time of a frame can lie just before the event it shows)
  if (!free || after >= SETTLE) return endMotion(r);
  if (r.limbs && act.m.clip) return;
  const k = 1 + after / act.windup; // 0..1 during the wind-up
  const back = after < 0 ? ease(k / (1 - STRIKE)) * (1 - ease((k - 1 + STRIKE) / STRIKE)) : 0;
  const out = after < 0 ? ease((k - 1 + STRIKE) / STRIKE) : 1 - ease(after / SETTLE);
  const { lean = STILL, push = STILL, turn = STILL, lift = STILL, spin = 0 } = act.m;
  let sx = 0, sz = 1; // the direction, as the body sees it
  if (act.dx || act.dz) {
    const c = Math.cos(r.g.rotation.y), s = Math.sin(r.g.rotation.y);
    sx = act.dx * c - act.dz * s; sz = act.dx * s + act.dz * c;
  }
  const far = push[0] * back + push[1] * out;
  act.pitch = (lean[0] * back + lean[1] * out) * sz;
  act.yaw = turn[0] * back + turn[1] * out + spin * 2 * Math.PI * ease((after + act.windup * STRIKE) / (SETTLE + act.windup * STRIKE));
  act.x = far * sx; act.z = far * sz;
  inner.rotation.x = inner.rotation.y = inner.position.x = inner.position.z = 0;
  addMotion(r);
  inner.position.y += lift[0] * back + lift[1] * out;
}
/** Adds this frame's motion to however the body stands: a status that sways or shakes it starts from its own pose each frame. */
export function addMotion({ act, inner }) {
  if (!act) return;
  inner.rotation.x += act.pitch; inner.rotation.y += act.yaw;
  inner.position.x += act.x; inner.position.z += act.z;
}
