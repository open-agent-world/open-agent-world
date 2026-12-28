import { type EnvironmentScene, findPath } from './index';

export const rise = 3.36;
export const stairs = { bottom: 4.8, top: 9, z: -1.15, count: 18 };
export const mirrorSpot = { x: 1.87, z: 3.28 };
export const pond = { x: -0.45, z: -8.55, rx: 5.65, rz: 3.15 };
export const bridge = { x: 1.38, width: 1.65, start: -5.2, end: -11.9 };
export const bench = { x: 1.38, z: -15.25, width: 2.4, depth: 0.5, y: 0.44 };
export const rooms = {
  kitchen: { name: '餐厨', level: 0, x: -6.5, z: 0.68 },
  lounge: { name: '客厅', level: 0, x: 0, z: 0.46 },
  hall: { name: '楼梯厅', level: 0, x: 6.55, z: 0.9 },
  garden: { name: '花房', level: 0, x: 0, z: 6.4 },
  bath: { name: '浴室', level: 1, x: -6.65, z: 0.62 },
  bedroom: { name: '主卧', level: 1, x: 0.32, z: 4.54 },
  study: { name: '书房', level: 1, x: 6.65, z: 1.37 },
  veranda: { name: '木廊', level: 0, x: 1.38, z: -3.1 },
  bridge: { name: '木桥', level: 0, x: bridge.x, z: pond.z },
  maple: { name: '枫树下', level: 0, x: -4.7, z: -4.8 },
  pond: { name: '池畔', level: 0, x: -7, z: pond.z },
  pavilion: { name: '茶亭', level: 0, x: 1.38, z: -14.3 },
  balcony: { name: '观景阳台', level: 1, x: -2.82, z: -3.15 },
} as const;

export type RoomId = keyof typeof rooms;
export const doors = [
  { id: 'pantry', from: 'lounge', to: 'kitchen', x: -3.4, z: 0.5 },
  { id: 'foyer', from: 'lounge', to: 'hall', x: 3.4, z: 0.5 },
  { id: 'terrace', from: 'lounge', to: 'garden', x: 2.54, z: 5 },
  { id: 'engawa', from: 'lounge', to: 'veranda', x: 1.38, z: -2.15 },
  { id: 'suite', from: 'bedroom', to: 'bath', x: -3.4, z: 4.1 },
  { id: 'library', from: 'bedroom', to: 'study', x: 3.4, z: 4.1 },
] as const;
export type DoorId = (typeof doors)[number]['id'];
type Point = { x: number; z: number };

function onBridge(x: number, z: number) {
  return z >= bridge.end && z <= bridge.start && Math.abs(x - bridge.x) <= bridge.width / 2;
}

function inPond(x: number, z: number, margin = 0) {
  return ((x - pond.x) / (pond.rx + margin)) ** 2 + ((z - pond.z) / (pond.rz + margin)) ** 2 < 1;
}

// Reject open water and the upper-storey void before nearby-cell snapping.
export function hasFloor({ x, z }: Point, upstairs: boolean) {
  if (upstairs) {
    if (z < -2.15) return x >= -4 && x <= -1.4 && z >= -4.15;
    if (z < 1.45 && x > -2.35 && x < 3.4) return false;
    return Math.abs(x) <= 10.2 && z <= (Math.abs(x) <= 3.4 ? 8.6 : 5);
  }
  if (z < -2.15) return Math.abs(x) <= 10 && z >= -17.45 && (!inPond(x, z) || onBridge(x, z));
  return Math.abs(x) <= 10.2 && z <= (Math.abs(x) <= 3.4 ? 8.5 : 5);
}

export function roomAt({ x, z }: Point, elevation: number): RoomId {
  if (elevation >= rise / 2) {
    if (z <= -2.15) return 'balcony';
    return x < -3.4 ? 'bath' : x > 3.4 ? 'study' : 'bedroom';
  }
  if (z <= -2.15) {
    if (z >= -4.15) return 'veranda';
    if (onBridge(x, z)) return 'bridge';
    if (Math.abs(x - rooms.pavilion.x) <= 2.2 && Math.abs(z - rooms.pavilion.z) <= 1.7)
      return 'pavilion';
    if (Math.hypot(x + 5.6, z + 5.15) <= 1.85) return 'maple';
    return 'pond';
  }
  if (z >= 5) return 'garden';
  return x < -3.4 ? 'kitchen' : x > 3.4 ? 'hall' : 'lounge';
}

