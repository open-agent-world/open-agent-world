import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

import { AlbumError, type AlbumShot, maxPngBytes, maxThumbBytes } from './model';
import { shotSchema, validatePng } from './upload';

// Share the underlying bytes between Node buffers and Web API responses.
const view = (bytes: Buffer) =>
  new Uint8Array(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength);
const hash = (value: string | Buffer) =>
  createHash('sha256')
    .update(typeof value === 'string' ? value : view(value))
    .digest('hex');
const suffix = (id: string) => '-' + hash(id).slice(0, 20);
const sidecar = (path: string) => path.slice(0, -4) + '.json';
const json = (entry: PhotoRecord) => Buffer.from(JSON.stringify(entry));
const samePhoto = (a: PhotoRecord, b: PhotoRecord) =>
  JSON.stringify({ ...a, preview: undefined }) === JSON.stringify({ ...b, preview: undefined });
const missing = () => new AlbumError('没有找到这张照片，文件可能已移动', 404);
const conflict = () => new AlbumError('照片编号冲突或文件已更改，已保留现有文件', 409);
const unsafe = () => new AlbumError('相册路径或记录异常，请检查本机图片文件夹', 409);
const code = (error: unknown) => (error as { code?: string })?.code;

function folderLabel(name: string) {
  const label = name.replaceAll(/[^\p{L}\p{M}\p{N}\p{Extended_Pictographic} _-]/gu, '_');
  return [...label].slice(0, 32).join('').trim() || '伙伴';
}

const pad = (n: number) => String(n).padStart(2, '0');
function localDay(at: number) {
  const date = new Date(at);
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

const digest = z.string().regex(/^[\da-f]{64}$/);
const recordSchema = z
  .object({
    shot: shotSchema,
    label: z.string().refine((value) => folderLabel(value) === value),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    original: digest,
    bytes: z.number().int().positive().max(maxPngBytes),
    preview: digest.optional(),
  })
  .strict();
type PhotoRecord = z.infer<typeof recordSchema> & { shot: AlbumShot };

async function stat(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (code(error) !== 'ENOENT') throw error;
  }
}

// Inspect each component before descending. In particular, never traverse
// Windows junctions or symlinks, including ones introduced after a save.
async function directory(path: string, create: boolean) {
  if (create)
    await mkdir(path).catch((error) => {
      if (code(error) !== 'EEXIST') throw error;
    });
  const info = await stat(path);
  if (!info) return false;
  if (!info.isDirectory() || info.isSymbolicLink()) throw unsafe();
  return true;
}

async function regularFile(path: string, limit: number) {
  const info = await stat(path);
  if (!info) return;
  if (!info.isFile() || info.isSymbolicLink() || info.size > limit) throw unsafe();
  return info;
}

// Only the thumbnail digest in our disposable index may be refreshed in place.
// Hard links publish all other files atomically without overwriting a destination.
async function publish(target: string, data: Buffer, written: string[] = [], refreshIndex = false) {
  const temp = target + '.' + randomUUID() + '.tmp';
  let owned = true;
  try {
    await writeFile(temp, view(data), { flag: 'wx', flush: true }).catch((error) => {
      if (code(error) === 'EEXIST') owned = false;
      throw error;
    });
    if (refreshIndex) await rename(temp, target);
    else await link(temp, target);
    written.push(target);
  } finally {
    if (owned) await unlink(temp).catch(() => {});
  }
}

async function readRecord(file: string) {
  if (!(await regularFile(file, 32 * 1024))) return;
  const text = await readFile(file, 'utf8');
  try {
    return recordSchema.parse(JSON.parse(text)) as PhotoRecord;
  } catch {
    throw unsafe();
  }
}

// Enumerate just the album's three known levels. Never recurse through arbitrary
// folders, follow links, or build a path from an unvalidated JSON field.
async function* photoRecords(root: string) {
  for (const partner of await readdir(root, { withFileTypes: true })) {
    if (!partner.isDirectory() || !/-[\da-f]{20}$/.test(partner.name)) continue;
    const label = partner.name.slice(0, -21);
    if (folderLabel(label) !== label) continue;
    const folder = join(root, partner.name);
    if (!(await directory(folder, false))) continue;
    for (const date of await readdir(folder, { withFileTypes: true })) {
      if (!date.isDirectory() || !/^\d{4}-\d{2}-\d{2}$/.test(date.name)) continue;
      const day = join(folder, date.name);
      if (!(await directory(day, false))) continue;
      for (const file of await readdir(day, { withFileTypes: true })) {
        if (file.isFile() && /^\d{1,15}-[\da-f]{20}\.json$/.test(file.name))
          yield join(day, file.name);
      }
    }
  }
}

