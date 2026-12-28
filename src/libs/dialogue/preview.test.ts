import { afterEach, expect, it, vi } from 'vitest';

import { reducedMotion, setPreviewTransition } from '@/libs/stageNav/travel';

import { isPreview, simulateDictation, simulateReply, temporaryStorage } from './preview';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
});

it('isolates a preview session and streams a local answer', async () => {
  expect(isPreview()).toBe(false);
  window.history.replaceState(null, '', '/?preview=companion');
  expect(isPreview()).toBe(true);
  const store = temporaryStorage();
  await store.setItem('draft', '临时');
  expect(await store.getItem('draft')).toBe('临时');
  expect(await temporaryStorage().getItem('draft')).toBeNull();
  vi.useFakeTimers();
  const partial = vi.fn();
  const reply = simulateReply('有点累', new AbortController().signal, partial);
  await vi.runAllTimersAsync();
  expect(partial.mock.calls.length).toBeGreaterThan(1);
  expect(await reply).toEqual(partial.mock.calls.at(-1)?.[0]);
});

it('cancels delayed output and transcription without late callbacks', async () => {
  vi.useFakeTimers();
  const out = vi.fn();
  const request = new AbortController();
  const reply = simulateReply('你好', request.signal, out, 'slow');
  const cancel = simulateDictation(out, out);
  request.abort();
  cancel();
  await expect(reply).rejects.toMatchObject({ name: 'AbortError' });
  await vi.runAllTimersAsync();
  expect(out).not.toHaveBeenCalled();
});

it('supports a recoverable simulated failure', async () => {
  vi.useFakeTimers();
  const failed = expect(
    simulateReply('你好', new AbortController().signal, vi.fn(), 'fail'),
  ).rejects.toThrow(/重试/);
  await vi.runAllTimersAsync();
  await failed;
});
it('lets a rehearsal test natural transitions without changing system settings', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  window.history.replaceState(null, '', '/?preview=companion');
  setPreviewTransition(false);
  expect(reducedMotion()).toBe(false);
  window.history.replaceState(null, '', '/');
  expect(reducedMotion()).toBe(true);
  setPreviewTransition(undefined);
  vi.unstubAllGlobals();
});
