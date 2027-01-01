// The shapes of the rows in js/data, for the type checker only: nothing loads this file. Names (items, enemies, effects …) are
// taken from the tables themselves and from enums.js, so a new row or value needs no change here, and only a new field does.
import type { CLASSES } from './classes.js';
import type { BEINGS, FIXTURES } from './blocking.js';
import type { CASTS } from './casts.js';
import type { ENEMIES } from './enemies.js';
import type * as E from './enums.js';
import type { HEROES } from './heroes.js';
import type { ITEMS } from './items.js';
import type { LIGHTING } from './lighting.js';
import type { OBJECTS } from './objects.js';
import type { T } from './tiles.js';
import type { STATUS } from './statuses.js';
import type { WX } from '../gameplay/weather.js';
import type { EFFECTS } from '../render/effects.js';
import type { MOTIONS } from '../render/motions.js';

/** The values of an enum of enums.js. */
type ValueOf<T> = T[keyof T];

export type AttrId = ValueOf<typeof E.ATTR>;
export type ClassId = keyof typeof CLASSES;
export type HeroId = keyof typeof HEROES;
export type ItemId = keyof typeof ITEMS;
export type EnemyId = keyof typeof ENEMIES;
export type ObjectId = keyof typeof OBJECTS;
export type FixtureId = keyof typeof FIXTURES;
export type BeingKind = keyof typeof BEINGS;
export type TileId = keyof typeof T;
export type WeatherId = keyof typeof WX;
export type LightId = keyof typeof LIGHTING;
export type StatusId = keyof typeof STATUS;
export type EffectId = keyof typeof EFFECTS;
export type MotionId = keyof typeof MOTIONS;
export type CastId = keyof typeof CASTS;
/** Every skill has its stages in casts.js under its own id; tests/casts.test.js checks that. The rest there are plain attacks and throws. */
export type SkillId = Exclude<CastId, 'strike' | 'shot' | 'spark' | 'throw' | 'toss'>;

/** [smallest, largest] */
export type Range = [min: number, max: number];
export type Attrs = Record<AttrId, number>;
export type Stack = [id: ItemId, count: number];
export type Coating = ValueOf<typeof E.COATING>;
export type DamageType = Exclude<ValueOf<typeof E.DAMAGE>, 'nature' | 'weapon'>;
/** What a thrown item or the death of an enemy can bring. */
export type Element = (typeof E.ELEMENT)['FIRE' | 'FROST' | 'SHOCK' | 'RESIN' | 'SALT'];
export type Tool = ValueOf<typeof E.TOOL>;
export type Station = ValueOf<typeof E.STATION>;
export type TargetId = ValueOf<typeof E.TARGET>;
export type Rarity = ValueOf<typeof E.TIER>;
export type Liquid = ValueOf<typeof E.LIQUID>;
export type BarrelLiquid = ValueOf<typeof E.BARREL>;
export type Herb = 'healroot' | 'emberroot' | 'frostleaf' | 'stormcap' | 'nightshade';

// ---- items.js

export interface Weapon {
  dmg: Range; type: DamageType; range: number; stat: AttrId; ap: number;
  crit?: number; blunt?: boolean; twoHanded?: boolean; ranged?: boolean; ammo?: 'arrows'; proj?: string; el?: Coating;
}
/** An item as it is written down. */
export interface ItemRow {
  n: string; i: string; c: string; v: number; d?: string;
  /** 1 if left out */
  stack?: number;
  tools?: Tool[];
  r?: Rarity;
  slot?: ValueOf<typeof E.SLOT>;
  weapon?: Weapon; armor?: number; mat?: ValueOf<typeof E.MATERIAL>; light?: Range;
  forged?: boolean; ammo?: boolean; herb?: boolean; throwDmg?: Range;
  coat?: Coating; liquid?: Exclude<Liquid, 'smoke'>;
  use?: { heal?: Range; cure?: StatusId[]; risk?: StatusId; status?: [id: StatusId, rounds: number]; drink?: boolean; returns?: 'empty_flask' };
  throw?: { liquid?: Liquid; el?: Element; r?: number; dmg?: Range; type?: DamageType; heal?: Range; explosion?: boolean };
}
/** An item as the game sees it, with what was left out filled in. */
export interface Item extends ItemRow { id: ItemId; stack: number; tools: Tool[] }
/** A stack in a bag. */
export interface ItemStack { id: ItemId; q?: number; d?: { ql?: number; coat?: Coating; ch?: number; temp?: number; hot?: number } }

