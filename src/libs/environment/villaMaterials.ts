import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { interiorFinishes } from './roomDetails';
import { type SurfaceKind, createSurfaceMaps, surfaceGain } from './surfaceMaps';

type Kind = SurfaceKind | 'ceramic' | 'foliage' | 'light';
type V = [number, number, number];
const scale: Record<SurfaceKind, [number, number]> = {
  wood: [1.2, 0.9],
  textile: [0.27, 0.27],
  stone: [1.2, 1.2],
  plaster: [1, 1],
  metal: [0.4, 0.2],
  tile: [1.2, 1.2],
  tatami: [0.36, 0.36],
};

// Multipliers on the measured roughness and tangent-space normal of each substrate.
const response: Record<SurfaceKind, [number, number]> = {
  wood: [0.97, 1.25],
  textile: [1, 1.15],
  stone: [1.1, 0.75],
  plaster: [1, 0.85],
  tile: [0.6, 0.28],
  metal: [0.62, 1],
  tatami: [0.94, 1],
};

const kinds = new Map<string, Kind>();
function catalogue(kind: Kind, ...swatches: string[]) {
  for (const swatch of swatches) kinds.set(swatch.toLowerCase(), kind);
}
catalogue(
  'wood',
  '#96533e',
  '#b36c47',
  '#975141',
  '#55313b',
  '#a2734a',
  '#825b3f',
  '#633f2a',
  '#825337',
  '#d1b086',
  '#372a22',
  '#7c4334',
  '#bc8956',
  '#c77e51',
  '#b66c4d',
  '#e5a56c',
  '#965636',
  '#b49471',
  '#bc8c61',
  '#d4ad7b',
  '#5e402d',
  '#704831',
  '#986c48',
  '#a67b51',
  '#6a4934',
  '#71523c',
  '#412d24',
  '#8e664a',
  '#7e573f',
  '#713d37',
  '#c68161',
  '#b77256',
  '#df9c66',
  '#cc8755',
  '#d9945f',
  '#dc9059',
);
catalogue(
  'metal',
  '#d79154',
  '#c79755',
  '#dfad61',
  '#b39358',
  '#a6844f',
  '#b79052',
  '#ffbf70',
  '#443b32',
);
catalogue(
  'textile',
  '#d9c9ae',
  '#dac7aa',
  '#bca383',
  '#e3d7c4',
  '#eee4d1',
  '#f1eadc',
  '#caba9e',
  '#876047',
  '#a4885b',
  '#7a876d',
  '#626d56',
  '#384e48',
  '#6b9995',
  '#627c78',
  '#c0a778',
);
catalogue('stone', '#453426', '#635042', '#312a26', '#61574c', '#9c9586', '#524c43', '#878373');
catalogue('tile', '#d3cfc1');
catalogue('tatami', '#b5a17d');
catalogue('plaster', '#ecdfc8', '#e4d6bf', '#ddcfb5', '#f1e9d9', '#e5dfd1', '#c1b397');
catalogue('foliage', '#509375', '#76a355', '#aabb62', '#326754', '#42624c', '#669d6e', '#afbd6a');
for (const [group, values] of Object.entries(interiorFinishes)) catalogue(group as Kind, ...values);

