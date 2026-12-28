import { BoxGeometry, CylinderGeometry } from 'three';

import { seeded } from './homeTextures';
import type { HouseKit } from './houseInteriors';
import { rise } from './housePlan';
import { interiorBays as bays } from './roomDetails';
import { board, joinery, pans } from './villaJoinery';

const timber = '#825b3f',
  edge = '#412d24',
  honey = '#a67b51',
  paper = '#ecdfc8',
  sandstone = '#d3cfc1';
const boards = ['#a5805c', '#a67b51', '#bf986d', '#a5805c', '#a67b51', '#bf986d'];
const eaves = ['#825b3f', '#633f2a', '#825b3f', '#704831'];
export function shell(k: HouseKit) {
  const { box, zone, picture, glow } = k;
  const beam = joinery(k);
  const rand = seeded(9853);
  function floor(x: number, z: number, w: number, d: number, y = 0, outside = false, tile = false) {
    const colors = outside ? eaves : boards;
    const rows = Math.ceil(d / (tile ? 0.56 : outside ? 0.156 : 0.202));
    const width = d / rows;
    box(x, y - 0.069, z, w, 0.126, d, tile ? '#9c9586' : edge);
    for (let i = 0; i < rows; i++) {
      let start = x - w / 2;
      while (start < x + w / 2 - 0.0001) {
        const end = Math.min(
          x + w / 2,
          start +
            (tile
              ? w / Math.ceil(w / 0.56)
              : start === x - w / 2
                ? 0.4 + 2.6 * rand()
                : 2 + 1.8 * rand()),
        );
        const gap = outside ? 0.005 : 0.002;
        if (end - start > gap)
          k.piece(
            board(end - start, width, gap),
            tile ? sandstone : colors[Math.floor(rand() * colors.length)],
            [(start + end) / 2, y - 0.001, z - d / 2 + (i + 0.5) * width],
          );
        start = end;
      }
    }
  }
  function roof(x: number, z: number, w: number, d: number, y: number) {
    box(x, y - 0.026, z, w, 0.1, d, '#d1b086');
    const n = Math.ceil(w / 1.38);
    for (let i = 0; i <= n; i++)
      beam(x - w / 2 + (i * w) / n, y - 0.106, z, 0.104, 0.108, d, timber, 0.005);
    for (const side of [-1, 1])
      beam(x, y - 0.153, z + side * (d / 2 - 0.12), w, 0.17, 0.174, edge, 0.007, true);
  }
  function baseboard(x: number, z: number, w: number, side = false) {
    beam(x, 0.068, z, side ? 0.158 : w, 0.103, side ? w : 0.158, timber, 0.005);
    beam(x, 0.016, z, side ? 0.179 : w, 0.034, side ? w : 0.179, edge, 0.006, true);
  }
  function backWall(z: number) {
    box(0, 1.64, z, 6.8, 3.28, 0.108, paper);
    baseboard(0, z, 6.8);
    beam(0, 3.111, z, 6.8, 0.121, 0.166, timber);
    for (const x of [-3.33, 3.33]) beam(x, 1.59, z - 0.045, 0.135, 3.18, 0.147, timber, 0.006);
  }
  function room(id: keyof typeof bays | 'hall' | 'garden') {
    if (id === 'garden') {
      floor(0, 1.75, 6.8, 3.5, 0, false, true);
      return;
    }
    if (id === 'study') {
      zone('landing-floor', () => floor(0, 2.35, 6.8, 5.3));
      floor(-2.71, -1.225, 1.38, 1.85);
      floor(2.81, -1.225, 1.18, 1.85);
    } else floor(0, 1.425, 6.8, 7.15, 0, false, id === 'bath');
    if (id === 'hall') {
      zone('hall-soffit', () => roof(0, 2.35, 6.8, 5.3, 3.245));
      backWall(-2.15);
    } else {
      roof(0, 1.425, 6.8, 7.15, 3.245);
      const [x, y, w, h] = bays[id];
      const left = id === 'bedroom' ? -2.35 : -3.4;
      const color = id === 'bath' ? sandstone : paper;
      for (const [a, b] of [
        [left, x - w / 2],
        [x + w / 2, 3.4],
      ])
        box((a + b) / 2, 1.63, -2.15, b - a, 3.26, 0.103, color);
      box(x, (y - h / 2) / 2, -2.15, w, y - h / 2, 0.103, color);
      box(x, (3.26 + y + h / 2) / 2, -2.15, w, 3.26 - y - h / 2, 0.103, color);
      baseboard((left + 3.4) / 2, -2.15, 3.4 - left);
      beam((left + 3.4) / 2, 3.121, -2.15, 3.4 - left, 0.109, 0.166, timber);
      if (id === 'bedroom') {
        box(-2.34, 1.62, -2.15, 0.105, 3.24, 0.16, timber);
        box(-2.87, 2.788, -2.15, 1.057, 0.899, 0.108, paper);
        box(-2.87, 2.342, -2.15, 1.12, 0.102, 0.166, edge);
      }
    }
    backWall(5);
    for (const s of id === 'bedroom' ? [-1, 1] : [id === 'bath' || id === 'kitchen' ? -1 : 1]) {
      const d = id === 'bedroom' ? 3.6 : 7.15;
      box(s * 3.4, 1.63, 5 - d / 2, 0.11, 3.26, d, paper);
      baseboard(s * 3.4, 5 - d / 2, d, true);
      beam(s * 3.4, 3.11, 5 - d / 2, 0.17, 0.12, d, timber);
    }
  }
  function rail(x: number, y: number, z: number, length: number, side = false) {
    const n = Math.ceil(length / 0.116);
    for (const [h, w, d, color] of [
      [0.097, 0.051, 0.073, edge],
      [0.946, 0.034, 0.064, timber],
      [0.982, 0.052, 0.099, edge],
    ] as const)
      beam(x, y + h, z, side ? d : length, w, side ? length : d, color, h > 0.97 ? 0.012 : 0.005);
    for (let i = 1; i < n; i++) {
      const f = length * (i / n - 0.5);
      beam(
        x + (side ? 0 : f),
        y + 0.525,
        z + (side ? f : 0),
        0.024,
        0.823,
        0.024,
        i % 4 === 0 ? '#704831' : timber,
        0.0025,
      );
    }
    // The front posts carry both returns at each balcony corner.
    for (const s of [-1, 1]) {
      if (side && s < 0 && z < -2) continue;
      const px = x + (side ? 0 : (s * length) / 2),
        pz = z + (side ? (s * length) / 2 : 0);
      beam(px, y + 0.51, pz, 0.103, 1.02, 0.103, edge, 0.008);
      box(px, y + 0.051, pz, 0.114, 0.102, 0.114, '#372a22');
      box(px, y + 0.917, pz, 0.107, 0.019, 0.107, '#a67b51');
      beam(px, y + 1.026, pz, 0.124, 0.042, 0.124, '#704831', 0.008, true);
    }
  }
  function gallery() {
    floor(0, 1.425, 6.8, 7.15);
    roof(0, 3.225, 6.8, 3.55, 3.245);
    floor(-2.875, -0.35, 1.05, 3.6, rise);
    box(-2.87, rise - 0.157, -0.35, 1.05, 0.092, 3.6, timber);
    rail(-2.39, rise, -0.35, 3.6, true);
    roof(0, -0.35, 6.8, 3.6, 6.605);
    // Clerestory glazing spans the two-storey void.
    picture(0.525, 4.94, -2.151, 5.73, 3.22, k.view);
    for (const x of [-3.33, -2.344, -0.457, 1.474, 3.33])
      beam(x, 4.86, -2.15, 0.123, 3.42, 0.177, edge, 0.007);
    for (const h of [3.24, 5.914, 6.438]) beam(0, h, -2.15, 6.8, 0.168, 0.212, timber, 0.006);
    for (let i = -9; i <= 9; i++) box(i * 0.34, 6.173, -2.15, 0.029, 0.478, 0.094, honey);
    for (const side of [-1, 1]) {
      const x = side * 3.127;
      for (let i = 0; i < 7; i++) box(x + 0.043 * (i - 3), 1.46, -2.02, 0.025, 2.92, 0.058, timber);
    }
    // A pair of paper pendants hung well above the walking clearance.
    for (const [x, y] of [
      [-1.43, 3.77],
      [-0.844, 4.315],
    ]) {
      k.cyl(x, (6.47 + y) / 2, -0.825, 0.008, 0.008, 6.47 - y, edge);
      k.orb(x, y, -0.825, 0.307, 0.354, 0.307, '#ffdfae', 0, true);
      for (let i = -6; i <= 6; i++) {
        const r = 0.308 * Math.sqrt(1 - (i * 0.14) ** 2);
        k.piece(new CylinderGeometry(r, r, 0.005, 10, 1, true), honey, [x, y + i * 0.0495, -0.825]);
      }
      for (const s of [-1, 1]) k.cyl(x, y + s * 0.344, -0.825, 0.102, 0.102, 0.042, edge);
      glow(x, y, -0.604, 1.23, 0.33);
    }
  }
  function exterior() {
    floor(0, -3.15, 20.4, 2, 0, true);
    floor(-2.7, -3.15, 2.6, 2, rise, true);
    rail(-2.7, rise, -4.099, 2.49);
    for (const x of [-3.945, -1.455]) rail(x, rise, -3.15, 1.92, true);
    box(-2.7, 3.221, -3.14, 2.618, 0.183, 2.078, edge);
    beam(0, -0.134, -4.098, 20.4, 0.25, 0.111, timber, 0.007, true);
    for (const x of [-10.116, -6.82, -3.37, 3.37, 6.82, 10.116]) {
      beam(x, 1.57, -3.894, 0.174, 3.14, 0.174, edge, 0.008);
      beam(x, 0.115, -3.894, 0.204, 0.23, 0.204, '#61574c', 0.009, true);
      box(x, 0.035, -3.894, 0.243, 0.071, 0.243, '#524c43');
      box(x, 0.234, -3.894, 0.193, 0.029, 0.193, '#372a22');
      beam(x, 3.013, -3.894, 0.48, 0.202, 0.274, timber, 0.015, true);
      beam(x, 3.093, -3.894, 0.735, 0.09, 0.325, honey, 0.012, true);
      box(x, 3.24, -3.15, 0.198, 0.178, 2.2, edge);
      beam(x, 3.278, -2.249, 0.194, 6.556, 0.186, timber, 0.008);
    }
    for (const [height, depth] of [
      [3.26, 2.22],
      [6.583, 1.548],
    ]) {
      const z = -2.163 - depth / 2;
      const front = z - depth / 2 - 0.047;
      beam(0, height - 0.091, front + 0.222, 20.88, 0.176, 0.16, edge, 0.009, true);
      // Keep the exposed front end. The deck and lintel hide the top and back.
      for (let i = -36; i <= 36; i++) {
        const rafter = new BoxGeometry(0.063, 0.084, depth);
        const indices = rafter.index!.array;
        rafter.setIndex([...indices.slice(0, 12), ...indices.slice(18, 24), ...indices.slice(30)]);
        k.piece(rafter, honey, [i * 0.286, height - 0.037, z]);
      }
      box(0, height + 0.039, z, 21, 0.076, depth, timber);
      beam(0, height + 0.037, front + 0.044, 21.1, 0.093, 0.085, edge, 0.006, true);
      beam(0, height + 0.074, front + 0.012, 21.13, 0.022, 0.057, '#372a22', 0.004, true);
      if (height < rise) {
        // Leave the walking deck clear. Only a single starter course
        // runs along the short apron outside the balcony railing.
        pans(k, -10.55, -4, front, depth + 0.047, height, 3);
        pans(k, -1.4, 10.55, front, depth + 0.047, height, 3);
        pans(k, -4, -1.4, front, -4.15 - front, height, 1);
        for (const x of [-4, -1.4])
          beam(x, 3.423, -3.15, 0.041, 0.149, 2.025, '#372a22', 0.005, true);
        beam(-2.7, 3.392, -4.153, 2.63, 0.091, 0.039, '#372a22', 0.005, true);
        beam(1.005, 3.437, -2.201, 4.84, 0.182, 0.072, edge, 0.005, true);
      } else pans(k, -10.55, 10.55, front, depth + 0.047, height, 1);
    }
    box(0, 6.72, 1.59, 21.07, 0.217, 7.74, '#524c43');
    for (const x of [-8.42, -4.5, 4.5, 8.42]) {
      beam(x, 1.918, -2.282, 0.224, 0.514, 0.166, edge, 0.011, true);
      box(x, 1.934, -2.428, 0.183, 0.403, 0.134, '#ffda91', 0, [0, 0, 0], true);
      for (const s of [-1, 1]) {
        beam(x, 1.934 + s * 0.211, -2.438, 0.235, 0.036, 0.173, edge, 0.006, true);
        beam(x + s * 0.093, 1.934, -2.495, 0.018, 0.396, 0.022, timber, 0.002);
      }
      for (const h of [1.824, 2.044]) box(x, h, -2.496, 0.176, 0.01, 0.013, timber);
      glow(x, 1.938, -2.493, 1.3, 0.4);
    }
  }
  zone('atrium', gallery);
  zone('engawa', exterior);
  return room;
}
