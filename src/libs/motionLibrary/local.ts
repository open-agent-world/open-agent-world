import { isPreview } from '@/libs/dialogue/preview';
import { assetStore } from '@/libs/localAssets';

import type { MotionClipMeta } from './index';

const transaction = assetStore('StarhomeVRMA', 'catalog', 'files');
export interface LocalMotionFile {
  id: string;
  name: string;
  clips: MotionClipMeta[];
}
const preview = new Map<string, { file: LocalMotionFile; bytes: ArrayBuffer }>();
export const localPrefix = 'local-vrma:';

export function motionUrl(id: string) {
  if (id.startsWith(localPrefix)) return id;
  return id === 'idle_loop' ? '/idle_loop.vrma' : '/vrma/' + id + '.vrma';
}

export function listLocalMotions(): Promise<LocalMotionFile[]> {
  return isPreview()
    ? Promise.resolve([...preview.values()].map((v) => v.file))
    : transaction<LocalMotionFile[]>('readonly', (tx) => tx.objectStore('catalog').getAll());
}

export async function readLocalMotion(key: string) {
  const id = key.slice(0, key.lastIndexOf(':'));
  const index = Number(key.slice(key.lastIndexOf(':') + 1));
  const bytes = isPreview()
    ? preview.get(id)?.bytes
    : await transaction<ArrayBuffer | undefined>('readonly', (tx) =>
        tx.objectStore('files').get(id),
      );
  if (!bytes) throw new Error('找不到本机动作，请重新导入');
  return { bytes, index };
}

export async function saveLocalMotion(file: LocalMotionFile, bytes: ArrayBuffer) {
  if (isPreview()) {
    preview.set(file.id, { file, bytes });
    return;
  }
  await transaction('readwrite', (tx) => {
    tx.objectStore('files').put(bytes, file.id);
    return tx.objectStore('catalog').put(file);
  });
}

export async function removeLocalMotion(id: string) {
  if (isPreview()) {
    preview.delete(id);
    return;
  }
  await transaction('readwrite', (tx) => {
    tx.objectStore('files').delete(id);
    return tx.objectStore('catalog').delete(id);
  });
}
