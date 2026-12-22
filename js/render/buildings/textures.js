import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';

// Surface textures for buildings, painted in code from a fixed seed. Each sheet is worked like a painting:
// broad soft shapes first, then the planes of the material, then a few crisp marks (docs/VISUAL-STYLE.md).
// Every mark that crosses an edge is drawn again on the opposite side, so the sheets repeat without a seam.
// The ivy is a cut-out sheet of six leaf clusters and does not repeat. `relief` sets the surface normals.
const surfaces = {
  stoneWall: {relief:1.7}, // rendered fieldstone, seven courses per tile
  stone: {relief:1.1},     // bare rock for single blocks
  wood: {relief:.9},       // timber, grain running vertically
  thatch: {relief:1.1},    // straw running vertically
  ivy: {cutout:true},
};

const lerp = (a,b,t) => a+(b-a)*t;
const rgb = (c,k=1,a=1) => `rgba(${c.map(v=>Math.max(0,Math.min(255,Math.round(v*k)))).join()},${a})`;
const blend = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
function sheet(width,height=width) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  return canvas.getContext('2d',{willReadFrequently:true});
}
/**
 * Repeat a drawing across the edges it overlaps, so the sheet tiles. `draw` gets its own random source,
 * restarted for every copy: both halves of a mark cut by an edge must be the same mark.
 */
function wrap(ctx,size,x,y,reach,rand,draw) {
  const seed = rand()*2**32;
  for (const px of [x,x<reach ? x+size : x>size-reach ? x-size : null]) if (px!==null)
    for (const py of [y,y<reach ? y+size : y>size-reach ? y-size : null]) if (py!==null) {
      ctx.save(); ctx.translate(px,py); draw(mulberry32(seed)); ctx.restore();
    }
}
/** Blur across the wrapped edges by halving and doubling, which every browser supports. */
function soften(ctx,size,levels) {
  const pad = size/8, full = size+pad*2;
  let from = sheet(full).canvas;
  for (const x of [-size,0,size]) for (const y of [-size,0,size]) from.getContext('2d').drawImage(ctx.canvas,x+pad,y+pad);
  for (let i=1;i<levels*2+1;i++) {
    const n = full/2**(i<=levels ? i : levels*2-i), next = sheet(n);
    next.drawImage(from,0,0,n,n);
    from = next.canvas;
  }
  ctx.drawImage(from,-pad,-pad);
}
function polygon(ctx,points) {
  ctx.beginPath();
  points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
}
/** One loaded brush mark: a flat stroke with a few straight, irregular sides. */
function dab(ctx,w,h,angle,rand) {
  ctx.rotate(angle);
  polygon(ctx,[[-w/2,-h*(.1+.3*rand())],[-w*.2,-h*(.35+.2*rand())],[w*.32,-h*(.3+.2*rand())],[w/2,-h*.1*rand()],
    [w*(.3+.15*rand()),h*(.25+.25*rand())],[-w*.28,h*(.35+.2*rand())]]);
  ctx.fill();
}
/** Scatter brush marks: `size` and `angle` are [least, spread], `colors` are picked at random. */
function brush(ctx,size,rand,count,{colors,alpha,w,h,angle=[0,6.3]}) {
  for (let i=0;i<count;i++) {
    ctx.fillStyle = rgb(colors[Math.floor(rand()*colors.length)],.96+.08*rand(),alpha*(.6+.4*rand()));
    const l = w[0]+w[1]*rand(), t = h[0]+h[1]*rand(), turn = angle[0]+(rand()-.5)*angle[1];
    wrap(ctx,size,rand()*size,rand()*size,Math.max(l,t),rand,rand=>dab(ctx,l,t,turn,rand));
  }
}

