import { DoubleSide, MeshStandardMaterial } from 'three';

import { paint, seeded } from './homeTextures';
import {
  type Point3,
  type RoomDetails,
  brass,
  bronze,
  celadon,
  chestnut,
  china,
  clay,
  honey,
  interiorFinishes,
  jade,
  oak,
  pine,
  sides,
  smoked,
  walnut,
} from './roomDetails';
import { Surfaces, turned } from './roomDetailsMesh';

// The two halves share a sampler. UVs follow the veins even as each blade twists.
function leafAndPetalMap() {
  const random = seeded(6914);
  return paint(512, 512, (c) => {
    c.fillStyle = '#edeadf';
    c.fillRect(0, 0, 512, 512);
    const crossSection = c.createLinearGradient(0, 0, 256, 0);
    for (const [t, color] of [
      [0, '#fff7cd'],
      [0.08, '#e5e4ce'],
      [0.47, '#cad1b7'],
      [0.496, '#a6ac93'],
      [0.502, '#fffcd6'],
      [0.53, '#f2efdd'],
      [0.93, '#dddcc7'],
      [1, '#fff8da'],
    ] as const)
      crossSection.addColorStop(t, color);
    c.fillStyle = crossSection;
    c.fillRect(0, 0, 256, 512);
    for (const side of sides) {
      for (let i = 0; i < 38; i++) {
        const y = i * 16 + random() * 6;
        c.beginPath();
        c.moveTo(128, y);
        c.quadraticCurveTo(128 + side * 66, y - 16, 128 + side * 129, y - 85);
        c.lineWidth = 1 + random() * 2;
        c.strokeStyle = i % 2 ? '#fffad046' : '#5a692534';
        c.stroke();
      }
      for (let i = 0; i < 25; i++) {
        const dx = side * i * 5;
        c.beginPath();
        c.moveTo(384 + dx * 0.2, 512);
        c.quadraticCurveTo(384 + dx * 1.1, 310, 384 + dx, 0);
        c.strokeStyle = '#b5677938';
        c.stroke();
      }
    }
    for (let i = 0; i < 8900; i++) {
      c.fillStyle = i % 2 ? '#ffffff30' : '#6a4c341e';
      c.fillRect(random() * 512, random() * 512, random() * 2, 1 + random() * 3);
    }
  });
}

