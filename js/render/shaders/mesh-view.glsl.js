// The view of the triangles, see mesh-view.js.

export const edgeFragment = /* glsl */ `void main() { gl_FragColor = vec4(.93,.97,1.,.45); }`;

/** Darkens the picture below the edges. */
export const darkenVertex = /* glsl */ `void main() { gl_Position = vec4(position.xy,0.,1.); }`;
export const darkenFragment = darker => /* glsl */ `void main() { gl_FragColor = vec4(0.,0.,0.,${darker}); }`;

/** Follows the main() of another vertex shader, which is called placed() then, and brings it a little nearer to the camera. */
export const liftedMain = /* glsl */ `
void main() { placed(); gl_Position.z += projectionMatrix[3][2]*.002; }`;
