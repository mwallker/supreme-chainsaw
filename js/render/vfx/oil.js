import * as THREE from 'three';
import { oilVertex, oilFragment } from '../shaders/oil.glsl.js';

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
