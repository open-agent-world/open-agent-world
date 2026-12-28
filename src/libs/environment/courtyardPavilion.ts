import * as T from 'three';

import { type Garden, type Point, sheet } from './courtyardGeometry';
import { rooms, bench as seat } from './housePlan';

const { x: cx, z: cz } = rooms.pavilion;
const walnut = '#744126',
  cedar = '#b0734a',
  dark = '#482a1f';
const brass = '#b49764',
  ash = '#3e4246';
const eave = 2.51,
  crest = 3.66,
  ridge = 0.93;
const signs = [-1, 1];
const height = (v: number, q: number) =>
  eave + (crest - eave) * (1 - v) ** 1.48 + 0.155 * (q * v) ** 4;
const courseAt = (row: number) => (Math.floor(row / 3) + [0, 0.53, 1][row % 3]) / 9;

// Four curved planes meet at the hips. The tile crests stay parallel to each
// other even where the individual courses get cut short by a diagonal ridge.
function roofPlane(g: Garden, face: number) {
  const w = 2.86,
    d = 2.32;
  const front = face % 2 === 0;
  const yaw = (face * Math.PI) / 2,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const half = front ? w : d,
    reach = front ? d : w;
  const top = front ? ridge : 0,
    start = front ? 0 : ridge;
  const count = front ? 30 : 24;
  const width = (v: number) => top + (half - top) * v;
  const point = (u: number, v: number, offset: number): Point => {
    const v1 = start + (reach - start) * v;
    const q = u / Math.max(0.001, width(v));
    return [cx + u * c + v1 * s, height(v, q) + offset, cz - u * s + v1 * c];
  };
  const wave = [0.057, 0.041, 0.007, 0, 0.002, 0.008, 0.041];
  const rgb: number[] = [],
    uv: number[] = [];
  const roof = sheet(
    count * 7,
    27,
    (u, t) => {
      const row = Math.round(t * 27);
      const v = courseAt(row);
      const span = T.MathUtils.clamp((2 * u - 1) * half, -width(v), width(v));
      const lip = row % 3 === 2 ? 0.028 : row % 3 === 1 ? 0.012 : 0;
      const rise = wave[Math.round(u * count * 7) % 7];
      const index = Math.floor(((span + half) * count) / (2 * half)) + face * 31;
      const age = 0.057 * Math.sin(index * 4.8 + Math.floor(row / 3) * 3.7);
      const tone =
        0.74 + rise * 3.3 + age + 0.083 * Math.sin(index * 1.3) + [-0.37, 0, 0.1][row % 3];
      const lichen = v > 0.65 ? 0.11 * Math.max(0, Math.sin(index * 3.6)) : 0;
      rgb.push(tone, tone + lichen, tone - lichen);
      // At the diagonal cut several tile crests can share the same span.
      // Include their relief so the vertical cut face retains its UV area.
      uv.push(
        (span + rise * 0.17) / 0.55 + face,
        (v * (reach - start) * 1.08 + lip + rise * 0.46) / 0.55,
      );
      return point(span, v, lip + rise + age * 0.028);
    },
    (i, j) =>
      Math.abs((2 * i + 1) / (count * 7) - 1) * half < width(courseAt(j + 1)) + half / (count * 7),
  );
  roof.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  roof.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.add(roof, 'slate', '#535960', 'native');
  // Tongue-and-groove soffit and the deep fascia below the ceramic edge.
  const soffit = sheet(32, 10, (u, v) => point((1 - 2 * u) * width(v), v, -0.091));
  g.add(soffit, 'wood', '#986342', front ? 'x' : 'z');
  for (const [y, h, color] of [
    [0.031, 0.139, walnut],
    [-0.063, 0.026, cedar],
  ] as const) {
    const edge = sheet(36, 1, (u, t) => point((2 * u - 1) * half, 1, y - h * t));
    g.add(edge, 'wood', color, front ? 'x' : 'z');
  }
  for (let i = 0; i <= count; i++) {
    const u = ((2 * i) / count - 1) * half;
    const [x, y, z] = point(u, 1, 0.025);
    g.span(
      'slate',
      '#54575a',
      [x - 0.017 * s, y, z - 0.017 * c],
      [x + 0.043 * s, y, z + 0.043 * c],
      0.047,
      0,
      10,
    );
    g.span(
      'slate',
      '#767777',
      [x + 0.042 * s, y, z + 0.042 * c],
      [x + 0.049 * s, y, z + 0.049 * c],
      0.031,
      0,
      8,
    );
    if (i === 0 || i === count) continue;
    const v = Math.max(0.49, (Math.abs(u) - top) / (half - top));
    g.span('wood', walnut, point(u, 1, -0.102), point(u, v, -0.105), 0.068, 0.068);
  }
  const curve = new T.CatmullRomCurve3(
    Array.from({ length: 15 }, (_, i) => new T.Vector3(...point(width(i / 14), i / 14, 0.082))),
  );
  g.add(new T.TubeGeometry(curve, 24, 0.094, 10, false), 'slate', ash);
  g.span('wood', dark, point(half, 1, -0.13), point(width(0.56), 0.56, -0.13), 0.124, 0.124);
  const [x, y, z] = point(half, 1, 0.09);
  g.lathe(
    'slate',
    '#47494a',
    x,
    y - 0.073,
    z,
    [
      [0.042, 0],
      [0.082, 0.024],
      [0.083, 0.104],
      [0.06, 0.139],
      [0.017, 0.168],
      [0, 0.17],
    ],
    10,
  );
}

