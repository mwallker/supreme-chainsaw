import * as THREE from 'three';

// The rock of steep ground, laid over the paint of any land. Ground is painted from above, which would smear down a wall. Here the wall is cut
// into blocks in space instead, so they keep their size on every face and go round its corners. The slope decides pixel by pixel where the
// turf ends, and strokes fray that edge.

/** What `cliff` of a palette leaves out. */
const PLAIN = {block:[.95,.62], tilt:.62, crack:1, bands:0, ledge:['#ffffff',0]};

// The middle of a block lies somewhere in its cell, but not near the sides. The paint and the relief have to agree on that.
const KEEP = .16, ROAM = 1-2*KEEP;
const SUNBEAM = 'getDirectionalLightInfo( directionalLight, directLight );';

const glsl = `
  varying vec3 cliffAt, cliffUp;
  varying float cliffLevel;
  uniform sampler2D cliffStrokes;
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
  /** Strokes in the plane that a wall faces. The gradients are given, for this is called inside of a branch. */
  vec3 cliffStroke(vec3 p, vec3 w, vec3 dx, vec3 dy, vec2 scale) {
    return w.x*textureGrad(cliffStrokes,p.zy*scale,dx.zy*scale,dy.zy*scale).rgb
         + w.y*textureGrad(cliffStrokes,p.xz*scale,dx.xz*scale,dy.xz*scale).rgb
         + w.z*textureGrad(cliffStrokes,p.xy*scale+.37,dx.xy*scale,dy.xy*scale).rgb-.5;
  }
`;

const paint = `
  float cliff = 0.;
  vec3 cliffBend = vec3(0.,1.,0.);
  {
    vec3 at = cliffAt, face = normalize(cliffUp), dx = dFdx(at), dy = dFdy(at);
    float px = max(length(dx),length(dy)), grain = fwidth(cliffLevel); // metres, and the same for the slope
    bool pink = groundTone.r>.7 && groundTone.g<.02 && groundTone.b>.35;
    // On turf the slope from before the wall was carved counts, or grass would grow on every shelf. Bare stone goes by its shape.
    float bare = mix(1.,face.y-.14,groundTone.a);
    if (min(cliffLevel,bare)<.93 && at.y>-.02 && !pink) {
      vec3 w = pow(abs(face),vec3(4.));
      w /= w.x+w.y+w.z;
      vec3 broad = cliffStroke(at,w,dx,dy,vec2(.23,.31)), fine = cliffStroke(at,w,dx,dy,vec2(.71,.93));
      float dab = broad.r+.5*broad.g+.3*fine.r;
      float low = at.y-groundCover.b, high = groundCover.a-at.y; // metres above the foot and below the crest
      // Turf hangs over the crest in tongues, and creeps up the foot.
      float fray = .16*broad.r+.13*broad.g+.10*fine.g+.05*fine.b;
      float limit = .70+fray, soft = .012+.5*grain;
      // At the foot the wall ends where it does now.
      float level = min(bare,mix(max(cliffLevel,face.y),cliffLevel,smoothstep(.12,.5,low)));
      cliff = (1.-smoothstep(limit-soft,limit+soft,level))*smoothstep(-.02,.06,at.y);
      if (cliff>0.) {
        // The rock comes in large masses, and each of them breaks into blocks of its own. Bend their borders a little, as strokes do.
        vec3 q = at*cliffBlock+.10*vec3(broad.r,broad.g,-broad.r)+.05*fine;
        vec3 mass, edge, own, border;
        float rift = cliffBlockAt(q*.40+3.,mass,edge)/(.40*cliffBlock.y);
        float gap = cliffBlockAt(q+mass*7.,own,border)/cliffBlock.y;
        // Most blocks only turn their face, and a few stand apart from their neighbours.
        float apart = smoothstep(.45,.95,own.z+.7*broad.b+.3*fine.r);
        float bevel = 1.-smoothstep(0.,.07,gap), shelf = 1.-smoothstep(0.,.15,rift);
        vec3 bend = normalize(face+cliffTilt*(1.1*(mass-.5)+.95*(own-.5)+.35*fine)+(.22+.5*apart)*bevel*border+.6*shelf*edge);
        cliffBend = bend;
        float up = smoothstep(-.36,.60,bend.y+.34*dab);
        vec3 stone = mix(cliffTone[0],cliffTone[1],up);
        stone = mix(stone,cliffTone[2],smoothstep(.12,.46,broad.g+.5*fine.r+.7*(mass.x-.5))*(.2+.45*up));
        stone *= (.84+.20*own.y+.18*mass.y)*(1.+.34*dab+.20*fine.g+.14*fine.b);
        // Layers of the same stone that differ in tone.
        float layer = at.y*3.1+.5*sin(at.x*.7+at.z*.5)+.5*broad.r;
        stone *= 1.+cliffBands*(cliffHash(vec3(floor(layer),3.,7.)).x-.5);
        // An upper edge catches the light, and what hangs over keeps it off.
        float shown = 1.-smoothstep(.012,.06,px);
        stone *= 1.+(.12+.3*apart)*bevel*smoothstep(-.1,.7,border.y)+.34*shelf*smoothstep(0.,.8,edge.y);
        stone *= 1.-(.08+.3*apart)*bevel*smoothstep(.1,.8,-border.y)-.34*shelf*smoothstep(0.,.8,-edge.y);
        // Cracks: deep ones between some masses, short ones between the blocks that stand apart.
        float deep = (1.-smoothstep(.0,.026+px,rift))*smoothstep(-.12,.16,broad.b+.5*fine.g+.5*(mass.z-.5));
        float seam = (1.-smoothstep(.0,.012+px,gap))*apart*shown;
        stone *= 1.-cliffCrack*max(.72*deep,.58*seam);
        // Snow, moss or dust lies on the shelves, and gathers near the crest and the foot.
        float near = 1.-smoothstep(.1,.9,min(low,high));
        float lies = max((1.-smoothstep(.02,.20,rift))*smoothstep(.25,.7,edge.y),.8*(1.-smoothstep(.0,.13,gap))*smoothstep(.35,.8,border.y)*apart);
        float rest = smoothstep(.44,.80,lies+.55*smoothstep(.25,.7,bend.y)+.22*near+.45*broad.g+.35*fine.g);
        stone = mix(stone,mix(stone*1.6,vec3(1.),.35)*cliffLedge.rgb*(1.+.4*dab+.3*fine.b),rest*cliffLedge.a);
        // The foot stands in the shade of what grows there, and the crest throws a narrow one.
        stone *= mix(.58,1.,smoothstep(-.02,.55,low+.3*dab));
        stone *= mix(.55,1.,smoothstep(.0,.12,limit-level));
        // Light that the ground gives back to the side away from the sun.
        stone *= 1.+1.3*smoothstep(.25,-.35,dot(face,cliffSun));
        diffuseColor.rgb = mix(diffuseColor.rgb,max(stone,vec3(.004)),cliff);
        totalEmissiveRadiance *= 1.-cliff;
      }
    }
  }
`;