/** A dry brush dragged once: bristles run side by side, pick up and give out at different points. */
function drag(ctx,size,x,y,l,t,angle,rand,color,alpha) {
  const n = Math.max(3,Math.round(t/(size/170)));
  wrap(ctx,size,x,y,l/2+t,rand,rand=>{
    ctx.rotate(angle);
    const bend = (rand()-.5)*t*.9, tone = .95+.1*rand();
    for (let i=0;i<n;i++) {
      const y0 = (i/n-.5)*t, h = t/n*(.7+.7*rand()), from = -l/2*(.55+.45*rand()), to = l/2*(.45+.55*rand());
      ctx.fillStyle = rgb(color,tone*(.95+.1*rand()),alpha*(.45+.55*rand()));
      ctx.beginPath(); ctx.moveTo(from,y0+h/2);
      ctx.quadraticCurveTo((from+to)/2,y0+bend,to,y0+h*.4); ctx.lineTo(to-h,y0+h);
      ctx.quadraticCurveTo((from+to)/2,y0+h+bend,from,y0+h/2); ctx.fill();
    }
  });
}
/** Many of them. Fields as for brush(). */
function drags(ctx,size,rand,count,{colors,alpha,w,h,angle}) {
  for (let i=0;i<count;i++) drag(ctx,size,rand()*size,rand()*size,w[0]+w[1]*rand(),h[0]+h[1]*rand(),
    angle[0]+(rand()-.5)*angle[1],rand,colors[Math.floor(rand()*colors.length)],alpha*(.55+.45*rand()));
}

// Warm taupe stone. All masonry shares this narrow range, so a wall reads as one mass.
const taupe = [166,139,113], cool = [143,125,124], pale = [212,184,147], umber = [106,82,63];
/** The planes of one dressed stone, inside a clip: a lit shoulder, a cooler flank and a worn corner or two. */
function planes(ctx,w,h,rand,s) {
  const lean = (rand()-.5)*h*.5, mid = h*(-.12+.3*rand());
  ctx.fillStyle = rgb(pale,1,.16+.2*rand());
  polygon(ctx,[[-w,-h],[w,-h],[w,mid+lean-h*.2],[w*.1,mid],[-w,mid-lean]]); ctx.fill();
  if (rand()<.75) {
    const side = rand()<.5 ? -1 : 1, x = side*w*(.12+.2*rand());
    ctx.fillStyle = rgb(cool,.8,.22+.2*rand());
    polygon(ctx,[[side*w,h],[x-side*w*.3,h],[x,h*.1],[side*w*.36,-h*.12],[side*w,-h*.25]]); ctx.fill();
  }
  for (let i=0;i<6;i++) {
    ctx.save();
    ctx.translate((rand()-.5)*w*.8,(rand()-.5)*h*.8);
    ctx.fillStyle = rgb(rand()<.5 ? pale : umber,1,.09+.12*rand());
    dab(ctx,w*(.3+.3*rand()),h*(.2+.3*rand()),(rand()-.5)*.9,rand);
    ctx.restore();
  }
}

