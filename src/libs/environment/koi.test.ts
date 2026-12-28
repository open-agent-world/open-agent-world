import * as T from 'three';
import { expect, it, vi } from 'vitest';

import { bridge, pond } from './housePlan';
import { buildKoi } from './koi';
import { koiCount, koiSchool } from './koiSchool';
import { buildPond } from './pond';

it('keeps the school below water and clear of shore and pier centres during ten minutes of foraging', () => {
  const a = koiSchool();
  let radial = 0,
    pier = Infinity,
    gap = Infinity,
    minCover = Infinity,
    largestStep = 0;
  const previous = a.pose.map((p) => p.clone());
  const distance = a.pose.map(() => 0);
  const held = a.pose.map(() => 0);
  let longestPause = 0,
    noseGap = Infinity;
  for (let tick = 0; tick < 36000; tick++) {
    a.advance(1 / 60);
    for (let i = 0; i < koiCount; i++) {
      const p = a.pose[i];
      const diff = Math.hypot(p.x - previous[i].x, p.y - previous[i].y);
      distance[i] += diff;
      held[i] = diff < 0.0004 ? held[i] + 1 : 0;
      longestPause = Math.max(longestPause, held[i]);
      const noseX = p.x + 0.38 * a.swim[i].x * p.z,
        noseZ = p.y + 0.38 * a.swim[i].y * p.z;
      noseGap = Math.min(
        noseGap,
        Math.hypot(
          Math.abs(noseX - (bridge.x - pond.x)) - 0.774,
          noseZ - Math.round(noseZ / 1.082) * 1.082,
        ),
      );
      previous[i].copy(p);
      largestStep = Math.max(largestStep, diff);
      minCover = Math.min(minCover, p.w - 0.192 * p.z);
      radial = Math.max(radial, Math.hypot(p.x / pond.rx, p.y / pond.rz));
      const dx = Math.abs(p.x - (bridge.x - pond.x)) - 0.774;
      pier = Math.min(pier, Math.hypot(dx, p.y - Math.round(p.y / 1.082) * 1.082));
      for (let j = 0; j < i; j++) {
        const q = a.pose[j];
        gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y));
      }
    }
  }
  expect(Math.min(...distance)).toBeGreaterThan(100);
  expect(noseGap).toBeGreaterThan(0.11);
  expect(longestPause).toBeLessThan(60);
  expect(radial).toBeLessThan(0.84);
  expect(pier).toBeGreaterThan(0.275);
  expect(gap).toBeGreaterThan(0.32);
  expect(minCover).toBeGreaterThan(0.01);
  expect(largestStep).toBeLessThan(0.019);
});

it('keeps swimming and wake history identical at 30 and 60 Hz, with stationary, aging tail impulses', () => {
  const a = koiSchool(),
    b = koiSchool();
  for (let i = 0; i < 480; i++) a.advance(1 / 60);
  for (let i = 0; i < 240; i++) b.advance(1 / 30);
  expect(a.pose).toEqual(b.pose);
  expect(a.pulses).toEqual(b.pulses);
  const pulse = a.pulses.find((v) => v.z < 0.6 && v.w > 0)!;
  const mark = pulse.clone();
  a.advance(0.15);
  expect(pulse.x).toEqual(mark.x);
  expect(pulse.y).toEqual(mark.y);
  expect(pulse.z - mark.z).toBeCloseTo(0.15);
});

it('freezes the body, fins and existing wake when motion is disabled', () => {
  const root = new T.Group(),
    home = buildPond(root);
  const u = (root.getObjectByName('garden-pond') as T.Mesh<T.BufferGeometry, T.ShaderMaterial>)
    .material.uniforms;
  home.update(0.8, false, 'clear', new T.Vector3(1, 0, 0));
  const before = JSON.stringify([u.koiPose.value, u.koiSwim.value, u.tailWave.value]);
  home.update(1, true, 'rain', new T.Vector3(0, 0, 1));
  expect(JSON.stringify([u.koiPose.value, u.koiSwim.value, u.tailWave.value])).toBe(before);
  home.dispose();
});

it('uses one batch, skips invisible fish and restores the render target and flags even on errors', () => {
  const clock = new T.Uniform(0);
  const school = buildKoi(clock, new T.Texture(), new T.Texture());
  const frustum = new T.Frustum();
  for (const plane of frustum.planes) plane.setComponents(1, 0, 0, 10);
  const left = frustum.planes[0];
  left.constant = -6;
  const original = new T.WebGLRenderTarget(2, 2);
  const render = vi.fn((scene: T.Scene) => {
    const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry>;
    expect(mesh.geometry.instanceCount).toEqual(koiCount);
    expect(mesh.geometry.attributes.position.count).toBeGreaterThan(1200);
    expect(mesh.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
  });
  const renderer = {
    render,
    xr: { enabled: true },
    shadowMap: { autoUpdate: true },
    autoClear: true,
    state: { buffers: { depth: { setMask: vi.fn() } } },
    getClearAlpha: () => 0.74,
    setClearAlpha: vi.fn(),
    getActiveMipmapLevel: () => 0,
    getActiveCubeFace: () => 0,
    getRenderTarget: () => original,
    setRenderTarget: vi.fn(),
  };
  function draw() {
    school.render(
      renderer as unknown as T.WebGLRenderer,
      frustum,
      new T.Vector3(0, 2, 1),
      new T.Vector3(),
    );
  }
  draw();
  expect(render).not.toHaveBeenCalled();
  expect(school.uniforms.koiWakes.value).toBe(0);
  // The eastern fish starts at x = 3.14. Its wake alone can enter the view.
  left.constant = -4.7;
  draw();
  expect(school.uniforms.koiWakes.value).toBe(1 << 5);
  expect(school.uniforms.koiBodies.value).toBe(0);
  expect(render).not.toHaveBeenCalled();
  left.constant = -3;
  draw();
  draw();
  expect(school.uniforms.koiBodies.value).toBe(1 << 5);
  expect(render).toHaveBeenCalledTimes(1);
  // Turning in place during reduced motion can expose previously hidden tiles.
  left.constant = 10;
  draw();
  expect(school.uniforms.koiBodies.value).toBe((1 << koiCount) - 1);
  expect(render).toHaveBeenCalledTimes(2);
  clock.value += 0.016;
  render.mockImplementationOnce(() => {
    throw new Error('interrupted');
  });
  expect(draw).toThrow('interrupted');
  expect(renderer.xr.enabled && renderer.shadowMap.autoUpdate).toBe(true);
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(original, 0, 0);
  expect(renderer.setClearAlpha).toHaveBeenLastCalledWith(0.74);
  school.dispose();
  original.dispose();
});
