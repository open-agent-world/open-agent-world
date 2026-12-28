import type { VRMHumanoid } from '@pixiv/three-vrm';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { expect, it } from 'vitest';

import { CharacterFraming } from './characterFraming';

it.each([16 / 9, 390 / 844])(
  'zooms out continuously while keeping the head visible at aspect %f',
  (aspect) => {
    const camera = new PerspectiveCamera(43, aspect);
    const controls = { target: new Vector3() } as OrbitControls;
    const shot = new CharacterFraming();
    const rig = { getNormalizedBoneNode: () => null } as unknown as VRMHumanoid;
    const root = new Vector3();
    let previous = Infinity;
    for (let i = 0; i <= 100; i++) {
      shot.shot = i;
      shot.update(camera, controls, root, rig, 1.44, false, undefined, false, true, 1 / 60);
      const top = new Vector3(0, 1.705, 0).project(camera).y;
      const bottom = root.clone().project(camera).y;
      expect(top).toBeLessThan(1);
      expect(top - bottom).toBeLessThan(previous);
      previous = top - bottom;
      if (i === 100) expect(bottom).toBeGreaterThan(-0.85);
    }
  },
);

it.each([16 / 9, 390 / 844])('keeps the waist and head in frame at aspect %f', (aspect) => {
  const camera = new PerspectiveCamera(43, aspect);
  const controls = { target: new Vector3() } as OrbitControls;
  const shot = new CharacterFraming();
  const head = new Object3D();
  const hips = new Object3D();
  const rig = {
    getNormalizedBoneNode: (key: string) => (key === 'head' ? head : hips),
  } as VRMHumanoid;
  for (const y of [1.44, 1.08, 1.82]) {
    head.position.y = y;
    hips.position.y = y - 0.51;
    shot.update(
      camera,
      controls,
      new Vector3(),
      rig,
      1.44,
      y < 1.44,
      undefined,
      y > 1.44,
      true,
      1 / 60,
    );
    const project = (offset: number) => new Vector3(0, y + offset, 0).project(camera).y;
    expect(project(0.265)).toBeGreaterThan(0.6);
    expect(project(0.265)).toBeLessThan(0.85);
    expect(project(-0.49)).toBeGreaterThan(-0.9);
    expect(project(-0.49)).toBeLessThan(-0.6);
    expect(project(-0.7)).toBeLessThan(-1);
  }
});
