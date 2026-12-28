import { Float32BufferAttribute, PlaneGeometry } from 'three';

import { paint, seeded } from './homeTextures';
import type { HouseKit } from './houseInteriors';
import { paperLamp } from './roomDetailsMesh';

// Shared by the room builders and the material batching pass.
export const interiorFinishes = {
  wood: ['#483428', '#624531', '#866344', '#a5805c', '#bf986d', '#d5b78d'],
  textile: ['#f5f0e2', '#ded5bf', '#c3b798', '#a6ae97', '#748574', '#465b67', '#304451'],
  metal: ['#b0915a', '#49493e', '#292e2c'],
  stone: ['#e1ddcd', '#d5d0bf', '#c0c1b1', '#a4a99f', '#757e76', '#4f5651'],
  ceramic: ['#f3f1e7', '#a8b9ae', '#617b70', '#335455', '#a26a4d'],
  foliage: ['#344e37', '#466248', '#617d4d', '#84975b', '#a4b977'],
};

export const [smoked, walnut, chestnut, oak, honey, ash] = interiorFinishes.wood;
export const [cream, linen, flax, sage, moss, slate, indigo] = interiorFinishes.textile;
export const [brass, bronze, iron] = interiorFinishes.metal;
export const [shell, sand, limestone, mineral, granite, basalt] = interiorFinishes.stone;
export const [china, celadon, jade, pine, clay] = interiorFinishes.ceramic;
export const sides = [-1, 1];
export type Point3 = [number, number, number];

// Local centre (x, y), width and height for both the glazing and wall cutouts.
export const interiorBays = {
  kitchen: [-0.56, 1.87, 1.62, 1.4],
  bedroom: [1.791, 1.798, 1.82, 1.912],
  bath: [-0.956, 1.994, 2.61, 1.392],
  study: [0.15, 1.941, 2.839, 1.913],
} as const;

// One continuous wash, with layers of mist breaking up the ridgelines.
function landscape(n: number) {
  const random = seeded(312 + n);
  return paint(512, 640, (c) => {
    const wash = c.createLinearGradient(0, 0, 0, 640);
    wash.addColorStop(0, n % 2 ? '#c8cec3' : '#d9c6ac');
    wash.addColorStop(0.55, '#f5ecd9');
    wash.addColorStop(1, '#b5bcae');
    c.fillStyle = wash;
    c.fillRect(0, 0, 512, 640);
    c.fillStyle = n % 2 ? '#fbf2d6' : '#ba653e';
    c.beginPath();
    c.arc(n % 2 ? 184 : 337, 128 + 31 * n, 55, 0, Math.PI * 2);
    c.fill();
    const pigments =
      n < 2
        ? ['#adb6ac', '#768e87', '#46665f', '#2d4244']
        : ['#b0b5b6', '#80929a', '#576d7c', '#263f50'];
    pigments.forEach((pigment, i) => {
      const base = 278 + 96 * i,
        phase = i * 3 + n * 5;
      const ink = c.createLinearGradient(0, base - 76, 0, base + 84);
      ink.addColorStop(0, pigment);
      ink.addColorStop(1, i === 3 ? pigment : pigment + '10');
      c.fillStyle = ink;
      c.beginPath();
      c.moveTo(0, 640);
      for (let x = 0; x <= 512; x += 2) {
        const y =
          base + 62 * Math.sin(x * 0.009 + phase) + 13 * Math.cos(x * 0.027 + phase) + random() * 4;
        c.lineTo(x, y);
        if (i >= 2 && random() < 0.25) {
          const h = (random() + 0.36) * (i === 3 ? 46 : 19);
          for (let j = 0; j < 3; j++) {
            c.lineTo(x + j * 1.6, y - h * (1 - j * 0.24));
            c.lineTo(x + 2.4 + j * 2.2, y - h * (0.57 - j * 0.24));
          }
        }
      }
      c.lineTo(512, 640);
      c.fill();
    });
    for (let i = 0; i < 14_000; i++) {
      c.fillStyle = i % 2 ? '#2e362711' : '#fff9e91c';
      c.fillRect(random() * 512, random() * 640, 1 + random() * 2.5, 1);
    }
    c.strokeStyle = '#9a4131';
    c.lineWidth = 3;
    c.strokeRect(431, 65, 22, 31);
    c.strokeRect(436, 71, 5, 18);
    c.strokeRect(446, 71, 2, 18);
  });
}

