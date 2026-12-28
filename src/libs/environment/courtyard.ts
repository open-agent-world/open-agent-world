import * as T from 'three';

import { Garden, sheet } from './courtyardGeometry';
import { buildPavilion } from './courtyardPavilion';
import { StoneSeams, boulder } from './courtyardStone';
import { bridge as crossing, pond, rooms } from './housePlan';
import type { createSurfaceMaps } from './surfaceMaps';

const tau = 2 * Math.PI;
const bridgeX = crossing.x;
const cedar = '#995938',
  oldWood = '#653b28',
  sumi = '#3a2923';
const iron = '#45433b',
  bronze = '#998058',
  tile = '#50545a';
const boundary: [number, number][] = [
  [-10.2, -17.95],
  [-10.2, -4.15],
  [10.2, -4.15],
  [10.2, -17.95],
  [-10.2, -17.95],
];
const lanterns = [
  [-2.05, -5.5, 0.73],
  [3.89, -10.92, 0.95],
  [-5.62, -7.16, 0.74],
  [-1.52, -12.82, 0.96],
  [7.58, -6.78, 0.81],
];
type Contact = [x: number, z: number, radius: number];

/** Concentric rings end at the four straight walls. The waterline crosses
 * the irregular sloped band inside the water mesh's 2.8% bleed. */
function basin(g: Garden, contacts: Contact[]) {
  const bed = new T.Color('#495b57'),
    shore = new T.Color('#837961');
  const greens = [new T.Color('#5b6442'), new T.Color('#8e9e65')];
  const colors: number[] = [];
  const land = sheet(
    224,
    46,
    (u, v) => {
      const side = Math.min(3, Math.floor(u * 4)),
        t = u * 4 - side;
      const [ax, az] = boundary[side],
        [bx, bz] = boundary[side + 1];
      const dx = ax + t * (bx - ax) - pond.x,
        dz = az + t * (bz - az) - pond.z;
      const radius = Math.hypot(dx / pond.rx, dz / pond.rz);
      const ring = Math.round(v * 46);
      const lip = 1 + 0.009 * Math.sin(33 * t) + 0.007 * Math.cos(90 * t);
      const r =
        ring <= 9
          ? (0.968 * ring) / 9
          : ring === 10
            ? lip
            : 1.042 + ((radius - 1.042) * (ring - 11)) / 35;
      const x = pond.x + (dx * r) / radius,
        z = pond.z + (dz * r) / radius;
      const speckle =
        0.23 * Math.sin(1.8 * x + z) +
        0.16 * Math.cos(3 * z - x) +
        0.12 * Math.sin(8 * x + 5 * z) +
        0.36 * (g.random() - 0.5);
      const color = greens[0].clone().lerp(greens[1], T.MathUtils.clamp(0.59 + speckle, 0, 1));
      const wall = Math.min(10.2 - Math.abs(x), z + 17.95);
      let ao = 0.58 + 0.42 * T.MathUtils.smoothstep(wall, 0, 0.96);
      for (const [cx, cz, radius] of contacts) {
        const s = ((x - cx) ** 2 + (z - cz) ** 2) / (radius * radius);
        if (s < 3) ao *= 0.31 + 0.69 * T.MathUtils.smoothstep(s, 0.06, 3);
      }
      const rim = 1 - T.MathUtils.smoothstep(r, 1, 1.12 + 0.14 * speckle);
      ao *= 0.69 + 0.31 * T.MathUtils.smoothstep(r, 1, 1.055);
      color.lerp(shore, rim).lerp(bed, 1 - T.MathUtils.smoothstep(r, 0.79, 1.04));
      color.multiplyScalar(Math.max(0.16, ao) * (1 + speckle * 0.22));
      colors.push(color.r, color.g, color.b);
      return [
        x,
        ring < 10 ? -0.69 + 0.45 * r * r + speckle * 0.12 * r : ring === 10 ? -0.115 : -0.018,
        z,
      ];
    },
    undefined,
    'first',
  );
  land.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.add(land, 'ground', '#ffffff');
}

