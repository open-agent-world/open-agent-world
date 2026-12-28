import { afterEach, expect, it, vi } from 'vitest';

import { isSpeaking, speak, stopVoice, subscribeSpeech } from './say';

const viewer = vi.hoisted(() => ({
  wake: vi.fn(),
  dancing: false,
  model: { mouthUntil: 0, emoteController: { expression: { set: vi.fn() } } },
  navigator: { sitting: true, startSpeechGesture: vi.fn(), stopSpeechGesture: vi.fn() },
}));
vi.mock('@/store/global', () => ({ useGlobalStore: { getState: () => ({ viewer }) } }));
vi.mock('@/store/dialogue', () => ({
  useDialogueStore: { getState: () => ({ speed: 1, voice: false }) },
}));
afterEach(() => {
  stopVoice();
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('owns the seated gesture, stops it on interrupt and ignores stale completion', () => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/?preview=companion');
  const changes = vi.fn();
  const off = subscribeSpeech(changes);
  const done = vi.fn();
  speak('坐着说话', true, undefined, false, done);
  expect(isSpeaking()).toBe(true);
  expect(viewer.navigator.startSpeechGesture).toHaveBeenCalledOnce();
  expect(viewer.model.mouthUntil).toBeGreaterThan(0);
  stopVoice();
  expect(viewer.navigator.stopSpeechGesture).toHaveBeenCalledOnce();
  expect(viewer.model.mouthUntil).toBe(0);
  expect(isSpeaking()).toBe(false);
  expect(changes).toHaveBeenCalledTimes(2);
  off();
  vi.runAllTimers();
  expect(done).not.toHaveBeenCalled();
});
it('finishes one simulated turn without disturbing an explicit activity', () => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/?preview=companion');
  const done = vi.fn();
  speak('去窗边', true, undefined, true, done);
  vi.runAllTimers();
  expect(done).toHaveBeenCalledOnce();
  expect(viewer.navigator.startSpeechGesture).not.toHaveBeenCalled();
  expect(viewer.navigator.stopSpeechGesture).not.toHaveBeenCalled();
  expect(viewer.model.mouthUntil).toBe(0);
});