// ---- classes.js, heroes.js

export interface CharacterClass {
  n: string; glyph: string; d: string; attrs: Attrs; skills: SkillId[]; passive?: 'quick_toss';
  /** new skills by level */
  learn?: Record<number, SkillId[]>;
  eq: { weapon?: ItemId; offhand?: ItemId; armor?: ItemId };
  inv: Stack[];
}
export interface Hero { name: string; cls: ClassId; color: string; title: string; alloc: Partial<Attrs>; keep: Stack[]; bio: string }
export interface Character { name: string; cls: ClassId; color: string; attrs: Attrs; hero?: HeroId }
/** What a player sends: any field can be missing or hold anything. */
export interface UntrustedCharacter { name?: any; cls?: any; color?: any; attrs?: any; hero?: any }

// ---- enemies.js

export interface Enemy {
  n: string; hp: number; glyph: string; color: string; attrs: Attrs; xp: number;
  attack: { n: string; dmg: Range; type: DamageType; range: number; proj?: string };
  loot: [id: ItemId, min: number, max: number, chance: number][];
  skills?: SkillId[]; speed?: number; armor?: number; aggro?: number;
  /** percent less damage, or more if negative */
  res?: Partial<Record<DamageType, number>>;
  /** light it gives, [bright, dim] */
  glow?: Range;
  trail?: ValueOf<typeof E.TRAIL>; deathEl?: Element;
  beast?: boolean; boss?: boolean; darkvision?: boolean; metal?: boolean; prefersRange?: boolean; storm?: boolean;
}

// ---- casts.js

export interface Windup { anim: MotionId; ms: number }
export interface Flight { effect: EffectId; ms: number; perMetre: number }
export type EffectUse = EffectId | { effect: EffectId; c?: string; p?: number; r?: number };
export interface Cast {
  /** for those that are no skill */
  n?: string;
  windup: Windup; release?: EffectUse[]; flight?: Flight; impact?: EffectUse[]; hurt?: MotionId; receive?: MotionId;
}

// ---- tiles.js, objects.js, blocking.js

export interface Tile { n: string; c: string; block: boolean; sight?: boolean; water?: boolean; lava?: boolean }
export interface WorldObject {
  n: string; block: boolean; target: TargetId | null; d?: string; sight?: boolean; hp?: number;
  destructible?: boolean; movable?: boolean; container?: boolean; station?: Station;
}
export interface Fixture { n: string; block: boolean; from?: number }
export interface Being { block: boolean }
export type Thing = ({ kind: 'object'; type: ObjectId } | { kind: 'fixture'; type: FixtureId } | { kind: BeingKind }) & { half?: number };

// ---- recipes.js

/** Named after what comes out; the last two are second ways to make something. */
export type RecipeId = ItemId | 'flask_shards' | 'lens_shard';
export interface Recipe { id: RecipeId; in: Partial<Record<ItemId, number>>; tool?: Tool; station?: Station; out: Stack; hint: string }

// ---- levels.js

type P = typeof E.PROP;
export type Prop =
  | [P['BARREL'], BarrelLiquid] | [P['CHEST' | 'CRATE'], Stack[]] | [P['GAS' | 'OIL'], number]
  | [Exclude<ValueOf<P>, 'barrel' | 'chest' | 'crate' | 'gas' | 'oil'>];
export interface Fight {
  id: string; name: string; at: number; boss?: boolean;
  clear: ValueOf<typeof E.CLEARING>;
  enemies: EnemyId[]; perPlayer: EnemyId[]; hpMul: number; dmgMul: number; target: number; props?: Prop[];
}
/** A camp between two fights. It has nothing else that a fight has. */
export type Checkpoint = { checkpoint: true; at: number } & { [K in Exclude<keyof Fight, 'at'>]?: undefined };
export interface Level extends Scenery {
  id: LevelId; biome: BiomeId; name: string; seed: number; W: number; H: number; light: LightId; weather: WeatherId[]; blurb: string;
  terrain: Record<'deep' | 'shallow' | 'sand' | 'rocky' | 'mount' | 'forest', number>;
  palette?: Partial<Record<TileId, TileId>>;
  village?: boolean; supplies?: Stack[]; encounters: (Fight & { checkpoint?: undefined } | Checkpoint)[];
}
/** Each location has its own. It says nothing of how the location looks: that is `biome`. */
export type LevelId = string;
export type BiomeId = ValueOf<typeof E.BIOME>;

