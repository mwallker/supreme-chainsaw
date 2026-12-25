import { element, elementNames } from './elements.js';
import './props.js';
import { Assembly } from './kit.js';

/** Every building element once, in rows on the ground, for a look at the kit itself. */
export function layOutElements(materials) {
  const all = new Assembly(), row = 9, gap = .35, size = 1.25;
  let x = 0, z = 0, k = 0;
  const names = elementNames(), rows = Math.ceil(names.length/row);
  for (const id of names) {
    const e = element(id), box = [[9,9,9],[-9,-9,-9]];
    for (const {position:p} of [e.solid,e.leaf,e.straw,e.glow]) for (let i=0;i<p.length;i++) { box[0][i%3] = Math.min(box[0][i%3],p[i]); box[1][i%3] = Math.max(box[1][i%3],p[i]); }
    const roof = /^(shingle|straw|deck)/.test(id), foot = Math.max(-.3,box[0][1]), wide = box[1][0]-box[0][0], fit = Math.min(1,size/wide);
    const thin = /^(beam|log)/.test(id) ? .16 : 1, low = /^(flag|log)/.test(id) ? .16 : 1; // these are stretched to size in a house
    const o = [(x-(row-1)/2)*(size+gap)-(box[0][0]+box[1][0])/2*fit,(low<1 ? low : -foot*fit)+(roof ? .05 : 0),(z-(rows-1)/2)*1.7];
    // Roof courses lean back as they would on a house; the rest stand as they are used.
    for (const half of [e,e.inside]) all.place('all',half,o,[fit*thin,0,0],roof ? [0,fit*.7,-fit*.7] : [0,fit*low,0],roof ? [0,fit*.7,fit*.7] : [0,0,fit*thin]);
    if (++k%row) x++; else { x = 0; z++; }
  }
  const group = all.finish(materials);
  return {group, triangles:all.triangles, count:names.length, dispose() { group.removeFromParent(); all.dispose(); }};
}
