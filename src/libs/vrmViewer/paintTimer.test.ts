import { afterEach, expect, it, vi } from 'vitest';

import { Viewer } from './viewer';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps a single pending frame on an early active callback and cancels it on stop', () => {
  const viewer = new Viewer();
  const raf = vi.fn(() => 11);
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.spyOn(performance, 'now').mockReturnValue(103);
  const wait = vi.spyOn(window, 'setTimeout');
  const cancel = vi.spyOn(window, 'clearTimeout');
  Object.assign(viewer, {
    _wantLoop: true,
    _renderer: { getPixelRatio: () => 1 },
    _lastPaint: 100,
    _wakeUntil: 1100,
    _hidden: false,
  });
  viewer.update();
  viewer.start();
  viewer.wake();
  expect(wait).toHaveBeenCalledOnce();
  expect(raf).not.toHaveBeenCalled();
  expect(viewer.perfStats().loopActive).toBe(true);
  viewer.stop();
  expect(cancel).toHaveBeenCalledWith(wait.mock.results[0].value);
  expect(viewer.perfStats().loopActive).toBe(false);
  viewer.start();
  expect(raf).toHaveBeenCalledOnce();
  viewer.stop();
});
