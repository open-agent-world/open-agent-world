import * as T from 'three';

import { eyeCamera } from './eyeView';
import type { Model } from './model';

export type PhotoShot = 'view' | 'portrait' | 'landscape';

interface PhotoScene {
  adjustForeground?: (position: T.Vector3) => void;
  camera?: T.PerspectiveCamera;
  model?: Model;
  renderer?: T.WebGLRenderer;
  scene: T.Scene;
  stage?: T.Object3D;
  standingHead: number;
}

const LONG_EDGE = 3840;

// Three r164 only applies the screen's color transform and tone mapping
// before alpha blending for the default framebuffer and XR display targets.
// Use that display path with ordinary RGBA8 storage (no second sRGB encode).
class PhotoTarget extends T.WebGLRenderTarget {
  readonly isXRRenderTarget = true;
}

function partnerCamera({ model, stage, standingHead }: PhotoScene, shot: PhotoShot) {
  if (!model?.navRoot || !model.vrm) throw new Error('伙伴还没有准备好，请稍后再拍');
  const camera = eyeCamera(model, false);
  if (shot === 'landscape') {
    camera.aspect = 16 / 9;
    camera.fov = 56;
  } else {
    // Compose around the current eyes, even when seated or mid-step. Try the
    // opposite cheek if a wall or the computer screen blocks the first angle.
    const eye = camera.position.clone();
    const scale = T.MathUtils.clamp(standingHead / 1.44, 0.45, 2.5);
    const radius = 1.6 * scale;
    const margin = 0.15 * scale;
    const obstacles: T.Object3D[] = [];
    stage?.traverseVisible((object) => {
      if (object instanceof T.Mesh) obstacles.push(object);
    });
    const ray = new T.Raycaster(eye, new T.Vector3(), 0.05, radius + margin);
    let distance = 0;
    for (const angle of [0.3, -0.3, 0.86, -0.86, 1.3, -1.3]) {
      const yaw = model.navRoot.rotation.y + angle;
      const direction = ray.ray.direction.set(Math.sin(yaw), 0, Math.cos(yaw));
      const hit = ray.intersectObjects(obstacles, false)[0];
      const space = hit ? hit.distance - margin : radius;
      if (space > distance) {
        distance = space;
        camera.position.copy(eye).addScaledVector(direction, distance);
      }
      if (distance >= radius) break;
    }
    if (distance < 0.48 * scale) throw new Error('伙伴身边空间不足，换个位置再拍吧');
    camera.aspect = 4 / 5;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan2(0.51 * scale, distance));
    camera.lookAt(eye.x, eye.y - 0.17 * scale, eye.z);
  }
  camera.updateProjectionMatrix();
  return camera;
}

