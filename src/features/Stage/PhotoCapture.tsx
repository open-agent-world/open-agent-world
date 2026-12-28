import {
  Camera,
  CloudRain,
  Download,
  Flower2,
  Moon,
  RotateCcw,
  Snowflake,
  Sun,
  Sunset,
  Wind,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

import { EMPTY_STAGE_NAME } from '@/constants/stage';
import { type AlbumShot, saveShot } from '@/libs/album/client';
import { dayLight, placeName } from '@/libs/houseAgent/protocol';
import type { Viewer } from '@/libs/vrmViewer/viewer';
import { useDialogueStore } from '@/store/dialogue';
import type { Character } from '@/types/character';

export const lightOptions = [
  { id: 'sunny', label: '晴日', Icon: Sun },
  { id: 'sunset', label: '暮色', Icon: Sunset },
  { id: 'night', label: '星夜', Icon: Moon },
] as const;
export const weatherOptions = [
  { id: 'clear', label: '晴空', Icon: Wind },
  { id: 'rain', label: '细雨', Icon: CloudRain },
  { id: 'snow', label: '飘雪', Icon: Snowflake },
  { id: 'petals', label: '落樱', Icon: Flower2 },
] as const;

type Frame = { png: Blob; shot: AlbumShot };

/** Snapshot the identity and scene before the asynchronous PNG encoding starts. */
export async function takePhoto(
  viewer: Pick<Viewer, 'room' | 'capturePhoto' | 'homeLightReady'>,
  character: Pick<Character, 'id' | 'name'>,
  hour?: number,
  style?: 'portrait' | 'landscape',
): Promise<Frame> {
  const { scene, sky, weather } = useDialogueStore.getState();
  const light = hour === undefined ? sky : dayLight(hour);
  const home = scene === 'home';
  if (home && !viewer.homeLightReady()) throw new Error('小屋光线正在切换，请稍后再拍');
  const shot: AlbumShot = {
    id: nanoid(),
    characterId: character.id,
    name: character.name,
    location: home ? placeName(viewer.room) : EMPTY_STAGE_NAME,
    hour,
    sky: home ? lightOptions.find((item) => item.id === light)!.label : '舞台灯光',
    weather: home ? weatherOptions.find((item) => item.id === weather)?.label : undefined,
    source: style ? 'partner' : 'manual',
    createdAt: Date.now(),
  };
  return { shot, png: await viewer.capturePhoto(style) };
}

/** Keep one pending original at stage level so closing the panel cannot lose a failed save. */
export function usePhotoCapture(
  capture: () => Promise<Frame>,
  open: boolean,
  notify: (text: string) => void,
) {
  const [frame, setFrame] = useState<Frame & { saveError?: string; saved?: boolean }>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'capture' | 'save'>();
  const busy = useRef(false);
  useEffect(() => {
    if (open || pending) return;
    if (frame?.saved) setFrame(undefined);
    if (frame?.saveError) notify('未能写入相册，请打开「拍照」重试或下载原图');
    if (error) {
      notify(error);
      setError('');
    }
  }, [open, frame, error, pending, notify]);

  const run = async (retry?: Frame) => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      if (!retry) setPending('capture');
      const { shot, png } = retry || (await capture());
      setFrame({ shot, png });
      setPending('save');
      try {
        await saveShot(shot, png);
        setFrame({ shot, png, saved: true });
      } catch (err) {
        const saveError = err instanceof Error && err.message ? err.message : '请检查本机磁盘空间';
        setFrame({ shot, png, saveError });
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '拍照失败，请稍后重试');
    } finally {
      setPending(undefined);
      busy.current = false;
    }
  };
  return { frame, pending, error, take: () => run(), retry: () => run(frame) };
}

export type PhotoSession = ReturnType<typeof usePhotoCapture>;

/** A single object URL backs both long press and download, including during save retries. */
export function PhotoCapture({ photo }: { photo: PhotoSession }) {
  const { frame, pending, error, take, retry } = photo;
  const [preview, setPreview] = useState<{ png: Blob; src: string }>();
  const png = frame?.png;
  useEffect(() => {
    if (!png) return;
    const url = URL.createObjectURL(png);
    setPreview({ png, src: url });
    return () => URL.revokeObjectURL(url);
  }, [png]);
  if (!frame || !preview || preview.png !== frame.png)
    return (
      <>
        <button type="button" className="sh-cta" disabled={!!pending} onClick={take}>
          <Camera size={18} />
          {pending ? '正在拍摄…' : '拍一张'}
        </button>
        {error && <p role="alert">{error}</p>}
      </>
    );
  const { shot } = frame;
  const { src } = preview;
  return (
    <div className="sh-photo">
      <Image
        unoptimized
        loading="eager"
        src={src}
        alt={shot.name + '的照片'}
        width={480}
        height={270}
      />
      <div>
        <button className="sh-soft" type="button" disabled={!!pending} onClick={take}>
          <RotateCcw size={16} />
          {pending === 'capture' ? '正在拍摄…' : '重拍'}
        </button>
        <a className="sh-cta" href={src} download={shot.name + '-' + shot.createdAt + '.png'}>
          <Download size={17} />
          保存照片
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
      {frame.saveError ? (
        <>
          <p role="alert">未存入本机相册。{frame.saveError}。可下载或长按保存这张照片。</p>
          <button className="sh-soft" type="button" disabled={!!pending} onClick={retry}>
            <RotateCcw size={16} />
            重试保存
          </button>
        </>
      ) : (
        <small role="status">
          {frame.saved ? '已存入本机相册。' : '正在存入本机相册…'}手机也可以长按图片保存。
        </small>
      )}
    </div>
  );
}