export function roomDetails(k: HouseKit) {
  const { box, cyl, rod, shade, glow, picture } = k;
  const art = [0, 1, 2, 3].map(landscape);
  const paper = paperLamp();

  function frame(x: number, y: number, z: number, w: number, h: number, n: number, back = false) {
    const s = back ? -1 : 1;
    box(x, y, z, w + 0.136, h + 0.136, 0.048, walnut);
    box(x, y, z + s * 0.024, w + 0.092, h + 0.092, 0.009, cream);
    picture(x, y, z + s * 0.031, w, h, art[n], back ? Math.PI : 0);
  }

  // A silk-mounted hanging scroll, with a timber roller below and a suspension cord.
  function scroll(side: number, z: number, y: number, w: number, n: number) {
    const x = side * 3.265;
    const h = w * 1.86;
    box(x, y, z, 0.022, h, w, n % 2 ? slate : moss);
    box(x - side * 0.015, y, z, 0.008, h * 0.665, w * 0.97, linen);
    picture(x - side * 0.021, y, z, w * 0.87, w * 1.097, art[n], (-side * Math.PI) / 2);
    for (const s of sides) {
      const dy = y + (s * h) / 2;
      rod([x, dy, z - w * 0.561], [x, dy, z + w * 0.561], s > 0 ? 0.014 : 0.026, walnut);
      rod(
        [x, y + h / 2, z + s * w * 0.414],
        [x + side * 0.059, y + h / 2 + 0.167, z],
        0.004,
        bronze,
      );
      box(x - side * 0.012, y + s * h * 0.348, z, 0.005, 0.012, w * 0.974, ash);
    }
    rod(
      [x + side * 0.118, y + h / 2 + 0.167, z],
      [x + side * 0.032, y + h / 2 + 0.167, z],
      0.011,
      brass,
    );
  }

  // The glass fills the opening in the shell. Keep the sliding screens
  // gathered to the sides so the courtyard remains visible in the middle.
  function windowBay(room: keyof typeof interiorBays, shoji = false) {
    const [x, y, w, h] = interiorBays[room];
    const z = -2.086;
    picture(x, y, z, w, h, k.view);
    for (const s of sides) {
      box(x + (s * w) / 2, y, z, 0.064, h + 0.131, 0.157, walnut);
      box(x, y + (s * h) / 2, z, w + 0.12, 0.068, 0.157, walnut);
      box(x + s * (w / 2 - 0.039), y, z + 0.056, 0.021, h, 0.065, honey);
      if (!shoji) continue;
      const px = x + s * w * 0.384,
        pw = w * 0.265;
      box(px, y, -1.993, pw, h, 0.021, cream);
      for (let j = 0; j <= 3; j++) {
        const rail = j === 0 || j === 3;
        box(px + (j / 3 - 0.5) * pw, y, -1.965, rail ? 0.033 : 0.012, h, 0.046, oak);
      }
      for (let j = 0; j <= 8; j++) {
        box(px, y + (j / 8 - 0.5) * h, -1.966, pw, j % 8 ? 0.013 : 0.048, 0.037, oak);
      }
    }
    box(x, y + h * 0.31, z + 0.04, w, 0.031, 0.062, chestnut);
    for (let i = -2; i <= 2; i++)
      box(x + (i * w) / 6, y + h * 0.405, z + 0.04, 0.017, h * 0.19, 0.05, chestnut);
    const depth = room === 'kitchen' ? 0.132 : 0.284;
    box(x, y - h / 2 - 0.029, z - 0.075 + depth / 2, w + 0.212, 0.062, depth, oak, 0.008);
  }

  // The paper texture provides fine bamboo ribs without one cylinder per hoop.
  function lantern(x: number, y: number, z: number, r: number, h: number, ceiling = 3.24) {
    const top = y + h / 2;
    if (ceiling > top) {
      cyl(x, ceiling - 0.027, z, 0.065, 0.064, 0.055, bronze);
      rod([x, ceiling - 0.05, z], [x, top, z], 0.006, iron);
    }
    const mesh = paper(r, h);
    mesh.position.set(x, y, z);
    k.zone('washi-shade', () => glow(x, y, z + r, r * 3.8, 0.35)).add(mesh);
    for (const s of sides) cyl(x, y + (s * h) / 2, z, r * 0.49, r * 0.49, 0.019, walnut);
  }

  function cabinet(
    x: number,
    z: number,
    w: number,
    top: number,
    n: number,
    back = false,
    surface = honey,
    basin?: [left: number, right: number],
  ) {
    const s = back ? -1 : 1;
    shade(x, 0.004, z, w * 1.38, 1.29, 0.77);
    box(x, 0.066, z, w - 0.112, 0.132, 0.479, smoked);
    // Leave an open well under the inset sink. The doors remain full height.
    const body = basin ? top - 0.18 : top;
    box(x, body / 2 + 0.032, z, w, body - 0.144, 0.566, walnut);
    if (basin) {
      const [left, right] = basin;
      for (const [a, b] of [
        [x - w / 2, left],
        [right, x + w / 2],
      ]) {
        box((a + b) / 2, top - 0.11, z, b - a, 0.22, 0.566, walnut);
      }
      for (const side of sides) box(x, top - 0.022, z + side * 0.286, w, 0.044, 0.095, surface);
    } else {
      box(x, top - 0.022, z, w + 0.066, 0.044, 0.667, surface, 0.007);
    }
    for (let i = 0; i < n; i++) {
      const px = x - w / 2 + (w / n) * (i + 0.5);
      box(px, top / 2 + 0.035, z + s * 0.298, w / n - 0.013, top - 0.186, 0.043, oak);
      box(px, top - 0.063, z + s * 0.317, w / n - 0.013, 0.012, 0.008, honey);
      box(px, top - 0.14, z + s * 0.326, (w / n) * 0.42, 0.029, 0.019, smoked);
      box(px, top - 0.128, z + s * 0.339, (w / n) * 0.42, 0.01, 0.029, brass);
    }
  }

  function bottle(x: number, y: number, z: number, color: string, h: number) {
    cyl(x, y + h * 0.33, z, 0.051, 0.055, h * 0.66, color);
    cyl(x, y + h * 0.74, z, 0.022, 0.051, h * 0.16, color);
    cyl(x, y + h * 0.91, z, 0.022, 0.022, h * 0.18, color);
    cyl(x, y + h, z, 0.025, 0.025, 0.027, oak);
    cyl(x, y + h * 0.37, z, 0.054, 0.055, h * 0.24, linen);
  }

  // One continuous piece of cloth, from the short rear flap over the rail
  // to a woven hem. Use distance along the cloth for the weave coordinates.
  function towel(origin: Point3, width: number, drop: number, color: string, sideWall = false) {
    const radius = sideWall ? 0.027 : 0.021;
    const rows = [
      [-radius, -drop * 0.76, 0.64],
      [-radius, -drop * 0.32, 0.72],
      [-radius, 0, 0.83],
      [-radius * 0.707, radius * 0.707, 0.93],
      [0, radius, 1],
      [radius * 0.707, radius * 0.707, 1],
      [radius, 0, 0.87],
      [radius, -drop * 0.23, 1],
      [radius, -drop * 0.58, 1],
      [radius, -drop * 0.82, 1],
      [radius, -drop * 0.84, 0.57],
      [radius, -drop * 0.86, 1.12],
      [radius, -drop * 0.89, 1.12],
      [radius, -drop * 0.91, 0.64],
      [radius, -drop * 0.93, 1],
      [radius, -drop, 0.85],
    ];
    const cloth = new PlaneGeometry(1, 1, 12, rows.length - 1);
    const { position, uv } = cloth.attributes;
    const shade = new Float32Array(position.count);
    let distance = 0;
    rows.forEach(([z, y, ao], j) => {
      if (j) distance += Math.hypot(z - rows[j - 1][0], y - rows[j - 1][1]);
      for (let i = 0; i <= 12; i++) {
        const index = j * 13 + i;
        const u = i / 12;
        const t = Math.max(0, -y / drop);
        const phase = 19 * u + 1.4 * t + origin[0];
        const fold = Math.sin(phase) + 0.4 * Math.cos(32 * u + 0.7 * t);
        position.setXYZ(
          index,
          width * (u - 0.5) + 0.006 * t * t,
          y + t * 0.006 * Math.cos(11 * u),
          z + 0.011 * t * fold,
        );
        uv.setXY(index, u * width, -distance);
        shade[index] = ao * (0.94 + 0.13 * t * fold);
      }
    });
    cloth.computeVertexNormals();
    cloth.setAttribute('occlusion', new Float32BufferAttribute(shade, 1));
    cloth.userData.metricUV = true;
    k.piece(cloth, color, origin, [0, sideWall ? Math.PI / 2 : 0, 0]);
  }

  function mat(x: number, z: number, w: number, d: number, color: string) {
    box(x, 0.005, z, w, 0.012, d, color);
    for (const s of sides) {
      box(x + s * (w / 2 - 0.027), 0.012, z, 0.054, 0.004, d, indigo);
      for (const gap of [0.046, 0.071, 0.119])
        box(x, 0.012, z + s * (d / 2 - gap), w - 0.11, 0.004, gap === 0.071 ? 0.023 : 0.007, cream);
    }
  }

  return { ...k, frame, scroll, windowBay, lantern, cabinet, bottle, mat, towel };
}

export type RoomDetails = ReturnType<typeof roomDetails>;
