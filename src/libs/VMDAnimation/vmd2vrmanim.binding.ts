import { VRM, VRMExpressionPresetName, VRMHumanBoneName } from '@pixiv/three-vrm';
import {
  AnimationClip,
  KeyframeTrack,
  NumberKeyframeTrack,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
} from 'three';

import { convert as convertSync } from './vmd2vrmanim';

export interface AnimationData {
  duration: number;
  timelines: Timeline[];
}

export interface Timeline {
  name: VRMHumanBoneName | VRMExpressionPresetName;
  times: number[];
  type: string;
  values: number[];
}

export interface VRMOffsets {
  rest: VRM['humanoid']['normalizedRestPose'];
  vrm1: boolean;
}

export function toOffset(vrm: VRM): VRMOffsets {
  // Never derive limb lengths from the animation playing during an asynchronous load.
  return { rest: vrm.humanoid.normalizedRestPose, vrm1: vrm.meta.metaVersion === '1' };
}

const vmdClips = new WeakSet<AnimationClip>();
export const isVmdClip = (clip: AnimationClip) => vmdClips.has(clip);
const rugClips = new WeakMap<AnimationClip, AnimationClip>();

// Preserve the original clip for the empty stage and VMD previews. Share all
// rotations and expressions; the only position track in a VMD clip is the pelvis.
export function fitDanceToRug(clip: AnimationClip) {
  const cached = rugClips.get(clip);
  if (cached) return cached;
  const hips = clip.tracks.find((track) => track.name.endsWith('.position'));
  if (!hips || !isVmdClip(clip)) return clip;
  const fitted = hips.clone();
  const src = hips.values;
  const dst = fitted.values;
  const count = hips.times.length;

  // Follow the slow travel of the routine, leaving quick changes in weight
  // intact even when the dancer is far from the original starting point.
  const windowFrames = 20; // VMD runs at 30 fps.
  for (let i = 0; i < count; i++) {
    let cx = 0,
      cz = 0;
    for (let d = 1 - windowFrames; d < windowFrames; d++) {
      const idx = Math.min(count - 1, Math.max(0, i + d)) * 3;
      const w = (windowFrames - Math.abs(d)) / (windowFrames * windowFrames);
      cx += (src[idx] - src[0]) * w;
      cz += (src[idx + 2] - src[2]) * w;
    }
    const r = Math.hypot(cx, cz);
    const correction =
      r > 0.32
        ? (1 - (0.32 + 0.2 * Math.tanh((r - 0.32) / 0.2)) / r) * Math.min(i / windowFrames, 1)
        : 0;
    const x = src[3 * i] - src[0] - cx * correction;
    const z = src[3 * i + 2] - src[2] - cz * correction;
    // Allow the pelvis to move freely within the inner ring. Leave space for a
    // full leg extension at the edge, even on a fast lunge.
    const reach = Math.hypot(x, z);
    const k = reach > 0.63 ? (0.63 + 0.2 * Math.tanh((reach - 0.63) / 0.2)) / reach : 1;
    dst[3 * i] = x * k;
    dst[3 * i + 2] = z * k;
  }
  const result = new AnimationClip(
    clip.name,
    clip.duration,
    clip.tracks.map((t) => (t === hips ? fitted : t)),
  );
  vmdClips.add(result);
  rugClips.set(clip, result);
  return result;
}

export function convert(buffer: ArrayBufferLike, vrm?: VRM) {
  return convertSync(buffer, vrm ? toOffset(vrm) : undefined);
}

export function bindToVRM(data: AnimationData, vrm: VRM) {
  const tracks: KeyframeTrack[] = [];
  for (const { type, name, times, values } of data.timelines) {
    let srcName: string;
    switch (type) {
      case 'morph': {
        const track = vrm.expressionManager?.getExpressionTrackName(name);
        if (!track) continue;
        srcName = track;
        break;
      }
      case 'position':
      case 'rotation': {
        const bone = vrm.humanoid.getNormalizedBoneNode(name as VRMHumanBoneName);
        if (!bone) continue;
        srcName = bone.name;
        break;
      }
      default: {
        continue;
      }
    }
    switch (type) {
      case 'morph': {
        tracks.push(new NumberKeyframeTrack(srcName, times, values));
        break;
      }
      case 'position': {
        tracks.push(new VectorKeyframeTrack(`${srcName}.position`, times, values));
        break;
      }
      case 'rotation': {
        tracks.push(new QuaternionKeyframeTrack(`${srcName}.quaternion`, times, values));
        break;
      }
    }
  }
  const clip = new AnimationClip('VMD', data.duration, tracks);
  vmdClips.add(clip);
  return clip;
}
