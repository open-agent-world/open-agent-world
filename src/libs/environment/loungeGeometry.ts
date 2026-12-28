import * as T from 'three';

type V = [number, number, number];

/** A turned profile in millimetres, listed from the foot up and over the lip. */
export function turned(profile: [number, number][], segments = 32) {
  return new T.LatheGeometry(
    profile.map(([radius, y]) => new T.Vector2(radius * 0.001, y * 0.001)),
    segments,
  );
}

export function cord(points: V[], radius: number, closed = false, sides = 5) {
  const path = new T.CatmullRomCurve3(
    points.map((p) => new T.Vector3(...p)),
    closed,
  );
  return new T.TubeGeometry(path, points.length - (closed ? 0 : 1), radius, sides, closed);
}

// Pinch the two faces together at the welt. The front and back share the same
// cut pattern, with a deeper crown and looser corners on the scatter cushions.
export function upholstery(kind: 'seat' | 'back' | 'scatter', side: number) {
  const loose = kind === 'scatter';
  const seat = kind === 'seat';
  const [width, height, depth, nx, ny] = loose
    ? [0.44, 0.44, 0.199, 20, 20]
    : seat
      ? [0.865, 0.757, 0.144, 28, 24]
      : [0.833, 0.541, 0.246, 24, 18];
  const geometry = new T.BufferGeometry();
  const vertices: number[] = [],
    indices: number[] = [],
    uv: number[] = [],
    light: number[] = [];
  const seam: V[] = [],
    buttons: V[] = [];
  const gather = (u: number) => 0.9 * Math.sin((Math.PI * u) / 2) + 0.1 * u;
  const buttonX = loose ? [0] : [-gather(1 / 3), gather(1 / 3)];
  const buttonY = loose ? 0 : gather(1 / 9);
  const stride = nx + 1;
  for (const face of [1, -1]) {
    const start = vertices.length / 3;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = gather((2 * i) / nx - 1),
          v = gather((2 * j) / ny - 1);
        const corner = u ** 6 * v ** 6;
        const edge = (1 - u ** 4) * (1 - v ** 4);
        const loft = loose ? Math.sqrt((1 - u * u) * (1 - v * v)) : edge ** 0.32;
        const x =
          u * (width / 2 - corner * (loose ? 0.012 : 0.02) - (loose ? 0.011 * (1 - v * v) : 0));
        const y =
          v * (height / 2 - corner * (loose ? 0.012 : 0.02) - (loose ? 0.012 * (1 - u * u) : 0));
        // Short creases running in from opposite cut edges, deepest near corners.
        const wrinkle =
          Math.sin(21 * u + 4 * v + side) * v ** 4 + Math.sin(18 * v - 5 * u + side * 2) * u ** 4;
        const puckering = (loose ? 0.009 : 0.0045) * wrinkle;
        let tuft = 0;
        if (!seat && face === 1) {
          for (const bx of buttonX) {
            const dx = ((u - bx) * width) / 2,
              dy = ((v - buttonY) * height) / 2;
            const r = Math.hypot(dx, dy);
            const folds =
              1 + 0.16 * Math.sin(5 * Math.atan2(dy, dx) + side) * Math.min(1, r / 0.05);
            tuft += Math.exp(-((r / 0.054) ** 2)) * folds;
          }
        }
        const z =
          face * loft * (depth / 2 + puckering - tuft * 0.034) +
          (loose ? 0.006 * Math.sin(4 * u + side) * v : 0);
        vertices.push(x, y, z);
        uv.push((u * width) / 2, (v * height) / 2);
        const contact = seat
          ? Math.exp(-((v - 0.4) ** 2) * 5) * Math.exp(-((u - side * 0.39) ** 2) * 3)
          : Math.max(0, -v) ** 3;
        const doll =
          seat && side === -1 ? Math.exp(-((u + 0.25) ** 2 * 10 + (v + 0.52) ** 2 * 16)) : 0;
        if (doll && face === 1) vertices[vertices.length - 1] -= 0.0065 * doll;
        light.push(
          (0.78 + 0.22 * loft) * (1 - 0.49 * tuft) * (1 - 0.43 * contact) * (1 - 0.71 * doll),
        );
        if (tuft > 0.99) buttons.push([x, y, z]);
        if (i && j) {
          const k = start + j * stride + i;
          const a = k - stride - 1,
            b = k - stride,
            c = k - 1;
          if (face === 1) indices.push(a, b, k, a, k, c);
          else indices.push(a, k, b, a, c, k);
        }
      }
    }
  }
  function stitch(i: number, j: number) {
    const k = 3 * (j * stride + i);
    seam.push([vertices[k], vertices[k + 1], vertices[k + 2]]);
  }
  for (let i = 0; i < nx; i++) stitch(i, 0);
  for (let j = 0; j < ny; j++) stitch(nx, j);
  for (let i = nx; i > 0; i--) stitch(i, ny);
  for (let j = ny; j > 0; j--) stitch(0, j);
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('occlusion', new T.Float32BufferAttribute(light, 1));
  geometry.userData.metricUV = true;
  geometry.computeVertexNormals();
  return { geometry, welt: cord(seam, loose ? 0.0032 : 0.004, true), buttons };
}

