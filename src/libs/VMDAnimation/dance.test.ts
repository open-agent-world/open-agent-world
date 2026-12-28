import { VRM, type VRMHumanBones, VRMHumanoid } from '@pixiv/three-vrm';
import { existsSync, readFileSync } from 'node:fs';
import { Group, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { MotionController } from '@/libs/emoteController/motionController';
import { buildHome } from '@/libs/environment/home';
import { homePlan } from '@/libs/environment/homePlan';
import { StageNavigator } from '@/libs/stageNav';
import type { Model } from '@/libs/vrmViewer/model';

import { bindToVRM, convert, fitDanceToRug } from './vmd2vrmanim.binding';

// Read only the authored bone hierarchy. No WebGL, textures or microphone needed.
const localModel = 'public/assets/agents/vidol-agent-lilia/model.vrm';
const hasDances = existsSync(localModel) && JSON.parse(
  readFileSync('public/assets/market/dances/index.json', 'utf8'),
).dances.every(({ src }: { src: string }) => existsSync('public' + decodeURIComponent(src)));
const danceTest = it.skipIf(!hasDances);

function testAvatar() {
  const model = readFileSync(existsSync(localModel) ? localModel : 'public/assets/agents/vidol-agent-sample-a/model.vrm');
  const gltf = JSON.parse(model.toString('utf8', 20, 20 + model.readUInt32LE(12)));
  const nodes: Object3D[] = gltf.nodes.map(
    (n: { name: string; translation?: number[]; rotation?: number[]; scale?: number[] }) => {
      const node = new Object3D();
      node.name = n.name;
      if (n.translation) node.position.fromArray(n.translation);
      if (n.rotation) node.quaternion.fromArray(n.rotation);
      if (n.scale) node.scale.fromArray(n.scale);
      return node;
    },
  );
  gltf.nodes.forEach((n: { children?: number[] }, i: number) =>
    n.children?.forEach((c) => nodes[i].add(nodes[c])),
  );
  const scene = new Group();
  for (const index of gltf.scenes[0].nodes) scene.add(nodes[index]);
  scene.updateMatrixWorld(true);
  const bones = {} as VRMHumanBones;
  for (const { bone, node } of gltf.extensions.VRM.humanoid.humanBones)
    bones[bone] = { node: nodes[node] };
  const humanoid = new VRMHumanoid(bones);
  scene.add(humanoid.normalizedHumanBonesRoot);
  return new VRM({ scene, humanoid, meta: { metaVersion: '0' } as VRM['meta'] });
}
function dance(id: string, vrm: VRM) {
  const index = JSON.parse(readFileSync('public/assets/market/dances/index.json', 'utf8'));
  const file = index.dances.find((d: { danceId: string }) => d.danceId === 'vidol-dance-' + id);
  const bytes = readFileSync('public' + decodeURIComponent(file.src));
  return convert(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), vrm);
}