// ---- what grows and stands in a level, levels.js

export interface TreeLook {
  species: ValueOf<typeof E.SPECIES>;
  shape: ValueOf<typeof E.SHAPE>;
  leaves?: number; age?: number;
}
export interface Wood { density: number; scale: Range; mix: (TreeLook & { share: number })[] }
export interface Place { near?: string; x: number; z: number }
export interface House extends Place {
  facing: ValueOf<typeof E.FACING>; turn?: number; seed?: number;
  skin?: ValueOf<typeof E.SKIN>; roof?: ValueOf<typeof E.ROOF>; storeys?: 1 | 2;
  wing?: ValueOf<typeof E.WING>; leanTo?: ValueOf<typeof E.LEAN_TO>; canopy?: 'none' | 'yes'; chimney?: 'outside' | 'inside'; gables?: 'plain' | 'boards';
  size?: number; wear?: number; ivy?: number;
  stores?: { type: 'chest' | 'crate'; items: Stack[] }[];
}
export interface Scenery {
  woods?: Partial<Record<ValueOf<typeof E.WOOD>, Wood>>;
  houses?: House[];
  trees?: (Place & TreeLook & { scale?: number; seed?: number; yaw?: number })[];
}

// ---- quests.js

/** One test, and `is` what it has to give (true if left out). The tests are in gameplay/quests.js; these are the ones in use so far. */
export interface Condition {
  is?: boolean | string;
  all?: Condition[]; any?: Condition[]; not?: Condition;
  flag?: string; clue?: string; visited?: string; alerted?: string; cleared?: string; siteDead?: string; siteOpen?: string;
  item?: Stack; attribute?: [id: AttrId, least: number];
  /** the quest is at one of these nodes, or 'none' if it has not begun */
  stage?: string[];
}
// ---- dialogues.js

export interface Reply {
  id: string; line: string; when?: Condition[];
  /** a word of warning beside the line, only where it is really needed */
  note?: string;
  /** the id of an action that the rules offer, such as quest:bribe */
  does?: string;
  /** the answer, the node the talk goes on at, and whether it is gone once it was said */
  say?: string; to?: string; once?: boolean;
}
export interface Dialogue {
  /** fields of the entity that has these lines */
  who: Record<string, string>;
  greet: { when?: Condition[]; say: string }[];
  /** what the speaker says to end the talk */
  bye?: string;
  /** a talk begins at `start` */
  nodes: { start: { replies: Reply[] } } & Record<string, { replies: Reply[] }>;
}

export interface Edge {
  /** an event of the game, or the id of an action */
  on: string;
  target?: string; label?: string; when?: Condition[]; to?: string; text?: string; say?: string; clue?: string;
  set?: Record<string, boolean | string>; cost?: Stack; reward?: Stack[]; aggro?: string; open?: string[]; despawn?: string[];
}
export interface QuestNode {
  objective: string; hint?: string; status?: (typeof E.QUEST_STATUS)['FAILED' | 'COMPLETED']; handoff?: boolean;
  markers?: (string | { target: string; when: Condition[] })[]; edges?: Edge[];
}
export type Site = {
  site: string; name: string; wx: number; wz: number; color?: string; installOnRestore?: boolean; restoreAt?: string;
  vulnerable?: boolean; hp?: number; maxHp?: number; st?: object; grp?: string; stationary?: boolean; noticeRange?: number;
} & ({ kind: 'npc'; type: (typeof E.NPC)['QUEST_CONTACT' | 'QUEST_CAPTIVE'] } | { kind: 'object'; type: ObjectId } | { kind: 'enemy'; type: EnemyId });
export interface Quest {
  id: string; level: number; title: string;
  offer: { target: string; label: string; objective: string; hint: string; to: string; text: string };
  encounters: { id: string; hpMul?: number; dmgMul?: number; perPlayer?: EnemyId[] }[];
  regions: { id: string; wx: number; wz: number; radius: number }[];
  sites: Site[]; edges?: Edge[]; nodes: Record<string, QuestNode>;
}

// ---- lighting.js

export interface Lighting {
  n: string; i: string; phase: ValueOf<typeof E.PHASE>;
  open: 0 | 1 | 2; shadows: boolean; day: number; exposure: number; sky: string;
  sun: { from: number; height: number; color: string; power: number };
  fill: { color: string; power: number };
}
