// The shapes of the state of the simulation, for the type checker only: nothing loads this file. They are what a port to another
// language turns into classes. `kind` of an entity and `type` of an action are tags: subclasses there, or one struct with an enum.
// Names of rows (ItemId, StatusId …) come from js/data/types.d.ts.
import type * as D from '../data/types.js';
import type * as E from '../data/enums.js';
import type * as S from './enums.js';

type ValueOf<T> = T[keyof T];

export type SurfaceId = ValueOf<typeof S.SURFACE>;
export type GroundId = ValueOf<typeof S.GROUND_ID>;
export type NpcId = ValueOf<typeof E.NPC>;

// ---- what a creature carries

/** A stack that lies in a bag or on the ground: it has its number. */
export type BagStack = D.ItemStack & { q: number };
/** Rounds left of each status that is on a creature. */
export type Statuses = Partial<Record<D.StatusId, number>>;
export interface SkillSlot { id: D.SkillId; cd: number }
export type Equipment = Record<ValueOf<typeof E.SLOT>, D.ItemStack | null>;

// ---- entities

interface EntityBase {
  id: string;
  x: number; y: number;
  name?: string;
  /** 0 or left out: the ground floor */
  floor?: number;
  questId?: string; questSite?: string;
}
/** What players, enemies and people share: they stand, can be hurt and carry statuses. */
interface CreatureBase extends EntityBase {
  /** the exact spot inside the cell, in metres, while walking in a straight line */
  wx?: number; wz?: number;
  /** corners passed in the last tick, for the screens */
  tr?: [number, number][];
  hp: number;
  st: Statuses;
  /** strength of a status, where it has one */
  stp?: Statuses;
  attrs?: D.Attrs;
  dead?: boolean; downed?: boolean;
  /** asked by the rules, but nothing sets it yet */
  flying?: boolean;
  /** charge built up by shocks */
  sta?: number;
}
export interface Player extends CreatureBase {
  kind: 'player'; type: 'player';
  name: string; cls: D.ClassId; hero?: D.HeroId; color: string;
  attrs: D.Attrs;
  maxHp: number; ap: number; mp: number;
  level: number; xp: number; pts: number;
  inv: BagStack[]; eq: Equipment; skills: SkillSlot[]; passive: string | null;
  online?: boolean;
  /** who plays it now */
  pid?: string;
  /** the corners still ahead while walking */
  route?: [number, number][];
  telekinesis?: boolean; combos?: number;
}
export interface EnemyEntity extends CreatureBase {
  kind: 'enemy'; type: D.EnemyId;
  name: string;
  /** the cell it belongs to */
  hx: number; hy: number;
  /** the encounter it fights with */
  grp?: string; enc?: string;
  maxHp: number; ap: number; mp: number;
  attrs: D.Attrs; skills: SkillSlot[];
  /** multiplier of its damage */
  dm?: number;
  stationary?: boolean; noticeRange?: number;
  /** what can be looted from the body */
  items?: BagStack[];
  skinned?: boolean;
  /** what some bosses count: rounds, phases, who a bolt is about to hit, when fire last touched them */
  sc?: number; ph?: number; pending?: string; sear?: number; seared?: number;
}
export interface Npc extends CreatureBase {
  kind: 'npc'; type: NpcId;
  name: string;
  color?: string;
  vulnerable?: boolean;
  maxHp?: number;
}
export interface ObjectEntity extends EntityBase {
  kind: 'object'; type: D.ObjectId;
  hp?: number; uses?: number; life?: number; cd?: number; burn?: number; ql?: number;
  lit?: boolean; locked?: boolean; flinty?: boolean; tapped?: boolean;
  picked?: number; herb?: D.ItemId; liquid?: string;
  items?: BagStack[];
  /** what a loose rock falls on */
  tx?: number; ty?: number;
  /** what sets off a trap, the end of its item */
  tk?: string;
  look?: object;
}
export type Creature = Player | EnemyEntity | Npc;
export type Entity = Creature | ObjectEntity;

type Fields = Partial<Omit<Player, 'kind' | 'type'> & Omit<EnemyEntity, 'kind' | 'type'> & Omit<Npc, 'kind' | 'type'> & Omit<ObjectEntity, 'kind' | 'type'>>;
type Asked<T> = T & Omit<Fields, keyof T>;
/**
 * An entity as it comes out of the state, before anyone has looked at its `kind`: the fields of the other kinds may be asked
 * for and are not there. It spares the files that are not yet checked strictly from narrowing at every step.
 */
