import type { VRM } from '@pixiv/three-vrm';
import { Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { StageTouch } from '@/libs/emoteController/stageTouch';
import { TouchAreaEnum } from '@/types/touch';

import { type TouchPart, areaByPart, locateContact } from './bodyTouch';

function rig(version = '1') {
  const scene = new Object3D();
  const sign = version === '0' ? -1 : 1;
  const bones: Record<string, Object3D> = {};
  const add = (name: string, x: number, y: number, z = 0, parent = scene) => {
    const node = new Object3D();
    parent.add(node);
    node.position.set(x * sign, y, z * sign);
    bones[name] = node;
    return node;
  };
  add('hips', 0, 0.9);
  add('spine', 0, 0.96);
  add('neck', 0, 1.3);
  add('head', 0, 1.4);
  add('leftEye', 0.03, 1.46, 0.08);
  for (const side of ['left', 'right']) {
    const s = side === 'left' ? 1 : -1;
    const arm = add(side + 'UpperArm', s * 0.13, 1.27);
    const forearm = add(side + 'LowerArm', s * 0.24, 0, 0, arm);
    add(side + 'Hand', s * 0.22, 0, 0, forearm);
    arm.rotation.z = -s * sign * 1.36;
    add(side + 'UpperLeg', s * 0.07, 0.88);
    add(side + 'LowerLeg', s * 0.07, 0.5);
    add(side + 'Foot', s * 0.07, 0.08);
    add(side + 'Toes', s * 0.07, 0.04, 0.12);
  }
  scene.rotation.y = 0.57 + (sign < 0 ? Math.PI : 0);
  scene.position.set(2, 3, -1);
  scene.scale.setScalar(0.8);
  const weights: Record<string, number> = { blink: 0.1, blinkLeft: 0, blinkRight: 0 };
  const vrm = {
    scene,
    meta: { metaVersion: version },
    humanoid: { getNormalizedBoneNode: (name: string) => bones[name] ?? null },
    expressionManager: {
      expressionMap: { blink: {}, blinkLeft: {}, blinkRight: {} },
      getValue: (key: string) => weights[key],
      setValue: (key: string, value: number) => {
        weights[key] = value;
      },
    },
  } as unknown as VRM;
  const locate = (x: number, y: number, z: number) =>
    locateContact(vrm, scene.localToWorld(new Vector3(x * sign, y, z * sign)));
  return { bones, vrm, weights, locate, sign };
}

describe.each(['0', '1'])('VRM %s body contact', (version) => {
  it('separates hair, face and limbs after turning and scaling the avatar', () => {
    const { locate } = rig(version);
    expect(locate(-0.03, 1.53, 0.07)).toEqual({ part: 'crown', side: 'right' });
    expect(locate(0.04, 1.44, 0.1)).toEqual({ part: 'cheek', side: 'left' });
    expect(locate(0.04, 1.44, -0.1)?.part).toBe('crown');
    expect(locate(-0.14, 1.26, 0.03)).toEqual({ part: 'shoulder', side: 'right' });
    expect(locate(0.19, 1.01, 0.03)?.part).toBe('arm');
    expect(locate(-0.24, 0.8, 0.02)?.part).toBe('hand');
    expect(locate(0, 1.2, 0.1)?.part).toBe('chest');
    expect(locate(0, 1.04, 0.11)?.part).toBe('belly');
    expect(locate(0, 0.9, 0.1)?.part).toBe('waist');
    expect(locate(-0.07, 0.49, 0.04)?.part).toBe('leg');
    expect(locate(0.07, 0.04, 0.11)).toEqual({ part: 'foot', side: 'left' });
  });
  it('uses the posed palm, including a hand in front of the torso', () => {
    const { vrm, bones, locate, sign } = rig(version);
    const palm = bones.rightHand;
    vrm.scene.add(palm);
    palm.position.set(0.02 * sign, 1.04, 0.15 * sign);
    expect(locate(0.02, 1.04, 0.16)).toEqual({ part: 'hand', side: 'right' });
    expect(areaByPart.hand).toBe(TouchAreaEnum.Arm);
    expect(areaByPart.cheek).toBe(TouchAreaEnum.Head);
  });
  it.each(['left', 'right'] as const)(
    'raises only the %s hand and faces its palm forward',
    (side) => {
      const { vrm, bones, sign } = rig(version);
      const touch = new StageTouch(vrm);
      const other = side === 'left' ? 'rightUpperArm' : 'leftUpperArm';
      const base = bones[other].quaternion.clone();
      touch.begin({ part: 'hand', side });
      touch.update(0.5, false, false);
      const hand = bones[side + 'Hand'];
      const wrist = vrm.scene.worldToLocal(hand.getWorldPosition(new Vector3()));
      expect(wrist.y).toBeGreaterThan(1.27);
      expect(Math.abs(wrist.x)).toBeLessThan(0.17);
      const orientation = vrm.scene
        .getWorldQuaternion(new Quaternion())
        .invert()
        .multiply(hand.getWorldQuaternion(new Quaternion()));
      expect(new Vector3(0, -1, 0).applyQuaternion(orientation).z * sign).toBeGreaterThan(0.97);
      expect(bones[other].quaternion.equals(base)).toBe(true);
      touch.cancel();
      expect(hand.quaternion.equals(new Quaternion())).toBe(true);
    },
  );
});

describe('touch overlays', () => {
  it('taps the chosen foot twice without shifting the hips or the opposite knee', () => {
    const { vrm, bones } = rig();
    const touch = new StageTouch(vrm);
    touch.begin({ part: 'foot', side: 'right' });
    const poseAt = (delta: number) => {
      touch.restore();
      touch.update(delta, false, false);
      expect(bones.hips.rotation.x).toBe(0);
      expect(bones.leftLowerLeg.rotation.x).toBe(0);
      return bones.rightLowerLeg.rotation.x;
    };
    expect(poseAt(0.25)).toBeGreaterThan(0.5);
    expect(poseAt(0.4)).toBeCloseTo(0);
    expect(poseAt(0.25)).toBeGreaterThan(0.4);
    expect(poseAt(0.5)).toBeCloseTo(0);
  });
  it('debounces, varies a repeated reaction, and leaves no offsets after interruption', () => {
    const { vrm, bones } = rig();
    const touch = new StageTouch(vrm);
    const hit = { part: 'arm', side: 'right' } as const;
    const first = touch.begin(hit);
    expect(touch.begin(hit)).toBeUndefined();
    touch.update(0.35, false, false);
    expect(touch.begin(hit)?.text).not.toBe(first?.text);
    touch.cancel();
    const rest = Object.values(bones).map((node) => node.quaternion.clone());
    for (const part of Object.keys(areaByPart) as TouchPart[]) {
      expect(touch.begin({ ...hit, part })).toBeTruthy();
      for (let i = 0; i < 8; i++) {
        touch.restore();
        touch.update(0.05, false, false);
        touch.afterFrame();
        expect(bones.head.quaternion.length()).toBeCloseTo(1);
      }
    }
    touch.restore();
    touch.update(2, false, false);
    expect(touch.active).toBe(false);
    expect(Object.values(bones).map((node) => node.quaternion)).toEqual(rest);
  });
  it('keeps seated legs and occupied hands in their working poses', () => {
    const { vrm, bones } = rig();
    const touch = new StageTouch(vrm);
    const rest = bones.leftUpperArm.quaternion.clone();
    for (const part of ['leg', 'foot', 'arm', 'shoulder', 'hand', 'belly'] as const) {
      touch.begin({ part, side: 'left' });
      touch.update(0.3, true, true);
      expect(bones.leftUpperLeg.rotation.x).toBe(0);
      expect(bones.leftLowerLeg.rotation.x).toBe(0);
      expect(bones.leftUpperArm.quaternion.equals(rest)).toBe(true);
      expect(bones.leftLowerArm.rotation.x).toBe(0);
      expect(bones.head.quaternion.equals(new Quaternion())).toBe(false);
      touch.cancel();
    }
  });
  it('winks on the touched side, falls back to blink and restores the prior weight', () => {
    const { vrm, weights } = rig();
    const touch = new StageTouch(vrm);
    const hit = { part: 'cheek', side: 'right' } as const;
    expect(touch.begin(hit)?.emotion).toBe('neutral');
    touch.update(0.2, false, false);
    expect(weights.blinkRight).toBe(1);
    expect(weights.blinkLeft).toBe(0);
    touch.afterFrame();
    expect(weights.blinkRight).toBe(0);
    touch.cancel();
    delete vrm.expressionManager!.expressionMap.blinkRight;
    touch.begin(hit);
    touch.update(0.2, false, false);
    expect(weights.blink).toBe(1);
    touch.cancel();
    expect(weights.blink).toBe(0.1);
  });
  it('softens gestures for reduced motion and tolerates missing optional joints', () => {
    const { vrm, bones } = rig();
    const strength = (reduced: boolean) => {
      const touch = new StageTouch(vrm);
      touch.begin({ part: 'shoulder', side: 'left' }, reduced);
      touch.update(0.3, false, false);
      const angle = bones.head.quaternion.angleTo(new Quaternion());
      touch.cancel();
      return angle;
    };
    expect(strength(true)).toBeLessThan(strength(false) * 0.4);
  });
});
