import dayjs from 'dayjs';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  ImageOff,
  Images,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';

import { type AlbumShot, deleteShot, listShots, shotUrl } from '@/libs/album/client';
import { clockLabel } from '@/libs/houseAgent/protocol';

const source = (shot: AlbumShot) => (shot.source === 'partner' ? '她拍的' : '我拍的');
const date = (shot: AlbumShot) => dayjs(shot.createdAt).format('YYYY年M月D日');
const time = (shot: AlbumShot) => dayjs(shot.createdAt).format('HH:mm');

/** Group by stable identity, even if a companion has changed names since the photo. */
function groupShots(shots: AlbumShot[]) {
  const groups = new Map<string, { days: Map<string, AlbumShot[]>; name: string }>();
  for (const shot of shots) {
    const group = groups.get(shot.characterId) || { name: shot.name, days: new Map() };
    const key = date(shot);
    const day = group.days.get(key) || [];
    day.push(shot);
    group.days.set(key, day);
    groups.set(shot.characterId, group);
  }
  return groups;
}

function Thumbnail({ shot, open }: { open: () => void; shot: AlbumShot }) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className="sh-album-thumb"
      aria-label={[shot.name, date(shot), time(shot), shot.location, source(shot)].join('，')}
      onClick={open}
    >
      {failed ? (
        <span className="sh-album-missing">
          <ImageOff size={18} /> 无缩略图
        </span>
      ) : (
        <Image
          unoptimized
          loading="lazy"
          src={shotUrl(shot.id, true)}
          width={384}
          height={240}
          alt=""
          onError={() => setFailed(true)}
        />
      )}
      <span className="sh-album-caption">
        <time dateTime={new Date(shot.createdAt).toISOString()}>{time(shot)}</time>
        {source(shot)}
      </span>
    </button>
  );
}

