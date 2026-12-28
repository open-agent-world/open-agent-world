import {
  BookHeart,
  Camera,
  ChevronRight,
  Eye,
  Footprints,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Square,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { shotUrl } from '@/libs/album/client';
import { HouseDay, activeDay } from '@/libs/houseAgent/day';
import {
  type DayEntry,
  clockLabel,
  dayLight,
  describeAction,
  placeName,
} from '@/libs/houseAgent/protocol';
import type { Viewer } from '@/libs/vrmViewer/viewer';
import { characterSelectors, useCharacterStore } from '@/store/character';
import { useDialogueStore } from '@/store/dialogue';

import { takePhoto } from './PhotoCapture';

export function useHouseDay(
  viewer: Viewer,
  id: string,
  name: string,
  blocked: boolean,
  sky: 'sunny' | 'sunset' | 'night',
) {
  const day = useMemo(
    () =>
      new HouseDay(viewer, name, 'starlit.day.1.' + id, undefined, {
        current: () =>
          characterSelectors.currentCharacterId(useCharacterStore.getState()) === id &&
          useDialogueStore.getState().scene === 'home',
        capture: (shot, hour) => takePhoto(viewer, { id, name }, hour, shot),
      }),
    [viewer, id, name],
  );
  const state = useSyncExternalStore(day.subscribe, day.snapshot, day.snapshot);
  const running = activeDay(state);
  useEffect(() => {
    day.restore();
    const hide = () => {
      if (document.hidden) day.pause('离开页面时已暂停');
    };
    const stop = () => day.pause();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [day]);
  useEffect(() => {
    if (blocked) day.pause('其他活动开始了，随时可以继续');
  }, [day, blocked]);
  useEffect(() => {
    if (!running) return;
    return () => {
      if (viewer.currentEnvironment?.id === 'home') viewer.setHome(sky);
    };
  }, [viewer, running, sky]);
  return { day, state, running };
}
export type HouseSession = ReturnType<typeof useHouseDay>;
export function DayBadge({ session, open }: { open: () => void; session: HouseSession }) {
  const { day, state: s, running } = session;
  const Icon = running
    ? s.action?.tool === 'take_photo'
      ? Camera
      : s.phase === 'watching'
        ? Eye
        : Footprints
    : BookHeart;
  const label = running
    ? s.action
      ? describeAction(s.action)
      : '观察中…'
    : s.phase === 'done'
      ? '今日手记'
      : s.phase === 'paused'
        ? '已暂停'
        : '她的一天';
  return (
    <div className="sh-day-badge sh-glass" data-live={running}>
      <button type="button" onClick={open} aria-label="她的一天">
        <Icon size={17} />
        {s.phase !== 'idle' && <time>{clockLabel(s.hour)}</time>}
        <span>{label}</span>
        <ChevronRight size={14} />
      </button>
      {running && (
        <button type="button" aria-label="暂停她的一天" onClick={() => day.pause()}>
          <Pause size={15} fill="currentColor" />
        </button>
      )}
    </div>
  );
}

type OpenShot = (id: string) => void;

function DayPhoto({ id, label, openShot }: { id: string; label: string; openShot: OpenShot }) {
  const [missing, setMissing] = useState(false);
  if (missing) return <small>这张照片已删除或暂时无法读取</small>;
  return (
    <button
      className="sh-day-photo"
      type="button"
      onClick={() => openShot(id)}
      aria-label={'查看原图 · ' + label}
    >
      <img loading="lazy" src={shotUrl(id, true)} alt={label} onError={() => setMissing(true)} />
    </button>
  );
}

function JournalEntries({
  entries,
  pictures,
  openShot,
}: {
  entries: DayEntry[];
  openShot: OpenShot;
  pictures?: string[];
}) {
  return (
    <section className="sh-day-journal">
      {pictures && <h3>沿途手记 · {entries.length}</h3>}
      {entries
        .map(({ action, at, hour, result, ok, photoId }, i) => (
          <article key={hour}>
            <time>{clockLabel(hour)}</time>
            <div>
              <b>{describeAction(action)}</b>
              {(!pictures || action.tool !== 'diary') && <p>{action.note}</p>}
              {photoId && (
                <DayPhoto
                  key={photoId}
                  id={photoId}
                  label={clockLabel(hour) + ' ' + describeAction(action)}
                  openShot={openShot}
                />
              )}
              <small data-failed={!ok}>{result}</small>
              <details>
                <summary>{pictures?.[i] ? '她看到的画面' : '她当时的观察'}</summary>
                {pictures?.[i] && (
                  <img src={pictures[i]} alt={clockLabel(hour) + ' 行动前的视角'} />
                )}
                <p>{action.seen}</p>
                <small>
                  行动后 · {placeName(at.room)} ({at.x}, {at.z}) · {at.yaw}°
                </small>
              </details>
            </div>
          </article>
        ))
        .reverse()}
    </section>
  );
}

function PastDay({
  record,
  openShot,
}: {
  openShot: OpenShot;
  record: HouseSession['state']['archive'][number];
}) {
  const [expanded, setExpanded] = useState(false);
  const { entries, endedAt, wish } = record;
  const count = entries.filter(({ photoId }) => photoId).length;
  return (
    <details className="sh-day-line" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        {new Date(endedAt).toLocaleDateString('zh-CN')} · {entries.length} 条手记
        {count > 0 && ' · ' + count + ' 张照片'}
      </summary>
      {wish && <p>心愿 · {wish}</p>}
      {expanded && <JournalEntries entries={entries} openShot={openShot} />}
    </details>
  );
}

export function DayPanel({
  session,
  close,
  blocked,
  openShot,
}: {
  blocked: string;
  close: () => void;
  openShot: OpenShot;
  session: HouseSession;
}) {
  const { day, state: s, running } = session;
  const [wish, setWish] = useState(s.wish);
  const [interval, setIntervalHours] = useState(s.interval);
  const idle = s.phase === 'idle',
    finished = s.phase === 'done';
  const [vision, setVision] = useState('');
  useEffect(() => {
    if (!idle) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const r = await fetch('/api/house-agent', { signal: controller.signal, cache: 'no-store' });
        const status = await r.json();
        if (controller.signal.aborted || !status.localVision) return;
        setVision(status.ready ? '本地视觉已连接 · Qwen3-VL 4B' : '正在等待本地视觉服务');
        if (!status.ready) retry = setTimeout(check, 5000);
      } catch {
        // The day can still be started with an independently configured endpoint.
      }
    }
    void check();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [idle]);
  const last = s.entries.at(-1);
  const diary = last?.action.tool === 'diary' ? last.action.note : '';
  const Icon = { sunny: Sunrise, sunset: Sunset, night: Moon }[dayLight(s.hour)];
  return (
    <>
      <section className="sh-day-view" data-empty={!s.image}>
        {s.image && <img src={s.image} alt="她眼前的小屋" />}
        <div>
          <Icon size={24} /> <strong>{clockLabel(s.hour)}</strong>{' '}
          <span>{s.image ? '她的视角' : finished ? '今日手记' : '星灯小屋'}</span>
        </div>
        <progress value={s.hour - 7} max="16" aria-label="一天的进度" />
      </section>
      {idle && (
        <>
          <p>
            从早上七点到夜里十一点，由她安排这一天。她可以去茶亭歇脚、上楼照镜子，也可以挑个喜欢的地方拍风景或人像。
          </p>
          {vision && <small role="status">{vision}</small>}
          <div className="sh-day-pace">
            {([2, 1] as const).map((step) => (
              <button
                key={step}
                type="button"
                aria-pressed={interval === step}
                onClick={() => setIntervalHours(step)}
              >
                {step === 2 ? '速览 · 8 次选择' : '慢看 · 16 次选择'}
              </button>
            ))}
          </div>
          <input
            type="text"
            maxLength={120}
            aria-label="今日心愿"
            value={wish}
            onChange={(e) => setWish(e.target.value)}
            placeholder="今日心愿（选填，留空让她自由安排）"
          />
          <small>
            本地模型会收到游戏内的视角小图、位置、心愿和当天经历。小图仅在本页保留，文字手记存在浏览器里，她主动拍的照片会存入本机相册。切到后台自动暂停。
          </small>
        </>
      )}
      {s.action && (
        <div className="sh-day-line">
          <b>{describeAction(s.action)}</b>
          <p>{s.action.note}</p>
        </div>
      )}
      {running && !s.action && (
        <p role="status">
          {s.hour === 23
            ? '她正在回想今天的经历，写下晚安日记…'
            : '她正在观察周围，想想下一步去哪里…'}
        </p>
      )}
      {!finished && (blocked || s.error) && <p role="alert">{blocked || s.error}</p>}
      {s.storageWarning && <p role="alert">{s.storageWarning}</p>}
      {s.savingPhoto && <p role="status">正在存入本机相册…</p>}
      {s.photosPaused && (
        <div className="sh-day-line">
          <p role="alert">磁盘空间不足，自动拍照已暂停。清理空间后可以恢复拍照。</p>
          <button className="sh-soft" type="button" onClick={day.resumePhotos}>
            恢复自动拍照
          </button>
        </div>
      )}
      {diary && (
        <div className="sh-day-line">
          <b>晚安日记</b>
          <p>{diary}</p>
        </div>
      )}
      <div className="sh-day-commands">
        {running ? (
          <button className="sh-cta" type="button" onClick={() => day.pause()}>
            <Pause size={16} />
            暂停
          </button>
        ) : (
          !finished && (
            <button
              className="sh-cta"
              type="button"
              disabled={!!blocked || s.savingPhoto}
              onClick={() => {
                void day.start(idle ? { wish: wish.trim(), interval } : undefined);
                if (activeDay(day.snapshot())) close();
              }}
            >
              <Play size={16} fill="currentColor" />
              {idle ? '开始这一天' : '继续这一天'}
            </button>
          )
        )}
        {!idle && !finished && (
          <button className="sh-soft" type="button" onClick={day.finish}>
            <Square size={14} />
            结束
          </button>
        )}
        {finished && (
          <button
            type="button"
            className="sh-soft"
            disabled={s.savingPhoto}
            onClick={() => {
              day.nextDay();
              setWish('');
              setIntervalHours(2);
            }}
          >
            <RotateCcw size={15} />
            保存手记，开始新一天
          </button>
        )}
      </div>
      {!idle && s.wish && <small>今日心愿 · {s.wish}</small>}
      {s.entries.length > 0 && (
        <JournalEntries entries={s.entries} pictures={s.pictures} openShot={openShot} />
      )}
      {s.archive.length > 0 && (
        <section className="sh-day-archive">
          <h3>往日手记 · {s.archive.length}</h3>
          {s.archive.map((record, i) => (
            <PastDay key={record.endedAt + ':' + i} record={record} openShot={openShot} />
          ))}
        </section>
      )}
      {s.legacyDiary && (
        <details className="sh-day-line">
          <summary>以前的晚安日记</summary>
          <p>{s.legacyDiary}</p>
        </details>
      )}
    </>
  );
}
