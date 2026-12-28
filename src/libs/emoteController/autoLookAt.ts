import type { VRM } from '@pixiv/three-vrm';
import * as THREE from 'three';

/** Only this camera-local target can be moved by conversational gaze. */
export class AutoLookAt extends THREE.Object3D {
  constructor(vrm: VRM, camera: THREE.Object3D) {
    super();
    if (!vrm.lookAt) return;
    camera.add(this);
    vrm.lookAt.target = this;
  }
}
