// Placement operations work on authored world data without a renderer or a running game.
import { rowOf, blocks } from '../data/blocking.js';
import { TILES } from '../data/tiles.js';
import { cellsRound, underHouse } from './houses.js';
import { FORM } from './enums.js';

const inBounds = (world, x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < world.W && y < world.H;

/** Check the full house footprint against terrain, roads, buildings and entities.
 * The entity position callback lets callers use either fine or coarse grid coordinates.
 */
export function checkHousePlacement(house, { inbF, fidx, tiles, roadF, entities, shapes, houses, entityPosition, isScatter }) {
  for (const [x, y, wx, wz] of cellsRound(house)) {
    if (!underHouse(house, wx, wz, 0.3)) continue;
    if (!inbF(x, y)) return 'it reaches off the map';
    const i = fidx(x, y), tile = TILES[tiles[i]];
    if (tile.block || tile.water) return `there is ${tile.n.toLowerCase()} below it`;
    if (roadF[i]) return 'it stands on the road';
    if (houses.some((other) => underHouse(other, wx, wz, 0.3)) || shapes.some((shape) => shape.type === FORM.RECT && wx > shape.ax - 0.3 && wx < shape.bx + 0.3 && wz > shape.az - 0.3 && wz < shape.bz + 0.3)) return 'another house stands there';
  }
  const entity = entities.find((other) => {
    const [wx, wz] = entityPosition(other);
    return !isScatter(other) && underHouse(house, wx, wz, 0.3);
  });
  return entity && `there is a ${entity.type} in the way`;
}

/** Explain why a single-cell entity cannot stand at the given position. */
export function checkPlacement(world, entity, { ignore = null } = {}) {
  const { x, y } = entity;
  if (!inBounds(world, x, y)) return { code: 'out-of-bounds', message: 'The position is outside the map.' };
  if (!rowOf(entity)) return { code: 'unknown-kind', message: 'The entity kind or type is unknown.' };
  if (entity.editorId && [...world.entities, ...(world.info?.buildings || [])].some((other) => other !== ignore && other.editorId === entity.editorId))
    return { code: 'duplicate-id', message: 'That placement ID is already in use.' };
  const tile = TILES[world.tiles[x + y * world.W]];
  if (!tile || tile.block) return { code: 'terrain', message: 'This terrain cannot hold the entity.' };
  const occupied = world.entities.find((other) => other !== ignore && other.x === x && other.y === y && (blocks(other) || blocks(entity)));
  if (occupied) return { code: 'occupied', message: 'Another entity occupies this cell.' };
  return null;
}

/** Add a copy, returning a validation error rather than mutating on failure. */
export function placeEntity(world, entity) {
  const copy = structuredClone(entity);
  if (!copy.editorId) {
    const used = new Set([...world.entities, ...(world.info?.buildings || [])].map((item) => item.editorId));
    do {
      const bytes = globalThis.crypto.getRandomValues(new Uint32Array(4));
      copy.editorId = `entity-${Array.from(bytes, (n) => n.toString(16).padStart(8, '0')).join('')}`;
    } while (used.has(copy.editorId));
  }
  const error = checkPlacement(world, copy);
  if (error) return error;
  world.entities.push(copy);
  return null;
}

/** Move an existing entity, retaining its properties and identity. */
export function moveEntity(world, entity, x, y) {
  if (!world.entities.includes(entity)) return { code: 'not-found', message: 'The entity is not in this world.' };
  const error = checkPlacement(world, { ...entity, x, y }, { ignore: entity });
  if (error) return error;
  entity.x = x;
  entity.y = y;
  return null;
}

/** Remove the selected entity without affecting other placements. */
export function removeEntity(world, entity) {
  const index = world.entities.indexOf(entity);
  if (index < 0) return false;
  world.entities.splice(index, 1);
  return true;
}

/** Paint a set of fine-grid cells atomically.
 * @param {any} world
 * @param {number[][]} cells
 * @param {{tile?: number, elevation?: number}} change
 */
export function paintTerrain(world, cells, { tile, elevation } = {}) {
  if (tile === undefined && elevation === undefined) throw new Error('No terrain change supplied');
  if (tile !== undefined && (!Number.isInteger(tile) || !TILES[tile])) throw new Error('Invalid terrain tile');
  if (elevation !== undefined && (!Number.isInteger(elevation) || elevation < 0 || elevation > 255)) throw new Error('Invalid elevation');
  if (!cells.every(([x, y]) => inBounds(world, x, y))) throw new Error('Terrain change is outside the map');
  for (const [x, y] of cells) {
    const index = x + y * world.W;
    if (tile !== undefined) world.tiles[index] = tile;
    if (elevation !== undefined) world.elev[index] = elevation;
  }
}
