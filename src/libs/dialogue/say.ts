import { useDialogueStore } from '@/store/dialogue';
import { useGlobalStore } from '@/store/global';

import { responseEmotion } from './companion';
import { isPreview } from './preview';

let release: (() => void) | undefined;
const listeners = new Set<() => void>();
export const isSpeaking = () => Boolean(release);
export const subscribeSpeech = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export function stopVoice() {
  release?.();
}

export function speak(
  text: string,
  force = false,
  onFailure?: () => void,
  preserveAction = false,
  onEnd?: () => void,
) {
  stopVoice();
  const { voice, voiceURI, speed } = useDialogueStore.getState();
  const { viewer } = useGlobalStore.getState();
  const model = viewer.model;
  const duration = Math.max(1.2, Math.min(text.length / 5.3 / speed, 24));
  const nav = viewer.navigator;
  const animate = model && !viewer.dancing;
  const gesture = animate && !preserveAction && !nav?.isWalking && !model.currentPostureId;
  let utterance: SpeechSynthesisUtterance | undefined;
  let timer: number | undefined;
  // A late callback must never stop the next turn or a different partner.
  const finish = (reason: 'end' | 'error' | 'stop') => {
    if (release !== cancel) return;
    release = undefined;
    listeners.forEach((notify) => notify());
    window.clearTimeout(timer);
    if (utterance) {
      utterance.onstart = utterance.onend = utterance.onerror = null;
      if (reason === 'stop') window.speechSynthesis?.cancel();
    }
    if (animate) model.mouthUntil = 0;
    if (gesture) nav?.stopSpeechGesture();
    if (reason === 'end') onEnd?.();
    if (reason === 'error') onFailure?.();
  };
  const cancel = () => finish('stop');
  release = cancel;
  listeners.forEach((notify) => notify());

  if (animate) {
    model.mouthUntil = performance.now() + duration * 1000;
    const emotion = responseEmotion(text);
    if (!preserveAction) model.emoteController?.expression.set(emotion, Math.min(duration, 4));
    if (gesture) nav?.startSpeechGesture(Math.min(9, duration), emotion);
    viewer.wake(duration * 1000);
  }
  if ((!force && !voice) || isPreview()) {
    timer = window.setTimeout(() => finish('end'), duration * 1000);
    return;
  }
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    finish('error');
    return;
  }
  try {
    utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    utterance.voice =
      voices.find((v) => v.voiceURI === voiceURI) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ??
      null;
    utterance.lang = utterance.voice?.lang || 'zh-CN';
    utterance.rate = speed;
    utterance.pitch = 1.12;
    utterance.onstart = () => {
      if (animate && release === cancel) model.mouthUntil = performance.now() + 60000;
    };
    utterance.onend = () => finish('end');
    utterance.onerror = () => finish('error');
    window.speechSynthesis.speak(utterance);
  } catch {
    finish('error');
  }
}
