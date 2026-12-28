import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';

import { cupRest, homePlan, studyOffset, upperPlan } from '../environment/homePlan';
import { furnitureOrbit } from './orbit';

it.each([390 / 844, 678 / 610, 1280 / 720])(
  'keeps the seated partner and the props in frame at aspect %f',
  (aspect) => {
    const props = {
      tv: [
        [-0.86, 1.52, 4.66],
        [1.1, 1.52, 4.66],
      ],
      computer: [
        [0.75 + studyOffset.x, 1.11, -1.07 + studyOffset.z],
        [1.36 + studyOffset.x, 1.11, -1.07 + studyOffset.z],
        [1.32 + studyOffset.x, 0.81, -0.76 + studyOffset.z],
      ],
      tea: [
        [cupRest.x, cupRest.y, cupRest.z],
        [-0.83, 0.55, 2.6],
      ],
    };
    for (const id of ['computer', 'tea', 'tv'] as const) {
      const { offset, target, fov } = furnitureOrbit(id, aspect);
      const plan = id === 'computer' ? upperPlan : homePlan;
      const [x, z] = plan.seats.find((s) => s.id === id)!.center;
      const cam = new PerspectiveCamera(fov, aspect, 0.1, 200);
      const focus = target.clone().add(new Vector3(x, 0, z));
      cam.position.setFromSpherical(offset).add(focus);
      cam.lookAt(focus);
      cam.updateMatrixWorld();
      for (const [px, py, pz] of [[x, 1.12, z], ...props[id]]) {
        const projected = new Vector3(px, py, pz).project(cam);
        expect(Math.abs(projected.x), id + ' horizontal').toBeLessThan(0.98);
        expect(Math.abs(projected.y), id + ' vertical').toBeLessThan(0.8);
        expect(projected.z).toBeLessThan(1);
      }
    }
  },
);
