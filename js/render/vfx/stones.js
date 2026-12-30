import * as THREE from 'three';
import { PLANT } from '../enums.js';
import { mulberry32, vnoise } from '../../rng.js';
import { simplify } from '../simplify.js';

/** No corner of a stone of radius 1 is further from its middle. */
export const REACH = 1.35;

/**
 * A stone of radius 1. Tilted fracture planes are cut along each radial sample, and their normals blend only across the worn margins,
 * so the same `seed` gives the same stone however fine the mesh is: `detail` 0 has 20 triangles, 1 has 80, 4 has 500, and -1 only 8.
 * `large` stones have sharper edges and chips. One that lies on the ground can be `open` below, where nobody sees it.
 */
export function stoneGeometry(seed, detail, {large = detail >= 3, open = false} = {}) {
  const rand = mulberry32(seed);
  const round = large ? .79 : .92;
  const planes = [];
  function cut(x,y,z,d) {
    planes.push(new THREE.Vector3(x,y,z).normalize().divideScalar(d));
  }
  cut(rand()*.44-.22,1,rand()*.36-.18,.68+.23*rand());
  const sides = 5+Math.floor(rand()*3);
  for (let i=0;i<sides;i++) {
    const a = (i+rand()*.52)*Math.PI*2/sides;
    cut(Math.cos(a),rand()*.45-.15,Math.sin(a),.73+.25*rand());
    const pitch = .45+rand(), depth = .76+.32*rand();
    cut(Math.cos(a+.28),pitch,Math.sin(a+.28),large ? depth+.095 : depth);
  }
  // A chip is the intersection of three cuts. Only the innermost
  // limiting face of each wedge can bite into the exposed crest.
  const chips = [];
  if (large) for (let i=0;i<5;i++) {
    const a = (i+rand()*.72)*Math.PI*2/5;
    const axis = new THREE.Vector3(Math.cos(a),.58+.52*rand(),Math.sin(a)).normalize();
    const side = new THREE.Vector3(-Math.sin(a),0,Math.cos(a));
    const slope = new THREE.Vector3().crossVectors(axis,side);
    const reach = .75+.19*rand();
    chips.push([0,2.1,4.2].map(angle=>{
      const width = .45+.58*rand();
      return axis.clone().addScaledVector(side,width*Math.cos(angle))
        .addScaledVector(slope,.64*width*Math.sin(angle)).divideScalar(reach);
    }));
  }
  const geo = new THREE.BufferGeometry(), [position,index] = directions(detail,open), normal = position.clone();
  const dir = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i=0;i<position.count;i++) {
    dir.fromBufferAttribute(position,i);
    let limit = round;
    for (const plane of planes) limit = Math.max(limit,dir.dot(plane));
    const hull = limit;
    let fracture = null;
    for (const wedge of chips) {
      let face = wedge[0];
      for (let j=1;j<wedge.length;j++)
        if (dir.dot(wedge[j])<dir.dot(face)) face = wedge[j];
      if (dir.dot(face)>limit) {
        fracture = face;
        limit = dir.dot(face);
      }
    }
    n.copy(dir).multiplyScalar((large ? .025 : .085)+Math.max(0,round+.12-hull)*7);
    for (const plane of planes) {
      const weight = Math.max(0,1-(hull-dir.dot(plane))*(large ? 19 : 10));
      n.addScaledVector(plane,weight*weight);
    }
    if (fracture) {
      // Retain some of the original slope in deep notches. Blend the
      // supporting planes by the same amount as the radial displacement.
      const bite = .67;
      limit = hull+(limit-hull)*bite;
      n.normalize().multiplyScalar(1-bite).addScaledVector(fracture,bite);
    }
    const chip = vnoise(dir.x*6+dir.y*3,dir.z*6-dir.y*4,seed);
    dir.multiplyScalar((1+(chip-.5)*(large ? .046 : .08))/limit);
    n.normalize();
    position.setXYZ(i,dir.x,dir.y,dir.z);
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  geo.setAttribute('position',position);
  geo.setAttribute('normal',normal);
  geo.setIndex(index);
  return geo;
}

/** Points spread over a sphere, each only once, and the triangles between them. */
function directions(detail, open) {
  const {position} = (detail<0 ? new THREE.OctahedronGeometry(1) : new THREE.IcosahedronGeometry(1,detail)).attributes;
  const found = new Map(), points = [], index = [];
  for (let i=0;i<position.count;i+=3) {
    const corners = [i,i+1,i+2].map(k=>[position.getX(k),position.getY(k),position.getZ(k)]);
    if (open && corners[0][1]+corners[1][1]+corners[2][1]<(detail<0 ? -.5 : -1.8)) continue;
    for (const p of corners) {
      const key = p.map(v=>Math.round(v*1e4)).join();
      if (!found.has(key)) { found.set(key,points.length/3); points.push(...p); }
      index.push(found.get(key));
    }
  }
  return [new THREE.Float32BufferAttribute(points,3),index];
}

// How fine a stone is drawn for its radius on the screen, in pixels: [from so many on, triangles]. It gets coarser only a little later than
// finer, so that it does not flicker. Edges and corners stay while flat places lose their triangles, or else stones would grow round and
// shrink as the camera moves away.
const LADDER = [[50,300],[30,180],[14,70],[6,30],[2.5,14],[0,4]], SLACK = 1.08;

/** The place on the ladder for a stone of `pixels`; `was` is its place until now. */
export const stoneLevel = (pixels, was = -1) => LADDER.findIndex(([from],i)=>pixels*(i===was ? SLACK : 1)>=from);

