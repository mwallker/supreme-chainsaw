import * as THREE from 'three';
import { SPAN, rockFace } from './rock-face.js';

// The rock of steep ground, laid over the paint of any land. Ground is painted from above, which would smear down a wall. Here the wall is cut
// into large masses in space instead, which go round its corners, and each of them shows a piece of baked rock (rock-face.js) on the plane that
// it faces. The slope decides pixel by pixel where the turf ends. All masks are soft: the strokes of the ground have hard edges, and made the rock
// look torn.

/** What `cliff` of a palette leaves out. */
const PLAIN = {block:[.95,.62], tilt:.62, crack:1, bands:0, ledge:['#ffffff',0]};

// The middle of a block lies somewhere in its cell, but not near the sides. The paint and the relief have to agree on that.
const KEEP = .16, ROAM = 1-2*KEEP;
const SUNBEAM = 'getDirectionalLightInfo( directionalLight, directLight );';

const glsl = `
  varying vec3 cliffAt, cliffUp, cliffWall;
  uniform sampler2D cliffStrokes, cliffRock;
  uniform vec3 cliffTone[3], cliffBlock, cliffSun;
  uniform vec4 cliffLedge;
  uniform float cliffTilt, cliffCrack, cliffBands;
  vec3 cliffHash(vec3 p) {
    p = fract(p*vec3(.1031,.1030,.0973));
    p += dot(p,p.yxz+33.33);
    return fract((p.xxy+p.yxx)*p.zyx);
  }
  /** The block around a point: how far its nearest border is, the way there, and three random numbers of its own. */
  float cliffBlockAt(vec3 p, out vec3 own, out vec3 border) {
    // The eight cells nearest to the point. A middle that is nearer than theirs is so rare that it does not show.
    vec3 cell = floor(p-.5), a = vec3(9.), b = vec3(9.);
    float first = 99., second = 99.;
    for (int k=0;k<=1;k++) for (int j=0;j<=1;j++) for (int i=0;i<=1;i++) {
      vec3 c = cell+vec3(i,j,k), h = cliffHash(c), d = c+${KEEP}+${ROAM}*h-p;
      float far = dot(d,d);
      if (far<first) { second = first; b = a; first = far; a = d; own = h; }
      else if (far<second) { second = far; b = d; }
    }
    border = b-a;
    float apart = max(.001,length(border));
    border /= apart;
    return (second-first)*.5/apart;
  }
  /** Soft clouds, about zero: the strokes of the ground, but so blurred that none of their edges is left. */
  vec3 cliffCloud(vec3 p, vec3 side) {
    vec3 sum = vec3(-.5);
    if (side.x>.02) sum += side.x*textureLod(cliffStrokes,p.zy,4.5).rgb; else sum += .5*side.x;
    if (side.y>.02) sum += side.y*textureLod(cliffStrokes,p.xz,4.5).rgb; else sum += .5*side.y;
    if (side.z>.02) sum += side.z*textureLod(cliffStrokes,p.xy,4.5).rgb; else sum += .5*side.z;
    return sum;
  }
  /** What rockFace baked, on a plane that faces one of eight ways: how far it leans along the wall and up, its light and its tone. All from -1 to 1. */
  vec4 cliffPiece(float way, vec3 p, vec2 shift, vec3 dx, vec3 dy, float often, out vec3 along) {
    along = vec3(sin(way*${(Math.PI/4).toFixed(6)}),0.,-cos(way*${(Math.PI/4).toFixed(6)}));
    float size = often/${SPAN.toFixed(2)};
    return textureGrad(cliffRock,vec2(dot(p,along),p.y)*size+shift,vec2(dot(dx,along),dx.y)*size,vec2(dot(dy,along),dy.y)*size)*2.-1.;
  }
`;

