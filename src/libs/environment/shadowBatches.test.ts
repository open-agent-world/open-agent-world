import * as T from 'three';
import { expect, it, vi } from 'vitest';

import { batchVillaShadows } from './shadowBatches';

it('batches only depth, keeps winding and restores source geometry on cancellation', () => {
  const scene = new T.Scene();
  const room = new T.Group();
  scene.add(room);
  const light = new T.DirectionalLight();
  const camera = new T.Camera();
  const meshes = [0, 1, 2, 3].map((x) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(1, 1).translate(x, 0, 0),
      new T.MeshStandardMaterial({ side: x === 2 ? T.DoubleSide : T.FrontSide }),
    );
    mesh.castShadow = true;
    mesh.userData.fixedCaster = x !== 3;
    room.add(mesh);
    return mesh;
  });
  const observed: number[] = [];
  const draw = vi.fn(() => {
    observed.push(room.children.filter((o) => o.castShadow && o.visible).length);
  });
  const map = { render: draw } as unknown as T.WebGLRenderer['shadowMap'];
  const release = batchVillaShadows(room, map);
  const proxy = room.getObjectByName('depth-only') as T.Mesh;
  expect(proxy.geometry.attributes.position.count).toBe(12);
  expect(proxy.visible).toBe(false);
  map.render([light], scene, camera);
  expect(observed).toEqual([3]);
  meshes[1].visible = false;
  draw.mockImplementationOnce(() => {
    expect(meshes[0].castShadow).toBe(true);
    expect(proxy.visible).toBe(false);
  });
  map.render([light], scene, camera);
  meshes[1].visible = true;
  draw.mockImplementationOnce(() => {
    expect(meshes[0].castShadow).toBe(false);
    expect(meshes[2].castShadow).toBe(true);
    expect(meshes[3].castShadow).toBe(true);
    throw new Error('interrupted');
  });
  expect(() => map.render([light], scene, camera)).toThrow('interrupted');
  expect(proxy.visible).toBe(false);
  expect(meshes.every((o) => o.castShadow)).toBe(true);
  release();
  expect(map.render).toBe(draw);
  expect(room.children).toEqual(meshes);
});
