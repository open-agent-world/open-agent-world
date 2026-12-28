import {
  VRMExpressionPresetName as BlendShapePresetName,
  VRMHumanBoneName as HumanoidBoneName,
} from '@pixiv/three-vrm-core';
import { CharsetEncoder, Parser, VmdFile } from 'mmd-parser';
import { MathUtils, Quaternion, Vector3 } from 'three';

import type { AnimationData, Timeline, VRMOffsets } from './vmd2vrmanim.binding';
import { bakeDance } from './vrm-ik-handler';

// VMD names use Windows Shift-JIS, including vendor extensions missing from
// mmd-parser's lookup table. Decode complete fields without dropping suffixes.
const vmdText = new TextDecoder('shift_jis');
CharsetEncoder.prototype.s2u = (bytes: Uint8Array) => vmdText.decode(bytes);

const tempV3 = new Vector3();

const enum VMDBoneNames {
  Chest = '上半身2',
  Neck = '首',
  Head = '頭',
  LeftEye = '左目',
  LeftShoulder = '左肩',
  LeftUpperArm = '左腕',
  LeftLowerArm = '左ひじ',
  LeftHand = '左手首',
  LeftThumbProximal = '左親指０',
  LeftThumbIntermediate = '左親指１',
  LeftThumbDistal = '左親指２',
  LeftIndexProximal = '左人指１',
  LeftIndexIntermediate = '左人指２',
  LeftIndexDistal = '左人指３',
  LeftMiddleProximal = '左中指１',
  LeftMiddleIntermediate = '左中指２',
  LeftMiddleDistal = '左中指３',
  LeftRingProximal = '左薬指１',
  LeftRingIntermediate = '左薬指２',
  LeftRingDistal = '左薬指３',
  LeftLittleProximal = '左小指１',
  LeftLittleIntermediate = '左小指２',
  LeftLittleDistal = '左小指３',
  LeftToes = '左つま先',
  RightEye = '右目',
  RightShoulder = '右肩',
  RightUpperArm = '右腕',
  RightLowerArm = '右ひじ',
  RightHand = '右手首',
  RightThumbProximal = '右親指０',
  RightThumbIntermediate = '右親指１',
  RightThumbDistal = '右親指２',
  RightIndexProximal = '右人指１',
  RightIndexIntermediate = '右人指２',
  RightIndexDistal = '右人指３',
  RightMiddleProximal = '右中指１',
  RightMiddleIntermediate = '右中指２',
  RightMiddleDistal = '右中指３',
  RightRingProximal = '右薬指１',
  RightRingIntermediate = '右薬指２',
  RightRingDistal = '右薬指３',
  RightLittleProximal = '右小指１',
  RightLittleIntermediate = '右小指２',
  RightLittleDistal = '右小指３',
  RightToes = '右つま先',
}

const enum VMDMorphNames {
  Blink = 'まばたき',
  BlinkR = 'ウィンク',
  BlinkL = 'ウィンク右',
  A = 'あ',
  I = 'い',
  U = 'う',
  E = 'え',
  O = 'お',
}

