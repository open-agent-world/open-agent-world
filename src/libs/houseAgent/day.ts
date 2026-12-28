import { z } from 'zod';

import { AlbumError, type AlbumShot, saveShot } from '@/libs/album/client';
import { homePlan } from '@/libs/environment/homePlan';
import type { Viewer } from '@/libs/vrmViewer/viewer';

import {
  type DayEntry,
  type DayRequest,
  type Decision,
  type PhotoAction,
  dayLight,
  decision,
  endHour,
  placeName,
  recordSchema,
  shots,
  startHour,
} from './protocol';
import { atPhotoSpot, execute, observe } from './world';

const journal = z.object({
  wish: z.string().max(120),
  entries: z.array(recordSchema).max(17),
});
const archived = journal.extend({ endedAt: z.number().int() });
const savedDay = journal.extend({
  interval: z.union([z.literal(1), z.literal(2)]),
  finished: z.boolean(),
  endedAt: z.number().int().optional(),
  idle: z.boolean().optional(),
  previous: z.string().max(240).optional(),
  legacyDiary: z.string().max(240).optional(),
  archive: z.array(archived).default([]),
  photosPaused: z.boolean().default(false),
});
type DayCamera = {
  capture: (shot: PhotoAction['shot'], hour: number) => Promise<{ png: Blob; shot: AlbumShot }>;
  current: () => boolean;
};
export type DayState = {
  action?: Decision;
  archive: z.infer<typeof archived>[];
  endedAt?: number;
  entries: DayEntry[];
  error?: string;
  hour: number;
  image?: string;
  interval: 1 | 2;
  legacyDiary?: string;
  phase: 'idle' | 'watching' | 'acting' | 'paused' | 'done';
  photosPaused: boolean;
  pictures: string[];
  previous?: string;
  savingPhoto?: boolean;
  storageWarning?: string;
  wish: string;
};
const initial = (): DayState => ({
  phase: 'idle',
  wish: '',
  interval: 2,
  hour: startHour,
  entries: [],
  pictures: [],
  archive: [],
  photosPaused: false,
});
export const activeDay = (s: DayState) => s.phase === 'watching' || s.phase === 'acting';
export const waitFor = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    let timer: ReturnType<typeof setTimeout>;
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });

// The sky transition can take longer than a fixed delay on a busy renderer.
async function waitForLight(viewer: Viewer, signal: AbortSignal) {
  for (let step = 0; !viewer.homeLightReady(); step++) {
    if (step >= 120) throw new Error('小屋光线还在变化，请稍后继续');
    viewer.wake(500);
    await waitFor(100, signal);
  }
  signal.throwIfAborted();
}

export async function askPi(snapshot: DayRequest, signal: AbortSignal) {
  const response = await fetch('/api/house-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snapshot),
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '暂时没有收到答复');
  return decision.parse(data);
}

export class HouseDay {
  private state: DayState = initial();
  private abort?: AbortController;
  private release?: () => void;
  private listeners = new Set<() => void>();
  constructor(
    private viewer: Viewer,
    private name: string,
    private key: string,
    private request = askPi,
    private camera?: DayCamera,
  ) {}
  snapshot = () => this.state;
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  private set(changes: Partial<DayState>) {
    this.state = { ...this.state, ...changes };
    for (const cb of this.listeners) cb();
  }

  restore() {
    try {
      const saved = savedDay.parse(JSON.parse(localStorage.getItem(this.key) || 'null'));
      const { entries, endedAt, finished, interval, wish, previous, idle, archive, photosPaused } =
        saved;
      this.set({
        entries,
        endedAt,
        previous,
        // Old journals kept only a diary paragraph from the day before.
        legacyDiary: saved.legacyDiary ?? (!archive.length ? previous : undefined),
        archive,
        photosPaused,
        interval,
        wish,
        hour: Math.min(endHour, startHour + entries.length * interval),
        phase: finished ? 'done' : idle ? 'idle' : 'paused',
      });
    } catch {
      /* No previous journal in this browser. */
    }
  }
  private save() {
    const { entries, endedAt, wish, interval, phase, previous, archive, photosPaused } = this.state;
    try {
      localStorage.setItem(
        this.key,
        JSON.stringify({
          entries,
          endedAt,
          wish,
          interval,
          previous,
          legacyDiary: this.state.legacyDiary,
          archive,
          photosPaused,
          idle: phase === 'idle',
          finished: phase === 'done',
        }),
      );
      if (this.state.storageWarning) this.set({ storageWarning: undefined });
    } catch {
      this.set({ storageWarning: '浏览器未能保存手记，刷新页面可能会丢失最新记录。' });
    }
  }

  pause = (error?: string) => {
    if (!this.abort) return;
    this.abort.abort();
    this.abort = undefined;
    this.release?.();
    this.release = undefined;
    this.set({ phase: 'paused', action: undefined, error });
    this.save();
  };
  finish = () => {
    this.pause();
    this.set({ phase: 'done', endedAt: Date.now(), error: undefined });
    this.save();
  };
  nextDay = () => {
    if (this.state.savingPhoto) return;
    this.pause();
    const { archive, entries, endedAt, legacyDiary, wish, photosPaused } = this.state;
    const last = entries.at(-1)?.action;
    const previous = last?.tool === 'diary' ? last.note : this.state.previous;
    this.state = initial();
    this.set({
      previous,
      legacyDiary,
      photosPaused,
      archive: entries.length
        ? [{ endedAt: endedAt ?? Date.now(), entries, wish }, ...archive]
        : archive,
    });
    this.save();
  };

