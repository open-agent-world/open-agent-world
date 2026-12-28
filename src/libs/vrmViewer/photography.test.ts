import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';

import { ClickMarks } from '../stageNav/clickMark';
import { HoverArrow } from '../stageNav/hoverArrow';
import { Viewer } from './viewer';

// Provide the foreground fixture below without constructing the full house.
vi.mock('@/libs/environment/home', () => ({ buildHome: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(aspect = 16 / 9) {
  const viewer = new Viewer();
  const scene = viewer['_scene'];
  const stage = new T.Group();
  const plant = new T.Group();
  const dust = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ size: 0.02 }));
  stage.add(plant, dust);
  const root = new T.Group();
  const head = new T.Object3D();
  head.position.set(0, 1.44, 0);
  head.layers.enable(5);
  root.add(head);
  const model = {
    navRoot: root,
    vrm: { humanoid: { getNormalizedBoneNode: (id: string) => (id === 'head' ? head : null) } },
    update: vi.fn(),
  };
  const camera = new T.PerspectiveCamera(43, aspect);
  camera.position.set(1, 1.4, 3);
  camera.lookAt(head.position);
  camera.zoom = 1.21;
  camera.filmOffset = 0.72;
  camera.updateProjectionMatrix();
  // The live camera carries an audio listener which cannot be cloned.
  const listener = new T.Object3D();
  listener.clone = () => {
    throw new Error('unexpected audio listener clone');
  };
  camera.add(listener);
  scene.add(stage, root);
  const arrow = new HoverArrow(scene);
  arrow.show({ id: 'seat', x: 1, y: 0, z: 1 });
  new ClickMarks(scene).show({ x: 1, z: 2 }, 'accept');
  const mark = scene.children.at(-1)!;
  const home = {
    adjustForeground: vi.fn(() => {
      plant.visible = false;
    }),
    update: vi.fn(),
  };
  const gl = {
    FRAMEBUFFER: 1,
    FRAMEBUFFER_COMPLETE: 2,
    NO_ERROR: 0,
    checkFramebufferStatus: vi.fn(() => 2),
    getError: () => 0,
    isContextLost: vi.fn(() => false),
  };
  const previous = new T.WebGLRenderTarget(2, 2);
  const dispose = vi.fn();
  const renderer = {
    capabilities: { maxSamples: 4 },
    domElement: { width: 640, height: 360 },
    getActiveCubeFace: () => 3,
    getActiveMipmapLevel: () => 1,
    getContext: () => gl,
    getRenderTarget: () => previous,
    outputColorSpace: T.SRGBColorSpace,
    readRenderTargetPixels: vi.fn(
      (
        _target: T.WebGLRenderTarget,
        _x: number,
        _y: number,
        w: number,
        h: number,
        data: Uint8Array,
      ) => {
        data[0] = 8;
        data.set([102, 43, 17, 128], 4);
        data[(h - 1) * w * 4] = 19;
      },
    ),
    render: vi.fn<[T.Scene, T.PerspectiveCamera], void>(),
    setRenderTarget: vi.fn((target: T.WebGLRenderTarget) => {
      if (target !== previous) target.addEventListener('dispose', dispose);
    }),
    shadowMap: { autoUpdate: true, needsUpdate: true },
    xr: { enabled: true },
  };
  Object.assign(viewer, {
    _camera: camera,
    _renderer: renderer,
    _currentStage: stage,
    model,
    home,
  });
  const png = new Blob(['test'], { type: 'image/png' });
  const encode = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation((cb) => cb(png));
  const restored = () => {
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(previous, 3, 1);
    expect(renderer.shadowMap).toEqual({ autoUpdate: true, needsUpdate: true });
    expect(renderer.xr.enabled).toBe(true);
    expect(renderer.domElement).toEqual({ width: 640, height: 360 });
    expect(dust.material.size).toBe(0.02);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(arrow.visible && mark.visible && plant.visible).toBe(true);
    expect(arrow.target?.id).toBe('seat');
    expect(root.layers.mask).toBe(1);
    expect(head.layers.mask).toBe(33);
    expect(model.update).not.toHaveBeenCalled();
    expect(home.update).not.toHaveBeenCalled();
    expect(viewer.frameCount).toBe(0);
  };
  return {
    arrow,
    camera,
    dust,
    encode,
    gl,
    head,
    home,
    mark,
    plant,
    png,
    renderer,
    restored,
    root,
    stage,
    viewer,
  };
}

