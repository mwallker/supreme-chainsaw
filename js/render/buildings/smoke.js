import * as THREE from 'three';

/** A thin column of chimney smoke, drawn as soft puffs that rise, widen and lean with the wind. */
export function chimneySmoke(count=11) {
  const corner = [], puff = [], index = [];
  for (let i=0;i<count;i++) {
    for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) { corner.push(x,y,0); puff.push(i/count,(i*.618)%1); }
    index.push(i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(corner,3));
  geometry.setAttribute('puff',new THREE.Float32BufferAttribute(puff,2));
  geometry.setIndex(index);
  const uniforms = {seconds:{value:0}, daylight:{value:1}};
  const material = new THREE.ShaderMaterial({uniforms, transparent:true, depthWrite:false,
    vertexShader:`
      attribute vec2 puff;
      uniform float seconds;
      varying vec2 at;
      varying float age, own;
      void main() {
        age = fract(puff.x+seconds*.085);
        own = puff.y;
        at = position.xy;
        vec3 c = vec3(.85*age*age+.12*sin(age*7.+own*6.),2.7*age,-.35*age*age+.1*cos(age*6.+own*9.));
        vec4 eye = modelViewMatrix*vec4(c,1.);
        float turn = own*6.3+age*1.4;
        vec2 p = mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*position.xy;
        eye.xy += p*(.13+.5*age);
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float daylight;
      varying vec2 at;
      varying float age, own;
      void main() {
        // Uneven lobes keep the puffs from reading as discs.
        float a = atan(at.y,at.x), r = length(at)*(1.+.13*sin(a*3.+own*20.)+.09*sin(a*5.-own*31.));
        float body = 1.-smoothstep(.15,.95,r);
        float alpha = body*.3*smoothstep(0.,.08,age)*pow(1.-age,1.3);
        gl_FragColor = vec4(mix(vec3(.12,.13,.17),vec3(.67,.63,.6),daylight)*(1.-.12*at.y),alpha);
      }`});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.frustumCulled = false;
  return {mesh, uniforms, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); }};
}
