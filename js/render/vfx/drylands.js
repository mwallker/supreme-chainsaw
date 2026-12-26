import * as THREE from 'three';
import { vnoise } from '../../rng.js';
import { groundPaint } from '../ground.js';
import { cliffFaces } from './cliffs.js';
import { dryHead, dryColours, lavaHead, lavaFlow } from '../shaders/drylands.glsl.js';

// Ridge the dry sand of the terrain lattice before anything is placed on it. `weight` says how much of a
// lattice point is loose sand: 0 keeps it flat.
export function shapeDunes({S,NX,NZ,h}, seed, level, weight) {
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i, x = i*S, z = j*S;
    const dry = THREE.MathUtils.smoothstep(h[k],level+.04,.05)*weight(k,x,z);
    if (!dry) continue;
    const bend = vnoise(x*.31,z*.24,seed);
    const ridge = .5+.5*Math.sin(1.34*z-.61*x+3*bend);
    h[k] += dry*(.48*ridge*ridge+.23*vnoise(x*.28,z*.32,seed+1));
  }
}

export function dryGround(r, biome, controls, strokes) {
  const dunes = biome.id === 'dunes', {sand:shade,crest,coal,dust} = biome.look.ground;
  const pair = colors=>({value:colors.map(c=>new THREE.Color(c))});
  const mat = new THREE.MeshLambertMaterial(), paint = groundPaint(mat,r.lat), cliffs = cliffFaces(mat,r.lat,biome.look,strokes,r.rig.sun,r.lowPower);
  mat.customProgramCacheKey = ()=>'dry-ground-'+biome.id;
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader => {
    paint(shader);
    shader.uniforms.strokes = {value:strokes};
    shader.uniforms.low = pair(shade || coal); // the colours of the palette, see palettes.js
    shader.uniforms.high = pair(crest || [dust,dust]);
    shader.uniforms.strength = controls.brush;
    shader.uniforms.variation = controls.variation;
    shader.uniforms.level = {value:r.water.position.y};
    shader.vertexShader = 'varying vec3 field;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield = position;');
    shader.fragmentShader = dryHead(dunes)+shader.fragmentShader.replace('#include <color_fragment>',dryColours(dunes));
    cliffs(shader);
  };
  return mat;
}

// Use the same bed as the river, but no water reflections or foam. The
// cooling crust travels slowly while brighter melt wells up through gaps.
export function lavaSurface(mat, clock, bed, region) {
  mat.customProgramCacheKey = ()=>'ashlands-lava';
  mat.transparent = false;
  mat.onBeforeCompile = shader => {
    shader.uniforms.flowTime = clock;
    shader.uniforms.bed = {value:bed};
    shader.uniforms.region = {value:region};
    shader.fragmentShader = lavaHead+shader.fragmentShader.replace('#include <normal_fragment_begin>',lavaFlow);
  };
}
