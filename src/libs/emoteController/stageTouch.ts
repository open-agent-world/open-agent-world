import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { Euler, MathUtils, Object3D, Quaternion, Vector3 } from 'three';

import type { BodyContact, TouchPart } from '@/libs/vrmViewer/bodyTouch';

import { reach } from './furniturePose';
import type { EmotionName } from './stageExpression';

interface Response {
  emotion: EmotionName | 'neutral';
  lines: [string, string];
}
export const responses: Record<TouchPart, Response> = {
  crown: { emotion: 'relaxed', lines: ['嗯……再摸摸头。', '头发都被你揉乱啦。'] },
  // Many VRMs bake two closed eyes into their smile. Let the wink own the lids.
  cheek: { emotion: 'neutral', lines: ['被你发现我在偷看啦。', '脸颊也怕痒呀。'] },
  shoulder: { emotion: 'surprised', lines: ['嗯？你叫我呀？', '吓我一跳，原来是你。'] },
  arm: { emotion: 'happy', lines: ['拉拉袖子，是要我陪你吗？', '我在呢，怎么啦？'] },
  hand: { emotion: 'happy', lines: ['来，击个掌！', '啪！接到啦。'] },
  chest: { emotion: 'surprised', lines: ['哎，轻一点。', '慢一点，我看到你啦。'] },
  belly: { emotion: 'happy', lines: ['哈哈，好痒！', '让我先笑完嘛。'] },
  waist: { emotion: 'surprised', lines: ['哎呀，差点没站稳。', '我躲！慢了一点点。'] },
  leg: { emotion: 'surprised', lines: ['咦，膝盖上沾了什么？', '让我看看……'] },
  foot: { emotion: 'happy', lines: ['点点脚尖，跟上节拍。', '一、二，换你啦！'] },
};

const smooth = MathUtils.smoothstep;
const at = (bone: Object3D) => bone.getWorldPosition(new Vector3());

/** Short offsets over the sampled VRMA, restored before the next simulation step.
 * The hips and navigation root stay with the seat, walk controller, or foot solver. */
export class StageTouch {
  private elapsed = 0;
  private hit?: BodyContact;
  private previous?: TouchPart;
  private variation = 0;
  private reduced = false;
  private base = new Map<Object3D, Quaternion>();
  private outgoing = new Map<Object3D, Quaternion>();
  private readonly sign: number;
  private rotation = new Quaternion();
  private euler = new Euler();
  private blink?: { key: string; weight: number };

  constructor(private vrm: VRM) {
    this.sign = vrm.meta?.metaVersion === '0' ? -1 : 1;
  }

  get active() {
    return !!this.hit;
  }

  begin(hit: BodyContact, reduced = false) {
    if (this.hit && this.elapsed < 0.25) return;
    this.outgoing.clear();
    // Capture only the offset, so a second touch can blend without freezing the idle.
    for (const [bone, base] of this.base) {
      this.outgoing.set(bone, bone.quaternion.clone().multiply(base.clone().invert()));
    }
    this.variation = this.previous === hit.part ? 1 - this.variation : 0;
    this.previous = hit.part;
    this.hit = hit;
    this.elapsed = 0;
    this.reduced = reduced;
    const response = responses[hit.part];
    return { emotion: response.emotion, text: response.lines[this.variation] };
  }

  restore() {
    for (const [bone, base] of this.base) bone.quaternion.copy(base);
    this.base.clear();
  }

  cancel() {
    this.restore();
    this.afterFrame();
    this.outgoing.clear();
    this.hit = undefined;
  }

  // Return ownership to the normal auto-blink and any authored face tracks.
  afterFrame() {
    if (!this.blink) return;
    this.vrm.expressionManager?.setValue(this.blink.key, this.blink.weight);
    this.blink = undefined;
  }

  private closeEye(key: string, weight: number) {
    const manager = this.vrm.expressionManager;
    if (!manager?.expressionMap || weight <= 0) return;
    if (!manager.expressionMap[key]) key = 'blink';
    if (!manager.expressionMap[key]) return;
    const base = manager.getValue(key) ?? 0;
    this.blink = { key, weight: base };
    manager.setValue(key, Math.max(base, weight));
  }

  private save(bone: Object3D) {
    if (!this.base.has(bone)) this.base.set(bone, bone.quaternion.clone());
  }

