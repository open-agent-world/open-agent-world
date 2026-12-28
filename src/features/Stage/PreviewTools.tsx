import { FlaskConical, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { ReplyScenario } from '@/libs/dialogue/preview';
import { reducedMotion, setPreviewTransition } from '@/libs/stageNav/travel';

interface Props {
  greet: () => void;
  ready: boolean;
  setScenario: (mode: ReplyScenario) => void;
}

export function PreviewTools({ setScenario, greet, ready }: Props) {
  const [open, setOpen] = useState(false);
  const [short, setShort] = useState(reducedMotion);
  useEffect(() => () => setPreviewTransition(undefined), []);
  return (
    <aside
      className="sh-preview"
      onMouseDown={(event) => {
        // Triggering a local event while typing must not blur or commit the draft.
        if (document.activeElement instanceof HTMLInputElement) event.preventDefault();
      }}
    >
      <button
        type="button"
        className="sh-glass"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <FlaskConical size={14} />
        交互预演{open && <X size={14} />}
      </button>
      {open && (
        <div className="sh-preview-list">
          <small>临时数据 · 不收音</small>
          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              setOpen(false);
              greet();
            }}
          >
            主动问候
          </button>
          {(
            [
              ['normal', '正常回复'],
              ['slow', '延迟回复'],
              ['fail', '模拟失败'],
              ['long', '长字幕'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              onClick={() => {
                setOpen(false);
                setScenario(value);
              }}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPreviewTransition(!short);
              setShort(!short);
              setOpen(false);
            }}
          >
            {short ? '改用自然过渡' : '改用快速就位'}
          </button>
          <a href="/">退出预演</a>
        </div>
      )}
    </aside>
  );
}