export function inStairwell({ x, z }: Point) {
  // Include the short lead-in on each landing so a cancelled step can resume.
  return x > 4.55 && x < 9.25 && z > -2.15 && z < -0.28;
}

export function floorHeight(p: Point, previous: number) {
  if (inStairwell(p)) {
    const t = (p.x - stairs.bottom) / (stairs.top - stairs.bottom) + 0.5 / stairs.count;
    return rise * Math.min(1, Math.max(0, t));
  }
  return previous >= rise / 2 ? rise : 0;
}

// Each radius includes space for the avatar's body and the rendered tree or lantern.
const courtyardObstacles = [
  [-6.82, -3.894, 0.39],
  [-3.37, -3.894, 0.39],
  [3.37, -3.894, 0.39],
  [6.82, -3.894, 0.39],
  [-5.6, -5.15, 0.64],
  [5, -10.3, 0.57],
  [-6.98, -17.25, 0.52],
  [-2.05, -5.5, 0.48],
  [3.89, -10.92, 0.48],
  [-5.62, -7.16, 0.48],
  [-1.52, -12.82, 0.48],
  [7.58, -6.78, 0.48],
  [-0.61, -12.8, 0.38],
  [3.37, -12.8, 0.38],
  [-0.61, -15.8, 0.38],
  [3.37, -15.8, 0.38],
  [-3.52, -10.98, 0.86],
  [-4.27, -10.75, 0.68],
  [-8.84, -12.05, 1],
  [-8.17, -12.49, 0.77],
  [8.9, -15.73, 0.99],
  [-4.91, -15.67, 0.82],
  [4.53, -7.07, 0.75],
  [4.94, -7.81, 0.84],
  [-4.26, -6.26, 0.68],
];

function courtyard(x: number, z: number) {
  if (Math.abs(x) > 9.7 || z < -17.45) return false;
  if (z >= -2.5) return Math.abs(x - rooms.veranda.x) < 0.56;
  // Keep the bridge approach clear along the entire length of both rails.
  if (z >= bridge.end - 0.2 && z <= bridge.start + 0.2 && Math.abs(x - bridge.x) <= 1.08)
    return Math.abs(x - bridge.x) < 0.48;
  if (inPond(x, z, 0.32)) return false;
  if (z >= -16.35 && z <= -15.35 && x >= -1 && x <= 3.76) return false;
  if (z > -16.05 && z < -13.55 && ((x > -1 && x < 0.75) || (x > 2.05 && x < 3.65))) return false;
  if (
    Math.abs(x - bench.x) < bench.width / 2 + 0.25 &&
    Math.abs(z - bench.z) < bench.depth / 2 + 0.25
  )
    return false;
  return !courtyardObstacles.some(
    ([cx, cz, radius]) => (x - cx) ** 2 + (z - cz) ** 2 < radius ** 2,
  );
}

function upstairsFloor(x: number, z: number, study: (x: number, z: number) => boolean) {
  if (z < -2.4) return z >= -3.82 && x > -3.69 && x < -1.72;
  // A narrow west gallery runs beside the double-height lounge, past the bed.
  if (x >= -3 && x <= -2.74 && z < 4.35) return true;
  if (z < -1.25) return false;
  if (Math.abs(Math.abs(x) - 3.4) < 0.46) return Math.abs(z - 4.1) < 0.32;
  if (x > 3.4) {
    if (inStairwell({ x, z }) || z > 4.58) return false;
    if (x > 4.35 && x < 9.3 && z < 0.04) return false;
    if (x > 8.32 && z > 1.32) return false;
    if (x < 5.36 && z > 1.42 && z < 3.1) return false;
    if (x > 5.14 && z > 4.11) return false;
    return study(x, z);
  }
  if (x < -3.4) {
    return !(
      z < -0.31 ||
      z > 4.58 ||
      (x < -8.6 && z < 1.38) ||
      (x < -7.1 && z > 2.05) ||
      (x > -5.48 && z > 0.24 && z < 2.58) ||
      (x > -6.95 && x < -5.48 && z > 3.48)
    );
  }
  const localZ = z - 3.6;
  return !(
    localZ < -1.7 ||
    (x < 0.06 && localZ < 0.69) ||
    (x > 0.61 && localZ < -0.56) ||
    localZ > 3.83 ||
    (x < -1.79 && localZ > 2) ||
    (x > 1.86 && localZ > 2.18)
  );
}