  private turn(name: VRMHumanBoneName, x: number, y: number, z: number) {
    const bone = this.vrm.humanoid.getNormalizedBoneNode(name);
    if (!bone) return;
    this.save(bone);
    bone.quaternion.premultiply(
      this.rotation.setFromEuler(this.euler.set(x * this.sign, y, z * this.sign, 'YXZ')),
    );
  }

  private moveHand(
    side: BodyContact['side'],
    pose: 'highFive' | 'sleeve' | 'collar' | 'belly',
    weight: number,
    wave = 0,
  ) {
    const upper = this.vrm.humanoid.getNormalizedBoneNode(`${side}UpperArm`);
    const lower = this.vrm.humanoid.getNormalizedBoneNode(`${side}LowerArm`);
    const palm = this.vrm.humanoid.getNormalizedBoneNode(`${side}Hand`);
    if (!upper || !lower || !palm || weight <= 0) return;
    this.save(upper);
    this.save(lower);
    const s = side === 'left' ? 1 : -1;
    const shoulder = at(upper);
    const length = shoulder.distanceTo(at(lower)) + at(lower).distanceTo(at(palm));
    const basis = this.vrm.scene.getWorldQuaternion(new Quaternion());
    // Wrist targets in arm lengths from the shoulder. Stagger the hands when
    // laughing so their fingers pass above and below one another.
    const target = new Vector3();
    switch (pose) {
      case 'highFive':
        target.set(0.015 + 0.028 * wave, 0.045, 0.55);
        break;
      case 'sleeve':
        target.set(0.15, -0.43, 0.61);
        break;
      case 'collar':
        target.set(-0.09, -0.22, 0.36);
        break;
      case 'belly':
        target.set(-0.04, -0.54 + s * 0.095, 0.29);
        break;
    }
    target
      .multiply(new Vector3(s * this.sign, 1, this.sign))
      .applyQuaternion(basis)
      .multiplyScalar(length)
      .add(shoulder);
    const spread = pose === 'highFive' ? 0.18 : 0.7;
    const pole = new Vector3(s * spread * this.sign, -1, 0).applyQuaternion(basis);
    reach(upper, lower, palm, target, pole);
    if (pose !== 'sleeve') {
      this.save(palm);
      // The normalized T-pose points along ±X with the palm down. Orient the
      // wrist in avatar space before blending the whole chain.
      if (pose === 'highFive') {
        this.euler.set(0, (-s * Math.PI) / 2, s * this.sign * (Math.PI / 2 + 0.1 * wave), 'YXZ');
      } else {
        const slope = pose === 'collar' ? -0.47 : 0.18;
        this.euler.set((this.sign * Math.PI) / 2, 0, Math.PI + s * this.sign * slope, 'ZXY');
      }
      palm.quaternion.copy(
        lower
          .getWorldQuaternion(new Quaternion())
          .invert()
          .multiply(basis)
          .multiply(this.rotation.setFromEuler(this.euler)),
      );
      palm.quaternion.slerp(this.base.get(palm)!, 1 - weight);
    }
    for (const node of [upper, lower]) node.quaternion.slerp(this.base.get(node)!, 1 - weight);
    if (pose !== 'highFive') return;
    for (const finger of ['Index', 'Middle', 'Ring', 'Little'] as const) {
      for (const segment of ['Proximal', 'Intermediate', 'Distal'] as const) {
        const joint = this.vrm.humanoid.getNormalizedBoneNode(`${side}${finger}${segment}`);
        if (!joint) continue;
        this.save(joint);
        joint.quaternion.slerp(this.rotation.identity(), weight * 0.94);
      }
    }
  }

