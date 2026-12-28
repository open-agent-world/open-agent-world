import type { VRMHumanoid } from '@pixiv/three-vrm';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { HomeActivity } from '../environment/homePlan';

const extremities = ['leftFoot', 'rightFoot', 'leftHand', 'rightHand'] as const;

/** Numeric values represent the custom distance slider, from 0 to 100. */
export type LockShot = 'half' | 'full' | number;

export class CharacterFraming {
  constructor(public shot: LockShot = 'half') {}

  private limb = new Vector3();
  private extraSpan = 0;
  private head = new Vector3();
  private hips = new Vector3();
  private point = new Vector3();
  private target = new Vector3();
  private ready = false;
  private yaw = 0;

  update(
    camera: PerspectiveCamera,
    controls: OrbitControls,
    root: Vector3,
    rig: VRMHumanoid,
    height: number,
    seated: boolean,
    activity: HomeActivity | undefined,
    dancing: boolean,
    home: boolean,
    delta: number,
  ) {
    const head =
      rig.getNormalizedBoneNode('head')?.getWorldPosition(this.head) ??
      this.head.copy(root).addScaledVector(camera.up, height - (seated ? 0.36 : 0));
    const hips = rig.getNormalizedBoneNode('hips')?.getWorldPosition(this.hips) ?? head;
    const scale = MathUtils.clamp(height / 1.44, 0.45, 2.5);
    const angle =
      !dancing && activity === 'computer' ? -2.09 : !dancing && activity === 'tea' ? 2.58 : 0;
    const distance =
      this.shot === 'half' ? 25 : this.shot === 'full' ? 100 : MathUtils.clamp(this.shot, 0, 100);
    const near = Math.max(0, 1 - distance / 25);
    const far = Math.max(0, (distance - 25) / 75);
    const aim = this.point.lerpVectors(hips, head, MathUtils.lerp(0.82, 0.35, far));
    aim.y = MathUtils.lerp(
      head.y - (0.105 - near * 0.115) * scale,
      (head.y + root.y) / 2 + 0.11 * scale,
      far,
    );
    const snap = !this.ready || this.target.distanceTo(aim) > 0.62 * scale;
    this.ready = true;
    const ease = snap ? 1 : 1 - Math.exp(-delta * (dancing ? 24 : 14));
    const t = this.target.lerp(aim, ease);
    // Keep headroom even during a quick jump or seat change.
    t.y = MathUtils.clamp(t.y, aim.y - 0.04 * scale, aim.y + 0.04 * scale);
    const turn = angle - this.yaw;
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (snap ? 1 : 1 - Math.exp(-delta * 7));
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    // Reserve shoulder width on narrow phones.
    const portraitSpan = scale * Math.max(0.5, 0.235 / camera.aspect);
    const bodySpan = Math.max(0.94 * scale, (head.y - root.y) / 2 + 0.47 * scale);
    let halfSpan = MathUtils.lerp(portraitSpan * (1 - 0.3 * near), bodySpan, far);
    let radius = MathUtils.lerp(1.74 - 0.35 * near, 2.95, far) * scale;
    if (home) {
      // Widen the lens near walls instead of letting the camera go through them.
      const front = Math.abs(t.x) < 3.4 && t.z > 2.5 ? 8.22 : 4.72;
      if (Math.abs(sin) > 0.001) radius = Math.min(radius, ((sin > 0 ? 9.95 : -9.95) - t.x) / sin);
      if (Math.abs(cos) > 0.001) radius = Math.min(radius, ((cos > 0 ? front : -17.74) - t.z) / cos);
      radius = Math.max(0.55, radius);
    }
    if (this.shot === 'full') {
      // Keep the feet above the composer and allow for a seated pose.
      let required = halfSpan;
      for (const key of extremities) {
        const limb = rig.getNormalizedBoneNode(key)?.getWorldPosition(this.limb);
        if (!limb) continue;
        limb.sub(t);
        const depth = limb.x * sin + limb.z * cos;
        const width = Math.abs(limb.x * cos - limb.z * sin) + 0.13 * scale;
        const vertical = Math.abs(limb.y) + 0.13 * scale;
        const perspective = radius / Math.max(radius - depth, radius * 0.4);
        required = Math.max(
          required,
          perspective * Math.max(vertical / 0.85, width / (camera.aspect * 0.94)),
        );
      }
      // Expand immediately for a kick, ease back after the pose settles.
      this.extraSpan = Math.max(required - halfSpan, this.extraSpan * Math.exp(-delta * 2));
      halfSpan += this.extraSpan;
    } else {
      this.extraSpan = 0;
    }
    camera.fov = Math.min(105, MathUtils.radToDeg(2 * Math.atan(halfSpan / radius)));
    camera.position.set(t.x + sin * radius, t.y, t.z + cos * radius);
    controls.target.copy(t);
    camera.lookAt(t);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
