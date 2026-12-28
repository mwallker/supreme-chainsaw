// The rock of steep ground. vfx/cliffs.js explains how the paint and the relief belong together.
import { SUNBEAM } from './sunbeam.glsl.js';

export const cliffHead = (keep, roam, span) => /* glsl */ `
  varying vec3 cliffAt, cliffUp, cliffWall;
  varying float cliffLit;
  uniform vec3 cliffFire;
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
      vec3 c = cell+vec3(i,j,k), h = cliffHash(c), d = c+${keep}+${roam}*h-p;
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
    float size = often/${span.toFixed(2)};
    return textureGrad(cliffRock,vec2(dot(p,along),p.y)*size+shift,vec2(dot(dx,along),dx.y)*size,vec2(dot(dy,along),dy.y)*size)*2.-1.;
  }
`;

export const cliffPaint = (span) => /* glsl */ `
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
        const float size = 1./${span.toFixed(2)};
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
        totalEmissiveRadiance = totalEmissiveRadiance*(1.-cliff)+cliffFire*cliffLit*diffuseColor.rgb*cliff*(1.+.9*rock.b+.5*(mass.y-.5));
      }
    }
  }
`;

export const cliffSunbeam = /* glsl */ `${SUNBEAM}
directLight.color *= 1.-cliff*(1.-smoothstep(-.10,.42,dot(normalize(cliffWall),cliffSun)));`;

export const cliffNormal = /* glsl */ `#include <normal_fragment_maps>
if (cliff>0.) normal = normalize(mix(normal,mat3(viewMatrix)*cliffBend,cliff));`;
