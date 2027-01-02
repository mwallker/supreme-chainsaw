// The minimap of the campaign: puts the component of js/ui/minimap.js in its frame and tells it of the land and of who is where.
import { TILES } from '../../data/tiles.js';
import { ENEMIES } from '../../data/enemies.js';
import { questMarkers } from '../../gameplay/quests.js';
import { hx, hz, ROW, CELL } from '../../gameplay/hex.js';
import { dist } from '../../util.js';
import { findById } from '../../platform/page.js';
import { createComponent } from '../components.js';
import { COMPONENT, MARK } from '../enums.js';

const SEEN = 14; // how near a party member an enemy must be to show

/** Returns what draws the minimap anew: call it a few times a second. */
export function mountMinimap(view, renderer) {
  const minimap = createComponent(COMPONENT.MINIMAP, { pressed: ({ x, y }) => renderer.lookAt(hx(x, y), hz(x, y)) });
  findById('minimap').clear().add(minimap.view);
  let shown = null;
  return () => {
    const map = view.map, S = view.state, info = S.levelInfo;
    if (map !== shown) { shown = map; minimap.map({ width: map.W, height: map.H, row: ROW, color: (i) => TILES[map.tiles[i]].c }); }
    const all = Object.values(S.entities), players = all.filter((e) => e.kind === 'player'), marks = [];
    const alive = new Set(all.filter((e) => e.kind === 'enemy' && !e.dead).map((e) => e.grp));
    const mark = ({ x, y }, kind, color) => marks.push({ x, y, kind, color });
    if (info) {
      for (const c of info.checkpoints) mark(c, MARK.CHECKPOINT);
      for (const en of info.encounters) if (alive.has(en.id)) mark(en, en.boss ? MARK.LAIR : MARK.CAMP);
      mark(info.exit, MARK.EXIT);
    }
    for (const e of all) {
      if (e.kind === 'enemy' && !e.dead && players.some((p) => dist(p.x, p.y, e.x, e.y) < SEEN)) mark(e, ENEMIES[e.type].boss ? MARK.BOSS : MARK.ENEMY);
      else if (e.kind === 'npc' && !e.questId) mark(e, MARK.PERSON);
    }
    for (const e of questMarkers(S)) mark(e, MARK.QUEST);
    for (const p of players) mark(p, p.id === view.myEid ? MARK.SELF : MARK.PLAYER, p.color);
    const radius = 13 / renderer.cam.zoom / CELL;
    minimap.show({ focus: S.entities[view.myEid], marks, camera: { x: renderer.cam.x / CELL, y: renderer.cam.y / (CELL * ROW), rx: radius, ry: radius / ROW } });
  };
}
