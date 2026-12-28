import { expect, it } from 'vitest';

import { windowEffects } from './windowEffects';

it('fades between weather layers in the same batch, returning to zero draw calls when clear', () => {
  const fx = windowEffects(2.52, 1.91);
  fx.set('rain', false);
  expect(fx.advance(0.1, false)).toBeGreaterThan(0);
  fx.set('snow', true);
  expect(fx.advance(0.1, false)).toBeGreaterThan(0);
  expect(fx.pane.geometry.instanceCount).toBe(251);
  fx.set('petals', false);
  fx.advance(0.1, false);
  expect(fx.pane.geometry.instanceCount).toBe(300);
  fx.set('clear', false);
  fx.advance(2, false);
  expect(fx.pane.visible).toBe(false);
});
it('freezes precipitation and suppresses shooting stars with reduced motion', () => {
  const fx = windowEffects(2.52, 1.91);
  fx.set('clear', true);
  fx.advance(1, false);
  expect(fx.pane.visible).toBe(true);
  expect(fx.pane.geometry.instanceCount).toBe(1);
  fx.advance(1, true);
  expect(fx.pane.visible).toBe(false);
  fx.set('rain', true);
  expect(fx.advance(1, true)).toBe(1);
  expect(fx.pane.material.uniforms.clockS.value).toBe(1);
});