const VRM_VMD_BONE_MAP = new Map<VMDBoneNames, HumanoidBoneName>([
  [VMDBoneNames.Chest, HumanoidBoneName.Chest],
  [VMDBoneNames.Neck, HumanoidBoneName.Neck],
  [VMDBoneNames.Head, HumanoidBoneName.Head],
  [VMDBoneNames.LeftEye, HumanoidBoneName.LeftEye],
  [VMDBoneNames.LeftShoulder, HumanoidBoneName.LeftShoulder],
  [VMDBoneNames.LeftUpperArm, HumanoidBoneName.LeftUpperArm],
  [VMDBoneNames.LeftLowerArm, HumanoidBoneName.LeftLowerArm],
  [VMDBoneNames.LeftHand, HumanoidBoneName.LeftHand],
  [VMDBoneNames.LeftThumbProximal, HumanoidBoneName.LeftThumbProximal],
  [VMDBoneNames.LeftThumbIntermediate, HumanoidBoneName.LeftThumbMetacarpal],
  [VMDBoneNames.LeftThumbDistal, HumanoidBoneName.LeftThumbDistal],
  [VMDBoneNames.LeftIndexProximal, HumanoidBoneName.LeftIndexProximal],
  [VMDBoneNames.LeftIndexIntermediate, HumanoidBoneName.LeftIndexIntermediate],
  [VMDBoneNames.LeftIndexDistal, HumanoidBoneName.LeftIndexDistal],
  [VMDBoneNames.LeftMiddleProximal, HumanoidBoneName.LeftMiddleProximal],
  [VMDBoneNames.LeftMiddleIntermediate, HumanoidBoneName.LeftMiddleIntermediate],
  [VMDBoneNames.LeftMiddleDistal, HumanoidBoneName.LeftMiddleDistal],
  [VMDBoneNames.LeftRingProximal, HumanoidBoneName.LeftRingProximal],
  [VMDBoneNames.LeftRingIntermediate, HumanoidBoneName.LeftRingIntermediate],
  [VMDBoneNames.LeftRingDistal, HumanoidBoneName.LeftRingDistal],
  [VMDBoneNames.LeftLittleProximal, HumanoidBoneName.LeftLittleProximal],
  [VMDBoneNames.LeftLittleIntermediate, HumanoidBoneName.LeftLittleIntermediate],
  [VMDBoneNames.LeftLittleDistal, HumanoidBoneName.LeftLittleDistal],
  [VMDBoneNames.LeftToes, HumanoidBoneName.LeftToes],
  [VMDBoneNames.RightEye, HumanoidBoneName.RightEye],
  [VMDBoneNames.RightShoulder, HumanoidBoneName.RightShoulder],
  [VMDBoneNames.RightUpperArm, HumanoidBoneName.RightUpperArm],
  [VMDBoneNames.RightLowerArm, HumanoidBoneName.RightLowerArm],
  [VMDBoneNames.RightHand, HumanoidBoneName.RightHand],
  [VMDBoneNames.RightThumbProximal, HumanoidBoneName.RightThumbProximal],
  [VMDBoneNames.RightThumbIntermediate, HumanoidBoneName.RightThumbMetacarpal],
  [VMDBoneNames.RightThumbDistal, HumanoidBoneName.RightThumbDistal],
  [VMDBoneNames.RightIndexProximal, HumanoidBoneName.RightIndexProximal],
  [VMDBoneNames.RightIndexIntermediate, HumanoidBoneName.RightIndexIntermediate],
  [VMDBoneNames.RightIndexDistal, HumanoidBoneName.RightIndexDistal],
  [VMDBoneNames.RightMiddleProximal, HumanoidBoneName.RightMiddleProximal],
  [VMDBoneNames.RightMiddleIntermediate, HumanoidBoneName.RightMiddleIntermediate],
  [VMDBoneNames.RightMiddleDistal, HumanoidBoneName.RightMiddleDistal],
  [VMDBoneNames.RightRingProximal, HumanoidBoneName.RightRingProximal],
  [VMDBoneNames.RightRingIntermediate, HumanoidBoneName.RightRingIntermediate],
  [VMDBoneNames.RightRingDistal, HumanoidBoneName.RightRingDistal],
  [VMDBoneNames.RightLittleProximal, HumanoidBoneName.RightLittleProximal],
  [VMDBoneNames.RightLittleIntermediate, HumanoidBoneName.RightLittleIntermediate],
  [VMDBoneNames.RightLittleDistal, HumanoidBoneName.RightLittleDistal],
  [VMDBoneNames.RightToes, HumanoidBoneName.RightToes],
]);
const VMD_VRM_MORTH_MAP = new Map<VMDMorphNames, BlendShapePresetName>([
  [VMDMorphNames.Blink, BlendShapePresetName.Blink],
  [VMDMorphNames.BlinkL, BlendShapePresetName.BlinkLeft],
  [VMDMorphNames.BlinkR, BlendShapePresetName.BlinkRight],
  [VMDMorphNames.A, BlendShapePresetName.Aa],
  [VMDMorphNames.I, BlendShapePresetName.Ih],
  [VMDMorphNames.U, BlendShapePresetName.Ou],
  [VMDMorphNames.E, BlendShapePresetName.Ee],
  [VMDMorphNames.O, BlendShapePresetName.Oh],
]);
const Z_30_DEG_CW = new Quaternion().setFromAxisAngle(tempV3.set(0, 0, 1), 30 * MathUtils.DEG2RAD);
const Z_30_DEG_CCW = Z_30_DEG_CW.clone().invert();

export function convert(buffer: ArrayBufferLike, vrmOffset?: VRMOffsets): AnimationData {
  const vmd = new Parser().parseVmd(buffer);
  const morphs = convertMorphs(vmd);
  const motions = convertMotions(vmd, vrmOffset);
  return {
    duration: Math.max(morphs.duration, motions.duration),
    timelines: Array.prototype.concat(morphs.timelines, motions.timelines),
  };
}