/**
 * Call the result from the onBeforeCompile of a ground material, after groundPaint and its own paint. The fragment shader then has `cliff`,
 * how much of a pixel is bare rock. `sun` points from the ground towards the light.
 */
export function cliffFaces({rock,cliff}, strokes, sun) {
  const {shade,light,vein,block,tilt,crack,bands,ledge} = {...PLAIN,...cliff}, tint = new THREE.Color(rock);
  const uniforms = {
    cliffStrokes:{value:strokes}, cliffTone:{value:[shade,light,vein].map(c=>new THREE.Color(c).multiply(tint))},
    cliffBlock:{value:new THREE.Vector3(1/block[0],1/block[1],1/block[0])}, cliffSun:{value:sun.clone().normalize()},
    cliffLedge:{value:new THREE.Vector4(...new THREE.Color(ledge[0]).toArray(),ledge[1])},
    cliffTilt:{value:tilt}, cliffCrack:{value:crack}, cliffBands:{value:bands},
  };
  return shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = 'attribute float groundLevel; varying vec3 cliffAt, cliffUp; varying float cliffLevel;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncliffAt = position; cliffUp = normal; cliffLevel = groundLevel;');
    shader.fragmentShader = glsl+shader.fragmentShader.replace('#include <alphamap_fragment>',`${paint}\n#include <alphamap_fragment>`)
      // Where the wall itself turns away from the sun, no bent face may catch it.
      .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin).replace(SUNBEAM,`${SUNBEAM}
        directLight.color *= 1.-cliff*(1.-smoothstep(.03,.2,dot(normalize(cliffUp),cliffSun)));`)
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
 * wall stays as it is, and so it does where `rugged` says that a point lies deep inside of a mountain. `coarse` takes fewer points. `level(x,z)` tells how level the ground was before that, as the height of its normal: 1 on a plain and 0 on a wall.
 */
