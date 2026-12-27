// The paving of the old town and the stone foundations beside it.

export const pavingHead = /* glsl */ `
  uniform sampler2D streetMap;
  uniform vec2 streetCenter, roadDirection;
  uniform bool roadDirt, roadRepeat, roadMissing;
  uniform float coverage, reliefScale;
`;

export const pavingRelief = /* glsl */ `
  mat2 rotation = mat2(roadDirection,vec2(-roadDirection.y,roadDirection.x));
  vec2 street = (field.xy-streetCenter)*rotation;
  vec2 folded = sign(street)*(2.+mod(abs(street)-2.,6.));
  vec2 uvRoad = mix(street,folded,step(vec2(8.),abs(street)))/16.+.5;
  if (!roadRepeat) uvRoad = street/16.+.5;
  vec4 road = textureGrad(streetMap,uvRoad,dFdx(street)/16.,dFdy(street)/16.);
  float layer = coverage*road.a;
  if (!roadRepeat && max(abs(street.x),abs(street.y))>=8.) layer=0.;
  vec2 xy = rotation*((road.rg*255.-128.)/127.);
  float ny = sqrt(max(.01,1.-dot(xy,xy)));
  vec3 pavingColor = vec3(1.,.815,.65)*pow(road.b,2.2);
  pavingColor *= (.57+.43*field.z)*(1.+paint*.68);
  pavingColor *= 1.+vec3(.56,.06,-.48)*colorRange*(dab.g+fleck.r);
  float moss = smoothstep(.16,.42,dab.r+.48*fleck.g)*smoothstep(.2,.6,length(xy));
  pavingColor = mix(pavingColor,vec3(.11,.105,.038),moss*.78);
  if (roadDirt) {
    float dust = clamp(road.b+.15*paint+.1*fleck.g,0.,1.);
    pavingColor = mix(vec3(.12,.068,.039),vec3(.47,.31,.16),dust);
    pavingColor *= (.56+.44*field.z)*(1.+paint*.46);
    pavingColor *= 1.+vec3(.35,.07,-.32)*colorRange*dab.r;
    layer = coverage*smoothstep(.04,.96,road.a+.46*paint*road.a*(1.-road.a)*4.);
  }
  // #ff00c8 in linear light: a road that is not ready.
  if (roadMissing) pavingColor = vec3(1.,0.,.578);
  diffuseColor.rgb = mix(diffuseColor.rgb,pavingColor,layer);
  #include <normal_fragment_begin>
  // Project the world-space gradient onto the actual ground tangent plane.
  vec3 slope = mat3(viewMatrix)*vec3(xy.x,0.,xy.y)/ny;
  normal = normalize(normal+layer*reliefScale*(slope-normal*dot(slope,normal)));
`;

export const foundationHead = /* glsl */ `
  varying vec3 paving;
  varying float joint;
  uniform sampler2D strokes;
  uniform float brush, variation;
`;

export const foundationColours = /* glsl */ `
  #include <color_fragment>
  vec2 p = paving.xz+paving.y*vec2(.38,.57);
  vec3 a = texture2D(strokes,p/3.3).rgb-.5;
  vec3 b = texture2D(strokes,p.yx/1.26).rgb-.5;
  float dab = dot(a,vec3(.62,.38,.16))+.23*b.r+.13*b.g;
  float moss = smoothstep(.16,.42,a.r+.48*b.g)*smoothstep(.31,.77,joint+.25*dab);
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.11,.105,.038),moss*.78*brush);
  diffuseColor.rgb *= 1.+brush*(.79*dab+.19*b.b);
  diffuseColor.rgb *= 1.+variation*vec3(.56,.06,-.48)*(a.g+b.r);
`;
