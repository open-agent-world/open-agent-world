import { readFileSync } from 'node:fs';
import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';

import { defaultCharacter } from '@/constants/characters';
import { characterSelectors, useCharacterStore } from '@/store/character';
import { GenderEnum } from '@/types/character';

import { inspectVrm, listLocalVrms, readLocalVrm, removeLocalVrm, saveLocalVrm } from './localVrm';
import { Model } from './model';

function modelFile() {
  const file = readFileSync('public/assets/agents/vidol-agent-sample-a/model.vrm');
  return new Uint8Array(file).buffer;
}

function container(json: object) {
  const text = JSON.stringify(json);
  const payload = new TextEncoder().encode(
    text + ' '.repeat((4 - (new TextEncoder().encode(text).length % 4)) % 4),
  );
  const bytes = new ArrayBuffer(payload.length + 20);
  new Uint32Array(bytes, 0, 5).set([0x46546c67, 2, bytes.byteLength, payload.length, 0x4e4f534a]);
  new Uint8Array(bytes, 20).set(payload);
  return bytes;
}

describe('local VRM library', () => {
  it('loads a VRM 1.0 humanoid with its native forward axis', async () => {
    const nodes: { name: string; children: number[]; translation: number[] }[] = [];
    function bone(name: string, parent: number, x: number, y: number) {
      const index = nodes.push({ name, children: [], translation: [x, y, 0] }) - 1;
      if (parent >= 0) nodes[parent].children.push(index);
      return index;
    }
    const hips = bone('hips', -1, 0, 0.9);
    const spine = bone('spine', hips, 0, 0.25);
    bone('head', spine, 0, 0.35);
    for (const side of ['left', 'right']) {
      const x = side === 'left' ? 1 : -1;
      const arm = bone(side + 'UpperArm', spine, x * 0.17, 0.21);
      const elbow = bone(side + 'LowerArm', arm, x * 0.26, 0);
      bone(side + 'Hand', elbow, x * 0.25, 0);
      const thigh = bone(side + 'UpperLeg', hips, x * 0.08, -0.04);
      const knee = bone(side + 'LowerLeg', thigh, 0, -0.38);
      bone(side + 'Foot', knee, 0, -0.4);
    }
    const humanBones = Object.fromEntries(nodes.map(({ name }, node) => [name, { node }]));
    const model = new Model(new Object3D());
    await model.loadVRM(
      container({
        asset: { version: '2.0' },
        nodes,
        scenes: [{ nodes: [0] }],
        scene: 0,
        extensionsUsed: ['VRMC_vrm'],
        extensions: {
          VRMC_vrm: {
            specVersion: '1.0',
            meta: {
              name: '测试',
              authors: ['fixture'],
              licenseUrl: 'https://vrm.dev/licenses/1.0/',
            },
            humanoid: { humanBones },
          },
        },
      }),
    );
    expect(model.vrm?.meta.metaVersion).toBe('1');
    expect(model.vrm?.scene.rotation.y).toBeCloseTo(0);
    expect(model.hipsHeight()).toBeCloseTo(0.9);
    model.unLoadVrm();
  });
  it('fits long partner names to the dialogue API without splitting emoji', async () => {
    const long = '星'.repeat(27) + '🌙XYZ';
    const info = await inspectVrm(
      'file.vrm',
      container({ extensions: { VRMC_vrm: { meta: { name: long }, humanoid: {} } } }),
    );
    expect(info.name).toBe('星'.repeat(27));
  });
  it('reads both VRM headers, ignoring filename case and preserving model identity across renames', async () => {
    const bytes = modelFile();
    const info = await inspectVrm('sample.VRM', bytes);
    expect(info.name).toBe('AvatarSample_A');
    expect(info.id).toMatch(/^local-vrm:/);
    expect((await inspectVrm('renamed.vrm', bytes)).id).toBe(info.id);
    const one = await inspectVrm(
      '云朵.vrm',
      container({ extensions: { VRMC_vrm: { meta: { name: ' ' }, humanoid: {} } } }),
    );
    expect(one.name).toBe('云朵');
    expect(one.id).not.toBe(info.id);
  });
  it('rejects corrupt files, non-VRM files, and content that would fetch external data', async () => {
    await expect(inspectVrm('fake.vrm', new ArrayBuffer(3))).rejects.toThrow('VRM');
    await expect(inspectVrm('wrong.glb', modelFile())).rejects.toThrow('.vrm');
    await expect(inspectVrm('fake.vrm', container({ asset: { version: '2.0' } }))).rejects.toThrow(
      'VRM',
    );
    const external = container({
      extensions: { VRM: { meta: {}, humanoid: {} } },
      images: [{ uri: 'https://example.invalid/texture.png' }],
    });
    await expect(inspectVrm('remote.vrm', external)).rejects.toThrow('外部');
  });
  it('restores the exact bytes, deduplicates imports, keeps the chosen partner and falls back on removal', async () => {
    const bytes = modelFile();
    const { name, id } = await inspectVrm('model.vrm', bytes);
    const partner = {
      name,
      id,
      modelUrl: id,
      gender: GenderEnum.FEMALE,
      avatar: '/vrm-avatar.svg',
      cover: '/vrm-avatar.svg',
    };
    await saveLocalVrm(partner, bytes);
    await saveLocalVrm(partner, bytes);
    expect(await listLocalVrms()).toEqual([partner]);
    expect(Buffer.from(await readLocalVrm(id)).equals(new Uint8Array(bytes))).toBe(true);
    const state = () => useCharacterStore.getState();
    state().addLocalCharacter(partner);
    state().addLocalCharacter(partner);
    expect(state().localCharacters).toHaveLength(1);
    expect(characterSelectors.currentCharacter(state())).toEqual(partner);
    state().setCurrentCharacterId(defaultCharacter.id);
    useCharacterStore.setState({ localCharacters: [] });
    await state().restoreLibrary();
    expect(state().localCharacters).toEqual([partner]);
    state().setCurrentCharacterId(id);
    expect(characterSelectors.currentCharacterId(state())).toBe(id);
    await state().updateLocalCharacter(id, '  小星  ', GenderEnum.MALE);
    expect(characterSelectors.currentCharacter(state()).name).toBe('小星');
    expect(await listLocalVrms()).toEqual([{ ...partner, name: '小星', gender: GenderEnum.MALE }]);
    await state().removeLocalCharacter(id);
    expect(characterSelectors.currentCharacter(state())).toEqual(defaultCharacter);
    expect(await listLocalVrms()).toEqual([]);
    await expect(readLocalVrm(id)).rejects.toThrow('模型');
    await expect(removeLocalVrm(defaultCharacter.id)).rejects.toThrow();
  });
});
