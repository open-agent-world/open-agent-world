import type { VRM } from '@pixiv/three-vrm';
import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { cupRest } from '../environment/homePlan';
import { FurniturePose, reach, teaCycle } from './furniturePose';

function arm() {
  const base = new Object3D(),
    upper = new Object3D(),
    lower = new Object3D(),
    hand = new Object3D();
  base.add(upper);
  upper.add(lower);
  lower.add(hand);
  lower.position.x = 0.23;
  hand.position.x = 0.21;
  return { base, upper, lower, hand };
}
describe('furniture poses', () => {
  it('reaches a world target from a rotated parent and clamps unreachable wrists', () => {
    const { base, upper, lower, hand } = arm();
    base.rotation.y = 1.23;
    base.position.set(0.1, 1, -0.2);
    const goal = new Vector3(0.2, 0.86, -0.55);
    const pole = new Vector3(0.5, -1, 0.2);
    reach(upper, lower, hand, goal, pole);
    expect(hand.getWorldPosition(new Vector3()).distanceTo(goal)).toBeLessThan(1e-5);
    reach(upper, lower, hand, new Vector3(5, 2, 3), pole);
    expect(hand.getWorldPosition(new Vector3()).distanceTo(base.position)).toBeCloseTo(0.439);
  });
  it('lifts only after grasping and resets both joints and prop on release', () => {
    const { base, upper, lower, hand } = arm();
    base.position.set(-0.68, 0.86, 3.27);
    const head = new Object3D();
    head.position.set(-0.79, 1, 3.26);
    const bones: Record<string, Object3D> = {
      rightUpperArm: upper,
      rightLowerArm: lower,
      rightHand: hand,
      head,
    };
    const pose = new FurniturePose({
      humanoid: { getNormalizedBoneNode: (key: string) => bones[key] },
    } as unknown as VRM);
    const rest = new Vector3().copy(cupRest);
    pose.activity = 'tea';
    pose.look(1);
    pose.apply();
    expect(pose.cup.distanceTo(rest)).toBe(0);
    pose.restore();
    pose.look(2.6);
    pose.apply();
    expect(pose.cup.y).toBeGreaterThan(0.9);
    expect(pose.tilt).toBeCloseTo(0.5);
    pose.restore();
    for (const b of [upper, lower, hand]) expect(b.quaternion.w).toBe(1);
    pose.release = 1;
    pose.apply();
    expect(pose.cup.distanceTo(rest)).toBe(0);
    expect(pose.tilt).toBe(0);
    expect(teaCycle(9.6)).toEqual(teaCycle(0));
  });
});
