// Biome definitions and the ground layout of the showroom stage. No DOM, so tests can import it.
import { LEVELS } from '../../data/levels.js';
import { vnoise } from '../../rng.js';
import { T } from '../../data/tiles.js';
import { CELL, ROW, hx, hz } from '../../sim/hex.js';

// Every effect plays on the same spot in every biome. Keep it flat, dry and clear.
export const stage = {x:40, y:40, radius:4.3};

// `bank` is the row the camera visits when no effect is selected. `river` is how the
// biome's own water starts out, and is missing where there is none to change.

const profiles = {
  greenwood: { bank:51, river:'flowing', cover:1, foliage:0xffffff, rock:0xffffff },
  marsh: { bank:52, river:'still', cover:1.2, foliage:0xb5ce9e, rock:0xbdbcc7, dark:0x383836, light:0x858052 },
  barrow: { bank:51, river:'frozen', cover:.12, foliage:0xadb8d0, rock:0xbccae4, dark:0x7991ac, light:0xe4e9e9 },
  ashlands: { bank:52, cover:.045, foliage:0x986548, rock:0x8e8390, dark:0x312c34, light:0x79635b },
  dunes: { bank:54, river:'flowing', cover:.12, foliage:0xffbc76, rock:0xffddaa, dark:0xad7754, light:0xf5cc81 },
};
export const biomes = LEVELS.filter(l=>profiles[l.id]).map(l=>({
  ...profiles[l.id], id:l.id, name:l.name.replace(/^[IV]+\. (The )?/,'')
}));

// Standalone architectural study, outside the campaign.
biomes.push({id:'city', name:'Old Town', bank:40, cover:.55, foliage:0xd9cf96,
  rock:0xeee7db, dark:0x463b32, light:0x958560});

// Plain grey room for judging an effect without scenery. See empty.js.
biomes.unshift({id:'empty', name:'Empty', bank:stage.y});

export function biomeWater({id,bank},x,y,seed) {
  if (id==='city' || id==='empty') return false;
  if (Math.hypot(x,(y-stage.y)*ROW*CELL)<stage.radius) return false;
  const edge = (vnoise(x*.65,2,seed)-.5)*3;
  if (id==='dunes') return (x/3.6)**2+((y-56)/4.3)**2 < 1+edge*.18;
  if (id==='marsh') return y>48 && y<63 && (Math.abs(y-56)<2 || vnoise(x*.55,y*.21,seed)>.48);
  const width = id==='ashlands' ? 5 : 10;
  const near = bank+edge+1.6*Math.sin(x*(id==='ashlands' ? 1.6 : .88));
  return y>near && y<near+width;
}

/** Writes a biome's tiles and elevation into an 80x80 stage map. `turf` leaves out the worn paths. */
export function layoutBiome(map, biome, seed, slope = false, turf = false) {
  const bare = biome.id === 'empty', flat = bare || biome.id === 'city';
  for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) {
    const k = map.idx(x,y);
    // Worn wheel tracks meet a side path in the clearing.
    const dx = hx(x,y)-hx(stage.x,stage.y), dz = hz(x,y)-hz(stage.x,stage.y);
    const road = Math.abs(dx+.48*Math.sin(dz*.85));
    const fork = Math.abs(dz+.24*dx+.26*Math.cos(dx*1.8));
    const worn = !turf && (Math.hypot(dx,dz)<1.17 || Math.abs(road-.53)<.39 || (dx<0 && fork<.57));
    map.tiles[k] = bare ? T.DIRT : flat ? T.GRASS : biomeWater(biome,dx,y,seed) ? T.SHALLOW
      : y >= 49 ? T.GRASS : x > 48 ? T.SAND : worn ? T.DIRT : T.GRASS;
    map.elev[k] = (!flat && x > 55) || (slope && x > stage.x && y < 48) ? 1 : 0;
  }
}
