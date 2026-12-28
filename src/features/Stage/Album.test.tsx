import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type AlbumShot, deleteShot, listShots, shotUrl } from '@/libs/album/client';

import { Album } from './Album';

vi.mock('@/libs/album/client', async (load) => ({
  ...(await load<typeof import('@/libs/album/client')>()),
  listShots: vi.fn(),
  deleteShot: vi.fn(),
}));

const photo: AlbumShot = {
  id: 'manual',
  characterId: 'a',
  name: '小雨',
  location: '1F · 客厅',
  sky: '暮色',
  weather: '细雨',
  hour: 17,
  createdAt: new Date(2026, 6, 2, 13, 0).getTime(),
  source: 'manual',
};
const partner: AlbumShot = {
  ...photo,
  id: 'partner',
  name: '阿月',
  characterId: 'b',
  source: 'partner',
  createdAt: photo.createdAt + 60_000,
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const camera = vi.fn();
const buttons = () => [...host.querySelectorAll('button')];
function button(label: string) {
  const match = buttons().find((el) =>
    [el.textContent?.trim(), el.getAttribute('aria-label')].includes(label),
  );
  if (!match) throw new Error('missing ' + label);
  return match;
}
const thumbnails = () => [...host.querySelectorAll<HTMLButtonElement>('.sh-album-thumb')];

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(listShots).mockReset().mockResolvedValue([photo, partner]);
  vi.mocked(deleteShot).mockReset().mockResolvedValue(undefined);
  camera.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('groups thumbnails by identity and local date, filters and opens the exact original', async () => {
  vi.mocked(listShots).mockResolvedValueOnce([
    { ...photo, id: 'before', name: '旧名字', createdAt: photo.createdAt - 86_400_000 },
    partner,
    photo,
  ]);
  await act(async () => root.render(<Album openCamera={camera} />));
  expect([...host.querySelectorAll('h3')].map((el) => el.textContent)).toEqual(['阿月', '小雨']);
  expect([...host.querySelectorAll('h4')].map((el) => el.textContent)).toEqual([
    '2026年7月2日',
    '2026年7月2日',
    '2026年7月1日',
  ]);
  expect([...host.querySelectorAll('img')].map((el) => el.src)).toEqual(
    ['partner', 'manual', 'before'].map((id) => location.origin + shotUrl(id, true)),
  );
  const filter = host.querySelector('select')!;
  act(() => {
    filter.value = photo.characterId;
    filter.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(thumbnails()).toHaveLength(2);
  act(() => thumbnails()[0].click());
  const url = shotUrl(photo.id);
  expect(host.querySelector('img')?.src).toBe(location.origin + url);
  expect(host.querySelector('a[download]')?.getAttribute('href')).toBe(url);
  expect(host.textContent).toContain('1F · 客厅 · 小屋 17:00 · 暮色 · 细雨');
  act(() => button('下一张').click());
  expect(host.querySelector('img')?.src).toBe(location.origin + shotUrl('before'));
  act(() => button('返回相册').click());
  expect(thumbnails()).toHaveLength(2);
  expect(document.activeElement).toBe(thumbnails()[0]);
});

it('opens a journal photo and retains it on cancelled or failed deletion', async () => {
  await act(async () => root.render(<Album openCamera={camera} initialShot={partner.id} />));
  expect(host.textContent).toContain('她拍的');
  act(() => button('删除照片').click());
  expect(document.activeElement).toBe(button('取消'));
  act(() => button('取消').click());
  expect(deleteShot).not.toHaveBeenCalled();
  vi.mocked(deleteShot).mockRejectedValueOnce(new Error('文件正在使用'));
  act(() => button('删除照片').click());
  await act(async () => button('确认删除').click());
  expect(host.querySelector('[role=alert]')?.textContent).toContain('文件正在使用');
  expect(host.querySelector('img')?.src).toBe(location.origin + shotUrl(partner.id));
  await act(async () => button('确认删除').click());
  expect(deleteShot).toHaveBeenLastCalledWith(partner.id);
  expect(thumbnails()).toHaveLength(1);
  expect(host.textContent).not.toContain('阿月');
});

it('recovers from read errors and refreshes when a new photo is saved', async () => {
  vi.mocked(listShots)
    .mockRejectedValueOnce(new Error('无法连接本机相册'))
    .mockResolvedValueOnce([]);
  await act(async () => root.render(<Album openCamera={camera} />));
  expect(host.querySelector('[role=alert]')?.textContent).toContain('无法连接本机相册');
  await act(async () => button('重试').click());
  expect(host.textContent).toContain('还没有照片');
  act(() => button('拍照').click());
  expect(camera).toHaveBeenCalledOnce();
  await act(async () => {
    window.dispatchEvent(new Event('album:changed'));
  });
  expect(thumbnails()).toHaveLength(2);
});

it('explains a removed journal photo without blocking access to other photos', async () => {
  await act(async () => root.render(<Album openCamera={camera} initialShot="gone" />));
  expect(host.querySelector('[role=status]')?.textContent).toContain('已不在本机相册');
  expect(thumbnails()).toHaveLength(2);
});
