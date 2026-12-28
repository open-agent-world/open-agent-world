import { BufferGeometry, Float32BufferAttribute } from 'three';

import type { HouseKit } from './houseInteriors';

function surface(p: number[], faces: number[], shade: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('occlusion', new Float32BufferAttribute(shade, 1));
  g.setIndex(faces);
  return g;
}

// Two bevels form a dark V along the grain. At the narrow butt joints
// the subfloor itself supplies the shadow line.
export function board(w: number, d: number, gap: number) {
  const a = (w - gap) / 2,
    b = d / 2;
  const bevel = gap * 0.68;
  const v = b - bevel;
  const lip = -bevel * 1.3;
  return surface(
    [-a, 0, -v, -a, 0, v, a, 0, v, a, 0, -v, -a, lip, -b, -a, lip, b, a, lip, b, a, lip, -b],
    [0, 1, 2, 0, 2, 3, 1, 5, 6, 1, 6, 2, 3, 7, 4, 3, 4, 0],
    [1, 1, 1, 1, 0.27, 0.27, 0.27, 0.27],
  );
}

// A planed length of timber. Only bevel the four long edges and omit
// end grain where a mortise buries both ends.
export function joinery({ piece }: HouseKit) {
  return (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    bevel = 0.004,
    capped = false,
  ) => {
    const size = [w, h, d];
    const axis = size.indexOf(Math.max(...size));
    const a = size[(axis + 1) % 3] / 2,
      b = size[(axis + 2) % 3] / 2;
    const r = Math.min(bevel, a * 0.8, b * 0.8);
    const section = [
      [-a + r, -b],
      [a - r, -b],
      [a, -b + r],
      [a, b - r],
      [a - r, b],
      [-a + r, b],
      [-a, b - r],
      [-a, -b + r],
    ];
    const p: number[] = [],
      faces: number[] = [],
      shade: number[] = [];
    for (const sign of [-1, 1]) {
      const l = (sign * size[axis]) / 2;
      for (const [u, v] of section) {
        if (axis === 0) p.push(l, u, v);
        else if (axis === 1) p.push(v, l, u);
        else p.push(u, v, l);
        shade.push(1);
      }
    }
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      faces.push(i, j, j + 8, i, j + 8, i + 8);
      if (capped && i > 0 && i < 7) faces.push(0, j, i, 8, i + 8, j + 8);
    }
    piece(surface(p, faces, shade), color, [x, y, z]);
  };
}

// Interlocking ceramic pans with raised rolls and a dark underside at
// each overlap. The second-storey eave is only seen from below.
export function pans(
  k: HouseKit,
  left: number,
  right: number,
  front: number,
  depth: number,
  height: number,
  courses: number,
) {
  const p: number[] = [],
    faces: number[] = [],
    shade: number[] = [];
  const tiles = Math.round((right - left) / 0.311);
  const wave =
    height > 6
      ? [
          [0, 0.043],
          [0.22, 0.004],
          [0.69, 0.004],
        ]
      : [
          [0, 0.043],
          [0.1, 0.033],
          [0.22, 0.004],
          [0.59, 0],
          [0.88, 0.019],
        ];
  const cols = tiles * wave.length + 1;
  for (let row = 0; row <= 2 * courses; row++) {
    const t = Math.floor(row / 2) / courses;
    const lip = row % 2 === 1;
    for (let i = 0; i < cols; i++) {
      const [u, roll] = wave[i % wave.length];
      const tile = Math.floor(i / wave.length);
      const x = left + ((right - left) * (tile + u)) / tiles;
      const y = height + (row === 0 ? 0.072 : 0.106 + depth * t * 0.046 + roll + (lip ? 0.018 : 0));
      p.push(x, y, front + depth * t);
      const variation = Math.sin(tile * 4.47 + Math.floor(row / 2) * 3.13) * 0.062;
      shade.push((0.9 + roll * 4.2 + variation) * (lip ? 1.09 : 0.61));
      const j = row * cols + i;
      if (row && i) faces.push(j - cols - 1, j - 1, j, j - cols - 1, j, j - cols);
    }
  }
  // Fill the exposed cut ends next to the balcony flashing.
  for (const col of [0, cols - 1]) {
    let prev = col;
    for (let row = 2; row <= 2 * courses; row += 2) {
      const j = row * cols + col,
        q = shade.length;
      p.push(p[3 * j], height + 0.072, p[3 * j + 2]);
      shade.push(0.42);
      if (col !== 0) faces.push(j - cols, j, q, j - cols, q, prev);
      else faces.push(j - cols, q, j, j - cols, prev, q);
      prev = q;
    }
  }
  k.piece(surface(p, faces, shade), '#4f5651', [0, 0, 0]);
}
