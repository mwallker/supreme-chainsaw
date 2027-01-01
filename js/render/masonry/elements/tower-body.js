// The body of a tower (blueprints/tower.js): every face of every stage with its openings, the inside of the walls, which shows through
// them, the weathering where a stage is set back, and the floor and ceiling inside. Each face is modelled in a frame of its own
// (Mason.within), as a straight wall, so that arches, hoods and reveals are those of the walls.
import { SURFACE } from '../materials.js';
import { TILE } from '../paint/ashlar.js';
import { unit } from '../mesh.js';
import { archCurve, hood, voussoirs } from './arch.js';
import { windowRing } from './wall.js';
import { corners, lengths } from '../../../blueprints/tower.js';

/** How dark the inside of the walls is: little light gets in through the openings. */
const INSIDE = .5;

/** The frame of face `i` of `sides`: its middle on the ground, and the turn that lays its x along it and its z out of it. */
export function faceFrame(sides, i, y = 0) {
  const c = corners(sides), a = c[i], b = c[(i + 1) % c.length], [angle] = sides[i];
  return { at: [(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], turn: Math.PI / 2 - angle };
}

/** The outline of a face from x0 to x1 and from `bottom` to `top`, cut from below by a door. */
function outlineOf(x0, x1, bottom, top, door, ring) {
  const ring2 = [[x0, bottom]];
  if (door) {
    const l = door.mid - door.wide / 2, r = door.mid + door.wide / 2;
    ring2.push([l, bottom], [l, door.spring], [l - ring, door.spring], ...archCurve(door, ring).slice(1, -1), [r + ring, door.spring], [r, door.spring], [r, bottom]);
  }
  ring2.push([x1, bottom], [x1, top], [x0, top]);
  return ring2;
}

/**
 * The stages of `plan` from `bottom`. `shift` is that of the Mason, which the ashlar of the faces starts from; their courses run on
 * round the tower, which takes a whole number of stones.
 */
export function towerBody(m, plan, bottom, rand) {
  const T = plan.sizes, ring = T.ring, inner = corners(plan.inside);
  plan.stages.forEach((stage, k) => {
    const { sides, y0, y1 } = stage, long = lengths(sides), around = long.reduce((s, l) => s + l, 0), scale = Math.max(1, Math.round(around / TILE)) * TILE / around;
    const innerLong = lengths(plan.inside), from = k ? y0 : bottom;
    let along = 0;
    sides.forEach(([, d], i) => {
      const L = long[i], t = d - plan.inside[i][1], mine = plan.openings.filter((o) => o.side === i && o.sill >= y0 - 1e-6 && o.sill < y1);
      const door = mine.find((o) => o.type === 'door'), windows = mine.filter((o) => o !== door), start = along;
      along += L;
      m.within(faceFrame(sides, i), () => {
        const holes = windows.map((o) => windowRing(o, ring));
        const uv = (u, v) => [((start + u + L / 2) * scale + m.shift) / TILE, -v / TILE], normal = plan.round ? (u) => unit([u, 0, d]) : undefined;
        m.plane(outlineOf(-L / 2, L / 2, from, y1, door, ring), holes, (u, v) => [u, v, 0], [0, 0, 1], 1, { uv, normal });
        const Li = innerLong[i];
        m.plane(outlineOf(-Li / 2, Li / 2, from, y1, door, ring), holes, (u, v) => [u, v, -t], [0, 0, -1], INSIDE, { uv: (u, v) => [(u + L / 2 + start) / TILE, -v / TILE] });
        for (const o of mine) {
          const left = o.mid - o.wide / 2, right = o.mid + o.wide / 2, base = o === door ? from : o.sill;
          if (o === door) { m.reveal([[right, base], [right, o.spring]], -t, 0); m.reveal([[left, o.spring], [left, base]], -t, 0); }
          else { m.reveal([[left, base], [right, base], [right, o.spring]], -t, 0); m.reveal([[left, o.spring], [left, base]], -t, 0); }
          voussoirs(m, o, { ring, z0: -t, z1: 0, from: rand() * 1.5 });
          hood(m, o, { ring, z: 0, side: 1, size: T.hood, from: rand() * 1.5 });
        }
      });
    });
    // Where the next stage is set back, a weathering throws the rain off this one.
    const next = plan.stages[k + 1];
    if (!next) return;
    const low = corners(sides), high = corners(next.sides);
    sides.forEach(([angle, d], i) => {
      const j = (i + 1) % sides.length, back = d - next.sides[i][1], rise = back * 1.2, n = unit([Math.cos(angle) * rise, back, Math.sin(angle) * rise]);
      m.face(SURFACE.ASHLAR, [[low[i][0], y1, low[i][1]], [low[j][0], y1, low[j][1]], [high[j][0], y1 + rise, high[j][1]], [high[i][0], y1 + rise, high[i][1]]], n);
    });
  });
  // A floor inside, which the door looks onto, and a ceiling under the top, which the windows look up to.
  m.face(SURFACE.ASHLAR, inner.map(([x, z]) => [x, .03, z]), [0, 1, 0], null, INSIDE);
  m.face(SURFACE.ASHLAR, inner.map(([x, z]) => [x, plan.high - .02, z]), [0, -1, 0], null, INSIDE * .8);
}
