import * as THREE from 'three';

// A slowly drifting thin film over dark oil. The view angle shifts both the
// interference bands and the broken sky reflection across the whole spill.
export function oilMaterial(noiseMap) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{ noiseMap, time:{value:0}, daylight:{value:1} },
    vertexShader:`
      varying vec3 world;
      varying float mask;
      varying float cold;
      void main() {
        world = position;
        mask = color.a;
        cold = color.r; // the renderer paints congealed oil white (liquid oil is near black), so the edge between them blends
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      uniform sampler2D noiseMap;
      uniform float time, daylight;
      varying vec3 world;
      varying float mask;
      varying float cold;
      float field(vec2 p) {
        vec2 f = fract(p);
        return texture2D(noiseMap,(floor(p)+f*f*(3.0-2.0*f)+0.5)/128.0).r;
      }
      void main() {
        vec2 p = world.xz;
        float stiff = smoothstep(0.5,0.9,cold); // congealed: no flow, no rainbow film, a dull waxy crust
        vec2 drift = time*vec2(0.054,-0.032)*(1.0-stiff);
        vec2 fold = vec2(field(p*1.35+drift),field(p.yx*1.8-drift+27.0))-0.5;
        vec2 q = p+0.54*fold;
        float film = field(q*1.9-drift);
        float grain = field(q*6.2+drift);
        float depth = mask+0.30*(grain-0.5)+0.29*fold.x;
        float edge = smoothstep(0.14,0.22,depth);
        float lip = 1.0-smoothstep(0.23,0.47,depth);
        vec3 eye = normalize(cameraPosition-world);
        vec3 n = normalize(vec3(0.28*fold.x,1.0,0.3*fold.y));
        float angle = clamp(dot(eye,n),0.0,1.0);
        float thickness = 0.84*film+0.16*grain+0.12*angle;
        vec3 base = mix(vec3(0.065,0.046,0.064),vec3(0.18,0.124,0.095),grain);
        vec3 tint = mix(vec3(0.19,0.12,0.29),vec3(0.39,0.19,0.39),smoothstep(0.39,0.46,thickness));
        tint = mix(tint,vec3(0.18,0.32,0.53),smoothstep(0.48,0.52,thickness));
        tint = mix(tint,vec3(0.16,0.56,0.53),smoothstep(0.53,0.58,thickness));
        tint = mix(tint,vec3(0.77,0.53,0.20),smoothstep(0.60,0.65,thickness));
        float band = smoothstep(0.29,0.39,thickness)*(1.0-smoothstep(0.62,0.70,thickness));
        vec3 color = mix(base,tint,band*(0.54+0.38*fold.y)*(1.0-stiff));
        vec3 reflection = reflect(-eye,n);
        float sky = dot(reflection.xz,vec2(0.46,-0.89))+0.55*(grain-0.5);
        float shine = 1.0-smoothstep(0.005,0.035,abs(sky+0.17));
        shine *= smoothstep(0.25,0.69,field(q*4.4-drift+7.0))*(1.0-0.9*stiff);
        float stripe = abs(thickness-0.545+0.03*reflection.x);
        shine += (1.0-smoothstep(0.002,0.011,stripe))*smoothstep(0.49,0.77,grain);
        color += vec3(0.62,0.71,0.79)*shine*(0.25+0.75*film);
        color += vec3(0.16,0.20,0.29)*(1.0-angle);
        color = mix(color,vec3(0.55,0.33,0.11),lip*(0.4+0.6*grain));
        vec3 wax = mix(vec3(0.20,0.17,0.13),vec3(0.38,0.34,0.28),grain);
        wax += vec3(0.20,0.24,0.28)*smoothstep(0.62,0.82,field(q*9.0+3.0))*0.55; // cold bloom: pale flecks
        color = mix(color,wax,stiff);
        gl_FragColor = vec4(color*(0.56+0.44*daylight),edge*(0.95-0.23*lip));
      }`
  });
}

export function oilDropMaterial() {
  return new THREE.ShaderMaterial({
    toneMapped:false,
    vertexShader:`
      varying vec3 viewNormal;
      void main() {
        mat3 m = mat3(instanceMatrix);
        vec3 scale2 = vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
        viewNormal = normalMatrix*m*(normal/scale2);
        gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      varying vec3 viewNormal;
      void main() {
        vec3 n = normalize(viewNormal);
        float rim = 1.0-smoothstep(0.18,0.5,n.z);
        float shine = smoothstep(0.89,0.97,dot(n,normalize(vec3(-0.54,0.3,0.78))));
        vec3 ink = mix(vec3(0.07,0.04,0.09),vec3(0.19,0.20,0.39),smoothstep(0.0,0.4,n.y));
        gl_FragColor = vec4(ink+rim*vec3(0.48,0.28,0.08)+shine*vec3(0.74,0.80,0.73),1.0);
      }`
  });
}

// Stretch the top of each drop into a narrow tail.
export function oilDropGeometry() {
  const geo = new THREE.SphereGeometry(1,10,8);
  const pos = geo.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const y = pos.getY(i);
    const width = 0.85-0.46*y;
    pos.setXYZ(i,pos.getX(i)*width,y+0.52*y*y,pos.getZ(i)*width);
  }
  geo.computeVertexNormals();
  return geo;
}

export function oilDrips(pool, actor, time) {
  const {x,y,z} = actor.g.position;
  for (let i=0; i<6; i++) {
    const phase = (time*(0.78+0.04*i)+i*0.39)%1;
    const a = i*2.4+actor.g.rotation.y;
    const fall = Math.max(0,(phase-0.38)/0.62);
    const r = 0.044*Math.min(1,phase*4,(1-phase)*12);
    if (r < 0.002) continue;
    const h = actor.h*(0.42+0.17*(i%3))*(1-fall*fall);
    const offset = 0.29+0.07*fall;
    pool.add(x+offset*Math.sin(a),y+h+0.04,z+offset*Math.cos(a),r,r*(1.15+fall),r);
  }
}