export type AnyEntity = Asked<Player> | Asked<EnemyEntity> | Asked<Npc> | Asked<ObjectEntity>;

// ---- what lies on a cell. The key of the records that hold them is the cell's index, x + y * W

export interface Surface {
  type: SurfaceId;
  /** rounds left; -1 for good */
  t: number;
  /** electrified */
  e?: number;
  /** the spill it came from */
  s?: number;
  h?: number; f?: number;
  /** strength of a fire */
  pw?: number;
  rain?: number; m?: number; ql?: number;
  /** water that the map has anyway */
  base?: boolean;
}
export interface Ground { type: GroundId; t?: number }

// ---- the rest of the state

export interface Combat { order: string[]; idx: number; round: number; active: string | null }

export interface QuestProgress { node: string; flags: Record<string, unknown>; history: unknown[]; startedAt: number }

export interface Talk {
  npc: string; by: string; node: string;
  asked: string[]; log: unknown[];
  /** who listens */
  hear: string[];
  votes: Record<string, string>; wants: Record<string, string>;
}

/** [ax, az, bx, bz, height, thickness], in metres */
export type Wall = [number, number, number, number, number, number];

export interface Encounter { id: string; name: string; x: number; y: number; entry: [number, number]; boss?: boolean }
export interface LevelInfo {
  name?: string;
  encounters: Encounter[];
  checkpoints: unknown[];
  exit: { x: number; y: number };
  weather?: D.WeatherId[];
  /** the weather it opens with and until when */
  wxOpen?: (D.WeatherId | number)[];
  /** circles [x, y, r] */
  safe?: number[][];
  oil?: number[][];
  gas?: number[][];
  walls?: Wall[];
  /** wall cells that were blown open */
  breaches?: number[]; wallRev?: number;
  buildings?: { splitLevel?: boolean; house?: object }[];
  stairs?: { x: number; y: number };
}

/** Everything that is saved. */
export interface GameState {
  /** the position of the dice, see dice.js. Guests are not told */
  dice: number;
  nextId: number;
  entities: Record<string, AnyEntity>;
  surfaces: Record<number, Surface>;
  ground: Record<number, Ground>;
  combat: Combat | null;
  players: Record<string, { eid: string; name: string }>;
  quests: Record<string, QuestProgress>;
  talks: Record<string, Talk>;
  recipes: string[];
  /** rounds that have passed, and the clock of the world in minutes */
  round: number; time: number;
  level: number;
  /** set while a draft of the level editor is played: its light, and its definition in place of the row of LEVELS */
  light?: D.LightId;
  editorLevelDefinition?: D.Level;
  /** of the level's terrain, not of the dice */
  seed: number;
  spawn: { x: number; y: number };
  levelInfo: LevelInfo;
  activated: Record<string, boolean>;
  cleared: string[];
  envKills: number;
  victory?: boolean;
  /** pinned weather, and a wind that a skill has turned */
  wx?: D.WeatherId | { kind: D.WeatherId; wind?: object; day?: boolean };
  gust?: { dx: number; dz: number; r: number; from?: string };
  /** who lightning is about to strike */
  strike?: string;
  /** liquid that is still spreading, by id, and the last id given */
  spills?: Record<number, { id: number; [field: string]: unknown }>;
  sseq?: number;
}

/** What is known of an entity while it acts and is not saved (`rtOf`). */
export interface Runtime {
  /** waypoints [x, y] or [x, y, wx, wz] still to walk */
  path: number[][];
  /** the order to carry out on arrival */
  queued: { pid?: string; a?: Action } | null;
  /** timers, in milliseconds of the game's clock */
  next: number; mt: number; hold: number; aiNext: number;
  aiSteps: number;
  replan?: unknown; replans?: number; thru?: boolean; checkAt?: number;
  /** length of the route as last published, and the spot walking started from */
  rtLen?: number; px?: number; pz?: number;
  /** while an ability is under way, and the orders given meanwhile */
  casting?: boolean; orders?: Action[];
  moved?: number; closing?: boolean; waitEnd?: boolean; botSteps?: number; banned?: Set<string>;
  lightTurn?: string; lightL?: unknown;
}

/** What a player sends. It comes from the network, so its fields are unchecked until they are tested. */
export interface Action { type: ValueOf<typeof S.ACTION>; [field: string]: unknown }

/** What `serialize()` gives. */
export interface Save { v: 1; W: number; H: number; tiles: string; state: GameState }