// Keep the render and readback synchronous. All shared state is restored
// before yielding to the animation loop or starting asynchronous PNG encoding.
function renderPhoto(
  source: PhotoScene,
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  shot: PhotoShot,
  pixels: ImageData,
) {
  const { scene, model, stage, adjustForeground } = source;
  const { width, height } = pixels;
  const gl = renderer.getContext();
  // A shared WebGL context can retain an old upload error from a previous
  // renderer attachment. Only errors from this photo belong to its readback.
  for (let n = 0; n < 8 && gl.getError() !== gl.NO_ERROR; n++) {
    if (gl.isContextLost()) throw new Error('画面尚未准备好，请稍后再拍');
  }
  const previous = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const level = renderer.getActiveMipmapLevel();
  const { autoUpdate, needsUpdate } = renderer.shadowMap;
  const xr = renderer.xr.enabled;
  const masks = new Map<T.Object3D, number>();
  const visibility = new Map<T.Object3D, boolean>();
  const pointSizes = new Map<T.PointsMaterial, number>();
  const target = new PhotoTarget(width, height, {
    colorSpace: renderer.outputColorSpace,
    internalFormat: 'RGBA8',
    resolveDepthBuffer: false,
    samples: Math.min(4, renderer.capabilities.maxSamples),
  });
  try {
    // The click rings, hover arrow and debug helpers live beside the stage.
    // Never call hide() on a control, which would also discard its selection.
    const partner = model?.navRoot ?? model?.vrm?.scene;
    for (const child of scene.children) {
      if (child === stage || child === partner || child instanceof T.Light) continue;
      visibility.set(child, child.visible);
      child.visible = false;
    }
    if (shot === 'landscape') {
      // Reflections can see layer 30, but the eye camera cannot.
      partner?.traverse((object) => {
        masks.set(object, object.layers.mask);
        object.layers.set(30);
      });
    }
    if (adjustForeground) {
      // Snapshot actual cutaway/plant/reflector visibility, including any
      // already hidden groups, so failure also restores the exact live frame.
      stage?.traverse((object) => {
        visibility.set(object, object.visible);
        if (
          shot === 'landscape' &&
          /^(contact-shadow|leftFootShadow|rightFootShadow)$/.test(object.name)
        )
          object.visible = false;
        // Three computes dust sprite sizes from the live canvas height even
        // when drawing to an offscreen target.
        if (object instanceof T.Points && object.material instanceof T.PointsMaterial) {
          const material = object.material;
          if (pointSizes.has(material)) return;
          pointSizes.set(material, material.size);
          material.size *= height / Math.max(1, renderer.domElement.height);
        }
      });
      if (shot !== 'view') adjustForeground(camera.position);
    }
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('无法分配 4K 画面，请释放显存后重试');
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(
      target,
      0,
      0,
      width,
      height,
      new Uint8Array(pixels.data.buffer),
    );
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw new Error('读取 4K 画面失败，请稍后重试');
  } finally {
    for (const [object, mask] of masks) object.layers.mask = mask;
    for (const [object, visible] of visibility) object.visible = visible;
    for (const [material, size] of pointSizes) material.size = size;
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = autoUpdate;
    renderer.shadowMap.needsUpdate = needsUpdate;
    try {
      renderer.setRenderTarget(previous, face, level);
    } finally {
      target.dispose();
    }
  }
}

export async function capturePhoto(source: PhotoScene, shot: PhotoShot = 'view'): Promise<Blob> {
  const { renderer, camera } = source;
  if (!renderer || !camera || renderer.getContext().isContextLost())
    throw new Error('画面尚未准备好，请稍后再拍');

  // Copy the exact projection (including zoom and lens shift), without
  // cloning the audio listener and gaze target parented to the live camera.
  const lens =
    shot === 'view' ? new T.PerspectiveCamera().copy(camera, false) : partnerCamera(source, shot);
  const { aspect } = lens;
  if (!Number.isFinite(aspect) || aspect <= 0) throw new Error('画面尺寸无效，请稍后再拍');
  const width = Math.max(1, Math.round(LONG_EDGE * Math.min(1, aspect)));
  const height = Math.max(1, Math.round(LONG_EDGE / Math.max(1, aspect)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建照片，请释放内存后重试');
    const pixels = context.createImageData(width, height);
    renderPhoto(source, renderer, lens, shot, pixels);

    // WebGL starts at the lower left. Swap in place with one row of scratch
    // memory instead of allocating a second full-size copy of the photo.
    const stride = width * 4;
    const row = new Uint8ClampedArray(stride);
    const { data } = pixels;
    for (let y = 0; y < Math.floor(height / 2); y++) {
      const top = y * stride;
      const bottom = (height - 1 - y) * stride;
      row.set(data.subarray(top, top + stride));
      data.copyWithin(top, bottom, bottom + stride);
      data.set(row, bottom);
    }
    // The empty stage has a transparent clear color. Convert premultiplied
    // coverage at hair and silhouette edges to the straight alpha of ImageData.
    if (!source.scene.background) {
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3];
        if (alpha === 255 || alpha === 0) continue;
        const scale = 255 / alpha;
        data[i] *= scale;
        data[i + 1] *= scale;
        data[i + 2] *= scale;
      }
    }
    context.putImageData(pixels, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png');
    });
    if (!blob?.size) throw new Error('照片编码失败，请稍后重试');
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