export class LocalAlbum {
  private readonly pictures: string;
  private readonly root: string;
  private readonly index: string;
  private queue = Promise.resolve();
  private initialized = false;
  private restoring?: Promise<void>;

  constructor(home: string) {
    this.pictures = join(home, 'Pictures');
    this.root = join(this.pictures, '星灯小屋');
    this.index = join(this.root, '.album');
  }

  private async ready(create = false) {
    if (!(await directory(this.pictures, create)) || !(await directory(this.root, create)))
      return false;
    // Reconcile once after startup and again if the index folder disappears.
    if (!this.initialized || !(await directory(this.index, false))) {
      this.initialized = false;
      this.restoring ??= this.restore().finally(() => {
        this.restoring = undefined;
      });
      await this.restoring;
      this.initialized = true;
    } else if (this.restoring) await this.restoring;
    return true;
  }

  private async restore() {
    await directory(this.index, true);
    const indexed = new Set(await readdir(this.index));
    for await (const record of photoRecords(this.root)) {
      try {
        const entry = await readRecord(record);
        if (!entry) continue;
        const file = hash(entry.shot.id) + '.json';
        if (indexed.has(file)) continue;
        const path = await this.original(entry);
        if (sidecar(path) !== record) continue;
        const info = await regularFile(path, maxPngBytes);
        if (info?.size !== entry.bytes) continue;
        const bytes = validatePng(await readFile(path), false);
        if (hash(bytes) !== entry.original) continue;
        await publish(join(this.index, file), json(entry));
        indexed.add(file);
      } catch (error) {
        // One broken or stale sidecar must not prevent other photos recovering.
        if (!(error instanceof AlbumError) && !['EEXIST', 'ENOENT'].includes(code(error)))
          throw error;
      }
    }
  }

  private async record(key: string) {
    const entry = await readRecord(join(this.index, key + '.json'));
    if (entry && hash(entry.shot.id) !== key) throw unsafe();
    return entry;
  }

  private async original(entry: PhotoRecord, create = false) {
    const { shot, label, day } = entry;
    const partner = join(this.root, label + suffix(shot.characterId));
    const folder = join(partner, day);
    if (!(await directory(partner, create)) || !(await directory(folder, create))) throw missing();
    return join(folder, String(shot.createdAt) + suffix(shot.id) + '.png');
  }

  private async lookup(id: string) {
    if (!(await this.ready())) throw missing();
    const entry = await this.record(hash(id));
    if (!entry || entry.shot.id !== id) throw missing();
    return entry;
  }

  async list(): Promise<AlbumShot[]> {
    if (!(await this.ready())) return [];
    const entries = await readdir(this.index);
    const files = entries.filter((file) => /^[\da-f]{64}\.json$/.test(file));
    const shots: AlbumShot[] = [];
    // Bound file descriptors and skip individual stale records without losing
    // the rest of the library. Listing never reads the full-size images.
    const collect = async (file: string) => {
      try {
        const entry = await this.record(file.slice(0, -5));
        if (!entry) return;
        const info = await regularFile(await this.original(entry), maxPngBytes);
        if (info?.size === entry.bytes) shots.push(entry.shot);
      } catch (error) {
        if (!(error instanceof AlbumError) && code(error) !== 'ENOENT') throw error;
      }
    };
    for (let i = 0; i < files.length; i += 16)
      await Promise.all(files.slice(i, i + 16).map(collect));
    return shots.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }

  image(id: string, thumb: boolean) {
    // At most one 4K decode at a time, including after a complete index loss.
    return thumb ? this.serialize(() => this.loadImage(id, true)) : this.loadImage(id, false);
  }

