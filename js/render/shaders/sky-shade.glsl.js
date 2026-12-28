// How much of the sky a place sees: the bake, and the look into it. vfx/sky-shade.js explains how they belong together.

// Everything that stands in the way is drawn along one direction of the sky. All points on a ray to the sky fall on one texel, so the texel keeps
// the highest thing on that ray. Leaves have a channel of their own, as they let some light through. The wood of a tree lets through none.
export const blockerVertex = /* glsl */ `
uniform vec2 lean, from, span;
uniform float low;
varying float high;
#ifdef LEAVES
  varying vec2 at;
#endif
void main() {
  vec4 p = vec4(position,1.);
  #ifdef USE_INSTANCING
    p = instanceMatrix*p;
  #endif
  p = modelMatrix*p;
  high = p.y-low;
  #ifdef LEAVES
    at = uv;
  #endif
  gl_Position = vec4((p.xz-lean*p.y-from)/span*2.-1.,0.,1.);
}`;

export const blockerFragment = /* glsl */ `
varying float high;
#ifdef LEAVES
  varying vec2 at;
  uniform sampler2D leaves;
  uniform vec2 bark; // from where to where it lies across the sheet of a tree
#endif
void main() {
  #ifdef LEAVES
    if (texture2D(leaves,at).a<.4) discard;
    gl_FragColor = at.x>bark.x && at.x<bark.y ? vec4(high,0.,0.,1.) : vec4(0.,high,0.,1.);
  #else
    gl_FragColor = vec4(high,0.,0.,1.);
  #endif
}`;

export const wholeVertex = /* glsl */ `void main() { gl_Position = vec4(position.xy,0.,1.); }`;

const ray = /* glsl */ `
uniform highp sampler2D blockers;
uniform vec2 lean, from, span;
uniform float low, crown;
/** 1 where nothing stands between a point and this part of the sky. */
float open(ivec2 at, float y) {
  vec2 high = texelFetch(blockers,at,0).rg-(y-low);
  return min(1.-smoothstep(.04,.14,high.r),1.-crown*smoothstep(.04,.14,high.g));
}
vec2 texelOf(vec3 p) { return (p.xz-lean*p.y-from)/span*vec2(textureSize(blockers,0)); }
`;

/** One direction for each texel of the ground. */
export const groundRayFragment = /* glsl */ `
uniform highp sampler2D heights;
uniform vec2 extent, size, lattice;
uniform float part;
${ray}
void main() {
  vec2 at = gl_FragCoord.xy/size;
  float y = texture2D(heights,(at*(lattice-1.)+.5)/lattice).r+.05;
  vec2 texel = texelOf(vec3(at.x*extent.x,y,at.y*extent.y))-.5, f = fract(texel);
  ivec2 i = ivec2(floor(texel));
  float sky = mix(mix(open(i,y),open(i+ivec2(1,0),y),f.x),mix(open(i+ivec2(0,1),y),open(i+ivec2(1,1),y),f.x),f.y);
  gl_FragColor = vec4(sky*part,0.,0.,1.);
}`;

const atlas = /* glsl */ `
uniform ivec3 grid; // points along x, up and along z
uniform int across; // layers side by side
ivec3 pointAt(ivec2 texel) { ivec2 tile = texel/grid.xz; return ivec3(texel.x-tile.x*grid.x,tile.y*across+tile.x,texel.y-tile.y*grid.z); }
ivec2 texelAt(ivec3 p) { return ivec2(p.y%across,p.y/across)*grid.xz+p.xz; }
`;

/** One direction for each point of the grid. The four channels are the sky to the east, south, west and north. */
export const gridRayFragment = /* glsl */ `
uniform vec4 parts;
uniform float cell;
${ray}${atlas}
void main() {
  ivec3 i = pointAt(ivec2(gl_FragCoord.xy));
  if (i.y>=grid.y) discard;
  vec3 p = vec3(i)*cell+vec3(0.,low,0.);
  gl_FragColor = parts*open(ivec2(floor(texelOf(p))),p.y);
}`;

