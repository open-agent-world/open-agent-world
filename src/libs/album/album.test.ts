// @vitest-environment node
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { type AlbumShot, deleteShot, listShots, saveShot, shotUrl } from './client';
import { maxPngBytes } from './model';

const address = '127.0.0.1:3210';
const origin = 'http://' + address;
const api = '/api/album';
const shot: AlbumShot = {
  id: 'shot_A',
  characterId: 'character-A',
  name: '星星',
  location: '小屋 · 客厅',
  sky: '晚霞',
  weather: '小雨',
  source: 'partner',
  hour: 17,
  createdAt: new Date(2026, 11, 23, 23, 59, 59).getTime(),
};

// A real 3840 by 2160 monochrome PNG. Most of its compressed data is zero.
const fourK =
  'iVBORw0KGgoAAAANSUhEUgAADwAAAAhwAQAAAAC4xfbfAAAEBUlEQVR4nO3BAQEAAACCIP+vbkhAAQ' +
  'A'.repeat(1339) +
  'MCvAdtRAAGCoSVFAAAAAElFTkSuQmCC';
const pixel =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const png = (data = fourK, type = 'image/png') =>
  new Blob([new Uint8Array(Buffer.from(data, 'base64'))], { type });

let home: string;
let root: string;
let index: string;
let route: typeof import('@/app/(backend)/api/album/route');
let full: 'original' | 'index' | undefined;

beforeAll(async () => {
  // Never use the real home directory, even when the first operation is a write.
  vi.doMock('node:os', () => ({ homedir: () => home }));
  vi.doMock('node:fs/promises', () => ({
    ...fs,
    mkdir: (path: string) => {
      if (!path.startsWith(join(home, 'Pictures'))) throw new Error('Outside test album');
      return fs.mkdir(path);
    },
    writeFile: (path: string, ...args: [Uint8Array, object]) => {
      if (
        (full === 'original' && dirname(path) !== index && path.includes('.png.')) ||
        (full === 'index' && dirname(path) === index)
      )
        throw Object.assign(new Error(path), { code: 'ENOSPC' });
      return fs.writeFile(path, ...args);
    },
  }));
  home = await fs.mkdtemp(join(tmpdir(), 'album-test-'));
  root = join(home, 'Pictures', '星灯小屋');
  index = join(root, '.album');
  route = await import('@/app/(backend)/api/album/route');
});

afterEach(async () => {
  full = undefined;
  vi.unstubAllGlobals();
  if (dirname(home) !== resolve(tmpdir()) || !basename(home).startsWith('album-test-'))
    throw new Error('Unexpected test folder');
  await fs.rm(home, { recursive: true, force: true });
  await fs.mkdir(home);
});

afterAll(async () => {
  if (home) await fs.rmdir(home);
});

function call(
  method: 'GET' | 'POST' | 'DELETE',
  url = api,
  body?: FormData,
  extra?: Record<string, string>,
) {
  const headers = { host: address, origin, ...extra };
  return route[method](new Request(origin + url, { method, headers, body }));
}

function upload(entry = shot, photo = png()) {
  const form = new FormData();
  form.append('shot', JSON.stringify(entry));
  form.append('png', photo, '../../other.png');
  form.append('thumb', png(pixel), 'thumb.png');
  return form;
}
const save = (entry = shot, photo = png()) => call('POST', api, upload(entry, photo));
async function expectStatus(result: Promise<Response>, status: number) {
  const response = await result;
  expect(response.status).toBe(status);
}
const list = async () => {
  const response = await call('GET');
  return response.json();
};
const original = async (url: string) => {
  const response = await call('GET', url);
  return Buffer.from(await response.arrayBuffer()).toString('base64');
};
const partners = async () => {
  const dirs = await fs.readdir(root);
  return dirs.filter((dir) => dir !== '.album');
};
const dayFolder = async () => {
  const [dir] = await partners();
  return join(root, dir, '2026-12-23');
};
const file = async () => {
  const day = await dayFolder();
  const files = await fs.readdir(day);
  const name = files.find((item) => item.endsWith('.png'));
  return join(day, name);
};
async function expectPreview() {
  const url = shotUrl(shot.id, true);
  const preview = await original(url);
  const bytes = Buffer.from(preview, 'base64');
  expect(bytes.readUInt32BE(16)).toBe(480);
  expect(bytes.readUInt32BE(20)).toBe(270);
  const files = await fs.readdir(index);
  const name = files.find((item) => item.endsWith('.png'));
  expect(await fs.readFile(join(index, name), 'base64')).toBe(preview);
  expect(await original(url)).toBe(preview);
}

