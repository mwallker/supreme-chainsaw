import * as THREE from 'three';
import { at as spot, BALK, LONG, TIMBER, TIMBERS } from './atlas.js';
import { bakeJoints } from './joints.js';
import { clamp } from './brush.js';

// The modelling kit. A Shape is a small piece of geometry whose texture comes from the shared atlas.
// Elements are made of shapes once (elements.js). An Assembly stamps them into the meshes of one building.

export const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add = (a,b,s=1) => [a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0]/l,a[1]/l,a[2]/l]; };
export const lerp = (a,b,t) => a+(b-a)*t;
const lerp3 = (a,b,t) => a.map((v,k)=>lerp(v,b[k],t));
export const scale = (c,k) => [c[0]*k,c[1]*k,c[2]*k];
export const tone = (hex,k=1) => { const c = new THREE.Color(hex); return [c.r*k,c.g*k,c.b*k]; };
export const UP = [0,1,0];

export class Shape {
  position = []; normal = []; uv = []; color = []; index = [];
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
    const sides = order.map(([axis,sign],i)=>({axis,sign,on:faces[i],id:'stone'+Math.floor(rand()*8),turn:rand()<.5}));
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
   * The edges between two `sides` have about `chips` notches a metre, cut into the wood: a splinter has come off and left a
   * shallow scoop.
   */
  bar(a,b,up,w,h,{rand,region,tint=[1,1,1],bow=.012,ends='edge',slack=.12,segments=1,sides=[0,1,2,3],rest,real,chips=0}={}) {
    const along = sub(b,a), length = Math.hypot(...along), Z = unit(along), X = unit(cross(up,Z)), Y = cross(Z,X);
    const [wide,deep,long] = real || [w,h,length], pick = rand(), broad = Math.max(wide,deep)>TIMBER*1.15, high = broad ? BALK : TIMBER;
    const id = region || (broad ? 'balk'+Math.floor(pick*2) : 'timber'+Math.floor(pick*TIMBERS));
    const fold = long>LONG && segments%2===0, share = Math.min(1,long/LONG/(fold ? 2 : 1)), from = rand()*(1-share), rows = [];
    const upon = t => from+share*(fold ? 1-Math.abs(1-2*t) : t);
    for (let i=0;i<=segments;i++) {
      const t = i/segments, inner = i && i<segments, base = add(add(add(a,along,t),X,inner ? (rand()-.5)*2*bow : 0),Y,inner ? (rand()-.5)*2*bow : 0);
      rows.push([[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
        add(add(add(base,X,x*w/2*(1-slack*rand())),Y,y*h/2*(1-slack*rand())),Z,inner ? 0 : (rand()-.5)*Math.min(.04,w*.25,length*.1))));
    }
    const dirs = [scale(Y,-1),X,Y,scale(X,-1)];
    // Notches of the edge at corner k, by segment: from `a` to `b` along it. `floor` has the steps between, and how far into the side
    // before the edge and the one after it. Lengths are shares of the segment and of the width of the side.
    const span = long/segments, breadth = k=>(k+4)%2 ? deep : wide, notches = [0,1,2,3].map(k0=>Array.from({length:segments},()=>{
      if (!sides.includes(k0) || !sides.includes((k0+3)%4) || Math.min(wide,deep)<.07) return [];
      const count = Math.min(3,Math.floor(chips*span+rand()));
      return Array.from({length:count},(_,q)=>{
        const size = Math.min(.28,span*.5/count)*(.5+.5*rand()), room = 1/count, at = room*(q+.12+.76*rand()), half = Math.min(size/span,room*.8)/2, a = clamp(at-half,room*q+.03,1), b = clamp(at+half,0,room*(q+1)-.03);
        // A shallow scoop: deepest nearer to one end, and running out flat to the other.
        const bite = Math.min(.045,Math.min(wide,deep)*.24)*(.45+.55*rand()), lean = .6+.4*rand(), turn = rand()<.5, [from,to] = turn ? [a,b] : [b,a];
        const floor = [[.1+.08*rand(),.6+.2*rand()],[.3+.12*rand(),1],[.62+.14*rand(),.4+.2*rand()]].filter((_,i)=>i || chips>.4).map(([t,k],i)=>({t:lerp(from,to,t), light:[1.02,1.32,1.42].at(i-(chips>.4 ? 3 : 2)), in:[bite*lean*k/breadth(k0+3),bite*(1.6-lean)*k/breadth(k0)]}));
        return {a, b, floor:turn ? floor : floor.reverse()};
      }).filter(c=>c.b-c.a>.01);
    }));
    for (const k of rest ? [0,1,2,3] : sides) for (let i=0;i<segments;i++) {
      const shape = sides.includes(k) ? this : rest, j = (k+1)%4;
      const part = Math.min(1,breadth(k)/high), top = (pick*7.3+k*.37)%1*(1-part), low = top+part;
      // A point of this side: `t` along the segment and `s` across, from corner k to corner j.
      const mark = (t,s)=>({p:lerp3(lerp3(rows[i][k],rows[i+1][k],t),lerp3(rows[i][j],rows[i+1][j],t),s), uv:spot(id,upon((i+t)/segments),lerp(low,top,s))});
      const far = notches[j][i].flatMap(c=>[mark(c.a,1),...c.floor.map(q=>mark(q.t,1-q.in[0])),mark(c.b,1)]), near = notches[k][i].flatMap(c=>[mark(c.a,0),...c.floor.map(q=>mark(q.t,q.in[1])),mark(c.b,0)]);
      const ring = [mark(0,0),mark(0,1),...far,mark(1,1),mark(1,0),...near.reverse()], shade = scale(tint,k===0 ? .78 : 1);
      if (ring.length===4) shape.face(ring.map(q=>q.p),dirs[k],ring.map(q=>q.uv),shade); else shape.patch(ring.map(q=>q.p),dirs[k],ring.map(q=>q.uv),shade);
      // The broken wood of each notch at corner k: a line across it at every step, from the side before to this one.
      const n = (k+3)%4;
      for (const c of notches[k][i]) {
        const lines = [{t:c.a,in:[0,0],light:1.16},...c.floor,{t:c.b,in:[0,0],light:1.16}].map(({t,in:[before,after],light})=>{
          const edge = lerp3(rows[i][k],rows[i+1][k],t), u = upon((i+t)/segments);
          return {light, p:[lerp3(edge,lerp3(rows[i][n],rows[i+1][n],t),before),lerp3(edge,lerp3(rows[i][j],rows[i+1][j],t),after)], uv:[spot(id,u,low),spot(id,u,lerp(low,top,.25))]};
        });
        // Its light turns gradually from one step to the next, so the scoop looks worn and not cut.
        const out = unit(add(dirs[k],dirs[n])), slopes = lines.slice(1).map((f,q)=>{
          const e = lines[q], s = unit(cross(sub(add(f.p[0],f.p[1]),add(e.p[0],e.p[1])),q ? sub(e.p[1],e.p[0]) : sub(f.p[1],f.p[0]))); return dot(s,out)<0 ? scale(s,-1) : s; });
        lines.forEach((l,q)=>{ l.n = unit(add(slopes[Math.max(0,q-1)],slopes[Math.min(q,slopes.length-1)])); l.c = scale(tint,l.light); });
        for (let q=1;q<lines.length;q++) {
          const [e,f] = [lines[q-1],lines[q]], ring = [[e,0],[f,0],[f,1],[e,1]].filter(([l,m])=>!m || l!==lines[0] && l!==lines.at(-1));
          this.face(ring.map(([l,m])=>l.p[m]),out,ring.map(([l,m])=>l.uv[m]),ring.map(([l])=>l.c),ring.map(([l])=>l.n));
        }
      }
    }
    if (ends) for (const [row,n] of [[rows[0],scale(Z,-1)],[rows[segments],Z]])
      this.face(row,n,[spot(ends,.2,1),spot(ends,.4,1),spot(ends,.4,0),spot(ends,.2,0)],tint);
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
  lathe(c,profile,{sides=8,region='white',tint=[1,1,1],turn=0,v}={}) {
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

const layers = ['solid','leaf','straw','glow','day'], bright = layer => layer==='glow' || layer==='day'; // these shine by themselves
/**
 * An element: up to five shapes, one per material. What can be seen only from inside the house goes to a second element,
 * `inside`, which is not placed before someone looks in.
 */
export class Element {
  solid = new Shape(); leaf = new Shape(); straw = new Shape(); glow = new Shape(); day = new Shape();
  get inside() { return this.hidden ||= new Element(); }
  get triangles() { return layers.reduce((n,l)=>n+this[l].index.length,0)/3; }
}

/**
 * Collects stamped elements. Everything of one material shares one mesh. Parts of the building can still be
 * hidden one by one, because `show` rebuilds only the list of triangles to draw.
 */
export class Assembly {
  constructor({warp,shade}={}) { this.warp = warp; this.shade = shade; this.parts = new Map(); this.rims = []; this.kin = []; this.clan = 0; this.shapes = Object.fromEntries(layers.map(l=>[l,new Shape()])); }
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
        to.color.push(c[i]*tint[0]*s[0],c[i+1]*tint[1]*s[1],c[i+2]*tint[2]*s[2]);
      }
      for (const v of from.uv) to.uv.push(v);
      if (layer==='solid') {
        for (let i=0;i<p.length;i+=3) this.kin.push(this.clan);
        // Distance in metres from each corner to the hard edges of its face. The shader wears those edges.
        const at = i=>to.position.slice((first+i)*3,(first+i)*3+3);
        for (let i=0;i<p.length/3;i++) this.rims.push(9,9,9,9);
        for (const f of from.hardEdges) f.edges.forEach((e,k)=>{
          const a = at(f.first+e), along = unit(sub(at(f.first+(e+1)%f.count),a));
          for (let i=0;i<f.count;i++) this.rims[(first+f.first+i)*4+k] = Math.hypot(...cross(sub(at(f.first+i),a),along));
        });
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
      if (layer==='solid') set('rim',this.rims,4);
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
/**
 * Darken every place where parts of a finished building meet. `list` has {assembly, at, yaw}, with the place of an assembly
 * that stands apart, such as a door. An assembly marked `mute` casts shade but gets none; it needs no meshes.
 * `jointed(kind,map,opened)` makes a material. Set `opened.value` to 1 when parts are hidden.
 */
export function darkenJoints(list,jointed) {
  const shapes = [], meshes = [];
  for (const {assembly,at,yaw=0,mute} of list) for (const layer of ['solid','straw']) {
    const mesh = assembly.meshes?.[layer], own = assembly.shapes[layer], c = Math.cos(yaw), s = Math.sin(yaw);
    if (!mesh && !(mute && own.position.length)) continue;
    const position = at ? own.position.map((_,i,p)=>{ const k = i%3, x = p[i-k], z = p[i-k+2]; return at[k]+(k===1 ? p[i] : k ? z*c-x*s : x*c+z*s); }) : own.position;
    if (!mute) meshes.push({mesh,layer,shape:shapes.length});
    shapes.push({position, mute, kin:layer==='solid' ? assembly.kin : Array(position.length/3).fill(STRAW), index:[...assembly.parts.values()].flatMap(p=>p.lists[layer]),
      part:[...assembly.parts].flatMap(([name,p])=>Array(p.lists[layer].length/3).fill(name))});
  }
  const {spots,data,width,height} = bakeJoints(shapes), opened = {value:0}, map = new THREE.DataTexture(data,width,height,THREE.RGFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const materials = Object.fromEntries([...new Set(meshes.map(m=>m.layer))].map(kind=>[kind,jointed(kind,map,opened)]));
  meshes.forEach(({mesh,layer,shape})=>{ mesh.geometry.setAttribute('jointSpot',new THREE.BufferAttribute(spots[shape].slice(),2)); mesh.material = materials[layer]; });
  return {opened, dispose() { map.dispose(); for (const m of Object.values(materials)) m.dispose(); }};
}