/** Points inside of a wall, a rock or the ground see nothing. They take what those beside them see, or their dark would seep out through the surface. */
export const gridFillFragment = /* glsl */ `
uniform highp sampler2D seen;
${atlas}
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  ivec3 i = pointAt(here);
  vec4 own = texelFetch(seen,here,0);
  if (i.y<grid.y && dot(own,vec4(1.))<.06) {
    vec4 sum = vec4(0.);
    float n = 0.;
    for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) for (int x=-1;x<=1;x++) {
      ivec3 q = i+ivec3(x,y,z);
      if (any(lessThan(q,ivec3(0))) || any(greaterThanEqual(q,grid))) continue;
      vec4 v = texelFetch(seen,texelAt(q),0);
      if (dot(v,vec4(1.))>=.06) { sum += v; n++; }
    }
    own = n>0. ? sum/n : vec4(0.);
  }
  gl_FragColor = own;
}`;

/** One layer of the grid. What is still dark lies deep inside of something, such as a house, whose rooms are not shaded. */
export const gridLayerFragment = /* glsl */ `
uniform highp sampler2D seen;
uniform int layer;
${atlas}
void main() {
  vec4 v = texelFetch(seen,texelAt(ivec3(int(gl_FragCoord.x),layer,int(gl_FragCoord.y))),0);
  gl_FragColor = dot(v,vec4(1.))<.06 ? vec4(1.) : v;
}`;

/** The dark patch at the foot of a trunk, for each of them a square. Its matrix holds how far the patch reaches, where it lies, and what share of that is the trunk itself. */
export const trunkFootVertex = /* glsl */ `
uniform vec2 extent;
varying vec2 off;
varying float trunk;
void main() {
  off = position.xy;
  trunk = instanceMatrix[2].z;
  gl_Position = vec4((instanceMatrix*vec4(position.xy,0.,1.)).xy/extent*2.-1.,0.,1.);
}`;
export const trunkFootFragment = /* glsl */ `
varying vec2 off;
varying float trunk;
void main() {
  float away = 1.-smoothstep(trunk*.8,1.,length(off));
  gl_FragColor = vec4(away,0.,0.,1.);
}`;

/** The map of the ground: how much sky it sees, how high it lies as a share of the grid's height, and what the patches at the feet of trunks leave of all light. */
export const groundMapFragment = /* glsl */ `
uniform highp sampler2D seen, heights, feet;
uniform float footDark;
uniform vec2 size, lattice;
uniform float low, tall;
void main() {
  vec2 at = gl_FragCoord.xy/size;
  float sum = 0.;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) sum += texture2D(seen,at+vec2(i,j)/size).r*float((2-abs(i))*(2-abs(j)));
  gl_FragColor = vec4(sum/16.,(texture2D(heights,(at*(lattice-1.)+.5)/lattice).r-low)/tall,1.-footDark*texture2D(feet,at).r,1.);
}`;

// ------------------------------------------------------------ the look into it
/** For any shader. The names begin with `sky`. */
export const skyHead = /* glsl */ `
uniform highp sampler3D skyGrid;
uniform highp sampler2D skyGround;
uniform vec4 skyBox; // the size of the ground in x and z, the lowest layer of the grid, and its height
uniform float skyCell, skyStrength;
/** How much of the sky before it a surface sees that faces \`n\`, from 0 to 1. What it hides itself does not count. */
float skyBeside(vec3 p, vec3 n) {
  vec3 size = vec3(textureSize(skyGrid,0));
  vec3 q = p+n*skyCell*.75;
  vec4 seen = texture(skyGrid,(vec3(q.x,q.z,q.y-skyBox.z)/skyCell+.5)/size); // its layers lie on each other from the ground up
  vec4 side = vec4(n.x,n.z,-n.x,-n.z);
  vec4 weight = max(vec4(0.),.8*side+.6*n.y)+.05;
  // A wall hides the sky behind it, so of the sky to its sides it can only see a part.
  vec4 most = mix(.5+.3*max(side,vec4(0.)),vec4(1.),max(0.,n.y));
  return clamp(dot(weight,seen)/dot(weight,most),0.,1.);
}
/** Of the ground at a place: the sky that it sees, its height, and what the foot of a trunk leaves of all light. */
vec3 skyBelow(vec2 p) { return texture2D(skyGround,p/skyBox.xy).rgb; }
float skyFoot(float left) { return mix(1.,left,min(skyStrength,1.)); }
/** What is left of the light of the sky. Where none of it comes in there is still what the ground and the walls give back, so no corner is black. */
vec3 skyShade(float seen) { return mix(vec3(1.),vec3(.36,.33,.41),min(skyStrength,1.)*(1.-pow(seen,max(skyStrength,1.)))); }
`;