it('round trips a 4K photo and its separate browser preview, notifying after commits only', async () => {
  const events = new EventTarget();
  const changed = vi.fn();
  events.addEventListener('album:changed', changed);
  vi.stubGlobal('window', events);
  vi.stubGlobal('fetch', (url, options) => call(options.method || 'GET', url, options.body));
  const bitmap = { close: vi.fn(), width: 3840, height: 2160 };
  const drawImage = vi.fn();
  vi.stubGlobal('createImageBitmap', async () => bitmap);
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ drawImage }),
      toBlob: (cb: (blob: Blob) => void) => cb(png(pixel)),
    }),
  });
  expect(await listShots()).toEqual([]);
  await expect(saveShot(shot, png())).resolves.toEqual(shot);
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 480, 270);
  expect(bitmap.close).toHaveBeenCalledOnce();
  expect(await listShots()).toEqual([shot]);
  expect(await original(shotUrl(shot.id))).toBe(fourK);
  expect(await original(shotUrl(shot.id, true))).toBe(pixel);
  expect(await fs.readFile(await file(), 'base64')).toBe(fourK);
  await expect(saveShot(shot, png(pixel))).rejects.toMatchObject({ status: 409 });
  await deleteShot(shot.id);
  expect(changed).toHaveBeenCalledTimes(2);
  expect(await listShots()).toEqual([]);
  expect(await fs.readdir(index)).toEqual([]);
  expect(await fs.readdir(await dayFolder())).toEqual([]);
});

it('keeps partners distinct, folders stable across renames, and dates local across restarts', async () => {
  const renamed = { ...shot, id: 'B', name: '新名字', createdAt: shot.createdAt + 1000 };
  const other = { ...shot, id: 'C', characterId: 'other', createdAt: shot.createdAt + 2000 };
  for (const entry of [shot, renamed, other]) await expectStatus(save(entry), 200);
  const dirs = await partners();
  expect(dirs).toHaveLength(2);
  for (const dir of dirs) expect(dir).toMatch(/^星星-[\da-f]+$/);
  const dates = await Promise.all(dirs.map((dir) => fs.readdir(join(root, dir))));
  expect(dates).toContainEqual(['2026-12-23', '2026-12-24']);
  const { LocalAlbum } = await import('./server');
  const restarted = new LocalAlbum(home);
  expect(await restarted.list()).toEqual([other, renamed, shot]);
  await restarted.delete(renamed.id);
  expect(await list()).toEqual([other, shot]);
});

it('handles concurrent retries and rejects ID reuse for other data', async () => {
  const results = await Promise.all([save(), save(), save()]);
  expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
  await expectStatus(save({ ...shot, location: '卧室' }), 409);
  await expectStatus(save(shot, png(pixel)), 409);
  expect(await list()).toEqual([shot]);
  expect(await fs.readdir(await dayFolder())).toHaveLength(2);
});

