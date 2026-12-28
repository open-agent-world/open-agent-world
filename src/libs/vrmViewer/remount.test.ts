import { expect, it, vi } from 'vitest';

import { Viewer } from './viewer';

it('releases a discarded GL context but never loses a canvas rebound in the same commit', async () => {
  const viewer = new Viewer();
  const canvas = document.createElement('canvas');
  const renderer = { dispose: vi.fn(), domElement: canvas, forceContextLoss: vi.fn() };
  Object.assign(viewer, { _canvas: canvas, _renderer: renderer });
  viewer.teardown();
  Object.assign(viewer, { _canvas: canvas });
  await Promise.resolve();
  expect(renderer.dispose).toHaveBeenCalledOnce();
  expect(renderer.forceContextLoss).not.toHaveBeenCalled();
  Object.assign(viewer, { _renderer: renderer });
  viewer.teardown();
  await Promise.resolve();
  expect(renderer.forceContextLoss).toHaveBeenCalledOnce();
});
it('does not lose a connected canvas acquired by another viewer during Fast Refresh', async () => {
  const viewer = new Viewer();
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const renderer = { dispose: vi.fn(), domElement: canvas, forceContextLoss: vi.fn() };
  Object.assign(viewer, { _canvas: canvas, _renderer: renderer });
  viewer.teardown();
  await Promise.resolve();
  canvas.remove();
  expect(renderer.forceContextLoss).not.toHaveBeenCalled();
});