function stones(g: Garden, contacts: Contact[], seams: StoneSeams) {
  const random = g.random;
  function rock(x: number, y: number, z: number, rx: number, ry: number, rz: number, moss = true) {
    if (moss && rx >= 0.1) {
      boulder(g, x, y, z, rx, ry, rz);
      contacts.push([x, z, rx]);
      for (let j = 0; j < 5; j++) {
        const theta = random() * tau;
        const a = x + Math.cos(theta) * rx,
          b = z + Math.sin(theta) * rx * 0.87;
        const radial = Math.hypot((a - pond.x) / pond.rx, (b - pond.z) / pond.rz);
        if (radial > 1.045 && b < -4.26)
          seams.tuft(a, b, 0.052 + random() * 0.121, 0.05 + rx * 0.18);
      }
      return;
    }
    const pebble = rx < 0.095 ? new T.OctahedronGeometry(1) : new T.IcosahedronGeometry(1);
    const tint = new T.Color('#978c7f').multiplyScalar(0.51 + 0.53 * random());
    pebble
      .rotateZ(0.56)
      .scale(rx, ry, rz)
      .rotateY(random() * tau)
      .translate(x, y, z);
    g.add(pebble, 'rock', tint);
  }
  // Irregular groups, with shallow gravel shelves between them.
  for (let i = 0; i < 105; i++) {
    const a = (tau * (i + random() * 0.76)) / 105;
    const r = 0.975 + random() * 0.086;
    const x = pond.x + pond.rx * r * Math.cos(a),
      z = pond.z + pond.rz * r * Math.sin(a);
    if (Math.abs(x - bridgeX) < 1.26) continue;
    const size = 0.14 + random() * (0.22 + 0.13 * Math.cos(6 * a));
    rock(
      x,
      -0.08 - 2.3 * Math.max(0, 1 - r),
      z,
      size,
      size * (0.52 + random() * 0.72),
      size * (0.63 + random() * 0.43),
    );
    for (let j = 0; j < 4; j++) {
      const pebble = 0.025 + 0.068 * random();
      const offset = random() * 0.47;
      const a1 = x + offset * Math.cos(a),
        b1 = z + offset * Math.sin(a);
      const radial = Math.hypot((a1 - pond.x) / pond.rx, (b1 - pond.z) / pond.rz);
      if (radial < 1.015 || radial > 1.115) continue;
      rock(
        a1,
        -0.024 - Math.max(0, 1.042 - radial) * 2.3,
        b1,
        pebble,
        pebble * 0.76,
        pebble * 0.81,
        false,
      );
    }
  }
  for (const [x, z, w, h] of [
    [-5.76, -5.28, 0.4, 0.41],
    [5, -10.3, 0.5, 0.55],
    [-6.98, -17.25, 0.54, 0.54],
    [-4.26, -6.26, 0.5, 0.48],
    [-3.52, -10.98, 0.67, 0.68],
    [-4.27, -10.75, 0.44, 0.83],
    [4.53, -7.07, 0.5, 0.38],
    [4.94, -7.81, 0.6, 0.73],
    [-8.84, -12.05, 0.84, 1.21],
    [-8.17, -12.49, 0.61, 0.58],
    [8.9, -15.73, 0.83, 0.92],
    [-4.91, -15.67, 0.65, 0.87],
  ]) {
    rock(x, -0.04, z, w, h, 0.73 * w);
    for (let i = 0; i < 5; i++) {
      const a = random() * tau,
        size = w * (0.22 + 0.41 * random());
      rock(x + Math.cos(a) * w, -0.042, z + Math.sin(a) * w, size, size * 0.77, size * 0.83);
    }
  }
  for (let i = 0; i < 135; i++) {
    const a = random() * tau,
      r = Math.sqrt(random()) * 0.98;
    const w = 0.05 + random() ** 2 * 0.16;
    rock(
      pond.x + pond.rx * r * Math.cos(a),
      -0.665 + 0.45 * r * r,
      pond.z + pond.rz * r * Math.sin(a),
      w,
      w * 0.5,
      w * 0.66,
      false,
    );
  }
}

