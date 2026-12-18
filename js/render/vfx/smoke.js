import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';

// March through a bounded volume above the showroom's flat clearing.
export function smokeVolume(renderer, mask, shared) {
  const random = mulberry32(519);
  const noise = new THREE.Data3DTexture(Uint8Array.from({length:32**3},()=>random()*256),32,32,32);
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;

  const uniforms = {
    ...shared, volumeNoise:{value:noise}, daylight:renderer.surf.ice.mesh.material.uniforms.daylight,
    plume:{value:false}, clock:{value:0}, source:{value:new THREE.Vector2()},
    density:{value:1}, opacity:{value:1}, brightness:{value:1}, height:{value:1},
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, depthTest:false, side:THREE.BackSide,
    defines:{ STEPS:renderer.lowPower ? 20 : 40 },
    vertexShader:`
      varying vec3 world;
      void main(){
        world = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:mask + `
      varying vec3 world;
      uniform highp sampler3D volumeNoise;
      uniform float clock, density, opacity, brightness, daylight, height;
      uniform vec2 source;
      uniform bool plume;
      float grain(vec3 p){ return texture(volumeNoise,p/32.).r; }
      void main(){
        vec3 ray = normalize(world-cameraPosition);
        vec3 eye = cameraPosition-vec3(spreadArea.x,0.,spreadArea.y);
        vec3 extent = vec3(spreadArea.z,height,spreadArea.z);
        vec3 a = (vec3(-extent.x,0.,-extent.z)-eye)/ray;
        vec3 b = (extent-eye)/ray;
        vec3 nearHit = min(a,b);
        float start = max(0.,max(nearHit.x,max(nearHit.y,nearHit.z)));
        float stepSize = (length(world-cameraPosition)-start)/float(STEPS);
        float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        vec3 shadow = plume ? vec3(.22,.225,.32) : vec3(.36,.50,.66);
        vec3 body = plume ? vec3(.52,.51,.60) : vec3(.70,.84,.92);
        vec3 highlight = plume ? vec3(.94,.86,.78) : vec3(.99,.99,.97);
        vec3 illumination = mix(vec3(.39,.49,.69),vec3(1.),daylight)*brightness;
        vec4 sum = vec4(0.);
        for(int i=0;i<STEPS;i++){
          vec3 p = eye+ray*(start+(float(i)+jitter)*stepSize);
          float h = p.y/height;
          vec2 uv = p.xz/spreadArea.z;
          float edge = 1.-smoothstep(.59,1.,length(uv));
          if(edge<=0.) continue;
          float front = coverageAt(uv);
          if(front<=0.) continue;

          // Faster flow aloft shears the wisps away from the dense base.
          vec3 flow = plume ? vec3(.12,.86,-.05) : vec3(.23,.035,-.11);
          vec3 q = (p-flow*clock)*(plume ? 1.55 : 1.19);
          q.x -= h*(plume ? .66 : .94);
          vec3 drift = q*.68+vec3(.07,.13,-.04)*clock;
          vec3 curl = vec3(grain(drift),grain(drift+7.),grain(drift-5.))-.5;
          q += curl*1.52;
          q.y *= plume ? 1. : 1.6;
          // Rotate the detail relative to the large folds to break up grid lines.
          vec3 detail = vec3(q.x+q.z,q.y*1.414,q.z-q.x)*1.57;
          float broad = grain(q);
          float n = .57*broad+.29*grain(detail+clock*.14)+.14*grain(detail*2.23-clock*.09);
          float shape = edge*front*(1.-smoothstep(.46,1.,h));
          if(plume){
            // Sample the wind when this layer left the source. A gust travels
            // up the column, with more lateral displacement as it rises.
            float born = clock-3.55*h;
            vec2 wind = vec2(sin(1.63*born)+.43*sin(3.17*born),
                             cos(1.29*born+.7)+.39*sin(2.81*born));
            vec2 axis = source*(1.-.55*h)+h*(vec2(.20,-.08)+.31*wind);
            vec2 offset = uv-axis+curl.xz*(.045+.47*h);

            // Surges widen as they rise. Thin necks let older wisps detach.
            float surge = .5+.5*sin(3.6*born+.82*sin(1.41*born)+curl.y);
            float lift = smoothstep(.02,.42,h);
            float width = .115+h*(.21+.46*surge)+.045*surge;
            float core = 1.-smoothstep(.08*width,width,length(offset));
            float neck = mix(1.,.08+.92*smoothstep(.04,.62,surge),lift);
            vec2 split = h*vec2(.34*cos(2.1*born),.31*sin(1.8*born));
            float wisp = 1.-smoothstep(0.,.09+.23*h,length(offset-split));
            shape *= core*neck+.45*lift*wisp*(1.-surge);
          } else {
            // Rolling crests and hollows above a thin, continuous floor of mist.
            float crest = .38+.74*curl.y+.36*(broad-.4);
            shape *= .07+.93*(1.-smoothstep(crest-.12,crest+.16,h));
          }
          float fold = n-.085*h;
          float mass = shape*(.018+.25*smoothstep(.29,.62,fold)+.73*smoothstep(.46,.555,fold));
          float alpha = 1.-exp(-mass*density*stepSize*(plume ? 7.2 : 3.3));
          // Soft color bands follow the density gradient inside the volume.
          float sky = grain(q+vec3(-.26,.46,.18));
          float sun = .22+.54*h+.74*(broad-sky)+.28*curl.y;
          vec3 color = mix(shadow,body,smoothstep(.21,.32,sun));
          color = mix(color,highlight,smoothstep(.54,.65,sun));
          sum += (1.-sum.a)*alpha*vec4(color,1.);
          if(sum.a>.995) break;
        }
        // Preserve the translucent fringes while accenting denser folds.
        vec3 tint = sum.rgb/max(sum.a,.0001);
        float band = smoothstep(.49,.6,sum.a);
        tint += .085*(band-.5);
        float coverage = mix(sum.a,band,.19);
        gl_FragColor = vec4(illumination*tint,coverage*opacity*(plume ? .91 : .78));
      }`
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2,1,2).translate(0,.5,0),material);
  mesh.visible = false;
  renderer.scene.add(mesh);
  let active = false;
  return {
    select(preset,x,z,radius) {
      active = preset?.volume === true;
      mesh.visible = active;
      uniforms.plume.value = preset?.to === 'smoke';
      mesh.position.set(x,0,z);
      mesh.scale.set(radius,1,radius);
    },
    update(seconds,values) {
      if (!active) return;
      uniforms.source.value.set(values.x,values.z);
      uniforms.clock.value = seconds*values.speed;
      uniforms.height.value = mesh.scale.y = values.height*(uniforms.plume.value ? 3.05 : 1.72)*Math.sqrt(values.intensity);
      mesh.visible = values.intensity > 0;
      uniforms.opacity.value = 1-values.transparency;
      uniforms.density.value = values.intensity*values.density;
      uniforms.brightness.value = values.brightness;
    }
  };
}
