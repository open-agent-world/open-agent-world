import type { VRMHumanBoneName } from '@pixiv/three-vrm';
import type { VmdFile } from 'mmd-parser';
import { MathUtils, Quaternion, Vector3 } from 'three';

import type { Timeline, VRMOffsets } from './vmd2vrmanim.binding';

type Frame = VmdFile['motions'][number];
type Pose = { p: Vector3; q: Quaternion };
const identity = () => ({ p: new Vector3(), q: new Quaternion() });
const xAxis = new Vector3(1, 0, 0);

// VMD stores cubic Bezier handles on the arriving key, separately for XYZ and rotation.
function curve(t: number, b: Frame['interpolation'], channel: number) {
  const x1 = b[channel] / 127,
    y1 = b[channel + 4] / 127,
    x2 = b[channel + 8] / 127,
    y2 = b[channel + 12] / 127;
  if (x1 === y1 && x2 === y2) return t;
  const cubic = (v: number, a: number, c: number) =>
    v * (3 * (1 - v) * ((1 - v) * a + v * c) + v * v);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5;
    if (cubic(mid, x1, x2) < t) lo = mid;
    else hi = mid;
  }
  return cubic((lo + hi) * 0.5, y1, y2);
}

function sampler(frames: Frame[], scale: number, vrm1: boolean) {
  let cursor = 0;
  const keys = frames.map(({ position, rotation, frameNum, interpolation }) => {
    const p = new Vector3().fromArray(position).multiplyScalar(scale);
    const q = new Quaternion().fromArray(rotation).normalize();
    // MMD faces -Z, VRM 0.x faces -Z in its local space and VRM 1.0 faces +Z.
    if (vrm1) {
      p.z *= -1;
      q.x *= -1;
    } else {
      p.x *= -1;
      q.z *= -1;
    }
    q.y *= -1;
    return { p, q, frameNum, interpolation };
  });
  const rest = identity();
  return (frame: number): Pose => {
    if (!keys.length) return rest;
    while (cursor + 1 < keys.length && keys[cursor + 1].frameNum <= frame) cursor++;
    const a = keys[cursor],
      b = keys[cursor + 1];
    if (!b || frame <= a.frameNum) return a;
    const t = (frame - a.frameNum) / (b.frameNum - a.frameNum);
    const f = (channel: number) => curve(t, b.interpolation, channel);
    const p = new Vector3(
      MathUtils.lerp(a.p.x, b.p.x, f(0)),
      MathUtils.lerp(a.p.y, b.p.y, f(1)),
      MathUtils.lerp(a.p.z, b.p.z, f(2)),
    );
    return { p, q: a.q.clone().slerp(b.q, f(3)) };
  };
}

// Match the ankle using the actual two link lengths. First bend the shin around
// its local X hinge, then swing the entire chain, preserving the authored thigh twist.
function solveLeg(
  thigh: Vector3,
  shin: Vector3,
  goal: Vector3,
  hip: Quaternion,
  upper: Quaternion,
  foot: Quaternion,
  sign: number,
) {
  const yz = Math.hypot(thigh.y, thigh.z) * Math.hypot(shin.y, shin.z);
  const dot = (goal.lengthSq() - thigh.lengthSq() - shin.lengthSq()) * 0.5;
  const cos = MathUtils.clamp((dot - thigh.x * shin.x) / Math.max(yz, 1e-7), -1, 1);
  const restAngle = Math.atan2(
    thigh.y * shin.z - thigh.z * shin.y,
    thigh.y * shin.y + thigh.z * shin.z,
  );
  const angle = sign * Math.min(Math.acos(cos), 150 * MathUtils.DEG2RAD) - restAngle;
  const knee = new Quaternion().setFromAxisAngle(xAxis, angle);
  const world = hip.clone().multiply(upper);
  const reach = shin.clone().applyQuaternion(knee).add(thigh).applyQuaternion(world);
  if (goal.lengthSq() > 1e-9)
    world.premultiply(new Quaternion().setFromUnitVectors(reach.normalize(), goal.normalize()));
  return {
    upper: hip.clone().invert().multiply(world),
    knee,
    foot: world.multiply(knee).invert().multiply(foot),
  };
}

