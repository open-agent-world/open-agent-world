import { BookmarkPlus, Download, Pencil, Search, Trash2, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { noteList, useDialogueStore, useJournal } from '@/store/dialogue';

interface Props {
  busy: boolean;
  id: string;
  memory: boolean;
  name: string;
  notify: (text: string) => void;
  replay: (text: string) => void;
  stop: () => void;
}

export default function ChatHistory({ id, name, memory, busy, stop, replay, notify }: Props) {
  const journal = useJournal(id);
  const { lines, notes } = journal;
  const patch = useDialogueStore((s) => s.patch);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState('');
  const [away, setAway] = useState(false);
  const follow = useRef(true);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current && !query && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, query]);
  const save = (value: string) => {
    const text = value.trim();
    if (!text) return;
    if (text.length > 120) {
      notify('单条记忆最多 120 字');
      return;
    }
    if (notes.length >= 16 && !editing && !notes.includes(text)) {
      notify('记忆已满，请先移除一条');
      return;
    }
    patch(id, {
      notes: noteList(
        notes.filter((n) => n !== editing),
        text,
      ),
    });
    setNote('');
    setEditing('');
    notify('记忆已保存');
  };
  if (memory)
    return (
      <>
        <p>这些内容只属于你和{name}。每次对话都会参考这里的记录，最多保留 16 条。</p>
        <label className="sh-row">
          自动记住称呼和偏好
          <input
            type="checkbox"
            checked={journal.remember}
            onChange={(e) => patch(id, { remember: e.target.checked })}
          />
        </label>
        <form
          className="sh-note"
          onSubmit={(e) => {
            e.preventDefault();
            save(note);
          }}
        >
          <textarea
            aria-label="记忆内容"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="比如，我喜欢在雨天听爵士乐"
            maxLength={120}
          />
          <div className="sh-row">
            <small>{notes.length} / 16</small>
            <div>
              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing('');
                    setNote('');
                  }}
                >
                  取消
                </button>
              )}
              <button type="submit" className="sh-cta" disabled={!note.trim()}>
                {editing ? '保存修改' : '添加记忆'}
              </button>
            </div>
          </div>
        </form>
        {!notes.length && <p>还没有共同记忆。把想让{name}记住的小事写在这里吧。</p>}
        {notes.map((n) =>
          removing === n ? (
            <div key={n} className="sh-remove-note">
              <p>移除“{n}”？原对话会保留。</p>
              <div className="sh-row">
                <button type="button" onClick={() => setRemoving('')}>
                  取消
                </button>
                <button
                  type="button"
                  className="sh-cta"
                  onClick={() => {
                    if (editing === n) {
                      setEditing('');
                      setNote('');
                    }
                    patch(id, { notes: notes.filter((v) => v !== n) });
                    setRemoving('');
                  }}
                >
                  确认移除
                </button>
              </div>
            </div>
          ) : (
            <div key={n} className="sh-row sh-noteitem">
              <span>{n}</span>
              <button
                type="button"
                title="编辑记忆"
                onClick={() => {
                  setNote(n);
                  setEditing(n);
                }}
              >
                <Pencil size={16} />
              </button>
              <button
                type="button"
                title="移除记忆"
                aria-label="移除记忆"
                onClick={() => setRemoving(n)}
              >
                <X size={18} />
              </button>
            </div>
          ),
        )}
        <p>移除记忆不会更改原对话。要彻底忘记一件事，请同时清空包含它的聊天记录。</p>
      </>
    );
  const results = lines.filter((line) =>
    line.text.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const download = () => {
    const content = lines
      .map(
        (l) =>
          new Date(l.at).toLocaleString() +
          '  ' +
          (l.role === 'user' ? '我' : name) +
          '\n' +
          l.text,
      )
      .join('\n\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    a.download = name + '的聊天记录.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <div className="sh-row sh-search">
        <Search size={16} />
        <input
          type="search"
          aria-label="搜索聊天记录"
          placeholder="搜索最近的对话"
          value={query}
          onChange={(e) => {
            follow.current = true;
            setAway(false);
            setQuery(e.target.value);
          }}
        />
      </div>
      <div
        className="sh-log"
        ref={log}
        onScroll={(event) => {
          const el = event.currentTarget;
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 36;
          setAway(!follow.current);
        }}
      >
        {!results.length && (
          <p>{lines.length ? '没有匹配的对话。' : '还没有对话，先和' + name + '打个招呼吧。'}</p>
        )}
        {results.map((line) => (
          <article key={line.id} data-me={line.role === 'user'}>
            <small>
              {line.role === 'user' ? '我' : name}
              {' · '}
              {new Date(line.at).toLocaleString('zh-CN', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </small>
            <div>{line.text}</div>
            {line.role === 'assistant' ? (
              <button type="button" title="朗读" disabled={busy} onClick={() => replay(line.text)}>
                <Volume2 size={14} />
              </button>
            ) : (
              <button
                type="button"
                title="添加到记忆"
                disabled={notes.includes(line.text)}
                onClick={() => save(line.text)}
              >
                <BookmarkPlus size={14} />
              </button>
            )}
          </article>
        ))}
      </div>
      {away && !query && (
        <button
          type="button"
          className="sh-latest sh-soft"
          onClick={() => {
            follow.current = true;
            if (log.current) log.current.scrollTop = log.current.scrollHeight;
            setAway(false);
          }}
        >
          回到最新消息 ↓
        </button>
      )}
      {confirm ? (
        <div>
          <p>清空与{name}的聊天记录？单独保存的记忆会保留。</p>
          <div className="sh-row">
            <button type="button" onClick={() => setConfirm(false)}>
              取消
            </button>
            <button
              type="button"
              className="sh-cta"
              onClick={() => {
                stop();
                follow.current = true;
                setAway(false);
                patch(id, { lines: [] });
                setQuery('');
                setConfirm(false);
              }}
            >
              确认清空
            </button>
          </div>
        </div>
      ) : (
        <div className="sh-row">
          <small>最近 {lines.length} 条</small>
          <button type="button" disabled={!lines.length} onClick={download}>
            <Download size={15} />
            导出
          </button>
          <button type="button" disabled={busy || !lines.length} onClick={() => setConfirm(true)}>
            <Trash2 size={15} />
            清空
          </button>
        </div>
      )}
    </>
  );
}