  resumePhotos = () => {
    this.set({ photosPaused: false });
    this.save();
  };

  private async photograph(
    action: PhotoAction,
    hour: number,
    signal: AbortSignal,
    checkOwner: () => void,
  ): Promise<DayEntry> {
    const viewer = this.viewer;
    await waitFor(400, signal);
    await waitForLight(viewer, signal);
    checkOwner();
    const at = observe(viewer);
    const entry = { action, hour, at };
    if (!this.camera || this.state.photosPaused || !atPhotoSpot(at, action))
      return { ...entry, ok: false, result: '拍摄条件已改变，未拍照' };
    try {
      const { shot, png } = await this.camera.capture(action.shot, hour);
      checkOwner();
      // Once the write begins, its result belongs to this journal even if the
      // user takes over movement. No new turn starts until this entry is saved.
      this.set({ savingPhoto: true });
      const saved = await saveShot({ ...shot, location: placeName(at.room) }, png);
      return {
        ...entry,
        ok: true,
        photoId: saved.id,
        result: placeName(at.room) + '的' + shots[action.shot] + '已存入本机相册',
      };
    } catch (error) {
      if (!this.state.savingPhoto) checkOwner();
      if (error instanceof AlbumError && error.status === 507) this.set({ photosPaused: true });
      const reason = error instanceof Error ? error.message : '相册暂时不可用';
      return { ...entry, ok: false, result: ('未保存照片 · ' + reason).slice(0, 100) };
    }
  }

  async start(options?: { interval: 1 | 2; wish: string }) {
    const viewer = this.viewer,
      nav = viewer.navigator;
    if (this.abort || this.state.phase === 'done' || this.state.savingPhoto) return;
    if (
      !nav ||
      nav.environment !== homePlan ||
      nav.travelling ||
      nav.movementLocked ||
      viewer.dancing ||
      viewer.model?.emoteController?.playingLibrary
    ) {
      this.set({ error: '请先回到星灯小屋，解锁移动并结束其他活动' });
      return;
    }
    if (options) this.set(options);
    if (viewer.model?.currentPostureId) viewer.model.clearPosture();
    nav.interrupt();
    const controller = new AbortController();
    this.abort = controller;
    const { signal } = controller;
    const model = viewer.model,
      avatar = model?.vrm;
    const checkOwner = () => {
      signal.throwIfAborted();
      if (
        viewer.model !== model ||
        viewer.model?.vrm !== avatar ||
        viewer.navigator !== nav ||
        nav.environment !== homePlan ||
        (this.camera && !this.camera.current())
      )
        throw new Error('伙伴或场景已切换，今天的活动已暂停');
    };
    const takeOver = this.pause.bind(this, '已把控制权交还给你');
    nav.onTakeOver = takeOver;
    this.release = () => {
      if (nav.onTakeOver === takeOver) nav.onTakeOver = undefined;
      viewer.followDay(false);
    };
    this.set({ phase: 'watching', error: undefined });
    try {
      viewer.followDay(true);
      while (!signal.aborted) {
        const { hour, entries, wish, interval } = this.state;
        checkOwner();
        this.set({ phase: 'watching', action: undefined });
        viewer.setHome(dayLight(hour));
        viewer.wake(2500);
        await waitFor(1200, signal);
        await waitForLight(viewer, signal);
        checkOwner();
        const image = viewer.eyeView();
        this.set({ image });
        const action = await this.request(
          {
            name: this.name.slice(0, 80),
            wish,
            image,
            history: entries,
            photosPaused: this.state.photosPaused || !this.camera,
            hour,
            at: observe(viewer),
          },
          signal,
        );
        checkOwner();
        if ((action.tool === 'diary') !== (hour === endHour))
          throw new Error('模型没有返回本回合需要的动作');
        this.set({ phase: 'acting', action });
        const result =
          action.tool === 'take_photo' && (this.state.photosPaused || !this.camera)
            ? { ok: false, result: '已暂停自动拍照' }
            : await execute(viewer, action, signal);
        checkOwner();
        let entry: DayEntry;
        if (action.tool === 'take_photo' && result.ok) {
          entry = await this.photograph(action, hour, signal, checkOwner);
        } else {
          if (action.tool !== 'diary')
            await waitFor(action.tool === 'use_furniture' ? 4400 : 2100, signal);
          checkOwner();
          entry = { hour, action, at: observe(viewer), ...result };
        }
        const pictures = [...this.state.pictures];
        pictures[entries.length] = image;
        this.set({
          entries: [...entries, entry],
          pictures,
          hour: Math.min(endHour, hour + interval),
          savingPhoto: false,
        });
        if (action.tool === 'diary') {
          this.finish();
          return;
        }
        this.save();
      }
    } catch (err) {
      if (!signal.aborted)
        this.pause(
          err instanceof Error && !(err instanceof z.ZodError)
            ? err.message.slice(0, 100)
            : '小屋暂时不可用',
        );
    }
  }
}
