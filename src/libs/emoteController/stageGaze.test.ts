import { VRM, type VRMHumanBones, VRMHumanoid } from '@pixiv/three-vrm';
import { AnimationClip, Group, Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { bindToVRM } from '@/libs/VMDAnimation/vmd2vrmanim.binding';
import { VRMLookAtSmoother } from '@/libs/VRMLookAtSmootherLoaderPlugin/VRMLookAtSmoother';

import { AutoLookAt } from './autoLookAt';
import { MotionController } from './motionController';

afterEach(() => {
  vi.unstubAllGlobals();
});

function rig(version: '0' | '1' = '1', eyes = true) {
  const scene = new Group();
  const camera = new Object3D();
  camera.position.set(0, 1.5, 2);
  const neck = new Object3D();
  const head = new Object3D();
  neck.position.y = 1.4;
  head.position.y = 0.1;
  neck.add(head);
  scene.add(neck);
  scene.updateMatrixWorld();
  const humanoid = new VRMHumanoid({ head: { node: head }, neck: { node: neck } } as VRMHumanBones);
  scene.add(humanoid.normalizedHumanBonesRoot);
  const applied = { yaw: 0 };
  const lookAt = new VRMLookAtSmoother(humanoid, {
    applyYawPitch: (yaw) => {
      applied.yaw = yaw;
    },
    lookAt: () => {},
  });
  if (version === '0') {
    scene.rotation.y = Math.PI;
    lookAt.faceFront.z = -1;
  }
  new Group().add(scene);
  const vrm = new VRM({
    scene,
    humanoid,
    lookAt: eyes ? lookAt : undefined,
    meta: { metaVersion: version } as VRM['meta'],
  });
  new AutoLookAt(vrm, camera);
  const motion = new MotionController(vrm, camera);
  motion.playClip(new AnimationClip('idle', 2, []));
  const advance = (seconds: number, fps = 60) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) motion.update(1 / fps);
  };
  return {
    motion,
    camera,
    vrm,
    advance,
    applied,
    lookAt,
    head: humanoid.getNormalizedBoneNode('head')!,
    neck: humanoid.getNormalizedBoneNode('neck')!,
  };
}

describe('conversation gaze', () => {
  it('prefers eye contact to furniture and thinking glances until released', () => {
    const { motion, camera, advance, lookAt } = rig();
    camera.position.x = 1;
    motion.furniture.activity = 'tv';
    motion.gaze.setAttention('thinking');
    motion.gaze.focusUser = true;
    advance(1);
    expect(motion.gaze.debug.yaw).toBeGreaterThan(0.39);
    expect(lookAt.target!.position.length()).toBeLessThan(0.001);
    motion.gaze.focusUser = false;
    advance(1);
    expect(Math.abs(motion.gaze.debug.yaw)).toBeLessThan(0.16);
    expect(lookAt.target!.position.length()).toBeGreaterThan(1);
  });
  it('tracks the camera when involuntary saccades are disabled', () => {
    const { camera, lookAt, applied, advance } = rig();
    lookAt.enableSaccade = false;
    camera.position.x = 0.4;
    advance(0.1);
    expect(Math.abs(applied.yaw)).toBeGreaterThan(5);
  });

  it('glances away at rest and returns eyes to the listener before the head', () => {
    const { motion, lookAt, advance, head } = rig();
    motion.gaze.setAttention('idle');
    let excursion = 0;
    for (let i = 0; i < 70; i++) {
      advance(0.1);
      excursion = Math.max(excursion, lookAt.target!.position.length());
    }
    expect(excursion).toBeGreaterThan(0.12);
    motion.gaze.setAttention('thinking');
    advance(0.6);
    const offset = lookAt.target!.position.length();
    const yaw = Math.abs(head.rotation.y);
    expect(offset).toBeGreaterThan(0.12);
    expect(yaw).toBeGreaterThan(0.01);
    motion.gaze.setAttention('listening');
    advance(0.1);
    expect(lookAt.target!.position.length()).toBeLessThan(offset * 0.3);
    expect(Math.abs(head.rotation.y)).toBeGreaterThan(yaw * 0.5);
  });

  it.each(['0', '1'] as const)(
    'turns VRM %s gently toward an off-axis listener without eye bones or drift',
    (version) => {
      const { motion, camera, head, neck, advance } = rig(version, false);
      camera.position.x = 1;
      motion.gaze.setAttention('speaking');
      advance(5);
      expect(head.rotation.y).toBeGreaterThan(0.015);
      expect(head.rotation.y + neck.rotation.y).toBeLessThan(0.21);
      expect(camera.children).toHaveLength(0);
    },
  );

  it('gives up camera offsets and bone rotation while walking, performing or posing', () => {
    const { motion, head, neck, advance, lookAt, vrm } = rig();
    motion.gaze.setAttention('thinking');
    advance(0.5);
    motion.suppressReturnToIdle = true;
    advance(0.1);
    expect(head.rotation.y).toBeCloseTo(0, 5);
    expect(neck.rotation.y).toBeCloseTo(0, 5);
    expect(lookAt.target!.position.length()).toBe(0);
    motion.suppressReturnToIdle = false;
    motion.playClip(bindToVRM({ duration: 2, timelines: [] }, vrm));
    advance(0.5);
    expect(head.rotation.y).toBeCloseTo(0, 5);
    motion.playClip(new AnimationClip('idle', 2, []));
    advance(0.5);
    expect(Math.abs(head.rotation.y)).toBeGreaterThan(0.01);
    motion.stopMotion();
    head.rotation.y = 0.18;
    neck.rotation.y = 0.09;
    advance(0.5);
    expect(head.rotation.y).toBeCloseTo(0.18, 5);
    expect(neck.rotation.y).toBeCloseTo(0.09, 4);
  });

  it('keeps timing stable across frame rates', () => {
    const sample = (fps: number) => {
      const { motion, head, advance } = rig();
      motion.gaze.setAttention('thinking');
      advance(0.5, fps);
      return head.rotation.y;
    };
    expect(sample(20)).toBeCloseTo(sample(100), 4);
  });

  it('skips autonomous motion when reduced motion is selected', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { camera, motion, head, advance, lookAt } = rig();
    camera.position.x = 1;
    motion.gaze.setAttention('thinking');
    advance(0.6);
    expect(head.rotation.y).toBe(0);
    expect(lookAt.target!.position.length()).toBe(0);
    expect(lookAt.enableSaccade).toBe(false);
  });
});
