import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

import { seeded } from './homeTextures';
import { bridge, pond } from './housePlan';
import { buildKoi, koiWater } from './koi';
import { pondCurrent, velocityUnits } from './pondCurrent';
import { gravelField, waterLamps, waterOptics } from './pondOptics';
import { pondWeather } from './pondWeather';
import type { Weather } from './windowEffects';

// The last few centimetres disappear into the sloped stone bank.
const radiusX = pond.rx * 1.028;
const radiusZ = pond.rz * 1.028;

function waveNoise() {
  const random = seeded(15_881);
  const bytes = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = random() * 256;
  const map = new T.DataTexture(bytes, 128, 128);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const waterShader = {
  name: 'Garden pond',
  uniforms: { color: { value: null }, textureMatrix: { value: null }, tDiffuse: { value: null } },
  vertexShader: `
    #include <common>
    #include <shadowmap_pars_vertex>
    uniform mat4 textureMatrix;
    varying vec4 projected;
    varying vec3 world;
    varying vec2 local, radial;
    void main() {
      projected = textureMatrix*vec4(position,1.);
      vec4 worldPosition=modelMatrix*vec4(position,1.);
      world = worldPosition.xyz;
      vec3 transformedNormal=normalMatrix*normal;
      #include <shadowmap_vertex>
      local = position.xy*vec2(1.,-1.);
      radial = uv*2.-1.;
      gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    #include <common>
    #include <packing>
    #include <bsdfs>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    #include <shadowmask_pars_fragment>
    uniform sampler2D tDiffuse, noiseMap, velocityMap;
    uniform vec3 sky, weather;
    uniform vec2 deck;
    uniform float clockS, reflection;
    varying vec4 projected;
    varying vec3 world;
    varying vec2 local, radial;

    ${waterOptics}
    ${koiWater}
    // One expanding crest and the small trough trailing it. Each cell has
    // its own impact time, centre and lifetime, with room for the whole ring.
    vec3 ring(vec2 p) {
      vec4 seed = textureLod(noiseMap,(floor(p)+.5)/128.,0.);
      vec2 offset = fract(p)-(.25+.5*seed.xy);
      float age = fract(seed.z+clockS*(.86+.82*seed.w));
      float d = length(offset);
      float front = d-.225*age;
      float wave = 1.-smoothstep(.004,.025,abs(front));
      float wake = 1.-smoothstep(.004,.018,abs(front+.039));
      float life = smoothstep(0.,.09,age)*(1.-smoothstep(.18,1.,age));
      return life*vec3(offset/max(.001,d)*(wave-wake),wave-.47*wake);
    }

    // Two staggered samples slide along the local current. Each fades out
    // completely before its coordinates reset, so shear cannot stretch forever.
    vec4 carried(vec2 p) {
      vec2 large = texture2D(noiseMap,p*vec2(.027,.049)).rg-.5;
      vec2 small = texture2D(noiseMap,p*vec2(.058,.137)+large*.006).gb-.5;
      return vec4(large,small);
    }

    void main() {
      float rain = weather.x;
      float bridge = smoothstep(deck.y-.105,deck.y+.345,abs(local.x-deck.x));
      vec3 eye = normalize(cameraPosition-world);
      vec3 field=texture2D(velocityMap,radial*vec2(.5,-.5)+.5).rgb;
      vec2 drift=(field.xy*255.-128.)/${velocityUnits.toFixed(1)};
      vec2 phases=fract(clockS*.34+vec2(0.,.5));
      float blend=smoothstep(0.,1.,abs(phases.x*2.-1.));
      // Use different parts of the noise field on the two phases, with a
      // slow wind drift so that the same crest never returns at each handoff.
      vec2 wind=clockS*vec2(.016,-.021);
      vec4 carriedWaves=mix(carried(local-wind-drift*((phases.x-.5)/.34)),
                            carried(local+wind.yx+vec2(6.17,3.49)-drift*((phases.y-.5)/.34)),blend);
      vec2 a=carriedWaves.xy;
      vec2 b=carriedWaves.zw;
      vec2 c = texture2D(noiseMap,local*vec2(.12,.31)+clockS*vec2(.007,.016)).ba-.5;
      // Wind travelling on two intersecting fronts, plus the capillary detail.
      vec2 fronts = vec2(dot(local,vec2(3.8,6.1)),dot(local,vec2(-9.5,3.2)));
      vec2 rolling = sin(fronts-clockS*vec2(2.76,3.32)+a*.82);
      float energy=smoothstep(.03,.38,length(drift));
      float ridge=a.x+.53*b.y+.23*c.x;
      float crest=smoothstep(.32,.61,ridge)*energy;
      vec2 ripple=drift*(.026*ridge+.017*crest);
      vec2 slope=(a*.023+b*.015+c*.009+rolling*vec2(.006,.009)+ripple)*(1.+.58*rain);
      slope+=field.z*(.078*b+.04*c);
      float shade=getShadowMask();
      float solar=shade*(1.-rain*.85-weather.y*.54);
      vec3 splash = vec3(0.);
      if (rain > .001) {
        splash = rain*bridge*(ring(local*1.63)+ring(local.yx*2.29+34.));
        slope += splash.xy*.035;
      }
      vec3 wake=koiWakes!=0 ? koiWaves(local+.029*a+.009*b) : vec3(0.);
      slope+=wake.xy;
      vec3 normal = normalize(vec3(slope.x,1.,slope.y));
      vec3 ray = reflect(-eye,normal);
      float grazing = 1.-clamp(dot(eye,normal),0.,1.);
      float fresnel = .137+.821*pow(grazing,2.76);
      vec3 light = sky.x*vec3(1.,.98,.88)+sky.y*vec3(1.,.58,.35)+sky.z*vec3(.18,.27,.49);
      vec3 ambient = sky.x*vec3(.36,.66,.83)+sky.y*vec3(.67,.35,.34)+sky.z*vec3(.052,.09,.22);

      // Project the change in direction onto the mirrored camera's axes.
      vec3 change = (ray-vec3(-eye.x,eye.y,-eye.z))*vec3(1.,-1.,1.);
      vec2 shift = (mat3(viewMatrix)*change).xy*vec2(-.46,.66);
      vec2 st = projected.xy/max(projected.w,.001);
      vec2 edge = smoothstep(vec2(0.),vec2(.036),min(st,1.-st));
      vec3 reflected = ambient;
      if (reflection > .0) {
        vec3 scene = texture2D(tDiffuse,clamp(st+edge*shift,.002,.998)).rgb;
        reflected = mix(ambient,scene,reflection);
      }

      // Small refracted pebbles are visible through the shallows. Dissolve
      // into blue-green absorption with depth and occlude at the stone bank.
      float radius = length(radial)+.016*a.x+.008*b.y;
      float edgeDepth = 1.-smoothstep(.73,1.,radius);
      float depth = 1.-smoothstep(.46,1.01,radius);
      vec3 bed=submerged(eye,normal,a+b,depth,solar,rain);
      if(koiBodies!=0)bed=beneathSurface(bed,eye,normal,solar,rain);
      bed *= light*(.27+.73*edgeDepth);
      vec3 water = mix(bed,reflected*vec3(.905,.97,.994),fresnel);
      water = mix(water,water*vec3(.72,.84,.89)+ambient*.08,rain);
      water *= (.55+.45*bridge)*(.68+.32*edgeDepth);
      vec3 sun = normalize(sky.x*vec3(-6.,9.,-8.)+sky.y*vec3(-6.,4.,-10.)+sky.z*vec3(4.,9.,-7.));
      float shine = max(0.,dot(ray,sun));
      float glint = .105*pow(shine,54.)+.56*pow(shine,430.)+3.8*pow(shine,3600.);
      water += light*glint*bridge*solar;
      float flicker=.48+.38*rolling.x+.14*b.y;
      water+=lanternTrails(eye,normal,rain,flicker)*(.16+.84*bridge);
      water+=(ambient*.075+light*.07*solar)*(crest+.43*field.z)*(1.-.42*rain);
      water+=splash.z*(ambient*.37+reflected*.13);
      water+=wake.z*(.046*reflected+.02*ambient+.022*solar*light)*(.68+.46*b.y+.25*a.x)*(1.-.42*rain);
      water=water/(1.+.43*water);
      gl_FragColor = vec4(max(water,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function buildPond(root: T.Group, clockS = new T.Uniform(0)) {
  const sky = new T.Uniform(new T.Vector3(1, 0, 0));
  const reflection = new T.Uniform(0);
  const weather = pondWeather(clockS, sky);
  const current = pondCurrent(clockS, sky, weather.amount);
  const noise = waveNoise();
  const gravel = gravelField();
  const koi = buildKoi(clockS, noise, gravel);
  const surface = new Reflector(new T.CircleGeometry(1, 112).scale(radiusX, radiusZ, 1), {
    textureWidth: 768,
    textureHeight: 480,
    multisample: 0,
    clipBias: 0.0002,
    shader: waterShader,
  });
  const water = surface.material as T.ShaderMaterial;
  surface.receiveShadow = true;
  water.lights = true;
  Object.assign(water.uniforms, T.UniformsUtils.clone(T.UniformsLib.lights), {
    ...koi.uniforms,
    gravelMap: { value: gravel },
    velocityMap: { value: current.map },
    emitters: { value: waterLamps(root) },
    clockS,
    sky,
    reflection,
    deck: { value: new T.Vector2(bridge.x - pond.x, bridge.width / 2) },
    noiseMap: { value: noise },
    weather: { value: weather.amount },
  });
  surface.name = 'garden-pond';
  surface.userData.water = true;
  surface.position.set(pond.x, -0.115, pond.z);
  surface.rotation.x = -Math.PI / 2;
  surface.raycast = () => {};
  surface.camera.layers.enable(30);
  surface.add(current.mesh);
  root.add(surface, weather.mesh);

  // Reflector clips the virtual camera against the surface's current world
  // plane, including the vertical translation when climbing the stairs.
  const capture = surface.onBeforeRender.bind(surface);
  const center = new T.Vector3();
  const eye = new T.Vector3();
  const frustum = new T.Frustum();
  const clip = new T.Matrix4();
  const previous = new T.Matrix4();
  let vanity: Reflector | undefined;
  const previousEye = new T.Vector3();
  const previousDirection = new T.Vector3();
  const direction = new T.Vector3();
  let previousHeight = NaN;
  let age = Infinity;
  let shadowPass = false;
  let lastCamera = -1;
  surface.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
    vanity ??= scene.getObjectByName('vanity-mirror') as Reflector | undefined;
    if (camera === vanity?.camera || camera === surface.camera) return;
    center.setFromMatrixPosition(surface.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    reflection.value = 1 - T.MathUtils.smoothstep(center.distanceTo(eye), 14, 18);
    if (eye.y < center.y + 0.02) {
      koi.uniforms.koiBodies.value = 0;
      koi.uniforms.koiWakes.value = 0;
      return;
    }
    clip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(surface.matrixWorld);
    // The fish move independently of the cached reflection, even on a tripod.
    frustum.setFromProjectionMatrix(clip);
    koi.render(renderer, frustum, eye, center);
    if (!reflection.value) return;
    // Photos use their own camera, potentially with the same pose and lens
    // but a different set of visible objects.
    if (lastCamera === camera.id && previousHeight === center.y) {
      if (age < 1 / 12 && previous.equals(clip)) return;
      // The projective texture still maps to the previous mirror camera. Reuse it
      // for short walking steps, but never after a cut, a fast orbit or a new shot.
      if (
        // Offset the two heavy passes by a frame when the projection still
        // matches. A cut, a photo or a floor change always bypasses this path.
        age < (shadowPass ? 1 / 19 : 1 / 32) &&
        previousEye.distanceToSquared(eye) < 0.005 &&
        camera.getWorldDirection(direction).dot(previousDirection) > 0.9996
      )
        return;
    }
    // The bounding sphere reaches well above the horizon. Cull the actual
    // ellipse in local XY before paying for an extra scene pass.
    for (const { normal, constant } of frustum.planes) {
      if (constant < -Math.hypot(normal.x * radiusX, normal.y * radiusZ)) return;
    }
    const mirrorVisible = vanity?.visible;
    const particlesVisible = weather.mesh.visible;
    if (vanity) vanity.visible = false;
    weather.mesh.visible = false;
    // Three already advanced the whole scene before calling onBeforeRender.
    // The mirror only changes camera and visibility, not world transforms.
    const auto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    try {
      capture(renderer, scene, camera, geometry, material, group);
      previous.copy(clip);
      previousHeight = center.y;
      previousEye.copy(eye);
      camera.getWorldDirection(previousDirection);
      lastCamera = camera.id;
      age = 0;
    } finally {
      scene.matrixWorldAutoUpdate = auto;
      if (vanity) vanity.visible = mirrorVisible;
      surface.visible = true;
      weather.mesh.visible = particlesVisible;
    }
  };
  return {
    update(
      delta: number,
      reduced: boolean,
      condition: Weather,
      blend: T.Vector3,
      shadowDue = false,
    ) {
      shadowPass = shadowDue;
      age += delta;
      if (!reduced) {
        clockS.value += delta;
        current.advance(delta);
        koi.advance(delta);
      }
      sky.value.copy(blend);
      weather.update(delta, reduced, condition);
    },
    dispose() {
      root.remove(surface, weather.mesh);
      current.dispose();
      koi.dispose();
      noise.dispose();
      gravel.dispose();
      surface.geometry.dispose();
      surface.dispose();
      weather.mesh.geometry.dispose();
      weather.mesh.material.dispose();
    },
  };
}
