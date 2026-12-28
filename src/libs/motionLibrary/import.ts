import { parseVRMA } from '@/libs/VRMAnimation/loadVRMAnimation';
import { assetKey } from '@/libs/localAssets';

import { type LocalMotionFile, localPrefix, saveLocalMotion } from './local';

export interface ImportProgress {
  processed: number;
  added: LocalMotionFile[];
  skipped: number;
  errors: string[];
}

export async function importMotions(
  files: File[],
  stored: LocalMotionFile[],
  progress?: (state: ImportProgress) => void,
) {
  const known = new Set(stored.map((file) => file.id));
  const result: ImportProgress = { processed: 0, added: [], skipped: 0, errors: [] };
  // Decode one file at a time. A long dance can be several times larger in memory.
  for (const source of files) {
    try {
      if (!/\.vrma$/i.test(source.name)) throw new Error('请选择 .vrma 文件');
      const bytes = await source.arrayBuffer();
      const id = localPrefix + (await assetKey(bytes));
      if (known.has(id)) {
        result.skipped++;
        continue;
      }
      const takes = await parseVRMA(bytes);
      const base = source.name.slice(0, -5).trim() || '新动作';
      const file: LocalMotionFile = {
        id,
        name: source.name,
        clips: takes.map(({ motion, name }, i) => ({
          id: id + ':' + i,
          file: id + ':' + i,
          domain: 'face',
          category: 'local',
          family: 'local',
          durationS: motion.duration,
          loop: false,
          label: takes.length > 1 ? base + ' · ' + (i + 1) + (name ? ' ' + name : '') : base,
        })),
      };
      await saveLocalMotion(file, bytes);
      known.add(id);
      result.added.push(file);
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'QuotaExceededError'
          ? '本机存储空间不足'
          : error instanceof Error && /[\u4e00-\u9fa5]/.test(error.message)
            ? error.message
            : '读取失败，请检查文件格式和本机存储权限';
      result.errors.push(source.name + ' · ' + reason);
    } finally {
      result.processed++;
      progress?.({ ...result, added: [...result.added], errors: [...result.errors] });
    }
  }
  return result;
}