export function villaMaterials() {
  const textures = createSurfaceMaps();
  const materials = new Map<Kind, T.MeshStandardMaterial>();
  function finish(kind: Kind) {
    const existing = materials.get(kind);
    if (existing) return existing;
    const pbr = new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: kind === 'metal' ? 0.82 : 0,
      roughness:
        kind === 'metal' ? 0.62 : kind === 'ceramic' ? 0.36 : kind === 'foliage' ? 0.64 : 0.94,
      side: kind === 'textile' || kind === 'foliage' ? T.DoubleSide : T.FrontSide,
      ...(kind in scale ? textures(kind as SurfaceKind) : {}),
    });
    pbr.name = 'villa-' + kind;
    if (kind === 'light') pbr.emissive.set('#ffe2a6');
    if (kind in scale) {
      pbr.color.copy(surfaceGain(kind as SurfaceKind));
      const [roughness, relief] = response[kind as SurfaceKind];
      pbr.roughness = roughness;
      pbr.normalScale.setScalar(relief);
    }
    materials.set(kind, pbr);
    return pbr;
  }
  const queue: { kind: Kind; geometry: T.BufferGeometry }[] = [];
  const v = new T.Vector3(),
    normal = new T.Vector3();
  // Project metric grain along the longest edge of each piece before it is rotated.
  function piece(src: T.BufferGeometry, hex: string, pos: V, rot: V = [0, 0, 0], lit = false) {
    const kind: Kind = lit ? 'light' : (kinds.get(hex.toLowerCase()) ?? 'ceramic');
    const lamina = src.userData.lamina;
    const metricUV = src.userData.metricUV && !!src.attributes.uv;
    const g = src.index ? src.toNonIndexed() : src;
    if (src !== g) src.dispose();
    const color = new T.Color(hex);
    if (!g.attributes.normal) g.computeVertexNormals();
    const { position: p, normal: n, occlusion } = g.attributes;
    if (occlusion) g.deleteAttribute('occlusion');
    const uv = g.attributes.uv || new T.BufferAttribute(new Float32Array(p.count * 2), 2);
    const tint = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    if (kind in scale) {
      const [uSize, vSize] = scale[kind as SurfaceKind];
      g.computeBoundingBox();
      const size = g.boundingBox!.getSize(v).toArray();
      const offset = pos[0] * 0.658 + pos[1] * 1.713 + pos[2] * 0.594;
      if (metricUV) {
        for (let i = 0; i < p.count; i++)
          uv.setXY(i, uv.getX(i) / uSize + offset, uv.getY(i) / vSize + offset * 0.83);
      }
      // One plane per triangle keeps rounded bevels from stretching across a face.
      for (let i = 0; !metricUV && i < p.count; i += 3) {
        normal.fromBufferAttribute(n, i);
        const ax = Math.abs(normal.x),
          ay = Math.abs(normal.y),
          az = Math.abs(normal.z);
        let a = 0,
          b = 1;
        if (ax > ay && ax > az) a = 2;
        else if (ay > az) b = 2;
        if (size[a] < size[b]) [a, b] = [b, a];
        for (let j = i; j < i + 3; j++) {
          v.fromBufferAttribute(p, j);
          uv.setXY(
            j,
            v.getComponent(a) / uSize + offset,
            v.getComponent(b) / vSize + offset * 0.83,
          );
        }
      }
    }
    g.setAttribute('uv', uv);
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot)));
    g.translate(...pos);
    // Approximate indirect floor bounce and occlusion at the foot of large joinery.
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i);
      const ao =
        (occlusion?.getX(i) ?? 1) *
        (lit
          ? 1
          : (0.88 + 0.12 * n.getY(i)) * (h > 0.004 && h < 0.13 ? 0.82 + (0.18 * h) / 0.13 : 1));
      if (lamina) {
        const v = uv.getY(i);
        // Reserve the second UV tile for broad leaves in the shared foliage batch.
        uv.setX(i, uv.getX(i) + 2);
        const light =
          (occlusion?.getX(i) ?? 1) *
          (0.69 + 0.51 * v) *
          (1 + 0.065 * Math.cos(uv.getX(i) * 25.13));
        tint.setXYZ(i, color.r * light * (0.8 + v * 0.52), color.g * light, color.b * light * 0.85);
      } else tint.setXYZ(i, color.r * ao, color.g * ao, color.b * ao);
    }
    g.setAttribute('color', tint);
    queue.push({ kind, geometry: g });
  }
  function flush(group: T.Object3D, first = 0) {
    const batches = new Map<Kind, T.BufferGeometry[]>();
    for (const { geometry, kind } of queue.splice(first)) {
      if (!batches.has(kind)) batches.set(kind, []);
      batches.get(kind)!.push(geometry);
    }
    for (const [kind, shapes] of batches) {
      const geometry = mergeGeometries(shapes, false);
      if (!geometry) throw new Error('材质合并失败 ' + kind + ' ' + group.name);
      for (const g of shapes) g.dispose();
      geometry.computeBoundingSphere();
      const mesh = new T.Mesh(geometry, finish(kind));
      mesh.name = group.name + '-' + kind;
      mesh.receiveShadow = kind !== 'light';
      mesh.castShadow = kind !== 'light' && geometry.boundingSphere!.radius > 0.05;
      mesh.userData.fixedCaster = mesh.castShadow;
      if (mesh.castShadow) mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
  return { piece, flush, queue, finish, textures };
}
