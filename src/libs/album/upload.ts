import { z } from 'zod';

import { AlbumError, type AlbumShot, maxPngBytes, maxThumbBytes } from './model';

export const shotId = z.string().regex(/^[\w-]{1,80}$/);
const label = z.string().trim().min(1).max(160);
export const shotSchema = z
  .object({
    id: shotId,
    characterId: z.string().min(1).max(512),
    name: label,
    location: label,
    hour: z.number().min(0).lt(24).optional(),
    sky: label,
    weather: label.optional(),
    source: z.enum(['manual', 'partner']),
    createdAt: z.number().int().min(0).max(253_402_214_400_000),
  })
  .strict();

const maxRequest = maxPngBytes + maxThumbBytes + 64 * 1024;
const invalid = () => new AlbumError('照片或拍摄信息无效，请重新拍摄', 400);
const tooLarge = () => new AlbumError('照片或缩略图过大，请重新拍摄', 413);

async function formData(request: Request) {
  const type = request.headers.get('content-type') || '';
  if (!request.body || !/^multipart\/form-data;\s*boundary=/i.test(type)) throw invalid();
  if (Number(request.headers.get('content-length')) > maxRequest) throw tooLarge();
  // Bound the actual stream too, including uploads without a Content-Length.
  let size = 0;
  const stream = request.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > maxRequest) throw tooLarge();
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(stream, { headers: { 'Content-Type': type } }).formData().catch(() => {
    throw size > maxRequest ? tooLarge() : invalid();
  });
}

// Check the container and pixel bounds before storing or decoding an image.
export function validatePng(bytes: Buffer, thumb: boolean) {
  if (
    bytes.length < 57 ||
    bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString('latin1', 12, 16) !== 'IHDR'
  )
    throw invalid();
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || Math.max(width, height) > (thumb ? 480 : 4096)) throw invalid();

  let hasPixels = false;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const chunk = bytes.toString('latin1', offset + 4, offset + 8);
    offset += length + 12;
    if (chunk === 'IDAT' && length) hasPixels = true;
    if (chunk === 'IEND' && !length && offset === bytes.length && hasPixels) return bytes;
  }
  throw invalid();
}

async function image(file: string | Blob | null, thumb: boolean) {
  if (!file || typeof file === 'string' || file.type !== 'image/png') throw invalid();
  if (file.size > (thumb ? maxThumbBytes : maxPngBytes)) throw tooLarge();
  return validatePng(Buffer.from(await file.arrayBuffer()), thumb);
}

export async function readUpload(request: Request) {
  const data = await formData(request);
  const fields = [...data.keys()];
  if (
    new Set(fields).size !== fields.length ||
    fields.some((key) => !['shot', 'png', 'thumb'].includes(key))
  )
    throw invalid();
  const json = data.get('shot');
  if (typeof json !== 'string' || json.length > 8192) throw invalid();
  let shot: AlbumShot;
  try {
    shot = shotSchema.parse(JSON.parse(json)) as AlbumShot;
  } catch {
    throw invalid();
  }
  return {
    shot,
    png: await image(data.get('png'), false),
    thumb: data.has('thumb') ? await image(data.get('thumb'), true) : undefined,
  };
}
