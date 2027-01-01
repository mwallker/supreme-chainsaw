// The houses of data/levels.js as the simulation knows them: walls that stop creatures, a doorway to go through, and furniture to walk
// round. All of it comes from the plan of blueprints/house.js that the renderer draws, so what one sees and what one bumps into are the same.
import { FURNISHING, KIND } from '../data/enums.js';
import { FORM } from './enums.js';
import { cottagePlan, covers, PATH, WALL } from '../blueprints/house.js';
import { blocks } from '../data/blocking.js';
import { placeAt } from '../util.js';
import { hx, hz, worldToHex } from './hex.js';

const FACING = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
/** Does one have to walk round it? All that belongs to a house is large enough. */
const solid = (type) => blocks({ kind: KIND.FIXTURE, type });

/** A house at x, z whose door looks to the side `facing`, turned by `turn` degrees from there. Plain data that is saved and sent to other players. */
export const houseAt = (x, z, { facing = 'south', turn = 0, ...options }) => ({ x, z, yaw: FACING[facing] + turn * Math.PI / 180, options });

const plans = new Map();
/** Its plan. The chests of the game are real ones, so it has none of its own. */
export function housePlan({ options }) {
  const key = JSON.stringify(options);
  if (!plans.has(key)) { const plan = cottagePlan(options); plans.set(key, { ...plan, furniture: plan.furniture.filter((f) => f.kind !== 'chest') }); }
  return plans.get(key);
}

/** Its walls as [ax, az, bx, bz, height, thickness, 1]. The last says that they belong to a house, which is drawn as a whole. */
export function houseWalls(house) {
  const { out } = placeAt(house.x, house.z, house.yaw);
  return housePlan(house).walls.map(([ax, az, bx, bz, high, thick]) => [...out(ax, az), ...out(bx, bz), high, thick, 1]);
}

/** Its outline as a rectangle that is turned by less than 45 degrees, like the other buildings of a level. */
export function houseRect(house) {
  const { main, wing } = housePlan(house), z1 = wing?.z1 ?? main.z1, turns = Math.round(house.yaw / (Math.PI / 2));
  const [cx, cz] = placeAt(house.x, house.z, house.yaw).out(0, (main.z0 + z1) / 2), half = [(main.x1 - main.x0) / 2, (z1 - main.z0) / 2];
  const [w, d] = turns % 2 ? half.reverse() : half;
  return { type: FORM.RECT, ax: cx - w, bx: cx + w, az: cz - d, bz: cz + d, rot: turns * Math.PI / 2 - house.yaw, splitLevel: false, house };
}

/** Is a point indoors, up to `pad` metres from the middle of the walls? */
export function indoors(house, x, z, pad = 0) {
  const { main, wing } = housePlan(house), [u, v] = placeAt(house.x, house.z, house.yaw).back(x, z);
  const inside = (x0, x1, z0, z1) => u > x0 + pad && u < x1 - pad && v > z0 + pad && v < z1 - pad;
  return inside(main.x0, main.x1, main.z0, main.z1) || !!wing && inside(wing.x0, wing.x1, main.z1 - 2 * pad, wing.z1);
}
const REACH = 8; // no house reaches further than this from its middle
/** Is a point under the house, its lean-to or the flags at its door? */
export const underHouse = (house, x, z, pad = 0) => (x - house.x) ** 2 + (z - house.z) ** 2 < REACH ** 2 && covers(housePlan(house), ...placeAt(house.x, house.z, house.yaw).back(x, z), pad);

/** The middle of its doorway and a point outside in front of it. */
export function doorway(house, away = PATH) {
  const { door: [u, v], doorFacing: [du, dv] } = housePlan(house), { out } = placeAt(house.x, house.z, house.yaw);
  return { at: out(u, v), front: out(u + du * away, v + dv * away) };
}

/** Every cell whose middle lies within `reach` metres of the house, as [x, y, wx, wz]. */
export function cellsRound({ x, z }, reach = REACH) {
  const [x0, y0] = worldToHex(x - reach, z - reach), [x1, y1] = worldToHex(x + reach, z + reach), list = [];
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0 - 1; cx <= x1 + 1; cx++) list.push([cx, cy, hx(cx, cy), hz(cx, cy)]);
  return list;
}

const rooms = new WeakMap();
/** The cells inside a house where a fire burns on the hearth, as [x, y]: it lights every corner. None if it has no hearth. */
export function litRooms(house) {
  if (!rooms.has(house)) rooms.set(house, housePlan(house).furniture.some((f) => f.kind === FURNISHING.HEARTH) ? cellsRound(house).filter(([, , x, z]) => indoors(house, x, z)).map(([x, y]) => [x, y]) : []);
  return rooms.get(house);
}

/** Is there furniture, a chimney or something in the yard within `pad` metres of a point? */
function furnished(house, x, z, pad = 0) {
  const { furniture, props, chimney } = housePlan(house), [u, v] = placeAt(house.x, house.z, house.yaw).back(x, z);
  return solid('chimney') && Math.abs(u - chimney.x) < chimney.w / 2 + pad && Math.abs(v - chimney.z) < chimney.d / 2 + pad || props.some((p) => solid(p.kind) && Math.hypot(u - p.x, v - p.z) < p.r + pad)
    || furniture.some(({ kind, x: fx, z: fz, w, d, rot }) => {
      const c = Math.cos(rot), s = Math.sin(rot), du = u - fx, dv = v - fz;
      return solid(kind) && Math.abs(du * c - dv * s) < w / 2 + pad && Math.abs(du * s + dv * c) < d / 2 + pad;
    });
}
/** The houses of a level. Its hall, and the buildings of old saves, are none. */
export const housesOf = (info) => (info?.buildings || []).flatMap((b) => b.house || []);
/** The cells that furniture and the like keep creatures from. */
export function houseBlocks(info, map) {
  if (map.level) return [];
  return housesOf(info).flatMap((house) => cellsRound(house).filter(([x, y, wx, wz]) => map.inb(x, y) && furnished(house, wx, wz)).map(([x, y]) => map.idx(x, y)));
}
/** Cells along the walls for what is kept in the house, the ones furthest from the door first. */
export function storeCells(house) {
  const { at } = doorway(house), pad = WALL / 2 + 0.3, wall = pad + 0.45;
  return cellsRound(house).filter(([, , x, z]) => indoors(house, x, z, pad) && !indoors(house, x, z, wall) && !furnished(house, x, z, 0.35))
    .map(([x, y, wx, wz]) => [x, y, Math.hypot(wx - at[0], wz - at[1])]).sort((a, b) => b[2] - a[2]);
}