it('rebuilds a lost index in place from the original and sibling JSON, including the exact ID', async () => {
  await expectStatus(save(), 200);
  const other = { ...shot, name: '新名字', id: 'renamed', createdAt: shot.createdAt + 1000 };
  await expectStatus(save(other), 200);
  const path = await file();
  const backup = path.slice(0, -4) + '.json';
  const text = await fs.readFile(backup, 'utf8');
  expect(JSON.parse(text).shot).toEqual(shot);
  await fs.rename(index, join(home, 'lost-index'));
  full = 'index';
  await expectStatus(call('GET'), 507);
  full = undefined;
  const [records, bytes] = await Promise.all([list(), original(shotUrl(shot.id))]);
  expect(records).toEqual([other, shot]);
  expect(bytes).toBe(fourK);
  await expectPreview();
  await expectStatus(save(), 200);
  expect(await fs.readFile(backup, 'utf8')).toBe(text);
  expect(await fs.readFile(path, 'base64')).toBe(fourK);
  await expectStatus(call('DELETE', shotUrl(shot.id)), 200);
  await expectStatus(call('DELETE', shotUrl(shot.id)), 200);
  expect(await fs.readdir(dirname(path))).toEqual([]);
  await fs.rename(index, join(home, 'lost-again'));
  const { LocalAlbum } = await import('./server');
  expect(await new LocalAlbum(home).list()).toEqual([other]);
});

it('skips stale, altered or misfiled sidecars and junctions during a rebuild', async () => {
  const entries = ['tampered', 'misfiled', 'junction', 'valid', 'changed'].map((id, i) => ({
    ...shot,
    id,
    createdAt: shot.createdAt + (i + 1) * 86_400_000,
  }));
  for (const entry of entries) await expectStatus(save(entry), 200);
  const [dir] = await partners();
  const parent = join(root, dir);
  const folders = await fs.readdir(parent);
  const [tampered, misfiled, junction, valid, changed] = folders.map((name) => join(parent, name));
  const names = await fs.readdir(tampered);
  const backup = join(
    tampered,
    names.find((name) => name.endsWith('.json')),
  );
  await fs.writeFile(backup, '{broken');
  await fs.rename(misfiled, join(parent, '2026-01-15'));
  const moved = join(home, 'elsewhere');
  await fs.rename(junction, moved);
  await fs.symlink(moved, junction, 'junction');
  const files = await fs.readdir(changed);
  const pngPath = join(
    changed,
    files.find((name) => name.endsWith('.png')),
  );
  const bytes = await fs.readFile(pngPath);
  bytes[48] ^= 1;
  await fs.writeFile(pngPath, new Uint8Array(bytes));
  await fs.rename(index, join(home, 'lost'));
  expect(await list()).toEqual([entries[3]]);
  await expectStatus(call('GET', shotUrl('junction')), 404);
  expect(await fs.readdir(moved)).toHaveLength(2);
  expect(await fs.readdir(valid)).toHaveLength(2);
});

it('cleans up a failed commit without leaking paths, then accepts a retry', async () => {
  full = 'original';
  const response = await save();
  expect(response.status).toBe(507);
  expect(await response.text()).not.toContain('album-test-');
  expect(await list()).toEqual([]);
  expect(await fs.readdir(index)).toEqual([]);
  expect(await fs.readdir(await dayFolder())).toEqual([]);
  full = undefined;
  await expectStatus(save(), 200);
});

it('preserves an unrelated file occupying a destination, even with no index record', async () => {
  await expectStatus(save(), 200);
  const path = await file();
  await expectStatus(call('DELETE', shotUrl(shot.id)), 200);
  await fs.writeFile(path, 'unrelated');
  await expectStatus(save(), 409);
  await expectStatus(call('DELETE', shotUrl(shot.id)), 200);
  expect(await fs.readFile(path, 'utf8')).toBe('unrelated');
  expect(await list()).toEqual([]);
});

it('saves the original when the browser cannot create thumbnails', async () => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('fetch', (url, options) => call(options.method || 'GET', url, options.body));
  vi.stubGlobal('createImageBitmap', undefined);
  const manual = { ...shot, source: 'manual' as const, hour: undefined, weather: undefined };
  await expect(saveShot(manual, png())).resolves.toEqual(manual);
  await expectPreview();
});