/** Wrap a wool throw around the rounded arm, then let the folds hang freely. */
export function blanket() {
  const cloth = new T.PlaneGeometry(1, 1, 44, 28);
  const { position, uv } = cloth.attributes;
  const light = new Float32Array(position.count);
  const point = (u: number, v: number): V => {
    const a = (Math.min(1, Math.max(0, (v - 0.31) / 0.215)) * Math.PI) / 2;
    const drop = Math.max(0, v - 0.525);
    const phase = u * 29 + Math.sin(8 * u + v * 2) + Math.cos(5 * v + u * 3);
    const wave = (0.008 + 0.017 * v) * (Math.sin(phase) + 0.35 * Math.sin(phase * 1.9 + 1));
    const wrap = Math.min(1.43, Math.abs(u) * 3.1);
    const fall = (1 - Math.cos(wrap)) * 0.105 * (1 - v);
    const edge = Math.sign(u) * Math.sin(wrap) * 0.13;
    return [
      edge + u * 0.105 * v + 0.012 * Math.sin(6 * v + u),
      0.722 -
        fall +
        Math.cos(a) * wave -
        0.133 * (1 - Math.cos(a)) -
        0.56 * drop +
        v * v * (0.026 * u + 0.011 * Math.sin(u * 14)),
      0.107 + 0.79 * Math.min(0.31, v) + (0.133 + wave) * Math.sin(a) + 0.022 * drop,
    ];
  };
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i),
      v = 0.5 - position.getY(i);
    position.setXYZ(i, ...point(u, v));
    uv.setXY(i, u * 0.4, v * 0.73);
    light[i] = 0.93 + 0.07 * Math.sin(29 * u + Math.sin(8 * u + v * 2) + Math.cos(5 * v + u * 3));
  }
  cloth.setAttribute('occlusion', new T.BufferAttribute(light, 1));
  cloth.userData.metricUV = true;
  cloth.computeVertexNormals();
  return { cloth, point };
}

// The petiole and midrib meet at the same point, and the blade droops under
// its own weight. Each side rolls independently around the midrib.
export function leafBlade(i: number, reach: number, height: number, scale: number) {
  const sheet = new T.PlaneGeometry(1, 1, 8, 14);
  const { position, uv } = sheet.attributes;
  const width = 0.057 + 0.013 * Math.sin(17 * i);
  const length = 0.215 + 0.041 * Math.cos(18 * i);
  const angle = 0.15 + 2.1 * (height - 0.15);
  const path = (v: number): V => [
    scale * 0.021 * Math.sin(i * 7) * v * v,
    scale * (0.219 + height + length * (Math.sin(angle) * v - 0.68 * v * v)),
    scale * (reach + length * (v * Math.cos(angle) * 0.87 + 0.07 * Math.sin(v * Math.PI))),
  ];
  for (let k = 0; k < position.count; k++) {
    const u = 2 * uv.getX(k) - 1,
      v = uv.getY(k);
    const [x, y, z] = path(v);
    const spread = width * scale * (Math.sin(Math.PI * v) ** 0.73 + 0.013) * (1.19 - 0.55 * v);
    const roll =
      u * u * (0.21 + 0.12 * Math.sin(v * 12 + i)) +
      u * (v - 0.45) * Math.sin(i * 2) +
      u ** 4 * 0.048 * Math.cos(v * 23 + i);
    position.setXYZ(k, x + spread * u, y + roll * spread, z + roll * spread * (v - 0.35));
  }
  sheet.computeVertexNormals();
  sheet.userData.lamina = true;
  const stem = cord(
    [[0, 0.22 * scale, 0], [0, (0.22 + height * 0.66) * scale, reach * 0.32 * scale], path(0)],
    0.0038 * scale,
  );
  const vein = cord(
    Array.from({ length: 10 }, (_, j) => path(j * 0.1)),
    0.00087 * scale,
    false,
    3,
  );
  return { sheet, stem, vein };
}
