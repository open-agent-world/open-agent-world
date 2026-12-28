import { type VRM } from '@pixiv/three-vrm';
import { readFileSync, readdirSync } from 'node:fs';
import { QuaternionKeyframeTrack } from 'three';
import { describe, expect, it, vi } from 'vitest';

import * as vrma from '@/libs/VRMAnimation/loadVRMAnimation';
import { loadVRMAnimation, parseVRMA } from '@/libs/VRMAnimation/loadVRMAnimation';

import { importMotions } from './import';
import type { MotionIndex } from './index';
import { createJump, jumps } from './jump';
import { listLocalMotions, motionUrl, readLocalMotion, removeLocalMotion } from './local';

const index: MotionIndex = JSON.parse(readFileSync('public/vrma/index.json', 'utf8'));
const bytes = (file: string) => new Uint8Array(readFileSync('public' + file)).buffer;
function rewriteSample(edit: (json: any) => void) {
  const sample = bytes('/vrma/nod.vrma');
  const end = 20 + new DataView(sample).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(sample.slice(20, end)));
  edit(json);
  const raw = new TextEncoder().encode(JSON.stringify(json));
  const length = Math.ceil(raw.length / 4) * 4;
  const output = new Uint8Array(20 + length + sample.byteLength - end);
  new Uint32Array(output.buffer, 0, 5).set([0x46546c67, 2, output.length, length, 0x4e4f534a]);
  output.fill(32, 20, 20 + length);
  output.set(raw, 20);
  output.set(new Uint8Array(sample, end), 20 + length);
  return output.buffer;
}
const actor = {
  meta: { metaVersion: '1' },
  humanoid: {
    normalizedRestPose: { hips: { position: [0, 0.9, 0] } },
    getNormalizedBoneNode: (name: string) => ({ name }),
  },
} as unknown as VRM;

describe('VRMA library', () => {
  it('indexes every bundled motion exactly once with resolvable ids and durations', () => {
    const paths = readdirSync('public', { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.vrma$/i.test(name))
      .map((name) => '/' + name.replaceAll('\\', '/'));
    expect(index.clips.map((c) => c.file).sort()).toEqual(paths.sort());
    expect(index.counts.total).toBe(paths.length);
    expect(new Set(index.clips.map((c) => c.id)).size).toBe(paths.length);
    for (const c of index.clips) {
      expect(motionUrl(c.id)).toBe(c.file);
      expect(c.durationS).toBeGreaterThan(0);
    }
  });
  it('decodes every file and retargets finite tracks using rest hips and quaternion interpolation', async () => {
    for (const item of index.clips) {
      const [{ motion }] = await parseVRMA(bytes(item.file));
      const clip = motion.createAnimationClip(actor);
      expect(clip.tracks.length, item.file).toBeGreaterThan(0);
      expect(clip.validate(), item.file).toBe(true);
      expect(
        clip.tracks
          .filter((t) => t.name.endsWith('.quaternion'))
          .every((t) => t instanceof QuaternionKeyframeTrack),
        item.file,
      ).toBe(true);
      expect(
        clip.tracks.every((t) => t.values.every(Number.isFinite)),
        item.file,
      ).toBe(true);
    }
  }, 60000);
  it('imports mixed batches, de-duplicates by content, restores and removes local files', async () => {
    const sample = bytes('/vrma/happy.vrma');
    const file = (name: string, data: ArrayBuffer) =>
      ({ name, arrayBuffer: async () => data }) as File;
    const result = await importMotions(
      [
        file('开心.vrma', sample),
        file('bad.vrma', new ArrayBuffer(20)),
        file('copy.VRMA', sample),
        file('nod.vrma', bytes('/vrma/nod.vrma')),
      ],
      [],
    );
    expect(result.errors).toHaveLength(1);
    expect(result.skipped).toBe(1);
    expect(result.added).toHaveLength(2);
    expect(await listLocalMotions()).toHaveLength(2);
    const [first] = result.added;
    expect(first.clips[0].label).toBe('开心');
    const key = motionUrl(first.clips[0].id);
    expect((await loadVRMAnimation(key, actor))?.validate()).toBe(true);
    for (const record of result.added) await removeLocalMotion(record.id);
    await expect(readLocalMotion(key)).rejects.toThrow('找不到');
    expect(await listLocalMotions()).toHaveLength(0);
  });
  it('keeps multiple takes in one file and resolves the requested animation', async () => {
    const data = rewriteSample((json) => {
      const first = json.animations[0];
      json.animations.push({ ...first, name: 'second', channels: first.channels.slice(0, 1) });
    });
    const file = { name: 'two.vrma', arrayBuffer: async () => data } as File;
    const result = await importMotions([file], []);
    const saved = result.added[0];
    expect(saved.clips).toHaveLength(2);
    expect(saved.clips[1].label).toContain('second');
    const second = await loadVRMAnimation(saved.clips[1].file, actor);
    expect(second?.tracks).toHaveLength(1);
    expect((await importMotions([file], await listLocalMotions())).skipped).toBe(1);
    await removeLocalMotion(saved.id);
  });
  it('stores the complete bundled set in one import batch without loading all bytes at once', async () => {
    const files = index.clips.map(
      (item) =>
        ({
          name: item.id + '.vrma',
          arrayBuffer: async () => bytes(item.file),
        }) as File,
    );
    const result = await importMotions(files, []);
    try {
      expect(result.errors).toEqual([]);
      expect(result.added).toHaveLength(files.length);
      expect((await listLocalMotions()).flatMap((f) => f.clips)).toHaveLength(files.length);
    } finally {
      for (const file of result.added) await removeLocalMotion(file.id);
    }
  }, 60000);
  it('bridges both jumps through a continuous arc and a landing on the same rig', async () => {
    const loader = vi.spyOn(vrma, 'loadVRMAnimation').mockImplementation(async (url, rig) => {
      return (await parseVRMA(bytes(url)))[0].motion.createAnimationClip(rig);
    });
    try {
      for (const [i, item] of jumps.entries()) {
        const jump = await createJump(actor, i === 1);
        expect(jump.duration).toBeCloseTo(item.durationS!);
        expect(jump.validate()).toBe(true);
        const hip = jump.tracks.find((t) => t.name === 'hips.position')!;
        const heights = hip.values.filter((_, j) => j % 3 === 1);
        expect(Math.max(...heights)).toBeGreaterThan(1);
        expect(heights.at(-1)).toBeLessThan(0.96);
        expect(heights.every((y, j) => !j || Math.abs(y - heights[j - 1]) < 0.09)).toBe(true);
      }
    } finally {
      loader.mockRestore();
    }
  });
  it('allows partial skeletons, but rejects external resources and disguised models', async () => {
    const partial = rewriteSample((json) => {
      const bones = json.extensions.VRMC_vrm_animation.humanoid.humanBones;
      delete bones.hips;
    });
    expect((await parseVRMA(partial))[0].motion.humanoidTracks.rotation.size).toBeGreaterThan(0);
    const external = rewriteSample((json) => {
      json.buffers[0].uri = 'https://example.invalid/motion.bin';
    });
    await expect(parseVRMA(external)).rejects.toThrow('外部');
    const wrong = rewriteSample((json) => {
      delete json.extensions.VRMC_vrm_animation;
    });
    await expect(parseVRMA(wrong)).rejects.toThrow('VRMA');
  });
});
