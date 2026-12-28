import { expect, it, vi } from 'vitest';

import { songQueue } from './songRequest';

it('plays only the latest downloaded performance while the tools are open', async () => {
  const play = vi.fn();
  const queue = songQueue(play);
  const first = queue.select('A', Promise.resolve(['a', 'audio']));
  const last = queue.select('B', Promise.resolve(['b', 'track', 'camera']));
  await Promise.all([first, last]);
  expect(play).toHaveBeenCalledOnce();
  expect(play).toHaveBeenCalledWith('B', 'b', 'track', 'camera');
  const stale = queue.select('C', Promise.resolve(['c', 'audio']));
  queue.cancel();
  await stale;
  expect(play).toHaveBeenCalledOnce();
});
