import * as THREE from 'three';
import { neighbors } from '../../gameplay/hex.js';
import { electricWaterVertex, electricWaterFragment } from '../shaders/electric-water.glsl.js';

// The flood starts at the strike. Give adjacent branches shared, off-center
// junctions so they cross the pool without tracing the hex grid.
export function dischargePaths(tiles, point) {
  const nodes = new Map();
  const paths = [];
  for (const [x,y] of tiles) {
    const end = point(x,y);
    let start, closest = Infinity;
    for (const [nx,ny] of neighbors(x,y)) {
      const p = nodes.get(nx+','+ny);
      if (!p) continue;
      const d = p.distanceToSquared(end);
      if (d < closest) { closest = d; start = p; }
    }
    const a = nodes.size*2.4;
    if (start) {
      end.x += Math.sin(a)*0.13;
      end.z += Math.cos(a)*0.13;
      paths.push({ start, end, surface:true });
    } else if (tiles.length === 1) {
      paths.push({ start:end, end:end.clone().add(new THREE.Vector3(0.17,0.07,0.08)), surface:true });
    }
    nodes.set(x+','+y,end);
  }
  return paths;
}

// World-space ripples and moving caustics share one continuous field across
// the charged area. Decal vertex alpha confines them to the surface boundary.
export function electricWaterMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    premultipliedAlpha:true, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{
      time:{value:0}, strike:{value:-10}, center:{value:new THREE.Vector2()}, glow:{value:1}
    },
    vertexShader:electricWaterVertex,
    fragmentShader:electricWaterFragment
  });
}
