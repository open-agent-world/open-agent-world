import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { Line3, Quaternion, Vector3 } from 'three';

import { TouchAreaEnum } from '@/types/touch';

// Keep the seven existing settings groups. Each can have more precise physical contacts.
export const areaByPart = {
  crown: TouchAreaEnum.Head,
  cheek: TouchAreaEnum.Head,
  shoulder: TouchAreaEnum.Arm,
  arm: TouchAreaEnum.Arm,
  hand: TouchAreaEnum.Arm,
  chest: TouchAreaEnum.Chest,
  belly: TouchAreaEnum.Belly,
  waist: TouchAreaEnum.Buttocks,
  leg: TouchAreaEnum.Leg,
  foot: TouchAreaEnum.Foot,
} as const;
export type TouchPart = keyof typeof areaByPart;
export interface BodyContact {
  part: TouchPart;
  side: 'left' | 'right';
  /** Position relative to the canvas in fractions, absent for a menu preview. */
  screen?: { x: number; y: number };
}
export interface TouchFeedback extends BodyContact {
  text: string;
}

/** Classify the visible hit against segments of the current posed skeleton.
 * The wrist, elbow, moving knees, etc. can project over the trunk when seated. */
export function locateContact(vrm: VRM, point: Vector3, headBox = false): BodyContact | undefined {
  const bone = (name: VRMHumanBoneName) =>
    vrm.humanoid.getNormalizedBoneNode(name)?.getWorldPosition(new Vector3());
  const head = vrm.humanoid.getNormalizedBoneNode('head');
  const hips = bone('hips');
  if (!head || !hips) return;
  const pivot = head.getWorldPosition(new Vector3());
  const scale = Math.max(0.1, pivot.distanceTo(hips) / 0.5);
  const sign = vrm.meta?.metaVersion === '0' ? -1 : 1;
  const local = point
    .clone()
    .sub(pivot)
    .applyQuaternion(head.getWorldQuaternion(new Quaternion()).invert());
  const side = local.x * sign >= 0 ? 'left' : 'right';
  const eye = bone('leftEye') ?? bone('rightEye');
  const eyeHeight = eye
    ? eye.sub(pivot).applyQuaternion(head.getWorldQuaternion(new Quaternion()).invert()).y
    : 0;
  const brow = Math.max(0.065 * scale, eyeHeight + 0.026 * scale);
  const face = local.y < brow && local.z * sign > 0.012 * scale;
  const headPart = face ? 'cheek' : 'crown';
  if (headBox) return { part: headPart, side };

  const left = bone('leftUpperArm') ?? bone('leftUpperLeg');
  const right = bone('rightUpperArm') ?? bone('rightUpperLeg');
  const trunkSide =
    left && right && point.distanceToSquared(left) < point.distanceToSquared(right)
      ? 'left'
      : 'right';
  let selected: BodyContact | undefined;
  let best = Infinity;
  const nearest = new Vector3();
  function segment(
    part: TouchPart,
    a: Vector3 | undefined,
    b: Vector3 | undefined,
    radius: number,
    limb: BodyContact['side'] = trunkSide,
  ) {
    if (!a) return;
    if (b && b.distanceToSquared(a) > 1e-10)
      new Line3(a, b).closestPointToPoint(point, true, nearest);
    else nearest.copy(a);
    const score = point.distanceTo(nearest) / radius;
    if (score < best) {
      best = score;
      selected = { part, side: limb };
    }
  }
  const axis = (height: number) => hips.clone().lerp(pivot, height);
  segment(
    headPart,
    pivot,
    pivot
      .clone()
      .add(
        new Vector3(0, 0.145 * scale, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion())),
      ),
    0.133,
    side,
  );
  segment('chest', axis(0.43), bone('neck') ?? axis(0.85), 0.132);
  segment('belly', axis(0.12), axis(0.39), 0.122);
  segment('waist', axis(-0.085), axis(0.065), 0.136);
  for (const limb of ['left', 'right'] as const) {
    const upper = bone(`${limb}UpperArm`),
      elbow = bone(`${limb}LowerArm`),
      wrist = bone(`${limb}Hand`);
    const hip = bone(`${limb}UpperLeg`),
      knee = bone(`${limb}LowerLeg`),
      ankle = bone(`${limb}Foot`);
    const palm =
      bone(`${limb}MiddleDistal`) ??
      bone(`${limb}IndexDistal`) ??
      (elbow && wrist ? elbow.clone().lerp(wrist, 1.46) : wrist);
    segment(
      'shoulder',
      upper,
      upper && elbow ? upper.clone().lerp(elbow, 0.17) : upper,
      0.095,
      limb,
    );
    segment('arm', upper && elbow ? upper.clone().lerp(elbow, 0.21) : upper, elbow, 0.074, limb);
    segment('arm', elbow, elbow && wrist ? elbow.clone().lerp(wrist, 0.83) : wrist, 0.065, limb);
    segment('hand', wrist, palm, 0.074, limb);
    segment('leg', hip && knee ? hip.clone().lerp(knee, 0.14) : hip, knee, 0.091, limb);
    segment('leg', knee, knee && ankle ? knee.clone().lerp(ankle, 0.87) : ankle, 0.066, limb);
    segment('foot', ankle, bone(`${limb}Toes`), 0.083, limb);
  }
  return selected;
}