function paths(g: Garden, contacts: Contact[], seams: StoneSeams) {
  const colors = ['#a89f8d', '#93918b', '#a4a191', '#b3ada0'];
  // Flat tops at the same elevation as the veranda and bridge.
  for (const [z, d] of [
    [-4.414, 0.514],
    [-4.938, 0.509],
    [-12.25, 0.686],
  ]) {
    const left = 0.65 + g.random() * 0.54;
    g.box('stone', colors[0], 0.465 + left / 2, -0.056, z, left - 0.01, 0.112, d, 0.013);
    g.box('stone', colors[1], 1.38 + left / 2, -0.056, z, 1.82 - left, 0.112, d, 0.013);
  }
  function trail(points: [number, number][], lookout = false) {
    const path = new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, 0, z)));
    const count = Math.round(path.getLength() / 0.615);
    const stop = Math.round((count * 4.1) / path.getLength());
    for (let i = 0; i <= count; i++) {
      const a = path.getPointAt(i / count),
        b = path.getTangentAt(i / count);
      const offset = (g.random() - 0.5) * 0.19;
      a.x += b.z * offset;
      a.z -= b.x * offset;
      const landing = lookout && i === stop;
      if (landing) a.set(rooms.pond.x, 0, rooms.pond.z);
      const radius = landing ? 0.59 : 0.35 + g.random() * 0.14;
      const shape = Array.from({ length: 12 }, () => g.random());
      const depth = landing ? 0.335 : 0.267 + 0.015 * shape[0];
      const rgb: number[] = [];
      const stone = sheet(
        12,
        3,
        (u, v) => {
          const ring = Math.round(3 * v);
          const chip = shape[Math.round(12 * u) % 12];
          const theta = tau * u + 0.19 * (chip - 0.5);
          const s = Math.sin(theta),
            c = Math.cos(theta);
          const slab = Math.min(1.15, 0.98 / Math.max(0.01, Math.abs(s), Math.abs(c)));
          const r = slab * (0.79 + 0.22 * chip) * [1.03, 1, 0.94, 0][ring];
          const tone = [0.23, 0.62 + 0.23 * chip, 0.87 + 0.1 * chip, 1][ring];
          rgb.push(tone, tone, tone * (0.89 + 0.11 * v));
          return [c * radius * r, [-0.053, -0.005 - 0.009 * chip, 0, 0][ring], s * depth * r];
        },
        undefined,
        'last',
      );
      const p = stone.getAttribute('position');
      stone.rotateY(Math.atan2(b.x, b.z) + 0.36 * (shape[4] - 0.5)).translate(a.x, 0, a.z);
      for (let k = 0; k < p.count; k++) p.setZ(k, Math.min(-4.167, p.getZ(k)));
      stone.computeVertexNormals();
      stone.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      g.add(stone, 'stone', colors[i % 4]);
      contacts.push([a.x, a.z, radius]);
      // Keep moss in the joints. The stone tops remain clear for walking.
      for (const side of [-1, 1]) {
        for (const offset of [-0.12, 0, 0.16]) {
          const x = a.x + side * radius * b.z * 0.94 + offset * b.x;
          const z = a.z - side * radius * b.x * 0.94 + offset * b.z;
          if (z < -4.19) seams.tuft(x, z, 0.032 + 0.028 * Math.cos(i + offset * 12) ** 2, 0.049);
        }
      }
    }
  }
  trail(
    [
      [-7.44, -4.49],
      [-7.2, -6.52],
      [-7.02, -8.48],
      [-6.74, -10.14],
      [-5.08, -12.3],
      [-2.73, -13.82],
      [-1.41, -13.85],
    ],
    true,
  );
  trail([
    [6.37, -4.46],
    [6.13, -6.1],
    [6.69, -8.86],
    [6.32, -11.52],
    [5.56, -12.68],
    [4.11, -13.45],
  ]);
  trail([
    [-4.69, -4.75],
    [-3.18, -4.67],
    [-1.45, -4.64],
    [-0.07, -4.63],
  ]);
}

