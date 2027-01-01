// Skills: what they cost and what they do. Rules only: how a skill looks, sounds and moves is in data/casts.js, and
// cast() runs at the moment it lands. target: 'self' | 'enemy' | 'ally' | 'tile'
import { SKILL } from '../data/casts.js';
import { ATTR, DAMAGE, ELEMENT, KIND, STATUS_ID } from '../data/enums.js';
import { AIM, ATTACK, SURFACE } from './enums.js';
import { circleTiles, dist } from '../util.js';
import { dealDamage, applyElement, strike, applyArea, addStatus, heal, windArea, windCells, cleanse, raiseStone } from './rules.js';
import { walkable } from './map.js';
import { hx, hz, worldToHex, CELL, STEPS } from './hex.js';
import { OBJECTS } from '../data/objects.js';
import { blocks } from '../data/blocking.js';
import { weaponOf, ammoOf, statMult } from './entities.js';
import { ELEMENT_COLOR as EC } from './elements.js';

const spell = (G, e, a, b) => Math.round(G.dice.int(a, b) * statMult(e, ATTR.INTELLECT));
/** Unit vector (world x, z) pointing from one cell to another. */
const dirTo = (ax, ay, bx, by) => { const dx = hx(bx, by) - hx(ax, ay), dz = hz(bx, by) - hz(ax, ay), L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };

