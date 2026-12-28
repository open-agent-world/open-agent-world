import * as T from 'three';
import { expect, it } from 'vitest';

import { buildCourtyard } from './courtyard';
import { bench, bridge, pond, rooms } from './housePlan';
import { createSurfaceMaps } from './surfaceMaps';

it('keeps the garden walk, water bed and pavilion seat aligned with navigation', () => {
  const root = new T.Group();
  const textures = createSurfaceMaps();
  buildCourtyard(root, undefined, textures);
  root.updateMatrixWorld(true);
  const stone = root.getObjectByName('courtyard-granite') as T.Mesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >;
  expect(stone.material.map).toBe(textures('granite').map);
  expect(stone.material.normalMap).toBe(textures('granite').normalMap);
  const ray = new T.Raycaster();
  const surface = ({ x, z }: { x: number; z: number }) => {
    ray.set(new T.Vector3(x, 1.7, z), new T.Vector3(0, -1, 0));
    return ray.intersectObject(root)[0].point.y;
  };
  for (const point of [rooms.maple, rooms.pond, rooms.bridge, rooms.pavilion]) {
    expect(surface(point)).toBeCloseTo(0, 3);
  }
  expect(surface(bench)).toBeCloseTo(bench.y, 3);
  expect(surface(pond)).toBeLessThan(-0.115);

  // No railings, tables or large stones should cut across the approach to the seat.
  for (const dx of [-0.25, 0, 0.25]) {
    ray.set(new T.Vector3(bridge.x + dx, 0.15, -4.15), new T.Vector3(0, 0, -1));
    expect(ray.intersectObject(root)[0].point.z).toBeLessThan(rooms.pavilion.z);
  }
});