function bridge(g: Garden) {
  const z = (crossing.start + crossing.end) / 2;
  const length = crossing.start - crossing.end;
  const widths = ['#997152', '#aa805e', '#956c4e', '#a47453', '#b38661'];
  g.box('wood', sumi, bridgeX, -0.063, z, 1.63, 0.094, length);
  const shade = (x: number, along: number) => {
    const rail = 0.774 - Math.abs(x - bridgeX);
    const post = (along - z) / 1.082;
    const nearest = (post - Math.round(post)) * 1.082;
    return (
      1 - Math.exp(-((rail / 0.157) ** 2)) * (0.53 + 0.32 * Math.exp(-((nearest / 0.12) ** 2)))
    );
  };
  for (let i = 0; i < 35; i++) {
    const p = crossing.start - ((i + 0.5) * length) / 35;
    g.floorboard(
      bridgeX,
      p,
      crossing.width,
      length / 35 - 0.004,
      widths[Math.floor(g.random() * widths.length)],
      shade,
    );
    for (const s of [-1, 1]) {
      const x = bridgeX + s * 0.646;
      g.lathe(
        'iron',
        iron,
        x,
        0,
        p,
        [
          [0.011, 0],
          [0.009, 0.001],
          [0, 0.001],
        ],
        6,
      );
    }
  }
  for (const sign of [-1, 1]) {
    const x = bridgeX + sign * 0.774;
    g.box('wood', sumi, x, -0.115, z, 0.141, 0.126, length + 0.04, 0.006);
    g.box('wood', oldWood, x, 0.049, z, 0.106, 0.105, length, 0.006);
    g.box('wood', oldWood, x, 0.285, z, 0.049, 0.048, length - 0.15, 0.004);
    g.box('wood', cedar, x, 0.538, z, 0.104, 0.072, length + 0.09, 0.012);
    g.box('wood', '#673d2f', x, 0.492, z, 0.072, 0.034, length + 0.04);
    for (let i = 0; i <= 6; i++) {
      const end = i === 0 || i === 6;
      const w = end ? 0.137 : 0.095;
      const y = end ? 0.736 : 0.59;
      const p = z + (i - 3) * 1.082;
      g.box('wood', i % 2 ? '#995f43' : '#8a5239', x, (y - 0.59) / 2, p, w, y + 0.59, w, 0.005);
      g.box('iron', iron, x, 0.02, p, w + 0.013, 0.129, w + 0.013, 0.003);
      g.box('iron', iron, x, y - 0.021, p, w + 0.012, 0.046, w + 0.012, 0.003);
      g.box('iron', bronze, x, y - 0.038, p, w + 0.016, 0.005, w + 0.016);
      g.lathe(
        'iron',
        iron,
        x,
        y,
        p,
        [
          [w * 0.78, 0],
          [w * 0.77, 0.014],
          [0.015, 0.04],
          [0, 0.04],
        ],
        4,
        Math.PI / 4,
      );
      if (end) {
        // Patinated giboshi finial on the newel post.
        g.lathe('iron', '#7c7656', x, y + 0.025, p, [
          [0.06, 0],
          [0.062, 0.007],
          [0.057, 0.014],
          [0.035, 0.025],
          [0.035, 0.034],
          [0.041, 0.037],
          [0.037, 0.042],
          [0.056, 0.056],
          [0.06, 0.082],
          [0.048, 0.108],
          [0.022, 0.13],
          [0.009, 0.16],
          [0, 0.163],
        ]);
      }
      for (const h of [0.056, 0.285, 0.513]) {
        const reach = Math.max(w / 2, h === 0.285 ? 0 : 0.053) + (h === 0.056 ? 0.008 : 0.003);
        g.span('iron', iron, [x - reach, h, p], [x + reach, h, p], 0.016);
        g.span('iron', bronze, [x - reach - 0.003, h, p], [x + reach + 0.003, h, p], 0.009, 0, 6);
      }
    }
  }
}

