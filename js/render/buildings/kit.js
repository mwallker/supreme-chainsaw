import * as THREE from 'three';

// A small modelling kit. Every primitive writes into a Batch, so a whole building
// ends up as a handful of meshes, one per material.

export const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add = (a,b,s=1) => [a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0]/l,a[1]/l,a[2]/l]; };
export const lerp = (a,b,t) => a+(b-a)*t;
export const tone = (hex,k=1) => { const c = new THREE.Color(hex); return [c.r*k,c.g*k,c.b*k]; };
export const scale = (c,k) => [c[0]*k,c[1]*k,c[2]*k];

export class Batch {
  position = []; normal = []; uv = []; color = []; index = [];
  /** warp(p) bends finished points; shade(p,n) tints them, e.g. darker near the ground. */
  constructor(warp,shade) { this.warp = warp; this.shade = shade; }
  vertex(p,n,u,v,c) {
    if (this.warp) p = this.warp(p);
    const s = this.shade ? this.shade(p,n) : null;
    this.position.push(p[0],p[1],p[2]);
    this.normal.push(n[0],n[1],n[2]);
    this.uv.push(u,v);
    this.color.push(s ? c[0]*s[0] : c[0],s ? c[1]*s[1] : c[1],s ? c[2]*s[2] : c[2]);
    return this.position.length/3-1;
  }
  /** Corners in ring order. The winding follows `n`, so callers need not care about handedness. */
  quad(p,n,uv,c,normals) {
    const flat = cross(sub(p[1],p[0]),sub(p[2],p[0]));
    const alt = cross(sub(p[2],p[0]),sub(p[3],p[0]));
    const flip = dot(add(flat,alt),n)<0;
    const at = p.map((q,i)=>this.vertex(q,normals ? normals[i] : n,uv[i][0],uv[i][1],Array.isArray(c[0]) ? c[i] : c));
    if (flip) this.index.push(at[0],at[2],at[1],at[0],at[3],at[2]);
    else this.index.push(at[0],at[1],at[2],at[0],at[2],at[3]);
  }
  triangle(p,n,uv,c) {
    const flip = dot(cross(sub(p[1],p[0]),sub(p[2],p[0])),n)<0;
    const at = p.map((q,i)=>this.vertex(q,n,uv[i][0],uv[i][1],Array.isArray(c[0]) ? c[i] : c));
    this.index.push(at[0],at[flip ? 2 : 1],at[flip ? 1 : 2]);
  }
  mesh(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.position,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(this.normal,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.color,3));
    geo.setIndex(this.index);
    const mesh = new THREE.Mesh(geo,material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/**
 * A hewn length of timber or stone from `a` to `b`: a rectangle with worn corners, swept along
 * its axis. `up` orients the height. The texture runs lengthwise, like wood grain.
 * No two corners are worn alike: `rough` moves each corner in by up to that share of the thickness.
 * `lip` tints the two ends, where fresh wood or stone shows.
 */
export function beam(batch,a,b,up,w,h,{rand,tile=1,tint=[1,1,1],edge=1.16,end=1.05,bevel=.02,smooth=.25,steps=1,wobble=0,taper=1,rough=0,lip:ends}) {
  const along = sub(b,a), length = Math.hypot(...along), Z = unit(along);
  const X = unit(cross(up,Z)), Y = cross(Z,X);
  bevel = Math.min(bevel,w*.45,h*.45,length*.45);
  const cut = bevel*(.7+.6*rand());
  const at = [0,cut/length];
  for (let i=1;i<steps;i++) at.push(i/steps);
  at.push(1-cut/length,1);
  const last = at.length-1;
  const worn = [0,1,2,3].map(()=>.45+1.1*rand());
  const least = Math.min(w,h)*rough, chip = [0,1].map(()=>[0,1,2,3].map(()=>[rand()*least,rand()*least]));
  const rings = at.map((t,i)=>{
    const cap = i===0 || i===last, k = lerp(1,taper,t);
    const hw = w/2*k-(cap ? bevel*.8 : 0), hh = h/2*k-(cap ? bevel*.8 : 0), c = cap ? bevel*.5 : bevel;
    const ox = i>1 && i<last-1 ? (rand()-.5)*wobble : 0, oy = i>1 && i<last-1 ? (rand()-.5)*wobble : 0;
    const base = add(add(add(a,along,t),X,ox),Y,oy);
    // Two points per corner, in the order of the sides below.
    return [[1,1,0],[-1,1,1],[-1,1,1],[-1,-1,2],[-1,-1,2],[1,-1,3],[1,-1,3],[1,1,0]].map(([sx,sy,q],m)=>{
      const cut = c*Math.min(worn[q],1.5), dx = lerp(chip[0][q][0],chip[1][q][0],t), dy = lerp(chip[0][q][1],chip[1][q][1],t);
      const flat = m===0 || m===1 || m===4 || m===5; // on the top or bottom face, else on a side
      return add(add(base,X,sx*(hw-dx-(flat ? cut : 0))),Y,sy*(hh-dy-(flat ? 0 : cut)));
    });
  });
  // Even sides are the broad faces, odd ones the worn corners.
  const dirs = [[0,1],[-.7071,.7071],[-1,0],[-.7071,-.7071],[0,-1],[.7071,-.7071],[1,0],[.7071,.7071]];
  const flat = dirs.map(([x,y])=>add([X[0]*x,X[1]*x,X[2]*x],Y,y));
  const u0 = rand(), v0 = rand();
  const widths = [w,bevel*1.4,h,bevel*1.4,w,bevel*1.4,h,bevel*1.4];
  let u = u0;
  for (let k=0;k<8;k++) {
    const j = (k+1)%8, n = flat[k], u1 = u+widths[k]/tile;
    const c = scale(tint,k%2 ? lerp(1,edge,rand()) : 1);
    const nk = smooth ? unit(add(n,flat[(k+7)%8],smooth)) : n, nj = smooth ? unit(add(n,flat[j],smooth)) : n;
    for (let i=0;i<last;i++) {
      const v = v0+at[i]*length/tile, vv = v0+at[i+1]*length/tile;
      const cap = i===0 ? scale(Z,-.8) : i===last-1 ? scale(Z,.8) : null;
      const tilt = m => cap ? unit(add(m,cap)) : m;
      batch.quad([rings[i][k],rings[i][j],rings[i+1][j],rings[i+1][k]],n,[[u,v],[u1,v],[u1,vv],[u,vv]],
        cap ? (ends || scale(tint,lerp(1,edge,.5))) : c,[tilt(nk),tilt(nj),tilt(nj),tilt(nk)]);
    }
    u = u1;
  }
  for (const [ring,n] of [[rings[0],scale(Z,-1)],[rings[last],Z]]) {
    const c = ends || scale(tint,end), uv = p => [u0+dot(sub(p,a),X)/tile,v0+dot(sub(p,a),Y)/tile*.4];
    batch.quad([ring[0],ring[1],ring[2],ring[7]],n,[ring[0],ring[1],ring[2],ring[7]].map(uv),c);
    batch.quad([ring[7],ring[2],ring[3],ring[6]],n,[ring[7],ring[2],ring[3],ring[6]].map(uv),c);
    batch.quad([ring[6],ring[3],ring[4],ring[5]],n,[ring[6],ring[3],ring[4],ring[5]].map(uv),c);
  }
}

/** A roughly squared stone centred on `c`, `w` along X, `h` up and `d` deep along Z. */
export function stone(batch,c,yaw,w,h,d,{rand,tint,bevel=.035,tile=1.5}) {
  const dx = [Math.cos(yaw),0,-Math.sin(yaw)], roll = (rand()-.5)*.05;
  const axis = unit([dx[0],roll,dx[2]]);
  beam(batch,add(c,axis,-w/2),add(c,axis,w/2),[0,1,0],d,h,
    {rand,tint,tile,bevel:bevel*(.6+.6*rand()),smooth:.4,edge:1.16,end:1,taper:.92+.16*rand(),rough:.13});
}

/** A turned shape around a vertical axis: `profile` is a list of [radius, y]. */
export function lathe(batch,c,profile,{sides=12,tint,tile=1,seam=0,lean=[0,0]}) {
  for (let k=0;k<sides;k++) {
    const a = k/sides*Math.PI*2, b = (k+1)/sides*Math.PI*2;
    const plank = seam && k%2 ? scale(tint,1-seam) : tint;
    for (let i=0;i<profile.length-1;i++) {
      const [r0,y0] = profile[i], [r1,y1] = profile[i+1], slope = [y1-y0,r0-r1];
      const l = Math.hypot(...slope) || 1;
      const p = (r,y,t)=>[c[0]+Math.cos(t)*r+lean[0]*y,c[1]+y,c[2]+Math.sin(t)*r+lean[1]*y];
      const n = t => [Math.cos(t)*slope[0]/l,slope[1]/l,Math.sin(t)*slope[0]/l];
      const rm = Math.max(r0,r1), u = k/sides*Math.PI*2*rm/tile, uu = (k+1)/sides*Math.PI*2*rm/tile;
      const v = (y0+r0)/tile, vv = (y1+r1)/tile;
      batch.quad([p(r0,y0,a),p(r0,y0,b),p(r1,y1,b),p(r1,y1,a)],n((a+b)/2),[[u,v],[uu,v],[uu,vv],[u,vv]],plank,
        [n(a),n(b),n(b),n(a)]);
    }
  }
}

/**
 * A flattened handful of straw from `a` down to `b`, lying on a roof. It is dark where the course above
 * covers it and pale towards its broken tip, so each course carries one soft band of shadow.
 */
export function wisp(batch,a,b,side,up,w,h,tint,tile=1) {
  const l = Math.hypot(...sub(b,a))/tile, u = w/tile, u0 = (a[0]*3.1+a[2]*5.3)%1, tip = .5;
  const row = (p,k) => [add(p,side,-w/2*k),add(p,up,h),add(p,side,w/2*k)];
  // The tip is torn at a slant.
  const slant = (((a[0]+a[2])*37.7)%1-.5)*w*.55;
  const [al,at,ar] = row(a,1), [bl,bt,br] = row(b,tip).map((p,i)=>add(p,unit(sub(b,a)),slant*(i-1)));
  const pale = scale(tint,1.1), deep = scale(tint,.5), flank = scale(tint,1.02);
  const left = unit(add(up,side,-.32)), right = unit(add(up,side,.32));
  batch.quad([al,at,bt,bl],left,[[u0,0],[u0+u/2,0],[u0+u/2,l],[u0,l]],[deep,deep,pale,flank],[left,up,up,left]);
  batch.quad([at,ar,br,bt],right,[[u0+u/2,0],[u0+u,0],[u0+u,l],[u0+u/2,l]],[deep,deep,flank,pale],[up,right,right,up]);
  batch.triangle([bl,bt,br],unit(sub(b,a)),[[u0,0],[u0+u/2,.05],[u0+u,0]],scale(tint,.6));
}

/** A flat card for leaves. Its normal is given apart from its plane, so foliage shades softly. */
export function card(batch,c,X,Y,normal,uv,tint) {
  const [u0,v0,u1,v1] = uv;
  const p = (x,y)=>add(add(c,X,x),Y,y);
  batch.quad([p(-1,-1),p(1,-1),p(1,1),p(-1,1)],cross(X,Y),[[u0,v0],[u1,v0],[u1,v1],[u0,v1]],tint,[normal,normal,normal,normal]);
}
