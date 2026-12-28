import * as T from 'three';

import { koiGeometry } from './koiGeometry';
import { koiCount, koiSchool } from './koiSchool';
import { koiFragment, koiTile, koiVertex } from './koiSkin';

export function buildKoi(time: T.Uniform<number>, noise: T.Texture, gravel: T.Texture) {
  const school = koiSchool();
  const tiles = new T.WebGLRenderTarget(3 * 512, 2 * 320, {
    depthBuffer: true,
    samples: 2,
    generateMipmaps: false,
  });
  tiles.texture.name = 'submerged-koi';
  const uniforms = {
    koiPose: { value: school.pose },
    koiSwim: { value: school.swim },
    tailWave: { value: school.pulses },
    koiTiles: { value: tiles.texture },
    koiBodies: { value: 0 },
    koiWakes: { value: 0 },
  };
  const observer = new T.Vector3();
  const material = new T.ShaderMaterial({
    uniforms: {
      koiBodies: uniforms.koiBodies,
      koiPose: uniforms.koiPose,
      koiSwim: uniforms.koiSwim,
      koiTurn: { value: school.turn },
      observer: { value: observer },
      grain: { value: noise },
      gravel: { value: gravel },
      time,
    },
    vertexShader: koiVertex,
    fragmentShader: koiFragment,
    side: T.DoubleSide,
    blending: T.NoBlending,
    toneMapped: false,
  });
  const mesh = new T.Mesh(koiGeometry(), material);
  mesh.name = 'nishikigoi';
  mesh.frustumCulled = false;
  const scene = new T.Scene();
  scene.add(mesh);
  const camera = new T.OrthographicCamera();
  const all = (1 << koiCount) - 1;
  let drawn = 0;
  const previous = new T.Vector3();
  let frameTime = -1;
  function render(
    renderer: T.WebGLRenderer,
    frustum: T.Frustum,
    eye: T.Vector3,
    center: T.Vector3,
  ) {
    // Both lookups happen on the water plane. Clip flat disks in the pond's
    // coordinates. The wake extends beyond its fish and can remain on screen
    // after the refracted outline and its shadow have gone out of view.
    let bodies = all, wakes = all;
    if (eye.y <= center.y) bodies = wakes = 0;
    for (const { normal, constant } of frustum.planes) {
      if (!wakes) break;
      const scale = Math.sqrt(normal.x * normal.x + normal.y * normal.y);
      for (let i = 0; i < koiCount; i++) {
        if (!(wakes & (1 << i))) continue;
        const p = school.pose[i];
        const distance = normal.x * p.x - normal.y * p.y + constant;
        // Match the squared cutoffs below, with margin for advected noise.
        if (distance < -1.31 * scale) bodies &= ~(1 << i);
        if (distance < -1.96 * scale) wakes &= ~(1 << i);
      }
    }
    uniforms.koiWakes.value = wakes;
    uniforms.koiBodies.value = bodies;
    if (!bodies) return;
    observer.subVectors(eye, center);
    if (frameTime === time.value && previous.equals(observer) && (drawn & bodies) === bodies) return;
    const target = renderer.getRenderTarget(),
      face = renderer.getActiveCubeFace(),
      level = renderer.getActiveMipmapLevel();
    const alpha = renderer.getClearAlpha(),
      shadows = renderer.shadowMap.autoUpdate,
      xr = renderer.xr.enabled;
    drawn = 0;
    try {
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(tiles);
      renderer.setClearAlpha(0);
      renderer.state.buffers.depth.setMask(true);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene, camera);
      drawn = bodies;
      previous.copy(observer);
      frameTime = time.value;
    } finally {
      renderer.setClearAlpha(alpha);
      renderer.setRenderTarget(target, face, level);
      renderer.shadowMap.autoUpdate = shadows;
      renderer.xr.enabled = xr;
    }
  }
  return {
    uniforms,
    render,
    advance: school.advance,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      tiles.dispose();
    },
  };
}