function stoneLight(g: Garden, x: number, z: number, s: number, low: boolean) {
  const granite = '#aca798',
    base = '#898b7c';
  const height = low ? 0.48 : 0.87;
  const profile = (h: number, color: string, data: number[][], sides = 12) =>
    g.lathe(
      'stone',
      color,
      x,
      h * s,
      z,
      data.map(([r, y]) => [r * s, y * s]),
      sides,
      Math.PI / sides,
    );
  if (low) {
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        g.span(
          'stone',
          base,
          [x + a * 0.215 * s, -0.29, z + b * 0.215 * s],
          [x + a * 0.145 * s, 0.4 * s, z + b * 0.145 * s],
          s * 0.087,
          0,
          6,
        );
      }
  } else {
    profile(
      0,
      base,
      [
        [0.34, -0.18],
        [0.34, 0.047],
        [0.315, 0.079],
        [0.256, 0.092],
        [0.248, 0.13],
        [0.14, 0.19],
        [0.092, 0.25],
      ],
      8,
    );
    profile(0.22, granite, [
      [0.12, 0],
      [0.139, 0.055],
      [0.103, 0.088],
      [0.09, 0.319],
      [0.105, 0.358],
      [0.115, 0.364],
      [0.097, 0.38],
      [0.092, 0.462],
      [0.135, 0.495],
      [0.133, 0.54],
      [0.19, 0.58],
    ]);
  }
  profile(
    height,
    granite,
    [
      [0.14, -0.154],
      [0.244, -0.09],
      [0.261, -0.056],
      [0.293, -0.052],
      [0.302, -0.044],
      [0.302, -0.012],
      [0.293, -0.003],
      [0.276, 0],
      [0, 0],
    ],
    low ? 4 : 8,
  );
  g.box('lamp', '#ffdd9b', x, s * (height + 0.133), z, 0.261 * s, 0.264 * s, 0.261 * s);
  for (const sign of [-1, 1]) {
    for (const b of [-1, 1]) {
      g.box(
        'stone',
        base,
        x + sign * 0.142 * s,
        s * (height + 0.14),
        z + b * 0.142 * s,
        0.065 * s,
        0.286 * s,
        0.065 * s,
        0.005,
      );
    }
    g.box(
      'wood',
      sumi,
      x + sign * 0.133 * s,
      s * (height + 0.132),
      z,
      0.013 * s,
      0.27 * s,
      0.017 * s,
    );
    g.box(
      'wood',
      sumi,
      x,
      s * (height + 0.132),
      z + sign * 0.133 * s,
      0.017 * s,
      0.27 * s,
      0.013 * s,
    );
    g.box(
      'wood',
      sumi,
      x + sign * 0.133 * s,
      s * (height + 0.106),
      z,
      0.014 * s,
      0.012 * s,
      0.247 * s,
    );
    g.box(
      'wood',
      sumi,
      x,
      s * (height + 0.106),
      z + sign * 0.133 * s,
      0.247 * s,
      0.012 * s,
      0.014 * s,
    );
  }
  const r = low ? 0.435 : 0.361;
  profile(
    height + 0.272,
    base,
    [
      [0, 0],
      [0.219, 0],
      [0.219, 0.018],
      [0.229, 0.031],
      [r - 0.012, 0.039],
      [r, 0.048],
      [r, 0.072],
      [r - 0.008, 0.081],
      [r * 0.85, 0.091],
      [r * 0.54, 0.147],
      [r * 0.32, 0.21],
      [0.075, 0.24],
      [0, 0.24],
    ],
    low ? 6 : 8,
  );
  profile(height + 0.51, granite, [
    [0.08, 0],
    [0.09, 0.027],
    [0.058, 0.045],
    [0.074, 0.075],
    [0.059, 0.109],
    [0.023, 0.14],
    [0, 0.189],
  ]);
}

// Only the split culm facing the garden is visible against the plaster.
function bamboo(g: Garden, x: number, z: number, yaw: number, step: number) {
  const seed = g.random();
  const h = 1.63 + 0.075 * seed;
  const node = 0.21 + seed * 0.24;
  const levels = [
    0,
    0.014,
    node,
    node + 0.014,
    node + 0.026,
    node + 0.48,
    node + 0.495,
    node + 0.51,
    h - 0.475,
  ];
  const rgb: number[] = [];
  const uv: number[] = [];
  const pole = sheet(2, levels.length - 1, (u, v) => {
    const i = Math.round(v * (levels.length - 1));
    const ridge = i === 3 || i === 6;
    const s = Math.PI * (u - 0.5);
    const r = (0.421 + 0.05 * seed) * step + (ridge ? 0.0025 : 0);
    const shade =
      (ridge ? 1.25 : i === 4 || i === 7 ? 0.53 : i === 0 ? 0.68 : 1) *
      (0.99 - 0.25 * v) *
      (1 - Math.abs(u - 0.5) * 0.46);
    rgb.push(shade, shade, shade);
    uv.push(h - levels[i] + seed, seed + u * step * 1.6);
    return [
      r * Math.sin(s) + (seed - 0.5) * 0.009 * v,
      h - levels[i],
      i === 0 ? 0 : 0.09 + r * Math.cos(s),
    ];
  });
  pole.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  pole.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.add(pole, 'wood', new T.Color('#91734d').lerp(new T.Color('#c9ad78'), seed), 'native');
  pole.rotateY(yaw).translate(x, 0, z);
}

