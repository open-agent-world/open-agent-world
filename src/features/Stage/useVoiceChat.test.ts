import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { speak } from '@/libs/dialogue/say';

import type { useCompanion } from './useCompanion';
import { useVoiceChat } from './useVoiceChat';

vi.mock('@/libs/dialogue/say', () => ({ speak: vi.fn() }));

let mic: MockMic;
class MockMic {
  abort = vi.fn();
  addEventListener = vi.fn();
  onend!: () => void;
  onresult!: (event: unknown) => void;
  start() {
    mic = this;
  }
  hear(transcript: string, isFinal = true) {
    this.onresult({ results: [{ 0: { transcript }, isFinal }] });
  }
}
function setup() {
  const send = vi.fn().mockResolvedValue({ reply: '你好', preserveAction: false });
  const stop = vi.fn();
  const notify = vi.fn();
  const stopCall = vi.fn();
  const result = {} as { current: ReturnType<typeof useVoiceChat> };
  const root = createRoot(document.createElement('div'));
  function Harness() {
    result.current = useVoiceChat(
      'test',
      { send, stop, stopCall } as unknown as ReturnType<typeof useCompanion>,
      notify,
    );
    return null;
  }
  act(() => root.render(createElement(Harness)));
  const unmount = () => act(() => root.unmount());
  cleanup = unmount;
  act(() => {
    result.current.start();
  });
  return { result, send, stop, notify, stopCall };
}
let cleanup: () => void;
describe('hands-free voice chat', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    vi.stubGlobal('SpeechRecognition', MockMic);
    vi.stubGlobal('speechSynthesis', {});
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
  });
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('sends only the final transcript, then waits for speech output before listening again', async () => {
    const { result, send } = setup();
    const first = mic;
    act(() => first.hear('你', false));
    expect(result.current.heard).toBe('你');
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      first.hear('你好');
      first.onend();
    });
    expect(send).toHaveBeenCalledWith('你好', false, true);
    expect(result.current.phase).toBe('speaking');
    expect(mic).toBe(first);
    act(() => {
      vi.mocked(speak).mock.calls[0][4]!();
      vi.advanceTimersByTime(350);
    });
    expect(mic).not.toBe(first);
    expect(result.current.phase).toBe('listening');
    act(() => result.current.end());
    expect(mic.abort).toHaveBeenCalledOnce();
  });
  it('rehearses a controlled turn without requesting a microphone and supports interruption', async () => {
    window.history.replaceState(null, '', '/?preview=companion');
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('speechSynthesis', undefined);
    const { result, send, stopCall } = setup();
    expect(result.current.phase).toBe('listening');
    await act(async () => {
      result.current.simulate('今天真开心');
    });
    expect(send).toHaveBeenCalledWith('今天真开心', false, true);
    expect(result.current.phase).toBe('speaking');
    const oldEnd = vi.mocked(speak).mock.calls[0][4]!;
    act(() => {
      result.current.start();
      oldEnd();
      vi.advanceTimersByTime(400);
    });
    expect(result.current.phase).toBe('listening');
    expect(result.current.heard).toBe('');
    expect(stopCall).toHaveBeenCalledOnce();
    act(() => result.current.end());
    expect(result.current.phase).toBeUndefined();
  });
  it('keeps the last caption when a call does not receive any response', () => {
    const { result, stopCall } = setup();
    act(() => result.current.end());
    expect(stopCall).not.toHaveBeenCalled();
  });
  it('never sends unfinished speech', () => {
    const { send, notify, result } = setup();
    act(() => {
      mic.hear('半句', false);
      mic.onend();
    });
    expect(send).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledOnce();
    expect(result.current.phase).toBeUndefined();
  });
  it('ignores late events from an interrupted session and stops on pagehide', () => {
    const { send, result } = setup();
    const old = mic;
    act(() => {
      result.current.start();
      old.hear('迟到的事件');
      old.onend();
    });
    expect(old.abort).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(mic.abort).toHaveBeenCalledOnce();
    expect(result.current.phase).toBeUndefined();
  });
  it('does not reopen a microphone when a call ends during generation', async () => {
    const { result } = setup();
    await act(async () => {
      mic.hear('你好');
      mic.onend();
      result.current.end();
    });
    expect(speak).not.toHaveBeenCalled();
    expect(result.current.phase).toBeUndefined();
  });
});
