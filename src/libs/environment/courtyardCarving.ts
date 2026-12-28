import * as T from 'three';

/** Cut a polygonal lantern stone in horizontal courses. Split the UV chart
 * where a ledge meets a riser so both keep the scan's physical texel size.
 * Each rim has its own chipped outline, shared by the courses that meet there.
 */
export function lanternStone(profile: number[][], sides: number, x: number, y: number, z: number) {
  const radius = Math.max(...profile.map(([r]) => r));
  const steps = radius > 0.22 ? 4 : 1;
  const count = sides * steps;
  const positions: number[] = [],
    uv: number[] = [],
    rgb: number[] = [],
    index: number[] = [];
  const phase = 7 * x + 3 * z;
  const tau = 2 * Math.PI;
  const unit = 0.48;
  const rim = (i: number, j: number) => {
    const [r, h] = profile[j];
    const k = i % count;
    const a = (tau * Math.floor(k / steps)) / sides;
    const b = a + tau / sides;
    const f = (k % steps) / steps;
    const chip = Math.sin(k * 4.71 + h * 51 + phase) * Math.cos(k * 2.35 - h * 34);
    const width = r * (1 + 0.012 * chip);
    return [
      -width * T.MathUtils.lerp(Math.sin(a), Math.sin(b), f),
      h + chip * r * 0.005,
      width * T.MathUtils.lerp(Math.cos(a), Math.cos(b), f),
    ];
  };
  for (let j = 1; j < profile.length; j++) {
    const [r0, h0] = profile[j - 1],
      [r1, h1] = profile[j];
    const ledge = Math.abs(r1 - r0) > Math.abs(h1 - h0);
    const first = positions.length / 3;
    for (let i = 0; i <= count; i++) {
      const angle = (i / count) * tau;
      for (const row of [j - 1, j]) {
        const [a, h, b] = rim(i, row);
        positions.push(a, h, b);
        if (ledge) uv.push(x + a / unit, z + b / unit);
        else uv.push(x + (angle * radius) / unit, z + h / unit);
        const lichen = Math.max(
          0,
          Math.sin(angle * 3 + phase) + 0.6 * Math.cos(angle * 7 + h * 31),
        );
        const weather = lichen * (0.13 + 0.08 * Math.sin(h * 18 + x));
        const contact = 0.52 + 0.48 * T.MathUtils.smoothstep(y + h, -0.04, 0.19);
        const tone = contact * (0.94 + 0.074 * Math.cos(5 * angle + phase + 67 * h));
        rgb.push(tone * (1 - weather), tone * (1 - 0.3 * weather), tone * (1 - 1.6 * weather));
      }
      const k = first + i * 2;
      if (i < count) {
        if (r0) index.push(k, k + 1, k + 2);
        if (r1) index.push(k + 2, k + 1, k + 3);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Close the seam in the lighting without welding the cylindrical UV seam.
  const normal = g.getAttribute('normal');
  const n = new T.Vector3(),
    m = new T.Vector3();
  for (let i = 0; i < normal.count; i += 2 * (count + 1)) {
    for (const a of [i, i + 1]) {
      const b = a + 2 * count;
      n.fromBufferAttribute(normal, a).add(m.fromBufferAttribute(normal, b)).normalize();
      normal.setXYZ(a, n.x, n.y, n.z);
      normal.setXYZ(b, n.x, n.y, n.z);
    }
  }
  return g;
}