function Original({
  shot,
  position,
  count,
  back,
  move,
  removed,
}: {
  back: () => void;
  count: number;
  move: (offset: number) => void;
  position: number;
  removed: () => void;
  shot: AlbumShot;
}) {
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState('');
  const backButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const src = shotUrl(shot.id);
  useEffect(() => {
    if (confirm) cancelButton.current?.focus();
    else backButton.current?.focus();
  }, [confirm]);
  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    setError('');
    try {
      await deleteShot(shot.id);
      removed();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '删除失败，请重试');
      setDeleting(false);
    }
  };
  return (
    <>
      <div className="sh-album-nav">
        <button type="button" ref={backButton} onClick={back} disabled={deleting}>
          <ArrowLeft size={17} /> 返回相册
        </button>
        <span aria-live="polite">
          {position + 1} / {count}
        </span>
        <button
          aria-label="上一张"
          type="button"
          disabled={deleting || position === 0}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          aria-label="下一张"
          type="button"
          disabled={deleting || position === count - 1}
          onClick={() => move(1)}
        >
          <ChevronRight size={19} />
        </button>
      </div>
      {failed ? (
        <div className="sh-album-message">
          <ImageOff size={26} />
          <p role="alert">无法读取原图，请检查本机文件。</p>
          <button className="sh-soft" type="button" onClick={() => setFailed(false)}>
            <RotateCcw size={16} /> 重新加载
          </button>
        </div>
      ) : (
        <div className="sh-album-original">
          <Image
            unoptimized
            loading="eager"
            width={3840}
            height={2160}
            src={src}
            alt={shot.name + '在' + shot.location + '的照片'}
            onError={() => setFailed(true)}
            onLoad={({ currentTarget }) =>
              setSize(currentTarget.naturalWidth + ' × ' + currentTarget.naturalHeight)
            }
          />
          <a target="_blank" rel="noreferrer" href={src} title="打开原图" aria-label="打开原图">
            <Expand size={17} />
          </a>
        </div>
      )}
      <div className="sh-album-info">
        <strong>{shot.name}</strong>
        <span>{source(shot)}</span>
        <p>
          {[
            shot.location,
            shot.hour !== undefined && '小屋 ' + clockLabel(shot.hour),
            shot.sky,
            shot.weather,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <small>
          {date(shot)} {time(shot)}
          {size && '　' + size + ' · PNG'}
        </small>
      </div>
      {confirm ? (
        <div role="group" aria-label="删除照片" className="sh-album-actions">
          <p>从本机相册永久删除这张照片和原图？</p>
          {error && <p role="alert">{error}</p>}
          <button
            className="sh-soft"
            type="button"
            ref={cancelButton}
            disabled={deleting}
            onClick={() => {
              setConfirm(false);
              setError('');
            }}
          >
            取消
          </button>
          <button className="sh-cta" type="button" disabled={deleting} onClick={remove}>
            {deleting ? '正在删除…' : '确认删除'}
          </button>
        </div>
      ) : (
        <div className="sh-album-actions">
          <button className="sh-soft" type="button" onClick={() => setConfirm(true)}>
            <Trash2 size={16} /> 删除照片
          </button>
          {!failed && (
            <a className="sh-cta" href={src} download={shot.name + '-' + shot.createdAt + '.png'}>
              <Download size={17} /> 下载原图
            </a>
          )}
        </div>
      )}
    </>
  );
}

export function Album({
  initialShot,
  openCamera,
}: {
  initialShot?: string;
  openCamera: () => void;
}) {
  const [shots, setShots] = useState<AlbumShot[]>();
  const [selected, select] = useState(initialShot);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const scroll = useRef(0);
  const toolbar = useRef<HTMLDivElement>(null);
  const reload = () => setRevision((n) => n + 1);
  useEffect(() => {
    window.addEventListener('album:changed', reload);
    return () => window.removeEventListener('album:changed', reload);
  }, []);
  useEffect(() => {
    let stale = false;
    setError('');
    listShots()
      .then((list) => {
        if (!stale) setShots([...list].sort((a, b) => b.createdAt - a.createdAt));
      })
      .catch((err) => {
        if (!stale)
          setError(err instanceof Error && err.message ? err.message : '暂时无法读取相册');
      });
    return () => {
      stale = true;
    };
  }, [revision]);
  const groups = useMemo(() => groupShots(shots || []), [shots]);
  const visible = [...groups].filter(([id]) => !groups.has(filter) || filter === id);
  const order = visible.flatMap(([, group]) => [...group.days.values()].flat());
  const position = order.findIndex((shot) => shot.id === selected);
  const previous = useRef(initialShot);
  useEffect(() => {
    if (selected || !toolbar.current || !previous.current) return;
    const container = toolbar.current.parentElement!;
    const thumbs = container.querySelectorAll<HTMLButtonElement>('.sh-album-thumb');
    const index = order.findIndex((shot) => shot.id === previous.current);
    (thumbs[index] || toolbar.current.querySelector('button'))?.focus({ preventScroll: true });
    container.scrollTop = scroll.current;
    previous.current = undefined;
  });
  if (!shots && !error) return <p role="status">正在读取本机相册…</p>;
  if (selected && position !== -1)
    return (
      <Original
        key={selected}
        shot={order[position]}
        position={position}
        count={order.length}
        back={() => select(undefined)}
        move={(offset) => select(order[position + offset].id)}
        removed={() => {
          setShots((list) => list?.filter((item) => item.id !== selected));
          select(undefined);
        }}
      />
    );
  return (
    <>
      <div className="sh-album-nav" ref={toolbar}>
        <select
          aria-label="按伙伴筛选"
          value={groups.has(filter) ? filter : ''}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="">全部伙伴</option>
          {[...groups].map(([id, group]) => (
            <option key={id} value={id}>
              {group.name}
            </option>
          ))}
        </select>
        <span>{order.length} 张</span>
        <button className="sh-soft" type="button" onClick={openCamera}>
          <Camera size={17} /> 拍照
        </button>
      </div>
      {error ? (
        <div className="sh-album-message">
          <p role="alert">{error}</p>
          <button className="sh-soft" type="button" onClick={reload}>
            <RotateCcw size={16} /> 重试
          </button>
        </div>
      ) : selected ? (
        <p role="status">这张照片已不在本机相册中。</p>
      ) : !order.length ? (
        <div className="sh-album-message">
          <Images size={28} />
          <strong>还没有照片</strong>
          <p>你和伙伴拍下的照片都会留在这里。</p>
        </div>
      ) : null}
      {visible.map(([id, { name, days }]) => (
        <section className="sh-album-group" key={id}>
          <h3>{name}</h3>
          {[...days].map(([day, items]) => (
            <div key={day}>
              <h4>{day}</h4>
              <div className="sh-album-grid">
                {items.map((shot) => (
                  <Thumbnail
                    key={shot.id}
                    shot={shot}
                    open={() => {
                      previous.current = shot.id;
                      scroll.current = toolbar.current?.parentElement?.scrollTop || 0;
                      select(shot.id);
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
