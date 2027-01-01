import * as THREE from 'three';
import { ROAD_MATERIAL, ROAD_SHAPE } from '../enums.js';
import { hx, hz } from '../../gameplay/hex.js';
import { stage } from './biome-profiles.js';

export const roadCenter = new THREE.Vector2(hx(stage.x,stage.y),hz(stage.x,stage.y));
export const roadSpan = 16;
const initialPath = [[-6,1],[-3,1.4],[0,0],[3,-1.4],[6,-1]];

// Local XZ coordinates in metres. The same arc-length parameterization
// drives the editor, the dirt wheel tracks and the rows of paving.
export function route({shape,angle,radius,points}) {
  if (shape===ROAD_SHAPE.RING) {
    return new THREE.EllipseCurve(0,0,radius,radius);
  }
  if (shape===ROAD_SHAPE.STRAIGHT) {
    const v = new THREE.Vector2(12,0).rotateAround(new THREE.Vector2(),angle*Math.PI/180);
    return new THREE.LineCurve(v.clone().negate(),v);
  }
  return new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,z,0)));
}

export function paintRoute(ctx, road, rand, paint) {
  const {shape,width,material} = road;
  // Straight strips are rotated when sampled so they can tile indefinitely.
  const curves = shape===ROAD_SHAPE.CROSS ? [0,90].map(angle=>route({shape:ROAD_SHAPE.STRAIGHT,angle}))
    : [route({...road,angle:0})];
  const lines = new Path2D();
  for (const curve of curves) {
    const length = curve.getLength();
    const count = Math.ceil(length*10);
    const line = new Path2D();
    for (let i=0;i<=count;i++) {
      const p = curve.getPointAt(i/count);
      line.lineTo(p.x,p.y);
    }
    if (shape===ROAD_SHAPE.RING) line.closePath();
    ctx.lineJoin = 'round';
    if (material===ROAD_MATERIAL.DIRT) {
      lines.addPath(line);
      if (curve!==curves.at(-1)) continue;
      ctx.lineCap = 'round';
      // Blue masks the soil, green carries wheel wear and red is height.
      for (let i=0;i<=32;i++) {
        const f = 1-i/33;
        const rut = Math.exp(-(((f-.48)*9)**2));
        ctx.lineWidth = width*f;
        ctx.strokeStyle = `rgb(${Math.round(115-58*rut)},${Math.round(168+23*rut-35*f)},${Math.round(255*Math.min(1,i/10))})`;
        ctx.stroke(lines);
      }
      continue;
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = 'rgb(0,73,255)';
    ctx.stroke(line);
    const rows = Math.max(3,Math.round(width/.34));
    // Measure each course independently. The outside of a bend needs more
    // stones than its inside. Follow the offset arcs between joints, too.
    const samples = curve.getSpacedPoints(count);
    const normals = samples.map((p,i)=>{
      const d = curve.getTangentAt(i/count);
      return new THREE.Vector2(-d.y,d.x);
    });
    function offset(i,w) {
      const p = samples[i], n = normals[i];
      return [p.x+w*n.x,p.y+w*n.y];
    }
    for (let j=0;j<rows;j++) {
      const near = width*(j/rows-.5), far = near+width/rows;
      const rim = j===0 || j===rows-1;
      const size = rim ? .68 : .51;
      let start=0, distance=0, target=size*(.68+.64*rand());
      for (let i=1;i<=count;i++) {
        const a = offset(i-1,(near+far)/2), b = offset(i,(near+far)/2);
        distance += Math.hypot(a[0]-b[0],a[1]-b[1]);
        if (i<count && (distance<target || count-i<2)) continue;
        const corners = [];
        for (let k=start;k<=i;k++) corners.push(offset(k,near));
        for (let k=i;k>=start;k--) corners.push(offset(k,far));
        paint(corners,rim ? 164 : 141,.024);
        start=i; distance=0; target=size*(.68+.64*rand());
      }
    }
  }
}

export function mountRoads(r,get,rebuild) {
  const shape = get('roadShape'), material = get('roadMaterial');
  const guide = get('roadGuide'), ctx = guide.getContext('2d');
  let points = initialPath, draft = null;
  function settings() {
    return {shape:shape.value,material:material.value,points,
      width:shape.value===ROAD_SHAPE.CROSS ? 3.2 : +get('roadWidth').value,radius:+get('roadRadius').value,angle:+get('roadAngle').value};
  }
  function sync() {
    const s = settings();
    get('roadWidth').parentElement.hidden = s.shape===ROAD_SHAPE.CROSS;
    get('roadRadius').parentElement.hidden = s.shape!==ROAD_SHAPE.RING;
    get('roadAngle').parentElement.hidden = s.shape!==ROAD_SHAPE.STRAIGHT;
    get('pathTools').hidden = s.shape!==ROAD_SHAPE.PATH;
    get('drawRoad').hidden = !!draft;
    get('editTools').hidden = guide.hidden = !draft;
    r.cv.style.cursor = draft ? 'crosshair' : '';
    get('finishRoad').disabled = !draft || draft.length<2;
    get('undoRoad').disabled = !draft?.length;
    get('roadWidthValue').value = s.width+' m';
    get('roadRadiusValue').value = s.radius+' m';
    get('roadAngleValue').value = s.angle+'°';
  }
  function cancel() { draft=null; sync(); }
  for (const id of ['roadShape','roadMaterial','roadWidth','roadRadius','roadAngle']) {
    get(id).oninput = sync;
    get(id).onchange = ()=>{ cancel(); rebuild(); };
  }
  get('drawRoad').onclick = ()=>{ draft=[]; sync(); };
  get('undoRoad').onclick = ()=>{ draft.pop(); sync(); };
  get('cancelRoad').onclick = cancel;
  get('finishRoad').onclick = ()=>{
    points = draft;
    cancel();
    rebuild();
  };
  r.cv.addEventListener('click',e=>{
    if (!draft) return;
    const rect = r.cv.getBoundingClientRect();
    const pointer = new THREE.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
    r.raycaster.setFromCamera(pointer,r.camera);
    const hit = r.raycaster.intersectObject(r.terrain,false)[0];
    if (!hit) return;
    const x = hit.point.x-roadCenter.x, z = hit.point.z-roadCenter.y;
    const last = draft.at(-1);
    if (Math.max(Math.abs(x),Math.abs(z))>roadSpan/2 || (last && Math.hypot(last[0]-x,last[1]-z)<.1)) return;
    draft.push([x,z]); sync();
  });
  function draw() {
    if (!draft) return;
    if (guide.width!==innerWidth || guide.height!==innerHeight) {
      guide.width=innerWidth; guide.height=innerHeight;
    }
    ctx.clearRect(0,0,guide.width,guide.height);
    const screen = (x,z)=>{
      const p = new THREE.Vector3(x+roadCenter.x,.06,z+roadCenter.y).project(r.camera);
      return [(p.x+1)*guide.width/2,(1-p.y)*guide.height/2];
    };
    if (draft.length>1) {
      const curve = route({shape:ROAD_SHAPE.PATH,points:draft});
      ctx.beginPath();
      for (const p of curve.getPoints(20*draft.length)) ctx.lineTo(...screen(p.x,p.y));
      ctx.strokeStyle='#ffde90'; ctx.lineWidth=3; ctx.stroke();
    }
    for (const [x,z] of draft) {
      ctx.beginPath(); ctx.arc(...screen(x,z),5,0,Math.PI*2);
      ctx.fillStyle='#ffde90'; ctx.fill(); ctx.strokeStyle='#352216'; ctx.lineWidth=2; ctx.stroke();
    }
  }
  return {settings,draw,cancel,reset(){
    shape.value=ROAD_SHAPE.CROSS; material.value=ROAD_MATERIAL.STONE; points=initialPath; cancel();
  }};
}
