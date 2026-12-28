import { useCallback, useEffect, useRef, useState } from 'react';

import { dictate, recognitionEngine } from '@/libs/dialogue/dictation';
import { isPreview } from '@/libs/dialogue/preview';
import { speak } from '@/libs/dialogue/say';

import type { useCompanion } from './useCompanion';

type Phase = 'listening' | 'thinking' | 'speaking';
type Call = {
  abort?: () => void;
  replied?: boolean;
  simulate?: (text: string) => void;
  timer?: number;
};

export function useVoiceChat(
  id: string,
  { send, stop, stopCall }: ReturnType<typeof useCompanion>,
  notify: (message: string) => void,
) {
  const [phase, setPhase] = useState<Phase>();
  const [heard, setHeard] = useState('');
  const current = useRef<Call>();
  const end = useCallback(() => {
    const call = current.current;
    if (!call) return;
    current.current = undefined;
    window.clearTimeout(call.timer);
    call.abort?.();
    if (call.replied) stopCall();
    else stop();
    setPhase(undefined);
    setHeard('');
  }, [stop, stopCall]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') end();
    };
    const visibility = () => {
      if (document.hidden) end();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', end);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', end);
      end();
    };
  }, [id, end]);

  function listen(call: Call) {
    if (current.current !== call) return;
    window.clearTimeout(call.timer);
    setPhase('listening');
    setHeard('');
    function fail(message: string) {
      if (current.current !== call) return;
      end();
      notify(message);
    }
    const failed = () => fail('语音播放失败，已结束连续语音');
    const respond = async (text: string) => {
      if (current.current !== call) return;
      setPhase('thinking');
      setHeard(text);
      const result = await send(text.slice(0, 1200), false, true);
      if (current.current !== call) return;
      if (!result) {
        // Leave the failed message and retry affordance visible.
        current.current = undefined;
        setPhase(undefined);
        return;
      }
      call.replied = true;
      setPhase('speaking');
      call.timer = window.setTimeout(failed, 90_000);
      try {
        speak(result.reply, true, failed, result.preserveAction, () => {
          if (current.current !== call) return;
          window.clearTimeout(call.timer);
          call.timer = window.setTimeout(() => listen(call), 350);
        });
      } catch {
        failed();
      }
    };
    if (isPreview()) {
      call.simulate = (text) => {
        if (current.current !== call) return;
        call.simulate = undefined;
        void respond(text);
      };
    } else {
      call.abort = dictate(
        (text) => {
          if (current.current === call) setHeard(text);
        },
        respond,
        fail,
      );
    }
  }
  const start = () => {
    if (
      !isPreview() &&
      (!recognitionEngine() ||
        !window.speechSynthesis ||
        typeof SpeechSynthesisUtterance === 'undefined')
    ) {
      notify('当前浏览器无法连续语音，请用支持语音识别和朗读的浏览器');
      return false;
    }
    if (current.current) end();
    else stop();
    current.current = {};
    listen(current.current);
    return Boolean(current.current);
  };
  return {
    phase,
    heard,
    start,
    end,
    simulate: (text: string) => current.current?.simulate?.(text),
  };
}