function roof(g: Garden) {
  for (let face = 0; face < 4; face++) roofPlane(g, face);
  g.box('slate', ash, cx, crest + 0.102, cz, 2 * ridge + 0.16, 0.196, 0.238, 0.024);
  g.box('slate', '#767570', cx, crest + 0.176, cz, 2 * ridge + 0.21, 0.041, 0.259, 0.01);
  g.span(
    'slate',
    ash,
    [cx - ridge - 0.21, crest + 0.23, cz],
    [cx + ridge + 0.21, crest + 0.23, cz],
    0.092,
    0,
    14,
  );
  for (const side of signs) {
    g.lathe(
      'slate',
      ash,
      cx + side * (ridge + 0.085),
      crest + 0.065,
      cz,
      [
        [0.123, 0],
        [0.138, 0.067],
        [0.126, 0.182],
        [0.083, 0.251],
        [0.057, 0.278],
        [0, 0.289],
      ],
      8,
    );
  }
}

function timberFrame(g: Garden) {
  const floorboards = ['#b98558', '#ba895f', '#bd875b', '#ad7853'];
  g.box('wood', dark, cx, -0.093, cz, 4.4, 0.109, 3.4);
  const shade = (x: number, z: number) => {
    const foot = (dx: number, dz: number, s: number, t: number) =>
      Math.exp(-((dx * dx) / (s * s) + (dz * dz) / (t * t)));
    const side = Math.abs(x - cx),
      end = Math.abs(z - cz);
    return (
      (1 - 0.74 * foot(side - 1.99, end - 1.5, 0.233, 0.245)) *
      (1 - 0.55 * foot(0, z + 15.86, 1, 0.29)) *
      (1 - 0.56 * foot(Math.max(0, side - 1.04), z + 15.25, 0.22, 0.364)) *
      (1 - 0.44 * foot(side - 1.99, Math.max(0, z + 13.7), 0.165, 0.16)) *
      (1 - 0.66 * foot(x + 0.064, z + 14.472, 0.46, 0.389)) *
      (1 - 0.56 * foot(x - 2.856, z + 14.866, 0.337, 0.409))
    );
  };
  for (let i = 0; i < 23; i++) {
    g.floorboard(
      cx,
      cz - 1.7 + ((i + 0.5) * 3.4) / 23,
      4.39,
      3.4 / 23 - 0.003,
      floorboards[Math.floor(g.random() * 4)],
      shade,
    );
  }
  for (const sx of signs) {
    const x = cx + sx * 1.99;
    for (const sz of signs) {
      const z = cz + sz * 1.5;
      g.box('stone', '#77756a', x, 0.02, z, 0.288, 0.046, 0.288, 0.008);
      g.box('stone', '#918c7d', x, 0.091, z, 0.262, 0.112, 0.262, 0.012);
      g.box('wood', walnut, x, 1.209, z, 0.17, 2.18, 0.17, 0.009);
      g.box('iron', ash, x, 0.174, z, 0.184, 0.076, 0.184, 0.004);
      g.box('iron', brass, x, 0.207, z, 0.188, 0.009, 0.188);
      // Exposed tenon ends and locking pegs under the beam seats.
      for (const side of signs) {
        g.box('wood', cedar, x + 0.089 * side, 1.992, z, 0.029, 0.069, 0.087, 0.003);
        g.box('wood', cedar, x, 1.992, z + 0.089 * side, 0.087, 0.069, 0.029, 0.003);
      }
      g.span('wood', dark, [x - 0.109, 1.992, z], [x + 0.109, 1.992, z], 0.012);
      g.span('wood', dark, [x, 1.992, z - 0.109], [x, 1.992, z + 0.109], 0.012);
      // Three stepped bearing blocks under the projecting purlins.
      for (let k = 0; k < 3; k++) {
        const w = 0.242 + k * 0.121;
        g.box('wood', k === 1 ? dark : cedar, x, 2.094 + k * 0.102, z, w, 0.104, w, 0.008);
      }
      for (let n = 0; n < 3; n++) {
        const u = x + sx * (0.237 + n * 0.123),
          v = z + sz * (0.214 + n * 0.12);
        g.box('wood', cedar, u, 2.283, z, 0.089, 0.096, 0.402);
        g.box('wood', cedar, x, 2.283, v, 0.402, 0.096, 0.089);
      }
    }
    const z = cz + sx * 1.5;
    g.box('wood', walnut, cx, 2.21, z, 5.08, 0.172, 0.174, 0.007);
    g.box('wood', dark, cx, 2.128, z, 4.22, 0.041, 0.205);
    g.box('wood', walnut, x, 2.369, cz, 0.184, 0.161, 4.1, 0.008);
    g.box('wood', dark, x, 2.131, cz, 0.119, 0.092, 3.09);
    g.box('wood', cedar, cx, 2.394, z, 5.33, 0.114, 0.132, 0.004);
    // Lattice transom, open sides at eye height.
    for (let i = -12; i <= 12; i++) {
      g.box('wood', walnut, cx + i * 0.153, 2.366, z, 0.033, 0.174, 0.09);
    }
    g.box('wood', walnut, x, 0.15, cz - 0.45, 0.071, 0.092, 2.1);
    g.box('wood', walnut, x, 0.69, cz - 0.45, 0.103, 0.085, 2.1, 0.008);
    g.box('wood', dark, x, 0.627, cz - 0.45, 0.066, 0.047, 2.1);
    for (let i = 0; i <= 14; i++) {
      g.box('wood', cedar, x, 0.39, cz - 1.5 + 0.15 * i, 0.04, 0.47, 0.038);
    }
  }
  // Cedar joists meet the concealed roof support at the ridge.
  for (const x of [-1.41, 0, 1.41]) {
    g.box('wood', dark, cx + x, 2.514, cz, 0.091, 0.126, 3.58);
    g.box('wood', cedar, cx + x, 2.822, cz, 0.099, 0.653, 0.109);
  }
  g.box('wood', walnut, cx, 3.137, cz, 3.31, 0.127, 0.124);
}

