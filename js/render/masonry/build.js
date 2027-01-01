// Reads a plan of blueprints/masonry.js and places the elements: the body of the wall, arches, buttresses, mouldings, columns and glass.
// Everything goes into one Mason, so a whole wall or arcade is one mesh for each material.
import { BAY, CROWN, GLAZING, HOOD_END, MASONRY } from '../../data/enums.js';
import { mulberry32 } from '../../rng.js';
import { Mason } from './mesh.js';
import { voussoirs, hood } from './elements/arch.js';
import { portal } from './elements/portal.js';
import { hoodEnds } from './elements/hood-ends.js';
import { buttress } from './elements/buttress.js';
import { column } from './elements/column.js';
import { glazing } from './elements/glass.js';
import { PROFILE, around, lining, loop, outside, run } from './elements/mouldings.js';
import { towerBody } from './elements/tower-body.js';
import { gatehouse } from './elements/gatehouse.js';
import { spire } from './elements/spire.js';
import { dome } from './elements/dome.js';
import { battlement } from './elements/battlement.js';
import { wallBody } from './elements/wall.js';
import { topAt } from '../../blueprints/masonry.js';
import { corners, grown, lengths } from '../../blueprints/tower.js';

/** How far below the ground the stones reach, so that the wall stands in it on uneven land. */
export const DROP = .6;

/** The model of `plan`: {group, triangles, dispose}. `materials` are those of materials.js. */
export function buildMasonry(plan, materials) {
  const rand = mulberry32((plan.seed ^ 0x51ed27) >>> 0), m = new Mason({ shift: rand() * 4 });
  if (plan.kind === MASONRY.ARCADE) arcade(m, plan, rand); else if (plan.kind === MASONRY.TOWER) tower(m, plan, rand); else if (plan.kind === MASONRY.GATE) gate(m, plan, rand); else wall(m, plan, rand);
  const group = m.finish(materials, { [MASONRY.ARCADE]: 'Arcade', [MASONRY.TOWER]: 'Tower', [MASONRY.GATE]: 'Gate' }[plan.kind] || 'Wall');
  return { group, triangles: m.triangles, dispose() { group.removeFromParent(); for (const mesh of group.children) mesh.geometry.dispose(); } };
}

