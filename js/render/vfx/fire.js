import * as THREE from 'three';
import { breeze } from './wind.js';
import { flameVertex, flameFragment, scorchVertex, scorchFragment } from '../shaders/fire.glsl.js';

// A closed shell bounds the ray through each fire. Only the density inside
// it is visible. Embers share the same instanced draw.
export function flameGeometry(lowPower) {
  const box = new THREE.BoxGeometry(0.94, 1.44, 0.94).translate(0, 0.72, 0);
  const positions = Array.from(box.attributes.position.array);
  const shapes = new Array(positions.length).fill(0);
  const indices = Array.from(box.index.array);

  // A negative shape.y selects a detached ember in the vertex shader.
  for (let i = 0; i < (lowPower ? 3 : 7); i++) {
    const k = positions.length / 3;
    positions.push(0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, -1);
    for (let j = 0; j < 6; j++) shapes.push(i * 2.4, -1, i);
    for (let j = 0; j < 4; j++) {
      const a = k + 2 + j, b = k + 2 + (j + 1) % 4;
      indices.push(k, b, a, k + 1, a, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('shape', new THREE.Float32BufferAttribute(shapes, 3));
  geo.setIndex(indices);
  return geo;
}

// Tileable noise shared by all flames. Linear filtering interpolates neighboring samples.
// Alpha holds red moved by (37,17), the step between two slices of the 3D noise made of it: one fetch of `.ra` reads both slices.
function noiseTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 937;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[(y*size + x)*4 + 3] = data[((y + 17)%size*size + (x + 37)%size)*4];
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;

  texture.needsUpdate = true;
  return texture;
}

export function flameMaterial(lowPower) {
  return new THREE.ShaderMaterial({
    defines: { STEPS: lowPower ? 24 : 48, PAINTED_FIRE: 1 },
    // Display-space palette. Keep the existing renderer defaults unless
    // the showroom explicitly overrides them.
    uniforms: {
      rim: { value: new THREE.Vector3(1,0.07,0.008) },
      bodyColor: { value: new THREE.Vector3(1,0.69,0.04) },
      core: { value: new THREE.Vector3(1,1,0.64) },
      spark: { value: new THREE.Vector3(1,1,0.35) },
      coolSpark: { value: new THREE.Vector3(1,0.58,0.35) },
      transparency: { value: 0.4 },
      groundCount: { value: 0 },
      opacityScale: { value: 1 }, brightness: { value: 1 }, seconds: { value: 0 }, windFocus: breeze.windFocus, noiseMap: { value: noiseTexture() } },
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: flameVertex,
    fragmentShader: flameFragment
  });
}

// Low fire flows across cell boundaries in world space.
// The outer vertex alpha comes from the same boundary as the active fire.
export function scorchMaterial(flame) {
  return new THREE.ShaderMaterial({
    defines: { PAINTED_FIRE: 1 },
    uniforms: {
      coolCoal: { value: new THREE.Vector3(0.72,0.1,0.012) },
      hotCoal: { value: new THREE.Vector3(1,0.62,0.09) },
      seconds: flame.uniforms.seconds, noiseMap: flame.uniforms.noiseMap, strength: { value: 1 } },
    transparent: true, depthWrite: false, vertexColors: true, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: scorchVertex,
    fragmentShader: scorchFragment
  });
}
