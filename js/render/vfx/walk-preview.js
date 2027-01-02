// The playground's switches for the walking grid. The answers come from gameplay/walking.js, which the campaign asks as well, and the renderer
// draws them as it does there. No fight and no turns are needed: there is a figure, and it always has all of its movement.
import { KIND } from '../../data/enums.js';
import { SURFACE } from '../../gameplay/enums.js';
import { WorldMap, buildIndex, crowded, isBridge, stampWalls, truncatePath, walkable } from '../../gameplay/map.js';
import { obstacles, walkArea, walkGround, walkRoute, whyBlocked, APART, BLOCKED, BODY, OPEN } from '../../gameplay/walking.js';
import { makePlayer } from '../../gameplay/entities.js';
import { doorway, houseWalls, indoors } from '../../gameplay/houses.js';
import { recordsOf } from '../models/world-models.js';
import { CELL, STEPS, entPos, hexRange, hx, hz, worldToHex } from '../../gameplay/hex.js';
import { HEROES } from '../../data/heroes.js';
import { WALK } from '../../data/pace.js';
import { T, TILES } from '../../data/tiles.js';
import { COLORS } from '../walk-grid.js';
import { keepJson, readJson } from '../../platform/storage.js';
import { createView, wrap } from '../../platform/view.js';
import { ELEMENT, EVENT } from '../../platform/enums.js';
import { pageAddress } from '../../platform/page.js';

const LEGEND = [[OPEN, 'Has a way to it'], [APART, 'Could be stood on, no way there'], [BLOCKED, 'Blocked'], [BODY, 'Under another creature']];
const PACE = 1000 / WALK.fight; // metres per second
const LOOK = 250; // ms between two looks at what lies on the stage

/** `scene()` tells what is on the stage: { land, house, floor, objects, solids(), streamAt(x, z), inRock(x, z), frozen }. `land` changes with the ground, `floor` is the height of
 * that of the house, and `objects` stand there without being entities.
 * Which of the `solids` of the scenery are in the way says data/blocking.js, and a `frozen` river carries, as ice on deep water does in the game.
 * Nothing is drawn on the solid rock of a cave (`inRock`): it is cut off for the camera, and the grid would hang in the air.
 * `pointing` has the `cell` under the pointer, see pointing-preview.js.
 * Lava and the rift (`map.pit`) are as impassable as the lava of a level, also where they come down the hill (`streamAt`), but for the bridges over them (`map.crossings`). */
