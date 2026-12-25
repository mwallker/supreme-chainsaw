// Building plans: repeatable from their options, and open enough to walk into on the half-metre cell grid.
import assert from 'node:assert/strict';
import { cottagePlan, covers, roofHeight, options, DOOR, WALL } from '../js/render/buildings/plan.js';
import { CELL, hx, hz, neighbors, worldToHex } from '../js/sim/hex.js';

assert.deepEqual(cottagePlan({seed:12}),cottagePlan({seed:12}));
assert.notDeepEqual(cottagePlan({seed:12}),cottagePlan({seed:13}));
assert.deepEqual([cottagePlan({size:9}).size,cottagePlan({size:NaN}).size,cottagePlan({ivy:-1}).ivy],[1,options.size.initial,0]);
assert.equal(cottagePlan({seed:3,roof:'thatch'}).roof,'thatch');
assert.equal(cottagePlan({seed:3,roof:'shingle'}).roof,'shingle');

const wallDistance = (x,z,[ax,az,bx,bz]) => {
  const dx = bx-ax, dz = bz-az, t = Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-ax-dx*t,z-az-dz*t);
};
const seen = {thatch:0, shingle:0, wing:0, plain:0, annex:0, outside:0, inside:0};
for (let seed=0;seed<400;seed++) {
  const size = seed%5/4, plan = cottagePlan({seed,size}), at = `seed ${seed}, size ${size}`;
  seen[plan.roof]++; seen[plan.wing ? 'wing' : 'plain']++; seen[plan.chimney.outside ? 'outside' : 'inside']++;
  if (plan.annex) seen.annex++;

  // A slider changes its own quality and leaves the character of the house alone.
  const larger = cottagePlan({seed,size:1,wear:1,ivy:0});
  assert.deepEqual([larger.roof,!!larger.wing,larger.chimney.hand,!!larger.annex],[plan.roof,!!plan.wing,plan.chimney.hand,!!plan.annex],at);

  // The walls run once round the house, with one gap for the door.
  const gaps = plan.walls.map((w,i)=>{ const n = plan.walls[(i+1)%plan.walls.length]; return Math.hypot(n[0]-w[2],n[1]-w[3]); }).filter(g=>g>1e-6);
  assert.equal(gaps.length,1,at);
  assert.ok(Math.abs(gaps[0]-DOOR)<1e-6,at);
  // Openings stay inside their wall and apart from each other.
  for (const s of plan.sides) for (const o of s.openings) {
    assert.ok(o.at-o.w/2>.2 && o.at+o.w/2<s.len-.2,`${at}: ${o.kind} at the end of the ${s.name} wall`);
    for (const q of s.openings) assert.ok(q===o || q.y0>=o.y1 || o.y0>=q.y1 || Math.abs(q.at-o.at)>(q.w+o.w)/2+.2,`${at}: openings overlap`);
  }
  for (const f of plan.furniture) assert.ok(covers(plan,f.x,f.z,-WALL/2),`${at}: ${f.kind} is outside`);
  for (const p of plan.props) assert.ok(!covers({...plan,annex:null},p.x,p.z),`${at}: ${p.kind} is indoors or on the path`);
  assert.ok(plan.chimney.top>roofHeight(plan,plan.chimney.x,plan.chimney.z)+.3,at);

  // Walk in: the same rule as the level generator turns cells near a wall solid (see buildWalls in worldgen.js).
  // Shift the house so that its door meets the cells differently each time.
  const ox = 20+seed%7*CELL/7, oz = 20+seed%11*CELL/11;
  const solid = (walls,cx,cy) => {
    const x = hx(cx,cy)-ox, z = hz(cx,cy)-oz;
    if (walls.some(w=>wallDistance(x,z,w)<w[5]/2+.2)) return true;
    return plan.furniture.some(f=>{
      if (f.kind==='rug') return false;
      const c = Math.abs(Math.cos(f.rot)), s = Math.abs(Math.sin(f.rot));
      return Math.abs(x-f.x)<(f.w*c+f.d*s)/2 && Math.abs(z-f.z)<(f.w*s+f.d*c)/2;
    });
  };
  const [nx,nz] = plan.doorFacing, start = worldToHex(ox+plan.door[0]+nx,oz+plan.door[1]+nz);
  const hearth = plan.furniture.find(f=>f.kind==='hearth');
  const goal = [ox+hearth.x-plan.chimney.hand*.9,oz+hearth.z+.2];
  const reaches = walls => {
    const queue = [start], visited = new Set([start.join()]);
    while (queue.length) {
      const [cx,cy] = queue.shift();
      if (Math.hypot(hx(cx,cy)-goal[0],hz(cx,cy)-goal[1])<CELL*1.1) return true;
      for (const n of neighbors(cx,cy)) {
        const x = hx(...n)-ox, z = hz(...n)-oz;
        if (visited.has(n.join()) || Math.abs(x)>6 || Math.abs(z)>6 || solid(walls,...n)) continue;
        visited.add(n.join()); queue.push(n);
      }
    }
    return false;
  };
  assert.ok(reaches(plan.walls),`${at}: no way from the door to the hearth`);
  // With the doorway walled up nobody gets in, so the path above really uses the door.
  const [dx,dz] = [-nz*DOOR/2,nx*DOOR/2], [px,pz] = plan.door;
  assert.ok(!reaches([...plan.walls,[px-dx,pz-dz,px+dx,pz+dz,1,WALL]]),`${at}: the walls leak`);
}
for (const [kind,count] of Object.entries(seen)) assert.ok(count>40,`${kind} is rare: ${count} of 400`);
console.log('Building plan checks passed');
