import { VRM } from '@pixiv/three-vrm';
import { AnimationClip, LoadingManager } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { readEmbeddedGlb } from '@/libs/localAssets';
import { localPrefix, readLocalMotion } from '@/libs/motionLibrary/local';

import { VRMAnimation } from './VRMAnimation';
import { VRMAnimationLoaderPlugin } from './VRMAnimationLoaderPlugin';

const loader = new GLTFLoader();
loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

const manager = new LoadingManager();
manager.setURLModifier((url) => {
  if (!/^(data|blob):/i.test(url)) throw new Error('动作引用了外部资源');
  return url;
});
const embedded = new GLTFLoader(manager);
embedded.register((parser) => new VRMAnimationLoaderPlugin(parser));

export async function parseVRMA(bytes: ArrayBuffer) {
  const invalid = new Error('不是有效的 VRMA 动作文件');
  const json = readEmbeddedGlb(bytes, invalid);
  if (!json?.extensions?.VRMC_vrm_animation || !json.animations?.length) throw invalid;
  // GLTFLoader uses instanceof. IndexedDB may return a buffer from another realm.
  const data = bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).slice().buffer;
  const gltf = await embedded.parseAsync(data, '');
  const takes: VRMAnimation[] | undefined = gltf.userData.vrmAnimations;
  if (!takes?.length) throw invalid;
  return takes.map((motion, i) => {
    const tracks = [
      ...motion.humanoidTracks.rotation.values(),
      ...motion.humanoidTracks.translation.values(),
      ...motion.expressionTracks.values(),
      ...(motion.lookAtTrack ? [motion.lookAtTrack] : []),
    ];
    if (
      !tracks.length ||
      !Number.isFinite(motion.duration) ||
      motion.duration < 0 ||
      tracks.some(
        (track) =>
          !track.validate() ||
          !track.times.every(Number.isFinite) ||
          !track.values.every(Number.isFinite),
      )
    )
      throw invalid;
    // Single-frame poses still need a nonzero mixer duration.
    if (!motion.duration) motion.duration = 1;
    return { motion, name: gltf.animations[i].name };
  });
}

export async function loadVRMAnimation(url: string, vrm: VRM): Promise<AnimationClip | undefined> {
  if (url.startsWith(localPrefix)) {
    const { bytes, index } = await readLocalMotion(url);
    const take = (await parseVRMA(bytes))[index];
    const clip = take?.motion.createAnimationClip(vrm);
    if (!clip?.tracks.length) throw new Error('当前角色缺少这个动作所需的骨骼或表情');
    return clip;
  }
  const gltf = await loader.loadAsync(url);

  const vrmAnimations: VRMAnimation[] = gltf.userData.vrmAnimations;
  const vrmAnimation: VRMAnimation | undefined = vrmAnimations?.[0];

  return vrmAnimation?.createAnimationClip(vrm);
}
