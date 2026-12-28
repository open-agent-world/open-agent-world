import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { saveShot } from '@/libs/album/client';
import { useDialogueStore } from '@/store/dialogue';

import { ActivityBar } from './ActivityBar';
import ChatHistory from './ChatHistory';
import InputBar from './InputBar';
import { PhotoCapture, takePhoto, usePhotoCapture } from './PhotoCapture';
import { PreviewTools } from './PreviewTools';

vi.mock('@/libs/dialogue/say', () => ({ stopVoice: vi.fn() }));
vi.mock('@/libs/album/client', () => ({ saveShot: vi.fn() }));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const noop = () => {};
function button(label: string) {
  const match = Array.from(host.querySelectorAll('button')).find((el) =>
    [el.textContent, el.title, el.getAttribute('aria-label')].includes(label),
  );
  if (!match) throw new Error('missing ' + label);
  return match;
}
beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
it('gives dictation, a call, and the mobile menu distinct controls', () => {
  const call = vi.fn();
  act(() =>
    root.render(
      <InputBar
        id="test"
        name="伙伴"
        notify={noop}
        pending={false}
        send={noop}
        stop={noop}
        suggest={noop}
        beginCall={call}
        openTools={noop}
      />,
    ),
  );
  act(() => button('连续通话').click());
  expect(call).toHaveBeenCalledOnce();
  expect(button('语音听写')).not.toBe(button('更多互动'));
});
it('allows skip only once and distinguishes cancel from stop', () => {
  const skip = vi.fn(),
    cancel = vi.fn(),
    stop = vi.fn();
  const props = { dance: '舞曲', skip, cancel, stop };
  act(() => root.render(<ActivityBar {...props} transition="preparing" />));
  act(() => {
    button('跳过过渡').click();
    button('跳过过渡').click();
  });
  expect(skip).toHaveBeenCalledOnce();
  act(() => button('取消').click());
  expect(cancel).toHaveBeenCalledOnce();
  act(() => root.render(<ActivityBar {...props} transition={null} />));
  act(() => button('停止').click());
  expect(stop).toHaveBeenCalledOnce();
});
it('requires explicit confirmation to delete a memory', () => {
  const data = useDialogueStore.getState();
  data.patch('test', { notes: ['我喜欢草莓'] });
  act(() =>
    root.render(
      <ChatHistory
        id="test"
        busy={false}
        memory
        name="伙伴"
        stop={noop}
        replay={noop}
        notify={noop}
      />,
    ),
  );
  act(() => button('移除记忆').click());
  expect(useDialogueStore.getState().journals.test.notes).toHaveLength(1);
  act(() => button('取消').click());
  act(() => button('移除记忆').click());
  act(() => button('确认移除').click());
  expect(useDialogueStore.getState().journals.test.notes).toEqual([]);
});
it('ignores composition confirm including the Safari 229 keyup boundary', () => {
  const send = vi.fn();
  useDialogueStore.setState({ hydrated: true });
  useDialogueStore.getState().patch('ime', { draft: '小屋' });
  act(() =>
    root.render(
      <InputBar
        id="ime"
        name="伙伴"
        notify={noop}
        pending={false}
        send={send}
        stop={noop}
        suggest={noop}
        beginCall={noop}
        openTools={noop}
      />,
    ),
  );
  const input = host.querySelector('input')!;
  const press = (isComposing: boolean, keyCode: number) =>
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', isComposing, keyCode }),
      );
    });
  press(true, 13);
  press(false, 229);
  expect(send).not.toHaveBeenCalled();
  press(false, 13);
  expect(send).toHaveBeenCalledOnce();
});

