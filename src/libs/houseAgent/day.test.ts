import { Object3D, Vector3 } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import * as album from '@/libs/album/client';
import { homePlan, sofa, upperPlan } from '@/libs/environment/homePlan';
import { housePath, mirrorSpot, rise, rooms, routeDoors } from '@/libs/environment/housePlan';
import { eyeCamera } from '@/libs/vrmViewer/eyeView';
import type { Viewer } from '@/libs/vrmViewer/viewer';

import { HouseDay } from './day';
import { dayState, systemPrompt } from './prompt';
import {
  type DayRequest,
  type Decision,
  dayRequest,
  decision,
  doorNames,
  placeName,
  places,
} from './protocol';
import { execute, observe } from './world';

const words = { note: '想休息一下', seen: '花草' };
const key = 'test-house';
const setup = () => {
  const navRoot = new Object3D();
  const viewer = {
    model: { navRoot },
    navigator: {
      environment: homePlan,
      elevation: 0,
      interrupt: vi.fn(),
      walkTo: vi.fn(),
      cancelTransition: vi.fn(),
      faceDirection: vi.fn(),
      runAgentCommand: (f: () => unknown) => f(),
    },
    isDoorOpen: () => false,
    toggleDoor: vi.fn(() => true),
    wake: vi.fn(),
    homeLightReady: vi.fn(() => true),
    eyeView: vi.fn(() => 'data:image/jpeg;base64,/9j/AA=='),
    followDay: vi.fn(),
    setHome: vi.fn(),
  } as unknown as Viewer;
  return viewer;
};
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.removeItem(key);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.removeItem(key);
});

it.each([1, 2] as const)(
  'observes, feeds the real results back, writes once and stops (interval %i)',
  async (interval) => {
    const viewer = setup();
    const calls: DayRequest[] = [];
    const request = async (data: DayRequest): Promise<Decision> => {
      calls.push(dayRequest.parse(data));
      if (data.hour === 7)
        return { ...words, tool: 'walk_to', x: sofa.x, z: sofa.z, floor: 1, yaw: 0 };
      return { ...words, tool: data.hour === 23 ? 'diary' : 'stay' };
    };
    const d = new HouseDay(viewer, '伙伴', key, request);
    const run = d.start({ interval, wish: '开心' });
    await d.start();
    await vi.runAllTimersAsync();
    await run;
    expect(calls).toHaveLength(16 / interval + 1);
    expect(viewer.eyeView).toHaveBeenCalledTimes(calls.length);
    expect(calls[1].history[0].ok).toBe(false);
    expect(calls[1].at).toMatchObject({ room: 'lounge', x: 0, z: 0 });
    expect(calls.at(-1)?.history).toHaveLength(calls.length - 1);
    expect(d.snapshot().phase).toBe('done');
    expect(d.snapshot().entries.at(-1).action.tool).toBe('diary');
    expect(viewer.navigator?.onTakeOver).toBeUndefined();
    expect(localStorage.getItem(key)).not.toContain('base64');
    const restored = new HouseDay(viewer, '伙伴', key, request);
    restored.restore();
    expect(restored.snapshot().entries).toEqual(d.snapshot().entries);
    expect(restored.snapshot().pictures).toHaveLength(0);
    await restored.start();
    expect(calls).toHaveLength(16 / interval + 1);
    restored.nextDay();
    const tomorrow = new HouseDay(viewer, '伙伴', key, request);
    tomorrow.restore();
    expect(tomorrow.snapshot()).toMatchObject({ phase: 'idle', entries: [], previous: words.note });
    expect(tomorrow.snapshot().archive[0].entries).toEqual(d.snapshot().entries);
  },
);

it('cancels in-flight decisions on takeover, even if the server replies late', async () => {
  const viewer = setup();
  let finish: (a: Decision) => void;
  const run = new HouseDay(
    viewer,
    '伙伴',
    key,
    () =>
      new Promise((res) => {
        finish = res;
      }),
  );
  const result = run.start();
  await vi.advanceTimersByTimeAsync(1300);
  viewer.navigator.onTakeOver();
  finish({ ...words, tool: 'turn', yaw: 90 });
  await result;
  expect(viewer.navigator.faceDirection).not.toHaveBeenCalled();
  expect(run.snapshot()).toMatchObject({ phase: 'paused', hour: 7, entries: [] });
  const restored = new HouseDay(viewer, '伙伴', key);
  restored.restore();
  expect(restored.snapshot().phase).toBe('paused');
});

