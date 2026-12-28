import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type RoomId, rooms } from '@/libs/environment/housePlan';

import { HouseMap } from './HouseMap';

const viewer = {
  dancing: false,
  navigator: { isWalking: false },
  onDoorsChange: undefined as (() => void) | undefined,
  isDoorOpen: vi.fn(),
  toggleDoor: vi.fn(),
  lookAtDoor: vi.fn(),
  visitRoom: vi.fn(),
};
vi.mock('@/store/global', () => ({
  useGlobalStore: (select: (s: { viewer: typeof viewer }) => unknown) => select({ viewer }),
}));

const close = vi.fn();
const notify = vi.fn();
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function render(room: RoomId, locked = false) {
  act(() => root.render(<HouseMap room={room} locked={locked} close={close} notify={notify} />));
}

function button(label: string) {
  return host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
}

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
  viewer.dancing = false;
  viewer.navigator = { isWalking: false };
  viewer.isDoorOpen.mockReturnValue(false);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('routes to every stop and marks a single current location, leaving the void unselectable', () => {
  render('bridge');
  expect(host.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
  expect(button('前往木桥')).toHaveAttribute('aria-current', 'location');
  expect(host.querySelectorAll('button')).toHaveLength(Object.keys(rooms).length);
  for (const [id, room] of Object.entries(rooms)) {
    act(() => button('前往' + room.name).click());
    expect(viewer.visitRoom).toHaveBeenLastCalledWith(id);
  }
  expect(close).toHaveBeenCalledTimes(Object.keys(rooms).length);
});

it('explains why travel is disabled and re-enables it when ready', () => {
  render('balcony', true);
  expect(button('前往茶亭')).toBeDisabled();
  expect(host).toHaveTextContent('锁定移动');
  viewer.dancing = true;
  render('balcony');
  expect(button('前往茶亭')).toBeDisabled();
  expect(host).toHaveTextContent('结束舞蹈');
  viewer.dancing = false;
  viewer.navigator = undefined;
  render('balcony');
  expect(button('前往茶亭')).toBeDisabled();
  expect(host).toHaveTextContent('加载人物');
  viewer.navigator = { isWalking: false };
  render('balcony');
  expect(button('前往茶亭')).toBeEnabled();
});

it('operates the same glass door from the lounge and the veranda', () => {
  render('lounge');
  viewer.toggleDoor.mockReturnValue(true);
  act(() => button('打开通往木廊的门').click());
  expect(viewer.toggleDoor).toHaveBeenCalledWith('engawa');
  viewer.isDoorOpen.mockImplementation((id) => id === 'engawa');
  act(() => viewer.onDoorsChange?.());
  expect(button('关闭通往木廊的门')).toBeEnabled();
  render('veranda');
  viewer.toggleDoor.mockReturnValue(false);
  act(() => button('关闭通往客厅的门').click());
  expect(viewer.toggleDoor).toHaveBeenLastCalledWith('engawa');
  expect(notify).toHaveBeenCalledWith('请先让她离开门口');
  expect(close).not.toHaveBeenCalled();
  act(() => button('查看通往客厅的门').click());
  expect(viewer.lookAtDoor).toHaveBeenCalledWith('engawa');
  expect(close).toHaveBeenCalledOnce();
});
