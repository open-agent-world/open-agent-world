import type { VRM } from '@pixiv/three-vrm';
import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';

import { type HomeActivity, cupRest, studyOffset } from '../environment/homePlan';

const smooth = MathUtils.smoothstep;
const rest = new Vector3(cupRest.x, cupRest.y, cupRest.z);
const sideAxis = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
// Navigation lowers the house to keep the active floor at y=0 in pose space.
const computerOffset = new Vector3(studyOffset.x, 0, studyOffset.z);
const at = (bone: Object3D) => bone.getWorldPosition(new Vector3());

// Both links are rotated in world space. Keep their lengths even for a small custom rig.
function rotateWorld(bone: Object3D, delta: Quaternion) {
  if (!bone.parent) return;
  const basis = bone.parent.getWorldQuaternion(new Quaternion());
  bone.quaternion.premultiply(basis.clone().invert().multiply(delta).multiply(basis)).normalize();
}

export function reach(
  upper: Object3D,
  lower: Object3D,
  end: Object3D,
  goal: Vector3,
  pole: Vector3,
) {
  const a = at(upper),
    b = at(lower),
    c = at(end);
  const l = a.distanceTo(b),
    r = b.distanceTo(c);
  const axis = goal.clone().sub(a);
  if (l < 0.001 || r < 0.001 || axis.lengthSq() < 1e-8) return;
  const d = MathUtils.clamp(axis.length(), Math.abs(l - r) + 0.001, l + r - 0.001);
  axis.normalize();
  const normal = pole.clone().addScaledVector(axis, -pole.dot(axis));
  if (normal.lengthSq() < 1e-8) return;
  const projection = (d * d + l * l - r * r) / (2 * d);
  const elbow = axis
    .clone()
    .multiplyScalar(projection)
    .addScaledVector(normal.normalize(), Math.sqrt(Math.max(0, l * l - projection * projection)));
  rotateWorld(
    upper,
    new Quaternion().setFromUnitVectors(b.sub(a).normalize(), elbow.clone().normalize()),
  );
  rotateWorld(
    lower,
    new Quaternion().setFromUnitVectors(
      at(end).sub(at(lower)).normalize(),
      axis.multiplyScalar(d).sub(elbow).normalize(),
    ),
  );
}

export function teaCycle(seconds: number) {
  const t = seconds % 9.6;
  const pulse = (a: number, b: number, c: number, d: number) =>
    smooth(t, a, b) * (1 - smooth(t, c, d));
  return {
    grip: pulse(0.22, 1.34, 6.1, 7.15),
    lift: pulse(1.4, 3.02, 4.32, 6.04),
    tilt: pulse(3.02, 3.48, 3.9, 4.32),
  };
}

/** Additive layer over the seated VRMA. Restore before sampling the next clip. */
export class FurniturePose {
  activity?: HomeActivity;
  elapsed = 0;
  // A normal departure lets go before the seated exit clip starts.
  release?: number;
  readonly cup = rest.clone();
  tilt = 0;
  private previous?: HomeActivity;
  private base = new Map<Object3D, Quaternion>();
  private focus = new Vector3();

  constructor(private vrm: VRM) {}

  restore() {
    for (const [bone, q] of this.base) bone.quaternion.copy(q);
    this.base.clear();
  }

  look(delta: number) {
    if (this.previous !== this.activity) {
      this.previous = this.activity;
      this.elapsed = 0;
      this.cup.copy(rest);
      this.tilt = 0;
    }
    if (!this.activity) return;
    if (this.release === undefined) this.elapsed += delta;
    const t = this.elapsed;
    switch (this.activity) {
      case 'tv':
        return this.focus.set(0.12 + 0.51 * Math.sin(t * 0.67), 1.54 + 0.09 * Math.cos(t), 4.66);
      case 'computer':
        return this.focus.set(1.057 + 0.13 * Math.sin(t * 1.8), t % 7 > 6 ? 0.81 : 1.13, -1.07)
          .add(computerOffset);
      case 'tea':
        return this.focus.copy(this.cup).add(new Vector3(0, 0.12, -0.32));
    }
  }