function backScreen(g: Garden) {
  const z = cz - 1.5,
    y = 1.382;
  g.box('wood', walnut, cx, 0.233, z, 3.94, 0.47, 0.067);
  g.box('wood', dark, cx, 0.446, z, 3.94, 0.058, 0.109);
  g.box('plaster', '#efddb9', cx, 1.277, z, 1.904, 1.659, 0.085);
  for (const sign of signs) {
    const x = cx + sign * 1.465;
    g.box('shoji', '#ffedcb', x, 1.28, z, 1.004, 1.658, 0.046);
    g.box('wood', dark, cx + sign * 0.954, 1.195, z, 0.077, 1.94, 0.122);
    for (let i = -2; i <= 2; i++)
      g.box('wood', cedar, x + i * 0.179, 1.277, z + 0.031, 0.019, 1.654, 0.024);
    for (let i = 0; i < 8; i++)
      g.box('wood', walnut, x, 0.505 + i * 0.215, z + 0.043, 0.924, 0.023, 0.023);
  }
  const disk = new T.CircleGeometry(0.587, 64).translate(cx, y, z + 0.048);
  g.add(disk, 'shoji', '#ffe2a7');
  for (const [r, t, color] of [
    [0.609, 0.036, walnut],
    [0.567, 0.009, brass],
  ] as const) {
    const ring = new T.TorusGeometry(r, t, 8, 64).translate(cx, y, z + 0.079);
    g.add(ring, r > 0.6 ? 'wood' : 'iron', color);
  }
  for (let i = -5; i <= 5; i++) {
    const h = 2 * Math.sqrt(0.574 ** 2 - (i * 0.102) ** 2);
    g.box('wood', walnut, cx + i * 0.102, y, z + 0.058, 0.013, h, 0.012);
  }
  for (const h of [-0.107, 0.107]) {
    g.box('wood', dark, cx, y + h, z + 0.071, 1.139, 0.026, 0.016);
  }
}

