// The stone and the glass of walls and arcades, see render/masonry/materials.js.

// Shade on painted stone stays open and violet instead of falling to black, as on the houses.
export const masonryOpenShade = /* glsl */ 'reflectedLight.indirectDiffuse *= vec3(1.42,1.36,1.5);';
// Where the stones of one wall meet each other or the ground, see masonry/shade.js: a violet shade, as all shade on this stone.
export const masonryJointVertex = /* glsl */ 'attribute vec2 jointSpot;\nvarying vec2 vJoint;\n';
export const masonryJointPass = /* glsl */ '\nvJoint = jointSpot;';
export const masonryJointHead = /* glsl */ 'uniform sampler2D joints;\nvarying vec2 vJoint;\n';
export const masonryJoint = /* glsl */ `
{
  float seen = texture2D(joints, vJoint).r;
  diffuseColor.rgb *= mix(vec3(.3, .27, .38), vec3(1.), smoothstep(.3, 1., seen));
}`;
// Glass lets the day through where its alpha says so: it shines a little by itself, the lead does not.
export const masonryGlassHead = /* glsl */ 'uniform float glassGlow;\n';
export const masonryGlassGlow = /* glsl */ '\nvec4 throughGlass = texture2D(map, vMapUv);\ntotalEmissiveRadiance += throughGlass.rgb*throughGlass.a*glassGlow;';