const painters = {
  stoneWall(size,rand) {
    const ctx = sheet(size), height = sheet(size), s = size/1024;
    // Old lime render: broad warm and cool stains, then the sweep of the trowel.
    const render = blend(taupe,pale,.12);
    ctx.fillStyle = rgb(render); ctx.fillRect(0,0,size,size);
    height.fillStyle = 'rgb(150,150,150)'; height.fillRect(0,0,size,size);
    brush(ctx,size,rand,46,{colors:[pale,cool,[150,122,96],taupe],alpha:.34,w:[180*s,300*s],h:[110*s,180*s]});
    soften(ctx,size,5);
    brush(ctx,size,rand,240,{colors:[pale,taupe,umber],alpha:.09,w:[50*s,120*s],h:[18*s,46*s],angle:[0,1.2]});
    soften(ctx,size,1);

    // Squared stones in uneven courses. Taller ones are laid over two courses to break the lines.
    const rows = 7, share = Array.from({length:rows},()=>.75+.55*rand()), sum = share.reduce((a,b)=>a+b,0), tops = [0];
    for (const v of share) tops.push(tops.at(-1)+v*size/sum);
    const wave = (x,k)=>(Math.sin((x/size+k*.37)*Math.PI*2)*10+Math.sin((x/size*2+k*.71)*Math.PI*2)*7)*s;
    const stones = [];
    const lay = (x0,y0,x1,y1,k0,k1)=>{
      const x = (x0+x1)/2, y = (y0+y1)/2, gap = (2.5+3*rand())*s, w = x1-x0-gap*2, h = y1-y0-gap*2, least = Math.min(w,h);
      const points = [];
      for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        // Most corners are nearly square, a few are broken well back.
        const cut = least*(rand()<.28 ? .2+.2*rand() : .04+.07*rand()), px = a*(w/2-rand()*6*s), py = b*(h/2-rand()*5*s);
        const pair = [[px-a*cut,py],[px,py-b*cut*(.6+.7*rand())]];
        points.push(...(a*b>0 ? pair.reverse() : pair));
      }
      // Between the corners the outline wanders, with a bite out of it here and there.
      const corners = points.map(([px,py])=>[px,py+wave(x+px,py<0 ? k0 : k1)]), sides = corners.map(([px,py],i)=>{
        const [nx,ny] = corners[(i+1)%8], l = Math.hypot(nx-px,ny-py), n = Math.max(1,Math.round(l/(22*s)));
        return Array.from({length:n+1},(_,k)=>{
          const t = k/n, off = k%n ? (rand()<.13 ? 6+9*rand() : (rand()-.35)*6)*s : 0; // inwards
          return [lerp(px,nx,t)-(ny-py)/l*off,lerp(py,ny,t)+(nx-px)/l*off];
        });
      });
      stones.push({x,y,w,h,points:corners,sides,rim:sides.flatMap(q=>q.slice(0,-1)),
        tint:blend(blend(taupe,rand()<.22 ? cool : [172,147,118],.55*rand()),umber,.1*rand()), lift:176+44*rand()});
    };
    for (let j=0;j<rows;j++) {
      const h = tops[j+1]-tops[j], widths = [];
      for (let total=0;total<size;) { const w = Math.min(h,150*s)*(.95+1.05*rand()); widths.push(w); total += w; }
      const k = size/widths.reduce((a,b)=>a+b,0);
      let x = rand()*size;
      for (const width of widths) { lay(x%size,tops[j],x%size+width*k,tops[j+1],j,(j+1)%rows); x += width*k; }
    }
    for (let i=0;i<7;i++) {
      const j = Math.floor(rand()*(rows-1)), x = (i+.6*rand())/7*size, w = (125+60*rand())*s;
      lay(x,tops[j]+14*s,x+w,tops[j+2]-(10+40*rand())*s,j,(j+2)%rows);
    }
    const each = (target,draw)=>{ for (const q of stones) wrap(target,size,q.x,q.y,Math.max(q.w,q.h)/2+36*s,rand,r=>draw(q,r)); };
    // Later stones cover earlier ones, so each brings its own joint. Every side gets a different width and
    // depth, and some none at all, so no block is outlined.
    for (const q of stones) {
      const reach = Math.max(q.w,q.h)/2+36*s;
      wrap(ctx,size,q.x,q.y,reach,rand,r=>{
        polygon(ctx,q.rim);
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.lineWidth = 20*s; ctx.strokeStyle = rgb(umber,1.15,.15); ctx.stroke();
        // A loaded brush: the line swells, thins and lifts off again.
        const trace = (side,width,color,from=0,to=1) => {
          const n = side.length-1, a = Math.floor(from*n), b = Math.max(a+1,Math.ceil(to*n));
          for (let k=a;k<b;k++) {
            ctx.beginPath(); ctx.moveTo(...side[k]); ctx.lineTo(...side[k+1]);
            ctx.lineWidth = width*(.35+1.1*r())*s; ctx.strokeStyle = color; ctx.stroke();
          }
        };
        for (const side of q.sides) {
          const low = side[0][1]+side.at(-1)[1]>q.h*.4, deep = r();
          if (deep>.2) trace(side,low ? 13 : 6,rgb(umber,.84,.24+.42*deep),r()*.3,.7+.3*r());
        }
        polygon(ctx,q.rim);
        ctx.fillStyle = rgb(q.tint); ctx.fill();
        ctx.clip();
        planes(ctx,q.w,q.h,r,s);
        // Light catches the upper and left edges, in broken touches.
        q.sides.forEach((side,i)=>{
          const lit = side[0][1]+side.at(-1)[1]<-q.h*.5 || side[0][0]+side.at(-1)[0]<-q.w*.6;
          if (lit && r()<.62) trace(side,9,rgb(pale,1.06,.34+.3*r()),r()*.5,.5+.5*r());
          else if (!lit && r()<.6) trace(side,12,rgb(cool,.74,.26),r()*.4,.6+.4*r());
        });
      });
      wrap(height,size,q.x,q.y,reach,rand,()=>{
        polygon(height,q.rim);
        height.lineWidth = 9*s; height.strokeStyle = 'rgb(92,92,92)'; height.stroke();
        height.fillStyle = rgb([q.lift,q.lift,q.lift]); height.fill();
      });
    }
    // Broad strokes run across several stones and tie them together.
    brush(ctx,size,rand,90,{colors:[pale,cool,[150,116,86],umber],alpha:.15,w:[90*s,190*s],h:[36*s,80*s],angle:[-.2,1.3]});
    drags(ctx,size,rand,150,{colors:[pale,pale,[158,120,88],cool,umber],alpha:.24,w:[60*s,130*s],h:[16*s,40*s],angle:[-.35,1.5]});
    drags(ctx,size,rand,16,{colors:[[128,122,72]],alpha:.2,w:[50*s,80*s],h:[14*s,26*s],angle:[1.4,.9]}); // lichen
    // Render still clings to many of the joints, so the drawing of the wall comes and goes.
    each(ctx,(q,r)=>{
      if (r()>.62) return;
      for (let i=0;i<3;i++) {
        const [px,py] = q.points[Math.floor(r()*8)], along = Math.abs(py)>q.h*.3 ? (r()-.5)*.3 : 1.5+(r()-.5)*.3;
        ctx.save(); ctx.translate(px*(.5+.5*r()),py);
        ctx.fillStyle = rgb(blend(render,pale,.25*r()),.97,.72);
        dab(ctx,(46+80*r())*s,(15+22*r())*s,along,r);
        ctx.restore();
      }
    });
    // A few chipped arrises catch the light.
    each(ctx,(q,r)=>{
      if (r()>.42) return;
      const [px,py] = q.points[Math.floor(r()*4)];
      ctx.translate(px*.86,py*.8);
      ctx.fillStyle = rgb(pale,1.08,.5);
      dab(ctx,(16+26*r())*s,(5+8*r())*s,(r()-.5)*.8,r);
    });
    soften(height,size,2);
    return {color:ctx, height};
  },
  stone(size,rand) {
    const ctx = sheet(size), s = size/1024;
    ctx.fillStyle = rgb(taupe); ctx.fillRect(0,0,size,size);
    brush(ctx,size,rand,50,{colors:[pale,cool,taupe,[151,127,103]],alpha:.32,w:[200*s,300*s],h:[120*s,160*s]});
    soften(ctx,size,4);
    // Uneven dressed planes with softened wear, then a few chips.
    brush(ctx,size,rand,120,{colors:[pale,cool,taupe,umber],alpha:.2,w:[110*s,190*s],h:[50*s,110*s],angle:[.3,1.5]});
    soften(ctx,size,1);
    brush(ctx,size,rand,60,{colors:[pale,taupe,cool],alpha:.26,w:[40*s,110*s],h:[14*s,30*s],angle:[.2,1.2]});
    drags(ctx,size,rand,150,{colors:[pale,pale,cool,[158,122,90],umber],alpha:.32,w:[70*s,150*s],h:[20*s,46*s],angle:[-.4,1.7]});
    drags(ctx,size,rand,26,{colors:[umber],alpha:.42,w:[30*s,70*s],h:[6*s,9*s],angle:[.5,2.4]}); // nicks
    drags(ctx,size,rand,12,{colors:[[128,122,72]],alpha:.2,w:[60*s,80*s],h:[18*s,30*s],angle:[1.2,1.4]});
    return {color:ctx};
  },
  wood(size,rand) {
    const ctx = sheet(size), s = size/1024, base = [135,107,87], light = [181,149,119], dark = [90,68,57];
    const lengthwise = [Math.PI/2,.05];
    ctx.fillStyle = rgb(base); ctx.fillRect(0,0,size,size);
    const violet = [117,98,100], amber = [164,122,88];
    // Quiet planes the width of a brush, warm over cool.
    brush(ctx,size,rand,70,{colors:[light,dark,violet,amber],alpha:.3,w:[380*s,420*s],h:[60*s,110*s],angle:lengthwise});
    soften(ctx,size,4);
    drags(ctx,size,rand,130,{colors:[light,violet,amber,dark,violet,violet],alpha:.38,w:[170*s,330*s],h:[24*s,58*s],angle:[Math.PI/2,.1]});
    drags(ctx,size,rand,60,{colors:[light,amber],alpha:.4,w:[60*s,150*s],h:[8*s,18*s],angle:[Math.PI/2,.22]});
    // Grain gathers in loose groups that taper out and leaves calm wood between them.
    const line = (x,y,l,w,color)=>wrap(ctx,size,x,y,l/2+20*s,rand,r=>{
      const sway = (r()-.5)*18*s;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(0,-l/2);
      ctx.quadraticCurveTo(w+sway,-l*.1,0,l/2); ctx.quadraticCurveTo(-w+sway,-l*.1,0,-l/2); ctx.fill();
    });
    for (let g=0;g<9;g++) {
      const x = (g+.8*rand())/9*size, y = rand()*size, n = 1+Math.floor(rand()*3);
      for (let i=0;i<n;i++) line((x+i*(9+9*rand())*s)%size,(y+(rand()-.5)*160*s+size)%size,(230+460*rand())*s,(2+4*rand())*s,rgb(dark,.9,.3+.28*rand()));
    }
    for (let i=0;i<9;i++) { // an occasional pale split with a dark heart
      const x = rand()*size, y = rand()*size, l = (120+220*rand())*s;
      line(x,y,l,9*s,rgb(light,1.08,.6)); line((x+5*s)%size,y,l*.85,4*s,rgb(dark,.62,.72));
    }
    for (let i=0;i<3;i++) wrap(ctx,size,rand()*size,rand()*size,90*s,rand,r=>{
      const k = (11+8*r())*s;
      for (const [q,c,a] of [[3.1,dark,.1],[2.1,light,.2],[1.35,dark,.3],[.75,dark,.62]]) {
        ctx.fillStyle = rgb(c,q<1 ? .7 : 1,a);
        ctx.beginPath(); ctx.ellipse(0,0,k*q*.62,k*q*1.35,.06,0,7); ctx.fill();
      }
    });
    return {color:ctx};
  },
  thatch(size,rand) {
    const ctx = sheet(size), s = size/1024, base = [174,124,72], light = [216,166,100], dark = [122,82,48];
    ctx.fillStyle = rgb(base,.94); ctx.fillRect(0,0,size,size);
    brush(ctx,size,rand,50,{colors:[light,dark,base,[150,112,76]],alpha:.28,w:[240*s,300*s],h:[90*s,150*s],angle:[Math.PI/2,.5]});
    soften(ctx,size,4);
    // Flattened handfuls of straw, each one leaf-shaped touch with a shaded root and a lit tip. Downhill is up here.
    const tones = [light,base,[192,134,74],[150,104,62],[205,150,84],[166,130,80]];
    for (let i=0;i<360;i++) {
      const l = (130+150*rand())*s, w = (30+42*rand())*s, c = tones[Math.floor(rand()*tones.length)], turn = (rand()-.5)*.5;
      wrap(ctx,size,rand()*size,rand()*size,l*.6+w,rand,r=>{
        ctx.rotate(turn);
        const lean = (r()-.5)*w, leaf = (k,dy) => {
          ctx.beginPath(); ctx.moveTo(0,l/2);
          ctx.bezierCurveTo(-w*k,l*.2,-w*k+lean,-l*.3+dy,lean*1.4,-l/2+dy);
          ctx.bezierCurveTo(w*k*.8+lean,-l*.34+dy,w*k,l*.1,0,l/2); ctx.fill();
        };
        ctx.fillStyle = rgb(dark,.85,.3); leaf(.6,-9*s);
        const g = ctx.createLinearGradient(0,l/2,0,-l/2);
        g.addColorStop(0,rgb(c,.86,0)); g.addColorStop(.45,rgb(c,.95,.6)); g.addColorStop(1,rgb(c,1.07,.92));
        ctx.fillStyle = g; leaf(.56,0);
      });
    }
    drags(ctx,size,rand,130,{colors:[light,dark,[226,180,116]],alpha:.36,w:[70*s,130*s],h:[8*s,14*s],angle:[Math.PI/2,.45]});
    return {color:ctx};
  },
  // Six sprays of lobed leaves over their own shade. Drawn on black, which cutOut() then removes.
  ivy(size,rand) {
    const ctx = sheet(size), w = size/3, h = size/2;
    ctx.fillStyle = '#000'; ctx.fillRect(0,0,size,size);
    // Five broad lobes: [direction from the tip, length, half width]. Their flanks swell before they meet.
    const lobes = [[0,1.02,.62],[1.12,.92,.58],[-1.12,.92,.58],[2.2,.66,.6],[-2.2,.66,.6]];
    const rim = Array.from({length:61},(_,i)=>{
      const turn = i/60*Math.PI*2;
      const r = Math.max(.36,...lobes.map(([at,long,half])=>{
        const off = Math.abs(Math.atan2(Math.sin(turn-at),Math.cos(turn-at)))/half;
        return off<1 ? long*(1-.6*off**1.35) : 0;
      }));
      return [Math.sin(turn)*r,-Math.cos(turn)*r];
    });
    const shape = (r,half)=>polygon(ctx,(half ? rim.slice(0,31) : rim).map(([x,y])=>[x*r,y*r]));
    const leaf = (r,tint)=>{
      ctx.fillStyle = rgb(tint); shape(r); ctx.fill();
      ctx.fillStyle = rgb(blend(tint,[70,74,42],.42)); shape(r,true); ctx.fill();   // the half turned from the light
      ctx.strokeStyle = rgb(blend(tint,[222,200,120],.45),1,.55); ctx.lineWidth = Math.max(1,r*.035);
      ctx.beginPath(); ctx.moveTo(0,-r*.85); ctx.lineTo(0,r*.3);
      for (const q of [-1,1]) { ctx.moveTo(0,r*.12); ctx.lineTo(q*r*.62,-r*.28); }
      ctx.stroke();
    };
    const greens = [[126,124,58],[144,137,62],[108,113,56],[168,150,70],[137,121,56]];
    for (let k=0;k<6;k++) {
      const cx = (k%3+.5)*w, cy = (Math.floor(k/3)+.5)*h, count = 12;
      for (let i=0;i<count;i++) {
        const front = i/count, a = i*2.4+rand()*.8, d = (1-front*.55)*w*.27, r = w*(.145+.065*rand())*(.85+.3*front);
        ctx.save(); ctx.translate(cx+Math.cos(a)*d,cy+Math.sin(a)*d*1.3); ctx.rotate(Math.PI+(rand()-.5)*1.5);
        leaf(r,blend([62,66,38],greens[Math.floor(rand()*greens.length)],Math.min(1,.25+1.1*front)));
        ctx.restore();
      }
    }
    return {color:ctx};
  },
};

