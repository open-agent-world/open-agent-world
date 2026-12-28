import { expect, it } from 'vitest';

import { homeScreens } from './homeScreens';

it('animates only the selected display and holds a still on reduced motion', () => {
  const { texture, update } = homeScreens();
  const initial = texture.version;
  update('tea', 1, false);
  expect(texture.version).toBe(initial);
  update('computer', 0, false);
  update('computer', 0.01, false);
  expect(texture.version).toBe(initial + 1);
  update('computer', 0.1, false);
  update('tv', 0.1, false);
  expect(texture.version).toBe(initial + 3);
  update('tv', 1, true);
  update('tv', 12, true);
  expect(texture.version).toBe(initial + 4);
  texture.dispose();
});
