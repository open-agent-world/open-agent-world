import {
  VRMSpringBoneCollider,
  VRMSpringBoneColliderShapeSphere,
  VRMSpringBoneJoint,
  VRMSpringBoneManager,
} from '@pixiv/three-vrm';
import { Bone, Group, Object3D } from 'three';
import { expect, it } from 'vitest';

import { cacheSpringSchedule } from './springSchedule';

function rig(optimize: boolean) {
  const manager = new VRMSpringBoneManager();
  const root = new Group();
  const chain = Array.from({ length: 8 }, () => new Bone());
  let parent: Object3D = root;
  for (const bone of chain) {
    bone.position.set(0.025, -0.1, 0);
    parent.add(bone);
    parent = bone;
  }
  const sphere = new VRMSpringBoneCollider(new VRMSpringBoneColliderShapeSphere({ radius: 0.095 }));
  sphere.position.set(0.04, -0.48, 0.09);
  root.add(sphere);
  const far = new VRMSpringBoneCollider(new VRMSpringBoneColliderShapeSphere({ radius: 0.047 }));
  root.add(far);
  const groups = [{ colliders: [sphere] }, { colliders: [far] }];
  // Load out of order, including gaps between spring joints.
  for (const i of [5, 3, 6, 1])
    manager.addJoint(new VRMSpringBoneJoint(chain[i], chain[i + 1], { hitRadius: 0.01 }, groups));
  manager.setInitState();
  if (optimize) cacheSpringSchedule(manager);
  return (step: number) => {
    if (step === 8) new Group().add(root);
    if (step === 25) manager.reset();
    far.position.set(1.1 * Math.cos(step * 0.2), -0.61, 0);
    root.position.x = Math.sin(step * 0.16) * 0.14;
    root.rotation.z = 0.15 * Math.sin(step * 0.04);
    manager.update(1 / (step % 2 ? 60 : 45));
    for (const joint of manager.joints) expect(joint.colliderGroups).toBe(groups);
    return chain.flatMap((bone) => [...bone.quaternion.toArray(), ...bone.matrixWorld.elements]);
  };
}

it('keeps spring rotations and sparse-chain matrices identical with collisions and reparenting', () => {
  const reference = rig(false);
  const cached = rig(true);
  for (let i = 0; i < 60; i++) expect(cached(i)).toEqual(reference(i));
});