/** Slopes from a height image, or from the lightness of a painting that has none. Reads wrap round the edges. */
function normalMap(image,size,strength) {
  const small = sheet(size); // softened, so brush marks tilt the surface instead of roughening it
  small.drawImage(image,0,0,size,size);
  soften(small,size,1);
  const src = small.getImageData(0,0,size,size).data, out = new Uint8Array(size*size*4);
  const at = (x,y)=>{ const i = (((y+size)%size)*size+(x+size)%size)*4; return (src[i]*.35+src[i+1]*.5+src[i+2]*.15)/255; };
  const k = strength*size/512;
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    // Rows are flipped on upload together with the colour map, so +v runs up the image.
    const dx = (at(x-1,y)-at(x+1,y))*k, dy = (at(x,y+1)-at(x,y-1))*k, l = 127/Math.hypot(dx,dy,1), i = ((size-1-y)*size+x)*4;
    out[i] = 128+dx*l; out[i+1] = 128+dy*l; out[i+2] = 128+l; out[i+3] = 255;
  }
  const map = new THREE.DataTexture(out,size,size);
  map.magFilter = THREE.LinearFilter;
  return map;
}
/** Turn the black backing into transparency and carry leaf colour under the soft edge. */
function cutOut(ctx,size) {
  const image = ctx.getImageData(0,0,size,size), d = image.data;
  for (let i=0;i<d.length;i+=4) {
    const peak = Math.max(d[i],d[i+1],d[i+2]), a = Math.min(1,Math.max(0,(peak-14)/34));
    d[i+3] = Math.round(a*255);
    if (a<1) { const lift = Math.min(6,48/Math.max(8,peak)); d[i] = Math.max(d[i]*lift,46); d[i+1] = Math.max(d[i+1]*lift,48); d[i+2] = Math.max(d[i+2]*lift,20); }
  }
  ctx.putImageData(image,0,0);
}

