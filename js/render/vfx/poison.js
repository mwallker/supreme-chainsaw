import * as THREE from 'three';
import { poisonVertex, poisonFragment, bubbleVertex, bubbleFragment, rippleVertex, rippleFragment } from '../shaders/poison.glsl.js';

// The decal mask comes from the adjoining poison tiles. Sample in world
// coordinates so the viscous streaks continue across tile boundaries.
export function poisonMaterial(noiseMap) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{ noiseMap, time:{value:0}, daylight:{value:1} },
    vertexShader:poisonVertex,
    fragmentShader:poisonFragment
  });
}

export function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    vertexShader:bubbleVertex,
    fragmentShader:bubbleFragment
  });
}

// The local Y axis is unused by the horizontal ring. Its scale carries
// the remaining lifetime, allowing each ripple to fade in one draw.
export function rippleMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    vertexShader:rippleVertex,
    fragmentShader:rippleFragment
  });
}

// Sample the whole cycle from scene time so pausing and replay are exact.
export function bubbleCycle(bubbles, rings, x, y, z, seed, limit, t) {
  const phase = (t*(0.43+0.36*seed)+seed*13.7)%1;
  const radius = Math.min(0.039+0.066*seed,limit*0.72);
  if (phase < 0.55) {
    const r = radius*Math.sqrt(phase/0.55);
    if (r > 0.003) bubbles.add(x,y+0.28*r,z,r,r*0.9,r);
  } else if (phase < 0.76) {
    const k = (phase-0.55)/0.21;
    const r = radius+(Math.min(limit,2.4*radius)-radius)*k;
    rings.add(x,y+0.008,z,r,1-k,r);
    const size = radius*0.36*(1-k);
    const h = radius*9*k*(1-k);
    bubbles.add(x+Math.cos(seed*70)*k*radius,y+h,z+Math.sin(seed*70)*k*radius,size,size*1.3,size);
  }
}
