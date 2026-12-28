import { expect, it } from 'vitest';

import { isWalkable } from '@/libs/environment';
import { homePlan, upperPlan } from '@/libs/environment/homePlan';
import { rise, roomAt, rooms, routeDoors, stairs } from '@/libs/environment/housePlan';

import { agentWalkPath } from './nearby';

it('finds a clear stop on the requested side of a wall', () => {
  const goal = { x: 3.35, z: 2.5 };
  expect(isWalkable(homePlan, goal.x, goal.z)).toBe(false);
  const path = agentWalkPath(rooms.hall, 0, goal, false)!;
  const end = path.at(-1)!;
  expect(roomAt(end, 0)).toBe('lounge');
  expect(Math.hypot(end.x - goal.x, end.z - goal.z)).toBeLessThan(1.4);
  expect(routeDoors(path, rooms.hall, 0)).toContain('foyer');
});

it('reaches a blocked upper goal by the stairs and preserves an exact clear destination', () => {
  const path = agentWalkPath(rooms.lounge, 0, { x: 6.63, z: 0.91 }, true)!;
  const end = path.at(-1)!;
  expect(path.some((p) => p.z === stairs.z && p.x > stairs.top)).toBe(true);
  expect(roomAt(end, rise)).toBe('study');
  expect(isWalkable(upperPlan, end.x, end.z)).toBe(true);
  const back = agentWalkPath(end, rise, rooms.bridge, false)!;
  expect(back.at(-1)).toEqual({ x: 1.38, z: -8.55 });
});

it('never redirects water, the atrium, stairs or an obstacle without nearby space', () => {
  for (const [x, z, upstairs] of [
    [0.54, -8.55, false],
    [0.22, 1.44, true],
    [6.63, -1.15, true],
    [9.7, 4.89, true],
  ] as const) {
    expect(agentWalkPath(rooms.lounge, 0, { x, z }, upstairs)).toBeUndefined();
  }
});
