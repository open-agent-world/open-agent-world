import * as T from 'three';

import { seeded } from './homeTextures';
import { pond } from './housePlan';

// A periodic cellular field shared by the submerged gravel and refracted light.
// R = pebble profile, G = mineral tone, B = focal lines, A = grit.
export function gravelField() {
  const size = 384;
  const cells = 16;
  const random = seeded(4013);
  const seeds = Array.from({ length: cells * cells }, () => [
    0.12 + 0.76 * random(),
    0.12 + 0.76 * random(),
    random(),
  ]);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const u = ((i % size) * cells) / size;
    const v = (Math.floor(i / size) * cells) / size;
    const col = Math.floor(u),
      row = Math.floor(v);
    let first = 8,
      second = 8,
      grain = 0;
    for (let y = row - 1; y <= row + 1; y++) {
      for (let x = col - 1; x <= col + 1; x++) {
        const seed = seeds[((y + cells) % cells) * cells + ((x + cells) % cells)];
        const d = (x + seed[0] - u) ** 2 + (y + seed[1] - v) ** 2;
        if (d < first) {
          second = first;
          first = d;
          grain = seed[2];
        } else if (d < second) second = d;
      }
    }
    const ridge = Math.sqrt(second) - Math.sqrt(first);
    const body = T.MathUtils.smoothstep(ridge, 0.012, 0.19) * (1 - Math.min(0.72, first));
    data[i * 4] = 255 * body;
    data[i * 4 + 1] = grain * 255;
    data[i * 4 + 2] = 255 * Math.exp(-ridge * ridge * 380);
    data[i * 4 + 3] = 255 * random();
  }
  const map = new T.DataTexture(data, size, size);
  map.name = 'refracted-gravel';
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Use the actual lantern emitters in pond coordinates. Their heights above the
// water therefore stay invariant when the avatar changes floors.
export function waterLamps(root: T.Group) {
  const lamps = Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, 0));
  let i = 0;
  for (const node of root.children) {
    if (!(node instanceof T.Sprite) || i === lamps.length) continue;
    const { x, y, z } = node.position;
    if (z > -4.8 || z < -13.2 || Math.abs(x - pond.x) > 6.4 || y > 2.1) continue;
    lamps[i++].set(x - pond.x, y + 0.115, z - pond.z, node.scale.x);
  }
  return lamps;
}

export const waterOptics = `
  uniform sampler2D gravelMap;
  uniform vec4 emitters[6];
  // A moving band of warm highlights on successive wave crests. Its centre
  // follows the reflected light direction when the camera travels on the bridge.
  vec3 lanternTrails(vec3 eye, vec3 normal, float rain, float crest) {
    float streak = 0.;
    for(int k=0; k<6; k++) {
      vec4 lamp = emitters[k];
      vec3 L = lamp.xyz-vec3(local.x,0.,local.y);
      float d2 = max(.12,dot(L,L));
      vec3 H = normalize(eye+L*inversesqrt(d2));
      vec2 spread=H.xz-normal.xz;
      float width=.0011+.006*rain+.012/d2;
      float angle=dot(spread,spread)/width;
      float lobe=1./(1.+angle);
      streak+=lamp.w*lobe*lobe*(.55+crest*1.6)/(1.+.09*d2);
    }
    return vec3(1.,.456,.124)*streak*(.22+.81*sky.y+1.55*sky.z);
  }

  vec3 submerged(vec3 eye, vec3 n, vec2 wave, float depth, float sun, float rain) {
    // Snell refraction into fresh water, with wavelength-dependent extinction.
    vec3 direction = refract(-eye,n,.7502);
    float path = (.087+1.33*depth)/max(.42,-direction.y);
    vec2 p=local+direction.xz*path;
    vec4 pebble=texture2D(gravelMap,p*vec2(.85,1.04)+.014*wave);
    vec3 stone=mix(vec3(.096,.101,.094),vec3(.39,.32,.221),pebble.g);
    stone*= (.31+.78*pebble.r)*(.74+.5*pebble.a);
    vec2 drift=vec2(.0068,-.0032)*clockS;
    vec2 bend=texture2D(noiseMap,p*.022+drift*.78).xy-.5;
    vec2 uv=p*.31 + bend*.024 + wave*.009;
    float focal=texture2D(gravelMap,uv+drift).b;
    float crossLight=texture2D(gravelMap,uv.yx*1.29-drift*1.35).b;
    float lens=pow(min(focal,crossLight)+.28*max(focal,crossLight),1.1);
    stone*=.38+.64*sun+2.1*sun*lens*(1.-rain);
    vec3 transmit=exp(-path*vec3(3.3,1.66,1.98));
    return stone*transmit+vec3(.011,.078,.071)*(1.-transmit)*(.46+.54*sun);
  }
`;
