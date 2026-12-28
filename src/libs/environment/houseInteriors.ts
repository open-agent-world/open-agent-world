import type * as T from 'three';
import { PlaneGeometry } from 'three';

import { seeded } from './homeTextures';
import { rise, stairs } from './housePlan';
import {
  type RoomDetails,
  ash,
  brass,
  chestnut,
  china,
  clay,
  cream,
  flax,
  honey,
  indigo,
  linen,
  moss,
  oak,
  pine,
  roomDetails,
  sage,
  sides,
  slate,
  smoked,
  walnut,
} from './roomDetails';
import { garden } from './roomDetailsGarden';
import { kitchen } from './roomDetailsKitchen';
import { bath, bedroom } from './roomDetailsSuite';

type V = [number, number, number];
export interface HouseKit {
  piece: (geometry: T.BufferGeometry, color: string, pos: V, rot?: V, lit?: boolean) => void;
  box: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    r?: number,
    rot?: V,
    lit?: boolean,
  ) => void;
  cyl: (
    x: number,
    y: number,
    z: number,
    top: number,
    base: number,
    h: number,
    color: string,
    lit?: boolean,
  ) => void;
  orb: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    tilt?: number,
    lit?: boolean,
  ) => void;
  rod: (a: V, b: V, r: number, color: string) => void;
  shade: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    opacity?: number,
    vertical?: boolean,
  ) => void;
  glow: (x: number, y: number, z: number, w: number, power?: number) => void;
  picture: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    map: T.Texture | T.ShaderMaterial,
    yaw?: number,
    floor?: boolean,
    circle?: boolean,
  ) => T.Mesh;
  plant: (x: number, y: number, z: number, size: number) => void;
  bunny: (x: number, y: number, z: number, size: number) => void;
  zone: (name: string, build: () => void) => T.Group;
  view: T.ShaderMaterial;
}

export function interiors(k: HouseKit) {
  const details = roomDetails(k);
  return {
    kitchen: () => kitchen(details),
    hall: () => hall(details),
    bedroom: () => bedroom(details),
    bath: () => bath(details),
    study: () => study(details),
    garden: () => garden(details),
  };
}

const bindings = [sage, flax, clay, slate, cream, pine, moss, ash, indigo, linen];

