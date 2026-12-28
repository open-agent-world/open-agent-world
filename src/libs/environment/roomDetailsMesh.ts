import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
} from 'three';

import { paint, seeded } from './homeTextures';
import type { HouseKit } from './houseInteriors';

/** A single wall runs up the outside, over the lip and back down the inside.
 * Profile heights are local, so the foot can rest exactly on its support. */
export function turned(
  k: HouseKit,
  origin: [number, number, number],
  color: string,
  profile: [radius: number, height: number, light?: number][],
  segments = 20,
) {
  const surface = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
  const occlusion = new Float32Array(surface.attributes.position.count);
  for (let i = 0; i < occlusion.length; i++) occlusion[i] = profile[i % profile.length][2] ?? 1;
  surface.setAttribute('occlusion', new Float32BufferAttribute(occlusion, 1));
  k.piece(surface, color, origin);
}

type Sample = [
  x: number,
  y: number,
  z: number,
  color: string,
  light?: number,
  texU?: number,
  texV?: number,
];

/** Collect curved pieces with one material into one indexed mesh per furnishing. */
export class Surfaces {
  private positions: number[] = [];
  private tints: number[] = [];
  private uv: number[] = [];
  private indices: number[] = [];

  grid(
    cols: number,
    rows: number,
    sample: (u: number, v: number) => Sample,
    width = 1,
    height = 1,
  ) {
    const tint = new Color();
    const stride = cols + 1;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows;
        const [x, y, z, color, light = 1, texU = u, texV = v] = sample(u, v);
        tint.set(color).multiplyScalar(light);
        const p = this.positions.length / 3;
        this.positions.push(x, y, z);
        this.uv.push(texU * width, texV * height);
        this.tints.push(tint.r, tint.g, tint.b);
        if (i && j) this.indices.push(p - stride - 1, p - stride, p, p - stride - 1, p, p - 1);
      }
    }
  }

  mesh(material: Material) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.tints, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = mesh.castShadow = !(material instanceof MeshBasicMaterial);
    return mesh;
  }
}

// Pick up the same weave and roughness maps as the base upholstery. Keep these
// indexed curves separate from the non-indexed box batches.
export function upholstered(k: HouseKit, name: string, base: () => void) {
  const group = k.zone(name, base);
  const fabric = group.children.find(
    (item): item is Mesh<BufferGeometry, MeshStandardMaterial> =>
      item instanceof Mesh && item.material instanceof MeshStandardMaterial,
  );
  const surfaces = new Surfaces();
  return {
    surfaces,
    finish() {
      const mat =
        fabric?.material ??
        new MeshStandardMaterial({
          roughness: 0.95,
          side: DoubleSide,
          vertexColors: true,
        });
      group.add(surfaces.mesh(mat));
    },
  };
}

export function paperLamp() {
  const random = seeded(731);
  const map = paint(384, 384, (c) => {
    const falloff = c.createLinearGradient(0, 0, 0, 384);
    falloff.addColorStop(0, '#ad7b4a');
    falloff.addColorStop(0.13, '#e6ba86');
    falloff.addColorStop(0.45, '#ffe5b8');
    falloff.addColorStop(0.69, '#ffedc8');
    falloff.addColorStop(1, '#c39869');
    c.fillStyle = falloff;
    c.fillRect(0, 0, 384, 384);
    for (let i = 0; i < 8500; i++) {
      c.fillStyle = i % 2 ? '#fff7d32c' : '#91643617';
      c.fillRect(random() * 384, random() * 384, 0.6 + random() * 5, 0.9);
    }
    for (let j = 0; j < 24; j++) {
      c.fillStyle = '#90603599';
      c.fillRect(0, j * 16, 384, 1.8);
      c.fillStyle = '#fffffb5c';
      c.fillRect(0, j * 16 + 2, 384, 1.4);
      if (j % 3 === 0) {
        c.fillStyle = '#8e653539';
        c.fillRect(j * 16, 0, 1.2, 384);
      }
    }
  });
  const material = new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide });
  return (r: number, h: number) => {
    const shape = new Surfaces();
    shape.grid(28, 12, (u, v) => {
      const a = Math.PI * 2 * u;
      const radius = r * Math.sqrt(1 - ((v - 0.5) / 0.56) ** 2);
      return [
        Math.sin(a) * radius,
        h * (v - 0.5),
        Math.cos(a) * radius,
        '#fffdf9',
        0.925 + 0.064 * Math.cos(a - 1.3),
      ];
    });
    return shape.mesh(material);
  };
}