/** One finished sheet: its colour and, for solid surfaces, its normals. */
export function paintSurface(id,size=1024,anisotropy=8) {
  const {relief,cutout} = surfaces[id];
  const {color,height} = painters[id](size,mulberry32(4711));
  if (cutout) cutOut(color,size);
  const map = new THREE.CanvasTexture(color.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const set = {map, normalMap:relief ? normalMap((height || color).canvas,size/2,relief) : null};
  for (const t of [set.map,set.normalMap]) if (t) {
    if (!cutout) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
  }
  return set;
}

/** Shared materials for every building in one renderer. */
export function buildingMaterials(reduced,anisotropy=8) {
  const lambert = o => new THREE.MeshLambertMaterial({vertexColors:true,...o});
  const materials = {
    stoneWall:lambert(), stone:lambert(), wood:lambert(),
    thatch:lambert({side:THREE.DoubleSide}),                      // loose straw is seen from behind at the ends
    ivy:lambert({side:THREE.DoubleSide, alphaTest:.45}),
    plain:lambert({side:THREE.DoubleSide}),                       // iron, cloth and glazing bars
    glow:new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.DoubleSide}), // window panes, coals and lamps
  };
  // Leaves are lit by the normal they are given, whichever side is seen.
  materials.ivy.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  for (const id of Object.keys(surfaces)) Object.assign(materials[id],paintSurface(id,reduced ? 512 : 1024,anisotropy));
  return {materials, dispose() {
    for (const m of Object.values(materials)) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); }
  }};
}