export const SKILLS = {
  cleave: { n: 'Cleave', i: '⟳', c: '#ff9b6b', ap: 2, cd: 2, range: 0, target: AIM.SELF, aoe: 1, damageType: DAMAGE.WEAPON, d: 'Hit every adjacent enemy for 80% weapon damage.',
    cast(G, e) {
      const w = weaponOf(e);
      let n = 0;
      for (const [x, y] of circleTiles(e.x, e.y, 1)) for (const c of G.creaturesAt(x, y)) if (G.hostile(e, c) && G.rollHit(e, c, ATTACK.MELEE, 'Cleave')) { dealDamage(G, c, Math.round(G.dice.roll(w.dmg) * statMult(e, ATTR.MIGHT) * 0.8), w.type, e); n++; }
      return n ? null : 'nobody in reach';
    } },
  slam: { attack: true, n: 'Slam', i: '✊', c: '#ffb36b', ap: 2, cd: 3, range: 1, target: AIM.ENEMY, damageType: DAMAGE.PHYSICAL, d: 'A crushing blow that hurls the target 3 m: into walls, off ledges, into lava or deep water.',
    cast(G, e, { target, miss }) {
      if (miss) return;
      dealDamage(G, target, Math.round(G.dice.int(4, 7) * statMult(e, ATTR.MIGHT)), this.damageType, e);
      if (!target.dead) G.knockback(target, e.x, e.y, 3);
    } },
  shield_bash: { attack: true, n: 'Shield Bash', i: '⛉', c: '#ffd27f', ap: 2, cd: 3, range: 1, target: AIM.ENEMY, damageType: DAMAGE.PHYSICAL, d: 'Knock an enemy back 2 tiles (through any surfaces). 50% stun. Requires a shield.',
    req: (e) => (e.kind === KIND.PLAYER && !e.eq?.offhand ? 'Requires a shield' : null),
    cast(G, e, { target, miss }) {
      if (miss) return;
      dealDamage(G, target, Math.round(G.dice.int(2, 4) * statMult(e, ATTR.MIGHT)), this.damageType, e);
      G.knockback(target, e.x, e.y, 2);
      if (G.dice.chance(0.5)) addStatus(G, target, STATUS_ID.STUNNED, 1);
    } },
  frost_nova: { n: 'Frost Nova', i: '✳', c: '#bfefff', ap: 2, cd: 3, range: 0, target: AIM.SELF, aoe: 1, damageType: DAMAGE.FROST, d: 'Frost bursts from you: frost damage to adjacent foes (each rolls to hit) and freezes water and blood around you.',
    cast(G, e) {
      for (const [x, y] of circleTiles(e.x, e.y, 1)) {
        const nova = (function* () { for (const c of G.creaturesAt(x, y)) if (G.hostile(e, c) && G.rollHit(e, c, ATTACK.SPELL, 'Frost Nova')) yield c; })(); // lazily: each foe rolls to hit, then takes damage
        strike(G, e, x, y, this.damageType, () => spell(G, e, 4, 7), { targets: nova, tile: x !== e.x || y !== e.y ? undefined : false });
      }
    } },
  rally: { n: 'Second Wind', i: '✚', c: '#6ee07a', ap: 1, cd: 4, range: 0, target: AIM.SELF, effectType: ELEMENT.HOLY, d: 'Heal yourself for 6 + Might.',
    cast(G, e) { heal(G, e, 6 + (e.attrs?.might || 3)); } },
  aimed_shot: { n: 'Aimed Shot', i: '◎', c: '#ffe08a', ap: 3, cd: 2, range: 8, los: true, target: AIM.ENEMY, damageType: DAMAGE.WEAPON, d: 'A careful shot for 160% damage. Requires a bow.',
    req: (e) => (!weaponOf(e).ammo ? 'Requires a bow' : ammoOf(e) ? null : 'Out of arrows'),
    cast(G, e, { target }) { return G.weaponStrike(e, target, 1.6); } },
  flare_shot: { attack: true, n: 'Flare Arrow', i: '➹', c: EC.fire, ap: 2, cd: 3, range: 8, los: true, target: AIM.TILE, damageType: DAMAGE.FIRE, d: 'A burning arrow: fire damage, and ignites the target tile (oil! poison!).',
    req: (e) => (e.kind === KIND.ENEMY || weaponOf(e).ammo ? null : 'Requires a bow'), // (a bandit archer carries fire arrows of its own)
    cast(G, e, { x, y, miss }) {
      strike(G, e, x, y, this.damageType, () => Math.round(G.dice.int(3, 5) * statMult(e, ATTR.FINESSE)), { miss, tile: { ignite: true } });
    } },
  dash: { n: 'Dash', i: '»', c: '#8fd0ff', ap: 1, cd: 3, range: 0, target: AIM.SELF, d: '+6 m of movement this turn.',
    cast(G, e) { e.mp += 6 * STEPS; G.float(e, '+6 m move', '#8fd0ff'); } },
  mend: { n: 'Mend', i: '❤', c: '#ff8fb1', ap: 2, cd: 2, range: 5, target: AIM.ALLY, effectType: ELEMENT.HOLY, d: 'Heal an ally (or yourself) for 8-12 (+Intellect). Revives downed allies.',
    cast(G, e, { target }) { heal(G, target, spell(G, e, 8, 12), false, e); } },
  acid_splash: { attack: true, n: 'Acid Splash', i: '☣', c: EC.poison, ap: 2, cd: 2, range: 6, los: true, target: AIM.TILE, damageType: DAMAGE.POISON, d: 'Poison damage and a puddle of poison. Poison + fire = explosion. Eats away armour (Corroded).',
    cast(G, e, { x, y, miss }) {
      strike(G, e, x, y, this.damageType, () => spell(G, e, 4, 6), { miss });
    } },
  firebolt: { attack: true, n: 'Firebolt', i: '🔥', c: EC.fire, ap: 2, cd: 0, range: 7, los: true, target: AIM.TILE, damageType: DAMAGE.FIRE, d: 'Fire damage. Ignites oil, explodes poison, turns water to steam.',
    cast(G, e, { x, y, miss }) {
      strike(G, e, x, y, this.damageType, () => spell(G, e, 5, 8), { miss, tile: { ignite: true } });
    } },
  frost_ray: { attack: true, n: 'Frost Ray', i: '❄', c: EC.frost, ap: 2, cd: 2, range: 6, los: true, target: AIM.TILE, damageType: DAMAGE.FROST, d: 'Frost damage and chill. Freezes water and blood (and anyone standing in it).',
    cast(G, e, { x, y, miss }) {
      strike(G, e, x, y, this.damageType, () => spell(G, e, 4, 7), { miss });
    } },
  lightning: { attack: true, n: 'Lightning Lash', i: '⚡', c: EC.shock, ap: 2, cd: 2, range: 6, los: true, target: AIM.TILE, damageType: DAMAGE.SHOCK, d: 'Shock damage. Electrifies water, blood and steam — everyone in it is shocked.',
    cast(G, e, { x, y, miss }) {
      strike(G, e, x, y, this.damageType, () => spell(G, e, 4, 8), { miss });
    } },
  rain: { n: 'Rain', i: '☂', c: '#4aa3df', ap: 3, cd: 4, range: 8, target: AIM.TILE, aoe: 2, effectType: ELEMENT.WATER, d: 'Soak an area: puts out fires, makes everyone Wet, leaves water to electrify or freeze.',
    cast(G, e, { x, y }) { applyArea(G, x, y, 2, this.effectType, { src: e }); } },
  spit: { attack: true, n: 'Spit', i: '☣', c: EC.poison, ap: 2, cd: 1, range: 4, los: true, target: AIM.TILE, damageType: DAMAGE.POISON, d: 'Poison glob.',
    cast(G, e, { x, y, miss }) {
      strike(G, e, x, y, this.damageType, () => G.dice.int(3, 5), { miss, riderChance: 0.5 });
    } },
  // ---- wind, earth and nature: learned by the Elementalist as it levels ----
  gust: { n: 'Gust', i: '༄', c: '#cfe8ff', ap: 2, cd: 1, range: 6, los: true, target: AIM.TILE, aoe: 1, effectType: ELEMENT.WIND, d: 'A blast of wind: shoves creatures in a 1 m area 2 m away from you, blows out torches, sweeps smoke and steam downwind, fans fires, thins gas and dries puddles.',
    cast(G, e, { x, y }) {
      const dir = dirTo(e.x, e.y, x, y);
      const hit = [];
      for (const [tx, ty] of circleTiles(x, y, 1)) for (const c of G.creaturesAt(tx, ty)) if (c !== e && !hit.includes(c)) hit.push(c);
      windArea(G, x, y, 1, dir, e);
      G.state.gust = { dx: dir[0], dz: dir[1], r: (G.state.round ?? 0) + 3 }; // the wind itself turns, for three rounds
      for (const c of hit) if (!c.dead) G.knockback(c, e.x, e.y, 2);
    } },
  whirlwind: { n: 'Whirlwind', i: '🌀', c: '#bfe0ff', ap: 3, cd: 4, range: 0, target: AIM.SELF, aoe: 2, effectType: ELEMENT.WIND, d: 'A ring of wind around you: everything within 2 m is hurled 1 m outward; smoke, steam and gas are scattered and torches blown out.',
    cast(G, e) {
      const hit = [];
      for (const [tx, ty] of circleTiles(e.x, e.y, 2)) for (const c of G.creaturesAt(tx, ty)) if (c !== e && !hit.includes(c)) hit.push(c);
      windCells(G, circleTiles(e.x, e.y, 2).filter(([tx, ty]) => tx !== e.x || ty !== e.y), (tx, ty) => dirTo(e.x, e.y, tx, ty), e);
      for (const c of hit) if (!c.dead) G.knockback(c, e.x, e.y, 1);
    } },
  stone_wall: { n: 'Stone Wall', i: '▦', c: EC.earth, ap: 2, cd: 3, range: 6, los: true, target: AIM.TILE, aoe: 1, effectType: ELEMENT.EARTH, d: 'Raise a wall of stone, about 2 m wide, across the target. It blocks movement and sight for 6 rounds (or until broken: 14 HP).',
    cast(G, e, { x, y }) {
      const [dx, dz] = dirTo(e.x, e.y, x, y), px = -dz, pz = dx; // along the wall: perpendicular to the line from you
      const placed = new Set();
      let made = 0;
      for (let i = -2; i <= 2; i++) {
        const [wx, wy] = worldToHex(hx(x, y) + px * CELL * i, hz(x, y) + pz * CELL * i), key = wx + ',' + wy;
        if (placed.has(key) || !G.map.inb(wx, wy)) continue;
        placed.add(key);
        if (!walkable(G.map, G.index, wx, wy) || G.creaturesAt(wx, wy).length || G.objectsAt(wx, wy).some(blocks)) continue;
        raiseStone(G, wx, wy, e);
        made++;
      }
      return made ? null : 'no room for a wall';
    } },
  rockfall: { attack: true, n: 'Rockfall', i: '⛰', c: EC.earth, ap: 3, cd: 3, range: 7, los: true, target: AIM.TILE, aoe: 1, damageType: DAMAGE.PHYSICAL, effectType: ELEMENT.EARTH, d: 'Rocks crash down on a 1 m area: heavy physical damage to everything there (armour applies; frozen targets shatter), a chance to stun, smothers fire and bursts barrels and crates.',
    cast(G, e, { x, y, miss }) {
      for (const [tx, ty] of circleTiles(x, y, 1)) {
        const direct = tx === x && ty === y;
        for (const c of G.creaturesAt(tx, ty)) {
          if (c === e || (direct && miss)) continue;
          dealDamage(G, c, Math.round(G.dice.int(5, 9) * statMult(e, ATTR.INTELLECT)), this.damageType, e);
          if (!c.dead && G.dice.chance(0.3)) addStatus(G, c, STATUS_ID.STUNNED, 1);
        }
        for (const o of G.objectsAt(tx, ty)) if (OBJECTS[o.type]?.destructible) G.later(150, () => dealDamage(G, o, G.dice.int(6, 10), DAMAGE.PHYSICAL, e));
        applyElement(G, tx, ty, ELEMENT.EARTH, { src: e });
      }
    } },
  tremor: { n: 'Tremor', i: '≋', c: '#b79d6b', ap: 2, cd: 4, range: 0, target: AIM.SELF, aoe: 3, effectType: ELEMENT.EARTH, d: 'The ground shakes within 3 m: foes on their feet take a little physical damage and lose their footing (Slippery). Ice shatters into water.',
    cast(G, e) {
      for (const [tx, ty] of circleTiles(e.x, e.y, 3)) {
        const sf = G.state.surfaces[G.map.idx(tx, ty)];
        if (sf?.type === SURFACE.ICE) applyElement(G, tx, ty, ELEMENT.EARTH, { src: e });
        for (const c of G.creaturesAt(tx, ty)) if (G.hostile(e, c) && !c.flying) { dealDamage(G, c, spell(G, e, 2, 4), DAMAGE.PHYSICAL, e); if (!c.dead) addStatus(G, c, STATUS_ID.SLIPPERY, 2); }
      }
    } },
  thornvine: { attack: true, n: 'Thornvine', i: '❦', c: '#7cc35a', ap: 2, cd: 3, range: 6, los: true, target: AIM.TILE, aoe: 1, damageType: DAMAGE.NATURE, effectType: ELEMENT.NATURE, d: 'Thorny vines erupt over a 1 m area: nature damage to the target, and foes there are Rooted. Walking into vines roots you too. Vines burn fast and last 8 rounds.',
    cast(G, e, { x, y, miss }) {
      if (!miss) for (const c of G.creaturesAt(x, y)) dealDamage(G, c, spell(G, e, 3, 5), this.damageType, e, { noStatus: true });
      for (const [tx, ty] of circleTiles(x, y, 1)) applyElement(G, tx, ty, ELEMENT.NATURE, { src: e });
    } },
  cleansing_rain: { n: 'Cleansing Rain', i: '☔', c: '#9be3c0', ap: 3, cd: 4, range: 7, target: AIM.TILE, aoe: 2, effectType: ELEMENT.NATURE, d: 'A clean, gentle rain over a 2 m area: washes away poison, oil and blood, cures poison, oil, burning and corrosion on everyone caught in it, and heals allies a little.',
    cast(G, e, { x, y }) {
      for (const [tx, ty] of circleTiles(x, y, 2)) {
        const k = G.map.idx(tx, ty), sf = G.state.surfaces[k];
        if (sf && !sf.base && (sf.type === SURFACE.OIL || sf.type === SURFACE.BLOOD || (sf.type === SURFACE.POISON && !sf.m))) { delete G.state.surfaces[k]; applyElement(G, tx, ty, ELEMENT.WATER, { src: e }); }
        else if (sf?.type === SURFACE.POISON && sf.m) { delete sf.m; delete sf.pw; delete sf.ql; sf.type = SURFACE.WATER; }
        for (const c of G.creaturesAt(tx, ty)) { cleanse(G, c); if (c.kind === KIND.PLAYER) heal(G, c, spell(G, e, 2, 4), true); }
      }
    } },
  regrow: { n: 'Regrow', i: '☘', c: '#8ee05a', ap: 2, cd: 4, range: 0, target: AIM.SELF, aoe: 2, effectType: ELEMENT.NATURE, d: 'Life surges outward within 2 m: scorched ground turns green again, burnt trees grow back and allies are healed.',
    cast(G, e) {
      for (const [tx, ty] of circleTiles(e.x, e.y, 2)) {
        applyElement(G, tx, ty, ELEMENT.NATURE, { regrow: true, src: e });
        for (const c of G.creaturesAt(tx, ty)) if (c.kind === KIND.PLAYER) heal(G, c, spell(G, e, 3, 5));
      }
    } },
};
for (const [id, s] of Object.entries(SKILLS)) s.id = id;

