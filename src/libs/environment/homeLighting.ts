import * as T from 'three';

import type { Sky } from './homePlan';
import type { Weather } from './windowEffects';

const weights: Record<Sky, T.Vector3> = {
  sunny: new T.Vector3(1, 0, 0),
  sunset: new T.Vector3(0, 1, 0),
  night: new T.Vector3(0, 0, 1),
};
const colors = (...hex: string[]) => hex.map((h) => new T.Color(h));
const key = colors('#fff5dc', '#ffbd76', '#bed9ff');
const hemi = colors('#fff7eb', '#ffe8db', '#aec2f6');
const soil = colors('#e1caaa', '#ebc296', '#8388ac');
const haze = colors('#dbe4da', '#ffd6ae', '#334e74');
const duration = 1.1;

// All observers, including the photo and reflection cameras, share the solar cycle.
export function homeLighting(initial: Sky, root: T.Group, sun?: T.DirectionalLight) {
  const blend = weights[initial].clone();
  const from = blend.clone();
  let target = weights[initial],
    elapsed = duration;
  const reduced = () =>
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const glowMaps = new Map<number, T.SpriteMaterial>();
  const sunDirection = new T.Vector3();
  const overcast = { value: 0 };
  const waterClock = new T.Uniform(0);
  const uniforms = {
    blend: { value: blend },
    overcast,
    sunDirection: { value: sunDirection },
    waterClock,
  };
  const fog = new T.FogExp2('#dbe4da', 0.015);
  const fill = new T.HemisphereLight(0xffffff, 0xffdbb7, 1.5);
  const lamp = new T.PointLight(0xffc077, 3.1, 5.8, 2);
  const lantern = new T.PointLight(0xffc27c, 3, 6, 2);
  const upper = new T.PointLight(0xffcd8d, 2.2, 7, 2);
  fill.position.set(0, 22, 0);
  lamp.position.set(-2.37, 1.43, -1.34);
  lantern.position.set(1.4, 2, -14.28);
  upper.position.set(0.6, 5.63, 4.28);
  root.add(fill, lamp, lantern, upper);
  // The target is in scene coordinates; elevation translates it and the light together.
  const center = new T.Vector3(0, 1, -3.7);
  if (sun) {
    sun.castShadow = true;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
    root.add(sun.target);
    sun.target.position.copy(center);
    const ortho = sun.shadow.camera;
    Object.assign(ortho, { near: 0.35, far: 66, left: -16, right: 16, top: 16, bottom: -16 });
    ortho.updateProjectionMatrix();
    sun.shadow.mapSize.set(3072, 3072);
    sun.shadow.bias = -0.00024;
    sun.shadow.normalBias = 0.022;
    sun.shadow.radius = 1.5;
  }
  const windowView = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    uniforms,
    forceSinglePass: true,
    vertexShader: `
      varying vec3 N,V;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        N=normalMatrix*normal;
        V=-mv.xyz;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec3 N,V;
      uniform vec3 blend;
      void main(){
        float grazing=pow(1.-abs(dot(normalize(N),normalize(V))),3.);
        vec3 tint=mix(vec3(.56,.74,.76),vec3(.17,.26,.45),blend.z);
        gl_FragColor=vec4(tint,.028+.23*grazing);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new T.Mesh(
    new T.SphereGeometry(95, 40, 24),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 d;
      void main(){
        d=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      uniform vec3 blend, sunDirection;
      uniform float overcast;
      varying vec3 d;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
         mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 v=normalize(d);
        float h=pow(clamp(v.y+.04,0.,1.),.53);
        vec3 horizon=blend.x*vec3(.91,.94,.89)+blend.y*vec3(1.,.63,.34)+blend.z*vec3(.065,.101,.20);
        vec3 zenith=blend.x*vec3(.14,.45,.83)+blend.y*vec3(.15,.19,.39)+blend.z*vec3(.004,.012,.05);
        vec3 c=mix(horizon,zenith,h);
        vec2 p=v.xz/(max(.0,v.y)+.14)*2.;
        float wisps=noise(p)*.58+noise(p*2.4)*.29+noise(p*5.3)*.13;
        c=mix(c,horizon,smoothstep(.43,.9,wisps)*.62);
        float s=max(dot(v,sunDirection),0.);
        vec3 tint=mix(vec3(1.,.84,.48),vec3(.65,.84,1.),blend.z);
        c+=tint*(pow(s,28.)*.22+pow(s,800.)*.58+smoothstep(.9996,.9999,s));
        vec2 uv=v.xz/(v.y+1.02)*270.;
        c+=blend.z*step(.993,hash(floor(uv)))*(1.-smoothstep(.025,.2,length(fract(uv)-.5)));
        c=mix(c,vec3(.36,.43,.5)*(1.-.82*blend.z),overcast*.76);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.name = 'villa-sky';
  sky.renderOrder = 10;
  sky.raycast = () => {};
  root.add(sky);

  const mix = (out: T.Color, c: T.Color[]) =>
    out.setRGB(
      c[0].r * blend.x + c[1].r * blend.y + c[2].r * blend.z,
      c[0].g * blend.x + c[1].g * blend.y + c[2].g * blend.z,
      c[0].b * blend.x + c[1].b * blend.y + c[2].b * blend.z,
    );
  function apply(elevation: number) {
    const { x, y, z } = blend;
    sunDirection
      .set(-6 * x - 6 * y + 4 * z, 9 * x + 4 * y + 9 * z, -8 * x - 10 * y - 7 * z)
      .normalize();
    const cloud = overcast.value;
    if (sun) {
      sun.position.copy(center).addScaledVector(sunDirection, 31);
      sun.position.y -= elevation;
      mix(sun.color, key);
      sun.intensity = (3.45 * x + 2.52 * y + 1.13 * z) * (1 - cloud * 0.74);
    }
    mix(fog.color, haze);
    fog.density = 0.014 + cloud * 0.015;
    mix(fill.color, hemi);
    mix(fill.groundColor, soil);
    fill.intensity = 1.46 * x + 1.05 * y + 0.58 * z;
    lamp.intensity = 0.43 * x + 2.6 * y + 3.62 * z;
    lantern.intensity = 0.36 * x + 4.5 * y + 6 * z;
    upper.intensity = 1.4 * x + 4.6 * y + 6 * z;
    for (const [power, m] of glowMaps) m.opacity = power * (0.31 * x + 0.73 * y + 0.89 * z);
  }
  let elevation = 0;
  let shadowAge = 0;
  let weather: Weather = 'clear';
  apply(0);
  return {
    windowView,
    waterClock,
    glowMaps,
    blend,
    fog,
    reduced,
    exposure: () =>
      (0.545 * blend.x + 0.798 * blend.y + 1.19 * blend.z) * (1 + 0.35 * overcast.value),
    evening: () => blend.y,
    wet: () => overcast.value,
    ready: () => elapsed >= duration,
    setSky(next: Sky) {
      from.copy(blend);
      target = weights[next];
      if (sun) sun.shadow.needsUpdate = true;
      elapsed = reduced() || blend.equals(target) ? duration : 0;
      if (elapsed === duration) blend.copy(target);
      apply(elevation);
    },
    setWeather(next: Weather) {
      weather = next;
    },
    advance(dt: number, height: number, dancing = false) {
      shadowAge += dt;
      // During a climb, the floor origin changes each frame. The shadow camera
      // must follow on those frames, and on every frame of fast footwork.
      if (
        sun &&
        (!sun.shadow.map ||
          dancing ||
          height !== elevation ||
          elapsed < duration ||
          shadowAge >= 1 / 32)
      ) {
        sun.shadow.needsUpdate = true;
        shadowAge = 0;
      }
      if (elapsed < duration) {
        elapsed = Math.min(duration, elapsed + dt);
        blend.lerpVectors(from, target, T.MathUtils.smoothstep(elapsed, 0, duration));
      }
      const amount = weather === 'rain' ? 1 : weather === 'snow' ? 0.58 : 0;
      overcast.value = T.MathUtils.lerp(
        overcast.value,
        amount,
        reduced() ? 1 : 1 - Math.exp(-dt * 3.8),
      );
      elevation = height;
      apply(height);
    },
    dispose() {
      if (sun) {
        sun.target.removeFromParent();
        sun.target.position.set(0, 0, 0);
        sun.target.updateMatrixWorld(true);
        sun.position.set(1, 1, 1).normalize();
        sun.color.set(0xffffff);
        sun.intensity = Math.PI;
        sun.castShadow = false;
        sun.shadow.autoUpdate = true;
        sun.shadow.dispose();
        sun.shadow.map = null;
      }
    },
  };
}
