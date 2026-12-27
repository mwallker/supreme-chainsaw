import * as THREE from 'three';

// As in the freeze transition, the front crosses a fixed field. Only the
// arrival time and cooling affect coverage. The grain never moves.
function scorch(origin, noiseMap, age) {
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { noiseMap, age, seed: { value: new THREE.Vector2(origin.x, origin.z) } },
      vertexShader: `
        varying vec2 ground;
        void main() {
          ground = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 ground;
        uniform vec2 seed;
        uniform sampler2D noiseMap;
        uniform float age;
        void main() {
          vec2 uv = ground+seed;
          vec3 broad = texture2D(noiseMap,uv*.049).rgb-.5;
          vec3 grain = texture2D(noiseMap,uv*.19+broad.xy*.012).rgb-.5;
          float grit = texture2D(noiseMap,uv*.63).r-.5;
          float arrival = length(ground)*(1.+.38*broad.r+.19*grain.g+.08*grit);
          float front = 1.-1.08*pow(max(0.,1.-age*4.5),3.);
          float coverage = smoothstep(arrival-.08,arrival+.08,front)*(1.-smoothstep(.85,1.,length(ground)));
          float ash = 1.-smoothstep(.19,.74,arrival);
          float heat = 1.-smoothstep(.16,.55,age);
          float seam = 1.-smoothstep(0.,.052,abs(grain.r+.41*grit));
          vec3 color = vec3(.115,.073,.065)*(.91+.55*grain.b+.48*grit);
          color += vec3(1.,.32,.04)*heat*seam*smoothstep(.04,.44,broad.g);
          gl_FragColor = vec4(color,coverage*ash*.86*(1.-smoothstep(.35,1.,age)));
        }`
    }));
  mark.renderOrder = -1;
  return mark;
}

