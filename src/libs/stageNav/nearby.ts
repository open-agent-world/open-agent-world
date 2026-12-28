import { isWalkable } from '@/libs/environment';
import { homePlan, upperPlan } from '@/libs/environment/homePlan';
import { hasFloor, housePath, inStairwell, rise, roomAt } from '@/libs/environment/housePlan';

type Point = { x: number; z: number };

/** Plan from the actual seat exit or current feet, including the stairs when necessary. */
export function agentWalkPath(from: Point, elevation: number, goal: Point, upstairs: boolean) {
  if (!hasFloor(goal, upstairs) || inStairwell(goal)) return;
  const route = (p: Point) => housePath(homePlan, upperPlan, from, elevation, p, upstairs);
  const scene = upstairs ? upperPlan : homePlan;
  if (isWalkable(scene, goal.x, goal.z)) {
    const exact = route(goal);
    if (exact?.length) return exact;
  }
  const height = upstairs ? rise : 0;
  const room = roomAt(goal, height);
  const { cell, origin } = scene.grid;
  const radius = 1.4;
  const ring = Math.ceil(radius / cell);
  const col = Math.floor((goal.x - origin[0]) / cell);
  const row = Math.floor((goal.z - origin[1]) / cell);
  const candidates: (Point & { score: number })[] = [];
  // The grid already includes the avatar's radius. Leave one extra cell of breathing
  // room on all sides of a substitute stop, without closing off narrow routes.
  const clear = (x: number, z: number) => {
    for (const dx of [-cell, 0, cell]) {
      for (const dz of [-cell, 0, cell]) {
        const p = { x: x + dx, z: z + dz };
        if (!hasFloor(p, upstairs) || inStairwell(p) || !isWalkable(scene, p.x, p.z)) return false;
      }
    }
    return true;
  };
  for (let r = row - ring; r <= row + ring; r++) {
    for (let c = col - ring; c <= col + ring; c++) {
      const x = origin[0] + (c + 0.5) * cell;
      const z = origin[1] + (r + 0.5) * cell;
      const distance = Math.hypot(x - goal.x, z - goal.z);
      if (distance > radius || roomAt({ x, z }, height) !== room || !clear(x, z)) continue;
      // Prefer the approach side over walking around a stool to save a few centimetres.
      candidates.push({ x, z, score: distance + 0.15 * Math.hypot(x - from.x, z - from.z) });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const { x, z } of candidates) {
    const path = route({ x, z });
    if (path?.length) return path;
  }
}
