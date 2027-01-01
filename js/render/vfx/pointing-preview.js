// Pointing at things on the playground: finds what is under the pointer, has the renderer draw a ring round it and gives the mouse its pointer.
import { KIND } from '../../data/enums.js';
import { hx, hz, worldToHex } from '../../gameplay/hex.js';
import { makeEnemy } from '../../gameplay/entities.js';
import { mountCursors } from '../../ui/cursors.js';
import { prepareGoods } from '../goods/goods.js';
import { createCreature } from '../models/world-models.js';

/** `busy()` says that the pointer is needed for something else. `cell` of what it returns is the cell under the pointer, a new array each time it is looked for. */
export function mountPointing(r, busy) {
  const cursor = mountCursors(r.cv), seen = new Float64Array(37);
  let over = false, x = 0, y = 0, again = false, entities = null;
  r.cv.addEventListener('pointermove', (e) => { over = true; x = e.clientX; y = e.clientY; });
  r.cv.addEventListener('pointerleave', () => { over = false; });
  /** Whether the pointer, the camera or anything on the stage is elsewhere than at the last look. */
  function moved() {
    let changed = false, i = 0, things = 0;
    const check = (v) => { if (seen[i] !== v) { seen[i] = v; changed = true; } i++; };
    check(x); check(y);
    for (const v of r.camera.matrixWorld.elements) check(v);
    for (const v of r.camera.projectionMatrix.elements) check(v);
    for (const { g } of r.creatures.values()) things += 1 + g.position.x * 3 + g.position.z * 7;
    check(things);
    check(r.dyn.size);
    check(r.view.state.entities === entities ? 0 : 1);
    entities = r.view.state.entities;
    return changed;
  }
  const own = {
    cell: null,
    /** Once a frame. */
    update() {
      if (!over || busy()) {
        if (own.cell) { own.cell = r.target = null; seen.fill(NaN); cursor(null); }
        return;
      }
      const now = moved();
      if (!now && !again) return;
      again = now; // once more afterwards: what has just come stands in its place only when it has been drawn
      own.cell = r.screenToTile(x, y);
      const target = r.targetAt(...own.cell);
      r.target = target?.id ?? null;
      cursor(target?.kind ?? null);
    },
  };
  return own;
}

/** One or two of every kind of target, in rows round the stage. Returns the models that have to be removed again. */
export function targetScene(r, state, stage) {
  prepareGoods(r); // the wood of barrels, crates and chests
  const at = (across, along) => worldToHex(hx(stage.x, stage.y) + (across + along) * 1.2, hz(stage.x, stage.y) + (along - across) * 1.2); // rows across the view
  const thing = (type, across, along, more) => { const [x, y] = at(across, along); state.entities[type] = { id: type, kind: KIND.OBJECT, type, x, y, items: [{ id: 'healing_potion', q: 1 }], ...more }; };
  const foe = (type, across, along, more) => { const [x, y] = at(across, along); state.entities[type] = Object.assign(makeEnemy(type, x, y, 'test'), { id: type }, more); };
  foe('bandit', -1.5, -1.5); foe('wolf', -0.5, -1.5); foe('bandit_archer', 2.5, -1.5, { dead: true, hp: 0, items: [{ id: 'healing_potion', q: 1 }] });
  thing('chest', -1.5, 0); thing('pile', 1.1, 0.8); thing('barrel', -0.5, 0, { liquid: 'oil' }); thing('crate', 0.5, 0); thing('well', 1.7, 0); thing('campfire', 2.8, 0, { lit: true });
  thing('bush', -0.2, 1.5, { herb: 'healroot' }); thing('ore', -0.9, 1.3); thing('tree', -2.7, -1.5); thing('geyser', 1.6, 1.3); thing('trap', 2.6, 1.3);
  return [['player:ranger', 0.5, -1.5], ['npc:villager', 1.5, -1.5]].map(([key, across, along]) => {
    const [x, y] = at(across, along);
    return createCreature(r, key, { x: hx(x, y), z: hz(x, y), yaw: Math.PI / 4, ...key.startsWith('player') && { color: '#3a7fae' } });
  });
}
