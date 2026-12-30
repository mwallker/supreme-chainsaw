// The playground's switches for the walking grid. The answers come from sim/walking.js, which the campaign asks as well, and the renderer
// draws them as it does there. No fight and no turns are needed: there is a figure, and it always has all of its movement.
import { KIND } from '../../data/enums.js';
import { SURFACE } from '../../sim/enums.js';
import { WorldMap, buildIndex, crowded, footprint, isBridge, stampWalls, truncatePath, walkable } from '../../sim/map.js';
import { obstacles, walkArea, walkGround, walkRoute, whyBlocked, APART, BLOCKED, BODY, OPEN } from '../../sim/walking.js';
import { makePlayer } from '../../sim/entities.js';
import { doorway, houseWalls, indoors } from '../../sim/houses.js';
import { recordsOf } from '../models/world-models.js';
import { CELL, STEPS, entPos, hexRange, hx, hz, worldToHex } from '../../sim/hex.js';
import { HEROES } from '../../data/heroes.js';
import { WALK } from '../../data/pace.js';
import { T, TILES } from '../../data/tiles.js';
import { COLORS } from '../walk-grid.js';

const LEGEND = [[OPEN, 'Has a way to it'], [APART, 'Could be stood on, no way there'], [BLOCKED, 'Blocked'], [BODY, 'Under another creature']];
const PACE = 1000 / WALK.fight; // metres per second
const LOOK = 250; // ms between two looks at what lies on the stage

/** `scene()` tells what is on the stage: { land, house, floor, objects, solids(), streamAt(x, z), inRock(x, z), frozen }. `land` changes with the ground, `floor` is the height of
 * that of the house, and `objects` stand there without being entities.
 * Which of the `solids` of the scenery are in the way says data/blocking.js, and a `frozen` river carries, as ice on deep water does in the game.
 * Nothing is drawn on the solid rock of a cave (`inRock`): it is cut off for the camera, and the grid would hang in the air.
 * Lava and the rift (`map.pit`) are as impassable as the lava of a level, also where they come down the hill (`streamAt`), but for the bridges over them (`map.crossings`). */