// The rolled hem is part of the cushion cross section. Keep the compressed
// centre exactly at the seated avatar's height, with creases near the edges.
function cushion(g: Garden, x: number, z: number) {
  const rows = [
    [0.94, 0.373, 0.38],
    [0.989, 0.385, 0.77],
    [0.996, 0.401, 0.69],
    [1, 0.404, 1],
    [1, 0.407, 1],
    [0.993, 0.41, 0.59],
    [0.99, 0.423, 0.84],
    [0.961, 0.435, 1],
    [0.84, 0.444, 1],
    [0.54, 0.443, 0.95],
    [0, seat.y, 1],
  ];
  const rgb: number[] = [],
    uv: number[] = [];
  const body = sheet(
    48,
    rows.length - 1,
    (u, v) => {
      const row = Math.round(v * (rows.length - 1));
      const [r, h, tone] = rows[row];
      const a = 2 * Math.PI * u;
      const c = Math.cos(a),
        s = Math.sin(a);
      const d = (Math.abs(c) ** 17 + Math.abs(s) ** 17) ** (-1 / 17);
      const wrinkle = Math.sin(15 * a + x * 3 + 4 * v) * Math.cos(4 * a - x);
      const w = r * d * (1 + 0.006 * wrinkle);
      const fold = 0.0026 * wrinkle * r;
      const tint = tone * (1 + 0.083 * wrinkle * r);
      if (row === 3 || row === 4) rgb.push(1.76, 3.92, 2.08);
      else rgb.push(tint, tint, tint);
      const seam = Math.max(0, 0.435 - h);
      uv.push(x + (c * (0.392 * w + seam)) / 0.19, z + (s * (0.244 * w + seam)) / 0.19);
      return [x + c * w * 0.392, h + fold, z + s * w * 0.244];
    },
    undefined,
    'last',
  );
  body.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  body.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.add(body, 'cloth', '#a34132', 'native');
}

