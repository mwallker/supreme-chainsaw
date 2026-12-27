import * as THREE from 'three';

// A closed shell bounds the ray through each fire. Only the density inside
// it is visible. Embers share the same instanced draw.
export function flameGeometry(lowPower) {
  const box = new THREE.BoxGeometry(0.94, 1.44, 0.94).translate(0, 0.72, 0);
  const positions = Array.from(box.attributes.position.array);
  const shapes = new Array(positions.length).fill(0);
  const indices = Array.from(box.index.array);

  // A negative shape.y selects a detached ember in the vertex shader.
  for (let i = 0; i < (lowPower ? 3 : 7); i++) {
    const k = positions.length / 3;
    positions.push(0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, -1);
    for (let j = 0; j < 6; j++) shapes.push(i * 2.4, -1, i);
    for (let j = 0; j < 4; j++) {
      const a = k + 2 + j, b = k + 2 + (j + 1) % 4;
      indices.push(k, b, a, k + 1, a, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('shape', new THREE.Float32BufferAttribute(shapes, 3));
  geo.setIndex(indices);
  return geo;
}

// Tileable noise shared by all flames. Linear filtering interpolates neighboring samples.
// Alpha holds red moved by (37,17), the step between two slices of the 3D noise made of it: one fetch of `.ra` reads both slices.
function noiseTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 937;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[(y*size + x)*4 + 3] = data[((y + 17)%size*size + (x + 37)%size)*4];
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;

  texture.needsUpdate = true;
  return texture;
}

export function flameMaterial(lowPower) {
  return new THREE.ShaderMaterial({
    defines: { STEPS: lowPower ? 24 : 48, PAINTED_FIRE: 1 },
    // Display-space palette. Keep the existing renderer defaults unless
    // the showroom explicitly overrides them.
    uniforms: {
      rim: { value: new THREE.Vector3(1,0.07,0.008) },
      bodyColor: { value: new THREE.Vector3(1,0.69,0.04) },
      core: { value: new THREE.Vector3(1,1,0.64) },
      spark: { value: new THREE.Vector3(1,1,0.35) },
      coolSpark: { value: new THREE.Vector3(1,0.58,0.35) },
      transparency: { value: 0.4 },
      groundCount: { value: 0 },
      opacityScale: { value: 1 }, brightness: { value: 1 }, seconds: { value: 0 }, noiseMap: { value: noiseTexture() } },
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `
      uniform float seconds;
      attribute vec3 shape;
      uniform int groundCount;
      flat varying float ground;
      varying vec3 localPos;
      varying vec3 viewRay;
      varying vec2 heat;
      #ifdef PAINTED_FIRE
      flat varying vec4 footprint;
      #endif
      void main() {
        float seed = atan(instanceMatrix[2].x, instanceMatrix[2].z);
        ground = gl_InstanceID < groundCount ? 1.0 : 0.0;
        #ifdef PAINTED_FIRE
        footprint = vec4(instanceMatrix[3].xz,instanceMatrix[0].xz);
        #endif
        vec3 p = position;
        heat = vec2(seed, -1.0);
        if (shape.y < 0.0) {
          if (ground > .5 && shape.z >= 2.0 + 3.0*fract(seed*7.3)) {
            gl_Position = vec4(2.,2.,2.,1.);
            return;
          }
          float phase = seed * 3.0 + shape.x * 4.1;
          vec2 axis = vec2(cos(shape.x), sin(shape.x));
          vec2 side = vec2(-axis.y, axis.x);
          float t = seconds * (7.4 + sin(phase)) + phase;
          float life = fract(seconds*(0.85 + 0.29*cos(phase)) + phase);
          float size = (0.010 + 0.004*sin(phase)) * sqrt(sin(3.14159*life));
          p = position * vec3(size, size*3.1, size);
          p.xz += axis*(0.08 + 0.18*life) + side*0.045*sin(t) + p.y*axis*0.55*sin(t);
          p.y += 0.35 + life*(1.15 + 0.36*cos(phase));
          heat.y = life;
        }
        localPos = p;
        vec4 world = instanceMatrix * vec4(p,1.0);
        // Invert the rotation and non-uniform scale of the instance.
        vec3 delta = world.xyz - cameraPosition;
        mat3 m = mat3(instanceMatrix);
        viewRay = (delta * m) / vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float opacityScale, brightness, transparency;
      uniform vec3 rim, bodyColor, core, spark, coolSpark;
      flat varying float ground;
      uniform float seconds;
      varying vec3 localPos;
      varying vec3 viewRay;
      varying vec2 heat;
      #ifdef PAINTED_FIRE
      flat varying vec4 footprint;
      #endif

      // Adjacent slices of a 3D value noise field share a tiled texture.
      float flow(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = fract(p);
        f = f*f*(3.0-2.0*f);
        vec2 shift = vec2(37.0,17.0);
        vec2 uv = cell.xy + f.xy + shift*cell.z + 0.5;
        vec2 slices = texture2D(noiseMap, uv/128.0).ra;
        return mix(slices.x, slices.y, f.z)-0.5;
      }
      void main() {
        if (heat.y >= 0.0) {
          float life = heat.y;
          float glow = 1.0-smoothstep(.72,1.0,life);
          vec3 ember = mix(spark,coolSpark*coolSpark,smoothstep(.16,.76,life));
          float pulse = 1.65+.24*sin(19.*life+heat.x);
          gl_FragColor = vec4(ember*brightness*pulse*glow,glow);
          return;
        }
        vec3 ray = normalize(viewRay);
        vec3 extent = vec3(0.47, 0.72, 0.47);
        vec3 exitDist = (extent - sign(ray)*(localPos - vec3(0.0,0.72,0.0))) / max(abs(ray),vec3(0.00001));
        float path = min(exitDist.x, min(exitDist.y,exitDist.z));
        // Spend extra samples on nearby flames. Use the same budget across
        // each instance so the detail level stays continuous across box faces.
        float proximity = 1.0-smoothstep(6.0,24.0,length(localPos-viewRay));
        float samples = mix(float(STEPS)/3.0,float(STEPS),proximity);
        if (ground > .5) samples *= .56;
        float stepSize = path / samples;
        #ifdef PAINTED_FIRE
        // The flames stand in a cylinder inside the box. Rays that miss it end here, the others visit only the samples in it.
        float across = max(dot(ray.xz,ray.xz),.000001), toward = dot(localPos.xz,ray.xz);
        float chord = toward*toward - across*(dot(localPos.xz,localPos.xz)-.2116);
        if (chord <= 0.) discard;
        chord = sqrt(chord);
        int first = int(clamp(floor((-toward-chord)/across/max(stepSize,.00001)-1.),0.,float(STEPS)));
        float leave = (chord-toward)/across;
        // Adjacent volumes sample the same rising field in world space.
        // Keep height local so growth, slopes and intensity still move the roots.
        mat2 basis = mat2(footprint.zw,vec2(-footprint.w,footprint.z));
        // A rising crease splits the volume into narrow tongues. Keep its
        // finest detail coherent along the ray even at low sample counts.
        vec3 slice = localPos - vec3(0.,.5,0.);
        vec3 axis = normalize(viewRay-slice); // camera to volume center
        vec2 right = vec2(viewMatrix[0].x,viewMatrix[2].x)*basis;
        vec3 up = normalize(cross(vec3(right.x,0.,right.y),axis));
        slice -= ray*dot(slice,axis)/dot(ray,axis);
        vec2 uv = vec2(dot(slice,cross(axis,up)),dot(slice,up));
        uv.x -= .16*uv.y;
        uv = uv*vec2(17.,8.) + heat.x*9. - vec2(0.,seconds*5.);
        vec2 bend = texture2D(noiseMap,uv*.47/128.).gb-.5;
        vec2 split = texture2D(noiseMap,(uv+bend*1.35)/128.).gb-.5;
        float fray = texture2D(noiseMap,(uv*2.35+split*2.)/128.).r-.5;
        float crease = .16-abs(split.x+.49*fray)+.5*split.y;
        // A small stagger softens ray bands without speckling the tips.
        float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        float offset = .37+.26*jitter;
        float fuel = 0., halo = 0., smoke = 0.;
        // At most STEPS turns whatever the first one is: a stray value must never keep the card busy.
        for (int turn=0; turn<STEPS; turn++) {
          int i = first+turn;
          float fraction = min(1.,samples-float(i));
          if (fraction<=0. || float(i)*stepSize>leave) break;
          vec3 q = localPos + ray*((float(i)+offset*fraction)*stepSize);
          float radius = length(q.xz);
          if (radius>.46) continue;
          float h = q.y;
          vec2 pos = footprint.xy+basis*q.xz;
          if (ground<.5) pos = q.xz+heat.x;
          vec2 wind = vec2(.143,-.046)*h;
          vec3 p = vec3((pos-wind)*8.1,h*2.94-seconds*2.68);
          vec2 curl = texture2D(noiseMap,(p.xy*.51+p.z*vec2(.28,.65))/128.).gb-.5;
          p.xy += curl*(.63+h*.85);
          float eddy = flow(p.xzy);
          float fine = flow(p.xzy*2.12+eddy*.91+seconds*.58);
          float ds = (1.-smoothstep(.31,.46,radius))*stepSize*fraction;
          float taper = length(q.xz-wind)*mix(2.45,1.54,ground);
          float plume = mix(.92,.48,ground)-taper-h*.67+eddy*1.42+fine*.65;
          float fold = abs(eddy+.42*fine-.18);
          float flame = plume-fold*(1.76+.74*h);
          flame += .22*(1.-smoothstep(.0,.18,h));
          // Cut deeper above the roots, then cool the torn-off tips.
          flame += crease*(.67+.46*smoothstep(.03,.56,h));
          flame -= .35*smoothstep(.68,1.22,h);
          fuel += ds*smoothstep(.04,.37,flame)*(1.-.72*smoothstep(.29,.91,h));
          halo += ds*smoothstep(-.5,.4,plume);
          smoke += ds*smoothstep(-.38,.26,plume+.54*h-.08)
                 *smoothstep(.27,.92,h)*(1.-smoothstep(.98,1.42,h));
        }
        float fade = min(1.,(1.-transparency)/.6);
        float density = opacityScale*(1.4-transparency);
        float body = smoothstep(.035,.118,fuel);
        float hot = smoothstep(.145,.26,fuel);
        vec3 color = mix(mix(rim,bodyColor,body),core,hot);
        float alpha = 1.-exp(-density*fuel*21.);
        float haze = 1.-exp(-density*halo*2.5);
        float soot = min(.32,smoke*density*2.35)*ground*(1.-alpha);
        vec3 glow = mix(rim,bodyColor,.34)*haze;
        vec3 light = color*alpha*1.41 + glow*.65;
        gl_FragColor = vec4(light*brightness+vec3(.24,.145,.12)*soot,alpha+soot)*fade;
        #else
        float detail = 1.0-smoothstep(.35,1.0,stepSize*13.0);
        vec3 radiance = vec3(0.0);
        float heatSum = 0.0, weightSum = 0.0;
        float thinning = min(1.0,transparency/0.4);
        float transmittance = 1.0;
        float t = seconds*(1.0 + 0.12*sin(heat.x*4.0));
        for (int i=0; i<STEPS; i++) {
          float fraction = min(1.0,samples-float(i));
          if (fraction<=0.0) break;
          vec3 q = localPos + ray * ((float(i)+0.5*fraction)*stepSize);
          float h = q.y;
          if (dot(q.xz,q.xz) > 0.2116) continue;
          vec3 p = q * vec3(7.8, 3.5, 7.8) + heat.x*8.0;
          p.y -= t*3.7;
          if (ground > .5) {
            // Stretch rising filaments vertically, with a different phase across the base.
            p.y = heat.x*8.0 + h*2.35 - t*3.1 + q.x*1.6;
            p.xz += vec2(.65,-.42)*h*h;
          }
          float n = flow(p);
          p.xz += 0.32*n;
          if (detail > 0.0) n += 0.29*detail*flow(p*1.7 + t*0.5);
          vec2 center = h*0.16*vec2(sin(7.0*h-6.0*t),cos(8.0*h-5.0*t));
          float r = length(q.xz-center);
          float d = 1.14 - 0.88*h - 3.08*r + 1.25*n;
          if (ground > .5) {
            // A broad, wind-bent base splits naturally as the noise rises.
            vec2 v = q.xz - center - vec2(.11*h,0.);
            float radius = length(v*vec2(.86,1.14));
            float breakup = smoothstep(.08,.72,h);
            d = 1.14 - .94*h - (2.45+.8*h)*radius + mix(.63,1.58,breakup)*n;
          }
          float density = smoothstep(0.28,0.69,d)*(1.0-smoothstep(0.30,0.46,length(q.xz)));
          // Composite each layer front to back so a cool wisp can cross
          // a hot core without turning the whole ray the same color.
          float body = smoothstep(0.54,0.72,d);
          float hot = smoothstep(0.89,1.06,d);
          float profile = (0.36 + 0.35*body + 0.27*hot)*(1.0-smoothstep(0.78,1.36,h));
          float depth = density*stepSize*fraction*9.5*opacityScale*mix(1.0,profile,thinning);
          float alpha = 1.0-exp(-depth);
          vec3 layer = mix(mix(rim*rim,bodyColor,body),core,hot);
          radiance += transmittance*alpha*layer;
          // A single hottest sample can flicker as a crest passes between steps.
          float weight = density*d*d*d*d*fraction;
          heatSum += weight*d;
          weightSum += weight;
          transmittance *= 1.0-alpha;
          if (transmittance < 0.02) break;
        }
        // Keep a crisp inner contour within the translucent outer flame.
        float coverage = 1.0-transmittance;
        float warmth = heatSum/max(weightSum,.00001);
        vec3 inner = mix(rim*rim,bodyColor,smoothstep(0.58,0.73,warmth));
        inner = mix(inner,core*1.14,smoothstep(0.86,1.02,warmth));
        vec3 color = mix(radiance,inner*coverage,0.68);
        float fade = min(1.0,(1.0-transparency)/0.6);
        gl_FragColor = vec4(color*brightness*1.32,coverage)*fade;
        #endif
      }`
  });
}

// Low fire flows across cell boundaries in world space.
// The outer vertex alpha comes from the same boundary as the active fire.
export function scorchMaterial(flame) {
  return new THREE.ShaderMaterial({
    defines: { PAINTED_FIRE: 1 },
    uniforms: {
      coolCoal: { value: new THREE.Vector3(0.72,0.1,0.012) },
      hotCoal: { value: new THREE.Vector3(1,0.62,0.09) },
      seconds: flame.uniforms.seconds, noiseMap: flame.uniforms.noiseMap, strength: { value: 1 } },
    transparent: true, depthWrite: false, vertexColors: true, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 ground;
      varying float mask;
      void main() {
        ground = position.xz;
        mask = color.a;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float seconds, strength;
      uniform vec3 coolCoal, hotCoal;
      varying vec2 ground;
      varying float mask;
      void main() {
        #ifdef PAINTED_FIRE
        // Keep charcoal fragments still. Only the light in the gaps pulses.
        vec3 broad = texture2D(noiseMap,ground*.041).rgb;
        vec3 chips = texture2D(noiseMap,ground*.125+.009*broad.xy).rgb;
        float grit = texture2D(noiseMap,ground*.32).r;
        float field = chips.r+.36*(grit-.5)+.2*(broad.b-.5);
        float pulse = .65+.35*sin(seconds*3.+broad.r*12.+chips.g*3.);
        float crack = 1.-smoothstep(.008,.066,abs(field-.54));
        float coal = smoothstep(.41,.78,broad.g+.24*chips.g)*pulse;
        vec3 ash = mix(vec3(.087,.054,.06),vec3(.29,.215,.18),smoothstep(.45,.84,field));
        ash *= .7+.48*grit;
        vec3 fire = mix(coolCoal,hotCoal,crack*coal);
        vec3 color = ash+fire*coal*(.21+1.16*crack);
        float charMask = smoothstep(.0,.24,mask+.18*(broad.b-.5)+.13*(chips.b-.5));
        gl_FragColor = vec4(color,charMask*min(1.,mask*16.)*strength);
        #else
        // Soft, smoky char: layered noise, with warm embers breathing inside the dark patches (no cell pattern).
        vec3 grain = texture2D(noiseMap,ground*0.32).rgb;
        float broad = texture2D(noiseMap,ground*0.11+seconds*0.004).g;
        float mid = texture2D(noiseMap,ground*0.43+vec2(0.37,0.11)).r;
        float fine = texture2D(noiseMap,ground*1.7).b;
        float field = broad*0.5 + mid*0.32 + fine*0.18;
        float drift = texture2D(noiseMap,ground*0.55+vec2(seconds*0.02,-seconds*0.015)).g;
        float pulse = 0.5 + 0.5*sin(seconds*2.6 + drift*9.0);
        float ember = smoothstep(0.50,0.78,field) * (0.45+0.55*pulse);
        float ash = smoothstep(0.42,0.7,mid*0.6+fine*0.4);
        vec3 charred = mix(vec3(0.07,0.045,0.05), vec3(0.17,0.14,0.14), ash*0.55) + (grain.g-0.5)*0.03;
        vec3 coal = mix(coolCoal,hotCoal,pulse*smoothstep(0.62,0.9,field));
        float glow = ember*0.85;
        gl_FragColor = vec4(mix(charred,coal,glow),mask*strength);
        #endif
      }`
  });
}
