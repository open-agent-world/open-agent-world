import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { koiCount } from './koiSchool';

// One carp in body lengths, +X toward the mouth, +Y dorsal. The UV seam
// on the belly keeps the same scale pattern continuous across the spine.
export function koiGeometry() {
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, part: number) {
    g.setAttribute(
      'part',
      new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1),
    );
    parts.push(g);
  }
  // Distance behind the mouth, half beam, half depth, vertical offset.
  const stations = [
    [0, 0.009, 0.008, -0.018],
    [0.012, 0.032, 0.021, -0.016],
    [0.041, 0.051, 0.042, -0.008],
    [0.091, 0.073, 0.063, 0.002],
    [0.148, 0.086, 0.082, 0.005],
    [0.196, 0.095, 0.095, 0.008],
    [0.239, 0.102, 0.105, 0.011],
    [0.317, 0.106, 0.118, 0.012],
    [0.405, 0.098, 0.118, 0.013],
    [0.507, 0.081, 0.099, 0.012],
    [0.647, 0.047, 0.061, 0.004],
    [0.733, 0.024, 0.036, 0.001],
    [0.793, 0.018, 0.028, 0],
    [0.836, 0.005, 0.022, 0],
  ];
  function section(t: number, n: number) {
    let k = 1;
    while (k < stations.length - 1 && stations[k][0] < t) k++;
    const a = stations[Math.max(0, k - 2)],
      b = stations[k - 1],
      c = stations[k],
      d = stations[Math.min(k + 1, stations.length - 1)];
    const width = c[0] - b[0],
      f = (t - b[0]) / width;
    return (
      T.MathUtils.lerp(b[n], c[n], f * f * (3 - 2 * f)) +
      f *
        (1 - f) *
        width *
        (((1 - f) * (c[n] - a[n])) / (c[0] - a[0]) - (f * (d[n] - b[n])) / (d[0] - b[0]))
    );
  }
  const body = new T.BufferGeometry();
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    normals: number[] = [];
  const around = 28;
  for (let row = 0; row <= 48; row++) {
    const t = (row / 48) * 0.836;
    const w = section(t, 1),
      h = section(t, 2);
    for (let j = 0; j <= around; j++) {
      const a = (j / around - 0.5) * 2 * Math.PI;
      const y = Math.cos(a),
        z = Math.sin(a);
      pos.push(0.42 - t, section(t, 3) + h * y, w * z * (1 - 0.1 * y));
      uv.push(t, j / around - 0.5);
      // Close the normal seam analytically, including the taper towards the nose.
      const dh = section(Math.min(0.836, t + 0.002), 2) - section(Math.max(0, t - 0.002), 2);
      const dw = section(Math.min(0.836, t + 0.002), 1) - section(Math.max(0, t - 0.002), 1);
      normals.push((y * y * dh + z * z * dw) / 0.004, (y * w) / h, z);
      const i = row * (around + 1) + j;
      if (row && j) indices.push(i - around - 2, i - 1, i, i - around - 2, i, i - around - 1);
    }
  }
  body.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  body.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  body.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  body.setIndex(indices);
  add(body, 0);
  function membrane(id: number, point: (u: number, v: number) => [number, number, number]) {
    const g = new T.PlaneGeometry(1, 1, 22, 7);
    const { position, uv } = g.attributes;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, ...point(uv.getX(i), uv.getY(i)));
    g.computeVertexNormals();
    add(g, id);
  }
  // Long, slightly forked caudal lobes and a tapering dorsal sail.
  membrane(2, (u, v) => {
    const h = u * 2 - 1;
    const span = 0.137 + 0.088 * Math.pow(Math.abs(h), 1.35) - 0.044 * Math.pow(h, 12);
    return [
      -0.353 - span * v,
      h * (0.026 + 0.102 * v) * (0.98 + 0.08 * h),
      0.007 * Math.sin(5 * h) * v,
    ];
  });
  membrane(3, (u, v) => [
    0.112 - 0.35 * u - v * 0.061,
    0.12 - 0.069 * u * u + v * (0.038 + 0.041 * Math.exp(-10 * u)) - 0.025 * u,
    0.004 * v * Math.sin(5 * u),
  ]);
  for (const side of [-1, 1]) {
    for (const pelvic of [false, true]) {
      membrane(1, (u, v) => {
        const spread = (0.108 + 0.047 * Math.sin(u * Math.PI) - 0.031 * u) * (pelvic ? 0.68 : 1);
        const angle = 0.38 + 1.11 * u;
        return [
          (pelvic ? -0.106 : 0.179) - u * 0.066 - v * spread * Math.sin(angle),
          (pelvic ? -0.06 : -0.024) - 0.028 * u + 0.015 * v * Math.cos(3 * u),
          side * ((pelvic ? 0.052 : 0.084) + spread * v * Math.cos(angle)),
        ];
      });
    }
    function eye(r: number, part: number, offset: number) {
      const ball = new T.SphereGeometry(1, 14, 10).scale(r, r * 0.83, r * 0.77);
      ball.rotateX(-side * 0.49);
      ball.translate(0.316, 0.031 + offset * 0.46, side * (0.068 + offset * 0.89));
      add(ball, part);
    }
    eye(0.017, 4, 0);
    eye(0.012, 5, 0.005);
    eye(0.0082, 6, 0.01);
    eye(0.0031, 7, 0.0148);
    for (const longer of [false, true]) {
      const w = longer ? 0.035 : 0.024;
      const line = new T.CatmullRomCurve3([
        new T.Vector3(0.401, -0.018, side * w),
        new T.Vector3(0.402, -0.025, side * (w + 0.009)),
        new T.Vector3(0.395, -0.032, side * (w + 0.021)),
        new T.Vector3(longer ? 0.369 : 0.389, -0.046, side * (w + 0.03)),
      ]);
      add(new T.TubeGeometry(line, 7, 0.0025, 5), 8);
    }
  }
  const lip = new T.TorusGeometry(0.014, 0.005, 7, 18);
  lip
    .scale(1.49, 0.81, 1)
    .rotateY(Math.PI / 2)
    .translate(0.417, -0.018, 0);
  add(lip, 8);
  add(new T.SphereGeometry(1, 10, 8).scale(0.005, 0.009, 0.018).translate(0.416, -0.018, 0), 4);
  const combined = mergeGeometries(parts, false);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(combined.index);
  for (const [key, attribute] of Object.entries(combined.attributes))
    geometry.setAttribute(key, attribute);
  geometry.instanceCount = koiCount;
  for (const part of parts) part.dispose();
  return geometry;
}