it('does not invent an action when the local model fails and can continue at the same hour', async () => {
  const viewer = setup();
  const decide = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ ...words, tool: 'stay' });
  const day = new HouseDay(viewer, '伙伴', key, decide);
  const run = day.start();
  await vi.advanceTimersByTimeAsync(1300);
  await run;
  expect(day.snapshot()).toMatchObject({ hour: 7, error: 'offline', phase: 'paused' });
  const resumed = day.start();
  await vi.advanceTimersByTimeAsync(3350);
  day.pause();
  await resumed;
  expect(day.snapshot().hour).toBe(9);
  expect(decide).toHaveBeenCalledTimes(2);
});

it('rejects distant doors, wrong floors, open water, voids and invalid actions', async () => {
  const viewer = setup();
  const signal = new AbortController().signal;
  const use = (door: 'library' | 'foyer') =>
    execute(viewer, { ...words, tool: 'door', door, open: true }, signal);
  await expect(use('foyer')).resolves.toMatchObject({ ok: false });
  viewer.model.navRoot.position.set(2.1, 0, 0.5);
  await expect(use('library')).resolves.toMatchObject({ ok: false });
  await expect(use('foyer')).resolves.toMatchObject({ ok: true });
  expect(viewer.toggleDoor).toHaveBeenCalledTimes(1);
  for (const point of [
    { floor: 1, x: 0.54, z: -8.55 },
    { floor: 2, x: 0.22, z: 1.44 },
    { floor: 2, x: 6.63, z: -1.15 },
  ] as const) {
    await expect(
      execute(viewer, { ...words, tool: 'walk_to', ...point, yaw: 0 }, signal),
    ).resolves.toMatchObject({ ok: false });
  }
  expect(viewer.navigator.walkTo).not.toHaveBeenCalled();
  for (const a of [
    { tool: 'teleport' },
    { tool: 'stay', x: 0 },
    { tool: 'turn', yaw: NaN },
    { tool: 'walk_to', floor: 3, x: 0, z: 0, yaw: 0 },
    { tool: 'gesture', gesture: 'other' },
    { tool: 'take_photo', place: 'balcony', shot: 'desktop', yaw: 180 },
    { tool: 'take_photo', place: 'elsewhere', shot: 'portrait', yaw: 0 },
    { tool: 'take_photo', place: 'bridge', shot: 'landscape', yaw: 0, photoId: 'foreign' },
  ])
    expect(decision.safeParse({ ...words, ...a }).success).toBe(false);
  expect(
    dayRequest.safeParse({
      image: 'https://example.org',
      name: 'a',
      wish: '',
      hour: 7,
      at: observe(viewer),
      history: [],
    }).success,
  ).toBe(false);
});

it('uses actual eye bones and root heading even on another floor', () => {
  const viewer = setup(),
    root = viewer.model.navRoot;
  const eyes = { leftEye: new Object3D(), rightEye: new Object3D() };
  root.add(eyes.leftEye, eyes.rightEye);
  eyes.leftEye.position.set(-0.03, 1.46, 0);
  eyes.rightEye.position.set(0.03, 1.46, 0);
  root.position.set(mirrorSpot.x, 0, mirrorSpot.z);
  root.rotation.y = Math.PI;
  Object.assign(viewer.model, {
    vrm: { humanoid: { getNormalizedBoneNode: (id: string) => eyes[id] } },
  });
  const camera = eyeCamera(viewer.model, true);
  expect(camera.position.y).toBeCloseTo(1.46);
  expect(camera.position.x).toBeCloseTo(mirrorSpot.x);
  expect(camera.getWorldDirection(new Vector3()).z).toBeLessThan(-0.98);
});

const photo = {
  ...words,
  tool: 'take_photo',
  place: 'bridge',
  shot: 'landscape',
  yaw: 180,
} as const;