function bench(g: Garden) {
  const { z } = seat;
  g.box('wood', dark, cx, 0.28, z, 2.29, 0.103, 0.411, 0.006);
  g.box('wood', cedar, cx, 0.341, z, 2.4, 0.064, 0.5, 0.011);
  for (const sign of signs) {
    const x = cx + sign * 1.067;
    g.box('wood', walnut, x, 0.17, z, 0.111, 0.295, 0.403, 0.006);
    g.box('wood', dark, x, 0.028, z, 0.164, 0.056, 0.499, 0.005);
    g.box('wood', walnut, x, 0.534, z - 0.261, 0.066, 0.532, 0.066, 0.008);
    g.span('iron', brass, [x, 0.286, z + 0.199], [x, 0.286, z + 0.218], 0.017);
  }
  g.box('wood', walnut, cx, 0.751, z - 0.265, 2.32, 0.128, 0.055, 0.01);
  g.box('wood', dark, cx, 0.623, z - 0.265, 2.197, 0.062, 0.051, 0.008);
  for (let i = -1; i <= 1; i++) cushion(g, cx + 0.798 * i, z);
}

function tea(g: Garden) {
  const x = -0.064,
    z = -14.472;
  const iron = '#373639',
    glaze = '#c6c7ac';
  g.box('wood', dark, x, 0.445, z, 0.836, 0.056, 0.692, 0.013);
  g.box('wood', walnut, x, 0.386, z, 0.741, 0.074, 0.607, 0.006);
  for (const sign of signs) {
    const u = x + sign * 0.304;
    g.box('wood', dark, u, 0.2, z, 0.055, 0.4, 0.492, 0.009);
    g.box('wood', walnut, u, 0.029, z, 0.104, 0.058, 0.592, 0.011);
  }
  g.box('wood', '#783529', x, 0.491, z, 0.617, 0.036, 0.484, 0.016);
  for (const sign of signs) {
    g.box('wood', dark, x, 0.517, z + sign * 0.236, 0.613, 0.027, 0.017, 0.007);
    g.box('wood', dark, x + sign * 0.3, 0.517, z, 0.017, 0.027, 0.473, 0.007);
  }
  const u = x - 0.108,
    v = z - 0.065;
  g.lathe(
    'iron',
    iron,
    u,
    0.509,
    v,
    [
      [0.067, 0],
      [0.095, 0.011],
      [0.109, 0.043],
      [0.117, 0.086],
      [0.105, 0.129],
      [0.082, 0.155],
      [0.073, 0.168],
      [0, 0.168],
    ],
    24,
  );
  g.lathe(
    'iron',
    ash,
    u,
    0.675,
    v,
    [
      [0.077, 0],
      [0.071, 0.009],
      [0.021, 0.021],
      [0.009, 0.023],
      [0.017, 0.041],
      [0, 0.044],
    ],
    20,
  );
  const hoop = new T.TorusGeometry(0.104, 0.006, 6, 32, Math.PI).translate(u, 0.636, v);
  g.add(hoop, 'iron', iron);
  const spout = new T.LatheGeometry(
    [
      [0.039, 0],
      [0.026, 0.055],
      [0.016, 0.094],
      [0.018, 0.117],
      [0.014, 0.119],
      [0.012, 0.115],
      [0.012, 0.076],
      [0, 0.075],
    ].map(([r, h]) => new T.Vector2(r, h)),
    16,
  );
  g.add(spout.rotateZ(-0.81).translate(u + 0.077, 0.586, v), 'iron', iron);
  for (const [a, b] of [
    [-0.067, 0.121],
    [0.14, 0.073],
  ]) {
    g.lathe('wood', dark, x + a, 0.509, z + b, [
      [0.058, 0],
      [0.076, 0.012],
      [0.066, 0.015],
      [0.04, 0.01],
      [0, 0.01],
    ]);
    g.lathe(
      'porcelain',
      glaze,
      x + a,
      0.519,
      z + b,
      [
        [0.03, 0],
        [0.03, 0.009],
        [0.049, 0.027],
        [0.059, 0.073],
        [0.056, 0.076],
        [0.053, 0.071],
        [0.049, 0.055],
        [0, 0.055],
      ],
      20,
    );
    g.lathe(
      'porcelain',
      '#86762e',
      x + a,
      0.576,
      z + b,
      [
        [0.05, 0],
        [0, 0],
      ],
      20,
    );
  }
  g.lathe('wood', dark, x + 0.219, 0.51, z - 0.131, [
    [0.044, 0],
    [0.049, 0.009],
    [0.049, 0.113],
    [0.046, 0.12],
    [0, 0.12],
  ]);
  g.lathe('iron', brass, x + 0.219, 0.6, z - 0.131, [
    [0.05, 0],
    [0.05, 0.005],
  ]);
}