/** \`skyAt\` and \`skyUp\` are the place of a point in the world and the way it faces. */
const place = /* glsl */ `
  vec4 skyPoint = vec4(transformed,1.);
  #ifdef USE_INSTANCING
    skyPoint = instanceMatrix*skyPoint;
  #endif
  skyPoint = modelMatrix*skyPoint;
`;
const facing = 'inverseTransformDirection(normalize(transformedNormal),viewMatrix)';
const dim = share => `if (skyStrength>0.) reflectedLight.indirectDiffuse *= ${share};\n`;

const ways = {
  /** Stone, walls and roofs: every pixel looks by itself. */
  solid:{head:'varying vec3 skyAt, skyUp;\n', vertexLooks:false, vertex:`{${place}skyAt = skyPoint.xyz; skyUp = ${facing};}\n`,
    fragment:dim('skyShade(skyBeside(skyAt,normalize(skyUp)))')},
  /** The same for houses, whose rooms are bright once they are opened. */
  house:{head:'varying vec3 skyAt, skyUp;\n', vertexLooks:false, vertex:`{${place}skyAt = skyPoint.xyz; skyUp = ${facing};}\n`,
    fragment:dim('mix(skyShade(skyBeside(skyAt,normalize(skyUp))),vec3(1.),opened)')},
  /** The ground has a finer map. Steep rock and what spans a river are not in it. */
  ground:{head:'varying vec3 skyAt, skyUp;\n', vertexLooks:false, vertex:`{${place}skyAt = skyPoint.xyz; skyUp = ${facing};}\n`,
    fragment:/* glsl */ `{
  vec3 up = normalize(skyUp);
  vec3 below = skyBelow(skyAt.xz);
  float flatly = smoothstep(.55,.8,up.y)*(1.-smoothstep(.25,.6,abs(skyAt.y-skyBox.z-below.g*skyBox.w)));
  ${dim('skyShade(mix(skyBeside(skyAt,up),below.r,flatly))')}  float foot = mix(1.,skyFoot(below.b),flatly);
  reflectedLight.directDiffuse *= foot; reflectedLight.indirectDiffuse *= foot;
}\n`},
  /** A plant is as bright as the ground that it grows from. */
  plant:{head:'varying vec4 skyLeft;\n', vertexLooks:true, vertex:'{ vec3 below = skyBelow(instanceMatrix[3].xz); skyLeft = vec4(skyShade(below.r),skyFoot(below.b)); }\n',
    fragment:'reflectedLight.indirectDiffuse *= skyLeft.rgb*skyLeft.a; reflectedLight.directDiffuse *= skyLeft.a;\n'},
  /** Leaves know already how much of the sky their own crown leaves them, so only wood takes all of it. The herbs at the foot stand in its patch. */
  tree:{head:'varying vec4 skyLeft;\n', vertexLooks:true, vertex:`{${place}skyLeft = vec4(mix(vec3(1.),skyShade(skyBeside(skyPoint.xyz,${facing})),tone.w<.25 ? 1. : .3),tone.w>.25 && tone.w<.75 ? skyFoot(skyBelow(skyPoint.xz).b) : 1.);}\n`,
    fragment:'reflectedLight.indirectDiffuse *= skyLeft.rgb*skyLeft.a; reflectedLight.directDiffuse *= skyLeft.a;\n'},
};
/** How a kind of thing looks into the bake, by SKY_WAY: what its vertex shader does at the end, and its fragment shader once the light is known. */
export const skyWay = way => ways[way];