describe('VMD dance retargeting', () => {
  danceTest('开心摇 lifts the left foot and bends the knee while the right foot supports the body, even after idle planting', () => {
    const vrm = testAvatar();
    const motion = new MotionController(vrm, new Object3D());
    motion.legIk.enabled = true;
    const clip = bindToVRM(dance('sample', vrm), vrm);
    for (let run = 0; run < 2; run++) {
      motion.playClip(clip, { loop: false, fadeS: 0 });
      motion.update(1 / 60);
      const bone = (name: 'leftFoot' | 'rightFoot' | 'leftLowerLeg') =>
        vrm.humanoid.getNormalizedBoneNode(name)!;
      const left = bone('leftFoot').getWorldPosition(new Vector3());
      const right = bone('rightFoot').getWorldPosition(new Vector3());
      expect(left.y - right.y).toBeGreaterThan(0.17);
      expect(Math.abs(bone('leftLowerLeg').quaternion.x)).toBeGreaterThan(0.35);
      expect(right.y).toBeCloseTo(0.085, 1);
      motion.stopMotion();
    }
  });
  danceTest('follows each foot with a separate shadow, fading the lifted foot', () => {
    const vrm = testAvatar();
    const motion = new MotionController(vrm, new Object3D());
    motion.playClip(bindToVRM(dance('sample', vrm), vrm), { loop: false, fadeS: 0 });
    motion.update(1 / 60);
    const home = buildHome('sunset');
    home.update(0, vrm.scene.position, false, vrm.humanoid);
    const left = home.root.getObjectByName('leftFootShadow');
    const right = home.root.getObjectByName('rightFootShadow');
    expect(right?.visible).toBe(true);
    const foot = vrm.humanoid.getNormalizedBoneNode('rightFoot')!.getWorldPosition(new Vector3());
    expect(right?.position.x).toBeCloseTo(foot.x);
    expect(right?.position.z).toBeCloseTo(foot.z);
    expect(left?.visible).toBe(false);
    home.update(1, vrm.scene.position, true);
    expect(right?.visible).toBe(false);
  });
  it('keeps both feet off the floor during a jump, then restores grounding when stopped', () => {
    const vrm = testAvatar();
    const motion = new MotionController(vrm, new Object3D());
    const y = vrm.humanoid.getNormalizedBoneNode('hips')!.position.y + 0.25;
    const clip = bindToVRM(
      {
        duration: 1,
        timelines: [{ name: 'hips', type: 'position', times: [0], values: [0, y, 0] }],
      },
      vrm,
    );
    motion.legIk.enabled = true;
    motion.playClip(clip, { loop: false, fadeS: 0 });
    for (let frame = 0; frame < 12; frame++) motion.update(1 / 60);
    const height = () =>
      vrm.humanoid.getNormalizedBoneNode('rightFoot')!.getWorldPosition(new Vector3()).y;
    expect(height()).toBeGreaterThan(0.3);
    motion.stopMotion();
    for (let frame = 0; frame < 30; frame++) motion.update(1 / 60);
    expect(height()).toBeLessThan(0.12);
  });
  danceTest('叮叮当当 transfers groove motion when the center track is stationary', () => {
    const data = dance('dingdingdangdhang', testAvatar());
    const hips = data.timelines.find((t) => t.name === 'hips' && t.type === 'position')!;
    const y = hips.values.filter((_, i) => i % 3 === 1);
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.25);
  });
  danceTest('书记舞 preserves keyed knee bends instead of following its empty IK tracks', () => {
    const data = dance('shujiwu', testAvatar());
    const knee = data.timelines.find((t) => t.name === 'leftLowerLeg' && t.type === 'rotation')!;
    expect(Math.max(...knee.values.filter((_, i) => i % 4 === 0).map(Math.abs))).toBeGreaterThan(
      0.88,
    );
    expect(knee.values[0]).toBeCloseTo(-0.16, 2);
  });
  danceTest('does not use a previous animation as the bind pose', () => {
    const vrm = testAvatar();
    const hips = vrm.humanoid.getNormalizedBoneNode('hips')!;
    const a = dance('sample', vrm);
    hips.position.set(0.15, 0.45, -0.28);
    hips.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.5);
    const b = dance('sample', vrm);
    const first = (data: typeof a) =>
      data.timelines.find((t) => t.name === 'hips' && t.type === 'position')!.values.slice(0, 3);
    expect(first(b)).toEqual(first(a));
    expect(hips.position.y).toBe(0.45);
  });
  danceTest.each(['gokuraku', 'last-surprise'])(
    'keeps %s on the rug with local footwork and a neutral starting point',
    (id) => {
      const vrm = testAvatar();
      const data = dance(id, vrm);
      const original = bindToVRM(data, vrm);
      const raw = original.tracks.find((t) => t.name.endsWith('.position'))!;
      const radius = (v: Float32Array) =>
        Array.from(raw.times, (_, i) => Math.hypot(v[3 * i], v[3 * i + 2]));
      expect(Math.max(...radius(raw.values))).toBeGreaterThan(1);
      const fitted = fitDanceToRug(original);
      const hips = fitted.tracks.find((t) => t.name === raw.name)!;
      const radii = radius(hips.values);
      expect(Math.max(...radius(raw.values))).toBeGreaterThan(1);
      expect(fitDanceToRug(original)).toBe(fitted);
      expect(radii[0]).toBeLessThan(0.01);
      expect(Math.max(...radii)).toBeGreaterThan(0.15);
      expect(Math.max(...radii)).toBeLessThan(0.85);
      const shin = data.timelines.find((t) => t.name === 'leftLowerLeg' && t.type === 'rotation')!;
      expect(Math.max(...shin.values.filter((_, i) => i % 4 === 0).map(Math.abs))).toBeGreaterThan(
        0.45,
      );
      expect(data.timelines.every((t) => t.values.every(Number.isFinite))).toBe(true);
    },
  );
  it('preserves local weight shifts after a long stride away from center', () => {
    const vrm = testAvatar();
    const x = Array.from({ length: 120 }, (_, i) =>
      i < 30 ? i / 30 : 1 + 0.08 * Math.sin((i * Math.PI) / 10),
    );
    const clip = bindToVRM(
      {
        duration: 4,
        timelines: [
          {
            name: 'hips',
            type: 'position',
            times: x.map((_, i) => i / 30),
            values: x.flatMap((v) => [v, 0.9, 0]),
          },
        ],
      },
      vrm,
    );
    const fitted = fitDanceToRug(clip).tracks[0].values;
    expect(fitted[3 * 65] - fitted[3 * 75]).toBeCloseTo(0.16, 2);
  });
  it('switches stage travel in mid-song without restarting the choreography', () => {
    const vrm = testAvatar();
    const motion = new MotionController(vrm, new Object3D());
    const clip = bindToVRM(
      {
        duration: 3,
        timelines: [
          {
            name: 'hips',
            type: 'position',
            times: [0, 1, 2, 3],
            values: [1, 0.8, 0, 1.1, 0.9, 0, 1.2, 1, 0, 1.3, 1.1, 0],
          },
        ],
      },
      vrm,
    );
    const hips = vrm.humanoid.getNormalizedBoneNode('hips')!;
    motion.playClip(clip, { loop: false });
    motion.update(1);
    expect(hips.position.x).toBeCloseTo(1.1);
    motion.setDanceOnRug(true);
    motion.update(0.1);
    expect(hips.position.x).toBeCloseTo(0.11);
    expect(hips.position.y).toBeCloseTo(0.91);
    motion.setDanceOnRug(false);
    motion.update(0.1);
    expect(hips.position.x).toBeCloseTo(1.12);
    expect(hips.position.y).toBeCloseTo(0.92);
  });
  it('starts in the center of the rug facing forward, including after sitting with movement locked', () => {
    const navRoot = new Group();
    navRoot.position.set(-1.18, 0, -1.15);
    navRoot.rotation.y = 1.9;
    const nav = new StageNavigator(
      { navRoot, setSeated: () => {} } as unknown as Model,
      new Group(),
    );
    nav.setEnvironment(homePlan);
    nav.sitting = true;
    nav.movementLocked = true;
    nav.prepareDance();
    expect(navRoot.position.toArray()).toEqual([0, 0, 0.46]);
    expect(navRoot.quaternion.angleTo(new Quaternion())).toBeLessThan(0.001);
    expect(nav.sitting).toBe(false);
    expect(nav.movementLocked).toBe(true);
  });
});