function flowers(g: Garden) {
  const x = 2.856,
    z = -14.866;
  g.box('wood', dark, x, 0.567, z, 0.577, 0.052, 0.603, 0.006);
  g.box('wood', walnut, x, 0.109, z, 0.521, 0.049, 0.523, 0.006);
  for (const a of signs)
    for (const b of signs)
      g.box('wood', walnut, x + 0.226 * a, 0.286, z + 0.229 * b, 0.046, 0.572, 0.046);
  g.lathe(
    'porcelain',
    '#829888',
    x,
    0.593,
    z,
    [
      [0.082, 0],
      [0.092, 0.032],
      [0.132, 0.136],
      [0.127, 0.173],
      [0.061, 0.28],
      [0.049, 0.38],
      [0.062, 0.397],
      [0.059, 0.409],
      [0.049, 0.41],
      [0.042, 0.382],
      [0.041, 0.31],
    ],
    24,
  );
  for (const [dx, dy, dz] of [
    [-0.24, 0.421, 0],
    [0.166, 0.364, 0.113],
    [0.301, 0.552, -0.103],
  ]) {
    const stem = (t: number): Point => [x + dx * t * t, 0.97 + dy * t, z + dz * t];
    let prev = stem(0);
    for (let j = 1; j <= 6; j++) {
      const tip = stem(j / 6);
      g.span('wood', '#674730', prev, tip, 0.004, 0, 5);
      if (j >= 3) {
        const [sx, sy, sz] = tip;
        const end: Point = [sx + (j % 2 ? 0.062 : -0.062), sy + 0.071, sz + 0.017];
        g.span('wood', dark, tip, end, 0.003, 0, 5);
        for (let k = 0; k < 5; k++) {
          const a = k * Math.PI * 0.4;
          g.add(
            new T.IcosahedronGeometry(0.013, 0).translate(
              end[0] + Math.sin(a) * 0.013,
              end[1] + Math.cos(a) * 0.013,
              end[2],
            ),
            'cloth',
            '#f4c6ad',
          );
        }
      }
      prev = tip;
    }
  }
}

function lamps(g: Garden) {
  for (const sign of signs) {
    const x = cx + sign * 1.545,
      z = cz + 1.5;
    g.span('iron', ash, [x, 1.967, z], [x, 2.16, z], 0.008);
    g.lathe(
      'lamp',
      '#ffe09f',
      x,
      1.573,
      z,
      [
        [0.086, 0],
        [0.132, 0.047],
        [0.151, 0.111],
        [0.151, 0.285],
        [0.132, 0.351],
        [0.086, 0.39],
      ],
      24,
    );
    for (let i = 0; i <= 8; i++) {
      const h = i * 0.041 + 0.029;
      const r = Math.min(0.153, 0.126 + Math.min(i, 8 - i) * 0.014);
      g.lathe(
        'wood',
        walnut,
        x,
        1.573 + h,
        z,
        [
          [r, 0],
          [r, 0.004],
        ],
        24,
      );
    }
    for (const y of [1.563, 1.949]) {
      g.lathe(
        'wood',
        dark,
        x,
        y,
        z,
        [
          [0, 0],
          [0.103, 0],
          [0.103, 0.026],
          [0, 0.026],
        ],
        24,
      );
      g.lathe(
        'iron',
        brass,
        x,
        y + 0.009,
        z,
        [
          [0.104, 0],
          [0.104, 0.005],
        ],
        24,
      );
    }
    g.span('cloth', '#9d2e1f', [x, 1.564, z], [x, 1.49, z], 0.011);
  }
}

export function buildPavilion(g: Garden) {
  roof(g);
  timberFrame(g);
  backScreen(g);
  bench(g);
  tea(g);
  flowers(g);
  lamps(g);
}
