// @ts-check
/** @import { Recipe, RecipeId, Station, Tool } from './types.js' */
// Combination recipes. `in`: ingredients consumed. `tool`: capability required
// (from an item in your bags or a nearby station). `station`: must stand near it.
// A tool item may also be placed into the combine slots (e.g. drag herb onto mortar).
import { STATION, TOOL } from './enums.js';
import { ITEM } from './items.js';

/** @type {Recipe[]} */
export const RECIPES = [
  { id: ITEM.plank, in: { wood: 1 }, tool: TOOL.axe, out: [ITEM.plank, 2], hint: 'Split a log with an axe.' },
  { id: ITEM.stick, in: { plank: 1 }, tool: TOOL.knife, out: [ITEM.stick, 4], hint: 'Whittle a plank with a blade.' },
  { id: ITEM.torch, in: { stick: 1, cloth: 1 }, out: [ITEM.torch, 1], hint: 'Wrap cloth around a stick.' },
  { id: ITEM.lit_torch, in: { torch: 1 }, tool: TOOL.fire, out: [ITEM.lit_torch, 1], hint: 'A torch and any fire source.' },
  { id: ITEM.string, in: { cloth: 1 }, tool: TOOL.knife, out: [ITEM.string, 3], hint: 'Cut cloth into strips.' },
  { id: ITEM.leather, in: { wolf_pelt: 1 }, tool: TOOL.knife, out: [ITEM.leather, 2], hint: 'Scrape a pelt with a knife.' },
  { id: ITEM.arrows, in: { stick: 1, feather: 1, flint: 1 }, out: [ITEM.arrows, 6], hint: 'Shaft, fletching and a sharp tip.' },
  { id: ITEM.tinderbox, in: { flint: 1, stone: 1 }, out: [ITEM.tinderbox, 1], hint: 'Strike flint on stone.' },
  { id: ITEM.mortar, in: { stone: 2 }, out: [ITEM.mortar, 1], hint: 'Two stones make a mortar.' },
  { id: ITEM.ember_paste, in: { emberroot: 1 }, tool: TOOL.mortar, out: [ITEM.ember_paste, 1], hint: 'Grind a warm root.' },
  { id: ITEM.frost_paste, in: { frostleaf: 1 }, tool: TOOL.mortar, out: [ITEM.frost_paste, 1], hint: 'Grind a cold leaf.' },
  { id: ITEM.storm_paste, in: { stormcap: 1 }, tool: TOOL.mortar, out: [ITEM.storm_paste, 1], hint: 'Grind a crackling mushroom.' },
  { id: ITEM.venom_paste, in: { nightshade: 1 }, tool: TOOL.mortar, out: [ITEM.venom_paste, 1], hint: 'Grind poisonous berries.' },
  { id: ITEM.healing_potion, in: { flask_water: 1, healroot: 1 }, tool: TOOL.mortar, out: [ITEM.healing_potion, 1], hint: 'Ground restorative root in water.' },
  { id: ITEM.flask_poison, in: { flask_water: 1, nightshade: 1 }, out: [ITEM.flask_poison, 1], hint: 'Spoil clean water with berries. Brewed at an alchemy table it comes out stronger.' },
  { id: ITEM.antidote, in: { flask_water: 1, slime_gel: 1 }, out: [ITEM.antidote, 1], hint: 'Slimes are immune to poison. Why?' },
  { id: ITEM.cured_meat, in: { raw_meat: 1, salt: 1 }, out: [ITEM.cured_meat, 1], hint: 'Rub raw meat with salt.' },
  { id: ITEM.bandage, in: { cloth: 1, healroot: 1 }, out: [ITEM.bandage, 1], hint: 'Cloth and a healing herb.' },
  { id: ITEM.fire_bomb, in: { flask_oil: 1, cloth: 1 }, out: [ITEM.fire_bomb, 1], hint: 'A flask of oil with a wick.' },
  { id: ITEM.frost_bomb, in: { flask_water: 1, frost_paste: 1 }, out: [ITEM.frost_bomb, 1], hint: 'Water and something very cold.' },
  { id: ITEM.shock_bomb, in: { flask_water: 1, storm_paste: 1 }, out: [ITEM.shock_bomb, 1], hint: 'Water and something crackling.' },
  { id: ITEM.nightsight, in: { flask_water: 1, stormcap: 1, nightshade: 1 }, tool: TOOL.mortar, out: [ITEM.nightsight, 1], hint: 'A crackling cap and dark berries, ground into water.' },
  { id: ITEM.smoke_bomb, in: { empty_flask: 1, charcoal: 1, cloth: 1 }, out: [ITEM.smoke_bomb, 1], hint: 'Flask, something sooty, a wick.' },
  { id: ITEM.gunpowder, in: { charcoal: 1, sulfur: 1 }, tool: TOOL.mortar, out: [ITEM.gunpowder, 2], hint: 'Ground charcoal and a yellow mineral.' },
  { id: ITEM.powder_bomb, in: { empty_flask: 1, gunpowder: 1, cloth: 1 }, out: [ITEM.powder_bomb, 1], hint: 'Flask, black powder, wick.' },
  { id: ITEM.spear, in: { stick: 2, flint: 1 }, out: [ITEM.spear, 1], hint: 'Two sticks and a sharp stone.' },
  { id: ITEM.club, in: { wood: 1, string: 1 }, out: [ITEM.club, 1], hint: 'A log with a grip.' },
  { id: ITEM.short_bow, in: { stick: 2, string: 2 }, tool: TOOL.knife, out: [ITEM.short_bow, 1], hint: 'Bent sticks and twine.' },
  { id: ITEM.oak_staff, in: { plank: 1, string: 1 }, out: [ITEM.oak_staff, 1], hint: 'A plank, wrapped.' },
  { id: ITEM.storm_staff, in: { plank: 1, stormcap: 1, string: 1 }, out: [ITEM.storm_staff, 1], hint: 'A staff crowned with a crackling cap.' },
  { id: ITEM.padded_tunic, in: { cloth: 3, string: 1 }, out: [ITEM.padded_tunic, 1], hint: 'Layers of cloth, stitched.' },
  { id: ITEM.leather_armor, in: { leather: 3, string: 2 }, out: [ITEM.leather_armor, 1], hint: 'Leather, stitched.' },
  { id: ITEM.wooden_shield, in: { plank: 2, leather: 1 }, station: STATION.workbench, out: [ITEM.wooden_shield, 1], hint: 'Planks and a strap, at a workbench.' },
  { id: ITEM.empty_flask, in: { flint: 2 }, station: STATION.forge, out: [ITEM.empty_flask, 1], hint: 'Melt flint into glass at a lit forge.' },
  { id: ITEM.lightning_rod, in: { iron_ingot: 1, stick: 2 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.lightning_rod, 1], hint: 'An ingot drawn out on a pole. Forge + hammer.' },
  { id: 'flask_shards', in: { glass_shard: 2 }, station: STATION.forge, out: [ITEM.empty_flask, 1], hint: 'Melt lightning glass into a flask at a lit forge.' },
  { id: 'lens_shard', in: { glass_shard: 1, stone: 1 }, out: [ITEM.lens, 1], hint: 'Polish a glass shard with a stone.' },
  { id: ITEM.lens, in: { empty_flask: 1, stone: 1 }, station: STATION.forge, out: [ITEM.lens, 1], hint: 'Melt a flask flat and polish it with a stone, at a lit forge.' },
  { id: ITEM.flask_alcohol, in: { flask_water: 1, resin: 1 }, station: STATION.alchemy, out: [ITEM.flask_alcohol, 1], hint: 'Distil pine resin in water at an alchemy table.' },
  { id: ITEM.trap_powder, in: { gunpowder: 1, string: 1 }, out: [ITEM.trap_powder, 1], hint: 'Black powder on a tripwire.' },
  { id: ITEM.trap_frost, in: { frost_paste: 1, string: 1 }, out: [ITEM.trap_frost, 1], hint: 'A loop of string and something very cold.' },
  { id: ITEM.trap_oil, in: { flask_oil: 1, flint: 1, string: 1 }, out: [ITEM.trap_oil, 1], hint: 'Oil, a flint and a trigger string.' },
  { id: ITEM.iron_sword, in: { iron_ingot: 2, leather: 1 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.iron_sword, 1], hint: 'Two ingots and a leather grip. Forge + hammer.' },
  { id: ITEM.iron_axe, in: { iron_ingot: 1, plank: 1 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.iron_axe, 1], hint: 'Ingot and plank. Forge + hammer.' },
  { id: ITEM.pickaxe, in: { iron_ingot: 1, stick: 2 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.pickaxe, 1], hint: 'Ingot and two sticks. Forge + hammer.' },
  { id: ITEM.hammer, in: { iron_ingot: 1, wood: 1 }, station: STATION.forge, out: [ITEM.hammer, 1], hint: 'Ingot and a log at a forge.' },
  { id: ITEM.dagger, in: { iron_ingot: 1, string: 1 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.dagger, 1], hint: 'Ingot and twine. Forge + hammer.' },
  { id: ITEM.iron_shield, in: { wooden_shield: 1, iron_ingot: 1 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.iron_shield, 1], hint: 'Reinforce a wooden shield.' },
  { id: ITEM.iron_mail, in: { iron_ingot: 2, padded_tunic: 1 }, station: STATION.forge, tool: TOOL.hammer, out: [ITEM.iron_mail, 1], hint: 'Rivet iron onto padding.' },
];
export const RECIPE_BY_ID = /** @type {Record<RecipeId, Recipe>} */ (Object.fromEntries(RECIPES.map((r) => [r.id, r])));
/** @type {RecipeId[]} */
export const STARTING_RECIPES = [ITEM.plank, ITEM.stick, ITEM.torch, ITEM.lit_torch, ITEM.fire_bomb, ITEM.ember_paste, ITEM.healing_potion, ITEM.arrows];

// Which stations stand in for which tools.
/** @type {Record<Station, Tool[]>} */
export const STATION_TOOLS = { alchemy: [TOOL.mortar], workbench: [TOOL.knife, TOOL.axe], forge: [TOOL.hammer, TOOL.fire], campfire: [TOOL.fire] };