export function mountWalking(r, panel, stage, scene, changed) {
  const get = (id) => panel.querySelector('#' + id), ground = get('walkGround'), reach = get('walkReach'), speed = get('walkSpeed'), report = get('walkReport');
  const tint = get('walkTint'), opacity = get('walkOpacity'), edge = get('walkEdge'), LOOK_KEY = 'emberwake.showroom.v1.reach';
  const query = new URLSearchParams(location.search), asked = (query.get('walk') || '').split(',');
  ground.checked = asked.includes('ground');
  reach.checked = asked.includes('reach');
  if (+query.get('steps')) speed.value = +query.get('steps') / STEPS;
  // The colours of the area start as the game has them, or as they were left here.
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(LOOK_KEY)); } catch { /* nothing kept, or no storage */ }
  const usual = r.areaL.look;
  const colour = (own, other) => /^#[0-9a-f]{6}$/.test(own) ? own : other;
  const choose = (look) => {
    tint.value = colour(look?.color, usual.color);
    edge.value = colour(look?.edge, usual.edge);
    opacity.value = Math.round((look?.opacity >= 0 && look.opacity <= 1 ? look.opacity : usual.opacity) * 100);
  };
  const paint = () => {
    r.areaL.tint({ color: tint.value, opacity: opacity.valueAsNumber / 100, edge: edge.value });
    get('walkOpacityValue').value = opacity.value + '%';
  };
  choose(kept);
  paint();
  get('walkLookReset').onclick = () => {
    choose(usual);
    paint();
    try { localStorage.removeItem(LOOK_KEY); } catch { /* no storage */ }
  };
  for (const input of [tint, opacity, edge]) {
    input.oninput = paint;
    input.onchange = () => { try { localStorage.setItem(LOOK_KEY, JSON.stringify(r.areaL.look)); } catch { /* no storage */ } };
  }
  for (const [kind, text] of LEGEND) {
    const line = document.createElement('span');
    line.style.setProperty('--swatch', COLORS[kind]);
    line.textContent = text;
    get('walkLegend').append(line);
  }
  const { view } = r, { state } = view, hero = Object.keys(HEROES)[0];
  const me = Object.assign(makePlayer({ ...HEROES[hero], hero, attrs: { might: 3, finesse: 3, intellect: 3, vigor: 3 } }, stage.x, stage.y), { id: 'walker' });
  let map, index, land, seen = '', looked = -Infinity, pointer = null, cell = null, area = null, marks = null, way = null, aimed = '', eye = '', floor = null, shown = false, bare = null;
  const on = () => ground.checked || reach.checked;

  /** Who and what is there besides the figure, by id. The training dummy is a model of the page, and in no simulation. */
  const others = () => recordsOf(r, state).filter((e) => e !== me);
  /** The map as the rules see it: that of the playground, with the walls of the house on it. */
  function learn({ house, floor: high, objects, solids, streamAt, inRock, frozen }) {
    floor = house && high !== null ? (x, z) => indoors(house, x, z) ? high : null : null;
    const own = view.map, walls = house ? houseWalls(house) : null;
    map = new WorldMap(own.W, own.H, own.tiles.slice(), own.elev.slice());
    if (own.pit?.block) map.tiles.forEach((t, k) => { if (t === T.SHALLOW || streamAt(hx(k % map.W, Math.floor(k / map.W)), hz(k % map.W, Math.floor(k / map.W)))) map.tiles[k] = T.LAVA; });
    for (const { cells } of own.crossings || []) for (const k of cells) map.tiles[k] = T.ROCKY; // on a bridge
    if (walls) stampWalls(map, walls);
    const things = solids();
    bare = new Set(things.filter((o) => o.type === 'cliff').map((o) => map.idx(...worldToHex(o.x, o.z))));
    if (inRock) map.tiles.forEach((_, k) => { const x = k % map.W, y = Math.floor(k / map.W); if (inRock(hx(x, y), hz(x, y))) bare.add(k); });
    const entities = Object.fromEntries(others().map((e) => [e.id, e]));
    const surfaces = { ...state.surfaces };
    if (frozen) map.tiles.forEach((t, k) => { if (t === T.DEEP) surfaces[k] = { type: SURFACE.ICE }; });
    [...objects, ...obstacles(map, things)].forEach((o, i) => { entities['walk-' + i] = { id: 'walk-' + i, kind: KIND.OBJECT, ...o }; });
    index = buildIndex({ entities, surfaces, levelInfo: { walls, buildings: house ? [{ house }] : [] } }, map);
  }
  const free = (x, y) => walkable(map, index, x, y) && !crowded(map, index, x, y);
  /** Puts the figure on the free cell nearest to x, y. */
  function place(x, y) {
    const spot = hexRange(x, y, 24).filter(([cx, cy]) => map.inb(cx, cy) && free(cx, cy))
      .sort((a, b) => Math.hypot(hx(...a) - hx(x, y), hz(...a) - hz(x, y)) - Math.hypot(hx(...b) - hx(x, y), hz(...b) - hz(x, y)))[0];
    if (spot) [me.x, me.y] = spot;
    delete me.wx; delete me.wz;
    way = null;
  }
  /** What the answers depend on. */
  function facts(now) {
    const bodies = others().map((e) => `${e.type}${e.x},${e.y}${e.dead ? '-' : ''}`), bridges = [];
    for (const k in state.surfaces) if (isBridge(state.surfaces[k], view.map.tiles[k])) bridges.push(k);
    return JSON.stringify([now.land, now.house, now.floor, now.objects, now.frozen, bodies, bridges]);
  }
  function answer() {
    marks = ground.checked ? { ...walkGround(map, index, me), bare } : null;
    area = reach.checked ? walkArea(map, index, me, speed.valueAsNumber * STEPS) : null;
    aimed = '';
  }
  /** The creature whose body covers a cell. */
  const bodyAt = (i) => { for (const c of index.creatures.values()) if (c !== me && footprint(map, c.x, c.y).has(i)) return c; return null; };
  const metres = (n) => n.toFixed(1).replace(/\.0$/, '') + ' m';
  /** The way to the cell under the pointer, and what the algorithm knows about it. */
  function aim() {
    const steps = speed.valueAsNumber * STEPS;
    let path = null, who = null, text = 'Point at the ground.';
    if (cell && map.inb(...cell)) {
      const [x, y] = cell, i = map.idx(x, y), pit = map.tiles[i] === T.LAVA && view.map.pit?.n, why = pit || whyBlocked(map, index, x, y);
      text = `Cell ${x}, ${y}: ${(pit || TILES[map.tiles[i]].n).toLowerCase()}, level ${map.elev[i]}${view.map.depth?.[i] ? `, ${view.map.depth[i].toFixed(1)} m of water` : ''}\n`;
      who = x === me.x && y === me.y ? me : bodyAt(i);
      if (why) text += `Blocked by: ${why.toLowerCase()}`;
      else if (crowded(map, index, x, y)) text += 'Blocked by the body of a creature';
      else if (!reach.checked) text += !marks || marks.kind[i] === OPEN ? 'Can be walked on' : 'Can be stood on, but no way leads there';
      else {
        path = walkRoute(map, index, me, x, y);
        text += !path?.length ? (x === me.x && y === me.y ? 'The figure stands here' : 'No way there')
          : `Way there: ${metres(path.steps * CELL)} of ${metres(steps * CELL)}${path.steps > steps ? ', too far' : ''}`;
      }
    }
    report.textContent = text;
    r.overlay = { ground: marks, area, floor, path: path || undefined, who, pathBudget: steps, from: entPos(me) };
  }
  function off() {
    if (state.entities.walker) { delete state.entities.walker; r.gl.shadowMap.needsUpdate = true; }
    if (r.overlay) r.overlay = r.hover = null;
    seen = aimed = eye = ''; way = null; shown = false; report.textContent = '';
  }
  /** One frame of walking along `way`, a list of points. */
  function walk(dt) {
    let [x, z] = entPos(me), left = PACE * dt;
    while (way.length && left > 0) {
      const [tx, tz] = way[0], d = Math.hypot(tx - x, tz - z), f = d > left ? left / d : 1;
      x += (tx - x) * f; z += (tz - z) * f; left -= d;
      if (f === 1) way.shift();
    }
    [me.x, me.y] = worldToHex(x, z);
    me.wx = x; me.wz = z;
    if (!way.length) { way = null; answer(); }
  }

  for (const input of [ground, reach, speed]) input.oninput = () => {
    get('walkSpeedValue').value = speed.value + ' m';
    get('walkTools').hidden = !on();
    for (const el of [speed.closest('label'), get('walkLook'), get('walkHelp')]) el.hidden = !reach.checked;
    get('walkLegend').hidden = !ground.checked;
    seen = ''; looked = -Infinity;
    changed();
  };
  const point = (e) => { pointer = [e.clientX, e.clientY]; };
  r.cv.addEventListener('pointermove', point);
  r.cv.addEventListener('pointerleave', () => { pointer = null; });
  r.cv.addEventListener('click', (e) => {
    if (!reach.checked || way || !map || scene().busy) return;
    const [x, y] = r.screenToTile(e.clientX, e.clientY);
    if (e.shiftKey) { place(x, y); answer(); return; }
    const path = walkRoute(map, index, me, x, y);
    if (!path?.length) return;
    // As in a fight: as far as the movement goes.
    way = truncatePath(path, speed.valueAsNumber * STEPS).map((w) => [w[2] ?? hx(w[0], w[1]), w[3] ?? hz(w[0], w[1])]);
    r.overlay = { ground: marks, floor, path, pathBudget: speed.valueAsNumber * STEPS, from: entPos(me) };
  });

  return {
    /** For the address of the page. */
    remember(params) {
      const list = [ground.checked && 'ground', reach.checked && 'reach'].filter(Boolean).join(',');
      if (list) params.set('walk', list); else params.delete('walk');
      if (reach.checked && speed.value !== speed.defaultValue) params.set('steps', speed.valueAsNumber * STEPS); else params.delete('steps');
    },
    show() { ground.oninput(); },
    me,
    /** Once a frame. Works something out only when the stage, the figure or the pointer has changed. */
    update(dt, now) {
      if (!on()) { if (shown) off(); return; }
      shown = true;
      if (now - looked > LOOK && !way) {
        looked = now;
        const what = scene(), next = facts(what);
        if (next !== seen) {
          seen = next;
          learn(what);
          if (what.land !== land) { // new ground: begin before the stage, or before the door of the house
            land = what.land;
            place(...(what.house ? worldToHex(...doorway(what.house, 2.2).front) : [stage.x, stage.y + 3]));
          } else if (!free(me.x, me.y)) place(me.x, me.y);
          answer();
        }
      }
      if (reach.checked && state.entities.walker !== me) state.entities.walker = me;
      else if (!reach.checked && state.entities.walker) delete state.entities.walker;
      if (way) { walk(dt); return; }
      const from = pointer ? [...pointer, ...r.camera.matrixWorld.elements, ...r.camera.projectionMatrix.elements].join() : '';
      if (from !== eye) { eye = from; cell = pointer && r.screenToTile(...pointer); r.hover = cell; }
      const target = `${cell}|${me.x},${me.y}`;
      if (target !== aimed) { aimed = target; aim(); }
    },
  };
}