it('keeps typing focus while triggering a preview greeting', () => {
  const greet = vi.fn();
  act(() =>
    root.render(
      <>
        <input defaultValue="还在写" />
        <PreviewTools greet={greet} ready setScenario={noop} />
      </>,
    ),
  );
  const input = host.querySelector('input')!;
  input.focus();
  for (const label of ['交互预演', '主动问候']) {
    const control = button(label);
    act(() => {
      if (control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))
        control.focus();
      control.click();
    });
  }
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('还在写');
  expect(greet).toHaveBeenCalledOnce();
});
const companion = { id: 'test', name: '小屋' };
const png = new Blob(['original'], { type: 'image/png' });
const capturePhoto = vi.fn();
const create = vi.fn();
const revoke = vi.fn();
function Camera({ open = true, notify = noop }) {
  const photo = usePhotoCapture(
    () => takePhoto({ room: 'lounge', capturePhoto, homeLightReady: () => true }, companion, 19),
    open,
    notify,
  );
  return open ? <PhotoCapture photo={photo} /> : null;
}
function setupCamera() {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  useDialogueStore.setState({ scene: 'home', sky: 'sunny', weather: 'rain' });
  create.mockReset().mockReturnValueOnce('blob:original').mockReturnValue('blob:next');
  revoke.mockReset();
  capturePhoto.mockReset().mockResolvedValue(png);
  vi.mocked(saveShot)
    .mockReset()
    .mockImplementation(async (shot) => shot);
}
it('shares one original between long press, download and local album, and releases old previews', async () => {
  setupCamera();
  act(() => root.render(<Camera />));
  expect(host.querySelector('a')).toBeNull();
  await act(async () => {
    button('拍一张').click();
    button('拍一张').click();
  });
  const link = host.querySelector('a')!;
  expect(link.download).toMatch(/^小屋-\d+\.png$/);
  expect(link.href).toBe('blob:original');
  expect(host.querySelector('img')?.src).toBe(link.href);
  expect(capturePhoto).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith(png);
  expect(saveShot).toHaveBeenCalledWith(
    expect.objectContaining({
      characterId: 'test',
      name: '小屋',
      hour: 19,
      source: 'manual',
      location: expect.stringContaining('客厅'),
      sky: '星夜',
      weather: '细雨',
    }),
    png,
  );
  expect(host.textContent).toContain('已存入本机相册');
  capturePhoto.mockResolvedValueOnce(new Blob(['second'], { type: 'image/png' }));
  await act(async () => button('重拍').click());
  expect(capturePhoto).toHaveBeenCalledTimes(2);
  expect(revoke).toHaveBeenCalledWith('blob:original');
  act(() => root.render(<Camera open={false} />));
  expect(revoke).toHaveBeenCalledWith('blob:next');
});
it('retains the same PNG and identity after a disk failure across panel reopen and retry', async () => {
  setupCamera();
  const notify = vi.fn();
  vi.mocked(saveShot).mockRejectedValueOnce(new Error('磁盘空间不足'));
  act(() => root.render(<Camera notify={notify} />));
  await act(async () => button('拍一张').click());
  expect(host.querySelector('[role=alert]')?.textContent).toContain('磁盘空间不足');
  expect(host.querySelector('a')!.href).toBe('blob:original');
  act(() => root.render(<Camera open={false} notify={notify} />));
  expect(notify).toHaveBeenCalled();
  useDialogueStore.setState({ scene: 'empty' });
  act(() => root.render(<Camera notify={notify} />));
  const preview = host.querySelector('img')!.src;
  await act(async () => button('重试保存').click());
  expect(capturePhoto).toHaveBeenCalledOnce();
  expect(saveShot).toHaveBeenCalledTimes(2);
  const [first, second] = vi.mocked(saveShot).mock.calls;
  expect(second[0]).toBe(first[0]);
  expect(second[1]).toBe(first[1]);
  expect(host.querySelector('a')!.href).toBe(preview);
  expect(host.querySelector('[role=alert]')).toBeNull();
});
it('keeps the previous photo downloadable if retaking fails', async () => {
  setupCamera();
  act(() => root.render(<Camera />));
  await act(async () => button('拍一张').click());
  capturePhoto.mockRejectedValueOnce(new Error('请释放显存后重试'));
  await act(async () => button('重拍').click());
  expect(host.querySelector('[role=alert]')?.textContent).toContain('显存');
  expect(host.querySelector('a')!.href).toBe('blob:original');
  expect(saveShot).toHaveBeenCalledOnce();
});
it('records the companion camera choice and omits indoor weather on the empty stage', async () => {
  setupCamera();
  const viewer = { capturePhoto, room: 'lounge' as const, homeLightReady: () => true };
  const { shot } = await takePhoto(viewer, companion, 17, 'portrait');
  expect(capturePhoto).toHaveBeenCalledWith('portrait');
  expect(shot).toMatchObject({ source: 'partner', sky: '暮色', hour: 17 });
  useDialogueStore.setState({ scene: 'empty' });
  const manual = await takePhoto(viewer, companion);
  expect(manual.shot).toMatchObject({ location: '空舞台', source: 'manual', weather: undefined });
});
it('avoids taking a frame while day lighting is switching', async () => {
  setupCamera();
  const viewer = { capturePhoto, room: 'lounge' as const, homeLightReady: () => false };
  await expect(takePhoto(viewer, companion, 19)).rejects.toThrow('光线正在切换');
  expect(capturePhoto).not.toHaveBeenCalled();
});
