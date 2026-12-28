import * as THREE from 'three';
import { LAYER, REGION, TASK } from '../enums.js';
import { at as spot, BALK, LONG, TIMBER, TIMBERS } from './atlas.js';
import { join, pack } from './joints.js';
import { clamp } from './brush.js';
import { isWood } from './stains.js';
import { UP, add, cross, dot, lerp, scale, sub, unit } from './vector.js';

export { UP, add, cross, dot, lerp, scale, sub, unit };

// The modelling kit. A Shape is a small piece of geometry whose texture comes from the shared atlas.
// Elements are made of shapes once (elements.js). An Assembly stamps them into the meshes of one building.

const lerp3 = (a,b,t) => a.map((v,k)=>lerp(v,b[k],t));
export const tone = (hex,k=1) => { const c = new THREE.Color(hex); return [c.r*k,c.g*k,c.b*k]; };

class Shape {
  position = []; normal = []; uv = []; color = []; index = [];
  soft = new Map(); // corners of beams, whose edges the normal map makes round, see `soften`
  flats = []; // flat faces as {first, count, n}, for finding hard edges
  vertex(p,n,uv,c) {
    this.position.push(...p); this.normal.push(...n); this.uv.push(...uv); this.color.push(...c);
    return this.position.length/3-1;
  }
  /** A convex face, corners in ring order. It faces `n`; `c` is one colour or one per corner. */
  face(p,n,uv,c=[1,1,1],normals) {
    const ring = p.map((q,i)=>this.vertex(q,normals ? normals[i] : n,uv[i],Array.isArray(c[0]) ? c[i] : c));
    // Newell's normal copes with corners that do not lie quite flat.
    let flat = [0,0,0];
    p.forEach((q,i)=>{ flat = add(flat,cross(q,p[(i+1)%p.length])); });
    if (!normals) this.flats.push({first:ring[0], count:ring.length, n:unit(dot(flat,n)<0 ? scale(flat,-1) : flat)});
    if (dot(flat,n)<0) ring.reverse();
    for (let i=2;i<ring.length;i++) this.index.push(ring[0],ring[i-1],ring[i]);
  }
  /** A smooth sheet through rows of points {p, n, uv}, which share their corners. */
  grid(rows,tint=[1,1,1]) {
    const id = rows.map(row=>row.map(({p,n,uv})=>this.vertex(p,n,uv,tint)));
    for (let i=1;i<rows.length;i++) for (let k=1;k<rows[i].length;k++) {
      const a = rows[i-1][k-1], b = rows[i-1][k], c = rows[i][k], d = rows[i][k-1];
      const out = dot(cross(sub(b.p,a.p),sub(d.p,a.p)),a.n)+dot(cross(sub(d.p,c.p),sub(b.p,c.p)),c.n)>0, [A,B,C,D] = [id[i-1][k-1],id[i-1][k],id[i][k],id[i][k-1]];
      this.index.push(...(out ? [A,B,C,A,C,D] : [A,C,B,A,D,C]));
    }
  }
  /** The same sheet for something round. Its pieces do not share corners, so that joints.js can lay each of them flat. */
  hoop(rows,tint=[1,1,1]) {
    for (let i=1;i<rows.length;i++) for (let k=1;k<rows[i].length;k++) {
      const ring = [rows[i-1][k-1],rows[i-1][k],rows[i][k],rows[i][k-1]];
      this.face(ring.map(c=>c.p),ring.reduce((n,c)=>add(n,c.n),[0,0,0]),ring.map(c=>c.uv),tint,ring.map(c=>c.n));
    }
  }
  /** A flat face whose outline may have notches. Corners in ring order, as for `face`. */
  patch(p,n,uv,c=[1,1,1]) {
    const k = [0,1,2].sort((a,b)=>Math.abs(n[b])-Math.abs(n[a]))[0], q = p.map(v=>[v[(k+1)%3],v[(k+2)%3]]);
    const area = (a,b,d) => (q[b][0]-q[a][0])*(q[d][1]-q[a][1])-(q[b][1]-q[a][1])*(q[d][0]-q[a][0]);
    let left = p.map((_,i)=>i), turn = 0;
    for (let i=1;i<p.length-1;i++) turn += area(0,i,i+1);
    if (turn<0) left.reverse();
    const ring = p.map((v,i)=>this.vertex(v,n,uv[i],c));
    this.flats.push({first:ring[0], count:ring.length, n:unit(n)});
    while (left.length>2) {
      // Cut off the widest corner that holds no other point.
      let best = -1, most = 1e-9;
      left.forEach((b,i)=>{
        const a = left.at(i-1), d = left[(i+1)%left.length], size = area(a,b,d);
        if (size>most && !left.some(o=>o!==a && o!==b && o!==d && area(a,b,o)>=0 && area(b,d,o)>=0 && area(d,a,o)>=0)) { best = i; most = size; }
      });
      if (best<0) break; // the rest is a line
      const a = left.at(best-1), b = left[best], d = left[(best+1)%left.length];
      this.index.push(...(n[k]>0 ? [ring[a],ring[b],ring[d]] : [ring[a],ring[d],ring[b]]));
      left.splice(best,1);
    }
  }
  /**
   * Let the shader round the edges of a face, whose first corner is `first`. Every corner has up to four edges of the face as
   * {foot, reach, half}: the nearest point on the edge, how far the rounding goes in metres, and whether a bevel lies beyond,
   * so that the surface turns by half as much. Edges 0 and 1 lie opposite each other, and so do 2 and 3.
   */
  soften(first,corners) { corners.forEach((edges,i)=>this.soft.set(first+i,edges)); }
  /** Broken facets between two lines of points, such as a chipped edge. Each catches the light on its own. */
  facets(a,b,out,uv,tint) {
    for (let i=1;i<a.length;i++) {
      const ring = [a[i-1],a[i],b[i],b[i-1]].filter((p,k,all)=>Math.hypot(...sub(p,all[(k+1)%all.length]))>1e-4);
      if (ring.length<3) continue;
      let n = [0,0,0];
      ring.forEach((q,k)=>{ n = add(n,cross(q,ring[(k+1)%ring.length])); });
      if (dot(n,out)<0) n = scale(n,-1);
      this.face(ring,unit(n),ring.map(uv),tint(i));
    }
  }
  /**
   * A hewn block. Every edge between two of its `faces` is broken off by an uneven amount up to `chip`, down to
   * nothing in places, so the outline is chipped as well. `faces` has [front +z, back, right, left, top, bottom]:
   * true draws a face, 'edge' only breaks the edges towards it, and anything else leaves it out.
   * `cuts` is how many times an upright and a level edge change their width.
   */
  hewn([x0,x1],[y0,y1],[z0,z1],{rand,faces,chip=.03,cuts=[1,1],tint=[1,1,1],rim=[1.26,1.2,1.12]}) {
    const lo = [x0,y0,z0], hi = [x1,y1,z1], order = [[2,1],[2,-1],[0,1],[0,-1],[1,1],[1,-1]];
    const sides = order.map(([axis,sign],i)=>({axis,sign,on:faces[i],id:REGION.STONE+Math.floor(rand()*8),turn:rand()<.5}));
    const n = s=>[0,1,2].map(k=>k===s.axis ? s.sign : 0), at = (axis,sign)=>sides.find(s=>s.axis===axis && s.sign===sign);
    // A face shows a painted stone without its outline. Broken edges show only the light middle of one.
    const spotOn = (s,part=.84)=>p=>{
      const [u,v] = s.axis===1 ? [0,2] : [s.axis ? 0 : 2,1], q = k=>(p[k]-lo[k])/(hi[k]-lo[k]);
      return spot(s.id,.5+part*((s.turn ? 1-q(u) : q(u))-.5),.5-part*(q(v)-.5));
    };
    const width = new Map(), wide = key=>{ if (!width.has(key)) width.set(key,chip*(.2+.55*rand())); return width.get(key); };
    const corner = (s,signs)=>[0,1,2].map(k=>{
      const edge = signs[k]>0 ? hi[k] : lo[k];
      return k===s.axis || !at(k,signs[k]).on ? edge : edge-signs[k]*wide([s.axis,k,...signs].join());
    });
    const outline = new Map(sides.map(s=>[s,[]]));
    for (let i=0;i<6;i++) for (let j=i+1;j<6;j++) {
      const a = sides[i], b = sides[j];
      if (a.axis===b.axis) continue;
      const run = 3-a.axis-b.axis, ends = [-1,1].map(e=>[0,1,2].map(k=>k===run ? e : k===a.axis ? a.sign : b.sign));
      const line = s=>ends.map(e=>corner(s,e)), la = line(a), lb = line(b);
      if (a.on && b.on) {
        const count = cuts[run===1 ? 0 : 1], ia = [], ib = [];
        for (let k=1;k<=count;k++) {
          const t = (k+(rand()-.5)*.55)/(count+1), p = [0,1,2].map(m=>m===run ? lerp(lo[m],hi[m],t) : m===a.axis ? (a.sign>0 ? hi[m] : lo[m]) : b.sign>0 ? hi[m] : lo[m]);
          const bite = rand()<.4 ? .1 : .6+.75*rand();
          ia.push(p.map((v,m)=>m===b.axis ? v-b.sign*chip*bite*(.7+.5*rand()) : v)); ib.push(p.map((v,m)=>m===a.axis ? v-a.sign*chip*bite*(.7+.5*rand()) : v));
        }
        la.splice(1,0,...ia); lb.splice(1,0,...ib);
        const low = a.sign<0 && a.axis===1 || b.sign<0 && b.axis===1;
        this.facets(la,lb,add(n(a),n(b)),spotOn(a.on===true ? a : b,.4),()=>rim.map((c,k)=>c*tint[k]*(low ? .62 : .84+.3*rand())));
      }
      outline.get(a).push(...la); outline.get(b).push(...lb);
    }
    for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
      const three = [at(0,x),at(1,y),at(2,z)];
      if (three.every(s=>s.on)) { const p = three.map(s=>corner(s,[x,y,z])); this.face(p,unit([x,y,z]),p.map(spotOn(three.find(s=>s.on===true) || three[0],.4)),scale(rim.map((c,k)=>c*tint[k]),y>0 ? 1.05 : .62)); }
    }
    for (const s of sides) if (s.on===true) {
      // Put the points in ring order round the middle of the face; corners were met twice.
      const [u,v] = [0,1,2].filter(k=>k!==s.axis), mid = [u,v].map(k=>(lo[k]+hi[k])/2), seen = new Set();
      const ring = outline.get(s).filter(p=>{ const id = p.map(c=>c.toFixed(5)).join(); return !seen.has(id) && seen.add(id); })
        .map(p=>[Math.atan2((p[v]-mid[1])/(hi[v]-lo[v]),(p[u]-mid[0])/(hi[u]-lo[u])),p]).sort((a,b)=>a[0]-b[0]).map(q=>q[1]);
      this.patch(ring,n(s),ring.map(spotOn(s)),tint);
    }
  }
  /**
   * Edge detection: where two flat faces meet at an outward angle. Returns [{first, count, edges}], with up to four
   * edges for each face, as numbers of their first corner. The edges of rounded shapes and of joints do not count.
   */
  get hardEdges() {
    if (this.found) return this.found;
    const p = i=>this.position.slice(i*3,i*3+3), key = q=>q.map(v=>Math.round(v*2000)).join(), meet = new Map();
    const middle = f=>{ let c = [0,0,0]; for (let i=0;i<f.count;i++) c = add(c,p(f.first+i),1/f.count); return c; };
    for (const f of this.flats) for (let i=0;i<f.count;i++) {
      const a = p(f.first+i), b = p(f.first+(i+1)%f.count), id = [key(a),key(b)].sort().join('|');
      if (!meet.has(id)) meet.set(id,[]);
      meet.get(id).push({f,i,a,b,long:Math.hypot(...sub(a,b))});
    }
    // A notch splits an edge in two pieces that lie on one line; one of them stands for both.
    const along = (o,e) => { const d = sub(o.b,o.a); return [e.a,e.b].every(q=>Math.hypot(...cross(sub(q,o.a),d))/o.long<.004); };
    const edges = new Map();
    for (const list of meet.values()) for (const e of list) {
      if (e.long<.01 || !list.some(o=>o.f!==e.f && dot(o.f.n,e.f.n)<.86 && dot(e.f.n,sub(middle(o.f),e.a))<-1e-4)) continue;
      if (!edges.has(e.f)) edges.set(e.f,[]);
      edges.get(e.f).push(e);
    }
    return this.found = [...edges].map(([{first,count},list])=>({first,count,edges:list.sort((a,b)=>b.long-a.long).filter((e,i)=>!list.slice(0,i).some(o=>along(o,e))).slice(0,4).map(e=>e.i)}));
  }
  /**
   * A length of timber from `a` to `b` in one painted piece of `region`: four sides, bent once, and its ends. Side 0 faces
   * away from `up`. Sides that are not in `sides` go to the shape `rest`, if there is one. Every side shows as much of the
   * painting as it is wide and long, so the grain has the same size on a lath and on a post. `real` is the size in the
   * house, [w, h, length], of a bar that is stretched later. A long bar goes there and back along the painting.
   * With `worn` the edges between two `sides` are broken off like those of `hewn`: a bevel up to `worn` metres wide, which
   * changes its width `cuts` times in every segment.
   * What the house hides costs triangles for nothing. `hide` lists sides and ends ('a', 'b') that are left out, and `sharp`
   * the edges that stay whole: edge k lies between the sides k-1 and k. Neither changes the rest of the bar.
   */
  bar(a,b,up,w,h,{rand,region,tint=[1,1,1],bow=.012,ends=REGION.EDGE,slack=.12,segments=1,sides=[0,1,2,3],rest,real,worn=0,cuts=1,hide=[],sharp=[]}={}) {
    const along = sub(b,a), length = Math.hypot(...along), Z = unit(along), X = unit(cross(up,Z)), Y = cross(Z,X);
    const [wide,deep,long] = real || [w,h,length], pick = rand(), broad = Math.max(wide,deep)>TIMBER*1.15, high = broad ? BALK : TIMBER;
    const id = region || (broad ? REGION.BALK+Math.floor(pick*2) : REGION.TIMBER+Math.floor(pick*TIMBERS));
    const fold = long>LONG && segments%2===0, share = Math.min(1,long/LONG/(fold ? 2 : 1)), from = rand()*(1-share), rows = [];
    const upon = t => from+share*(fold ? 1-Math.abs(1-2*t) : t);
    for (let i=0;i<=segments;i++) {
      const t = i/segments, inner = i && i<segments, base = add(add(add(a,along,t),X,inner ? (rand()-.5)*2*bow : 0),Y,inner ? (rand()-.5)*2*bow : 0);
      rows.push([[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
        add(add(add(base,X,x*w/2*(1-slack*rand())),Y,y*h/2*(1-slack*rand())),Z,inner ? 0 : (rand()-.5)*Math.min(.04,w*.25,length*.1))));
    }
    const dirs = [scale(Y,-1),X,Y,scale(X,-1)];
    const breadth = k=>(k+4)%2 ? deep : wide, worked = k=>worn>0 && sides.includes(k%4) && sides.includes((k+3)%4), beveled = k=>worked(k) && !sharp.includes(k%4);
    // The bevel at corner k: places along the bar, and how far it reaches into the side before the corner and the one after,
    // as shares of their width. Most of it is narrow, and here and there a wider piece has broken off.
    const bevels = [0,1,2,3].map(k=>{
      const whole = [{t:0,in:[0,0]},...Array.from({length:segments},(_,i)=>({t:(i+1)/segments,in:[0,0]}))];
      if (!worked(k)) return whole;
      const list = [], wear = ()=>{ const v = worn*(rand()<.45 ? .75+.4*rand() : .42+.22*rand()), lean = .8+.4*rand(); return [v*lean/breadth(k+3),v*(2-lean)/breadth(k)]; };
      for (let i=0;i<segments;i++) for (let q=0;q<=cuts;q++) list.push({t:(i+(q ? (q+(rand()-.5)*.6)/(cuts+1) : 0))/segments, in:wear()});
      list.push({t:1,in:wear()});
      return beveled(k) ? list : whole;
    });
    const along3 = (k,t)=>{ const i = Math.min(segments-1,Math.floor(t*segments+1e-6)); return lerp3(rows[i][k%4],rows[i+1][k%4],t*segments-i); };
    const bent = (k,t,m)=>{ const list = bevels[k%4], i = Math.max(1,list.findIndex(q=>q.t>=t-1e-9)), [q,r] = [list[i-1],list[i]]; return lerp(q.in[m],r.in[m],(t-q.t)/(r.t-q.t)); };
    const thin = Math.min(wide,deep), seen = k=>sides.includes(k%4), reach = {side:Math.min(.05,.28*thin), bevel:.09, end:Math.min(.06,.32*thin)};
    const strip = k=>{ const part = Math.min(1,breadth(k)/high), top = (pick*7.3+k*.37)%1*(1-part); return [top+part,top]; };
    for (const k of rest ? [0,1,2,3] : sides) {
      const shape = sides.includes(k) ? this : rest, j = (k+1)%4, [low,top] = strip(k), shade = scale(tint,k===0 ? .78 : 1);
      // A point of this side: `t` along the bar and `s` across, from corner k to corner j.
      const mark = (t,s)=>({p:lerp3(along3(k,t),along3(j,t),s), uv:spot(id,upon(t),lerp(low,top,s))});
      if (!hide.includes(k)) for (let i=0;i<segments;i++) {
        const here = q=>q.t>i/segments-1e-6 && q.t<(i+1)/segments+1e-6;
        const spots = [...bevels[j].filter(here).map(q=>[q.t,1-q.in[0]]),...bevels[k].filter(here).reverse().map(q=>[q.t,q.in[1]])], ring = spots.map(q=>mark(...q));
        if (seen(k)) this.soften(this.position.length/3,spots.map(([t,s])=>[
          seen(k+3) && {foot:mark(t,bent(k,t,1)).p, reach:reach.side, half:beveled(k)}, seen(j) && {foot:mark(t,1-bent(j,t,0)).p, reach:reach.side, half:beveled(j)},
          ends && {foot:mark(0,s).p, reach:reach.end}, ends && {foot:mark(1,s).p, reach:reach.end}]));
        shape[ring.length>4 ? 'patch' : 'face'](ring.map(q=>q.p),dirs[k],ring.map(q=>q.uv),shade);
      }
      if (!worked(k)) continue;
      if (!beveled(k)) { for (let q=(cuts+1)*segments;q--;) rand(); continue; } // the draws for its tones, so that the rest stays as it is
      const n = (k+3)%4, out = unit(add(dirs[k],dirs[n]));
      const edge = bevels[k].map(q=>{ const e = along3(k,q.t); return [lerp3(e,along3(n,q.t),q.in[0]),lerp3(e,along3(j,q.t),q.in[1]),upon(q.t)]; });
      // The pieces share their corners, so that joints.js sees one face and its shade runs on from piece to piece.
      const first = this.position.length/3;
      this.soften(first,edge.flatMap(o=>[0,1].map(m=>[{foot:o[0], reach:reach.bevel, half:true},{foot:o[1], reach:reach.bevel, half:true},
        ends && {foot:edge[0][m], reach:reach.end}, ends && {foot:edge.at(-1)[m], reach:reach.end}])));
      edge.forEach((o,q)=>{
        const tone = q ? scale(tint,.92+.14*rand()) : tint, i = first+q*2;
        [low,lerp(low,top,.2)].forEach((v,m)=>this.vertex(o[m],out,spot(id,o[2],v),tone));
        if (!q) return;
        const e = edge[q-1], faces = dot(cross(sub(o[0],e[0]),sub(o[1],e[0])),out)>0;
        this.index.push(...(faces ? [i-2,i,i+1,i-2,i+1,i-1] : [i-2,i+1,i,i-2,i-1,i+1]));
      });
    }
    if (ends) for (const [t,n] of [[0,scale(Z,-1)],[1,Z]]) {
      if (hide.includes(t ? 'b' : 'a')) continue;
      const ring = [0,1,2,3].flatMap(k=>{ const q = bevels[k].at(t ? -1 : 0), e = along3(k,t); return beveled(k) ? [lerp3(e,along3(k+3,t),q.in[0]),lerp3(e,along3(k+1,t),q.in[1])] : [e]; });
      const [o,x,y] = [0,1,3].map(k=>along3(k,t)), X1 = sub(x,o), Y1 = sub(y,o);
      const foot = (p,k)=>{ const a = along3(k,t), d = sub(along3(k+1,t),a); return add(a,d,dot(sub(p,a),d)/dot(d,d)); };
      this.soften(this.position.length/3,ring.map(p=>[3,1,0,2].map(k=>seen(k) && {foot:foot(p,k), reach:reach.end})));
      this.face(ring,n,ring.map(p=>{ const d = sub(p,o); return spot(ends,.2+.2*clamp(dot(d,X1)/dot(X1,X1)),1-clamp(dot(d,Y1)/dot(Y1,Y1))); }),tint);
    }
  }
  /** An upright box. `faces` gives the region of [front +z, back, right, left, top, bottom]; null leaves one out. */
  box(x0,x1,y0,y1,z0,z1,faces,tint=[1,1,1]) {
    const q = (n,p,r)=>r && this.face(p,n,[spot(r,0,1),spot(r,1,1),spot(r,1,0),spot(r,0,0)],tint);
    const [f,b,r,l,t,u] = Array.isArray(faces) ? faces : [faces,faces,faces,faces,faces,null];
    q([0,0,1],[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],f);
    q([0,0,-1],[[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],b);
    q([1,0,0],[[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],r);
    q([-1,0,0],[[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],l);
    q([0,1,0],[[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],t);
    q([0,-1,0],[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],u);
  }
  /** A turned shape round the y axis: `profile` is a list of [radius, y], and the region wraps once round it. */
  lathe(c,profile,{sides=8,region=REGION.WHITE,tint=[1,1,1],turn=0,v}={}) {
    const span = profile.at(-1)[1]-profile[0][1] || 1;
    for (let i=0;i<profile.length-1;i++) {
      const [r0,y0] = profile[i], [r1,y1] = profile[i+1], l = Math.hypot(r1-r0,y1-y0) || 1;
      const p = (r,y,a)=>[c[0]+Math.cos(a)*r,c[1]+y,c[2]+Math.sin(a)*r], n = a=>[Math.cos(a)*(y1-y0)/l,(r0-r1)/l,Math.sin(a)*(y1-y0)/l];
      const t = v ? [v[i],v[i+1]] : [1-(y0-profile[0][1])/span,1-(y1-profile[0][1])/span];
      for (let k=0;k<sides;k++) {
        const a = turn+k/sides*Math.PI*2, b = turn+(k+1)/sides*Math.PI*2, ring = [[r0,y0,a],[r0,y0,b],[r1,y1,b],[r1,y1,a]];
        const uv = [[k,t[0]],[k+1,t[0]],[k+1,t[1]],[k,t[1]]].map(([u,w])=>spot(region,u/sides,w));
        const use = [0,1,2,3].filter(m=>!(m===1 && r0===0) && !(m===3 && r1===0));
        this.face(use.map(m=>p(...ring[m])),n((a+b)/2),use.map(m=>uv[m]),tint,use.map(m=>n(ring[m][2])));
      }
    }
  }
}

const layers = [LAYER.SOLID,LAYER.LEAF,LAYER.STRAW,LAYER.IRON,LAYER.GLOW,LAYER.DAY], bright = layer => layer===LAYER.GLOW || layer===LAYER.DAY; // these shine by themselves
/**
 * An element: up to six shapes, one per material. What can be seen only from inside the house goes to a second element,
 * `inside`, which is not placed before someone looks in.
 */
export class Element {
  solid = new Shape(); leaf = new Shape(); straw = new Shape(); iron = new Shape(); glow = new Shape(); day = new Shape();
  get inside() { return this.hidden ||= new Element(); }
  get triangles() { return layers.reduce((n,l)=>n+this[l].index.length,0)/3; }
}

/**
 * Collects stamped elements. Everything of one material shares one mesh. Parts of the building can still be
 * hidden one by one, because `show` rebuilds only the list of triangles to draw.
 */
export class Assembly {
  /** `stain` is what the colour of all wood is multiplied by, see stains.js, and `wooden(u,v)` says which points of the sheet are wood. */
  constructor({warp,shade,stain,wooden=isWood}={}) { this.wooden = wooden; this.warp = warp; this.shade = shade; this.stain = stain; this.parts = new Map(); this.rims = []; this.softs = []; this.kin = []; this.clan = 0; this.shapes = Object.fromEntries(layers.map(l=>[l,new Shape()])); }
  /**
   * Stamp `element` with its origin at `o` and its axes along X, Y and Z, whose lengths scale it.
   * `mould(p)` may bend a finished point and return a new one.
   */
  place(part,element,o,X=[1,0,0],Y=UP,Z=[0,0,1],tint=[1,1,1],mould) {
    const nx = scale(X,1/dot(X,X)), ny = scale(Y,1/dot(Y,Y)), nz = scale(Z,1/dot(Z,Z)), mirrored = dot(cross(X,Y),Z)<0;
    if (!this.parts.has(part)) this.parts.set(part,{on:true,lists:Object.fromEntries(layers.map(l=>[l,[]]))});
    const {lists} = this.parts.get(part);
    for (const layer of layers) {
      const from = element[layer], to = this.shapes[layer], first = to.position.length/3, {position:p,normal:n,color:c} = from;
      for (let i=0;i<p.length;i+=3) {
        let q = [0,1,2].map(k=>o[k]+X[k]*p[i]+Y[k]*p[i+1]+Z[k]*p[i+2]);
        if (mould) q = mould(q);
        const m = unit([0,1,2].map(k=>nx[k]*n[i]+ny[k]*n[i+1]+nz[k]*n[i+2]));
        const s = !bright(layer) && this.shade ? this.shade(q,part,element.even) : [1,1,1];
        if (this.warp) q = this.warp(q);
        to.position.push(...q); to.normal.push(...m);
        const w = this.stain && layer===LAYER.SOLID && !element.unstained && this.wooden(from.uv[i/3*2],from.uv[i/3*2+1]) ? this.stain : null;
        to.color.push(...[0,1,2].map(k=>w ? c[i+k]*tint[k]*s[k]*w[k] : c[i+k]*tint[k]*s[k]));
      }
      for (const v of from.uv) to.uv.push(v);
      if (layer===LAYER.SOLID) {
        for (let i=0;i<p.length;i+=3) this.kin.push(this.clan);
        // Distance in metres from each corner to the hard edges of its face. The shader wears those edges.
        const at = i=>to.position.slice((first+i)*3,(first+i)*3+3);
        for (let i=0;i<p.length/3;i++) this.rims.push(9,9,9,9);
        for (const f of from.hardEdges) f.edges.forEach((e,k)=>{
          const a = at(f.first+e), along = unit(sub(at(f.first+(e+1)%f.count),a));
          for (let i=0;i<f.count;i++) this.rims[(first+f.first+i)*4+k] = Math.hypot(...cross(sub(at(f.first+i),a),along));
        });
        // The edges of a beam are broken lines, so its corners bring their own distances, and how the shader has to round them.
        for (let i=0;i<p.length/3;i++) for (let k=0;k<4;k++) {
          const edge = from.soft.get(i)?.[k], v = edge && sub(edge.foot,p.slice(i*3,i*3+3));
          if (from.soft.has(i)) this.rims[(first+i)*4+k] = edge ? Math.hypot(...[0,1,2].map(m=>X[m]*v[0]+Y[m]*v[1]+Z[m]*v[2])) : 9;
          this.softs.push(edge ? Math.round(edge.reach*1270)*(edge.half ? -1 : 1) : 0);
        }
      }
      for (let i=0;i<from.index.length;i+=3) {
        const [a,b,d] = from.index.slice(i,i+3);
        lists[layer].push(first+a,first+(mirrored ? d : b),first+(mirrored ? b : d));
      }
    }
  }
  finish(materials) {
    const group = new THREE.Group();
    this.meshes = {};
    for (const layer of layers) {
      const s = this.shapes[layer];
      if (!s.position.length) continue;
      const geo = new THREE.BufferGeometry(), set = (id,list,n)=>geo.setAttribute(id,new THREE.Float32BufferAttribute(list,n));
      set('position',s.position,3); set('normal',s.normal,3); set('uv',s.uv,2); set('color',s.color,3);
      if (layer===LAYER.SOLID) { set('rim',this.rims,4); geo.setAttribute('soft',new THREE.Int8BufferAttribute(this.softs,4,true)); }
      const size = [...this.parts.values()].reduce((n,p)=>n+p.lists[layer].length,0);
      geo.setIndex(new THREE.BufferAttribute(new (s.position.length/3>65535 ? Uint32Array : Uint16Array)(size),1));
      const mesh = new THREE.Mesh(geo,materials[layer]);
      mesh.castShadow = mesh.receiveShadow = !bright(layer);
      this.meshes[layer] = mesh;
      group.add(mesh);
    }
    this.triangles = Object.values(this.meshes).reduce((n,m)=>n+m.geometry.index.count/3,0);
    this.sort();
    return group;
  }
  /** Set which parts are drawn: `visible(name)`. Returns true on a change. */
  show(visible) {
    let changed = false;
    for (const [name,part] of this.parts) { const on = visible(name); if (part.on!==on) { part.on = on; changed = true; } }
    if (changed) this.sort();
    return changed;
  }
  sort() {
    for (const [layer,{geometry}] of Object.entries(this.meshes)) {
      let n = 0;
      for (const {on,lists} of this.parts.values()) if (on) { geometry.index.array.set(lists[layer],n); n += lists[layer].length; }
      geometry.index.needsUpdate = true;
      geometry.setDrawRange(0,n);
    }
  }
  dispose() { for (const m of Object.values(this.meshes)) m.geometry.dispose(); }
}

const STRAW = 255; // straw is painted with its own shade, so it takes shade only from other parts
const baked = []; // the last maps and the houses they are for: a change of the ivy, which has no part in them, needs no new one
const same = (a,b) => ['position','index','kin','part'].every(k=>a[k].length===b[k].length && a[k].every((v,i)=>v===b[k][i])) && JSON.stringify(a.shapes)===JSON.stringify(b.shapes);
/** Bake a house from `pack` in a workshop.js. Returns {ready, cancel} as its `run` does. */
function bake(house,shop) {
  const known = baked.find(b=>same(b.house,house));
  if (known) return {ready:Promise.resolve(known.map), cancel() {}};
  const {ready,cancel} = shop.run(Array.from({length:shop.size},(_,turn)=>({kind:TASK.BAKE,house,turn,of:shop.size})));
  return {cancel, ready:ready.then(shares=>{
    if (!shares) return null;
    const [map,...rest] = shares;
    for (const s of rest) join(map.data,s.data);
    baked.unshift({house,map}); baked.length = Math.min(baked.length,2); // a shell and its inside
    return map;
  })};
}
/**
 * Darken every place where parts of a finished building meet. `list` has {assembly, at, yaw}, with the place of an assembly
 * that stands apart, such as a door. An assembly marked `mute` casts shade but gets none; it needs no meshes.
 * `jointed(kind)` lends a material that shows no shade until its `shade(map)` is called, see textures.js. `shop` is a workshop.js.
 * Returns {ready, open, dress, dispose}. Call `dress` once the assemblies have their meshes; the shade may come before or after
 * that, and `ready` is a promise for it. Call `open(true)` when parts are hidden.
 */
export function darkenJoints(list,jointed,shop) {
  const shapes = [], painted = [], meshes = [], materials = {};
  let from = 0, map, spots, gone = false, opened = 0;
  for (const {assembly,at,yaw=0,mute} of list) for (const layer of [LAYER.SOLID,LAYER.STRAW]) {
    const own = assembly.shapes[layer], c = Math.cos(yaw), s = Math.sin(yaw), corners = own.position.length/3;
    if (!corners) continue;
    const position = at ? own.position.map((_,i,p)=>{ const k = i%3, x = p[i-k], z = p[i-k+2]; return at[k]+(k===1 ? p[i] : k ? z*c-x*s : x*c+z*s); }) : own.position;
    if (!mute) painted.push({assembly,layer,from,corners});
    from += corners;
    shapes.push({position, mute, kin:layer===LAYER.SOLID ? assembly.kin : new Uint8Array(corners).fill(STRAW), index:[...assembly.parts.values()].flatMap(p=>p.lists[layer]),
      part:[...assembly.parts].flatMap(([name,p])=>Array(p.lists[layer].length/3).fill(name))});
  }
  const show = () => {
    for (const {mesh,from,corners} of meshes) mesh.geometry.setAttribute('jointSpot',new THREE.BufferAttribute(spots.slice(from*2,(from+corners)*2),2));
    for (const m of Object.values(materials)) m.shade(map);
  };
  const job = bake(pack(shapes),shop), ready = job.ready.then(baked=>{
    if (gone || !baked) return; // the house was taken away meanwhile
    map = new THREE.DataTexture(baked.data,baked.width,baked.height,THREE.RGFormat);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    spots = baked.spots;
    show();
  });
  const open = on => { opened = on ? 1 : 0; for (const m of Object.values(materials)) m.opened.value = opened; };
  return {ready, open,
    dress() {
      for (const {assembly,layer,from,corners} of painted) {
        const mesh = assembly.meshes[layer];
        mesh.material = materials[layer] ||= jointed(layer);
        mesh.geometry.setAttribute('jointSpot',new THREE.BufferAttribute(new Float32Array(corners*2),2)); // the first texel, which is open
        meshes.push({mesh,from,corners});
      }
      open(opened);
      if (map) show();
    },
    dispose() { gone = true; job.cancel(); map?.dispose(); for (const m of Object.values(materials)) m.free(); }};
}
