import * as T from 'three';

import { createSurfaceMaps, surfaceGain } from './surfaceMaps';

// Diffuse the point of light behind the ribbed paper shade. Lathed lamps
// preserve their native [0,1] UVs, so this also works on the square stone lanterns.
function lanternPaper() {
  const w = 96;
  const data = new Uint8ClampedArray(w * w * 4);
  for (let j = 0; j < w; j++) {
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4;
      const y =
        251 - 116 * ((2 * j) / w - 1) ** 2 + 5 * Math.sin(87 * i + 4 * j) * Math.cos(63 * j - i);
      data[k] = data[k + 1] = data[k + 2] = y;
      data[k + 3] = 255;
    }
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), w, w);
  map.name = 'courtyard-lamp';
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function courtyardSurfaces(maps = createSurfaceMaps()) {
  const finish = (
    name: string,
    kind?: Parameters<typeof maps>[0],
    normalScale = 1,
    roughness = 1,
    metalness = 0,
  ) =>
    new T.MeshStandardMaterial({
      name: 'courtyard-' + name,
      vertexColors: true,
      roughness,
      metalness,
      ...(kind
        ? {
            ...maps(kind),
            normalScale: new T.Vector2(normalScale, normalScale),
            color: surfaceGain(kind),
          }
        : {}),
    });
  const lamp = finish('lantern-paper');
  lamp.emissiveMap = lamp.map = lanternPaper();
  lamp.emissive.set('#ff9d47').multiplyScalar(1.57);
  const shoji = finish('washi', 'textile', 0.18);
  shoji.emissive.set('#ffb75f').multiplyScalar(0.31);
  const iron = finish('iron', undefined, 1, 0.64, 0.57);
  // Break up the cast metal's highlights with existing mineral scan channels.
  iron.normalMap = maps('rock').normalMap;
  iron.normalScale.setScalar(0.16);
  iron.roughnessMap = maps('rock').roughnessMap ?? null;
  return {
    ground: finish('moss', 'moss', 0.45),
    rock: finish('rock', 'rock', 0.9),
    stone: finish('granite', 'granite', 0.8),
    wood: finish('cedar', 'cedar', 1.2, 1.55),
    slate: finish('kawara', 'roof', 1.3),
    cloth: finish('linen', 'textile'),
    plaster: finish('plaster', 'plaster', 0.9),
    iron,
    porcelain: finish('glaze', undefined, 1, 0.24),
    lamp,
    shoji,
  };
}