export function mountWalking(r, panel, stage, scene, pointing, changed) {
  const box = wrap(panel), get = (id) => box.find(id), ground = get('walkGround'), reach = get('walkReach'), speed = get('walkSpeed'), report = get('walkReport');
  const tint = get('walkTint'), opacity = get('walkOpacity'), edge = get('walkEdge'), LOOK_KEY = 'emberwake.showroom.v1.reach';
  const query = new URL(pageAddress()).searchParams, asked = (query.get('walk') || '').split(',');
  ground.set({ on: asked.includes('ground') });
  reach.set({ on: asked.includes('reach') });
  if (+query.get('steps')) speed.set({ value: +query.get('steps') / STEPS });
  // The colours of the area start as the game has them, or as they were left here.
  const kept = readJson(LOOK_KEY);
  const usual = r.areaL.look;
  const colour = (own, other) => /^#[0-9a-f]{6}$/.test(own) ? own : other;
  const choose = (look) => {
    tint.set({ value: colour(look?.color, usual.color) });
    edge.set({ value: colour(look?.edge, usual.edge) });
    opacity.set({ value: Math.round((look?.opacity >= 0 && look.opacity <= 1 ? look.opacity : usual.opacity) * 100) });
  };
  const paint = () => {
    r.areaL.tint({ color: tint.value, opacity: opacity.number / 100, edge: edge.value });
    get('walkOpacityValue').set({ value: opacity.value + '%' });
  };
  choose(kept);
  paint();
  get('walkLookReset').press(() => {
    choose(usual);
    paint();
    keepJson(LOOK_KEY, null);
  });
  for (const input of [tint, opacity, edge]) {
    input.whenInput(paint).whenChanged(() => keepJson(LOOK_KEY, r.areaL.look));
  }
  for (const [kind, text] of LEGEND) {
    get('walkLegend').add(createView(ELEMENT.TEXT, { text, style: { '--swatch': COLORS[kind] } }));
  }
  const { view } = r, { state } = view, hero = Object.keys(HEROES)[0];
  const me = Object.assign(makePlayer({ ...HEROES[hero], hero, attrs: { might: 3, finesse: 3, intellect: 3, vigor: 3 } }, stage.x, stage.y), { id: 'walker' });
  let map, index, land, seen = '', looked = -Infinity, cell = null, area = null, marks = null, way = null, aimed = '', floor = null, shown = false, bare = null;
  const on = () => ground.on || reach.on;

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
    marks = ground.on ? { ...walkGround(map, index, me), bare } : null;
    area = reach.on ? walkArea(map, index, me, speed.number * STEPS) : null;
    aimed = '';
  }
  const metres = (n) => n.toFixed(1).replace(/\.0$/, '') + ' m';
  /** The way to the cell under the pointer, and what the algorithm knows about it. */
  function aim() {
    const steps = speed.number * STEPS;
    let path = null, text = 'Point at the ground.';
    if (cell && map.inb(...cell)) {
      const [x, y] = cell, i = map.idx(x, y), pit = map.tiles[i] === T.LAVA && view.map.pit?.n, why = pit || whyBlocked(map, index, x, y);
      text = `Cell ${x}, ${y}: ${(pit || TILES[map.tiles[i]].n).toLowerCase()}, level ${map.elev[i]}${view.map.depth?.[i] ? `, ${view.map.depth[i].toFixed(1)} m of water` : ''}\n`;
      if (why) text += `Blocked by: ${why.toLowerCase()}`;
      else if (crowded(map, index, x, y)) text += 'Blocked by the body of a creature';
      else if (!reach.on) text += !marks || marks.kind[i] === OPEN ? 'Can be walked on' : 'Can be stood on, but no way leads there';
      else {
        path = walkRoute(map, index, me, x, y);
        text += !path?.length ? (x === me.x && y === me.y ? 'The figure stands here' : 'No way there')
          : `Way there: ${metres(path.steps * CELL)} of ${metres(steps * CELL)}${path.steps > steps ? ', too far' : ''}`;
      }
    }
    report.setText(text);
    r.overlay = { ground: marks, area, floor, path: path || undefined, from: entPos(me) };
  }
  function off() {
    if (state.entities.walker) { delete state.entities.walker; r.gl.shadowMap.needsUpdate = true; }
    if (r.overlay) r.overlay = r.hover = null;
    seen = aimed = ''; cell = null; way = null; shown = false; report.setText('');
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

  /** One of the switches has been turned. */
  const switched = () => {
    get('walkSpeedValue').set({ value: speed.value + ' m' });
    get('walkTools').set({ hidden: !on() });
    for (const row of [speed.around(ELEMENT.LABEL), get('walkLook'), get('walkHelp')]) row.set({ hidden: !reach.on });
    get('walkLegend').set({ hidden: !ground.on });
    seen = ''; looked = -Infinity;
    changed();
  };
  for (const input of [ground, reach, speed]) input.whenInput(switched);
  wrap(r.cv).listen(EVENT.PRESS, (press) => {
    if (!reach.on || way || !map || scene().busy) return;
    const [x, y] = r.screenToTile(press.x, press.y);
    if (press.shiftKey) { place(x, y); answer(); return; }
    const path = walkRoute(map, index, me, x, y);
    if (!path?.length) return;
    // As in a fight: as far as the movement goes.
    way = truncatePath(path, speed.number * STEPS).map((w) => [w[2] ?? hx(w[0], w[1]), w[3] ?? hz(w[0], w[1])]);
    r.overlay = { ground: marks, floor, path, from: entPos(me) };
  });

  return {
    /** For the address of the page. */
    remember(params) {
      const list = [ground.on && 'ground', reach.on && 'reach'].filter(Boolean).join(',');
      if (list) params.set('walk', list); else params.delete('walk');
      if (reach.on && speed.value !== speed.initialValue) params.set('steps', speed.number * STEPS); else params.delete('steps');
    },
    show() { switched(); },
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
      if (reach.on && state.entities.walker !== me) state.entities.walker = me;
      else if (!reach.on && state.entities.walker) delete state.entities.walker;
      if (way) { walk(dt); return; }
      if (pointing.cell !== cell) r.hover = cell = pointing.cell;
      const target = `${cell}|${me.x},${me.y}`;
      if (target !== aimed) { aimed = target; aim(); }
    },
  };
}