/** Validation shared by UI preview and host. Returns error string or null. */
export function skillError(state, map, index, e, sk, { x, y, target }, losFn) {
  const s = SKILLS[sk.id];
  if (sk.cd > 0) return `${s.n} is on cooldown (${sk.cd})`;
  const r = s.req?.(e);
  if (r) return r;
  if (s.target === AIM.SELF) return null;
  if (s.target === AIM.ENEMY) { // a foe is whoever is on the other side: players target monsters, monsters target players
    const foe = e.kind === KIND.PLAYER ? target?.kind === KIND.ENEMY : target && target.kind === KIND.PLAYER;
    if (!foe || target.dead || target.downed) return 'Target an enemy';
  }
  if (s.target === AIM.ALLY && (!target || target.kind !== KIND.PLAYER || target.dead)) return 'Target an ally';
  const tx = target ? target.x : x, ty = target ? target.y : y;
  const range = s.id === SKILL.AIMED_SHOT ? weaponOf(e).range : s.range;
  if (dist(e.x, e.y, tx, ty) > range) return 'Out of range';
  if (s.los && losFn && !losFn(e.x, e.y, tx, ty)) return 'No line of sight';
  return null;
}
export const skillRange = (e, id) => (id === SKILL.AIMED_SHOT ? weaponOf(e).range : SKILLS[id].range);
