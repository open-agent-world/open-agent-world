import { expect, it } from 'vitest';

import { getViewportFrame, mergeSuggestion, pointerSession } from './interaction';

it('respects the visible area and never subtracts the keyboard twice', () => {
  expect(getViewportFrame(812, { height: 460, offsetTop: 45 })).toEqual({
    height: 460,
    top: 45,
    compact: true,
  });
  expect(getViewportFrame(450, { height: 450, offsetTop: 0 })).toEqual({
    height: 450,
    top: 0,
    compact: false,
  });
  expect(getViewportFrame(844, undefined)).toEqual({ height: 844, top: 0, compact: false });
});
it('ignores clicks after a pinch or drag, then accepts the next tap', () => {
  const pointers = pointerSession();
  pointers.down(1, 0, 0);
  pointers.down(2, 20, 20);
  pointers.up(2);
  pointers.up(1);
  expect(pointers.blocked()).toBe(true);
  pointers.down(3, 10, 10);
  pointers.move(3, 30, 30);
  pointers.move(3, 10, 10);
  pointers.up(3);
  expect(pointers.blocked()).toBe(true);
  pointers.down(4, 10, 10);
  pointers.up(4);
  expect(pointers.blocked()).toBe(false);
});
it('appends suggestions without silently truncating a draft', () => {
  expect(mergeSuggestion('今晚', '喝茶')).toBe('今晚 喝茶');
  expect(mergeSuggestion('', '你好')).toBe('你好');
  expect(mergeSuggestion('1'.repeat(1199), '你好')).toBeNull();
});