const paint = `
  float cliff = 0.;
  vec3 cliffBend = vec3(0.,1.,0.);
  {
    vec3 at = cliffAt, face = normalize(cliffUp), wall = normalize(cliffWall), dx = dFdx(at), dy = dFdy(at);
    float px = max(length(dx),length(dy)), grain = fwidth(cliffWall.y); // metres, and the same for the slope
    bool pink = groundTone.r>.7 && groundTone.g<.02 && groundTone.b>.35;
    // On turf the slope from before the wall was carved counts, or grass would grow on every shelf. Bare stone goes by its shape.
    float bare = mix(1.,face.y-.14,groundTone.a);
    if (min(wall.y,bare)<.93 && at.y>-.02 && !pink) {
      // The peaks of mountains are smaller than the slope from before knows of.
      wall = normalize(mix(wall,face,groundTone.a*smoothstep(.5,.8,wall.y)));
      // Without clouds the ground would end in a straight line.
      vec3 side = wall*wall, cloud = cliffCloud(at*.23,side), wisp = cliffCloud(at.zxy*.61+.4,side.zxy);
      // The rock comes in large masses, the same that wallRelief carves.
      vec3 mass, edge;
      float rift = cliffBlockAt(at*cliffBlock*.40+3.+.10*cloud,mass,edge)/(.40*cliffBlock.y);
      // Each of them shows another piece of the baked rock, on the plane that faces nearest to the wall. Where two of them meet, the higher one wins.
      float way = atan(wall.z,wall.x+1e-5)*${(4/Math.PI).toFixed(6)}+.4*(mass.z-.5), one = floor(way);
      vec3 alongOne, alongTwo;
      vec4 rockOne = cliffPiece(one,at,mass.xy,dx,dy,1.,alongOne), rockTwo = cliffPiece(one+1.,at,mass.xy,dx,dy,1.,alongTwo);
      float turn = smoothstep(.40,.60,way-one+.22*(rockTwo.b-rockOne.b));
      vec4 rock = mix(rockOne,rockTwo,turn);
      // Close by, the same rock once more and much smaller gives it a grain.
      float close = 1.-smoothstep(.005,.012,px);
      vec3 unused;
      if (close>0.) rock += close*vec4(.17,.17,.10,.24)*cliffPiece(one+step(.5,turn),at,mass.yz,dx,dy,4.3,unused);
      vec3 lean = rock.r*mix(alongOne,alongTwo,turn)+rock.g*normalize(vec3(0.,1.+1e-4,0.)-wall*wall.y);
      // Level rock, on top of mountains, is seen from above.
      if (wall.y>.6) {
        const float size = 1./${SPAN.toFixed(2)};
        vec4 top = textureGrad(cliffRock,at.xz*size+mass.xy,dx.xz*size,dy.xz*size)*2.-1.;
        float over = smoothstep(.66,.80,wall.y+.12*(top.b-rock.b));
        lean = mix(lean,vec3(top.r,0.,top.g),over);
        rock = mix(rock,top,over);
      }
      float low = at.y-groundCover.b, high = groundCover.a-at.y; // metres above the foot and below the crest
      // Turf hangs over the crest in tongues, and creeps up the foot.
      float fray = .35*cloud.r+.5*wisp.r;
      float foot = max(groundTone.a,smoothstep(.0,.09,low-.01+.45*cloud.r+.45*wisp.g+.07*(1.-smoothstep(.3,.7,face.y)))); // turf and sand lie against it, but hardly climb a steep face, and not on top of a mountain
      float limit = .70+fray, soft = .03+.5*grain;
      // At the foot the wall ends where the mesh lies down, or the rock would be smeared over the ground.
      float level = min(bare,mix(max(wall.y,face.y),wall.y,smoothstep(.10,.45,low)));
      cliff = (1.-smoothstep(limit-soft,limit+soft,level))*smoothstep(-.02,.06,at.y)*foot;
      if (cliff>0.) {
        // The border of a mass is broken as its rock is.
        float gap = rift+.05*rock.b+.03*rock.a;
        float shelf = 1.-smoothstep(.02,.22,gap);
        vec3 bend = normalize(wall+cliffTilt*.9*(mass-.5)+.85*lean+.55*shelf*edge);
        cliffBend = bend;
        float up = smoothstep(-.42,.66,bend.y+.10*rock.a);
        vec3 stone = mix(cliffTone[0],cliffTone[1],up);
        stone = mix(stone,cliffTone[2],smoothstep(.02,.24,cloud.g+.6*wisp.r+.06*rock.a)*(.15+.45*up));
        stone *= (.92+.16*mass.y)*(1.+.16*rock.a+.5*cloud.b);
        // Layers of the same stone that differ in tone.
        float layer = at.y*3.1+.5*sin(at.x*.7+at.z*.5)+.8*cloud.r, bed = floor(layer), over = layer-bed;
        stone *= 1.+cliffBands*(mix(cliffHash(vec3(bed,3.,7.)).x,cliffHash(vec3(bed+1.,3.,7.)).x,smoothstep(.88,1.,over))-.5);
        // Worn edges catch the light, and hollows keep it out.
        stone *= rock.b>0. ? 1.+.9*rock.b*(.35+.65*up) : 1.+.85*rock.b;
        // Deep rifts between the masses.
        float deep = 1.-smoothstep(.0,.05+px,gap);
        stone *= 1.-.22*shelf-cliffCrack*.62*deep*smoothstep(-.2,.12,cloud.b+.4*(mass.z-.5));
        // Snow, moss or dust lies on what faces the sky, and gathers near the crest and the foot.
        float near = 1.-smoothstep(.1,.9,min(low,high));
        float rest = smoothstep(.52,.80,.62*smoothstep(.30,.76,bend.y)+.26*near+1.6*cloud.g+1.2*wisp.b-.2*rock.b);
        stone = mix(stone,cliffLedge.rgb*(1.+.3*rock.a+.5*min(0.,rock.b)),rest*cliffLedge.a);
        // The foot stands in the shade of what grows there, and the crest throws a narrow one.
        stone *= mix(.62,1.,smoothstep(-.02,.55,low+.4*cloud.r));
        stone *= mix(.6,1.,smoothstep(.0,.16,limit-level));
        // Light that the ground gives back to the side away from the sun.
        stone *= 1.+1.1*smoothstep(.30,-.40,dot(bend,cliffSun));
        diffuseColor.rgb = mix(diffuseColor.rgb,max(stone,vec3(.004)),cliff);
        totalEmissiveRadiance *= 1.-cliff;
      }
    }
  }
`;

