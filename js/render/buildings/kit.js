import * as THREE from 'three';
import { at as spot } from './atlas.js';

// The modelling kit. A Shape is a small piece of geometry whose texture comes from the shared atlas.
// Elements are made of shapes once (elements.js). An Assembly stamps them into the meshes of one building.

export const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add = (a,b,s=1) => [a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0]/l,a[1]/l,a[2]/l]; };
export const lerp = (a,b,t) => a+(b-a)*t;
export const scale = (c,k) => [c[0]*k,c[1]*k,c[2]*k];
export const tone = (hex,k=1) => { const c = new THREE.Color(hex); return [c.r*k,c.g*k,c.b*k]; };
export const UP = [0,1,0];

export class Shape {
  position = []; normal = []; uv = []; color = []; index = [];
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
    if (dot(flat,n)<0) ring.reverse();
    for (let i=2;i<ring.length;i++) this.index.push(ring[0],ring[i-1],ring[i]);
  }
  /** A length of timber from `a` to `b` in one painted piece of `region`: four sides, bent once, and its ends. */
  bar(a,b,up,w,h,{rand,region='timber'+Math.floor(rand()*8),tint=[1,1,1],bow=.012,ends='edge',slack=.12,segments=1,sides=[0,1,2,3],reach=1.9}={}) {
    const along = sub(b,a), length = Math.hypot(...along), Z = unit(along), X = unit(cross(up,Z)), Y = cross(Z,X);
    const share = Math.min(1,length/reach), from = rand()*(1-share), rows = [];
    for (let i=0;i<=segments;i++) {
      const t = i/segments, inner = i && i<segments, base = add(add(add(a,along,t),X,inner ? (rand()-.5)*2*bow : 0),Y,inner ? (rand()-.5)*2*bow : 0);
      rows.push([[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
        add(add(add(base,X,x*w/2*(1-slack*rand())),Y,y*h/2*(1-slack*rand())),Z,inner ? 0 : (rand()-.5)*Math.min(.04,w*.25,length*.1))));
    }
    const dirs = [scale(Y,-1),X,Y,scale(X,-1)];
    for (const k of sides) for (let i=0;i<segments;i++) {
      const j = (k+1)%4, u = from+share*i/segments, v = from+share*(i+1)/segments;
      this.face([rows[i][k],rows[i][j],rows[i+1][j],rows[i+1][k]],dirs[k],[spot(region,u,1),spot(region,u,0),spot(region,v,0),spot(region,v,1)],scale(tint,k===0 ? .78 : 1));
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

/** An element: up to three shapes, one per material. */
export class Element {
  solid = new Shape(); leaf = new Shape(); glow = new Shape();
  get triangles() { return (this.solid.index.length+this.leaf.index.length+this.glow.index.length)/3; }
}

const layers = ['solid','leaf','glow'];
/**
 * Collects stamped elements. Everything of one material shares one mesh. Parts of the building can still be
 * hidden one by one, because `show` rebuilds only the list of triangles to draw.
 */
export class Assembly {
  constructor({warp,shade}={}) { this.warp = warp; this.shade = shade; this.parts = new Map(); this.shapes = Object.fromEntries(layers.map(l=>[l,new Shape()])); }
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
        const s = layer!=='glow' && this.shade ? this.shade(q,part) : [1,1,1];
        if (this.warp) q = this.warp(q);
        to.position.push(...q); to.normal.push(...m);
        to.color.push(c[i]*tint[0]*s[0],c[i+1]*tint[1]*s[1],c[i+2]*tint[2]*s[2]);
      }
      for (const v of from.uv) to.uv.push(v);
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
      const size = [...this.parts.values()].reduce((n,p)=>n+p.lists[layer].length,0);
      geo.setIndex(new THREE.BufferAttribute(new (s.position.length/3>65535 ? Uint32Array : Uint16Array)(size),1));
      const mesh = new THREE.Mesh(geo,materials[layer]);
      mesh.castShadow = mesh.receiveShadow = layer!=='glow';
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