function photoSetup() {
  const viewer = setup();
  const png = new Blob(['local original'], { type: 'image/png' });
  const save = vi.spyOn(album, 'saveShot').mockImplementation(async (shot) => shot);
  vi.mocked(viewer.navigator.walkTo).mockImplementation(async (x, z, yaw, upstairs) => {
    viewer.model.navRoot.position.set(x, 0, z);
    viewer.model.navRoot.rotation.y = yaw;
    viewer.navigator.elevation = upstairs ? rise : 0;
    return true;
  });
  const camera = {
    current: vi.fn(() => true),
    capture: vi.fn(async (_style: 'portrait' | 'landscape', hour: number) => ({
      shot: {
        id: 'photo-' + hour,
        source: 'partner' as const,
        characterId: 'local',
        name: '伙伴',
        location: placeName(observe(viewer).room),
        sky: '晴日',
        hour,
        createdAt: Date.now(),
      },
      png,
    })),
  };
  const calls: DayRequest[] = [];
  async function ask(data: DayRequest): Promise<Decision> {
    calls.push(dayRequest.parse(data));
    if (data.hour === 7) return photo;
    if (data.hour === 9) return { ...photo, place: 'balcony', shot: 'portrait', yaw: 0 };
    return { ...words, tool: data.hour === 23 ? 'diary' : 'stay' };
  }
  const day = new HouseDay(viewer, '伙伴', key, ask, camera);
  return { viewer, save, camera, day, calls, png };
}

it('uses the live route to every advertised place, the new mirror and the courtyard door', async () => {
  const { viewer } = photoSetup();
  const signal = new AbortController().signal;
  for (const place of places) {
    const target = rooms[place];
    const path = housePath(homePlan, upperPlan, rooms.lounge, 0, target, target.level === 1);
    expect(path?.length, place).toBeGreaterThan(0);
    if (place === 'bridge') expect(routeDoors(path, rooms.lounge, 0)).toContain('engawa');
    expect(systemPrompt).toContain(target.name);
    const action = decision.parse({ ...photo, place });
    await expect(execute(viewer, action, signal), place).resolves.toMatchObject({ ok: true });
    expect(viewer.navigator.walkTo).toHaveBeenLastCalledWith(
      target.x,
      target.z,
      Math.PI,
      target.level === 1,
    );
  }
  await execute(viewer, { ...words, tool: 'mirror' }, signal);
  expect(viewer.navigator.walkTo).toHaveBeenLastCalledWith(
    mirrorSpot.x,
    mirrorSpot.z,
    Math.PI,
    true,
  );
  expect(
    decision.safeParse({ ...words, tool: 'walk_to', floor: 1, x: 0, z: -14.3, yaw: 0 }).success,
  ).toBe(true);
  expect(decision.safeParse({ ...words, tool: 'use_furniture', item: 'bench' }).success).toBe(true);
});

it('lets light and travel settle, stores only the selected original and links it from earlier days', async () => {
  const { viewer, camera, save, day, calls, png } = photoSetup();
  let ready = false;
  vi.mocked(viewer.homeLightReady).mockImplementation(() => ready);
  const run = day.start();
  await vi.advanceTimersByTimeAsync(2100);
  expect(viewer.eyeView).not.toHaveBeenCalled();
  ready = true;
  await vi.advanceTimersByTimeAsync(200);
  expect(viewer.navigator.walkTo).toHaveBeenCalledOnce();
  ready = false;
  await vi.advanceTimersByTimeAsync(1500);
  expect(camera.capture).not.toHaveBeenCalled();
  ready = true;
  await vi.runAllTimersAsync();
  await run;
  expect(camera.capture.mock.calls).toEqual([
    ['landscape', 7],
    ['portrait', 9],
  ]);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'photo-7', source: 'partner', location: placeName('bridge') }),
    png,
  );
  expect(calls[1].history[0]).toMatchObject({
    ok: true,
    photoId: 'photo-7',
    at: { room: 'bridge' },
  });
  expect(calls[2].history[1]).toMatchObject({
    ok: true,
    photoId: 'photo-9',
    at: { room: 'balcony', elevation: rise },
  });
  expect(dayState(calls[2])).not.toContain('photo-9');
  day.nextDay();
  expect(localStorage.getItem(key)).not.toContain('base64');
  const restored = new HouseDay(viewer, '伙伴', key);
  restored.restore();
  expect(restored.snapshot().archive[0].entries[1].photoId).toBe('photo-9');
});

