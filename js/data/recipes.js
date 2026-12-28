// @ts-check
/** @import { Recipe, RecipeId, Station, Tool } from './types.js' */
// Combination recipes. `in`: ingredients consumed. `tool`: capability required
// (from an item in your bags or a nearby station). `station`: must stand near it.
// A tool item may also be placed into the combine slots (e.g. drag herb onto mortar).
import { STATION, TOOL } from './enums.js';
import { ITEM } from './items.js';

/** @type {Recipe[]} */
export const RECIPES = [
  { id: ITEM.PLANK, in: { wood: 1 }, tool: TOOL.AXE, out: [ITEM.PLANK, 2], hint: 'Split a log with an axe.' },
  { id: ITEM.STICK, in: { plank: 1 }, tool: TOOL.KNIFE, out: [ITEM.STICK, 4], hint: 'Whittle a plank with a blade.' },
  { id: ITEM.TORCH, in: { stick: 1, cloth: 1 }, out: [ITEM.TORCH, 1], hint: 'Wrap cloth around a stick.' },
  { id: ITEM.LIT_TORCH, in: { torch: 1 }, tool: TOOL.FIRE, out: [ITEM.LIT_TORCH, 1], hint: 'A torch and any fire source.' },
  { id: ITEM.STRING, in: { cloth: 1 }, tool: TOOL.KNIFE, out: [ITEM.STRING, 3], hint: 'Cut cloth into strips.' },
  { id: ITEM.LEATHER, in: { wolf_pelt: 1 }, tool: TOOL.KNIFE, out: [ITEM.LEATHER, 2], hint: 'Scrape a pelt with a knife.' },
  { id: ITEM.ARROWS, in: { stick: 1, feather: 1, flint: 1 }, out: [ITEM.ARROWS, 6], hint: 'Shaft, fletching and a sharp tip.' },
  { id: ITEM.TINDERBOX, in: { flint: 1, stone: 1 }, out: [ITEM.TINDERBOX, 1], hint: 'Strike flint on stone.' },
  { id: ITEM.MORTAR, in: { stone: 2 }, out: [ITEM.MORTAR, 1], hint: 'Two stones make a mortar.' },
  { id: ITEM.EMBER_PASTE, in: { emberroot: 1 }, tool: TOOL.MORTAR, out: [ITEM.EMBER_PASTE, 1], hint: 'Grind a warm root.' },
  { id: ITEM.FROST_PASTE, in: { frostleaf: 1 }, tool: TOOL.MORTAR, out: [ITEM.FROST_PASTE, 1], hint: 'Grind a cold leaf.' },
  { id: ITEM.STORM_PASTE, in: { stormcap: 1 }, tool: TOOL.MORTAR, out: [ITEM.STORM_PASTE, 1], hint: 'Grind a crackling mushroom.' },
  { id: ITEM.VENOM_PASTE, in: { nightshade: 1 }, tool: TOOL.MORTAR, out: [ITEM.VENOM_PASTE, 1], hint: 'Grind poisonous berries.' },
  { id: ITEM.HEALING_POTION, in: { flask_water: 1, healroot: 1 }, tool: TOOL.MORTAR, out: [ITEM.HEALING_POTION, 1], hint: 'Ground restorative root in water.' },
  { id: ITEM.FLASK_POISON, in: { flask_water: 1, nightshade: 1 }, out: [ITEM.FLASK_POISON, 1], hint: 'Spoil clean water with berries. Brewed at an alchemy table it comes out stronger.' },
  { id: ITEM.ANTIDOTE, in: { flask_water: 1, slime_gel: 1 }, out: [ITEM.ANTIDOTE, 1], hint: 'Slimes are immune to poison. Why?' },
  { id: ITEM.CURED_MEAT, in: { raw_meat: 1, salt: 1 }, out: [ITEM.CURED_MEAT, 1], hint: 'Rub raw meat with salt.' },
  { id: ITEM.BANDAGE, in: { cloth: 1, healroot: 1 }, out: [ITEM.BANDAGE, 1], hint: 'Cloth and a healing herb.' },
  { id: ITEM.FIRE_BOMB, in: { flask_oil: 1, cloth: 1 }, out: [ITEM.FIRE_BOMB, 1], hint: 'A flask of oil with a wick.' },
  { id: ITEM.FROST_BOMB, in: { flask_water: 1, frost_paste: 1 }, out: [ITEM.FROST_BOMB, 1], hint: 'Water and something very cold.' },
  { id: ITEM.SHOCK_BOMB, in: { flask_water: 1, storm_paste: 1 }, out: [ITEM.SHOCK_BOMB, 1], hint: 'Water and something crackling.' },
  { id: ITEM.NIGHTSIGHT, in: { flask_water: 1, stormcap: 1, nightshade: 1 }, tool: TOOL.MORTAR, out: [ITEM.NIGHTSIGHT, 1], hint: 'A crackling cap and dark berries, ground into water.' },
  { id: ITEM.SMOKE_BOMB, in: { empty_flask: 1, charcoal: 1, cloth: 1 }, out: [ITEM.SMOKE_BOMB, 1], hint: 'Flask, something sooty, a wick.' },
  { id: ITEM.GUNPOWDER, in: { charcoal: 1, sulfur: 1 }, tool: TOOL.MORTAR, out: [ITEM.GUNPOWDER, 2], hint: 'Ground charcoal and a yellow mineral.' },
  { id: ITEM.POWDER_BOMB, in: { empty_flask: 1, gunpowder: 1, cloth: 1 }, out: [ITEM.POWDER_BOMB, 1], hint: 'Flask, black powder, wick.' },
  { id: ITEM.SPEAR, in: { stick: 2, flint: 1 }, out: [ITEM.SPEAR, 1], hint: 'Two sticks and a sharp stone.' },
  { id: ITEM.CLUB, in: { wood: 1, string: 1 }, out: [ITEM.CLUB, 1], hint: 'A log with a grip.' },
  { id: ITEM.SHORT_BOW, in: { stick: 2, string: 2 }, tool: TOOL.KNIFE, out: [ITEM.SHORT_BOW, 1], hint: 'Bent sticks and twine.' },
  { id: ITEM.OAK_STAFF, in: { plank: 1, string: 1 }, out: [ITEM.OAK_STAFF, 1], hint: 'A plank, wrapped.' },
  { id: ITEM.STORM_STAFF, in: { plank: 1, stormcap: 1, string: 1 }, out: [ITEM.STORM_STAFF, 1], hint: 'A staff crowned with a crackling cap.' },
  { id: ITEM.PADDED_TUNIC, in: { cloth: 3, string: 1 }, out: [ITEM.PADDED_TUNIC, 1], hint: 'Layers of cloth, stitched.' },
  { id: ITEM.LEATHER_ARMOR, in: { leather: 3, string: 2 }, out: [ITEM.LEATHER_ARMOR, 1], hint: 'Leather, stitched.' },
  { id: ITEM.WOODEN_SHIELD, in: { plank: 2, leather: 1 }, station: STATION.WORKBENCH, out: [ITEM.WOODEN_SHIELD, 1], hint: 'Planks and a strap, at a workbench.' },
  { id: ITEM.EMPTY_FLASK, in: { flint: 2 }, station: STATION.FORGE, out: [ITEM.EMPTY_FLASK, 1], hint: 'Melt flint into glass at a lit forge.' },
  { id: ITEM.LIGHTNING_ROD, in: { iron_ingot: 1, stick: 2 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.LIGHTNING_ROD, 1], hint: 'An ingot drawn out on a pole. Forge + hammer.' },
  { id: 'flask_shards', in: { glass_shard: 2 }, station: STATION.FORGE, out: [ITEM.EMPTY_FLASK, 1], hint: 'Melt lightning glass into a flask at a lit forge.' },
  { id: 'lens_shard', in: { glass_shard: 1, stone: 1 }, out: [ITEM.LENS, 1], hint: 'Polish a glass shard with a stone.' },
  { id: ITEM.LENS, in: { empty_flask: 1, stone: 1 }, station: STATION.FORGE, out: [ITEM.LENS, 1], hint: 'Melt a flask flat and polish it with a stone, at a lit forge.' },
  { id: ITEM.FLASK_ALCOHOL, in: { flask_water: 1, resin: 1 }, station: STATION.ALCHEMY, out: [ITEM.FLASK_ALCOHOL, 1], hint: 'Distil pine resin in water at an alchemy table.' },
  { id: ITEM.TRAP_POWDER, in: { gunpowder: 1, string: 1 }, out: [ITEM.TRAP_POWDER, 1], hint: 'Black powder on a tripwire.' },
  { id: ITEM.TRAP_FROST, in: { frost_paste: 1, string: 1 }, out: [ITEM.TRAP_FROST, 1], hint: 'A loop of string and something very cold.' },
  { id: ITEM.TRAP_OIL, in: { flask_oil: 1, flint: 1, string: 1 }, out: [ITEM.TRAP_OIL, 1], hint: 'Oil, a flint and a trigger string.' },
  { id: ITEM.IRON_SWORD, in: { iron_ingot: 2, leather: 1 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.IRON_SWORD, 1], hint: 'Two ingots and a leather grip. Forge + hammer.' },
  { id: ITEM.IRON_AXE, in: { iron_ingot: 1, plank: 1 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.IRON_AXE, 1], hint: 'Ingot and plank. Forge + hammer.' },
  { id: ITEM.PICKAXE, in: { iron_ingot: 1, stick: 2 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.PICKAXE, 1], hint: 'Ingot and two sticks. Forge + hammer.' },
  { id: ITEM.HAMMER, in: { iron_ingot: 1, wood: 1 }, station: STATION.FORGE, out: [ITEM.HAMMER, 1], hint: 'Ingot and a log at a forge.' },
  { id: ITEM.DAGGER, in: { iron_ingot: 1, string: 1 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.DAGGER, 1], hint: 'Ingot and twine. Forge + hammer.' },
  { id: ITEM.IRON_SHIELD, in: { wooden_shield: 1, iron_ingot: 1 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.IRON_SHIELD, 1], hint: 'Reinforce a wooden shield.' },
  { id: ITEM.IRON_MAIL, in: { iron_ingot: 2, padded_tunic: 1 }, station: STATION.FORGE, tool: TOOL.HAMMER, out: [ITEM.IRON_MAIL, 1], hint: 'Rivet iron onto padding.' },
];
export const RECIPE_BY_ID = /** @type {Record<RecipeId, Recipe>} */ (Object.fromEntries(RECIPES.map((r) => [r.id, r])));
/** @type {RecipeId[]} */
export const STARTING_RECIPES = [ITEM.PLANK, ITEM.STICK, ITEM.TORCH, ITEM.LIT_TORCH, ITEM.FIRE_BOMB, ITEM.EMBER_PASTE, ITEM.HEALING_POTION, ITEM.ARROWS];

// Which stations stand in for which tools.
/** @type {Record<Station, Tool[]>} */
export const STATION_TOOLS = { alchemy: [TOOL.MORTAR], workbench: [TOOL.KNIFE, TOOL.AXE], forge: [TOOL.HAMMER, TOOL.FIRE], campfire: [TOOL.FIRE] };
