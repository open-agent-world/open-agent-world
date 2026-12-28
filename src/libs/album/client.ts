import { AlbumError, type AlbumShot, maxPngBytes } from './model';

const endpoint = '/api/album';

export function shotUrl(id: string, thumb = false): string {
  return endpoint + '?id=' + encodeURIComponent(id) + (thumb ? '&thumb=1' : '');
}

async function request<T>(
  url: string,
  options?: { body?: FormData; method: 'POST' | 'DELETE' },
): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    ...options,
  }).catch(() => {
    throw new AlbumError('无法连接本机相册，请检查小屋服务后重试', 0);
  });
  const result = await res.json().catch(() => undefined);
  if (!res.ok || !result)
    throw new AlbumError(result?.error || '本机相册暂时不可用，请重试', res.status);
  return result;
}

// Keep the original Blob unchanged. If the browser cannot make a preview, the
// server will serve the original for this shot's thumbnail as well.
async function thumbnail(png: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(png);
  try {
    const ratio = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png');
    });
  } finally {
    bitmap.close();
  }
}

export async function saveShot(shot: AlbumShot, png: Blob): Promise<AlbumShot> {
  if (png.type !== 'image/png' || !png.size) throw new AlbumError('照片格式有误，请重新拍摄', 400);
  if (png.size > maxPngBytes) throw new AlbumError('照片超过 64 MB，无法存入相册', 413);
  const body = new FormData();
  body.append('shot', JSON.stringify(shot));
  body.append('png', png, 'photo.png');
  const thumb = await thumbnail(png).catch(() => null);
  if (thumb) body.append('thumb', thumb, 'thumb.png');
  const saved = await request<AlbumShot>(endpoint, { body, method: 'POST' });
  window.dispatchEvent(new Event('album:changed'));
  return saved;
}

export function listShots(): Promise<AlbumShot[]> {
  return request(endpoint);
}

export async function deleteShot(id: string): Promise<void> {
  await request(shotUrl(id), { method: 'DELETE' });
  window.dispatchEvent(new Event('album:changed'));
}

export { AlbumError, type AlbumShot } from './model';