function wall(g: Garden, x: number, z: number, yaw: number, length: number, panels: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const section = (
    kind: 'wood' | 'stone' | 'slate' | 'plaster',
    color: string,
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
  ) => {
    g.box(kind, color, x + c * u + s * v, y, z - s * u + c * v, w, h, d, 0, yaw);
  };
  section('stone', '#4c4a41', 0, 0.21, 0, length, 0.49, 0.224);
  const unit = length / panels;
  for (let row = 0; row < 2; row++) {
    let start = -length / 2;
    while (start < length / 2) {
      const w = Math.min(0.48 + g.random() * 0.36, length / 2 - start);
      const tone = ['#857f72', '#999283', '#706d64'][Math.floor(g.random() * 3)];
      if (w > 0.012)
        section(
          'stone',
          tone,
          start + w * 0.5,
          0.084 + row * 0.233,
          0.036,
          w - 0.009,
          0.223,
          0.225,
        );
      start += w;
    }
  }
  section('plaster', '#efe0bd', 0, 1.12, 0, length, 1.36, 0.153);
  section('wood', oldWood, 0, 0.468, 0, length, 0.066, 0.223);
  section('wood', sumi, 0, 1.785, 0, length, 0.113, 0.234);
  section('wood', oldWood, 0, 1.871, 0, length, 0.067, 0.511);
  section('wood', sumi, 0, 1.911, 0, length, 0.028, 0.554);
  for (let j = 0; j <= panels; j++) {
    const u = j * unit - length / 2;
    section('wood', oldWood, u, 1.13, 0, 0.105, 1.39, 0.217);
    section('wood', sumi, u, 1.694, 0, 0.18, 0.084, 0.269);
    if (yaw && j < panels && j % 3 !== 1) {
      for (let k = 0; k < 29; k++) {
        const along = u + (unit * (k + 0.5)) / 29;
        bamboo(g, x + c * along, z - s * along, yaw, unit / 29);
      }
      for (const y of [0.57, 1.04, 1.53]) {
        section('wood', oldWood, u + unit * 0.5, y, 0.139, unit, 0.035, 0.036);
        for (let k = 2; k < 29; k += 6)
          section('wood', '#33261d', u + (unit * (k + 0.5)) / 29, y, 0.135, 0.018, 0.049, 0.055);
      }
    }
  }
  // Barrel tile crests interrupt the silhouette of the plaster enclosure.
  const count = Math.floor(length / 0.19);
  const cap = sheet(count * 6, 2, (u, v) => {
    const crest = Math.max(0, Math.cos(tau * u * count)) ** 2;
    return [
      (u - 0.5) * length,
      2.046 - 0.127 * Math.abs(2 * v - 1) + 0.038 * crest,
      (v - 0.5) * 0.63,
    ];
  });
  g.add(cap.rotateY(yaw).translate(x, 0, z), 'slate', tile);
  section('slate', '#46474b', 0, 1.923, 0, length, 0.046, 0.625);
  section('slate', '#444849', 0, 2.08, 0, length, 0.096, 0.125);
}

export function buildCourtyard(
  root: T.Group,
  glow?: (x: number, y: number, z: number, size: number, power: number) => void,
  textures?: ReturnType<typeof createSurfaceMaps>,
): void {
  const g = new Garden(textures);
  const contacts: Contact[] = [];
  const seams = new StoneSeams();
  stones(g, contacts, seams);
  paths(g, contacts, seams);
  bridge(g);
  for (const [i, [x, z, s]] of lanterns.entries()) {
    const low = i % 2 === 0;
    stoneLight(g, x, z, s, low);
    glow?.(x, (low ? 0.61 : 1) * s, z, 0.97 * s, 0.38);
    contacts.push([x, z, 0.32]);
  }
  wall(g, 0, -17.84, 0, 20.4, 9);
  wall(g, -10.09, -10.05, Math.PI / 2, 15.8, 7);
  wall(g, 10.09, -10.05, -Math.PI / 2, 15.8, 7);
  basin(g, contacts);
  // Anchor the four ends of the bridge on small clusters of riprap.
  for (const side of [-1, 1])
    for (const bank of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const x = bridgeX + side * (0.92 + j * 0.15);
        const z = pond.z + bank * pond.rz * Math.sqrt(1 - ((x - pond.x) / pond.rx) ** 2);
        boulder(g, x, -0.086, z, 0.15 + 0.014 * j, 0.17 - 0.016 * j, 0.167);
      }
    }
  seams.scatter(g);
  buildPavilion(g);
  for (const sign of [-1, 1]) glow?.(1.38 + sign * 1.545, 1.77, -12.8, 1.28, 0.48);
  g.emit(root);
}