export function garden(k: RoomDetails) {
  const { box, cabinet, cyl, lantern, orb, picture, plant, rod } = k;
  const random = seeded(545);
  const [fir, laurel, leaf, fern, fresh] = interiorFinishes.foliage;
  // The bedroom floor bridges the garden. Keep the glazed ridge and its
  // exposed rafters below the soffit, and each eave flush with its side wall.
  const span = 3.34,
    depth = 3.46,
    eave = 2.762,
    peak = 3.174;
  const pitch = Math.atan2(peak - eave, span);
  const slope = Math.hypot(span, peak - eave);
  for (const s of sides) {
    picture(s * span, eave / 2, depth / 2, depth, eave, k.view, (-s * Math.PI) / 2);
    const roof = picture((s * span) / 2, (peak + eave) / 2, depth / 2, slope, depth, k.view);
    roof.rotation.set(Math.PI / 2, 0, -s * pitch, 'ZXY');
    roof.name = 'conservatory-skylight';
    // Trim the end panes to the slope of the rafters.
    const gable = picture(
      (s * span) / 2,
      (peak + eave) / 2,
      depth,
      span,
      peak - eave,
      k.view,
      Math.PI,
    );
    const vertices = gable.geometry.attributes.position;
    for (let j = 0; j < vertices.count; j++)
      if (s * vertices.getX(j) < 0) vertices.setY(j, (eave - peak) / 2);
    for (let i = 0; i <= 4; i++) {
      const z = 0.041 + (i * (depth - 0.082)) / 4;
      box(3.308 * s, eave / 2, z, 0.086, eave, 0.069, bronze);
      box((span * s) / 2, (peak + eave) / 2 - 0.022, z, slope, 0.077, 0.069, oak, 0, [
        0,
        0,
        -s * pitch,
      ]);
    }
    for (const y of [0.223, 1.102, 2.427, eave])
      box(3.304 * s, y, depth / 2, 0.083, 0.054, depth, bronze);
    box((s * span) / 2, (peak + eave) / 2 - 0.025, depth / 2, 0.049, 0.074, depth, bronze);
  }
  box(0, peak - 0.025, depth / 2, 0.117, 0.106, depth, walnut);
  picture(0, eave / 2, depth, 2 * span, eave, k.view, Math.PI);
  for (let i = -4; i <= 4; i++) {
    const h = peak - (Math.abs(i) * (peak - eave)) / 4;
    box(i * 0.827, h / 2, 3.424, 0.067, h, 0.077, bronze);
  }
  for (const y of [0.223, 1.102, 2.427, eave]) box(0, y, 3.42, 6.681, 0.054, 0.084, bronze);
  box(0, 1.13, 3.375, 6.681, 0.012, 0.012, brass);
  for (const x of [-1.67, 0, 1.67]) lantern(x, 2.384, 0.885, 0.147, 0.317, x ? 2.942 : 3.104);

  function pot(x: number, y: number, z: number, r: number, color: string) {
    turned(
      k,
      [x, y, z],
      color,
      [
        [0, 0, 0.51],
        [0.71 * r, 0, 0.52],
        [0.74 * r, 0.11 * r],
        [0.96 * r, 0.96 * r, 0.73],
        [1.036 * r, r],
        [1.04 * r, 1.14 * r],
        [0.93 * r, 1.16 * r],
        [0.9 * r, 1.07 * r, 0.48],
      ],
      16,
    );
    cyl(x, y + r * 1.086, z, r * 0.921, r * 0.921, 0.004, smoked);
  }

  const chlorophyll = new MeshStandardMaterial({
    name: 'greenhouse-foliage',
    map: leafAndPetalMap(),
    vertexColors: true,
    roughness: 0.67,
    side: DoubleSide,
  });
  const nursery = new Surfaces();
  // Fold each blade about the midrib. New leaves stand up and older ones
  // fall outwards, forming an overlapping rosette with a single rooted centre.
  function blade(
    mesh: Surfaces,
    root: Point3,
    height: number,
    reach: number,
    width: number,
    a: number,
    curl: number,
    pigment: string,
  ) {
    const phase = random() * 6.28;
    mesh.grid(2, 7, (u, v) => {
      const t = u * 2 - 1;
      const spread = width * (0.05 + Math.sin(v * Math.PI) ** 0.82) * (1.12 - 0.31 * v);
      const forward = reach * v * (0.52 + 0.48 * v);
      const side = t * spread + width * Math.sin(4 * v + phase) * v * 0.32;
      const edge = Math.abs(t) * spread * (0.29 + 0.13 * Math.sin(14 * v + phase));
      const twist = 0.57 * Math.sin(phase + 3 * v) * v;
      return [
        root[0] + Math.cos(a) * forward - Math.sin(a) * side * Math.cos(twist),
        root[1] + height * v + curl * 4 * v * (1 - v) + edge + side * Math.sin(twist),
        root[2] + Math.sin(a) * forward + Math.cos(a) * side * Math.cos(twist),
        pigment,
        (0.35 + 0.93 * v) * (0.89 + 0.39 * (1 - Math.abs(t))),
        0.005 + 0.49 * u,
        v,
      ];
    });
  }
  function bloom(mesh: Surfaces, root: Point3, size: number, a: number) {
    for (let i = 0; i < 5; i++) {
      const b = i * Math.PI * 0.4 + 0.318 + 0.19 * Math.sin(7 * a);
      mesh.grid(3, 4, (u, v) => {
        const lateral = (u - 0.5) * (0.58 + 0.43 * v) * Math.sin(Math.PI * v) ** 0.52;
        const along = size * (v * Math.cos(b) - lateral * Math.sin(b));
        const up = size * (v * Math.sin(b) + lateral * Math.cos(b));
        const depth =
          size * (0.51 * v - 0.24 * v ** 3 + 0.84 * lateral ** 2 + v * 0.08 * Math.sin(b));
        return [
          root[0] + along * Math.cos(a) + depth * Math.sin(a),
          root[1] + up,
          root[2] - along * Math.sin(a) + depth * Math.cos(a),
          v < 0.25 ? '#e3aa5f' : v < 0.5 ? '#f6d2bb' : china,
          0.76 + 0.54 * v,
          0.505 + 0.49 * u,
          v,
        ];
      });
    }
    const tip: Point3 = [
      root[0] + size * 0.27 * Math.sin(a),
      root[1] + size * 0.067,
      root[2] + size * 0.27 * Math.cos(a),
    ];
    rod(root, tip, 0.142 * size, '#dbb461');
  }
  function orchid(x: number, y: number, z: number, scale: number, glaze: string) {
    const r = 0.141 * scale;
    pot(x, y, z, r, glaze);
    const base = y + 1.08 * r;
    for (let i = 0; i < 9; i++)
      blade(
        nursery,
        [x, base, z],
        r * (0.52 + i * 0.157),
        r * (1.97 - i * 0.098),
        r * 0.374,
        i * 2.399,
        r * 0.577,
        i % 3 ? laurel : leaf,
      );
    let prev: Point3 = [x, base, z];
    for (let i = 0; i <= 6; i++) {
      const a = i * 0.345;
      const next: Point3 = [
        x + 1.239 * r * (1 - Math.cos(a)),
        base + r * (2.157 + Math.sin(a) * 1.92),
        z,
      ];
      rod(prev, next, 0.005 * scale, fir);
      prev = next;
      if (i < 2 || i % 2) continue;
      bloom(nursery, next, r * 0.553, Math.sin(i * 2.4) * 0.69);
    }
  }
  // Hanging vines descend beyond the edge of the pot, clear of the worktop.
  for (const x of [-2.509, 1.061]) {
    const top = peak - ((peak - eave) * Math.abs(x)) / span;
    const y = top - 0.846;
    pot(x, y, 0.898, 0.162, jade);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      rod(
        [x, top - 0.047, 0.898],
        [x + Math.cos(a) * 0.163, y + 0.168, 0.898 + Math.sin(a) * 0.163],
        0.004,
        brass,
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4;
      let prev: Point3 = [x, y + 0.174, 0.898];
      for (let j = 0; j < 6 + (i % 3); j++) {
        const next: Point3 = [
          x + 0.204 * Math.cos(a) + 0.03 * Math.sin(j * 0.93),
          y + 0.236 - j * (0.08 + random() * 0.012),
          0.898 + 0.213 * Math.sin(a),
        ];
        rod(prev, next, 0.004, fir);
        blade(
          nursery,
          next,
          -0.095,
          0.122,
          0.052,
          a + (j % 2 ? 0.85 : -0.85),
          0.029,
          [fern, leaf, laurel][(i + j) % 3],
        );
        prev = next;
      }
    }
  }

  cabinet(-0.715, 0.349, 4.504, 0.936, 8);
  // A small propagation bench with a cedar trellis and green glazed watering can.
  for (let i = 0; i < 13; i++) box(-2.796 + i * 0.341, 1.648, 0.145, 0.025, 1.422, 0.029, oak);
  for (let i = 0; i < 5; i++) box(-0.75, 1.039 + i * 0.304, 0.126, 4.141, 0.028, 0.032, oak);
  box(-0.75, 1.901, 0.233, 4.222, 0.049, 0.296, honey, 0.007);
  for (const x of [-2.331, -0.731, 0.785]) plant(x, 1.926, 0.229, 0.716);
  for (const x of [-1.685, -1.351, 0.061]) pot(x, 1.926, 0.247, 0.108, clay);
  orchid(-2.416, 0.936, 0.397, 0.992, pine);
  orchid(-1.691, 0.936, 0.408, 0.728, celadon);
  plant(-0.271, 0.936, 0.383, 1.209);
  orchid(0.693, 0.936, 0.405, 1.131, clay);
  cyl(-1.038, 1.077, 0.417, 0.114, 0.126, 0.282, jade);
  rod([-0.963, 1.024, 0.417], [-0.768, 1.217, 0.417], 0.024, jade);
  orb(-0.749, 1.241, 0.417, 0.059, 0.029, 0.052, brass, -0.831);
  const handle = (a: number): Point3 => [
    -1.038 + 0.102 * Math.cos(a),
    1.215 + 0.139 * Math.sin(a),
    0.417,
  ];
  for (let i = 0; i < 8; i++) {
    rod(handle((i * Math.PI) / 8), handle(((i + 1) * Math.PI) / 8), 0.011, walnut);
  }
  k.zone('orchids', () => k.shade(-1.038, 0.938, 0.417, 0.582, 0.416)).add(
    nursery.mesh(chlorophyll),
  );
  for (let i = 0; i < 3; i++) plant(-2.746, 0, 1.117 + i * 0.681, 1.248 + random() * 1.217);
  const border = new Surfaces();
  const planters = k.zone('garden-window-plants', () => {
    box(0, 0.206, 3.008, 5.887, 0.412, 0.547, smoked);
    box(0, 0.415, 3.008, 5.873, 0.016, 0.507, '#524c43');
    for (const s of sides) {
      box(0, 0.391, 3.008 + 0.264 * s, 5.969, 0.171, 0.046, honey);
      box(2.958 * s, 0.241, 3.008, 0.064, 0.469, 0.576, chestnut);
    }
    for (let i = -23; i <= 23; i++) box(0.123 * i, 0.177, 2.731, 0.098, 0.299, 0.032, oak);
    for (let i = 0; i < 21; i++) {
      const x = -2.75 + i * 0.275,
        z = 2.898 + random() * 0.195;
      const h = 0.275 + random() * 0.327;
      // A scatter of small stones grounds each crown in the planter.
      for (let j = 0; j < 9; j++) {
        const a = i * 5.39 + j * 2.4,
          radius = 0.046 + 0.009 * j;
        const px = x + radius * Math.cos(a),
          pz = z + radius * Math.sin(a);
        border.grid(5, 1, (u, v) => {
          const r = (v ? 0 : 0.024) * (1 + 0.24 * Math.sin(a + 13 * u));
          return [
            px + r * Math.sin(u * 6.283),
            0.421 + 0.014 * v,
            pz + 0.68 * r * Math.cos(u * 6.283),
            j % 3 ? '#4c3931' : '#967a58',
            v ? 1 : 0.48,
            0.81,
            0.65,
          ];
        });
      }
      for (let j = 0; j < 9; j++) {
        const growth = j / 9;
        blade(
          border,
          [x, 0.422, z],
          h * (0.14 + growth),
          0.268 - 0.14 * growth,
          0.043 + 0.037 * random(),
          i * 0.887 + j * 2.399,
          0.079 * (1 - growth),
          [leaf, fern, laurel, fresh][(i + j) % 4],
        );
      }
      if (i % 3) continue;
      const height = h + 0.248,
        drift = 0.111 * Math.cos(i);
      let prev: Point3 = [x, 0.422, z];
      for (let j = 0; j < 5; j++) {
        const t = 1 - ((4 - j) * 0.069) / height;
        const base: Point3 = [x + drift * t * t, 0.422 + height * t, z];
        rod(prev, base, 0.005, fir);
        const a = i + j * 2.4;
        const tip: Point3 = [
          base[0] + Math.sin(a) * 0.052,
          base[1] + 0.018,
          z + Math.cos(a) * 0.052,
        ];
        rod(base, tip, 0.003, leaf);
        bloom(border, tip, 0.062 - 0.004 * j, a);
        prev = base;
      }
    }
  });
  planters.add(border.mesh(chlorophyll));
}