it.each([
  [16 / 9, 3840, 2160],
  [390 / 844, 1774, 3840],
])('captures the unchanged projection at aspect %f without controls', async (aspect, w, h) => {
  const { viewer, renderer, camera, arrow, dust, mark, home, png, encode, restored } =
    setup(aspect);
  renderer.render.mockImplementation((_scene, lens) => {
    expect(arrow.visible || mark.visible).toBe(false);
    expect(dust.material.size).toBeCloseTo((0.02 * h) / 360);
    expect(lens).not.toBe(camera);
    expect(lens.projectionMatrix).toEqual(camera.projectionMatrix);
    expect(lens.position).toEqual(camera.position);
    expect(lens.quaternion).toEqual(camera.quaternion);
    expect(renderer.shadowMap).toEqual({ autoUpdate: false, needsUpdate: false });
  });
  const shot = viewer.capturePhoto();
  restored();
  expect(await shot).toBe(png);
  expect(home.adjustForeground).not.toHaveBeenCalled();
  expect(renderer.render).toHaveBeenCalledTimes(1);
  const [target, x, y, width, height, data] = renderer.readRenderTargetPixels.mock.calls[0];
  expect([x, y]).toEqual([0, 0]);
  expect([target.width, target.height, width, height]).toEqual([w, h, w, h]);
  expect(target.texture.colorSpace).toBe(T.SRGBColorSpace);
  expect(target.texture.internalFormat).toBe('RGBA8');
  expect(target.samples).toBe(4);
  expect([data[0], data[(h - 1) * w * 4]]).toEqual([19, 8]);
  const edge = (h - 1) * w * 4 + 4;
  expect([...data.subarray(edge, edge + 4)]).toEqual([203, 86, 34, 128]);
  expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/png');
});

it('frames the live face from the unobstructed side with room above the eyes', async () => {
  const { viewer, renderer, stage, head, camera, restored } = setup();
  const wall = new T.Mesh(new T.BoxGeometry(0.35, 1, 0.1));
  wall.position.set(0.25, 1.15, 0.85);
  stage.add(wall);
  stage.updateMatrixWorld();
  head.position.y = 1.07;
  await viewer.capturePhoto('portrait');
  restored();
  const lens = renderer.render.mock.calls[0][1];
  lens.updateMatrixWorld();
  const eye = new T.Vector3(0, 1.13, 0).project(lens);
  expect(Math.abs(eye.x)).toBeLessThan(0.1);
  expect(eye.y).toBeCloseTo(1 / 3, 1);
  expect(lens.position.x).toBeLessThan(0);
  expect(camera.position.toArray()).toEqual([1, 1.4, 3]);
  expect(renderer.readRenderTargetPixels.mock.calls[0].slice(3, 5)).toEqual([3072, 3840]);
});

it('keeps the mirror layer and restores cutaways and masks even if a landscape read fails', async () => {
  const { viewer, renderer, head, root, plant, encode, restored } = setup();
  root.rotation.y = Math.PI / 2;
  renderer.render.mockImplementation((_scene, lens) => {
    expect(plant.visible).toBe(false);
    expect(head.layers.mask).toBe(1 << 30);
    expect(root.layers.test(lens.layers)).toBe(false);
    expect(lens.position.y).toBeCloseTo(1.5);
    expect(lens.getWorldDirection(new T.Vector3()).x).toBeGreaterThan(0.9);
  });
  renderer.readRenderTargetPixels.mockImplementation(() => {
    throw new Error('read failed');
  });
  await expect(viewer.capturePhoto('landscape')).rejects.toThrow('read failed');
  restored();
  expect(encode).not.toHaveBeenCalled();
});

it('rejects unavailable frames and failed PNG encoding without leaving the capture target bound', async () => {
  const { viewer, gl, renderer, encode, restored } = setup();
  gl.isContextLost.mockReturnValueOnce(true);
  await expect(viewer.capturePhoto()).rejects.toThrow('画面尚未准备好');
  expect(renderer.setRenderTarget).not.toHaveBeenCalled();
  encode.mockImplementation((cb) => cb(null));
  await expect(viewer.capturePhoto('landscape')).rejects.toThrow('照片编码失败');
  restored();
});

it('rejects an incomplete framebuffer without saving a blank picture', async () => {
  const { viewer, gl, renderer, encode, restored } = setup();
  gl.checkFramebufferStatus.mockReturnValueOnce(0);
  await expect(viewer.capturePhoto('landscape')).rejects.toThrow('无法分配 4K 画面');
  restored();
  expect(renderer.render).not.toHaveBeenCalled();
  expect(encode).not.toHaveBeenCalled();
});