it('does not photograph a failed arrival even if navigation reports success', async () => {
  const { viewer, camera, save, day } = photoSetup();
  vi.mocked(viewer.navigator.walkTo).mockResolvedValue(true);
  const run = day.start();
  await vi.runAllTimersAsync();
  await run;
  expect(camera.capture).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(day.snapshot().entries[0]).toMatchObject({ ok: false, at: { room: 'lounge' } });
});

it('checks actual position and facing before claiming to be at the mirror', async () => {
  const { viewer } = photoSetup();
  vi.mocked(viewer.navigator.walkTo).mockResolvedValue(true);
  const mirror = () => execute(viewer, { ...words, tool: 'mirror' }, new AbortController().signal);
  expect((await mirror()).ok).toBe(false);
  viewer.model.navRoot.position.set(mirrorSpot.x, 0, mirrorSpot.z);
  viewer.navigator.elevation = rise;
  expect((await mirror()).ok).toBe(false);
});

it('drops an uncommitted image when the character changes during encoding', async () => {
  const { camera, save, day } = photoSetup();
  const capture = camera.capture.getMockImplementation();
  camera.capture.mockImplementationOnce(async (style, hour) => {
    camera.current.mockReturnValue(false);
    return capture(style, hour);
  });
  const run = day.start();
  await vi.runAllTimersAsync();
  await run;
  expect(save).not.toHaveBeenCalled();
  expect(day.snapshot()).toMatchObject({ phase: 'paused', hour: 7, entries: [] });
});

it('keeps an already submitted photo linked on takeover without starting another turn', async () => {
  const { viewer, save, day, calls } = photoSetup();
  save.mockImplementationOnce(async (shot) => {
    viewer.navigator.onTakeOver();
    return shot;
  });
  const run = day.start();
  await vi.runAllTimersAsync();
  await run;
  expect(calls).toHaveLength(1);
  expect(day.snapshot()).toMatchObject({
    phase: 'paused',
    hour: 9,
    entries: [{ photoId: 'photo-7', ok: true }],
  });
});

it('suspends further automatic pictures on a full disk and still finishes the diary', async () => {
  const { viewer, camera, save, day, calls } = photoSetup();
  save.mockRejectedValueOnce(new album.AlbumError('磁盘空间不足', 507));
  const run = day.start();
  await vi.runAllTimersAsync();
  await run;
  expect(calls[1].photosPaused).toBe(true);
  expect(camera.capture).toHaveBeenCalledOnce();
  expect(day.snapshot().phase).toBe('done');
  expect(day.snapshot().entries[0].ok).toBe(false);
  expect(day.snapshot().entries[0].photoId).toBeUndefined();
  const restored = new HouseDay(viewer, '伙伴', key);
  restored.restore();
  expect(restored.snapshot().photosPaused).toBe(true);
  restored.resumePhotos();
  expect(restored.snapshot().photosPaused).toBe(false);
});

it('restores original five-door journals and accepts all doors open on the new map', async () => {
  const viewer = setup();
  const old = ['pantry', 'foyer', 'terrace', 'suite', 'library'];
  const entries = [
    {
      at: { ...observe(viewer), open: old },
      action: { ...words, tool: 'door', door: 'terrace', open: true },
      hour: 7,
      result: '已开门',
      ok: true,
    },
  ];
  localStorage.setItem(
    key,
    JSON.stringify({ entries, wish: '', interval: 2, finished: false, previous: '旧日记' }),
  );
  const day = new HouseDay(viewer, '伙伴', key, async ({ hour }) => ({
    ...words,
    tool: hour === 23 ? 'diary' : 'stay',
  }));
  day.restore();
  expect(day.snapshot()).toMatchObject({ entries, hour: 9, phase: 'paused', previous: '旧日记' });
  expect(
    dayRequest.safeParse({
      name: '伙伴',
      image: viewer.eyeView(),
      hour: 9,
      wish: '',
      history: entries,
      at: { ...observe(viewer), open: doorNames },
    }).success,
  ).toBe(true);
  const resumed = day.start();
  await vi.runAllTimersAsync();
  await resumed;
  day.nextDay();
  const again = new HouseDay(viewer, '伙伴', key);
  again.restore();
  expect(again.snapshot()).toMatchObject({ legacyDiary: '旧日记', previous: words.note });
  expect(again.snapshot().archive[0].entries[0]).toEqual(entries[0]);
});
