// Small round particles that fade towards their rim.

export const particleVertex = /* glsl */ `attribute float size; attribute float alpha; attribute vec3 pcolor; varying vec3 vC; varying float vA;
void main(){ vC=pcolor; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(320.0/-mv.z); gl_Position=projectionMatrix*mv; }`;

export const particleFragment = /* glsl */ `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard; gl_FragColor=vec4(vC, vA*(1.0-d*1.6)); }`;
