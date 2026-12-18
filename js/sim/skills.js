// Skills: data + cast logic. target: 'self' | 'enemy' | 'ally' | 'tile'
import { ri, roll, chance, circleTiles, dist } from '../util.js';
import { dealDamage, applyElement, applyArea, addStatus, heal, elementHit, windArea, windCells, cleanse } from './rules.js';
import { walkable } from './map.js';
import { hx, hz, worldToHex, CELL } from './hex.js';
import { armorOf } from './entities.js';
import { OBJECTS } from '../data/objects.js';
import { weaponOf, statMult } from './entities.js';
import { ITEMS } from '../data/items.js';

const spell = (e, a, b) => Math.round(ri(a, b) * statMult(e, 'intellect'));
/** Unit vector (world x, z) pointing from one cell to another. */
const dirTo = (ax, ay, bx, by) => { const dx = hx(bx, by) - hx(ax, ay), dz = hz(bx, by) - hz(ax, ay), L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };

export const SKILLS = {
  cleave: { n: 'Cleave', i: '⟳', c: '#ff9b6b', ap: 2, cd: 2, range: 0, target: 'self', aoe: 1, damageType: 'weapon', d: 'Hit every adjacent enemy for 80% weapon damage.',
    cast(G, e) {
      const w = weaponOf(e);
      G.fx({ type: 'swing', x: e.x, y: e.y });
      let n = 0;
      for (const [x, y] of circleTiles(e.x, e.y, 1)) for (const c of G.creaturesAt(x, y)) if (G.hostile(e, c) && G.rollHit(e, c, 'melee', 'Cleave')) { dealDamage(G, c, Math.round(roll(w.dmg) * statMult(e, 'might') * 0.8), w.type, e); n++; }
      return n ? null : 'nobody in reach';
    } },
  slam: { attack: true, n: 'Slam', i: '✊', c: '#ffb36b', ap: 2, cd: 3, range: 1, target: 'enemy', damageType: 'physical', d: 'A crushing blow that hurls the target 3 m: into walls, off ledges, into lava or deep water.',
    cast(G, e, { target, miss }) {
      if (miss) return;
      dealDamage(G, target, Math.round(ri(4, 7) * statMult(e, 'might')), this.damageType, e);
      if (!target.dead) G.knockback(target, e.x, e.y, 3);
    } },
  shield_bash: { attack: true, n: 'Shield Bash', i: '⛉', c: '#ffd27f', ap: 2, cd: 3, range: 1, target: 'enemy', damageType: 'physical', d: 'Knock an enemy back 2 tiles (through any surfaces). 50% stun. Requires a shield.',
    req: (e) => (e.kind === 'player' && !e.eq?.offhand ? 'Requires a shield' : null),
    cast(G, e, { target, miss }) {
      if (miss) return;
      dealDamage(G, target, Math.round(ri(2, 4) * statMult(e, 'might')), this.damageType, e);
      G.knockback(target, e.x, e.y, 2);
      if (chance(0.5)) addStatus(G, target, 'stunned', 1);
    } },
  frost_nova: { n: 'Frost Nova', i: '✳', c: '#bfefff', ap: 2, cd: 3, range: 0, target: 'self', aoe: 1, damageType: 'frost', d: 'Frost bursts from you: frost damage to adjacent foes (each rolls to hit) and freezes water and blood around you.',
    cast(G, e) {
      G.fx({ type: 'boom', element: 'frost', x: e.x, y: e.y, r: 1, c: '#bfefff' });
      for (const [x, y] of circleTiles(e.x, e.y, 1)) {
        for (const c of G.creaturesAt(x, y)) if (G.hostile(e, c) && G.rollHit(e, c, 'spell', 'Frost Nova')) dealDamage(G, c, spell(e, 4, 7), this.damageType, e);
        if (x !== e.x || y !== e.y) applyElement(G, x, y, this.damageType, { src: e });
      }
    } },
  rally: { n: 'Second Wind', i: '✚', c: '#6ee07a', ap: 1, cd: 4, range: 0, target: 'self', effectType: 'holy', d: 'Heal yourself for 6 + Might.',
    cast(G, e) { heal(G, e, 6 + (e.attrs?.might || 3)); } },
  aimed_shot: { n: 'Aimed Shot', i: '◎', c: '#ffe08a', ap: 3, cd: 2, range: 8, los: true, target: 'enemy', damageType: 'weapon', d: 'A careful shot for 160% damage. Requires a bow.',
    req: (e) => (weaponOf(e).ammo ? null : 'Requires a bow'),
    cast(G, e, { target }) { return G.weaponStrike(e, target, 1.6); } },
  flare_shot: { attack: true, n: 'Flare Arrow', i: '➹', c: '#ff7a2e', ap: 2, cd: 3, range: 8, los: true, target: 'tile', damageType: 'fire', d: 'A burning arrow: fire damage, and ignites the target tile (oil! poison!).',
    req: (e) => (e.kind === 'enemy' || weaponOf(e).ammo ? null : 'Requires a bow'), // (a bandit archer carries fire arrows of its own)
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'proj', fx: e.x, fy: e.y, tx: x, ty: y, c: '#ff7a2e' });
      if (!miss) for (const c of G.creaturesAt(x, y)) dealDamage(G, c, Math.round(ri(3, 5) * statMult(e, 'finesse')), this.damageType, e);
      applyElement(G, x, y, this.damageType, { ignite: true, src: e });
    } },
  dash: { n: 'Dash', i: '»', c: '#8fd0ff', ap: 1, cd: 3, range: 0, target: 'self', d: '+6 m of movement this turn.',
    cast(G, e) { e.mp += 12; G.float(e, '+6 m move', '#8fd0ff'); } },
  mend: { n: 'Mend', i: '❤', c: '#ff8fb1', ap: 2, cd: 2, range: 5, target: 'ally', effectType: 'holy', d: 'Heal an ally (or yourself) for 8-12 (+Intellect). Revives downed allies.',
    cast(G, e, { target }) { G.fx({ type: 'proj', fx: e.x, fy: e.y, tx: target.x, ty: target.y, c: '#ff8fb1' }); heal(G, target, spell(e, 8, 12)); } },
  acid_splash: { attack: true, n: 'Acid Splash', i: '☣', c: '#8ee05a', ap: 2, cd: 2, range: 6, los: true, target: 'tile', damageType: 'poison', d: 'Poison damage and a puddle of poison. Poison + fire = explosion. Eats away armour (Corroded).',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'proj', fx: e.x, fy: e.y, tx: x, ty: y, c: '#8ee05a' });
      if (!miss) for (const c of G.creaturesAt(x, y)) { dealDamage(G, c, spell(e, 4, 6), this.damageType, e); if (armorOf(c) > 0) addStatus(G, c, 'corroded'); }
      applyElement(G, x, y, this.damageType, { src: e });
    } },
  firebolt: { attack: true, n: 'Firebolt', i: '🔥', c: '#ff7a2e', ap: 2, cd: 0, range: 7, los: true, target: 'tile', damageType: 'fire', d: 'Fire damage. Ignites oil, explodes poison, turns water to steam.',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'proj', fx: e.x, fy: e.y, tx: x, ty: y, c: '#ff7a2e', big: true });
      if (!miss) for (const c of G.creaturesAt(x, y)) dealDamage(G, c, spell(e, 5, 8), this.damageType, e);
      applyElement(G, x, y, this.damageType, { ignite: true, src: e });
    } },
  frost_ray: { attack: true, n: 'Frost Ray', i: '❄', c: '#9fe3ff', ap: 2, cd: 2, range: 6, los: true, target: 'tile', damageType: 'frost', d: 'Frost damage and chill. Freezes water and blood (and anyone standing in it).',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'beam', element: 'frost', fx: e.x, fy: e.y, tx: x, ty: y, c: '#bfefff' });
      if (!miss) for (const c of G.creaturesAt(x, y)) dealDamage(G, c, spell(e, 4, 7), this.damageType, e);
      applyElement(G, x, y, this.damageType, { src: e });
    } },
  lightning: { attack: true, n: 'Lightning Lash', i: '⚡', c: '#f5e663', ap: 2, cd: 2, range: 6, los: true, target: 'tile', damageType: 'shock', d: 'Shock damage. Electrifies water, blood and steam — everyone in it is shocked.',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'bolt', fx: e.x, fy: e.y, tx: x, ty: y, c: '#fff59a' });
      if (!miss) for (const c of G.creaturesAt(x, y)) dealDamage(G, c, spell(e, 4, 8), this.damageType, e);
      applyElement(G, x, y, this.damageType, { src: e });
    } },
  rain: { n: 'Rain', i: '☂', c: '#4aa3df', ap: 3, cd: 4, range: 8, target: 'tile', aoe: 2, effectType: 'water', d: 'Soak an area: puts out fires, makes everyone Wet, leaves water to electrify or freeze.',
    cast(G, e, { x, y }) { G.fx({ type: 'rain', x, y, r: 2 }); applyArea(G, x, y, 2, this.effectType, { src: e }); } },
  spit: { attack: true, n: 'Spit', i: '☣', c: '#8ee05a', ap: 2, cd: 1, range: 4, los: true, target: 'tile', damageType: 'poison', d: 'Poison glob.',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'proj', fx: e.x, fy: e.y, tx: x, ty: y, c: '#8ee05a' });
      if (!miss) for (const c of G.creaturesAt(x, y)) { dealDamage(G, c, ri(3, 5), this.damageType, e); if (chance(0.5) && armorOf(c) > 0) addStatus(G, c, 'corroded'); }
      applyElement(G, x, y, this.damageType);
    } },
  // ---- wind, earth and nature: learned by the Elementalist as it levels ----
  gust: { n: 'Gust', i: '༄', c: '#cfe8ff', ap: 2, cd: 1, range: 6, los: true, target: 'tile', aoe: 1, effectType: 'wind', d: 'A blast of wind: shoves creatures in a 1 m area 2 m away from you, blows out torches, sweeps smoke and steam downwind, fans fires, thins gas and dries puddles.',
    cast(G, e, { x, y }) {
      const dir = dirTo(e.x, e.y, x, y);
      G.fx({ type: 'beam', element: 'wind', fx: e.x, fy: e.y, tx: x, ty: y, c: '#dff1ff' });
      const hit = [];
      for (const [tx, ty] of circleTiles(x, y, 1)) for (const c of G.creaturesAt(tx, ty)) if (c !== e && !hit.includes(c)) hit.push(c);
      windArea(G, x, y, 1, dir, e);
      G.state.gust = { dx: dir[0], dz: dir[1], r: (G.state.round ?? 0) + 3 }; // the wind itself turns, for three rounds
      for (const c of hit) if (!c.dead) G.knockback(c, e.x, e.y, 2);
    } },
  whirlwind: { n: 'Whirlwind', i: '🌀', c: '#bfe0ff', ap: 3, cd: 4, range: 0, target: 'self', aoe: 2, effectType: 'wind', d: 'A ring of wind around you: everything within 2 m is hurled 1 m outward; smoke, steam and gas are scattered and torches blown out.',
    cast(G, e) {
      G.fx({ type: 'boom', element: 'wind', x: e.x, y: e.y, r: 2, c: '#dff1ff' });
      const hit = [];
      for (const [tx, ty] of circleTiles(e.x, e.y, 2)) for (const c of G.creaturesAt(tx, ty)) if (c !== e && !hit.includes(c)) hit.push(c);
      windCells(G, circleTiles(e.x, e.y, 2).filter(([tx, ty]) => tx !== e.x || ty !== e.y), (tx, ty) => dirTo(e.x, e.y, tx, ty), e);
      for (const c of hit) if (!c.dead) G.knockback(c, e.x, e.y, 1);
    } },
  stone_wall: { n: 'Stone Wall', i: '▦', c: '#c9b48a', ap: 2, cd: 3, range: 6, los: true, target: 'tile', aoe: 1, effectType: 'earth', d: 'Raise a wall of stone, about 2 m wide, across the target. It blocks movement and sight for 6 rounds (or until broken: 14 HP).',
    cast(G, e, { x, y }) {
      const [dx, dz] = dirTo(e.x, e.y, x, y), px = -dz, pz = dx; // along the wall: perpendicular to the line from you
      const placed = new Set();
      let made = 0;
      for (let i = -2; i <= 2; i++) {
        const [wx, wy] = worldToHex(hx(x, y) + px * CELL * i, hz(x, y) + pz * CELL * i), key = wx + ',' + wy;
        if (placed.has(key) || !G.map.inb(wx, wy)) continue;
        placed.add(key);
        if (!walkable(G.map, G.index, wx, wy) || G.creaturesAt(wx, wy).length || G.objectsAt(wx, wy).some((o) => OBJECTS[o.type]?.block)) continue;
        applyElement(G, wx, wy, 'earth', { src: e });
        G.addEnt({ kind: 'object', type: 'stone_wall', x: wx, y: wy, hp: OBJECTS.stone_wall.hp, life: 6 });
        G.fx({ type: 'debris', x: wx, y: wy });
        made++;
      }
      return made ? null : 'no room for a wall';
    } },
  rockfall: { attack: true, n: 'Rockfall', i: '⛰', c: '#c9b48a', ap: 3, cd: 3, range: 7, los: true, target: 'tile', aoe: 1, damageType: 'physical', effectType: 'earth', d: 'Rocks crash down on a 1 m area: heavy physical damage to everything there (armour applies; frozen targets shatter), a chance to stun, smothers fire and bursts barrels and crates.',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'boom', element: 'earth', x, y, r: 1, c: '#c9b48a' });
      G.fx({ type: 'shake', p: 5 });
      for (const [tx, ty] of circleTiles(x, y, 1)) {
        const direct = tx === x && ty === y;
        for (const c of G.creaturesAt(tx, ty)) {
          if (c === e || (direct && miss)) continue;
          dealDamage(G, c, Math.round(ri(5, 9) * statMult(e, 'intellect')), this.damageType, e);
          if (!c.dead && chance(0.3)) addStatus(G, c, 'stunned', 1);
        }
        for (const o of G.objectsAt(tx, ty)) if (OBJECTS[o.type]?.destructible) G.later(150, () => dealDamage(G, o, ri(6, 10), 'physical', e));
        applyElement(G, tx, ty, 'earth', { src: e });
      }
    } },
  tremor: { n: 'Tremor', i: '≋', c: '#b79d6b', ap: 2, cd: 4, range: 0, target: 'self', aoe: 3, effectType: 'earth', d: 'The ground shakes within 3 m: foes on their feet take a little physical damage and lose their footing (Slippery). Ice shatters into water.',
    cast(G, e) {
      G.fx({ type: 'boom', element: 'earth', x: e.x, y: e.y, r: 3, c: '#b79d6b' });
      G.fx({ type: 'shake', p: 8 });
      for (const [tx, ty] of circleTiles(e.x, e.y, 3)) {
        const sf = G.state.surfaces[G.map.idx(tx, ty)];
        if (sf?.type === 'ice') applyElement(G, tx, ty, 'earth', { src: e });
        for (const c of G.creaturesAt(tx, ty)) if (G.hostile(e, c) && !c.flying) { dealDamage(G, c, spell(e, 2, 4), 'physical', e); if (!c.dead) addStatus(G, c, 'slippery', 2); }
      }
    } },
  thornvine: { attack: true, n: 'Thornvine', i: '❦', c: '#7cc35a', ap: 2, cd: 3, range: 6, los: true, target: 'tile', aoe: 1, damageType: 'nature', effectType: 'nature', d: 'Thorny vines erupt over a 1 m area: nature damage to the target, and foes there are Rooted. Walking into vines roots you too. Vines burn fast and last 8 rounds.',
    cast(G, e, { x, y, miss }) {
      G.fx({ type: 'proj', fx: e.x, fy: e.y, tx: x, ty: y, c: '#7cc35a' });
      if (!miss) for (const c of G.creaturesAt(x, y)) dealDamage(G, c, spell(e, 3, 5), this.damageType, e, { noStatus: true });
      for (const [tx, ty] of circleTiles(x, y, 1)) applyElement(G, tx, ty, 'nature', { src: e });
    } },
  cleansing_rain: { n: 'Cleansing Rain', i: '☔', c: '#9be3c0', ap: 3, cd: 4, range: 7, target: 'tile', aoe: 2, effectType: 'nature', d: 'A clean, gentle rain over a 2 m area: washes away poison, oil and blood, cures poison, oil, burning and corrosion on everyone caught in it, and heals allies a little.',
    cast(G, e, { x, y }) {
      G.fx({ type: 'rain', x, y, r: 2 });
      for (const [tx, ty] of circleTiles(x, y, 2)) {
        const k = G.map.idx(tx, ty), sf = G.state.surfaces[k];
        if (sf && !sf.base && (sf.type === 'oil' || sf.type === 'blood' || (sf.type === 'poison' && !sf.m))) { delete G.state.surfaces[k]; applyElement(G, tx, ty, 'water', { src: e }); }
        else if (sf?.type === 'poison' && sf.m) { delete sf.m; delete sf.pw; delete sf.ql; sf.type = 'water'; }
        for (const c of G.creaturesAt(tx, ty)) { cleanse(G, c); if (c.kind === 'player') heal(G, c, spell(e, 2, 4), true); }
      }
    } },
  regrow: { n: 'Regrow', i: '☘', c: '#8ee05a', ap: 2, cd: 4, range: 0, target: 'self', aoe: 2, effectType: 'nature', d: 'Life surges outward within 2 m: scorched ground turns green again, burnt trees grow back and allies are healed.',
    cast(G, e) {
      G.fx({ type: 'boom', element: 'nature', x: e.x, y: e.y, r: 2, c: '#8ee05a' });
      for (const [tx, ty] of circleTiles(e.x, e.y, 2)) {
        applyElement(G, tx, ty, 'nature', { regrow: true, src: e });
        for (const c of G.creaturesAt(tx, ty)) if (c.kind === 'player') heal(G, c, spell(e, 3, 5));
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
  if (s.target === 'self') return null;
  if (s.target === 'enemy') { // a foe is whoever is on the other side: players target monsters, monsters target players
    const foe = e.kind === 'player' ? target && target.kind !== 'player' && target.kind !== 'object' : target && target.kind === 'player';
    if (!foe || target.dead || target.downed) return 'Target an enemy';
  }
  if (s.target === 'ally' && (!target || target.kind !== 'player' || target.dead)) return 'Target an ally';
  const tx = target ? target.x : x, ty = target ? target.y : y;
  const range = s.id === 'aimed_shot' ? weaponOf(e).range : s.range;
  if (dist(e.x, e.y, tx, ty) > range) return 'Out of range';
  if (s.los && losFn && !losFn(e.x, e.y, tx, ty)) return 'No line of sight';
  return null;
}
export const skillRange = (e, id) => (id === 'aimed_shot' ? weaponOf(e).range : SKILLS[id].range);
