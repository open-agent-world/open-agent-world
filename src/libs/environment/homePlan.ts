import { bench, walkGrid } from './housePlan';
import type { EnvironmentScene } from './index';

export type Sky = 'sunny' | 'sunset' | 'night';
export type Stage = 'home' | 'empty';
export const HOME = '星灯小屋';
export const rugCenter: [number, number] = [0, 0.46];

export const sofa = { x: -1.18, z: -1.39, width: 2, depth: 0.9, height: 0.44 };
export const lamp = { x: -2.42, y: 1.39, z: -1.48 };
export const desk = { x: 1.24, z: -0.91, width: 1.28, depth: 0.68, height: 0.75 };
// The desk, screen, keyboard and stool are authored together in local coordinates.
export const studyOffset = { x: 5.56, z: 1.14 };
export const activities = { computer: '玩电脑', tv: '看电视', tea: '喝茶' } as const;
export type HomeActivity = keyof typeof activities;
export function isHomeActivity(id?: string): id is HomeActivity {
  return id === 'computer' || id === 'tv' || id === 'tea';
}

export const stool = { x: 1.07, z: -0.23, y: 0.478 };
const seatX = stool.x + studyOffset.x;
const seatZ = stool.z + studyOffset.z;
export const cushion = { x: -0.79, z: 3.32, y: 0.402 };
export const cupRest = { x: -0.686, y: 0.463, z: 2.836 };

// Only classify visible furniture surfaces, never the floor below them.
export function furnitureAt(
  {
    x,
    y,
    z,
  }: {
    x: number;
    y: number;
    z: number;
  },
  upstairs = false,
): HomeActivity | undefined {
  if (y < 0.12) return;
  if (upstairs) {
    x -= studyOffset.x;
    z -= studyOffset.z;
    if (
      (Math.abs(x - stool.x) < 0.22 && Math.abs(z - stool.z) < 0.22 && y < 0.51) ||
      (Math.abs(x - desk.x) < 0.65 && z >= -1.26 && z <= -0.55 && y <= 1.32)
    )
      return 'computer';
    return;
  }
  if (
    (Math.abs(x + 1.06) < 0.64 && Math.abs(z - 2.55) < 0.37 && y < 0.66) ||
    (Math.hypot(x - cushion.x, z - cushion.z) < 0.36 && y < 0.43) ||
    (Math.hypot(x + 2.08, z - 2.58) < 0.36 && y < 0.28)
  )
    return 'tea';
  if (
    (Math.abs(x - 0.12) < 1.63 && z > 4.18 && z < 4.85 && y < 2.17) ||
    (Math.abs(x - sofa.x) < 1.01 && Math.abs(z - sofa.z) < 0.46 && y < 1.06)
  )
    return 'tv';
}
const grid = walkGrid(false, (x, z) => {
  if (z < -0.65 && x < 0.1) return false;
  // The gap behind the tea cushions is too narrow to enter from either side.
  if (x < -1 && z > 3.1) return false;
  if (Math.abs(x + 1.06) < 0.87 && Math.abs(z - 2.55) < 0.6) return false;
  if (Math.hypot(x - cushion.x, z - cushion.z) < 0.59 || Math.hypot(x + 2.08, z - 2.58) < 0.59)
    return false;
  return true;
});
const upperGrid = walkGrid(true, (x, z) => {
  if (
    Math.abs(x - desk.x - studyOffset.x) < desk.width / 2 + 0.24 &&
    z < desk.z + studyOffset.z + desk.depth / 2 + 0.24
  )
    return false;
  return Math.hypot(x - seatX, z - seatZ) >= 0.46;
});
export const homePlan: EnvironmentScene = {
  danceOrigin: rugCenter,
  format: 'hanami-scene',
  version: 1,
  placement: { scale: 1, rotationY: 0, spawn: [0, 0, 0] },
  body: { height: 1.6, radius: 0.24, step: 0.12, seatRange: [0.3, 0.6] },
  room: {
    ceiling: 3.24,
    ground: 0,
    modelBounds: [-10.2, 0, -18, 10.2, 6.6, 8.6],
    walkBounds: [-9.7, -17.45, 9.7, 8],
    walkArea: grid.map.join('').replaceAll('#', '').length * grid.cell ** 2,
  },
  grid,
  seats: [
    {
      id: 'sofa',
      center: [sofa.x, sofa.z + 0.24],
      approach: [sofa.x, -0.45],
      yaw: 0,
      y: sofa.height,
      area: 0.36,
      headroom: 2,
      back: true,
      bounds: [sofa.x - 0.68, sofa.z - 0.1, sofa.x + 0.68, sofa.z + 0.45],
    },
    {
      id: 'tv',
      activityOnly: true,
      center: [sofa.x, sofa.z + 0.24],
      approach: [sofa.x, -0.45],
      yaw: 12,
      y: sofa.height,
      area: 0.36,
      headroom: 2,
      back: true,
      bounds: [-1.6, -1.49, -0.78, -0.94],
    },
    {
      id: 'bench',
      center: [bench.x, bench.z + 0.08],
      approach: [bench.x, -14.55],
      yaw: 0,
      y: bench.y,
      area: 0.36,
      headroom: 2,
      back: true,
      bounds: [
        bench.x - bench.width / 2,
        bench.z - bench.depth / 2,
        bench.x + bench.width / 2,
        bench.z + bench.depth / 2,
      ],
    },
    {
      id: 'tea',
      activityOnly: true,
      center: [cushion.x, cushion.z],
      approach: [-0.12, 3.32],
      yaw: 180,
      y: cushion.y,
      area: 0.37,
      headroom: 2,
      back: false,
      bounds: [-1.13, 2.98, -0.45, 3.66],
    },
  ],
};

export const upperPlan: EnvironmentScene = {
  ...homePlan,
  room: {
    ...homePlan.room,
    walkBounds: [-9.7, -3.82, 9.7, 7.43],
    walkArea: upperGrid.map.join('').replaceAll('#', '').length * upperGrid.cell ** 2,
  },
  grid: upperGrid,
  seats: [
    {
      id: 'computer',
      activityOnly: true,
      center: [seatX, seatZ],
      approach: [seatX, seatZ + 0.51],
      yaw: 180,
      y: stool.y,
      area: 0.134,
      headroom: 2,
      back: false,
      bounds: [seatX - 0.2, seatZ - 0.2, seatX + 0.2, seatZ + 0.2],
    },
  ],
};
