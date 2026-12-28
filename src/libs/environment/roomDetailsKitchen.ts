import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  MeshStandardMaterial,
  TubeGeometry,
  Vector3,
} from 'three';

import {
  type RoomDetails,
  ash,
  brass,
  bronze,
  celadon,
  chestnut,
  china,
  clay,
  cream,
  granite,
  honey,
  indigo,
  iron,
  jade,
  linen,
  oak,
  pine,
  sage,
  sand,
  shell,
  sides,
  smoked,
  walnut,
} from './roomDetails';
import { Surfaces, turned } from './roomDetailsMesh';

function insetSink(k: RoomDetails) {
  // Sweep the rolled lip down through the stone to a sloped drain pan.
  // The outside flange overlaps all four square corners of the cutout.
  const sections = [
    [0.413, 0.236, 0.025, 0.905, 0.6],
    [0.411, 0.234, 0.026, 0.91, 1.15],
    [0.392, 0.215, 0.043, 0.911, 1],
    [0.385, 0.208, 0.044, 0.904, 0.84],
    [0.371, 0.194, 0.046, 0.759, 0.64],
    [0.366, 0.189, 0.046, 0.743, 0.59],
    [0.349, 0.172, 0.046, 0.735, 0.77],
    [0.05, 0.05, 0.049, 0.725, 0.87],
  ];
  const pos: number[] = [],
    indices: number[] = [],
    light: number[] = [];
  const stride = 24;
  sections.forEach(([w, d, r, y, ao], row) => {
    for (let i = 0; i < stride; i++) {
      const corner = Math.floor(i / 6);
      const a = ((corner + (i % 6) / 5) * Math.PI) / 2;
      const x = (corner < 2 ? 1 : -1) * (w - r) + Math.sin(a) * r;
      const z = (corner === 0 || corner === 3 ? 1 : -1) * (d - r) + Math.cos(a) * r;
      pos.push(x, y, z - (row === sections.length - 1 ? 0.083 : 0));
      light.push(ao);
      if (!row) continue;
      const p = row * stride + i,
        q = row * stride + ((i + 1) % stride);
      indices.push(p - stride, q - stride, p, q - stride, q, p);
    }
  });
  const basin = new BufferGeometry();
  basin.setAttribute('position', new Float32BufferAttribute(pos, 3));
  basin.setAttribute('occlusion', new Float32BufferAttribute(light, 1));
  basin.setIndex(indices);
  basin.computeVertexNormals();
  k.piece(basin, celadon, [-0.54, 0, -1.737]);
  turned(
    k,
    [-0.54, 0.725, -1.82],
    bronze,
    [
      [0.052, -0.004],
      [0.052, 0.001],
      [0.036, 0.002],
      [0.034, -0.006],
    ],
    24,
  );
  k.cyl(-0.54, 0.717, -1.82, 0.036, 0.036, 0.004, iron);
  for (let i = 0; i < 4; i++)
    k.box(-0.54, 0.721, -1.82, 0.07, 0.003, 0.004, bronze, 0, [0, (Math.PI * i) / 4, 0]);
}