/** Bake once on import, before the clip enters the mixer's per-avatar cache. */
export function bakeDance(motions: Frame[], rig?: VRMOffsets): Timeline[] {
  if (!motions.length) return [];
  const channels = new Map<string, Frame[]>();
  for (const key of motions) {
    const name = key.boneName.replaceAll('ＩＫ', 'IK');
    let keys = channels.get(name);
    if (!keys) {
      keys = [];
      channels.set(name, keys);
    }
    keys.push(key);
  }
  const vrm1 = !!rig?.vrm1,
    sign = vrm1 ? 1 : -1;
  const rest = (name: VRMHumanBoneName, fallback: Vector3) => {
    const pos = rig?.rest[name]?.position;
    return pos ? new Vector3().fromArray(pos) : fallback;
  };
  const pelvis = rest('hips', new Vector3(0, 0.9, 0));
  const scale = pelvis.y / 11.5;
  const track = (key: string) => sampler(channels.get(key) ?? [], scale, vrm1);
  const root = track('全ての親'),
    center = track('センター'),
    groove = track('グルーブ');
  const waist = track('腰'),
    lower = track('下半身'),
    spine = track('上半身');
  const timelines: Timeline[] = [];
  const times: number[] = [];
  function rotation(name: string) {
    const values: number[] = [];
    timelines.push({ name: name as VRMHumanBoneName, type: 'rotation', values, times });
    return (q: Quaternion) => values.push(q.x, q.y, q.z, q.w);
  }
  const positions: number[] = [];
  timelines.push({ name: 'hips', type: 'position', values: positions, times });
  const writeHips = rotation('hips'),
    writeSpine = rotation('spine');
  const legs = (['left', 'right'] as const).map((side) => {
    const prefix = side === 'left' ? '左' : '右';
    const offset = rest(
      `${side}UpperLeg`,
      new Vector3((side === 'left' ? 1 : -1) * sign * 0.08, -0.04, 0),
    );
    const thigh = rest(`${side}LowerLeg`, new Vector3(0, -0.38, 0));
    const shin = rest(`${side}Foot`, new Vector3(0, -0.4, 0));
    const ankle = pelvis.clone().add(offset).add(thigh).add(shin);
    const toe = rest(`${side}Toes`, new Vector3(0, -0.05, sign * 0.1));
    // Some baked FK dances contain dummy IK keys at frame zero.
    const animatedKnee = channels
      .get(prefix + 'ひざ')
      ?.some((k) => Math.abs(k.rotation[0]) > 0.025);
    const footKeys = channels.get(prefix + '足IK');
    const ik = !!footKeys?.length && (!animatedKnee || footKeys.length > 1);
    return {
      ik,
      offset,
      thigh,
      shin,
      ankle,
      toe,
      length: thigh.length() + shin.length(),
      upper: track(prefix + '足'),
      knee: track(prefix + 'ひざ'),
      foot: track(prefix + '足首'),
      parent: track(prefix + '足IK親'),
      target: track(prefix + '足IK'),
      writeUpper: rotation(side + 'UpperLeg'),
      writeKnee: rotation(side + 'LowerLeg'),
      writeFoot: rotation(side + 'Foot'),
    };
  });

  const last = motions[motions.length - 1].frameNum;
  // Keep a corrupt or extremely sparse file from expanding into billions of frames.
  const step = Math.max(1, Math.ceil(last / 36000));
  for (let frame = 0; frame <= last; frame += step) {
    times.push(frame / 30);
    const base = root(frame),
      c = center(frame),
      g = groove(frame),
      lo = lower(frame);
    const body = base.q.clone().multiply(c.q).multiply(g.q).multiply(waist(frame).q);
    const hip = body.multiply(lo.q);
    const pos = g.p
      .clone()
      .applyQuaternion(c.q)
      .add(c.p)
      .add(pelvis)
      .applyQuaternion(base.q)
      .add(base.p);
    writeHips(hip);
    // MMD upper and lower body are siblings; the VRM spine is a child of the hips.
    writeSpine(lo.q.clone().invert().multiply(spine(frame).q));

    const targets = legs.map((leg) => {
      const offset = leg.offset.clone().applyQuaternion(hip);
      const upper = leg.upper(frame).q;
      if (!leg.ik) {
        // Leave authored FK bends intact. Lift only if a shoe would penetrate the floor.
        const knee = leg.knee(frame).q,
          foot = leg.foot(frame).q;
        const ankle = leg.shin
          .clone()
          .applyQuaternion(knee)
          .add(leg.thigh)
          .applyQuaternion(upper)
          .applyQuaternion(hip)
          .add(offset);
        pos.y = Math.max(pos.y, leg.ankle.y - ankle.y);
        leg.writeUpper(upper);
        leg.writeKnee(knee);
        leg.writeFoot(foot);
        return;
      }
      const parent = leg.parent(frame),
        target = leg.target(frame);
      const ankle = target.p
        .clone()
        .applyQuaternion(parent.q)
        .add(parent.p)
        .add(leg.ankle)
        .applyQuaternion(base.q)
        .add(base.p);
      const foot = base.q.clone().multiply(parent.q).multiply(target.q);
      const toeHeight = leg.toe.clone().applyQuaternion(foot).y;
      ankle.y = Math.max(ankle.y, leg.ankle.y + Math.max(0, leg.toe.y - toeHeight));
      // Shorter avatars may otherwise hover on a fully extended supporting leg.
      const dx = ankle.x - pos.x - offset.x,
        dz = ankle.z - pos.z - offset.z;
      const vertical = Math.sqrt(Math.max(0, leg.length ** 2 - dx * dx - dz * dz));
      if (ankle.y - leg.ankle.y < 0.05 && vertical > leg.length * 0.55)
        pos.y = Math.min(pos.y, ankle.y + vertical - offset.y);
      return { offset, upper, ankle, foot };
    });
    legs.forEach((leg, i) => {
      const t = targets[i];
      if (!t) return;
      const q = solveLeg(
        leg.thigh,
        leg.shin,
        t.ankle.sub(pos).sub(t.offset),
        hip,
        t.upper,
        t.foot,
        sign,
      );
      leg.writeUpper(q.upper);
      leg.writeKnee(q.knee);
      leg.writeFoot(q.foot);
    });
    positions.push(pos.x, pos.y, pos.z);
  }
  return timelines;
}
