import {
  Mesh,
  MeshStandardMaterial,
  Points,
  ShaderMaterial,
  Sprite,
  Texture,
  Vector3,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Viewer } from '@/libs/vrmViewer/viewer';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('home lighting', () => {
  it('aligns the bath jet with the tap and shares the reduced-motion clock', () => {
    const viewer = new Viewer();
    viewer.setHome('sunny', 'clear', 'on');
    const home = viewer['home']!;
    const water = home.root.getObjectByName('ofuro-water') as Mesh;
    const stream = home.root.getObjectByName('ofuro-stream') as Mesh;
    const pond = home.root.getObjectByName('garden-pond') as Mesh;
    const clock = (water.material as ShaderMaterial).uniforms.waterClock;
    expect((pond.material as ShaderMaterial).uniforms.clockS).toBe(clock);
    expect((stream.material as ShaderMaterial).uniforms.waterClock).toBe(clock);
    const top = stream
      .localToWorld(new Vector3(0, 0.16, 0))
      .sub(water.getWorldPosition(new Vector3()));
    expect(top.x).toBeCloseTo(0.856);
    expect(top.y).toBeCloseTo(0.314);
    expect(top.z).toBeCloseTo(0.003);
    home.update(0, undefined, false, undefined, 0.1);
    expect(clock.value).toBeCloseTo(0.1);
    home.setWeather('clear', 'off');
    home.update(0.1, undefined, false, undefined, 0.2);
    expect(clock.value).toBeCloseTo(0.1);
    viewer.removeStage();
  }, 15000);

  it('clears the follow camera by the stairs and preserves the actual eye view', () => {
    const viewer = new Viewer();
    viewer.setHome('sunny');
    const home = viewer['home']!;
    const plants = home.root
      .getObjectByName('hall')!
      .children.filter((c) => c.name === 'foreground-plant');
    expect(plants.length).toBe(2);
    home.update(0, new Vector3(3.93, 0, 0.5));
    home.adjustForeground(new Vector3(3.93, 0.9, 3.49));
    expect(plants.filter((p) => p.visible)).toHaveLength(1);
    home.adjustForeground(new Vector3(3.98, 1.42, 0.5));
    expect(plants.every((p) => p.visible)).toBe(true);
    const box = home.root.getObjectByName('garden-window-plants')!;
    home.update(0, new Vector3(0, 0, 6.5));
    home.adjustForeground(new Vector3(0, 0.87, 8.2));
    expect(box.visible).toBe(false);
    home.adjustForeground(new Vector3(0, 1.4, 6.58));
    expect(box.visible).toBe(true);
    viewer.removeStage();
  }, 15000);
  it('keeps the glazed sliding leaf operable on both sides and the court visible from upstairs', () => {
    const viewer = new Viewer();
    viewer.setHome('sunny');
    const home = viewer['home']!;
    const frame = home.root.getObjectByName('engawa-wall')!;
    const door = frame.getObjectByName('door-engawa')!;
    const closed = door.position.x;
    expect(home.toggleDoor('engawa')).toBe(true);
    home.update(0, new Vector3(1.38, 0, -2.15), false, undefined, 0.6);
    expect(door.position.x).toBeCloseTo(closed - 1.8);
    expect(home.toggleDoor('engawa', new Vector3(1.38, 0, -2.15))).toBe(false);
    expect(home.toggleDoor('engawa', new Vector3(1.38, 0, -3.1))).toBe(true);
    home.update(1, new Vector3(-2.82, 0, -3.15), false, undefined, 0.6, undefined, 3.36);
    home.adjustForeground(new Vector3(-2.82, 1.47, -2.22));
    expect(door.position.x).toBeCloseTo(closed);
    expect(home.root.getObjectByName('garden-pond')?.visible).toBe(true);
    expect(frame.visible).toBe(true);
    expect(home.root.position.y).toBeCloseTo(-3.36);
    viewer.removeStage();
  }, 15000);
  it('retargets the existing room from its current lighting, preserving camera and character state', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const viewer = new Viewer();
    const tick = (frames: number, ms: number) => {
      for (let i = 0; i < frames; i++) {
        vi.advanceTimersByTime(ms);
        viewer['renderFrame']();
      }
    };
    viewer.setHome('sunny');
    const root = viewer['home']!.root;
    const main = viewer['_mainLight']!;
    const day = main.intensity;
    const bulb = root.children.find((child) => child instanceof Sprite) as Sprite;
    const daytimeGlow = bulb.material.opacity;
    viewer.setHome('night');
    expect(viewer['home']!.root === root).toBe(true);
    expect(main.intensity).toBe(day);
    tick(8, 50);
    const mid = main.intensity;
    expect(mid).toBeLessThan(day);
    expect(bulb.material.opacity).toBeGreaterThan(daytimeGlow);
    viewer.setHome('sunset');
    expect(main.intensity).toBe(mid);
    tick(30, 50);
    const sunset = main.intensity;
    expect(sunset).toBeLessThan(day);
    viewer.setHome('night');
    tick(15, 100);
    expect(main.intensity).toBeLessThan(Math.min(mid, sunset));
    viewer.setHome('sunny');
    tick(30, 50);
    expect(main.intensity).toBeCloseTo(day);
    viewer.setHome('night');
    tick(4, 100);
    expect(main.intensity).toBeCloseTo(mid, 5);
    expect(viewer.homeLightReady()).toBe(false);
    const textures = new Set<Texture>();
    root.traverse((child) => {
      if (child instanceof Mesh && child.material instanceof MeshStandardMaterial) {
        for (const value of Object.values(child.material)) {
          if (value instanceof Texture) textures.add(value);
        }
      }
    });
    expect(textures.size).toBeGreaterThanOrEqual(18);
    expect(main.castShadow).toBe(true);
    expect(viewer['_scene'].fog).not.toBeNull();
    for (const texture of textures)
      texture.addEventListener('dispose', () => textures.delete(texture));
    viewer.removeStage();
    expect(textures.size).toBe(0);
    expect(main.castShadow).toBe(false);
    expect(viewer['_scene'].fog).toBeNull();
  }, 15000);

  it('switches instantly and keeps dust still under reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const viewer = new Viewer();
    viewer.setHome('sunset');
    const day = viewer['_mainLight']!.intensity;
    const home = viewer['home']!;
    viewer.setHome('night');
    expect(viewer['_mainLight']!.intensity).toBeLessThan(day);
    const dust = home.root.children.find((child) => child instanceof Points)!;
    home.update(0);
    const before = dust.matrix.clone();
    home.update(2);
    expect(dust.matrix.equals(before)).toBe(true);
    viewer.setHome('night', 'snow', 'on');
    home.update(3, undefined, false, undefined, 0.1);
    expect(dust.matrix.equals(before)).toBe(false);
    expect(home.root.getObjectByName('outdoor-weather')?.visible).toBe(true);
    viewer.setHome('night', 'snow', 'off');
    const frozen = dust.matrix.clone();
    home.update(4, undefined, false, undefined, 0.1);
    expect(dust.matrix.equals(frozen)).toBe(true);
    viewer.removeStage();
  }, 15000);
});