function wall(m, plan, rand) {
  const s = plan.sizes, t = plan.thick, zf = t / 2, zb = -t / 2, half = plan.length / 2, bottom = -DROP;
  const stub = plan.stub, x0 = -half - (stub?.side === -1 ? stub.long : 0), x1 = half + (stub?.side === 1 ? stub.long : 0);
  const top = [...plan.top];
  if (stub?.side === -1) top.unshift([x0, stub.high]);
  if (stub?.side === 1) top.push([half, stub.high]);
  const openings = plan.bays.filter((b) => b.open).map((b, i) => ({ ...b.open, mid: b.mid, x0: b.x0, x1: b.x1, type: b.type, glass: b.glass, look: i }));
  const ground = openings.filter((o) => o.type === BAY.ARCH), windows = openings.filter((o) => o.type === BAY.WINDOW);
  wallBody(m, { x0, x1, bottom, top, thick: t, ground: ground.map((o) => ({ ...o, spring: o.spring })), windows, ring: s.ring });
  for (const o of openings) {
    if (o.order) portal(m, o, { ring: s.ring, zf, zb, bottom, from: rand() * 1.5 }); else voussoirs(m, o, { ring: s.ring, z0: zb, z1: zf, from: rand() * 1.5 });
    for (const [z, side] of [[zf, 1], [zb, -1]]) hood(m, o, { ring: s.ring, z, side, size: s.hood, from: rand() * 1.5, returns: plan.hood !== HOOD_END.STOP });
    if (o.type === BAY.WINDOW && o.glass === GLAZING.STAINED) glazing(m, o, 0, o.look);
  }
  // Buttresses at every pier, against the front.
  plan.piers.forEach((p, i) => buttress(m, { x: p.x, front: zf, bottom, high: p.high, top: plan.high, pinnacle: p.pinnacle, end: i === 0 || i === plan.piers.length - 1 }, s));
  // Mouldings. They stop at the open arches, and on the front at the buttresses.
  const arches = ground.map((o) => [o.mid - o.wide / 2 - (o.order || 0), o.mid + o.wide / 2 + (o.order || 0)]), bw = s.buttress.wide / 2;
  const front = (a, b) => outside(a, b, [...arches, ...plan.piers.map((p) => [p.x - bw, p.x + bw])]), back = (a, b) => outside(a, b, arches);
  const plinth = PROFILE.plinth(s.plinth.high, s.plinth.out);
  // The plinth runs into the sides of every open arch and through the wall, mitred where it turns.
  const mitre = (x, face) => { for (const [l, r] of arches) { if (Math.abs(x - l) < 1e-6) return [1, face]; if (Math.abs(x - r) < 1e-6) return [-1, face]; } return null; };
  for (const [a, b] of front(x0, x1)) run(m, [a, zf], [b, zf], 0, [0, 1], plinth, rand, { ends: [mitre(a, 1), mitre(b, 1)] });
  for (const [a, b] of back(x0, x1)) run(m, [b, zb], [a, zb], 0, [0, -1], plinth, rand, { ends: [mitre(b, -1), mitre(a, -1)] });
  for (const o of ground) {
    const g = o.order || 0, d = o.depth || 0, l = o.mid - o.wide / 2 - g, r = o.mid + o.wide / 2 + g;
    // From the front through to the back along the left side, and back to the front along the right one; a portal steps in and out.
    const left = g ? [[l, zf], [l, zf - d], [l + g, zf - d], [l + g, zb + d], [l, zb + d], [l, zb]] : [[l, zf], [l, zb]];
    const right = g ? [[r, zb], [r, zb + d], [r - g, zb + d], [r - g, zf - d], [r, zf - d], [r, zf]] : [[r, zb], [r, zf]];
    lining(m, left, [0, 1], [0, -1], 0, plinth, rand);
    lining(m, right, [0, -1], [0, 1], 0, plinth, rand);
  }
  for (const p of plan.piers) {
    // Round the buttress in one piece, mitred at its two outer corners.
    const z1 = zf + s.buttress.deep;
    around(m, [[p.x - bw, zf], [p.x - bw, z1], [p.x + bw, z1], [p.x + bw, zf]], [[-1, 0], [-1, 1], [1, 1], [1, 0]], 0, plinth, rand);
  }
  const sill = s.window.sill - s.string.high, string = PROFILE.string(s.string.high, s.string.out);
  const whole = (a, b, y, least = .2) => { const parts = []; let from = null; for (let k = 0; k <= 40; k++) { const x = a + (b - a) * k / 40, ok = topAt(top, x) > y + .05; if (ok && from === null) from = x; if ((!ok || k === 40) && from !== null) { parts.push([from, ok ? x : x - (b - a) / 40]); from = null; } } return parts.filter(([p, q]) => q - p > least); };
  const bays = ground.map((o) => [o.x0, o.x1]), long = (parts) => parts.filter(([p, q]) => q - p > .6);
  for (const [a, b] of outside(x0, x1, [...bays, ...plan.piers.map((p) => [p.x - bw, p.x + bw])])) for (const [p, q] of long(whole(a, b, sill + .3))) run(m, [p, zf], [q, zf], sill, [0, 1], string, rand);
  for (const [a, b] of outside(x0, x1, bays)) for (const [p, q] of long(whole(a, b, sill + .3))) run(m, [q, zb], [p, zb], sill, [0, -1], string, rand);
  hoodEnds(m, plan.hood, { openings, x0, x1, zf, zb, piers: plan.piers.map((p) => [p.x - bw, p.x + bw]), whole: (a, b, y) => whole(a, b, y, .02), ring: s.ring, size: s.hood, rand });
  // The cornice only where the wall stands to its full height.
  const cornice = PROFILE.cornice(s.cornice.high, s.cornice.out), crown = plan.high - s.cornice.high, full = (a, b) => whole(a, b, plan.high - .01);
  for (const [a, b] of outside(x0, x1, plan.piers.map((p) => [p.x - bw, p.x + bw]))) for (const [p, q] of full(a, b)) run(m, [p, zf], [q, zf], crown, [0, 1], cornice, rand);
  for (const [p, q] of full(x0, x1)) run(m, [q, zb], [p, zb], crown, [0, -1], cornice, rand);
}