export function kitchen(k: RoomDetails) {
  const { box, bottle, cabinet, cyl, frame, lantern, orb, plant, rod, shade, windowBay } = k;

  function cup(x: number, y: number, z: number, glaze: string) {
    turned(
      k,
      [x, y, z],
      glaze,
      [
        [0.032, 0, 0.52],
        [0.034, 0.009],
        [0.044, 0.018],
        [0.056, 0.098],
        [0.054, 0.101],
        [0.051, 0.098],
        [0.049, 0.079, 0.57],
      ],
      16,
    );
    cyl(x, y + 0.081, z, 0.05, 0.05, 0.003, '#665033');
  }

  windowBay('kitchen');
  // A shallow dresser along the west wall leaves the centre aisle open.
  k.scroll(-1, 1.589, 1.938, 0.812, 3);
  box(-3.117, 0.424, 1.571, 0.388, 0.824, 2.263, walnut);
  box(-3.099, 0.861, 1.571, 0.491, 0.051, 2.344, honey, 0.009);
  box(-3.089, 0.289, 1.571, 0.411, 0.035, 2.254, honey);
  for (const s of sides) {
    const z = 1.571 + s * 0.791;
    box(-2.907, 0.453, z, 0.055, 0.71, 0.648, oak);
    for (let i = -5; i <= 5; i++) box(-2.878, 0.453, z + i * 0.053, 0.029, 0.663, 0.021, honey);
    box(-2.853, 0.64, z - s * 0.219, 0.028, 0.084, 0.014, brass);
  }
  for (let i = 0; i < 4; i++) {
    const y = 0.921 + i * 0.025;
    cyl(-3.085, y, 0.828, 0.154, 0.099, 0.069, i % 2 ? china : celadon);
  }
  for (let i = 0; i < 3; i++) {
    const z = 1.302 + i * 0.242;
    const h = 0.208 + i * 0.046;
    cyl(-3.102, 0.887 + h / 2, z, 0.093, 0.091, h, i % 2 ? jade : china);
    cyl(-3.102, 0.897 + h, z, 0.094, 0.096, 0.021, chestnut);
  }
  cyl(-3.075, 0.918, 2.326, 0.143, 0.113, 0.062, walnut);
  orb(-3.075, 1.099, 2.326, 0.159, 0.193, 0.159, celadon);
  cyl(-3.075, 1.304, 2.326, 0.058, 0.071, 0.091, celadon);
  cyl(-3.075, 1.352, 2.326, 0.064, 0.062, 0.016, pine);
  // Hand-set glazed rectangles stop at the sides of the window reveal.
  for (const [start, end, n] of [
    [-2.29, -1.45, 5],
    [0.33, 3.21, 17],
  ]) {
    const w = (end - start) / n;
    box((start + end) / 2, 1.42, -2.086, end - start, 1.08, 0.042, sand);
    for (let i = 0; i < n; i++)
      for (let row = 0; row < 4; row++)
        box(
          start + (i + 0.5) * w,
          1.015 + row * 0.27,
          -2.051,
          w - 0.006,
          0.264,
          0.031,
          (i + row * 3) % 5 ? china : shell,
        );
  }
  cabinet(0.46, -1.737, 5.5, 0.85, 9, false, walnut, [-0.94, -0.14]);
  // Four pieces of stone leave room for a real inset basin.
  for (const [a, b] of [
    [-2.32, -0.94],
    [-0.14, 3.24],
  ])
    box((a + b) / 2, 0.878, -1.737, b - a, 0.056, 0.71, shell, 0.006);
  for (const s of sides) box(-0.54, 0.878, -1.737 + s * 0.289, 0.8, 0.056, 0.132, shell);
  insetSink(k);
  turned(
    k,
    [-0.54, 0.906, -1.993],
    brass,
    [
      [0.036, 0, 0.5],
      [0.036, 0.009],
      [0.026, 0.014],
      [0.026, 0.096],
      [0.02, 0.105],
      [0.02, 0.32],
    ],
    16,
  );
  const bend = Array.from({ length: 9 }, (_, i) => {
    const angle = (i * Math.PI) / 8;
    return new Vector3(0, 0.129 * Math.sin(angle), -0.129 * Math.cos(angle));
  });
  k.piece(
    new TubeGeometry(new CatmullRomCurve3(bend), 18, 0.02, 12),
    brass,
    [-0.54, 1.226, -1.864],
  );
  cyl(-0.54, 1.201, -1.735, 0.026, 0.026, 0.059, brass);
  cyl(-0.54, 1.177, -1.735, 0.027, 0.027, 0.005, bronze);
  rod([-0.54, 0.975, -1.993], [-0.429, 1.022, -1.993], 0.011, bronze);
  bottle(-0.154, 0.906, -1.964, jade, 0.142);
  rod([-0.154, 1.068, -1.964], [-0.216, 1.068, -1.964], 0.008, brass);
  rod([-1.328, 0.746, -1.316], [-0.802, 0.746, -1.316], 0.013, brass);
  for (const x of [-1.312, -0.818]) rod([x, 0.746, -1.432], [x, 0.746, -1.316], 0.014, brass);
  k.towel([-1.081, 0.746, -1.316], 0.326, 0.405, sage);
  plant(-1.153, 0.907, -1.846, 0.72);
  for (const y of [1.616, 2.047]) {
    for (const [x, w] of [
      [-1.871, 0.807],
      [2.631, 1.135],
    ]) {
      box(x, y, -1.933, w, 0.049, 0.366, honey, 0.006);
      for (const s of sides) {
        const px = x + s * (w / 2 - 0.105);
        rod([px, y - 0.183, -2.047], [px, y - 0.024, -1.803], 0.009, bronze);
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    cup(-2.133 + 0.169 * i, 1.641, -1.859, [pine, celadon, jade, china][i]);
    cyl(-2.042, 2.103 + 0.032 * i, -1.909, 0.13, 0.084, 0.063, i % 2 ? china : celadon);
    const x = 2.21 + i * 0.26,
      h = i % 2 ? 0.159 : 0.227;
    cyl(x, 1.641 + h / 2, -1.908, 0.089, 0.088, h, i % 2 ? jade : china);
    cyl(x, 1.658 + h, -1.908, 0.089, 0.092, 0.031, oak);
  }
  plant(-1.685, 2.072, -1.914, 0.619);
  plant(2.803, 2.072, -1.928, 0.866);
  bottle(2.293, 2.072, -1.913, pine, 0.331);
  bottle(2.445, 2.072, -1.913, clay, 0.267);

  // A pair of paddle boards, a utensil crock, and a rice cooker.
  for (const [x, height, z, tone] of [
    [0.083, 0.346, -1.949, honey],
    [0.293, 0.275, -1.866, ash],
  ] as const) {
    box(x, 0.906 + height / 2, z, 0.283, height, 0.039, tone, 0.018);
    box(x, 0.968 + height, z, 0.072, 0.139, 0.039, tone, 0.019);
    orb(x, 1.004 + height, z + 0.018, 0.012, 0.012, 0.003, walnut);
  }
  box(0.204, 0.921, -1.59, 0.512, 0.029, 0.284, honey, 0.011);
  box(0.117, 0.939, -1.606, 0.175, 0.006, 0.049, granite, 0.003);
  box(0.261, 0.944, -1.599, 0.131, 0.017, 0.033, smoked, 0.008);
  for (const x of [0.224, 0.297]) cyl(x, 0.954, -1.599, 0.003, 0.003, 0.002, brass);
  cyl(-1.892, 1.008, -1.773, 0.101, 0.103, 0.204, jade);
  cyl(-1.892, 1.111, -1.773, 0.091, 0.091, 0.005, iron);
  for (let i = -2; i <= 2; i++) {
    const x = -1.892 + i * 0.076,
      y = 1.355 - Math.abs(i - 1) * 0.027;
    rod([-1.892, 0.962, -1.773], [x, y, -1.773], 0.009, honey);
    orb(x, y, -1.773, 0.028, 0.054, 0.013, i % 2 ? oak : ash, -i * 0.17);
  }
  box(2.766, 1.032, -1.712, 0.396, 0.253, 0.412, china, 0.078);
  box(2.766, 1.129, -1.712, 0.404, 0.05, 0.417, bronze, 0.024);
  box(2.766, 1.165, -1.712, 0.398, 0.073, 0.41, china, 0.036);
  box(2.766, 1.049, -1.505, 0.21, 0.069, 0.015, iron, 0.007);
  box(2.756, 1.053, -1.496, 0.106, 0.034, 0.003, celadon);
  bottle(2.127, 0.907, -1.88, pine, 0.337);
  bottle(2.313, 0.907, -1.808, jade, 0.23);

  // Blackened steel oven, vent hood and two pot stands.
  box(1.28, 0.924, -1.712, 1.2, 0.036, 0.544, iron, 0.01);
  box(1.28, 0.484, -1.364, 1.16, 0.706, 0.134, bronze, 0.023);
  box(1.28, 0.433, -1.292, 1.059, 0.47, 0.023, iron, 0.011);
  for (let i = 0; i < 6; i++) box(1.28, 0.257 + i * 0.014, -1.278, 0.956, 0.005, 0.006, bronze);
  for (const s of sides)
    rod([1.28 + s * 0.439, 0.655, -1.303], [1.28 + s * 0.439, 0.655, -1.245], 0.013, brass);
  rod([0.792, 0.655, -1.245], [1.768, 0.655, -1.245], 0.017, brass);
  for (let i = 0; i < 5; i++) {
    const x = 0.89 + i * 0.195;
    rod([x, 0.754, -1.3], [x, 0.754, -1.253], 0.038, brass);
    box(x, 0.771, -1.252, 0.005, 0.026, 0.004, iron);
  }
  for (const x of [0.998, 1.562]) {
    cyl(x, 0.951, -1.7, 0.158, 0.158, 0.018, bronze);
    for (const s of sides)
      box(x, 0.967, -1.7, 0.402, 0.021, 0.019, iron, 0, [0, (s * Math.PI) / 4, 0]);
  }
  cyl(0.998, 1.063, -1.7, 0.171, 0.147, 0.174, jade);
  cyl(0.998, 1.159, -1.7, 0.157, 0.179, 0.029, jade);
  cyl(0.998, 1.194, -1.7, 0.039, 0.028, 0.043, walnut);
  for (const s of sides) box(0.998 + s * 0.197, 1.11, -1.7, 0.083, 0.031, 0.071, walnut, 0.015);
  orb(1.562, 1.081, -1.7, 0.144, 0.126, 0.144, bronze);
  rod([1.66, 1.058, -1.7], [1.783, 1.183, -1.7], 0.028, bronze);
  cyl(1.562, 1.194, -1.7, 0.079, 0.084, 0.024, iron);
  cyl(1.562, 1.22, -1.7, 0.018, 0.023, 0.029, brass);
  for (const s of sides)
    rod([1.562 + s * 0.114, 1.131, -1.7], [1.562 + s * 0.088, 1.328, -1.7], 0.012, bronze);
  rod([1.465, 1.328, -1.7], [1.659, 1.328, -1.7], 0.017, honey);
  box(1.28, 2.592, -1.903, 0.475, 1.281, 0.426, bronze);
  box(1.28, 1.965, -1.791, 1.317, 0.146, 0.648, bronze, 0.015);
  box(1.28, 1.921, -1.463, 1.284, 0.012, 0.012, brass);
  box(1.28, 1.888, -1.577, 0.934, 0.012, 0.029, '#ffefc6', 0, undefined, true);

  box(-2.806, 1.116, -1.698, 0.927, 2.232, 0.74, bronze, 0.035);
  for (const [cy, h] of [
    [0.325, 0.581],
    [1.425, 1.564],
  ]) {
    box(-2.806, cy, -1.292, 0.918, h, 0.132, shell, 0.037);
    box(-2.496, cy, -1.199, 0.033, h * 0.59, 0.074, chestnut, 0.013);
  }
  box(-2.798, 1.766, -1.218, 0.241, 0.031, 0.016, brass);

  const plates = new Surfaces();
  const table = k.zone('dining-set', () => {
    const cx = 0.86,
      cz = 2.93;
    shade(cx, 0.004, cz, 3.92, 3.1, 0.84);
    box(cx, 0.754, cz, 2.09, 0.078, 1.163, honey, 0.02);
    box(cx, 0.689, cz, 1.843, 0.073, 0.914, chestnut);
    box(cx, 0.796, cz, 0.393, 0.006, 1.163, sage);
    for (const s of sides) {
      const x = cx + s * 0.565;
      box(cx + s * 0.162, 0.8, cz, 0.011, 0.003, 1.16, cream);
      for (const a of sides) {
        const z = cz + a * 0.884,
          place = cz + a * 0.309;
        rod(
          [cx + s * 0.837, 0.02, cz + a * 0.435],
          [cx + s * 0.772, 0.714, cz + a * 0.377],
          0.043,
          walnut,
        );
        box(x, 0.404, z, 0.472, 0.068, 0.467, oak, 0.026);
        box(x, 0.463, z, 0.45, 0.073, 0.444, sage, 0.034);
        box(x, 0.847, z + a * 0.201, 0.453, 0.147, 0.061, honey, 0.026, [a * 0.114, 0, 0]);
        for (const dx of sides)
          for (const dz of sides)
            rod(
              [x + dx * 0.201, 0.012, z + dz * 0.19],
              [x + dx * 0.172, dz === a ? 0.856 : 0.412, z + dz * (dz === a ? 0.201 : 0.159)],
              0.021,
              chestnut,
            );
        box(x, 0.797, place, 0.596, 0.007, 0.419, linen);
        // A stepped foot, turned rim and a cobalt band inside each shallow plate.
        plates.grid(28, 6, (u, v) => {
          const index = Math.round(v * 6),
            a = u * Math.PI * 2;
          const r = [0.069, 0.101, 0.136, 0.136, 0.128, 0.092, 0.0001][index];
          const y = [0.801, 0.808, 0.83, 0.835, 0.833, 0.816, 0.815][index];
          return [
            x + Math.sin(a) * r,
            y,
            place + Math.cos(a) * r,
            index === 3 ? pine : china,
            0.84 + 0.16 * v,
          ];
        });
        cup(x - a * 0.204, 0.801, place - 0.094 * a, s === 1 ? jade : china);
        box(x - a * 0.104, 0.81, place + 0.165 * a, 0.029, 0.019, 0.062, indigo, 0.008);
        for (const offset of [0.157, 0.173])
          rod(
            [x - 0.152, 0.823, place + offset * a],
            [x + 0.152, 0.823, place + offset * a],
            0.004,
            smoked,
          );
      }
    }
    cyl(cx, 0.861, cz, 0.192, 0.101, 0.123, celadon);
    for (let i = 0; i < 5; i++) {
      const x = cx + 0.097 * Math.sin(i * 1.257),
        z = cz + 0.097 * Math.cos(i * 1.257);
      orb(x, 0.957, z, 0.065, 0.056, 0.065, '#d28f33');
      orb(x, 1.012, z, 0.019, 0.005, 0.008, '#587148', i * 0.19);
    }
  });
  table.add(plates.mesh(new MeshStandardMaterial({ vertexColors: true, roughness: 0.27 })));
  for (const s of sides) lantern(0.86 + s * 0.541, 2.187, 2.93, 0.261, 0.446);
  frame(-1.29, 1.7, 4.92, 1.05, 1.37, 0, true);
  plant(-2.566, 0, 4.05, 2.4);
}
