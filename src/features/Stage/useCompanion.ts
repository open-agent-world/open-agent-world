import { useCallback, useEffect, useRef, useState } from 'react';

import { type Action, destinationCue, requestedAction, startAction } from '@/libs/dialogue/actions';
import { readReply, remember } from '@/libs/dialogue/companion';
import { type ReplyScenario, isPreview, simulateReply } from '@/libs/dialogue/preview';
import { speak, stopVoice } from '@/libs/dialogue/say';
import { HOME, activities, isHomeActivity } from '@/libs/environment/homePlan';
import { blankJournal, useDialogueStore } from '@/store/dialogue';
import { useGlobalStore } from '@/store/global';
import type { Character } from '@/types/character';

export function useCompanion(character: Character, notify: (value: string) => void) {
  const { id, name } = character;
  const last = useDialogueStore((s) => s.journals[id]?.lines.at(-1));
  const turns = useDialogueStore((s) => s.journals[id]?.turns ?? 0);
  const viewer = useGlobalStore((s) => s.viewer);
  const scene = useDialogueStore((s) => s.scene);
  const [cue, setCue] = useState('');
  const scenario = useRef<ReplyScenario>('normal');
  const actionId = useRef(0);
  const [pending, setPending] = useState(false);
  const [dismissedLine, setDismissedLine] = useState<string>();
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const active = useRef<AbortController>();
  const voiceError = useCallback(
    () => notify('当前设备无法播放语音，请在设置中检查中文语音'),
    [notify],
  );
  const stop = useCallback(() => {
    active.current?.abort();
    active.current = undefined;
    actionId.current++;
    setPending(false);
    setCaption('');
    setCue('');
    setError('');
    stopVoice();
  }, []);
  const stopCall = useCallback(() => {
    setDismissedLine(useDialogueStore.getState().journals[id]?.lines.at(-1)?.id);
    stop();
  }, [id, stop]);
  useEffect(() => {
    scenario.current = 'normal';
    setDismissedLine(undefined);
    stop();
    return () => {
      active.current?.abort();
      active.current = undefined;
      stopVoice();
    };
  }, [id, stop]);

  useEffect(() => {
    actionId.current++;
    setCue('');
  }, [scene]);
  useEffect(() => {
    if (!cue) return;
    const timer = window.setTimeout(() => setCue(''), 4800);
    return () => window.clearTimeout(timer);
  }, [cue]);
  const act = (action: Action, fromChat = false) => {
    const run = ++actionId.current;
    if (!fromChat) stopVoice();
    const result = startAction(viewer, action, scene === 'home');
    if (result.error) {
      notify(result.error);
      return;
    }
    setCue('');
    result.done
      ?.then((ok) => {
        if (ok && !fromChat && run === actionId.current && !active.current) setCue(result.cue!);
      })
      .catch(() => {
        if (run === actionId.current) notify('动作未能完成，请重试');
      });
    return result.label;
  };

  const send = async (raw: string, retry = false, handsFree = false) => {
    const text = raw.trim();
    if (!text || active.current || !useDialogueStore.getState().hydrated) return;
    stopVoice();
    if (viewer.dancing) viewer.resetToIdle();
    const store = useDialogueStore.getState();
    if (!retry) store.append(id, 'user', text, handsFree);
    const next = useDialogueStore.getState().journals[id] ?? blankJournal;
    if (next.notes !== (store.journals[id] ?? blankJournal).notes) notify('已记在「记忆」里');
    else if (!retry && next.remember && next.notes.length >= 16 && remember(text))
      notify('记忆已满，未自动添加');
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setCaption('');
    setCue('');
    setError('');
    actionId.current++;
    const action = retry ? undefined : requestedAction(text);
    const local =
      isHomeActivity(action) || (action === 'stand' && viewer.navigator?.furniture)
        ? action
        : undefined;
    const performed = action && act(action, true);
    const run = actionId.current;
    const activity = performed
      ? '已触发' + performed
      : action
        ? '当前无法执行，请检查房间和移动锁'
        : viewer.navigator?.sitting
          ? viewer.navigator.furniture
            ? '正在' + activities[viewer.navigator.furniture]
            : '坐在沙发上'
          : viewer.navigator?.isWalking
            ? '走动中'
            : '站在镜头前';
    if (
      !action &&
      !viewer.model?.currentPostureId &&
      !viewer.navigator?.sitting &&
      !viewer.navigator?.isWalking
    )
      void viewer.navigator?.playTouchClip('nod', false, 'relaxed');
    const request = {
      activity,
      name,
      persona: next.persona,
      notes: next.notes,
      room:
        store.scene === 'home'
          ? HOME + '，' + { sunny: '白天', sunset: '黄昏', night: '夜晚' }[store.sky]
          : '空舞台',
      lines: next.lines
        .filter((l) => !l.placeholder)
        .slice(-20)
        .map((l) => ({ role: l.role, text: l.text.slice(0, 1600) })),
    };
    try {
      const update = (value: string) => {
        if (active.current === controller) setCaption(value);
      };
      let reply: string;
      // Furniture commands are local controls even without a connected chat model.
      if (local) {
        reply = performed
          ? destinationCue(local)
          : store.scene !== 'home'
            ? '我们先回星灯小屋吧。'
            : viewer.navigator?.movementLocked
              ? '先解锁移动，我就能过去啦。'
              : '等我准备好再试一次吧。';
      } else if (isPreview()) {
        const mode = scenario.current;
        scenario.current = 'normal';
        reply = await simulateReply(text, controller.signal, update, mode);
      } else {
        const result = await fetch('/api/companion', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(request),
        });
        if (!result.ok || !result.body)
          throw new Error(
            result.status === 503
              ? '模型暂未连接，请在设置中查看启动方式'
              : '服务暂时没有回应，请重试',
          );
        reply = await readReply(result.body, update);
      }
      if (active.current !== controller) return;
      const preserveAction = !!performed || run !== actionId.current;
      store.append(id, 'assistant', reply);
      setCaption('');
      if (handsFree) return { reply, preserveAction };
      speak(reply, false, voiceError, preserveAction);
    } catch (e) {
      if (controller.signal.aborted) return;
      setCaption('');
      setError(
        e instanceof Error && /[\u4E00-\u9FFF]/.test(e.message) ? e.message : '连接中断，请重试',
      );
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setPending(false);
      }
    }
  };
  const unanswered = !pending && last?.role === 'user';
  const greeting = turns > 0 ? '回来啦，今天想从哪里聊起？' : '你来啦，今天过得怎么样？';
  const message =
    cue ||
    caption ||
    (pending
      ? '让我想想…'
      : error ||
        (unanswered
          ? '要继续刚才的话题吗？'
          : last?.role === 'assistant'
            ? last.id === dismissedLine
              ? ''
              : last.text
            : greeting));
  return {
    message,
    isGreeting: message === greeting && !last,
    stopCall,
    send,
    pending,
    streaming: Boolean(caption),
    stop,
    error,
    unanswered,
    retry: () => send(last?.text || '', true),
    act,
    scenario,
    greet: () => {
      if (!isPreview() || active.current || viewer.dancing) return;
      const greeting = '回来啦！今天也想听听你的小故事。';
      setCue(greeting);
      speak(greeting, false);
    },
    dismissGreeting: () => {
      setCue('');
      stopVoice();
    },
    hasCue: Boolean(cue),
    replay: (text: string) => speak(text, true, voiceError),
  };
}