  apply(reacting = false) {
    const id = this.activity;
    if (!id || id === 'tv') return;
    if (reacting && this.release === undefined) {
      this.elapsed = 0;
      this.tilt = 0;
      this.cup.copy(rest);
      return;
    }
    const bone = this.vrm.humanoid.getNormalizedBoneNode.bind(this.vrm.humanoid);
    const t = this.elapsed;
    const release = this.release ?? 0;
    const cycle = teaCycle(t);
    const grip = cycle.grip * (1 - smooth(release, 0.65, 1));
    const lift = cycle.lift * (1 - smooth(release, 0, 0.65));
    const tilt = cycle.tilt * (1 - smooth(release, 0, 0.24));
    const weight = smooth(t, 0, 0.56) * (id === 'computer' ? 1 - release : 1);
    this.cup.copy(rest);
    this.tilt = 0;
    const spine = bone('spine');
    if (spine) {
      this.base.set(spine, spine.quaternion.clone());
      rotateWorld(
        spine,
        new Quaternion().setFromAxisAngle(
          sideAxis,
          -weight * (id === 'tea' ? 0.69 * grip * (1 - lift) : 0.183),
        ),
      );
    }

    for (const side of ['left', 'right'] as const) {
      const upper = bone(`${side}UpperArm`),
        fore = bone(`${side}LowerArm`),
        hand = bone(`${side}Hand`);
      if (!upper || !fore || !hand) continue;
      const right = side === 'right';
      const sign = right ? 1 : -1; // Both work surfaces face +Z, user faces -Z.
      const target = new Vector3();
      let amount = weight;
      if (id === 'computer') {
        const mouse = right ? smooth(t % 6, 3.15, 3.69) * (1 - smooth(t % 6, 5.3, 5.85)) : 0;
        const tap = Math.sin(t * 16 + sign * 1.5);
        target.set(
          1.01 + sign * 0.09 + Math.sin(t * 3 + sign) * 0.021,
          0.847 + 0.009 * tap,
          -0.654 + 0.014 * Math.cos(t * 4 + sign),
        );
        target.lerp(new Vector3(1.318, 0.839 + 0.002 * tap, -0.683), mouse);
        target.add(computerOffset);
        target.y += 0.15 * mouse * (1 - mouse);
      } else {
        if (!right) continue;
        const head = bone('head');
        if (!head) continue;
        const l = bone('leftEye'),
          r = bone('rightEye');
        const lips =
          l && r
            ? at(l)
                .lerp(at(r), 0.5)
                .add(new Vector3(0, -0.084, -0.114))
            : at(head).add(new Vector3(0, 0.014, -0.154));
        target.copy(rest).lerp(lips, lift);
        target.y += lift * (1 - lift) * 0.17;
        target.z -= lift * (1 - lift) * 0.18;
        target.add(new Vector3(0.084, 0.04 - 0.095 * lift, 0.087 - 0.074 * lift));
        amount *= grip;
        this.tilt = 0.5 * tilt;
      }
      if (amount === 0) continue;
      for (const node of [upper, fore, hand]) this.base.set(node, node.quaternion.clone());
      reach(
        upper,
        fore,
        hand,
        target,
        id === 'tea'
          ? new Vector3(0.39, -1, 0.16 - 1.06 * lift)
          : new Vector3(sign * 0.52, -1, 0.53),
      );
      // Normalized T-pose hands point sideways. Rotate the palm toward the keys or cup.
      const flip = this.vrm.meta?.metaVersion === '0' ? -1 : 1;
      const wrist = new Quaternion().setFromAxisAngle(up, (-sign * flip * Math.PI) / 2);
      if (id === 'tea')
        wrist
          .premultiply(new Quaternion().setFromAxisAngle(sideAxis, 1.46 * lift - 0.24))
          .premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -1.28 + 0.7 * lift));
      else wrist.premultiply(new Quaternion().setFromAxisAngle(sideAxis, -0.23));
      hand.quaternion.copy(fore.getWorldQuaternion(new Quaternion()).invert().multiply(wrist));
      for (const node of [upper, fore, hand])
        node.quaternion.slerp(this.base.get(node)!, 1 - amount);
      if (id === 'computer') {
        // Extend the relaxed fingers slightly, alternating two fingertips on keypress.
        for (const finger of ['Index', 'Middle', 'Ring', 'Little'] as const) {
          const key = bone(`${side}${finger}Proximal`);
          if (!key) continue;
          const press =
            finger === 'Index'
              ? Math.sin(t * 16 + sign * 1.5)
              : finger === 'Middle'
                ? -Math.sin(t * 16 + sign * 1.5)
                : 0;
          this.base.set(key, key.quaternion.clone());
          key.quaternion.slerp(new Quaternion(), (0.52 + 0.18 * press) * amount);
        }
      }
      if (id === 'tea') {
        this.cup
          .copy(rest)
          .lerp(
            at(hand).add(new Vector3(-0.084, -0.04 + 0.095 * lift, -0.087 + 0.074 * lift)),
            smooth(lift, 0, 0.13),
          );
      }
    }
  }
}