function downstairsFloor(x: number, z: number, living: (x: number, z: number) => boolean) {
  if (z < -1.7) return courtyard(x, z);
  if (z > 4.56) {
    if (Math.abs(x) > 2.97 || z > 8.02) return false;
    if (z < 5.44) return Math.abs(x - 2.54) < 0.32;
    return !(x < -1.95 || z > 7.36 || (x < 1.86 && z < 5.96));
  }
  if (Math.abs(Math.abs(x) - 3.4) < 0.46) return Math.abs(z - 0.5) < 0.32;
  if (x > 3.4) {
    return !(
      inStairwell({ x, z }) ||
      (z < 0.13 && x > 5.8 && x < 9.25) ||
      (x < 4.4 && z > 1.58) ||
      (x > 8.85 && z > 2.2) ||
      z > 3.97 ||
      (x < 4.25 && z > 1.23)
    );
  }
  if (x < -3.4) return !(z < -0.8 || x < -9.02 || (x > -7.43 && x < -4.18 && z > 1.58) || z > 4.01);
  if (x > 2 && z > 3.4) return true;
  if (Math.abs(x) > 2 && Math.abs(z - 0.5) < 0.32) return true;
  if (x > 2 && x < 2.62 && z > 0.5 && z < 3.6) return !(z > 1.36 && z < 2.32 && x > 2.16);
  return Math.abs(x) <= 2 && z <= 3.7 && living(x, z);
}

// Both grids use world XZ. The stairwell is traversable only via the landing nodes.
export function walkGrid(upper: boolean, furniture: (x: number, z: number) => boolean) {
  const cell = 0.1,
    cols = 205,
    rows = 263;
  const free = upper ? upstairsFloor : downstairsFloor;
  const map = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const x = (c - 102) / 10;
      return Math.abs(x) <= 9.77 && free(x, (r - 174) / 10, furniture) ? '0' : '#';
    }).join(''),
  );
  return {
    cell,
    cols,
    rows,
    map,
    origin: [-10.25, -17.45] as [number, number],
    levels: ['0'],
    legend: '0 walkable, # blocked',
  };
}

export function housePath(
  down: EnvironmentScene,
  up: EnvironmentScene,
  from: Point,
  elevation: number,
  goal: Point,
  upstairs: boolean,
) {
  if (!hasFloor(goal, upstairs)) return;
  const startUp = elevation >= rise / 2;
  const onStairs = inStairwell(from);
  const destination = upstairs ? up : down;
  if (!onStairs && startUp === upstairs)
    return findPath(destination, from.x, from.z, goal.x, goal.z);
  const landing = (above: boolean) => ({ x: above ? 9.5 : 4.3, z: stairs.z });
  const a = landing(startUp),
    b = landing(upstairs);
  const start = onStairs ? [] : findPath(startUp ? up : down, from.x, from.z, a.x, a.z);
  const end = findPath(destination, b.x, b.z, goal.x, goal.z);
  if (!start || !end) return;
  return [...start, b, ...end];
}

/** A door is only automatic for a route using its threshold. The long segment
 * between landings has no intermediate points, so read its exit side directly. */
export function routeDoors(path: Point[], from: Point, startHeight: number) {
  const result = new Set<DoorId>();
  let level = startHeight >= rise / 2 ? 1 : 0;
  let previous = from;
  for (const p of path) {
    if (inStairwell(previous) || (Math.abs(p.x - previous.x) > 1 && p.z === stairs.z)) {
      level = p.x > stairs.top ? 1 : 0;
    }
    previous = p;
    for (const d of doors) {
      if (rooms[d.from].level !== level) continue;
      const dx = Math.abs(p.x - d.x),
        dz = Math.abs(p.z - d.z);
      const crossed =
        d.id === 'engawa'
          ? dz < 0.18 && dx < 0.65
          : d.id === 'terrace'
            ? dz < 0.18 && dx < 0.43
            : dx < 0.18 && dz < 0.43;
      if (crossed) result.add(d.id);
    }
  }
  return result;
}
