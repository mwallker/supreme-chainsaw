// The soft outline of spilled liquids, see blobShader() in renderer3d.js. `line` is the sum of the field at which the outline runs.

const blobNoise = /* glsl */ `
float bh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }`;

/** For standard materials: what the cut needs, and the cut. */
export const blobHead = /* glsl */ `#include <common>
uniform sampler2D uField;
uniform vec4 uBox;
varying vec2 vWP;${blobNoise}`;

export const blobCut = line => /* glsl */ `#include <color_fragment>
{
  vec2 uv = (vWP - uBox.xy) / uBox.zw;
  float cover = texture2D(uField, uv).r * 2.0;
  float rough = bn(vWP * 2.5) * 0.75 + bn(vWP * 7.0) * 0.25 - 0.5;
  float edge = smoothstep(${line.toFixed(2)} - 0.05, ${line.toFixed(2)} + 0.05, cover + rough * 0.35);
  diffuseColor.a *= edge;
  if (diffuseColor.a < 0.01) discard;
}`;

/** For surfaces with a `mask` of their own, which the outline replaces. */
export const blobMaskHead = /* glsl */ `varying float maskRaw;
varying vec2 vWP;
uniform sampler2D uField;
uniform vec4 uBox;`;

export const blobMaskMain = line => /* glsl */ `void main() {
  float cover = texture2D(uField, (vWP - uBox.xy) / uBox.zw).r * 2.0;
  if (cover < ${(line - 0.35).toFixed(2)}) discard;
  float mask = maskRaw * smoothstep(${(line - 0.3).toFixed(2)}, ${(line + 0.4).toFixed(2)}, cover);`;
