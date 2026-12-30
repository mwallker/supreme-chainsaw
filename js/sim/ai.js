// Simple enemy brain: use a skill if possible, else attack, else close distance (avoiding hazards).
import { SKILL } from '../data/casts.js';
import { OBJECT } from '../data/objects.js';
import { ITEM } from '../data/items.js';
import { KIND } from '../data/enums.js';
import { AIM, SURFACE } from './enums.js';
import { ENEMIES } from '../data/enemies.js';
import { SKILLS } from './skills.js';
import { weaponOf } from './entities.js';
import { findPath, truncatePath, los } from './map.js';
import { surfaceAt } from './rules.js';
import { dist, chance } from '../util.js';
import { lightMap } from './light.js';

export function aiStep(G, e) {
  const r = G.rtOf(e.id);
  if (++r.aiSteps > 12) return null;
  if (e.ap <= 0 && e.mp <= 0) return null;
  const def = ENEMIES[e.type];
  const foes = G.players().filter((p) => !p.downed && (p.floor || 0) === (e.floor || 0) && G.inCombat(p));
  if (!foes.length) return null;
  const { map } = G;
  const index = G.index;
  const sees = (f) => los(map, index, e.x, e.y, f.x, f.y);
  // prefer close, weak and well-lit targets (unless we see in the dark)
  const L = lightMap(G.state, map), dv = !!def.darkvision;
  const score = (f) => dist(e.x, e.y, f.x, f.y) + f.hp / 8 + (dv ? 0 : (2 - L[map.idx(f.x, f.y)]) * 1.5);
  foes.sort((a, b) => score(a) - score(b));

  // 1) skills
  for (const sk of e.skills) {
    const s = SKILLS[sk.id];
    if (sk.cd > 0 || s.ap > e.ap) continue;
    if (s.target === AIM.SELF) {
      const adj = foes.some((f) => dist(e.x, e.y, f.x, f.y) <= 1);
      if ((sk.id === SKILL.RALLY && e.hp < e.maxHp * 0.5) || (sk.id === SKILL.CLEAVE && adj)) {
        G.castSkill(e, sk, {});
        return 900;
      }
      continue;
    }
    const t = foes.find((f) => dist(e.x, e.y, f.x, f.y) <= s.range && (!s.los || sees(f)));
    if (!t) continue;
    if (sk.id === SKILL.RAIN && (t.st.wet || !chance(0.5))) continue;
    if (s.target === AIM.ALLY) continue;
    G.castSkill(e, sk, { x: t.x, y: t.y, target: t });
    return 950;
  }
  // 2) basic attack
  const w = weaponOf(e);
  if (e.ap >= w.ap) {
    const t = foes.find((f) => dist(e.x, e.y, f.x, f.y) <= w.range && (w.range <= 1 || sees(f)));
    if (t) {
      e.ap -= w.ap;
      G.weaponAttack(e, t);
      return 750;
    }
  }
  // 3) move into range of the best target
  if (r.moved > 2) return null;
  let want = w.range;
  if (def.prefersRange) for (const sk of e.skills) if (SKILLS[sk.id].target !== AIM.SELF) want = Math.max(want, SKILLS[sk.id].range);
  const maxTiles = e.mp; // walking is free: only the movement left this turn limits it
  if (maxTiles <= 0) return null;
  const base = (x, y) => {
    const s = surfaceAt(G.state, map, map.idx(x, y));
    if (!s) return 0;
    if (s.e) return 8;
    if (s.type === SURFACE.FIRE && !(def.res?.fire >= 100)) return def.beast ? 30 : 8; // beasts will not run through flames
    if (s.type === SURFACE.POISON && !(def.res?.poison >= 100)) return 5;
    return 0;
  };
  const scared = def.beast ? fireSources(G, e) : null;
  const hazard = (x, y) => base(x, y) + (scared ? fearOfFire(scared, x, y) : 0);
  for (const t of foes) {
    const path = findPath(map, index, e.x, e.y, t.x, t.y, { range: want, needLos: want > 1, blockCreatures: G.creatureKeys(e), cost: hazard, maxNodes: 2500 });
    if (path && !path.length) return null; // in reach of this one already: the next one would only draw it to and fro
    if (!path) continue;
    const steps = truncatePath(path, maxTiles);
    if (!steps.length) continue;
    G.payMove(e, steps.steps);
    G.startPath(e, steps, null);
    r.moved = (r.moved || 0) + 1;
    return 200;
  }
  return null;
}

// C1: beasts shy away from campfires and torches, so a lit camp breaks their formation.
const FEAR_RANGE = 2.5;
function fireSources(G, self) {
  const out = [];
  for (const o of Object.values(G.state.entities)) {
    if (o === self || o.dead) continue;
    if (o.kind === KIND.OBJECT) { if ((o.type === OBJECT.CAMPFIRE || o.type === OBJECT.FORGE) && o.lit) out.push(o); }
    else if (o.eq?.offhand?.id === ITEM.LIT_TORCH && o.kind !== KIND.ENEMY) out.push(o);
  }
  return out;
}
const fearOfFire = (sources, x, y) => (sources.some((o) => dist(o.x, o.y, x, y) <= FEAR_RANGE) ? 6 : 0);
