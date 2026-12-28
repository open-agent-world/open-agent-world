import type { VRM } from '@pixiv/three-vrm';

import { isPreview } from '@/libs/dialogue/preview';
import { assetKey, assetStore, readEmbeddedGlb } from '@/libs/localAssets';
import type { Character } from '@/types/character';

const prefix = 'local-vrm:';
export const isLocalVrm = (id: string) => id.startsWith(prefix);
export const partnerNameLimit = 28; // Same UTF-16 limit as the dialogue API.
export const partnerName = (value: string) =>
  value
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, partnerNameLimit)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim();

export async function inspectVrm(filename: string, bytes: ArrayBuffer) {
  if (!/\.vrm$/i.test(filename)) throw new Error('请选择 .vrm 格式的模型文件');
  const invalid = new Error('文件损坏或缺少 VRM 人形骨架，请检查模型');
  const json = readEmbeddedGlb(bytes, invalid);
  const vrm = json?.extensions?.VRMC_vrm ?? json?.extensions?.VRM;
  if (!vrm?.meta || !vrm?.humanoid) throw invalid;
  const title = vrm.meta.name ?? vrm.meta.title;
  const name =
    (typeof title === 'string' && title.trim()) || filename.slice(0, -4).trim() || '新伙伴';
  const key = await assetKey(bytes);
  return { id: prefix + key, name: partnerName(name) || '新伙伴' };
}

// Convert only the embedded portrait to a small, persistent image. Never store a blob: URL.
export function vrmAvatar(meta: VRM['meta']): string {
  const image = meta.metaVersion === '0' ? meta.texture?.image : meta.thumbnailImage;
  const fallback = '/vrm-avatar.svg';
  if (!image?.width || !image?.height) return fallback;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 144;
    const context = canvas.getContext('2d');
    if (!context) return fallback;
    const size = Math.min(image.width, image.height);
    context.drawImage(
      image,
      (image.width - size) / 2,
      (image.height - size) / 2,
      size,
      size,
      0,
      0,
      144,
      144,
    );
    return canvas.toDataURL('image/webp', 0.88);
  } catch {
    return fallback;
  }
}

// Store the catalog and model bytes in one transaction. Opening the picker reads
// only the small catalog, even when many large models have been imported.
const transaction = assetStore('StarhomeVRM', 'partners', 'models');
const previewLibrary = new Map<string, { character: Character; bytes: ArrayBuffer }>();
export const listLocalVrms = () =>
  isPreview()
    ? Promise.resolve([...previewLibrary.values()].map((v) => v.character))
    : transaction<Character[]>('readonly', (tx) => tx.objectStore('partners').getAll());

export async function readLocalVrm(id: string) {
  const bytes = isPreview()
    ? previewLibrary.get(id)?.bytes
    : await transaction<ArrayBuffer | undefined>('readonly', (tx) =>
        tx.objectStore('models').get(id),
      );
  if (!bytes) throw new Error('找不到本地模型，请重新导入');
  return bytes;
}

export const localVrmProfile = (id: string) =>
  isPreview()
    ? Promise.resolve(previewLibrary.get(id)?.character)
    : transaction<Character | undefined>('readonly', (tx) => tx.objectStore('partners').get(id));

export async function saveLocalVrm(character: Character, bytes?: ArrayBuffer) {
  if (!isLocalVrm(character.id)) throw new Error('模型标识无效');
  if (isPreview()) {
    const data = bytes ?? previewLibrary.get(character.id)?.bytes;
    if (!data) throw new Error('请重新导入模型');
    previewLibrary.set(character.id, { character, bytes: data });
    return;
  }
  await transaction('readwrite', (tx) => {
    if (bytes) tx.objectStore('models').put(bytes, character.id);
    return tx.objectStore('partners').put(character);
  });
}

export async function removeLocalVrm(id: string) {
  if (!isLocalVrm(id)) throw new Error('只能移除导入的模型');
  if (isPreview()) {
    previewLibrary.delete(id);
    return;
  }
  await transaction('readwrite', (tx) => {
    tx.objectStore('models').delete(id);
    return tx.objectStore('partners').delete(id);
  });
}