const simpler = new Map(); // seed and size → meshes with fewer triangles, which are the same in every world
/** The geometry for each place on the ladder. A small stone has only 80 triangles at the most. */
export function stoneLevels({seed,large}) {
  const key = `${seed}/${large}`, counts = LADDER.map(([,triangles])=>triangles), detail = large ? 7 : 1;
  const full = stoneGeometry(seed,detail,{large,open:true}), most = full.index.count/3;
  if (!simpler.has(key)) {
    const {attributes:{position,normal},index} = stoneGeometry(seed,detail,{large}), targets = counts.filter(v=>v<most && v>4);
    // What lies in the ground counts for little.
    const meshes = simplify({position:position.array, normal:normal.array, index:index.array},targets,{matter:(x,y)=>y<-.35 ? .03 : 1});
    simpler.set(key,new Map(targets.map((v,i)=>[v,meshes[i]])));
  }
  return counts.map(triangles=>{
    if (triangles===4) return stoneGeometry(seed,-1,{large,open:true});
    const mesh = simpler.get(key).get(triangles);
    if (!mesh) return full;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(mesh.position,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(mesh.normal,3));
    geo.setIndex(mesh.index);
    return geo;
  });
}

/**
 * Stones that lie on the land, each as fine as its size on the screen asks for: one draw call for all that share a shape and a detail.
 * A stone is {x, y, z, w, reach, matrix, color, shape: {seed, large}}; nothing of it is further from its place than `reach`.
 * Other things that stay where they are can use it as well: `levels(shape)` gives their geometries from fine to coarse, and `level(pixels, was)` picks one.
 */
export function stoneField(parent, material, tinted, {levels:make = stoneLevels, level:pick = stoneLevel, name = 'Stones/Boulders', kind = PLANT.BOULDER, pink = false} = {}) {
  /** Meshes of `stones` in full detail, for whoever draws them into a map. */
  function whole(stones) {
    const kinds = new Map();
    for (const s of stones) { const geo = levels(s.shape)[0]; if (!kinds.has(geo)) kinds.set(geo,[]); kinds.get(geo).push(s); }
    return [...kinds].map(([geo,list])=>{
      const m = mesh(geo,list.length);
      list.forEach((s,i)=>put(m,i,s));
      return m;
    });
  }
  const sets = new Map(), shapes = new Map(), ball = new THREE.Sphere();
  function levels(shape) {
    const key = `${shape.seed}/${shape.large}`;
    if (!shapes.has(key)) shapes.set(key,make(shape));
    return shapes.get(key);
  }
  function mesh(geo,room) {
    const m = new THREE.InstancedMesh(geo,material,room);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tinted) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room*3),3).setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; // `show` leaves out each stone that is not in view
    m.receiveShadow = true;
    m.userData.kind = kind;
    if (pink) m.userData.pink = true;
    m.name = name;
    return m;
  }
  const put = (m,i,s) => { m.instanceMatrix.array.set(s.matrix,i*16); if (tinted) m.instanceColor.array.set(s.color,i*3); };
  function leave(s) {
    s.set.stones.delete(s);
    s.set.touched = true;
    s.set = null;
  }
  function join(s,geo) {
    if (!sets.has(geo)) sets.set(geo,{stones:new Set(),touched:false,mesh:null});
    s.set = sets.get(geo);
    s.set.stones.add(s);
    s.set.touched = true;
  }
  let shown = new Set();
  return {
    /** Draws those of `stones`, a Set, that are in view. `scale` is how many pixels a metre has at a distance of one metre. */
    show(stones, camera, frustum, scale) {
      const {x,y,z} = camera.position;
      if (stones!==shown) for (const s of shown) if (s.set && !stones.has(s)) leave(s);
      shown = stones;
      for (const s of stones) {
        ball.center.copy(s);
        ball.radius = s.reach;
        if (!frustum.intersectsSphere(ball)) { if (s.set) leave(s); continue; }
        const level = pick(scale*s.w/Math.hypot(s.x-x,s.y-y,s.z-z),s.level);
        if (s.set && level===s.level) continue;
        s.level = level;
        const geo = levels(s.shape)[level]; // a coarse shape has the same one at several levels
        if (s.set && s.set===sets.get(geo)) continue;
        if (s.set) leave(s);
        join(s,geo);
      }
      for (const [geo,set] of sets) if (set.touched) {
        const {size} = set.stones;
        if (size>(set.mesh?.instanceMatrix.count ?? 0)) {
          set.mesh?.removeFromParent();
          set.mesh?.dispose();
          parent.add(set.mesh = mesh(geo,Math.ceil(size*1.5)));
        }
        const m = set.mesh;
        m.count = size;
        m.visible = size>0;
        let i = 0;
        for (const s of set.stones) put(m,i++,s);
        for (const a of [m.instanceMatrix,m.instanceColor]) if (a) {
          a.clearUpdateRanges();
          a.addUpdateRange(0,size*a.itemSize);
          a.needsUpdate = true;
        }
        set.touched = false;
      }
    },
    /** Calls `draw` with meshes of `stones` in full detail. They are gone afterwards. */
    cast(stones, draw) {
      const meshes = whole(stones);
      draw(meshes);
      for (const m of meshes) m.dispose();
    },
    dispose() {
      for (const {mesh:m} of sets.values()) { m?.removeFromParent(); m?.dispose(); }
      for (const geo of [...shapes.values()].flat()) geo.dispose();
    },
  };
}
