import { ArrowUp, AudioLines, Mic, Plus, Sparkles, Square } from 'lucide-react';
import { type Ref, useEffect, useRef, useState } from 'react';

import { dictate } from '@/libs/dialogue/dictation';
import { isPreview, simulateDictation } from '@/libs/dialogue/preview';
import { stopVoice } from '@/libs/dialogue/say';
import { useDialogueStore, useJournal } from '@/store/dialogue';

interface Props {
  beginCall: () => void;
  id: string;
  inputRef?: Ref<HTMLInputElement>;
  name: string;
  notify: (text: string) => void;
  openTools: () => void;
  pending: boolean;
  send: (text: string) => void;
  stop: () => void;
  suggest: () => void;
}
export default function InputBar({
  id,
  name,
  pending,
  send,
  stop,
  suggest,
  notify,
  beginCall,
  openTools,
  inputRef,
}: Props) {
  const { draft } = useJournal(id);
  const patch = useDialogueStore((s) => s.patch);
  const hydrated = useDialogueStore((s) => s.hydrated);
  const [listening, setListening] = useState(false);
  const mic = useRef<() => void>();
  const change = (value: string) => patch(id, { draft: value.slice(0, 1200) });
  const finish = () => {
    mic.current?.();
    mic.current = undefined;
    setListening(false);
  };
  useEffect(() => {
    const suspend = () => {
      if (document.hidden) finish();
    };
    document.addEventListener('visibilitychange', suspend);
    return () => {
      document.removeEventListener('visibilitychange', suspend);
      mic.current?.();
    };
  }, [id]);
  const listen = () => {
    if (listening) {
      finish();
      return;
    }
    stopVoice();
    setListening(true);
    const capture: typeof dictate = isPreview() ? simulateDictation : dictate;
    mic.current = capture(
      (value) => change(draft + value),
      (value) => {
        change(draft + value);
        finish();
      },
      (message) => {
        finish();
        notify(message);
      },
    );
  };
  const submit = () => {
    if (pending || !draft.trim()) return;
    finish();
    send(draft);
  };
  return (
    <div className="sh-compose">
      <button
        type="button"
        className="sh-mobile sh-plus sh-glass"
        aria-label="更多互动"
        onClick={() => {
          finish();
          openTools();
        }}
      >
        <Plus size={22} />
      </button>
      <div className="sh-input sh-glass">
        <button
          type="button"
          title="话题灵感"
          aria-label="话题灵感"
          onClick={() => {
            finish();
            suggest();
          }}
        >
          <Sparkles size={21} />
        </button>
        <input
          ref={inputRef}
          aria-label="聊天内容"
          autoComplete="off"
          enterKeyHint="send"
          placeholder={listening ? '正在听…' : '和' + name + '聊点什么…'}
          disabled={!hydrated}
          value={draft}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
              e.preventDefault();
              submit();
            }
          }}
          maxLength={1200}
          readOnly={listening}
        />
        <button
          type="button"
          aria-label={listening ? '停止录音' : '语音听写'}
          aria-pressed={listening}
          title={listening ? '停止录音' : '语音听写'}
          onClick={listen}
        >
          {listening ? <AudioLines size={22} /> : <Mic size={21} />}
        </button>
        <button
          type="button"
          className="sh-send"
          title={pending ? '停止回复' : '发送'}
          aria-label={pending ? '停止回复' : '发送'}
          disabled={!pending && !draft.trim()}
          onClick={pending ? stop : submit}
        >
          {pending ? (
            <Square size={16} fill="currentColor" />
          ) : (
            <ArrowUp size={23} strokeWidth={2.6} />
          )}
        </button>
      </div>
      <button
        type="button"
        title="连续通话"
        aria-label="连续通话"
        className="sh-connect"
        onClick={() => {
          finish();
          beginCall();
        }}
      >
        <AudioLines size={24} />
      </button>
    </div>
  );
}