// Small fires thrown out around the burst. They go out with the effect, so they
// never read as burning ground.
function licks(origin, noiseMap, age, thick, colors, count) {
  const fires = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).translate(0,.5,0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { noiseMap, age, thick, ...colors },
    vertexShader: `
      uniform float age, thick;
      varying vec2 at;
      varying float id;
      void main() {
        at = vec2(position.x*2.,position.y);
        id = float(gl_InstanceID);
        vec4 root = modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        float size = length(modelMatrix[0].xyz)*length(instanceMatrix[0].xyz);
        float born = .05+.012*mod(id*5.,7.);
        size *= smoothstep(born,born+.12,age)*(1.-smoothstep(.62,.95,age))*smoothstep(0.,.3,thick);
        vec3 right = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
        vec3 lift = normalize(vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])+vec3(0.,.8,0.));
        root.xyz += (right*position.x*1.7+lift*(position.y*1.35-.08))*size;
        gl_Position = projectionMatrix*viewMatrix*root;
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float age;
      uniform vec3 hot, body, edge;
      varying vec2 at;
      varying float id;
      void main() {
        vec2 uv = vec2(at.x*3.2+id*7.3,at.y*2.4-age*8.);
        vec2 warp = texture2D(noiseMap,uv*.6/128.).gb-.5;
        float n = texture2D(noiseMap,(uv+warp*1.6)/128.).r-.5;
        float fine = texture2D(noiseMap,(uv*2.6+warp*3.)/128.).g-.5;
        float x = abs(at.x+(.5*warp.x+.3*n)*at.y);
        // Several tongues share a rounded, ragged foot.
        float comb = texture2D(noiseMap,vec2(at.x*3.4+id*3.7,id*5.3-age*2.)/128.).b-.5;
        float d = .6-.9*x*x-.62*at.y*(1.-1.6*comb)-2.3*x*at.y+(.2+.7*at.y)*n+.34*fine;
        d = min(d,2.6*(at.y-.17*at.x*at.x-.05-.12*fine));
        d = min(d,2.*(1.-abs(at.x)));
        d = min(d,3.*(1.-at.y));
        vec3 color = mix(edge,body,smoothstep(.08,.26,d));
        color = mix(color,hot,smoothstep(.3,.52,d))*1.2;
        gl_FragColor = vec4(color,smoothstep(.0,.1,d)*.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }), count);
  const spot = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = i*2.4 + origin.x + .8*Math.sin(i*5.1), reach = (i%4 ? .88 : .5) + .26*Math.abs(Math.sin(i*4.7 + origin.z)), size = .11 + .15*Math.pow(Math.sin(i*2.9), 2);
    fires.setMatrixAt(i, spot.makeScale(size,size,size).setPosition(Math.cos(a)*reach, 0, Math.sin(a)*reach));
  }
  fires.frustumCulled = false;
  fires.renderOrder = -.5; // under the smoke and the fireball
  return fires;
}

// One clock drives the pressure front, rolling pockets of flame and ballistic
// sparks. All positions are relative to the impact radius, in world space.
export function explosion(origin, radius, poison, noiseMap, lowPower, fx = {}, sky = 1) {
  const tune = (k) => fx[k] ?? 1; // live sliders (see settings.js)
  const mesh = new THREE.Group();
  mesh.position.copy(origin);
  mesh.scale.setScalar(radius + 0.6);
  const age = { value: 0 }, thick = { value: .5 }, smoke = { value: 1 }, size = { value: .9 };
  const dust = { value: 1 };
  const body = { value: new THREE.Color(poison ? '#91da28' : '#ff9417') };
  const hot = { value: new THREE.Color(poison ? '#dcff5c' : '#ffdc6e') };
  const edge = { value: new THREE.Color(poison ? '#459d28' : '#ec5a0e') };

  if (!poison) mesh.add(scorch(origin, noiseMap, age));
  const clouds = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2., 2.8).translate(0,1.,0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: { STEPS: lowPower ? 40 : 72, POISON: poison ? 1 : 0 },
    uniforms: { age, noiseMap, hot, body, edge, dust, thick, size, smoke, sky: { value: sky },
      seed: { value: new THREE.Vector3(origin.x*3.7 % 19, origin.y, origin.z*5.3 % 23) } },
    vertexShader: `
      varying vec3 entry, direction;
      varying float worldScale;
      void main() {
        worldScale = length(modelMatrix[0].xyz);
        entry = position;
        direction = (modelMatrix * vec4(position,1.)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float age, thick, size, smoke, dust, sky;
      uniform vec3 hot, body, edge, seed;
      varying vec3 entry, direction;
      varying float worldScale;
      float noise3(vec3 p) {
        vec3 f = fract(p);
        f = f*f*(3.-2.*f);
        vec2 shift = vec2(37.,17.);
        vec2 uv = floor(p.xy)+f.xy+shift*floor(p.z)+.5;
        vec2 slices = texture2D(noiseMap,uv/128.).ra; // both slices in one fetch, see noiseTexture() in fire.js
        return mix(slices.x,slices.y,f.z)-.5;
      }
      // Taper each fold along its own axis. Pull the roots apart as the flash dies.
      float fold(vec3 p, vec3 axis, float width, float split) {
        float u = clamp(dot(p,axis)/dot(axis,axis),split,1.);
        return width*(1.-.55*u*u)-length(p-axis*u);
      }
      void main() {
        vec3 ray = normalize(direction);
        vec3 exitDist = (vec3(1.4,1.,1.4)-sign(ray)*(entry-vec3(0.,1.,0.)))/max(abs(ray),vec3(.00001));
        float spread = 1.-pow(max(0.,1.-age*5.),3.);
        float split = .68*smoothstep(.08,.58,age);
        float lift = .48*age+.46*age*age;
        #if POISON
          float collapse = smoothstep(.2,.52,age);
          lift *= smoothstep(.42,.82,age);
        #endif
        float breadth = (.08+.14*spread)*(.55+.5*size);
        #if !POISON
          float expansion = 1.-exp(-24.*age);
          float cooling = smoothstep(.16,.52,age);
          float swell = min(.64+.4*size,1.+.15*(size-.9));
          float loft = .5*smoothstep(.1,.5,age);
          float flash = .3+.14*expansion;
          // The farthest that any tongue can have come, and the smallest gap in the middle: see the loop.
          float shotMost = 1.-exp(-46.*age);
          float gapLeast = 1.2*smoothstep(.09,.52,age);
          // The burst stays rooted at the impact point.
          vec3 center = vec3(0.,.1,0.);
          vec3 axis = normalize(direction-(entry-center)*worldScale);
          vec3 slice = entry-center;
          slice -= ray*dot(slice,axis)/dot(ray,axis);
          // Brush strokes fan out from the impact: fine across the angle, long
          // along the radius. Keep them coherent along the ray, as in painted fire.
          vec2 uv = (mat3(viewMatrix)*slice).xy;
          float span = length(uv);
          vec2 fan = uv/max(span,.001);
          float run = span*2.6-3.*expansion-11.*age;
          vec2 bend = texture2D(noiseMap,(uv*7.+seed.xz)/128.).gb-.5;
          vec2 cut = texture2D(noiseMap,(fan*7.+fan.yx*vec2(-.5,.5)*run+bend*1.5+seed.zx)/128.).gb-.5;
          float fray = texture2D(noiseMap,(fan*17.+fan*run*.8+cut*2.)/128.).r-.5;
          float crease = (.12-abs(cut.x+.45*fray)+.5*cut.y)*smoothstep(.04,.3,span);
          float glare = (1.-smoothstep(.04,.62*swell,length(uv-vec2(0.,.08))))*(1.-smoothstep(.13,.3,age));
          // Smoke leans away from the viewer, so it frames the fire.
          vec2 away = axis.xz/max(length(axis.xz),.001);
          float puff = .5+.5*(1.-exp(-9.*age));
          vec3 plume = vec3(away.x*.34,.34+.42*puff+.3*age,away.y*.34);
        #endif
        float wave = .14+.96*(1.-exp(-(POISON==1 ? 12. : 23.)*age));
        // Clip the ray to the expanding cylinder. Grazing views need more
        // samples than overhead views for the same distance between samples.
        float radius = min(1.4,wave+.43);
        float aa = max(dot(ray.xz,ray.xz),.000001);
        float b = dot(entry.xz,ray.xz);
        float disc = b*b-aa*(dot(entry.xz,entry.xz)-radius*radius);
        if(disc<=0.) discard;
        float start = max(0.,(-b-sqrt(disc))/aa);
        float end = min(min(exitDist.x,min(exitDist.y,exitDist.z)),(-b+sqrt(disc))/aa);
        if(end<=start) discard;
        float stepSize = min(3.,end-start)/float(STEPS);
        float scale = .55+.66*spread+.47*age;
        // Filter out noise finer than the spacing along this ray.
        float spacing = stepSize*length(vec3(ray.xz/scale,abs(ray.y)+.35*length(ray.xz)));
        const float billowFrequency = 7.2;
        const float detailFrequency = 14.;
        float detail = 1.-smoothstep(.42,1.1,spacing*detailFrequency);
        float fine = 1.-smoothstep(.42,1.1,spacing*21.);
        vec4 sum = vec4(0.);
        float offset = .5;
        #if !POISON
          // A small stagger softens ray bands on the tongues, as in the painted fire.
          offset = .2+.6*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        #endif
        for(int i=0;i<STEPS;i++){
          float travel = start+float(i)*stepSize;
          if(travel>=end) break;
          float segment = min(stepSize,end-travel);
          vec3 q = entry+ray*(travel+offset*segment);
          float r = length(q.xz);
          float n = 0., billow = 0.;
          #if !POISON
          if (r > 1.36) continue;
          if (q.y < .26) {
          #endif
          // Carry the turbulence outward with the flame, curling over its leading edge.
          vec3 p = q;
          p.xz /= scale;
          p.y += .35*r-.6*age;
          billow = noise3(p*billowFrequency+3.);
          n = billow+.45*detail*noise3(p*detailFrequency+.5*billow+age);
          if(fine>0.) n += .14*fine*noise3(p*21.+.4*n);
          #if !POISON
          }
          #endif
          #if POISON
            vec3 local = q-vec3(0.,.12+lift,0.);
            local.y *= 1.+2.8*collapse*(1.-smoothstep(.48,.75,age));
            local.xz *= mat2(1.,-.38*local.y,.38*local.y,1.);
            local.y += .14*billow;
            float reach = .11+.89*spread;
            float d = fold(local,vec3(.86,.24,.21)*reach,breadth,split);
            d = max(d,fold(local,vec3(.15,.55,.69)*reach,breadth*.86,split));
            d = max(d,fold(local,vec3(-.57,.14,.67)*reach,breadth*.68,split));
            d = max(d,fold(local,vec3(-.76,.46,-.11)*reach,breadth*1.14,split));
            d = max(d,fold(local,vec3(-.26,.23,-.88)*reach,breadth*.8,split));
            d = max(d,fold(local,vec3(.48,.39,-.52)*reach,breadth*.94,split));
            d = max(d,.31-length(local)-age*1.15);
            d += .26*n;
            float density = smoke*smoothstep(-.095,.11,d)*smoothstep(.07,.38,age);

            float wet = 1.-smoothstep(.42,.64,age);
            float film = smoothstep(-.015,.064,d);
            vec3 liquid = mix(vec3(.012,.065,.016),edge,smoothstep(.0,.19,d+n*.15));
            liquid = mix(liquid,body,smoothstep(.13,.25,d+.22*n));
            liquid += hot*.6*(1.-smoothstep(.0,.115,abs(d-.09)))*smoothstep(.19,.51,n);
            vec3 rgb = mix(vec3(.125,.22,.058),liquid,wet);
            density = mix(density,film,wet);
          #else
            vec3 local = q-center;
            float len = length(local);
            vec3 dir = local/max(len,.001);
            float density = 0.;
            vec3 rgb = vec3(0.);
            if (age < .54 && len < 1.7) {
              // Hot gas rises, the farther from the ground the faster.
              vec3 gas = local;
              gas.y -= loft*smoothstep(.1,.9,len);
              len = length(gas);
              dir = gas/max(len,.001);
              // Most samples lie outside of the flames. Every noise is within .5 of zero, which limits how far the edge can be from
              // here. The rest of the noise is only read where that leaves room for fire.
              float ragged = .1+.27*len;
              float rim = (.14+.2*len)*crease-len;
              if (swell*(flash+.8*shotMost+.12*age)+rim+.5*ragged+.12 > -.01 && len-gapLeast+.6 > -.01) {
                // The turbulence streams outward through the flames all the time,
                // and folds them over harder as the push behind them fades.
                vec3 w = gas*5.2-dir*(1.6*expansion+7.*age)+seed;
                float roll = noise3(w);
                float curl = noise3(w*2.3+roll*1.5);
                vec3 bent = normalize(dir+len*vec3(roll,curl*.7,-roll-.6*curl)*(.2+.9*age));
                float lobe = noise3(bent*2.3+seed);
                float tongue = noise3(bent*6.2+seed.zxy+.5*lobe);
                float sharp = smoothstep(-.2,.45,.5*lobe+.8*tongue);
                float throwOut = .1+.08*lobe+.56*sharp*sharp+.1*smoothstep(-.1,.7,dir.y);
                float fold = rim+.13*roll+.11*curl;
                float hollow = len+.14+.5*roll+.42*curl;
                if (swell*(flash+throwOut*shotMost+.12*age)+fold+.5*ragged > -.01 && hollow-gapLeast > -.01) {
                  // A flash fills the middle at once. Each tongue then breaks out of it
                  // in its own time and at its own speed, and never falls back.
                  float pace = clamp(.5+1.5*noise3(bent*3.7+seed.yzx),0.,1.);
                  float shot = 1.-exp(-mix(13.,46.,pace)*max(0.,age-.055*(1.-pace)));
                  float reach = swell*(flash+throwOut*shot+.12*age);
                  float streak = noise3(bent*13.+seed-bent.yzx*(len*3.-4.*age));
                  float d = reach+fold+ragged*streak;
                  // The fuel runs out in the middle first. The gap chases the tips
                  // outward, so the flames tear off and fly on until it overtakes them.
                  float gap = 1.5*smoothstep(.09,.52,age)*mix(1.25,.8,pace);
                  d = min(d,hollow-gap);
                  float fire = smoothstep(-.01,.04,d)*(1.-smoothstep(.4,.54,age));
                  float depth = clamp(1.-len/max(reach,.001),0.,1.);
                  float heat = .1+1.3*depth+.34*roll+.34*curl+.34*streak+.8*crease;
                  // Torn-off flames keep a bright heart and darken toward their rims.
                  heat = mix(heat,-.12+2.6*d+.5*curl+.5*streak+.7*crease,cooling);
                  // The outer flames are opaque, so show the glare of the core through them.
                  heat += (.8*glare-.06)*(1.-cooling);
                  heat += .5*(1.-smoothstep(.0,.07,age));
                  vec3 flame = mix(edge*vec3(.62,.5,.4),edge,smoothstep(-.12,.14,heat));
                  flame = mix(flame,body,smoothstep(.18,.42,heat));
                  flame = mix(flame,hot,smoothstep(.56,.84,heat));
                  flame += vec3(.8,.56,.2)*smoothstep(.9,1.4,heat);
                  rgb = flame*1.25;
                  density = 1.5*fire;
                }
              }
            }
            if (smoke > 0. && density < .5) {
              vec3 s = q-plume;
              float extent = .7*puff+.16*age;
              float bulk = length(s*vec3(.72,1.,.72));
              if (bulk < extent+.3) {
                vec3 v = s*3.7-vec3(0.,1.6*age,0.)+seed.yzx;
                float big = noise3(v);
                float mid = noise3(v*2.3+big*1.4);
                float small = noise3(v*5.1+mid*1.6);
                float m = extent-bulk+.62*big+.34*mid+.15*small;
                float cloud = smoothstep(.02,.13,m)*smoothstep(.02,.12,age);
                // No smoke in front of the burst until it has burnt out.
                cloud *= mix(smoothstep(.3,.62,dot(q.xz,away)*.8+q.y*.75+.3*big),1.,cooling);
                // Lit by the fire from below, by the sky from above.
                float crown = clamp(.42+.5*s.y/max(extent,.01)+1.1*mid+.8*small,0.,1.);
                vec3 soot = mix(vec3(.032,.018,.012),vec3(.215,.142,.1),crown)*sky;
                soot += vec3(.75,.2,.035)*(1.-cooling)*smoothstep(1.15,.35,length(local)+.5*mid);
                float veil = .42*smoke*cloud*(1.-smoothstep(.28,.92,age));
                rgb = mix(soot,rgb,density/max(.0001,density+veil));
                density += veil;
              }
            }
            density *= 1.-smoothstep(1.7,1.98,q.y);
            density *= 1.-smoothstep(1.2,1.36,r);
          #endif
          // Broken banks of dust stay on the ground as the smoke lifts.
          float bank = .15-length(vec2(r-wave-.16*billow,q.y*1.65))+.21*n;
          float grit = dust*smoothstep(.0,.21,bank)*(1.-smoothstep(.12,.6,age));
          rgb = mix(rgb,vec3(.32,.215,.126)*(.9+n)*(POISON==1 ? 1. : sky),grit/max(.001,grit+density));
          float a = 1.-exp(-(density*26.*thick+grit*6.)*segment*smoothstep(0.,.055,q.y+.02));
          sum += (1.-sum.a)*vec4(rgb,1.)*a;
          if(sum.a>.99) break;
        }
        gl_FragColor = vec4(sum.rgb/max(sum.a,.0001),sum.a*(1.-smoothstep(.55,.99,age)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: hot.value, transparent: true, depthWrite: false, blending: poison ? THREE.AdditiveBlending : THREE.NormalBlending }),
    lowPower ? 12 : 26);
  sparks.frustumCulled = false;
  sparks.renderOrder = 4;
  mesh.add(clouds, sparks);
  // Only the poison burst throws anything solid: drops of its liquid.
  const drops = poison && new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshStandardMaterial({ transparent: true, color: '#8bb92d', roughness: .19 }), lowPower ? 10 : 24);
  if (drops) {
    drops.frustumCulled = false;
    drops.renderOrder = 3;
    mesh.add(drops);
  }
  if (!poison) mesh.add(licks(origin, noiseMap, age, thick, { hot, body, edge }, lowPower ? 5 : 9));

  const pose = new THREE.Object3D();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function update(t) {
    age.value = t;
    smoke.value = Math.min(2, tune('blastSmoke'));
    thick.value = tune('blastDensity'); size.value = tune('blastSize');
    dust.value = tune('blastDust');
    if (drops) {
      const amount = tune('blastDebris');
      for (let i = 0; i < drops.count; i++) {
        const a = i*2.4 + 1, speed = 1.1 + .85*Math.abs(Math.sin(i*5));
        const vy = 1.4 + 1.2*Math.abs(Math.cos(i*13)), u = Math.max(0, t - .035 - (i%4)*.014);
        const y = .1 + vy*u - 3.4*u*u, on = u > 0 && y > .02 && i < drops.count*Math.min(1, amount/1.5);
        const z = on ? .015 + .021*Math.abs(Math.sin(i*17)) : 0;
        pose.position.set(Math.cos(a)*speed*u*1.45, Math.max(y, 0), Math.sin(a)*speed*u*1.45);
        pose.rotation.set(u*9 + i, u*7, i);
        pose.scale.set(z*.78, z, z*.78);
        pose.updateMatrix(); drops.setMatrixAt(i, pose.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    }
    if (!poison) sparks.material.color.copy(hot.value).lerp(edge.value, Math.min(1, t*5)).multiplyScalar(1.5);
    sparks.material.opacity = 1 - THREE.MathUtils.smoothstep(t, poison ? .18 : .5, poison ? .75 : 1);
    const sparkN = sparks.count*Math.min(1, tune('blastSparks')/1.2);
    for (let i = 0; i < sparks.count; i++) {
      const a = i*2.4;
      const speed = (poison ? 1.04 : 1.38) + .52*Math.sin(i*37);
      const vertical = (poison ? .8 : 1.24) + .6*Math.cos(i*19);
      const u = Math.max(0,t - (i%5)*.021);
      const drag = poison ? 5 : 8;
      const reach = speed*(1 - Math.exp(-drag*u));
      const dy = vertical - 4.8*u;
      const dx = speed*drag*Math.exp(-drag*u);
      const width = (.006 + .003*Math.cos(i)) * (1-t);
      pose.position.set(Math.cos(a)*reach, .13 + u*(vertical-2.4*u), Math.sin(a)*reach);
      tangent.set(Math.cos(a)*dx, dy, Math.sin(a)*dx).normalize();
      pose.quaternion.setFromUnitVectors(up,tangent);
      pose.scale.set(width, width*(1.6+8*Math.exp(-9*u)), width);
      if (!poison && i%2) {
        // Every other spark is a slow ember, carried up over the blast by the heat.
        const out = .25 + .75*Math.abs(Math.sin(i*7)), sway = .06*Math.sin(9*t + i);
        const flake = (.008 + .004*Math.sin(i*3))*(1 - THREE.MathUtils.smoothstep(t, .55, .98));
        pose.position.set(Math.cos(a)*out*(1 - Math.exp(-7*u)) + sway,
          .15 + (.75 + .5*Math.cos(i*5))*(1 - Math.exp(-4*u)) + .35*u, Math.sin(a)*out*(1 - Math.exp(-7*u)) - sway);
        pose.rotation.set(5*t + i, 3*t, i);
        pose.scale.set(flake, flake*1.7, flake*.5);
      }
      if (i >= sparkN || pose.position.y < 0 || (t < .021*(i%5))) pose.scale.setScalar(0);
      pose.updateMatrix();
      sparks.setMatrixAt(i,pose.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }

  return { mesh, update };
}
