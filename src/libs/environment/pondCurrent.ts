import * as T from 'three';

import { seeded } from './homeTextures';
import { bridge, pond } from './housePlan';

// Velocity in metres per second, in pond-local X/Z. Bend the ellipses in
// the middle of the pool, then undo that shear on their tangent vectors.
const spanX = pond.rx * 1.028,
  spanZ = pond.rz * 1.028;
const railX = bridge.x - pond.x;
const pierPitch = 1.082;
export function currentAt(x: number, z: number, out: T.Vector3) {
  const u = x / pond.rx,
    v = z / pond.rz;
  const r2 = u * u + v * v;
  const bend = 0.106 * Math.sin(4 * u) * (1 - u * u);
  const gradient = 0.106 * (4 * Math.cos(4 * u) * (1 - u * u) - 2 * u * Math.sin(4 * u));
  const shoulder = 1 - T.MathUtils.smoothstep(r2, 0.55, 0.96);
  const speed =
    (0.17 - 0.065 * Math.min(r2, 1)) * shoulder * (1 + 0.32 * Math.exp(-((x - railX) ** 2) * 0.95));
  let dx = (v + bend) * speed * pond.rx;
  let dz = (-u - (v + bend) * gradient) * speed * pond.rz;
  // Potential flow around the two rows of submerged wooden piers. The blue
  // channel carries a short downstream wake that roughens the reflected image.
  const px = x - railX - (x >= railX ? 0.774 : -0.774);
  const pz = z - Math.round(z / pierPitch) * pierPitch;
  const d2 = Math.max(0.00001, px * px + pz * pz);
  const approach = px * dx + pz * dz;
  const wake =
    shoulder *
    T.MathUtils.smoothstep(approach, 0, 0.04) *
    Math.exp(-12 * d2 - 1400 * (px * dz - pz * dx) ** 2);
  const influence = Math.min(1, 0.011 / d2) * (1 - T.MathUtils.smoothstep(d2, 0.035, 0.16));
  dx += influence * (dx - (2 * px * approach) / d2);
  dz += influence * (dz - (2 * pz * approach) / d2);
  return out.set(dx, dz, wake);
}

// Reserve ±1.58 m/s for the accelerated stream around the timber piers.
// Saturate exceptional values instead of letting unsigned bytes wrap direction.
export const velocityUnits = 80;
function encode(speed: number) {
  return T.MathUtils.clamp(128 + Math.round(speed * velocityUnits), 0, 255);
}