function hall(k: RoomDetails) {
  const { box, cabinet, cyl, frame, lantern, mat, plant, rod } = k;
  mat(0.034, 1.849, 3.114, 1.851, flax);
  cabinet(0.318, 4.586, 2.806, 0.886, 5, true);
  frame(0.311, 1.983, 4.92, 1.257, 1.541, 1, true);
  for (const s of sides) {
    const x = 0.311 + s * 1.024;
    cyl(x, 0.933, 4.549, 0.103, 0.137, 0.095, walnut);
    lantern(x, 1.167, 4.549, 0.153, 0.381, 0);
  }
  plant(2.665, 0, 3.27, 2.301);
  plant(-2.952, 0, 2.67, 1.655);
  k.scroll(1, 1.501, 1.813, 0.983, 3);
  for (let j = 0; j < 3; j++) lantern(1.952 + j * 0.396, 2.376 + j * 0.197, 1.592, 0.142, 0.415);
  for (let i = 0; i < 3; i++) frame(-2.326 + i * 0.961, 1.539 + i * 0.685, -2.071, 0.584, 0.789, i);

  // Rail follows the walking surface, including its half-step landing offsets.
  const bottom = stairs.bottom - 6.8,
    top = stairs.top - 6.8,
    step = (top - bottom) / stairs.count,
    h = rise / stairs.count;
  for (let i = 0; i < stairs.count; i++) {
    const x = bottom + (i + 0.5) * step,
      y = (i + 1) * h;
    box(x, (y - 0.055) / 2, stairs.z, step, y - 0.055, 1.508, walnut);
    box(x - 0.011, y - 0.028, stairs.z, step + 0.022, 0.056, 1.573, honey, 0.007);
    box(x - step / 2 - 0.004, y - h / 2 - 0.027, stairs.z, 0.011, h - 0.066, 1.491, oak);
    box(x - step / 2 + 0.014, y, stairs.z, 0.014, 0.003, 1.456, chestnut);
    // A fine brass reveal at the base of each cypress spindle.
    for (const offset of [-0.25, 0.25]) {
      const px = x + offset * step,
        height = 0.886 + h * offset;
      box(px, y + height / 2, -0.412, 0.029, height, 0.036, chestnut);
      box(px, y + 0.039, -0.412, 0.035, 0.061, 0.041, brass);
      box(px, y + 0.005, -0.412, 0.046, 0.01, 0.055, smoked);
    }
  }
  const pitch = Math.atan2(rise, top - bottom);
  box(
    (bottom + top) / 2,
    (rise + h) / 2 + 0.89,
    -0.412,
    Math.hypot(top - bottom, rise),
    0.069,
    0.089,
    walnut,
    0.012,
    [0, 0, pitch],
  );
  rod([bottom, 0.864 + h / 2, -1.992], [top, rise + 0.864 + h / 2, -1.992], 0.033, oak);
  for (let i = 1; i < stairs.count; i += 4) {
    const x = bottom + i * step,
      y = 0.864 + h * (i + 0.5);
    rod([x, y - 0.086, -2.102], [x, y - 0.086, -1.992], 0.013, brass);
    rod([x, y - 0.095, -1.992], [x, y, -1.992], 0.011, brass);
    rod([x, y - 0.086, -2.106], [x, y - 0.086, -2.075], 0.038, brass);
  }
  for (const [x, y] of [
    [bottom, 0],
    [top, rise],
  ]) {
    box(x, y + 0.498, -0.412, 0.098, 1.003, 0.098, walnut);
    box(x, y + 1.009, -0.412, 0.103, 0.014, 0.103, brass);
    box(x, y + 1.036, -0.412, 0.106, 0.042, 0.106, honey, 0.006);
  }
  // Stepped tansu. The last three sections make one open display recess.
  box(0.73, 0.038, -0.324, 2.709, 0.076, 0.138, smoked);
  for (let i = 0; i < 6; i++) {
    const x = -0.392 + i * 0.448,
      height = 0.922 + i * 0.354;
    const count = i < 3 ? i + 2 : 2;
    const h = (i < 3 ? height : 0.829) / count;
    for (let j = 0; j < count; j++) {
      const y = 0.068 + (j + 0.5) * h;
      box(x, y, -0.324, 0.434, h - 0.013, 0.152, oak);
      box(x, y, -0.242, 0.144, 0.057, 0.021, smoked);
      for (const s of sides) box(x + s * 0.048, y - 0.011, -0.218, 0.012, 0.031, 0.043, brass);
      rod([x - 0.053, y - 0.026, -0.197], [x + 0.053, y - 0.026, -0.197], 0.009, brass);
    }
    box(x, height + 0.078, -0.331, 0.448, 0.033, 0.209, chestnut);
    if (i >= 3) {
      box(x, 1.339, -0.362, 0.448, 0.884, 0.076, smoked);
      box(x, 0.925 + height / 2, -0.328, 0.436, height - 1.718, 0.143, oak);
    }
  }
  const recess = 1.4;
  for (const s of sides) {
    box(recess + s * 0.645, 1.333, -0.224, 0.05, 0.849, 0.245, chestnut);
    box(recess, 1.333 + s * 0.409, -0.224, 1.34, 0.053, 0.252, honey);
  }
  for (let i = 0; i < 5; i++)
    box(1.55 + i * 0.081, 1.091, -0.202, 0.079, 0.282, 0.141, bindings[i]);
  plant(1.09, 0.95, -0.207, 0.684);
  box(recess, 1.711, -0.177, 1.074, 0.013, 0.032, '#ffe2a4', 0, undefined, true);
}