const baked = new Map(); // the same in every world
/** Takes 0.4 s for the first land with such rock. Without steep ground nothing shows it, and a single texel is enough. */
function rockMap(block,coarse,{NX,NZ,h}) {
  const steep = h.some((y,k)=>(k%NX<NX-1 && Math.abs(h[k+1]-y)>.1) || (k<NX*(NZ-1) && Math.abs(h[k+NX]-y)>.1));
  const size = !steep ? 1 : coarse ? 512 : 1024, key = steep ? [size,...block].join() : 'none';
  if (!baked.has(key)) {
    const map = new THREE.DataTexture(steep ? rockFace({size,block}) : new Uint8Array(4).fill(128),size,size);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = coarse ? 2 : 8;
    map.needsUpdate = true;
    baked.set(key,map);
  }
  return baked.get(key);
}

/**
 * Call the result from the onBeforeCompile of a ground material, after groundPaint and its own paint. The fragment shader then has `cliff`,
 * how much of a pixel is bare rock. `sun` points from the ground towards the light, and `coarse` saves memory.
 */
export function cliffFaces(mat, lat, {rock,cliff}, strokes, sun, coarse = false) {
  const {shade,light,vein,block,tilt,crack,bands,ledge} = {...PLAIN,...cliff}, tint = new THREE.Color(rock), map = rockMap(block,coarse,lat);
  mat.addEventListener('dispose',()=>map.dispose()); // the picture is kept for the next land
  const uniforms = {
    cliffStrokes:{value:strokes}, cliffRock:{value:map}, cliffTone:{value:[shade,light,vein].map(c=>new THREE.Color(c).multiply(tint))},
    cliffBlock:{value:new THREE.Vector3(1/block[0],1/block[1],1/block[0])}, cliffSun:{value:sun.clone().normalize()},
    cliffLedge:{value:new THREE.Vector4(...new THREE.Color(ledge[0]).toArray(),ledge[1])},
    cliffTilt:{value:tilt}, cliffCrack:{value:crack}, cliffBands:{value:bands},
  };
  return shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = 'attribute vec3 groundWall; varying vec3 cliffAt, cliffUp, cliffWall;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncliffAt = position; cliffUp = normal; cliffWall = groundWall;')
      // Shadows are looked up a little in front of a wall: its own low relief, seen from the sun almost edge on, would lie on it as stripes.
      .replace('#include <shadowmap_vertex>',THREE.ShaderChunk.shadowmap_vertex.replaceAll(/(shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias)/g,'$1+groundWall*.3*smoothstep(.3,.8,1.-groundWall.y)'));
    shader.fragmentShader = glsl+shader.fragmentShader.replace('#include <alphamap_fragment>',`${paint}\n#include <alphamap_fragment>`)
      // Where the wall itself turns away from the sun, no bent face may catch it. It turns slowly, or single faces would flare up near the shade.
      .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin).replace(SUNBEAM,`${SUNBEAM}
        directLight.color *= 1.-cliff*(1.-smoothstep(-.10,.42,dot(normalize(cliffWall),cliffSun)));`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        if (cliff>0.) normal = normalize(mix(normal,mat3(viewMatrix)*cliffBend,cliff));`);
  };
}

const fract = v => v-Math.floor(v);
/** The same block as cliffBlockAt of the shader finds: `own` its numbers, `to` the way to its middle. Returns how far its nearest border is. */
function blockAt(x,y,z,own,to) {
  const cx = Math.floor(x-.5), cy = Math.floor(y-.5), cz = Math.floor(z-.5);
  let first = 99, second = 99, ax = 9, ay = 9, az = 9, bx = 9, by = 9, bz = 9;
  for (let k=0;k<=1;k++) for (let j=0;j<=1;j++) for (let i=0;i<=1;i++) {
    // the numbers of cliffHash
    let p = fract((cx+i)*.1031), q = fract((cy+j)*.1030), r = fract((cz+k)*.0973);
    const d = p*(q+33.33)+q*(p+33.33)+r*(r+33.33);
    p += d; q += d; r += d;
    const h0 = fract((p+q)*r), h1 = fract((p+p)*q), h2 = fract((q+p)*p);
    const dx = cx+i+KEEP+ROAM*h0-x, dy = cy+j+KEEP+ROAM*h1-y, dz = cz+k+KEEP+ROAM*h2-z, far = dx*dx+dy*dy+dz*dz;
    if (far<first) {
      second = first; bx = ax; by = ay; bz = az;
      first = far; ax = dx; ay = dy; az = dz;
      own[0] = h0; own[1] = h1; own[2] = h2;
    } else if (far<second) { second = far; bx = dx; by = dy; bz = dz; }
  }
  to[0] = ax; to[1] = ay; to[2] = az;
  return (second-first)*.5/Math.max(.001,Math.hypot(bx-ax,by-ay,bz-az));
}

/** The colour of rock that lies level, on a mountain or as bare ground. */
export function rockTone({rock,cliff}) {
  const [shade,light] = [cliff.shade,cliff.light].map(c=>new THREE.Color(c));
  return shade.lerp(light,.55).multiply(new THREE.Color(rock));
}

/**
 * Carves the blocks that the paint shows into the steep cells of a lattice, for groundMesh. Around the points of `aids`, where one climbs, the
 * wall stays as it is, and so it does where `rugged` says that a point lies deep inside of a mountain. `coarse` takes fewer points. `facing(x,z)` is the
 * normal of the ground before that.
 */
export function wallRelief({S,NX,NZ,h}, {cliff} = {}, {aids = [], rugged = null, coarse = false} = {}) {
  const {block,tilt} = {...PLAIN,...cliff}, {smoothstep} = THREE.MathUtils;
  const gx = new Float32Array(NX*NZ), gz = new Float32Array(NX*NZ);
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i, a = Math.max(0,i-1), b = Math.min(NX-1,i+1), c = Math.max(0,j-1), d = Math.min(NZ-1,j+1);
    gx[k] = (h[j*NX+b]-h[j*NX+a])/((b-a)*S); gz[k] = (h[d*NX+i]-h[c*NX+i])/((d-c)*S);
  }
  // How far apart the rows of points on a wall are. The paint has the small shapes and the cracks, the mesh only the large ones. The banks of
  // water are not carved. Mountains are the largest part of a campaign level, and nobody comes close to them: fewer points do there.
  const step = (k,n) => {
    if (Math.abs(h[k]-h[n])<=.3 || Math.max(h[k],h[n])<=.3 || (rugged && Math.min(rugged[k],rugged[n])>.6)) return 0;
    return coarse || (rugged && Math.max(rugged[k],rugged[n])>.1) ? .72 : .36;
  };
  // A wall is carved straight into the hill. Which way that is must not change quickly, or the points would cross each other behind a corner.
  const inX = calm(gx), inZ = calm(gz), wideX = calm(inX,5), wideZ = calm(inZ,5);
  function calm(list,passes = 3) {
    let from = list;
    for (let pass=0;pass<passes;pass++) {
      const to = new Float32Array(NX*NZ);
      for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
        let sum = 0;
        for (let b=-1;b<=1;b++) for (let a=-1;a<=1;a++) sum += from[Math.min(NZ-1,Math.max(0,j+b))*NX+Math.min(NX-1,Math.max(0,i+a))];
        to[j*NX+i] = sum/9;
      }
      from = to;
    }
    return from;
  }
  const mix = (g,k,s,t) => (g[k]*(1-s)+g[k+1]*s)*(1-t)+(g[k+NX]*(1-s)+g[k+NX+1]*s)*t;
  /** The slope before the wall was carved. `lean`, if given, becomes the way up the hill. */
  function slopeAt(x,z,lean,ax=inX,az=inZ) {
    const u = Math.min(NX-1.001,x/S), v = Math.min(NZ-1.001,z/S), i = Math.floor(u), j = Math.floor(v), s = u-i, t = v-j, k = j*NX+i;
    if (lean) {
      const a = mix(ax,k,s,t), b = mix(az,k,s,t), l = Math.max(1e-6,Math.hypot(a,b));
      lean[0] = a/l; lean[1] = b/l;
    }
    return Math.hypot(mix(gx,k,s,t),mix(gz,k,s,t));
  }
  const lean = [0,0], mass = [0,0,0], middle = [0,0,0];
  // Each face is a plane through the middle of its mass, turned as the paint turns it. The mass stands out or back as a whole. All of them
  // come down to the same groove at the border: the mesh is too coarse for a step, which would turn into teeth, and for the small blocks.
  const turned = (n,to) => 2.5*((n[0]-.5)*to[0]*block[0]+(n[1]-.5)*.6*to[1]*block[1]+(n[2]-.5)*to[2]*block[0]);
  function carve(at) {
    const [x,y,z] = at, slope = slopeAt(x,z,lean);
    let much = smoothstep(slope,.9,2.2);
    for (const a of aids) if (much) much *= smoothstep(Math.hypot(a.x-x,a.z-z),.6,1.3);
    if (!much) return;
    const rift = blockAt(x/block[0]*.4+3,y/block[1]*.4+3,z/block[0]*.4+3,mass,middle)*block[1]/.4;
    const large = .19+.34*(mass[2]-.5)+.55*tilt*turned(mass,middle);
    const out = much*(Math.max(0,Math.min(.38,large))*smoothstep(rift,0,.3)-.27);
    at[0] -= lean[0]*out; at[2] -= lean[1]*out;
  }
  /** Which way the ground faced before that. */
  function facing(x,z) { const slope = slopeAt(x,z,lean,wideX,wideZ), l = Math.hypot(1,slope); return [-lean[0]*slope/l,1/l,-lean[1]*slope/l]; }
  return {step, carve, facing};
}