  update(delta: number, seated: boolean, handsBusy: boolean) {
    if (!this.hit) return;
    this.elapsed += delta;
    const t = this.elapsed;
    if (t >= 1.9) {
      this.cancel();
      return;
    }
    const { part, side } = this.hit;
    const s = side === 'left' ? 1 : -1;
    const intensity = (this.reduced ? 0.3 : 1) * (this.variation ? 0.88 : 1);
    const pulse = (a: number, b: number, c: number, d: number) =>
      smooth(t, a, b) * (1 - smooth(t, c, d));
    const soft = intensity * pulse(0, 0.31, 0.9, 1.65);
    const quick = intensity * pulse(0, 0.16, 0.29, 0.88);
    const nod = this.reduced ? 0 : Math.sin(t * 8) * soft;
    const reachWeight = this.reduced ? pulse(0, 0.62, 1.04, 1.84) : pulse(0, 0.39, 1.1, 1.79);
    const torso = handsBusy ? 0.18 : 1;
    const tilt = (x: number, y: number, z: number) => this.turn('head', x, y, z);
    switch (part) {
      case 'crown':
        tilt(0.19 * soft + 0.043 * nod, 0.06 * nod, -s * 0.19 * soft);
        this.turn('spine', 0.065 * soft * torso, 0, 0);
        this.closeEye('blink', pulse(0, 0.16, 0.62, 1.04) * 0.96);
        break;
      case 'cheek':
        tilt(-0.055 * quick, -s * 0.21 * soft, s * (0.23 * quick + 0.07 * soft));
        this.closeEye(side === 'left' ? 'blinkLeft' : 'blinkRight', pulse(0, 0.1, 0.38, 0.69));
        break;
      case 'shoulder':
        tilt(0.14 * soft, s * 0.43 * soft, -s * 0.12 * quick);
        if (!handsBusy) {
          this.turn(`${side}Shoulder`, 0, 0, s * 0.32 * quick);
          this.turn(`${side}UpperArm`, 0, 0, s * 0.18 * quick);
          this.turn('spine', 0, s * 0.16 * soft, 0);
        }
        break;
      case 'arm':
        tilt(0.17 * quick, s * 0.29 * soft, -s * 0.09 * soft);
        if (!handsBusy) this.moveHand(side, 'sleeve', soft);
        break;
      case 'hand':
        tilt(0.045 * nod, s * 0.1 * soft, s * 0.11 * soft);
        if (!handsBusy)
          this.moveHand(side, 'highFive', reachWeight, this.reduced ? 0 : Math.sin(13 * t));
        else tilt(0.15 * quick, s * 0.14 * quick, 0);
        break;
      case 'chest':
        this.turn('spine', -0.13 * quick * torso, -s * 0.12 * soft * torso, 0);
        tilt(-0.12 * quick + 0.1 * soft, -s * 0.16 * soft, 0);
        if (!handsBusy) this.moveHand(side, 'collar', reachWeight);
        break;
      case 'belly': {
        const giggle = this.reduced ? 0 : Math.sin(19 * t) * soft;
        this.turn('spine', (0.19 * soft + 0.038 * giggle) * torso, 0, 0.07 * s * soft * torso);
        tilt(-0.15 * soft + 0.055 * giggle, 0, 0.095 * nod);
        if (!handsBusy)
          for (const limb of ['left', 'right'] as const) {
            this.moveHand(limb, 'belly', reachWeight);
          }
        break;
      }
      case 'waist':
        this.turn('spine', 0, -s * 0.23 * soft * torso, s * 0.17 * quick * torso);
        tilt(0.1 * quick, s * 0.34 * soft, -s * 0.13 * soft);
        break;
      case 'leg':
        tilt(0.37 * soft, s * 0.24 * soft, 0);
        this.turn('spine', 0.115 * soft * torso, 0, 0);
        if (!seated) {
          this.turn(`${side}UpperLeg`, -0.21 * quick, 0, 0);
          this.turn(`${side}LowerLeg`, 0.38 * quick, 0, 0);
        }
        break;
      case 'foot': {
        const tap = intensity * (pulse(0, 0.22, 0.34, 0.63) + 0.72 * pulse(0.68, 0.88, 0.98, 1.31));
        tilt(0.23 * soft + 0.05 * nod, s * 0.13 * soft, 0);
        if (!seated) {
          this.turn(`${side}UpperLeg`, -0.35 * tap, 0, 0);
          this.turn(`${side}LowerLeg`, 0.61 * tap, 0, 0);
        }
        this.turn(`${side}Foot`, (seated ? -0.26 : -0.43) * tap, 0, 0);
        break;
      }
    }
    if (t < 0.22) {
      for (const [bone, offset] of this.outgoing) {
        this.save(bone);
        bone.quaternion.premultiply(this.rotation.identity().slerp(offset, 1 - smooth(t, 0, 0.22)));
      }
    } else this.outgoing.clear();
  }
}