function velocityMap() {
  const w = 256,
    h = 144;
  const data = new Uint8Array(w * h * 4);
  const flow = new T.Vector3();
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      currentAt((((i + 0.5) * 2) / w - 1) * spanX, (((j + 0.5) * 2) / h - 1) * spanZ, flow);
      const k = (j * w + i) * 4;
      data[k] = encode(flow.x);
      data[k + 1] = encode(flow.y);
      data[k + 2] = Math.round(flow.z * 255);
      data[k + 3] = 255;
    }
  const map = new T.DataTexture(data, w, h);
  map.name = 'pond-current';
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// The same velocity field carries individual fallen leaves and loose clusters
// of air bubbles. One instanced draw, including the glints at the waterline.
export function pondCurrent(
  clock: T.Uniform<number>,
  sky: T.Uniform<T.Vector3>,
  weather: T.Vector3,
) {
  const map = velocityMap();
  const count = 112;
  const random = seeded(81271);
  const geo = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry(2, 2);
  geo.setIndex(plane.index);
  geo.setAttribute('position', plane.attributes.position);
  geo.instanceCount = count;
  geo.boundingSphere = new T.Sphere(new T.Vector3(), spanX);
  const state = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  state.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('drift', state);
  const seed = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute('seed', seed);
  const ages = new Float32Array(count);
  function reset(i: number, initial = false) {
    const a = i * 2.399963 + random() * 0.65;
    const r = 0.26 + 0.51 * random();
    const life = i < 24 ? 34 + random() * 25 : 5 + random() * 10;
    ages[i] = initial ? random() * life : 0;
    const x = pond.rx * Math.cos(a) * r,
      z = pond.rz * Math.sin(a) * r;
    seed.setXYZ(i, random(), random(), life);
    if (!initial) seed.needsUpdate = true;
    state.setXYZW(i, x, z, 0, 0);
  }
  for (let i = 0; i < count; i++) reset(i, true);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { clockS: clock, sky, weather: { value: weather } },
    vertexShader: `
      attribute vec4 drift;
      attribute vec3 seed;
      uniform float clockS;
      varying vec2 p;
      varying vec3 tint;
      varying float leaf;
      void main(){
        leaf=gl_InstanceID<24?1.:0.;
        float angle=drift.z+seed.x*6.283+clockS*(seed.y-.47)*.91+.3*sin(1.7*clockS+seed.y*63.);
        mat2 spin=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        float size=mix(.019,.045,leaf)*(.73+.72*seed.y);
        vec2 offset=spin*position.xy*size;
        // Flip world Z on the centre only, keeping the quad's front face upward.
        vec2 pos=drift.xy*vec2(1.,-1.)+offset;
        vec4 viewPos=modelViewMatrix*vec4(pos,.0027+.0013*sin(clockS*3.+seed.x*84.),1.);
        gl_Position=projectionMatrix*viewPos;
        p=position.xy;
        tint=vec3(seed.xy,drift.w*(1.-smoothstep(8.,15.,-viewPos.z)));
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec3 tint;
      varying float leaf;
      uniform vec3 sky,weather;
      void main(){
        vec3 color;
        float opacity;
        if(leaf>.5){
          // Five pointed lobes, a folded midrib and a slender petiole.
          float a=atan(abs(p.x),p.y+.22);
          float r=length(p+vec2(0.,.22));
          float lobe=max(0.,1.-abs(fract(a*1.37+.5)-.5)*2.);
          float edge=(.41+.65*lobe*lobe)*(1.-.22*a)*(1.-smoothstep(1.76,2.26,a));
          float blade=1.-smoothstep(edge-.055,edge+.045,r);
          float stem=(1.-smoothstep(.012,.055,abs(p.x)))*step(p.y,-.18)*step(-.87,p.y);
          float vein=smoothstep(.89,1.,lobe);
          color=mix(vec3(.35,.037,.007),vec3(.85,.395,.044),tint.x);
          color=mix(color,vec3(1.,.55,.62),weather.z*.88);
          color*=.65+.4*r+.32*vein+.18*sign(p.x);
          opacity=max(stem,blade);
        }else{
          float r=min(length(p-vec2(.41,.26)),min(length(p+vec2(.38,.014))*.73,length(p-vec2(.05,-.47))*1.36));
          color=vec3(.77,.92,.89);
          opacity=(1.-smoothstep(.09,.32,r))*(.18+.44*tint.x+.19*weather.x);
        }
        color*=sky.x+sky.y*vec3(1.,.74,.56)+sky.z*vec3(.23,.29,.39);
        gl_FragColor=vec4(color,tint.z*opacity);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'pond-drift';
  mesh.raycast = () => {};
  const flow = new T.Vector3();
  function advance(dt: number) {
    for (let i = 0; i < count; i++) {
      ages[i] += dt;
      if (ages[i] >= seed.getZ(i)) reset(i);
      const x = state.getX(i),
        z = state.getY(i);
      currentAt(x, z, flow);
      currentAt(x + dt * 0.5 * flow.x, z + dt * 0.5 * flow.y, flow);
      const life = Math.min(ages[i], seed.getZ(i) - ages[i]);
      const opacity =
        T.MathUtils.smoothstep(life, 0, 1.24) *
        (0.36 + 0.64 * T.MathUtils.smoothstep(Math.abs(x - railX), 0.68, 1.17));
      state.setXYZW(i, x + dt * flow.x, z + dt * flow.y, Math.atan2(-flow.y, flow.x), opacity);
    }
    state.needsUpdate = true;
  }
  advance(0);
  return {
    map,
    mesh,
    advance,
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
      map.dispose();
    },
  };
}