export function wallRelief({S,NX,NZ,h}, {cliff} = {}, {aids = [], rugged = null, coarse = false} = {}) {
  const {block,tilt} = {...PLAIN,...cliff}, {smoothstep} = THREE.MathUtils;
  const gx = new Float32Array(NX*NZ), gz = new Float32Array(NX*NZ), along = new Uint8Array(NX*NZ).fill(1), across = new Uint8Array(NX*NZ).fill(1);
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i, a = Math.max(0,i-1), b = Math.min(NX-1,i+1), c = Math.max(0,j-1), d = Math.min(NZ-1,j+1);
    gx[k] = (h[j*NX+b]-h[j*NX+a])/((b-a)*S); gz[k] = (h[d*NX+i]-h[c*NX+i])/((d-c)*S);
  }
  // Points lie closer together the more a side rises, and far enough apart along the wall. Under water nothing is carved.
  const parts = (k,n) => {
    if (Math.max(h[k],h[n])<=0 || (rugged && Math.min(rugged[k],rugged[n])>.6)) return 1;
    const slope = Math.min(Math.hypot(gx[k],gz[k]),Math.hypot(gx[n],gz[n])), rise = Math.abs(h[k]-h[n]);
    if (Math.max(Math.hypot(gx[k],gz[k]),Math.hypot(gx[n],gz[n]))<.9) return 1;
    // Mountains are the largest part of a campaign level, and nobody comes close to them: fewer do there.
    return coarse || (rugged && Math.max(rugged[k],rugged[n])>.1) ? Math.max(slope>2.6 ? 2 : 1, rise>2.2 ? 16 : rise>1.1 ? 8 : rise>.55 ? 4 : rise>.27 ? 2 : 1)
      : Math.max(slope>1.6 ? 4 : slope>.9 ? 2 : 1, rise>1.4 ? 16 : rise>.7 ? 8 : rise>.35 ? 4 : rise>.2 ? 2 : 1);
  };
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i;
    if (i<NX-1) along[k] = parts(k,k+1);
    if (j<NZ-1) across[k] = parts(k,k+NX);
  }
  // A wall is carved straight into the hill. Which way that is must not change quickly, or the points would cross each other behind a corner.
  const inX = calm(gx), inZ = calm(gz);
  function calm(list) {
    let from = list;
    for (let pass=0;pass<3;pass++) {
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
  function slopeAt(x,z,lean) {
    const u = Math.min(NX-1.001,x/S), v = Math.min(NZ-1.001,z/S), i = Math.floor(u), j = Math.floor(v), s = u-i, t = v-j, k = j*NX+i;
    if (lean) {
      const a = mix(inX,k,s,t), b = mix(inZ,k,s,t), l = Math.max(1e-6,Math.hypot(a,b));
      lean[0] = a/l; lean[1] = b/l;
    }
    return Math.hypot(mix(gx,k,s,t),mix(gz,k,s,t));
  }
  const lean = [0,0], mass = [0,0,0], own = [0,0,0], middle = [0,0,0], way = [0,0,0];
  // Each face is a plane through the middle of its block, turned as the paint turns it. The mass stands out or back as a whole. All of them
  // come down to the same groove at the border: the mesh is too coarse for a step, which would turn into teeth.
  const turned = (n,to,scale) => (n[0]-.5)*to[0]*block[0]*scale+(n[1]-.5)*.6*to[1]*block[1]*scale+(n[2]-.5)*to[2]*block[0]*scale;
  function carve(at) {
    const [x,y,z] = at, slope = slopeAt(x,z,lean);
    let much = smoothstep(slope,.9,2.2);
    for (const a of aids) if (much) much *= smoothstep(Math.hypot(a.x-x,a.z-z),.6,1.3);
    if (!much) return;
    const qx = x/block[0], qy = y/block[1], qz = z/block[0];
    const rift = blockAt(qx*.4+3,qy*.4+3,qz*.4+3,mass,middle)*block[1]/.4;
    const gap = blockAt(qx+mass[0]*7,qy+mass[1]*7,qz+mass[2]*7,own,way)*block[1];
    const large = .19+.34*(mass[2]-.5)+.55*tilt*turned(mass,middle,2.5), small = .05+.14*(own[2]-.5)+.6*tilt*turned(own,way,1);
    const out = much*(Math.max(0,Math.min(.38,large))*smoothstep(rift,0,.3)+Math.max(-.05,Math.min(.11,small))*smoothstep(gap,0,.16)-.30);
    at[0] -= lean[0]*out; at[2] -= lean[1]*out;
  }
  return {along, across, carve, level:(x,z) => 1/Math.hypot(1,slopeAt(x,z))};
}