export const koiWater = `
  uniform vec4 koiPose[${koiCount}],koiSwim[${koiCount}],tailWave[${koiCount * 3}];
  uniform sampler2D koiTiles;
  uniform int koiBodies,koiWakes;

  // Displace the very same normal used by the sky, lanterns, sun and refraction.
  vec3 koiWaves(vec2 point){
    vec3 disturbance=vec3(0.);
    for(int i=0;i<${koiCount};i++){
      if((koiWakes & (1 << i))==0)continue;
      vec4 pose=koiPose[i], swim=koiSwim[i];
      vec2 delta=point-pose.xy;
      if(dot(delta,delta)>3.61) continue;
      vec2 f=swim.xy,side=vec2(-f.y,f.x);
      float along=dot(delta,f), y=dot(delta,side);
      float behind=.3*pose.z-along;
      if(behind>-.1 && behind<1.3){
        float strength=swim.w*(1.-smoothstep(.12,.355,pose.w))*(.83+.17*cos(swim.z));
        float arm=abs(y)-.089*pose.z-.32*behind-.013*sin(behind*9.-swim.z);
        float falloff=exp(-arm*arm*103.)*smoothstep(-.1,.08,behind)*(1.-smoothstep(.05,1.28,behind));
        float crest=arm*72.+.31*sin(swim.z-6.*behind);
        disturbance.xy+=(sign(y)*side+.32*f)*sin(crest)*strength*falloff*.056;
        disturbance.z+=max(0.,cos(crest))*strength*falloff;
      }
      for(int k=0;k<3;k++){
        vec4 pulse=tailWave[i*3+k];
        if(pulse.z>=1.47)continue;
        vec2 d=point-pulse.xy;
        float radius=length(d);
        float front=radius-.056-pulse.z*.465;
        if(abs(front)>.18)continue;
        // A submerged tail produces a broken arc of wavelets behind the
        // swimming fish. The forward sector is masked by the body.
        float sideLobe=1.-smoothstep(-.1,.78,dot(d,f)/max(.024,radius));
        float wave=exp(-front*front*174.)*pulse.w*sideLobe*smoothstep(0.,.16,pulse.z)*(1.-smoothstep(.0,1.36,pulse.z));
        disturbance.xy+=.044*d/max(.024,radius)*sin(front*65.)*wave;
        disturbance.z+=max(.0,cos(front*65.))*.76*wave;
      }
    }
    return disturbance;
  }
  vec3 beneathSurface(vec3 bed,vec3 eye,vec3 normal,float sunlight,float rain){
    vec3 ray=refract(-eye,normal,.7502);
    vec2 slope=ray.xz/max(.39,-ray.y);
    float shadow=0.;
    vec4 best=vec4(0.);
    float closest=1.;
    for(int i=0;i<${koiCount};i++){
      if((koiBodies & (1 << i))==0)continue;
      vec4 p=koiPose[i];
      vec2 du=local-p.xy;
      if(dot(du,du)>1.7)continue;
      vec2 f=koiSwim[i].xy;
      mat2 orient=transpose(mat2(f,vec2(-f.y,f.x)));
      vec2 q=(du+slope*p.w)/p.z;
      vec2 footprint=orient*(q+(slope-vec2(.42,.5))*(.15+.6*p.w));
      vec2 blur=footprint/vec2(.39,.151);
      shadow=max(shadow,exp(-dot(blur,blur)));
      vec2 tile=.5+(orient*q)/${koiTile};
      if(any(lessThan(tile,vec2(.002)))||any(greaterThan(tile,vec2(.998))))continue;
      vec2 st=(tile+vec2(i%3,i/3))/vec2(3.,2.);
      vec4 body=textureLod(koiTiles,st,0.);
      if(body.a<=.001||p.w>=closest)continue;
      closest=p.w;
      vec3 pass=exp(-vec3(1.13,.89,1.01)*p.w/max(.46,-ray.y));
      vec3 lit=body.rgb*(.60+.54*sunlight-.09*rain);
      best=vec4(lit*pass+vec3(.015,.095,.085)*(1.-pass),body.a);
    }
    return mix(bed*(1.-shadow*(.32+.38*sunlight)),best.rgb,best.a);
  }
`;
