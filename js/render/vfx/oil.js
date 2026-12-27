import * as THREE from 'three';
import { oilVertex, oilFragment, oilDropVertex, oilDropFragment } from '../shaders/oil.glsl.js';

// A slowly drifting thin film over dark oil. The view angle shifts both the
// interference bands and the broken sky reflection across the whole spill.
export function oilMaterial(noiseMap) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{ noiseMap, time:{value:0}, daylight:{value:1} },
    vertexShader:oilVertex,
    fragmentShader:oilFragment
  });
}

export function oilDropMaterial() {
  return new THREE.ShaderMaterial({
    toneMapped:false,
    vertexShader:oilDropVertex,
    fragmentShader:oilDropFragment
  });
}

// Stretch the top of each drop into a narrow tail.
export function oilDropGeometry() {
  const geo = new THREE.SphereGeometry(1,10,8);
  const pos = geo.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const y = pos.getY(i);
    const width = 0.85-0.46*y;
    pos.setXYZ(i,pos.getX(i)*width,y+0.52*y*y,pos.getZ(i)*width);
  }
  geo.computeVertexNormals();
  return geo;
}

export function oilDrips(pool, actor, time) {
  const {x,y,z} = actor.g.position;
  for (let i=0; i<6; i++) {
    const phase = (time*(0.78+0.04*i)+i*0.39)%1;
    const a = i*2.4+actor.g.rotation.y;
    const fall = Math.max(0,(phase-0.38)/0.62);
    const r = 0.044*Math.min(1,phase*4,(1-phase)*12);
    if (r < 0.002) continue;
    const h = actor.h*(0.42+0.17*(i%3))*(1-fall*fall);
    const offset = 0.29+0.07*fall;
    pool.add(x+offset*Math.sin(a),y+h+0.04,z+offset*Math.cos(a),r,r*(1.15+fall),r);
  }
}