function arcade(m, plan, rand) {
  const s = plan.sizes, t = plan.thick, zf = t / 2, zb = -t / 2, bottom = -DROP;
  for (const c of plan.columns) column(m, c, s, bottom, rand);
  const carried = plan.bays.filter((b) => b.carried);
  if (!carried.length) return;
  const cap = s.capital.wide / 2, x0 = carried[0].x0 - cap, x1 = carried.at(-1).x1 + cap;
  const ground = carried.map((b) => ({ ...b.open, mid: b.mid }));
  wallBody(m, { x0, x1, bottom: plan.spring, top: plan.top, thick: t, ground, ring: s.ring });
  for (const [i, o] of ground.entries()) {
    voussoirs(m, o, { ring: s.ring, z0: zb, z1: zf, from: rand() * 1.4 });
    const clip = [i ? carried[i].x0 : -Infinity, i < ground.length - 1 ? carried[i].x1 : Infinity];
    for (const [z, side] of [[zf, 1], [zb, -1]]) hood(m, o, { ring: s.ring, z, side, size: s.hood, from: rand() * 1.4, clip });
  }
  const cornice = PROFILE.cornice(s.cornice.high, s.cornice.out), crown = plan.high - s.cornice.high;
  const full = []; let from = null;
  for (let k = 0; k <= 60; k++) { const x = x0 + (x1 - x0) * k / 60, ok = topAt(plan.top, x) >= plan.high - .01; if (ok && from === null) from = x; if ((!ok || k === 60) && from !== null) { full.push([from, x]); from = null; } }
  for (const [p, q] of full) if (q - p > .2) { run(m, [p, zf], [q, zf], crown, [0, 1], cornice, rand); run(m, [q, zb], [p, zb], crown, [0, -1], cornice, rand); }
}

function tower(m, plan, rand) {
  const T = plan.sizes, foot = plan.stages[0].sides, top = plan.stages.at(-1).sides, outs = (sides) => sides.map(([a]) => [Math.cos(a), Math.sin(a)]);
  towerBody(m, plan, -DROP, rand);
  // The plinth stops at the jambs of the door, which stands in the middle of the front face.
  const door = plan.openings.find((o) => o.type === 'door'), half = lengths(foot)[0] / 2;
  loop(m, corners(foot), outs(foot), 0, PROFILE.plinth(T.plinth.high, T.plinth.out), rand, { cuts: (i) => i === 0 && door ? [[half - door.wide / 2, half + door.wide / 2]] : [] });
  // A string course under the belfry, and the cornice or the corbels of the battlements under the crown.
  if (plan.belfry) loop(m, corners(top), outs(top), plan.high - T.storey + T.belfry.sill - T.string.high, PROFILE.string(T.string.high, T.string.out), rand);
  if (plan.crown === CROWN.BATTLEMENT) {
    battlement(m, { sides: top, y: plan.high, P: T.parapet, round: plan.round, flat: !plan.merlons });
    if (plan.spire) { const base = grown(top, T.parapet.out - T.parapet.thick - .25); spire(m, { sides: base, y: plan.high, high: plan.spire * base[0][1], round: plan.round }); }
    return;
  }
  loop(m, corners(top), outs(top), plan.high - T.cornice.high, PROFILE.cornice(T.cornice.high, T.cornice.out), rand);
  // A dome stands on the cornice, a little inside its edge; a spire overhangs it with its eaves.
  if (plan.crown === CROWN.DOME) { dome(m, { sides: grown(top, T.cornice.out * .55), y: plan.high, high: plan.spire * top[0][1], wall: top, round: plan.round, form: plan.form }); return; }
  const base = grown(top, T.cornice.out + T.eaves);
  spire(m, { sides: base, y: plan.high, high: plan.spire * top[0][1], wall: top, round: plan.round });
}

function gate(m, plan, rand) {
  // The towers stand at both ends of the block, each built as a tower of its own in a frame of its own.
  for (const side of [-1, 1]) m.within({ at: [side * plan.x, 0, plan.z], turn: 0 }, () => tower(m, plan.tower, rand));
  gatehouse(m, plan, -DROP, rand);
}