  private async loadImage(id: string, thumb: boolean) {
    const entry = await this.lookup(id);
    const path = await this.original(entry);
    const info = await regularFile(path, maxPngBytes);
    if (!info) throw missing();
    if (info.size !== entry.bytes) throw conflict();
    const key = hash(id);
    const preview = join(this.index, key + '.png');
    const cached = thumb && (await regularFile(preview, maxThumbBytes));
    if (cached && entry.preview) {
      const bytes = await readFile(preview);
      if (hash(bytes) === entry.preview) return view(bytes);
    }
    const bytes = await readFile(path);
    if (hash(bytes) !== entry.original) throw conflict();
    if (thumb && !cached) {
      // The browser normally supplies this image. Use the WASM codecs bundled
      // with Next 14 only for repairs, loading their assets relative to Next.
      const written: string[] = [];
      try {
        validatePng(bytes, false);
        const { decodeBuffer, resize, encodePng } = await import(
          /* webpackIgnore: true */ 'next/dist/server/lib/squoosh/impl.js'
        );
        const image = await decodeBuffer(bytes);
        const ratio = Math.min(1, 480 / Math.max(image.width, image.height));
        const scaled = await resize({
          image,
          width: Math.max(1, Math.round(image.width * ratio)),
          height: Math.max(1, Math.round(image.height * ratio)),
        });
        const encoded = await encodePng(scaled);
        const small = Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength);
        if (small.length > maxThumbBytes) return view(bytes);
        const current = await this.record(key);
        if (!current || !samePhoto(entry, current)) return view(bytes);
        await publish(preview, small, written);
        const updated = json({ ...entry, preview: hash(small) });
        await publish(join(this.index, key + '.json'), updated, [], true);
        return view(small);
      } catch {
        // Missing codec or full disk must never prevent opening the original.
        await Promise.allSettled(written.map((file) => unlink(file)));
      }
    }
    return view(bytes);
  }

  private serialize<T>(change: () => Promise<T>) {
    const result = this.queue.then(change);
    this.queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  save(shot: AlbumShot, png: Buffer, thumb?: Buffer): Promise<AlbumShot> {
    return this.serialize(async () => {
      await this.ready(true);
      const key = hash(shot.id);
      const existing = await this.record(key);
      const original = hash(png);
      if (existing) {
        if (
          JSON.stringify(existing.shot) !== JSON.stringify(shot) ||
          existing.original !== original
        )
          throw conflict();
        // A process may have stopped between publishing the record and the
        // original. Only the same ID, metadata and image can finish that save.
        const path = await this.original(existing, true);
        const backup = await readRecord(sidecar(path));
        if (backup && !samePhoto(backup, existing)) throw conflict();
        if (!backup) await publish(sidecar(path), json(existing));
        if (await regularFile(path, maxPngBytes)) await this.image(shot.id, false);
        else await publish(path, png);
        return existing.shot;
      }

      // Retain the first folder name across partner renames and app restarts.
      const tail = suffix(shot.characterId);
      const folders = await readdir(this.root, { withFileTypes: true });
      const match = folders.find((dir) => dir.isDirectory() && dir.name.endsWith(tail));
      const label = match?.name.slice(0, -tail.length) ?? folderLabel(shot.name);
      if (folderLabel(label) !== label) throw unsafe();
      const entry: PhotoRecord = {
        shot,
        label,
        day: localDay(shot.createdAt),
        original,
        bytes: png.length,
        preview: thumb && hash(thumb),
      };
      const path = await this.original(entry, true);
      if (await stat(path)) throw conflict();
      const written: string[] = [];
      try {
        // Reserve the ID first. Listing and serving both require the original,
        // whose atomic publication is the commit point.
        await publish(join(this.index, key + '.json'), json(entry), written);
        await publish(sidecar(path), json(entry), written);
        if (thumb) await publish(join(this.index, key + '.png'), thumb, written);
        await publish(path, png, written);
        return shot;
      } catch (error) {
        await Promise.allSettled(written.map((file) => unlink(file)));
        if (code(error) === 'EEXIST') throw conflict();
        throw error;
      }
    });
  }

  delete(id: string): Promise<void> {
    return this.serialize(async () => {
      if (!(await this.ready())) return;
      const entry = await this.record(hash(id));
      if (!entry) return;
      if (entry.shot.id !== id) throw conflict();
      const path = await this.original(entry);
      const preview = join(this.index, hash(id) + '.png');
      // Preserve files that the user replaced outside the app.
      const backup = await readRecord(sidecar(path));
      if (backup && !samePhoto(entry, backup)) throw conflict();
      const hasPreview = entry.preview && (await regularFile(preview, maxThumbBytes));
      if (hasPreview && hash(await readFile(preview)) !== entry.preview) throw conflict();
      if (await regularFile(path, maxPngBytes)) {
        if (hash(await readFile(path)) !== entry.original) throw conflict();
        await unlink(path);
      }
      if (backup) await unlink(sidecar(path));
      if (hasPreview) await unlink(preview);
      await unlink(join(this.index, hash(id) + '.json'));
    });
  }
}
