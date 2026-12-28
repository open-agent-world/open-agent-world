import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Object3D } from 'three';
import { afterEach, expect, it, vi } from 'vitest';

import * as album from '@/libs/album/client';
import { homePlan } from '@/libs/environment/homePlan';
import { roomAt } from '@/libs/environment/housePlan';
import type { Viewer } from '@/libs/vrmViewer/viewer';

import { DayPanel, type HouseSession, useHouseDay } from './HouseDay';

vi.mock('@/store/character', () => ({
  useCharacterStore: { getState: () => ({}) },
  characterSelectors: { currentCharacterId: () => 'test-partner' },
}));
vi.mock('@/store/dialogue', () => ({
  useDialogueStore: { getState: () => ({ scene: 'home', sky: 'sunny', weather: 'rain' }) },
}));

const key = 'starlit.day.1.test-partner';

afterEach(() => {
  localStorage.removeItem(key);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps the current partner, simulated light and original photo linked in both day panels', async () => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  const host = document.createElement('div');
  const root = createRoot(host);
  const navRoot = new Object3D();
  const png = new Blob(['original'], { type: 'image/png' });
  const viewer = {
    model: { navRoot },
    navigator: {
      environment: homePlan,
      elevation: 0,
      interrupt: vi.fn(),
      runAgentCommand: (fn: () => unknown) => fn(),
      walkTo: async (x: number, z: number, yaw: number) => {
        navRoot.position.set(x, 0, z);
        navRoot.rotation.y = yaw;
        return true;
      },
    },
    get room() {
      return roomAt(navRoot.position, 0);
    },
    isDoorOpen: () => false,
    wake: vi.fn(),
    eyeView: () => 'data:image/jpeg;base64,/9j/AA==',
    followDay: vi.fn(),
    setHome: vi.fn(),
    homeLightReady: () => true,
    capturePhoto: vi.fn().mockResolvedValue(png),
  } as unknown as Viewer;
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const { hour } = JSON.parse(String(init.body));
    const action =
      hour === 17
        ? { tool: 'take_photo', shot: 'portrait', place: 'bridge', yaw: 0 }
        : { tool: hour === 23 ? 'diary' : 'stay' };
    return { ok: true, json: async () => ({ ...action, seen: '有雨', note: '听雨' }) };
  });
  const save = vi.spyOn(album, 'saveShot').mockImplementation(async (shot) => shot);
  const openShot = vi.fn();
  let session: HouseSession;
  function Harness() {
    session = useHouseDay(viewer, 'test-partner', '小雨', false, 'sunny');
    return <DayPanel session={session} openShot={openShot} close={vi.fn()} blocked="" />;
  }
  try {
    act(() => root.render(<Harness />));
    await act(async () => {
      const run = session.day.start();
      await vi.runAllTimersAsync();
      await run;
    });
    expect(viewer.capturePhoto).toHaveBeenCalledWith('portrait');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        characterId: 'test-partner',
        name: '小雨',
        location: '1F · 木桥',
        source: 'partner',
        sky: '暮色',
        hour: 17,
        weather: '细雨',
      }),
      png,
    );
    const id = save.mock.calls[0][0].id;
    const thumbnail = () => host.querySelector<HTMLButtonElement>('.sh-day-photo');
    expect(thumbnail()?.querySelector('img')?.getAttribute('src')).toBe(album.shotUrl(id, true));
    act(() => thumbnail().click());
    expect(openShot).toHaveBeenCalledWith(id);
    act(() => session.day.nextDay());
    expect(thumbnail()).toBeNull();
    await act(async () => {
      host.querySelector<HTMLElement>('.sh-day-archive summary')?.click();
      await vi.runAllTimersAsync();
    });
    act(() => thumbnail().click());
    expect(openShot).toHaveBeenCalledTimes(2);
    expect(openShot).toHaveBeenLastCalledWith(id);
    act(() => {
      thumbnail().querySelector('img').dispatchEvent(new Event('error'));
    });
    expect(host.textContent).toContain('已删除或暂时无法读取');
    expect(host.textContent).toContain('听雨');
  } finally {
    act(() => root.unmount());
  }
});
