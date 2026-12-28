import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { HomeActivity } from '../environment/homePlan';

/** Keep panning in model space and the camera's angle and distance around that target. */
export interface Orbit {
  target: Vector3;
  offset: Spherical;
  fov: number;
}

export const seatedDrop = 0.3;

// Camera and look-at positions are relative to the occupied seat, in room axes.
export function furnitureOrbit(id: HomeActivity, aspect: number, focusUser = false): Orbit {
  if (focusUser) {
    const eye = {
      tv: new Vector3(0.42, 1.21, 1.47),
      computer: new Vector3(-1.16, 1.27, -0.76),
      tea: new Vector3(0.79, 1.25, -1.29),
    }[id];
    const target = new Vector3(0, 1.01, id === 'tv' ? 0 : -0.08);
    return {
      target,
      offset: new Spherical().setFromVector3(eye.sub(target)),
      fov: aspect < 0.7 ? 54 : 42,
    };
  }
  const wide = MathUtils.smoothstep(aspect, 0.42, 1.46);
  const mix = (a: number, b: number) => MathUtils.lerp(a, b, wide);
  let eye: Vector3, target: Vector3, fov: number;
  if (id === 'tv') {
    // Keep both the near shoulder and the distant screen in the horizontal frustum.
    const side = mix(0.187, 0.829);
    eye = new Vector3(side, 1.39, -0.637);
    const towardScreen = Math.atan2(1.3 - side, 6.45);
    const towardHead = Math.atan2(-side, 0.637);
    const yaw = MathUtils.lerp(towardScreen, towardHead, 0.42);
    target = eye.clone().add(new Vector3(Math.sin(yaw), -0.219, Math.cos(yaw)));
    const halfWidth = Math.tan((towardScreen - towardHead) * 0.91 + 0.06);
    fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(halfWidth / aspect)), 43, 94);
  } else if (id === 'tea') {
    eye = new Vector3(mix(2.25, 1.54), 1.36, -1.25);
    target = new Vector3(-0.06, 0.79, -0.34);
    fov = mix(52, 45);
  } else {
    // On portrait screens the camera swings west, just in front of the study chair.
    eye = new Vector3(mix(-2.55, -1.32), 1.37, mix(0.63, 0.55));
    target = new Vector3(0, 0.93, mix(-0.405, -0.34));
    fov = mix(58, 45);
  }
  return { target, offset: new Spherical().setFromVector3(eye.sub(target)), fov };
}

/** Translate the target without changing orbit distance, angle or the user's pan. */
export function shiftHeight(view: Orbit | undefined, delta: number): Orbit | undefined {
  if (!view || delta === 0) return view;
  const target = view.target.clone();
  target.y += delta;
  return { ...view, target };
}

export function sameOrbit(a: Orbit, b: Orbit) {
  return (
    a.target.distanceToSquared(b.target) < 1e-10 &&
    Math.abs(a.offset.radius - b.offset.radius) < 1e-5 &&
    Math.abs(a.offset.theta - b.offset.theta) < 1e-5 &&
    Math.abs(a.offset.phi - b.offset.phi) < 1e-5 &&
    Math.abs(a.fov - b.fov) < 1e-5
  );
}

export function captureOrbit(
  camera: PerspectiveCamera,
  controls: OrbitControls,
  root: Vector3,
): Orbit {
  return {
    target: controls.target.clone().sub(root),
    offset: new Spherical().setFromVector3(camera.position.clone().sub(controls.target)),
    fov: camera.fov,
  };
}

/** Interpolating xyz through a half turn would move the camera through the avatar. */
export function applyOrbit(
  camera: PerspectiveCamera,
  controls: OrbitControls,
  root: Vector3,
  from: Orbit,
  to: Orbit,
  progress: number,
) {
  const t = MathUtils.smoothstep(progress, 0, 1);
  const a = from.offset;
  const b = to.offset;
  const diff = b.theta - a.theta;
  const yaw = a.theta + t * Math.atan2(Math.sin(diff), Math.cos(diff));
  controls.target.lerpVectors(from.target, to.target, t).add(root);
  camera.position
    .setFromSphericalCoords(
      MathUtils.lerp(a.radius, b.radius, t),
      MathUtils.lerp(a.phi, b.phi, t),
      yaw,
    )
    .add(controls.target);
  camera.fov = MathUtils.lerp(from.fov, to.fov, t);
  camera.updateProjectionMatrix();
  controls.update();
}