it('rejects an oversized stream even when the client omits Content-Length', async () => {
  const chunk = new Uint8Array(1024 * 1024);
  let streamed = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (streamed++ < 80) controller.enqueue(chunk);
      else controller.close();
    },
  });
  const options = {
    body,
    duplex: 'half',
    method: 'POST',
    headers: { 'host': address, origin, 'content-type': 'multipart/form-data; boundary=upload' },
  };
  await expectStatus(route.POST(new Request(origin + api, options)), 413);
  expect(streamed).toBeLessThan(80);
  expect(await fs.readdir(home)).toEqual([]);
});

it('falls back if preview repair fails, retries lazily, and skips a missing photo', async () => {
  await save();
  const records = await fs.readdir(index);
  const thumb = records.find((name) => name.endsWith('.png'));
  await fs.unlink(join(index, thumb));
  full = 'index';
  expect(await original(shotUrl(shot.id, true))).toBe(fourK);
  full = undefined;
  await expectPreview();
  await fs.unlink(await file());
  expect(await list()).toEqual([]);
  await expectStatus(call('GET', shotUrl(shot.id)), 404);
  await expectStatus(save(shot, png(pixel)), 409);
  await expectStatus(save(), 200);
  expect(await list()).toEqual([shot]);
  expect(await original(shotUrl(shot.id))).toBe(fourK);
});

it('never deletes a manually replaced original or follows a directory junction', async () => {
  await save();
  const path = await file();
  const url = shotUrl(shot.id);
  await fs.writeFile(path, 'replacement');
  await expectStatus(call('DELETE', url), 409);
  const day = dirname(path);
  const moved = join(home, 'unrelated');
  await fs.rename(day, moved);
  await fs.symlink(moved, day, 'junction');
  await expectStatus(call('GET', url), 409);
  await expectStatus(call('DELETE', url), 409);
  expect(await fs.readFile(join(moved, basename(path)), 'utf8')).toBe('replacement');
});

it('never trusts paths supplied in IDs, filenames, names or metadata', async () => {
  await expectStatus(save({ ...shot, id: '../foo' }), 400);
  await expectStatus(save({ ...shot, path: 'C:/outside' } as AlbumShot), 400);
  await expectStatus(call('DELETE', api + '?id=foo&id=bar'), 400);
  await expectStatus(call('DELETE', api + '?path=foo'), 400);
  const unsafe = { ...shot, name: '../CON:\\foo<>*?', characterId: '../bar' };
  await expectStatus(save(unsafe), 200);
  const [dir] = await partners();
  expect(dir).toMatch(/^[\w-]+$/);
  const records = await fs.readdir(index);
  const record = records.find((name) => name.endsWith('.json'));
  const path = join(index, record);
  const data = JSON.parse(await fs.readFile(path, 'utf8'));
  await fs.writeFile(path, JSON.stringify({ ...data, day: '..' }));
  await expectStatus(call('DELETE', shotUrl(shot.id)), 409);
  expect(await list()).toEqual([]);
  expect(await fs.readdir(await dayFolder())).toHaveLength(2);
});

it('refuses cross-origin, remote, malformed and oversized uploads before writing', async () => {
  for (const extra of [
    { origin: 'http://localhost:3210' },
    { origin: '', referer: 'http://other.site/' },
    { host: 'other.site', origin: 'http://other.site' },
    { 'sec-fetch-site': 'cross-site' },
    { 'x-forwarded-for': '192.168.1.2' },
  ])
    await expectStatus(call('GET', api, undefined, extra), 403);
  await expectStatus(call('POST', api, upload(), { origin: '' }), 403);
  await expectStatus(call('DELETE', shotUrl(shot.id), undefined, { origin: '' }), 403);
  await expectStatus(call('GET', api, undefined, { origin: '' }), 200);
  await expectStatus(
    call('POST', api, upload(), { 'content-length': String(maxPngBytes * 2) }),
    413,
  );
  await expectStatus(save(shot, png(fourK, 'text/plain')), 400);
  await expectStatus(save(shot, png(fourK.slice(0, -16))), 400);
  await expectStatus(save({ ...shot, hour: 26 }), 400);
  const invalid = upload();
  invalid.set('thumb', png());
  await expectStatus(call('POST', api, invalid), 400);
  expect(await fs.readdir(home)).toEqual([]);
});