function convertMorphs({ morphs }: VmdFile): AnimationData {
  sortFrames(morphs);
  const timelines = new Map<string, Timeline>();
  for (const { morphName, weight, frameNum } of morphs) {
    const name = VMD_VRM_MORTH_MAP.get(morphName as VMDMorphNames);
    if (!name) continue;
    let timeline = timelines.get(name);
    if (!timeline)
      timelines.set(
        name,
        (timeline = {
          name,
          type: 'morph',
          times: [],
          values: [],
        }),
      );
    const { times, values } = timeline;
    const time = frameNum / 30;
    const timeIndex = times.findIndex((t) => t === time);
    if (timeIndex < 0) {
      times.push(time);
      values.push(weight);
    } else {
      values[timeIndex] = Math.max(values[timeIndex], weight);
    }
  }
  return {
    timelines: Array.from(timelines.values()),
    duration: getLastFrameNum(morphs) / 30,
  };
}

function convertMotions({ motions }: VmdFile, vrmOffset?: VRMOffsets): AnimationData {
  sortFrames(motions);
  const timelines = bakeDance(motions, vrmOffset);
  const tracks = new Map<HumanoidBoneName, Timeline>();
  for (const { boneName, rotation, frameNum } of motions) {
    const name = VRM_VMD_BONE_MAP.get(boneName as VMDBoneNames);
    if (!name) continue;
    let timeline = tracks.get(name);
    if (!timeline) {
      timeline = { name, type: 'rotation', times: [], values: [] };
      tracks.set(name, timeline);
      timelines.push(timeline);
    }
    const q = new Quaternion().fromArray(rotation).normalize();
    q.y *= -1;
    q.z *= -1;
    switch (boneName) {
      case VMDBoneNames.LeftUpperArm:
        q.multiply(Z_30_DEG_CW);
        break;
      case VMDBoneNames.RightUpperArm:
        q.multiply(Z_30_DEG_CCW);
        break;
      case VMDBoneNames.LeftLowerArm:
      case VMDBoneNames.LeftHand:
      case VMDBoneNames.LeftThumbProximal:
      case VMDBoneNames.LeftThumbIntermediate:
      case VMDBoneNames.LeftThumbDistal:
      case VMDBoneNames.LeftIndexProximal:
      case VMDBoneNames.LeftIndexIntermediate:
      case VMDBoneNames.LeftIndexDistal:
      case VMDBoneNames.LeftMiddleProximal:
      case VMDBoneNames.LeftMiddleIntermediate:
      case VMDBoneNames.LeftMiddleDistal:
      case VMDBoneNames.LeftRingProximal:
      case VMDBoneNames.LeftRingIntermediate:
      case VMDBoneNames.LeftRingDistal:
      case VMDBoneNames.LeftLittleProximal:
      case VMDBoneNames.LeftLittleIntermediate:
      case VMDBoneNames.LeftLittleDistal:
        q.premultiply(Z_30_DEG_CCW).multiply(Z_30_DEG_CW);
        break;
      case VMDBoneNames.RightLowerArm:
      case VMDBoneNames.RightHand:
      case VMDBoneNames.RightThumbProximal:
      case VMDBoneNames.RightThumbIntermediate:
      case VMDBoneNames.RightThumbDistal:
      case VMDBoneNames.RightIndexProximal:
      case VMDBoneNames.RightIndexIntermediate:
      case VMDBoneNames.RightIndexDistal:
      case VMDBoneNames.RightMiddleProximal:
      case VMDBoneNames.RightMiddleIntermediate:
      case VMDBoneNames.RightMiddleDistal:
      case VMDBoneNames.RightRingProximal:
      case VMDBoneNames.RightRingIntermediate:
      case VMDBoneNames.RightRingDistal:
      case VMDBoneNames.RightLittleProximal:
      case VMDBoneNames.RightLittleIntermediate:
      case VMDBoneNames.RightLittleDistal:
        q.premultiply(Z_30_DEG_CW).multiply(Z_30_DEG_CCW);
        break;
    }
    if (vrmOffset?.vrm1) {
      q.x *= -1;
      q.z *= -1;
    }
    timeline.times.push(frameNum / 30);
    timeline.values.push(q.x, q.y, q.z, q.w);
  }
  return { timelines, duration: getLastFrameNum(motions) / 30 };
}

function sortFrames<T extends { frameNum: number }>(f: ArrayLike<T> | Iterable<T>) {
  return (Array.isArray(f) ? (f as T[]) : Array.from(f)).sort((a, b) => a.frameNum - b.frameNum);
}

function getLastFrameNum(f: { frameNum: number }[]) {
  return f.length ? f[f.length - 1].frameNum : 0;
}
