import type { VRM } from '@pixiv/three-vrm';
import { AnimationClip, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';

import { loadVRMAnimation } from '@/libs/VRMAnimation/loadVRMAnimation';

import type { MotionClipMeta } from './index';

export const jumps: MotionClipMeta[] = ['原地跳跃', '跑跳'].map((label, i) => ({
  id: i ? 'combo-run-jump' : 'combo-jump',
  file: i ? 'combo:run-jump' : 'combo:jump',
  label,
  category: 'combo',
  family: 'jump',
  domain: 'world',
  loop: false,
  durationS: i ? 1.2 : 3.1,
}));

/** The source supplies a held airborne pose. Bridge the two contact clips with a
 * ballistic hip trajectory, blending each joint through the airborne pose. */
export async function createJump(vrm: VRM, running: boolean) {
  const prefix = running ? 'run-' : '';
  const [start, air, land] = await Promise.all(
    [prefix + 'start', 'air', prefix + 'land'].map((part) =>
      loadVRMAnimation('/vrma/extra/world-jump-' + part + '.vrma', vrm),
    ),
  );
  if (!start || !air || !land) throw new Error('缺少跳跃片段');
  const flight = running ? 0.5 : air.duration;
  const duration = start.duration + flight + land.duration;
  const frames = Math.round(duration * 60);
  const times = Array.from({ length: frames + 1 }, (_, i) => (i * duration) / frames);
  const parts = [start, air, land].map(
    (clip) => new Map(clip.tracks.map((track) => [track.name, track.createInterpolant()])),
  );
  const names = new Set(parts.flatMap((part) => [...part.keys()]));
  const height = vrm.humanoid.normalizedRestPose.hips?.position?.[1] ?? 1;
  const tracks = [];
  for (const name of names) {
    const [a, b, c] = parts.map((part) => part.get(name));
    const position = name.endsWith('.position');
    if (!position && !name.endsWith('.quaternion')) continue;
    const neutral = position ? [0, height, 0] : [0, 0, 0, 1];
    const from = a?.evaluate(start.duration) ?? neutral;
    const to = c?.evaluate(0) ?? neutral;
    // Interpolants reuse their output buffer.
    const first = Array.from<number>(from);
    const last = Array.from<number>(to);
    const values: number[] = [];
    const q = new Quaternion(),
      target = new Quaternion();
    for (const t of times) {
      const u = (t - start.duration) / flight;
      if (u <= 0) values.push(...(a?.evaluate(t) ?? neutral));
      else if (u >= 1) values.push(...(c?.evaluate(t - start.duration - flight) ?? neutral));
      else if (position) {
        for (let j = 0; j < 3; j++) {
          const lift = j === 1 ? 0.5 * 9.81 * flight * flight * u * (1 - u) * height : 0;
          values.push(first[j] * (1 - u) + last[j] * u + lift);
        }
      } else {
        const weight = Math.sin(Math.PI * u) ** 2;
        q.fromArray(first).slerp(target.fromArray(last), u);
        if (b) q.slerp(target.fromArray(b.evaluate(u * air.duration)), weight);
        values.push(...q.toArray());
      }
    }
    const Track = position ? VectorKeyframeTrack : QuaternionKeyframeTrack;
    tracks.push(new Track(name, times, values));
  }
  return new AnimationClip('jump', duration, tracks);
}
