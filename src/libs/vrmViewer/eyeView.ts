import * as T from 'three';

import type { Model } from './model';

// World up stays level while a VRMA is playing. Use the live eye midpoint
// for height and position, and the character's heading for the horizon.
export function eyeCamera(model: Model, mirror: boolean) {
  const root = model.navRoot!;
  const bone = (id: 'leftEye' | 'rightEye' | 'head') =>
    model.vrm?.humanoid.getNormalizedBoneNode(id)?.getWorldPosition(new T.Vector3());
  const left = bone('leftEye'),
    right = bone('rightEye');
  const eye = left && right ? left.lerp(right, 0.5) : bone('head')?.add(new T.Vector3(0, 0.06, 0));
  if (!eye) throw new Error('无法定位角色的眼睛');
  const camera = new T.PerspectiveCamera(mirror ? 46 : 76, 4 / 3, 0.035, 150);
  const forward = new T.Vector3(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
  camera.position.copy(eye).addScaledVector(forward, 0.055);
  camera.lookAt(
    camera.position
      .clone()
      .add(forward)
      .add(new T.Vector3(0, mirror ? -0.1 : -0.21, 0)),
  );
  return camera;
}

export function captureEyes(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  model: Model,
  mirror: boolean,
  adjust: (eye: T.Vector3) => void,
  observer: T.Vector3,
) {
  const camera = eyeCamera(model, mirror);
  const w = 512,
    h = 384;
  const target = new T.WebGLRenderTarget(w, h, { colorSpace: T.SRGBColorSpace });
  const previous = renderer.getRenderTarget();
  const masks = new Map<T.Object3D, number>();
  const rgba = new Uint8Array(w * h * 4);
  try {
    // The vanity reflection can see layer 30. The eye camera cannot see the
    // inside of the head, hair or lashes. No desktop pixels or HUD are read.
    model.navRoot!.traverse((o) => {
      masks.set(o, o.layers.mask);
      o.layers.set(30);
    });
    adjust(camera.position);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, rgba);
  } finally {
    for (const [o, mask] of masks) o.layers.mask = mask;
    renderer.setRenderTarget(previous);
    adjust(observer);
    target.dispose();
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    pixels.data.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.83);
}
