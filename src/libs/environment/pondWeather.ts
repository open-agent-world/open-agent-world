import * as T from 'three';

import { seeded } from './homeTextures';
import { rooms } from './housePlan';
import type { Weather } from './windowEffects';

// All three layers share a draw call, including while the weather changes.
const petals = 370;
const snow = petals + 870;
const rain = snow + 2260;

export function pondWeather(clock: T.Uniform<number>, sky: T.Uniform<T.Vector3>) {
  const random = seeded(1531);
  const seeds = new Float32Array(rain * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4));
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 4, -11.05), 13);
  const amount = new T.Vector3();
  const target = new T.Vector3();
  const material = new T.ShaderMaterial({
    uniforms: { clockS: clock, sky, amount: { value: amount } },
    depthWrite: false,
    transparent: true,
    vertexShader: `
      attribute vec4 seed;
      uniform float clockS;
      uniform vec3 sky, amount;
      varying vec2 coord;
      varying vec4 tint;
      varying float petal;
      void main() {
        bool drop = gl_InstanceID >= ${snow};
        bool flake = gl_InstanceID >= ${petals};
        float strength = drop ? amount.x : (flake ? amount.y : amount.z);
        if (strength < .001) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        float speed = drop ? 6.4+seed.w*3.5 : (flake ? .46+.68*seed.w : .58+.69*seed.w);
        float age = fract(seed.z + clockS*speed/8.);
        float y = 7.88-8.*age;
        float phase = 94.*seed.x + 31.*seed.y;
        float swing = clockS*(.82+.36*seed.y)+phase;
        vec2 drift = vec2(1.24, .32)*age;
        if (!drop) {
          drift *= flake ? 1.6 : 3.4;
          drift += vec2(.49*sin(swing), .37*cos(swing*.87))*(.65+seed.w);
        }
        vec2 span = vec2(20.,13.8);
        vec2 xz = vec2(-10.,-17.95) + span*fract(seed.xy + drift/span);
        // A small fraction of the drops hang together beneath the rain gutter.
        // They fall from its lip in short streams, never through the covered deck.
        if(drop && seed.w<.062){
          xz = vec2(floor(seed.x*53.)*.38-9.88, -4.43) + vec2(seed.y*.024+.083*age,-.035*age);
          y = 3.123 - 3.24*age*age;
          strength *= smoothstep(.01,.13,age);
        }
        vec4 eye = modelViewMatrix*vec4(xz.x,y,xz.y,1.);
        // Follow the pavilion's hipped roof up to its ridge cap. Allow for
        // the length of a whole rain streak both above and beside the roof.
        vec2 roof = abs(xz-vec2(${rooms.pavilion.x},${rooms.pavilion.z}));
        float hip = max((roof.x-.93)/1.93,roof.y/2.32);
        float top = 2.86+1.15*pow(max(1.-hip,0.),1.48)+.21*(1.-smoothstep(.05,.17,hip));
        float above = smoothstep(0.,.18,y-max(3.18,top));
        float shelter = max(above,smoothstep(0.,.14,max(roof.x-2.96,roof.y-2.42)));
        strength *= shelter*smoothstep(.36,1.1,-eye.z)*(1.-smoothstep(7.35,7.88,y));
        coord = position.xy;
        petal = flake ? 0. : 1.;
        vec2 corner = coord;
        if (drop) {
          // Project the wind in world space so streaks lean with the camera.
          vec2 along = (mat3(modelViewMatrix)*vec3(-.155,1.,-.04)).xy;
          vec2 across = vec2(along.y,-along.x);
          float width = max(.0035, -.00094*eye.z);
          corner = across*corner.x*width + along*corner.y*(.064+.088*seed.w);
          tint = vec4(.68,.84,1.,strength*(.23+.22*seed.w));
        } else if (flake) {
          corner *= .009+.024*seed.w;
          tint = vec4(.96,.98,1.,strength*(.53+.43*seed.w));
        } else {
          float turn = swing+1.38*sin(swing*1.56);
          corner *= vec2(.018+.013*abs(cos(swing*2.6)),.042)*(.62+.7*seed.w);
          corner = mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*corner;
          vec3 pink = mix(vec3(.95,.21,.35),vec3(1.,.8,.81),seed.y);
          tint = vec4(pink,strength*.96);
        }
        tint.rgb *= sky.x+sky.y*vec3(1.,.79,.72)+sky.z*vec3(.45,.55,.78);
        eye.xy += corner;
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec4 tint;
      varying float petal;
      void main() {
        vec2 p = coord;
        vec3 color = tint.rgb;
        if (petal > .5) {
          p.x *= 1.16-.4*p.y;
          p.y += .23*exp(-42.*p.x*p.x)*max(p.y,0.);
          color *= .87+.2*p.y+.10*abs(p.x);
        }
        float opacity = 1.-smoothstep(petal*.58,1.,dot(p,p));
        gl_FragColor = vec4(color,tint.a*opacity);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'outdoor-weather';
  mesh.raycast = () => {};
  mesh.visible = false;
  return {
    mesh,
    amount,
    update(delta: number, reduced: boolean, weather: Weather) {
      target.set(
        Number(weather === 'rain'),
        Number(weather === 'snow'),
        Number(weather === 'petals'),
      );
      amount.lerp(target, reduced ? 1 : 1 - Math.exp(-6 * delta));
      if (amount.distanceToSquared(target) < 1e-6) amount.copy(target);
      mesh.visible = amount.manhattanLength() > 0;
      geometry.instanceCount = amount.x >= 0.001 ? rain : amount.y >= 0.001 ? snow : petals;
    },
  };
}
