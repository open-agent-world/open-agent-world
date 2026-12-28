import { describe, expect, it } from 'vitest';

import { furnitureAt, homePlan, studyOffset, upperPlan } from './homePlan';
import { housePath, rise } from './housePlan';
import { findPath, isWalkable } from './index';

describe('home floor plan', () => {
  it('connects the center, the window and the approach to the sofa', () => {
    const [x, z] = homePlan.seats[0].approach!;
    expect(findPath(homePlan, 0, 0, x, z)?.length).toBeGreaterThan(0);
    expect(findPath(homePlan, x, z, -1.59, -0.52)?.length).toBeGreaterThan(0);
    expect(findPath(homePlan, -1.59, -0.52, 0, 0)?.length).toBeGreaterThan(0);
  });
  it('reaches every seat from every other seat via walkable approaches', () => {
    const seats = [...homePlan.seats, ...upperPlan.seats];
    expect(seats.map((s) => s.id).sort()).toEqual(['bench', 'computer', 'sofa', 'tea', 'tv']);
    for (const seat of seats) {
      const [x, z] = seat.approach!;
      const upstairs = upperPlan.seats.includes(seat);
      expect(isWalkable(upstairs ? upperPlan : homePlan, ...seat.center), seat.id).toBe(false);
      expect(isWalkable(upstairs ? upperPlan : homePlan, x, z), seat.id).toBe(true);
      for (const other of seats) {
        const [gx, gz] = other.approach!;
        const path = housePath(
          homePlan,
          upperPlan,
          { x, z },
          upstairs ? rise : 0,
          { x: gx, z: gz },
          upperPlan.seats.includes(other),
        );
        expect(path?.length, seat.id + ' → ' + other.id).toBeGreaterThan(0);
        expect(path![path!.length - 1]).toEqual({ x: gx, z: gz });
      }
    }
    expect(isWalkable(homePlan, -1.06, 2.55)).toBe(false);
  });
  it('distinguishes vertical screens and the tea service from the ground beneath them', () => {
    const screen = { x: 1.06 + studyOffset.x, y: 1.11, z: -1.07 + studyOffset.z };
    expect(furnitureAt(screen, true)).toBe('computer');
    expect(furnitureAt(screen)).toBeUndefined();
    expect(furnitureAt({ x: 1.06, y: 1.11, z: -1.07 })).toBeUndefined();
    expect(furnitureAt({ x: 0.1, y: 1.5, z: 4.66 })).toBe('tv');
    expect(furnitureAt({ x: -1.2, y: 0.45, z: -1.12 })).toBe('tv');
    expect(furnitureAt({ x: -0.8, y: 0.49, z: 2.56 })).toBe('tea');
    expect(furnitureAt({ x: -0.8, y: 0.49, z: 2.56 }, true)).toBeUndefined();
    expect(furnitureAt({ x: -0.8, y: 0, z: 2.56 })).toBeUndefined();
  });
  it('clears the route to the veranda and moves desk collisions upstairs', () => {
    for (const [x, z] of [
      [1.7, -0.4],
      [1.13, -0.45],
      [0.64, -0.6],
      [1.07, -0.21],
      [1.39, -0.54],
    ]) {
      expect(isWalkable(homePlan, x, z)).toBe(true);
      expect(isWalkable(upperPlan, x + studyOffset.x, z + studyOffset.z)).toBe(false);
    }
    expect(isWalkable(homePlan, -1.18, -0.9)).toBe(false);
    expect(isWalkable(homePlan, 4, 2)).toBe(false);
  });
});
