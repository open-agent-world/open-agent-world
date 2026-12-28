import * as THREE from 'three';

export type SurfaceKind = 'wood' | 'textile' | 'stone' | 'plaster' | 'metal' | 'tile' | 'tatami';
type Finish = SurfaceKind | 'cedar' | 'granite' | 'rock' | 'roof' | 'moss';

export interface SurfaceMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

// Average linear albedo converted back to sRGB, followed by the mean roughness
// byte. These also serve as the neutral fallback pixels during loading.
const scans: Partial<Record<Finish, [number, number, number, number]>> = {
  cedar: [102, 66, 42, 91],
  granite: [119, 108, 95, 132],
  moss: [148, 117, 68, 238],
  plaster: [142, 136, 123, 231],
  rock: [113, 111, 90, 206],
  roof: [154, 137, 113, 150],
  textile: [146, 172, 206, 183],
  tile: [210, 162, 117, 232],
  wood: [114, 96, 76, 143],
};

function source(kind: Finish) {
  return kind === 'stone' ? 'granite' : kind;
}

/** Keep the villa palette when tinting scanned substrates with vertex colors. */
export function surfaceGain(kind: Finish) {
  const sample = scans[source(kind)];
  if (!sample) return new THREE.Color();
  const [r, g, b] = sample;
  const mean = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  // Match the previous ~0.94 sRGB multiplier in linear light.
  return new THREE.Color(0.88 / mean.r, 0.88 / mean.g, 0.88 / mean.b);
}

/** Share textures within one villa. The geometry supplies repeats and grain direction. */
export function createSurfaceMaps(): (kind: Finish) => SurfaceMaps {
  const cache = new Map<Finish, SurfaceMaps>();
  const loader = new THREE.ImageLoader().setPath('/assets/villa-surfaces/');

  function load(kind: Finish, channel: 'color' | 'normal' | 'roughness') {
    const sample = scans[kind];
    const texture = new THREE.Texture();
    texture.name = `${kind}-${channel}`;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    // Kitchen Wood runs vertically in the source. Align all channels along U.
    if (kind === 'wood') texture.rotation = Math.PI / 2;
    if (channel === 'color') texture.colorSpace = THREE.SRGBColorSpace;

    // Keep the base material visible during loading and on a failed request.
    if (typeof ImageData !== 'undefined') {
      const [r, g, b, rough] = sample ?? [255, 255, 255, 255];
      const pixel =
        channel === 'normal'
          ? [128, 128, 255, 255]
          : channel === 'roughness'
            ? [rough, rough, rough, 255]
            : [r, g, b, 255];
      texture.image = new ImageData(new Uint8ClampedArray(pixel), 1, 1);
      texture.needsUpdate = true;
    }
    if (typeof document !== 'undefined') {
      loader.load(`${texture.name}.${sample ? 'jpg' : 'webp'}`, (image) => {
        // Release any immutable 1x1 GPU allocation before uploading the full size.
        texture.dispose();
        texture.image = image;
        texture.needsUpdate = true;
      });
    }
    return texture;
  }

  return (finish) => {
    const kind = source(finish);
    const cached = cache.get(kind);
    if (cached) return cached;

    const maps: SurfaceMaps = { map: load(kind, 'color'), normalMap: load(kind, 'normal') };
    if (kind !== 'tatami') {
      maps.roughnessMap = load(kind, 'roughness');
    }
    cache.set(kind, maps);
    return maps;
  };
}
