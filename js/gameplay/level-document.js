// Authored levels contain plain data, so they can be stored without a renderer or a running game.
import { TILES } from '../data/tiles.js';

export const LEVEL_DOCUMENT_VERSION = 1;

/** Snapshot a generated world. Typed arrays are converted to JSON arrays and all other data is copied. */
export function documentFromWorld(definition, world) {
  const { W, H, tiles, elev, entities, spawn, info } = world;
  const document = {
    version: LEVEL_DOCUMENT_VERSION,
    definition: structuredClone(definition),
    world: {
      W, H, tiles: Array.from(tiles), elev: Array.from(elev),
      entities: structuredClone(entities), spawn: structuredClone(spawn), info: structuredClone(info),
    },
    quests: [], dialogues: [],
  };
  document.world.entities.forEach((entity, index) => { entity.editorId ||= `entity-${index}`; });
  (document.world.info.buildings || []).forEach((building, index) => { building.editorId ||= `building-${index}`; });
  validateLevelDocument(document);
  return document;
}

/** Reject malformed files before constructing a map. */
export function validateLevelDocument(document) {
  if (!document || typeof document !== 'object' || document.version !== LEVEL_DOCUMENT_VERSION)
    throw new Error('Unsupported level document version');
  if (!document.definition || typeof document.definition.id !== 'string' || !document.definition.id.trim())
    throw new Error('Level needs an ID');
  const world = document.world;
  if (!world || !Number.isSafeInteger(world.W) || !Number.isSafeInteger(world.H) || world.W < 1 || world.H < 1 || world.W * world.H > 1000000)
    throw new Error('Invalid map dimensions');
  const size = world.W * world.H;
  if (!Array.isArray(world.tiles) || world.tiles.length !== size || world.tiles.some((tile) => !Number.isInteger(tile) || !TILES[tile]))
    throw new Error('Invalid terrain tiles');
  if (!Array.isArray(world.elev) || world.elev.length !== size || world.elev.some((height) => !Number.isInteger(height) || height < 0 || height > 255))
    throw new Error('Invalid terrain elevation');
  const inBounds = (point) => point && Number.isInteger(point.x) && Number.isInteger(point.y) && point.x >= 0 && point.y >= 0 && point.x < world.W && point.y < world.H;
  if (!inBounds(world.spawn)) throw new Error('Invalid player spawn');
  if (!world.info || !inBounds(world.info.exit)) throw new Error('Invalid exit');
  if (!Array.isArray(world.entities) || world.entities.some((entity) => !inBounds(entity)))
    throw new Error('Invalid entity location');
  const placements = [...world.entities, ...(world.info.buildings || [])];
  const ids = placements.map((placement) => placement.editorId);
  if (ids.some((id) => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length)
    throw new Error('Invalid or duplicate placement ID');
  if (!Array.isArray(document.quests) || !Array.isArray(document.dialogues))
    throw new Error('Invalid quest or dialogue list');
  return document;
}

/** Build a fresh mutable simulation world from a validated document. */
export function worldFromDocument(document) {
  validateLevelDocument(document);
  const { W, H, tiles, elev, entities, spawn, info } = document.world;
  return { W, H, tiles: Uint8Array.from(tiles), elev: Uint8Array.from(elev), entities: structuredClone(entities), spawn: structuredClone(spawn), info: structuredClone(info) };
}
