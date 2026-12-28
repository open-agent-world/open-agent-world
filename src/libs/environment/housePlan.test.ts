import { expect, it } from 'vitest';

import { homePlan, upperPlan } from './homePlan';
import {
  doors,
  floorHeight,
  hasFloor,
  housePath,
  inStairwell,
  mirrorSpot,
  rise,
  roomAt,
  rooms,
  routeDoors,
  stairs,
} from './housePlan';
import { isWalkable } from './index';

it('links all rooms on both levels via real openings and the same flight', () => {
  for (const [id, a] of Object.entries(rooms)) {
    expect(roomAt(a, a.level * rise)).toBe(id);
    expect(isWalkable(a.level ? upperPlan : homePlan, a.x, a.z), id).toBe(true);
    for (const [name, b] of Object.entries(rooms)) {
      const path = housePath(homePlan, upperPlan, a, a.level * rise, b, !!b.level);
      expect(path?.length, id + ' → ' + name).toBeTruthy();
      let height = a.level * rise;
      let last = a as { x: number; z: number };
      for (const p of path!) {
        const distance = Math.hypot(p.x - last.x, p.z - last.z);
        if (distance > 1) {
          expect(p.z).toBe(stairs.z);
          expect(last.z).toBe(stairs.z);
        }
        for (let n = 0; n <= 50; n++) {
          height = floorHeight(
            { x: last.x + ((p.x - last.x) * n) / 50, z: last.z + ((p.z - last.z) * n) / 50 },
            height,
          );
        }
        last = p;
      }
      expect(height).toBe(b.level * rise);
      expect(last).toMatchObject({ x: b.x, z: b.z });
    }
  }
});
it('can resume towards either floor after cancelling mid-flight', () => {
  for (const x of [4.7, 5.1, 6.91, 8.46, 9.1]) {
    const p = { x, z: stairs.z };
    for (const to of [rooms.bath, rooms.garden]) {
      const path = housePath(
        homePlan,
        upperPlan,
        p,
        floorHeight(p, x > 7 ? rise : 0),
        to,
        !!to.level,
      );
      expect(path?.length, 'from ' + x + ' to ' + to.name).toBeTruthy();
    }
  }
});
it('allows every walkable cell to be reached without cutting a diagonal corner', () => {
  for (const { grid } of [homePlan, upperPlan]) {
    const cells = new Set<number>();
    grid.map.forEach((line, r) => {
      for (let c = 0; c < line.length; c++) if (line[c] === '0') cells.add(r * grid.cols + c);
    });
    const queue: number[] = [cells.values().next().value!];
    for (const key of queue) {
      if (!cells.delete(key)) continue;
      for (const step of [-1, 1, -grid.cols, grid.cols]) {
        if (cells.has(key + step)) queue.push(key + step);
      }
    }
    const unlinked = Array.from(cells)
      .slice(0, 10)
      .map((key) => [
        grid.origin[0] + ((key % grid.cols) + 0.5) * grid.cell,
        grid.origin[1] + (Math.floor(key / grid.cols) + 0.5) * grid.cell,
      ]);
    expect(unlinked).toEqual([]);
  }
});
it('keeps the wall solid outside the door frame', () => {
  for (const d of doors) {
    const plan = rooms[d.from].level ? upperPlan : homePlan;
    const front = d.id === 'terrace' || d.id === 'engawa';
    expect(isWalkable(plan, d.x, d.z)).toBe(true);
    expect(isWalkable(plan, d.x - (front ? 1 : 0), d.z + (front ? 0 : 1))).toBe(false);
  }
});

it('opens just the doors on the selected route, including after a floor change', () => {
  const from = rooms.kitchen;
  const to = rooms.bath;
  const up = housePath(homePlan, upperPlan, from, 0, to, true)!;
  expect([...routeDoors(up, from, 0)]).toEqual(['pantry', 'foyer', 'library', 'suite']);
  const down = housePath(homePlan, upperPlan, to, rise, rooms.garden, false)!;
  expect([...routeDoors(down, to, rise)]).toEqual(['suite', 'library', 'foyer', 'terrace']);
});

it('crosses the pond on the bridge and only passes through the sliding glass door', () => {
  const path = housePath(homePlan, upperPlan, rooms.lounge, 0, rooms.pavilion, false)!;
  expect([...routeDoors(path, rooms.lounge, 0)]).toEqual(['engawa']);
  expect(path.some((p) => roomAt(p, 0) === 'bridge')).toBe(true);
  expect(path.every((p) => hasFloor(p, false))).toBe(true);
  for (const [x, z] of [
    [0, -8.55],
    [-1, -5.55],
    [2.32, -8.6],
  ]) {
    expect(hasFloor({ x, z }, false)).toBe(false);
    expect(isWalkable(homePlan, x, z)).toBe(false);
  }
  for (const [x, z] of [
    [-5.6, -5.15],
    [-2.05, -5.5],
    [1.38, -15.25],
    [5, -10.3],
  ]) {
    expect(isWalkable(homePlan, x, z)).toBe(false);
  }
  const eastBank = { x: 7, z: -6 };
  expect(inStairwell(eastBank)).toBe(false);
  expect(floorHeight(eastBank, 0)).toBe(0);
  expect(housePath(homePlan, upperPlan, eastBank, 0, rooms.maple, false)?.length).toBeTruthy();
});

it('uses the west gallery to reach the balcony and keeps the atrium open below', () => {
  const path = housePath(homePlan, upperPlan, mirrorSpot, rise, rooms.balcony, true)!;
  expect(path.length).toBeGreaterThan(0);
  expect(path.every((p) => hasFloor(p, true))).toBe(true);
  const gallery = path.filter((p) => p.z >= -2.15 && p.z < 1.45);
  expect(gallery.every((p) => p.x >= -3.4 && p.x <= -2.45)).toBe(true);
  expect(routeDoors(path, mirrorSpot, rise).size).toBe(0);
  expect(hasFloor({ x: 0, z: 0 }, true)).toBe(false);
  expect(isWalkable(upperPlan, 0, 0)).toBe(false);
  expect(isWalkable(upperPlan, mirrorSpot.x, mirrorSpot.z)).toBe(true);
  for (const x of [-3.4, 3.4]) {
    expect(isWalkable(upperPlan, x, 0.5)).toBe(false);
    expect(isWalkable(upperPlan, x, 4.1)).toBe(true);
  }
});
