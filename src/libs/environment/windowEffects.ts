import * as T from 'three';

import { seeded } from './homeTextures';

export type AtmosphereMotion = 'system' | 'on' | 'off';
export type Weather = 'clear' | 'rain' | 'snow' | 'petals';

// The window is opaque. A single batch just inside its glass lets the frame,
// curtains and furniture occlude every particle, including in photos.
export function windowEffects(width: number, height: number) {
  const geometry = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(2, 2);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.attributes.position);
  const random = seeded(811);
  const seeds = Array.from({ length: 300 }, (_, i) => [i, random(), random(), random()]);
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds.flat()), 4));
  const uniforms = {
    sizeM: { value: new T.Vector2(width, height) },
    clockS: { value: 0 },
    visibility: { value: new T.Vector4() },
  };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      attribute vec4 seed;
      uniform vec2 sizeM;
      uniform float clockS;
      uniform vec4 visibility;
      varying vec2 shape;
      varying vec4 tint;
      void main(){
        float i=seed.x, depth=seed.w, t=clockS;
        vec2 p=position.xy;
        shape=p;
        vec2 center;
        float a=0.;
        if(i<1.){
          // A single brief streak in the upper sky, varying its path each pass.
          float cycle=t/13.0;
          float q=fract(cycle)*10.;
          center=vec2(.85-.65*q,.89-.24*q-.08*fract(floor(cycle)*.618));
          p*=vec2(.19,.003);
          a=.28;
          tint=vec4(1.,.88,.68,visibility.w*smoothstep(0.,.12,q)*(1.-smoothstep(.65,1.,q)));
        }else if(i<141.){
          float y=fract(seed.z-t*(.59+.62*depth));
          center=vec2(fract(seed.y+.14*y),y);
          p*=vec2(.0015+.001*depth,.028+.055*depth);
          a=-.18;
          tint=vec4(.77,.91,1.,visibility.x*(.21+.32*depth));
        }else if(i<251.){
          float y=fract(seed.z-t*(.063+.106*depth));
          center=vec2(fract(seed.y+.04*sin(t*.84+i)+.13*y),y);
          p*=.004+.012*depth;
          tint=vec4(.97,.98,1.,visibility.y*(.53+.46*depth));
        }else{
          float y=fract(seed.z-t*(.11+.078*depth));
          center=vec2(fract(seed.y+.065*sin(t*1.2+i)+.37*y),y);
          p*=vec2(.019,.01*(.3+abs(cos(i+t*2.))))*(.68+depth);
          a=i+sin(i+t)*1.7;
          tint=vec4(mix(vec3(1.,.23,.39),vec3(1.,.8,.79),depth),visibility.z*.95);
        }
        if(i>0.) tint.a*=smoothstep(0.,.06,min(min(center.x,1.-center.x),min(center.y,1.-center.y)));
        vec2 local=(center-.5)*sizeM+mat2(cos(a),sin(a),-sin(a),cos(a))*p;
        if(i<1.) tint.a*=.5*(1.-shape.x);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(local,0.,1.);
      }`,
    fragmentShader: `
      varying vec2 shape;
      varying vec4 tint;
      void main(){
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.15,1.,dot(shape,shape))));
        #include <colorspace_fragment>
      }`,
  });
  const pane = new T.Mesh(geometry, material);
  pane.name = 'window-weather';
  pane.visible = false;
  pane.frustumCulled = false;
  pane.raycast = () => {};
  const target = new T.Vector4(0, 0, 0, 0);
  const blend = uniforms.visibility.value.set(0, 0, 0, 0);
  return {
    pane,
    set(weather: Weather, night: boolean) {
      target.set(
        Number(weather === 'rain'),
        Number(weather === 'snow'),
        Number(weather === 'petals'),
        Number(weather === 'clear' && night),
      );
    },
    advance(delta: number, reduced: boolean) {
      if (reduced) {
        blend.copy(target);
        blend.w = 0;
      } else {
        blend.lerp(target, 1 - Math.exp(-6 * delta));
        if (blend.manhattanLength() < 0.001 && target.manhattanLength() === 0) blend.copy(target);
        if (blend.manhattanLength() > 0) uniforms.clockS.value += delta;
      }
      pane.visible = blend.manhattanLength() > 0;
      geometry.instanceCount =
        blend.z > 0.001 ? 300 : blend.y > 0.001 ? 251 : blend.x > 0.001 ? 141 : 1;
      return blend.x;
    },
  };
}

export function cupSteam() {
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      uniform float time;
      varying vec2 v;
      void main(){
        float y=v.y;
        float x=v.x-.5+.095*sin(7.*y-time*1.5)+.042*sin(13.*y-time*2.);
        float a=exp(-pow(abs(x-.08)/(.038+.11*y),2.));
        float b=exp(-pow(abs(x+.09+.06*sin(9.*y-time))/(.048+.09*y),2.));
        float alpha=(a+b)*.28*smoothstep(0.,.09,y)*(1.-smoothstep(.16,1.,y));
        gl_FragColor=vec4(1.,.94,.88,alpha);
      }`,
  });
  const steam = new T.Mesh(new T.PlaneGeometry(0.16, 0.24), material);
  steam.name = 'tea-steam';
  steam.raycast = () => {};
  return steam;
}