function study(k: RoomDetails) {
  const { box, cyl, lantern, mat, plant, rod, windowBay } = k;
  const random = seeded(312);
  function bookshelf(x: number, z: number, w: number, back = false) {
    const s = back ? -1 : 1;
    // Stamped foil and paper labels sit flush on the exposed spine.
    function stamp(
      px: number,
      py: number,
      pz: number,
      width: number,
      height: number,
      color: string,
    ) {
      k.piece(
        new PlaneGeometry(width, height),
        color,
        [px, py, pz + s * 0.094],
        [0, back ? Math.PI : 0, 0],
      );
    }
    box(x, 1.344, z - s * 0.151, w, 2.688, 0.089, smoked);
    const bays = Math.ceil(w / 1.42);
    const span = w / bays;
    for (let i = 0; i <= bays; i++)
      box(x - w / 2 + span * i, 1.342, z, 0.053, 2.684, 0.422, walnut);
    for (let j = 0; j <= 6; j++) {
      const y = j * 0.44 + 0.038;
      box(x, y, z, w + 0.087, 0.051, 0.431, chestnut);
      if (j === 6) break;
      for (let bay = 0; bay < bays; bay++) {
        const left = x - w / 2 + bay * span;
        if (j === 0) {
          for (const i of sides) {
            const px = left + span * (0.5 + i * 0.238);
            box(px, y + 0.22, z, span * 0.46, 0.377, 0.414, oak);
            box(px, y + 0.289, z + s * 0.214, 0.111, 0.021, 0.043, brass);
          }
          continue;
        }
        const stack = (j + bay) % 3 === 0;
        if (stack) {
          for (let i = 0; i < 4; i++) {
            const cx = left + 0.234,
              cy = y + 0.052 + i * 0.052;
            box(cx, cy, z + s * 0.074, 0.335, 0.052, 0.238, bindings[i + j]);
            box(cx, cy, z + s * 0.193, 0.311, 0.034, 0.004, cream);
          }
        }
        for (let off = stack ? 0.469 : 0.043; off < span - 0.148;) {
          const w = 0.041 + random() * 0.061,
            h = 0.223 + random() * 0.132;
          const xx = left + off + w * 0.5,
            zz = z + s * (0.094 + random() * 0.028);
          const color = bindings[Math.floor(random() * bindings.length)];
          box(xx, y + 0.025 + h / 2, zz, w, h, 0.186, color);
          if (random() < 0.72) {
            stamp(xx, y + 0.071, zz, w * 0.88, 0.006, brass);
            stamp(xx, y + 0.081, zz, w * 0.88, 0.002, brass);
          }
          if (random() < 0.65) {
            stamp(xx, y + h * 0.77, zz, w * 0.62, 0.053, cream);
            for (let line = 0; line < 3; line++)
              stamp(
                xx,
                y + h * 0.77 + (line - 1) * 0.011,
                zz + s * 0.001,
                w * (line === 1 ? 0.39 : 0.27),
                0.003,
                walnut,
              );
          } else {
            for (let line = 0; line < 2; line++)
              stamp(xx, y + h * 0.87 - line * 0.021, zz, w * 0.82, 0.006, ash);
          }
          off += w + 0.004;
        }
      }
    }
  }
  bookshelf(-2.668, -1.859, 1.115);
  bookshelf(2.624, -1.859, 1.244);
  bookshelf(0.454, 4.731, 3.621, true);
  windowBay('study', true);
  k.scroll(-1, 1.751, 1.959, 0.918, 0);
  for (const y of [1.324, 1.908]) {
    box(-3.201, y, 0.402, 0.298, 0.036, 1.205, honey);
    for (const s of sides)
      rod(
        [-3.338, y - 0.182, 0.402 + s * 0.443],
        [-3.093, y - 0.017, 0.402 + s * 0.443],
        0.009,
        brass,
      );
    for (let i = 0; i < 3; i++) {
      const z = 0.603 + i * 0.016;
      box(-3.179, y + 0.045 + i * 0.054, z, 0.202, 0.054, 0.292, bindings[4 + i]);
      box(-3.078, y + 0.045 + i * 0.054, z, 0.008, 0.032, 0.251, linen);
    }
  }
  k.bottle(-3.163, 1.342, 0.043, pine, 0.318);
  k.bottle(-3.179, 1.342, 0.215, china, 0.253);
  plant(-3.17, 1.926, 0.102, 0.703);
  k.zone('mezzanine-desk', () => {
    // This guard shares the stair cutaway. The interactive computer and
    // stool occupy the landing in front of it and are built by buildHome.
    box(0.012, 0.951, -0.313, 4.364, 0.077, 0.101, walnut, 0.009);
    box(0.012, 0.089, -0.31, 4.364, 0.065, 0.074, chestnut);
    for (let i = -15; i <= 15; i++) box(i * 0.138, 0.509, -0.31, 0.029, 0.827, 0.036, oak);
    for (const s of sides) box(s * 2.154, 0.47, -0.31, 0.076, 0.94, 0.079, walnut);
    mat(0.056, 2.437, 2.929, 2.362, slate);
  });
  k.zone('reading-chair', () => {
    const seat = k.zone('armchair', () => {
      for (const s of sides) {
        const x = s * 0.452;
        for (const a of sides)
          rod([x + s * 0.045, 0.01, a * 0.41], [x, 0.664, a * 0.283], 0.033, walnut);
        box(x, 0.662, 0, 0.115, 0.061, 0.936, honey, 0.018);
        rod([x, 0.336, 0.327], [x, 1.159, 0.472], 0.025, chestnut);
      }
      box(0, 0.293, 0, 0.949, 0.073, 0.904, oak, 0.023);
      box(0, 0.444, 0, 0.894, 0.245, 0.918, moss, 0.099);
      box(0, 0.803, 0.35, 0.926, 0.917, 0.283, moss, 0.123, [0.172, 0, 0]);
      box(-0.082, 0.761, 0.115, 0.439, 0.409, 0.179, linen, 0.089, [0.193, -0.159, -0.173]);
      rod([-0.35, 0.434, -0.458], [0.35, 0.434, -0.458], 0.005, sage);
      box(0.102, 0.584, -0.231, 0.223, 0.033, 0.269, indigo, 0.006, [0, 0.114, 0]);
      box(0.102, 0.584, -0.234, 0.216, 0.019, 0.269, cream, 0, [0, 0.114, 0]);
    });
    seat.rotation.y = -2.207;
    seat.position.set(-2.376, 0, 2.26);
    const x = -3.044,
      z = 1.685;
    cyl(x, 0.276, z, 0.025, 0.062, 0.552, walnut);
    cyl(x, 0.018, z, 0.145, 0.179, 0.035, walnut);
    cyl(x, 0.551, z, 0.196, 0.196, 0.04, oak);
    cyl(x, 0.615, z, 0.048, 0.038, 0.088, china);
    cyl(x, 0.66, z, 0.041, 0.042, 0.003, smoked);
  });
  lantern(-2.327, 2.205, 2.636, 0.249, 0.62);
  plant(2.805, 0, 2.61, 1.709);
}
