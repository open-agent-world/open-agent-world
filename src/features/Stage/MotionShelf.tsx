import {
  Check,
  FolderOpen,
  Play,
  Repeat,
  Search,
  Shuffle,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { isPreview } from '@/libs/dialogue/preview';
import { MOTION_CATEGORIES, type MotionClipMeta, loadMotionIndex } from '@/libs/motionLibrary';
import { type ImportProgress, importMotions } from '@/libs/motionLibrary/import';
import { jumps } from '@/libs/motionLibrary/jump';
import {
  type LocalMotionFile,
  listLocalMotions,
  removeLocalMotion,
} from '@/libs/motionLibrary/local';

import type { MotionPlayer } from './useMotionPlayer';

const favoritesKey = 'starhome.motion.favorites';
const categories = new Map(MOTION_CATEGORIES.map((item) => [item.key, item.label]));

export function useMotionCatalog(open: boolean, notify: (message: string) => void) {
  const [builtIn, setBuiltIn] = useState<MotionClipMeta[]>();
  const [files, setFiles] = useState<LocalMotionFile[]>();
  const [stars, setStars] = useState<string[]>([]);
  const [progress, setProgress] = useState<ImportProgress>();
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const busy = total > 0;
  useEffect(() => {
    if (!open) return;
    let live = true;
    setError('');
    if (!builtIn)
      loadMotionIndex()
        .then((data) => {
          if (live) setBuiltIn(data.clips);
        })
        .catch(() => {
          if (live) setError('内置动作暂时无法读取，重新打开动作库可重试');
        });
    if (!files && !busy)
      listLocalMotions()
        .then((items) => {
          if (live) setFiles((previous) => previous ?? items);
        })
        .catch(() => {
          if (live) setError('本机动作库不可用，请检查存储权限');
        });
    if (!isPreview()) {
      try {
        const saved = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
        if (Array.isArray(saved)) setStars(saved);
      } catch {
        /* The library can still play with storage disabled. */
      }
    }
    return () => {
      live = false;
    };
  }, [open]);
  function saveStars(ids: string[]) {
    setStars(ids);
    if (!isPreview()) {
      try {
        localStorage.setItem(favoritesKey, JSON.stringify(ids));
      } catch {
        notify('收藏仅在本次打开期间有效');
      }
    }
  }
  async function add(items: File[]) {
    if (busy || !items.length) return;
    setProgress(undefined);
    setTotal(items.length);
    try {
      const previous = await listLocalMotions();
      const result = await importMotions(items, previous, setProgress);
      setFiles([...result.added, ...previous]);
    } catch {
      setError('本机动作库不可用，请检查存储权限');
    } finally {
      setTotal(0);
    }
  }
  async function remove(file: LocalMotionFile) {
    try {
      await removeLocalMotion(file.id);
      setFiles((prev) => prev?.filter((f) => f.id !== file.id));
      saveStars(stars.filter((id) => !id.startsWith(file.id + ':')));
      setProgress(undefined);
    } catch {
      notify('移除失败，请检查本机存储权限');
    }
  }
  return { builtIn, files, progress, total, busy, error, add, remove, stars, saveStars };
}

interface Props {
  catalog: ReturnType<typeof useMotionCatalog>;
  player: MotionPlayer;
  close: () => void;
}

export function MotionShelf({ catalog, player, close }: Props) {
  const { builtIn, files, progress, total, busy, error, add, remove, stars, saveStars } = catalog;
  const { query, setQuery, category, setCategory, mode, setMode, speed, setSpeed, active } = player;
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(40);
  const [pending, setPending] = useState<LocalMotionFile>();
  const local = useMemo(() => files?.flatMap((file) => file.clips) ?? [], [files]);
  const all = useMemo(() => [...local, ...jumps, ...(builtIn ?? [])], [builtIn, local]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return all.filter((c) => {
      if (
        category === 'stars' ? !stars.includes(c.id) : category !== 'all' && c.category !== category
      )
        return false;
      const text = [
        c.label,
        categories.get(c.category),
        c.category === 'local' ? c.label + '.vrma' : c.file,
      ].join(' ');
      return text.toLocaleLowerCase().includes(term);
    });
  }, [all, category, query, stars]);
  useEffect(() => {
    setLimit(40);
    if (list.current) list.current.scrollTop = 0;
  }, [category, query, local]);
  function select(items: File[]) {
    if (!items.length || busy) return;
    setCategory('local');
    setQuery('');
    void add(items);
  }
  function start(clip: MotionClipMeta) {
    close();
    void player.play(clip, filtered);
  }

  return (
    <section className="sh-motions">
      <div className="sh-row">
        <small>
          {builtIn?.length ?? '…'} 内置 · {jumps.length} 组合 · {local.length} 导入
        </small>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept=".vrma"
          aria-label="选择 VRMA 动作"
          onChange={(event) => {
            select(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
        <button
          type="button"
          className="sh-cta"
          disabled={!files || busy}
          onClick={() => input.current?.click()}
        >
          <Upload size={15} />
          {busy ? (progress?.processed ?? 0) + ' / ' + total : '导入 VRMA'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="sh-row sh-motion-search">
        <label>
          <Search size={16} />
          <input
            type="search"
            placeholder="搜索动作或文件名"
            aria-label="搜索动作或文件名"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="动作分类"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="all">全部动作</option>
          <option value="local">我的导入</option>
          <option value="stars">我的收藏</option>
          {MOTION_CATEGORIES.filter(
            (c) => c.key !== 'local' && all.some((item) => item.category === c.key),
          ).map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <div className="sh-motion-options">
        <select
          aria-label="播放方式"
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
        >
          <option value="once">单次播放</option>
          <option value="repeat">单个循环</option>
          <option value="sequence">依次连播</option>
        </select>
        <select
          aria-label="播放速度"
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        >
          {[0.5, 0.75, 1, 1.25, 1.5, 2].map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
        <button
          type="button"
          className="sh-soft"
          disabled={!filtered.length}
          onClick={() => start(filtered[Math.floor(Math.random() * filtered.length)])}
        >
          <Shuffle size={15} />
          随机
        </button>
      </div>
      {category === 'local' && (
        <p>
          {isPreview() ? '预览模式，刷新后清空。' : '仅保存在此浏览器。'}支持多选或拖入 .vrma 文件。
        </p>
      )}
      {category === 'local' && progress && !busy && (
        <div className="sh-motion-report" role="status">
          新增 {progress.added.length} 个文件 · 重复 {progress.skipped} · 失败{' '}
          {progress.errors.length}
          {!!progress.errors.length && (
            <details>
              <summary>查看失败原因</summary>
              {progress.errors.map((message, i) => (
                <p key={i}>{message}</p>
              ))}
            </details>
          )}
        </div>
      )}
      {pending && (
        <div className="sh-motion-confirm" role="alert">
          <p>
            从本机移除「{pending.name}」的 {pending.clips.length} 个动作？原文件不受影响。
          </p>
          <div className="sh-row">
            <button type="button" onClick={() => setPending(undefined)}>
              <X size={15} />
              取消
            </button>
            <button
              type="button"
              disabled={busy}
              className="sh-cta"
              onClick={() => {
                if (active?.queue.some((c) => c.id.startsWith(pending.id + ':'))) player.stop();
                void remove(pending);
                setPending(undefined);
              }}
            >
              <Check size={15} />
              确认移除
            </button>
          </div>
        </div>
      )}
      <div className="sh-row">
        <small>
          {filtered.length} 个动作{category === 'extra' ? ' · 部分为起落片段' : ''}
        </small>
        {active && (
          <button type="button" className="sh-soft" onClick={player.stop}>
            <Square size={12} />
            停止播放
          </button>
        )}
      </div>
      <div className="sh-motion-list" ref={list}>
        {!filtered.length && (
          <p className="sh-motion-empty">
            <FolderOpen size={24} />
            {query
              ? '没有匹配的动作'
              : category === 'local'
                ? '导入的动作会出现在这里'
                : category === 'stars'
                  ? '点动作旁的星标即可收藏'
                  : '正在读取动作…'}
          </p>
        )}
        {filtered.slice(0, limit).map((c) => {
          const starred = stars.includes(c.id);
          const current = c.id === active?.clip.id;
          const file =
            c.category === 'local' ? files?.find((f) => c.id.startsWith(f.id + ':')) : undefined;
          return (
            <div className="sh-motion-item" key={c.id} data-current={current}>
              <button
                type="button"
                className="sh-motion-play"
                title={file?.name ?? c.file}
                aria-label={'播放' + c.label}
                onClick={() => start(c)}
              >
                {current && mode === 'repeat' ? (
                  <Repeat size={16} />
                ) : (
                  <Play size={15} fill="currentColor" />
                )}
                <span>
                  <strong>{c.label}</strong>
                  <small>
                    {categories.get(c.category)} · {c.durationS?.toFixed(1)} 秒
                    {c.category === 'combo' ? ' · 起跳至落地' : ''}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="sh-motion-star"
                aria-label={(starred ? '取消收藏' : '收藏') + c.label}
                aria-pressed={starred}
                onClick={() =>
                  saveStars(starred ? stars.filter((id) => id !== c.id) : [...stars, c.id])
                }
              >
                <Star size={17} fill={starred ? 'currentColor' : 'none'} />
              </button>
              {file && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={'移除' + file.name}
                  onClick={() => setPending(file)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          );
        })}
        {limit < filtered.length && (
          <button type="button" className="sh-soft" onClick={() => setLimit((n) => n + 40)}>
            显示更多 · 还剩 {filtered.length - limit} 个
          </button>
        )}
      </div>
    </section>
  );
}
