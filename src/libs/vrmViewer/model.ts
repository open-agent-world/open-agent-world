import {
  VRM,
  VRMExpressionPresetName,
  VRMLoaderPlugin,
  VRMUtils,
} from '@pixiv/three-vrm';
import * as THREE from 'three';
import { Vector3 } from 'three';
import { GLTFLoader, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { VRMLookAtSmootherLoaderPlugin } from '@/libs/VRMLookAtSmootherLoaderPlugin/VRMLookAtSmootherLoaderPlugin';
import { EmoteController } from '@/libs/emoteController/emoteController';
import { StageHands } from '@/libs/emoteController/stageHands';
import { Screenplay } from '@/types/touch';

import { cacheSpringSchedule } from './springSchedule';
import { IDLE_MOTION_URL, MotionPresetName } from '../emoteController/motionPresetMap';
import { posturePresetMap } from '../emoteController/posturePresets';
import { MotionFileType } from '../emoteController/type';
import { areaByPart, locateContact } from './bodyTouch';
import { isLocalVrm, readLocalVrm } from './localVrm';

/**
 * 3Dキャラクターを管理するクラス
 */
export class Model {
  public vrm?: VRM | null;
  /** 走位用的外壳：模型套在里面，只负责位置与朝向 */
  public navRoot: THREE.Object3D | null = null;
  public emoteController?: EmoteController;

  private _lookAtTargetParent: THREE.Object3D;
  private _headHitbox?: THREE.Mesh;
  private _headHitboxSize: THREE.Vector3 = new THREE.Vector3(0.2, 0.25, 0.2);
  private _raycaster: THREE.Raycaster;
  private restoreHair?: () => void;

  constructor(lookAtTargetParent: THREE.Object3D) {
    this._lookAtTargetParent = lookAtTargetParent;
    // The analyser is only needed for decoded audio clips.
    this._raycaster = new THREE.Raycaster();
  }

  public async loadVRM(source: string | ArrayBuffer): Promise<void> {
    if (typeof source === 'string' && isLocalVrm(source)) source = await readLocalVrm(source);
    const manager = new THREE.LoadingManager();
    if (typeof source !== 'string') {
      manager.setURLModifier((url) => {
        if (!/^(blob:|data:)/i.test(url)) throw new Error('模型含有外部资源');
        return url;
      });
    }
    const loader = new GLTFLoader(manager);
    loader.crossOrigin = 'anonymous';

    loader.register(
      (parser: GLTFParser) =>
        new VRMLoaderPlugin(parser, {
          lookAtPlugin: new VRMLookAtSmootherLoaderPlugin(parser),
          autoUpdateHumanBones: true,
        }),
    );
    const gltf = typeof source === 'string'
      ? await loader.loadAsync(source)
      : await loader.parseAsync(source, '');
    const vrm: VRM | undefined = gltf.userData.vrm;
    if (!vrm?.humanoid?.getNormalizedBoneNode('head') || !vrm.humanoid.getNormalizedBoneNode('hips')) {
      VRMUtils.deepDispose(gltf.scene);
      throw new Error('模型缺少 VRM 人形骨架');
    }
    this.vrm = vrm;

    // 提升性能
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.removeUnnecessaryJoints(gltf.scene);

    vrm.scene.name = 'VRMRoot';

    VRMUtils.rotateVRM0(vrm);

    // rotateVRM0 已将 0.x 转到 +Z。1.0 保持原朝向，外层只承载走位与转身。
    const root = new THREE.Object3D();
    root.name = 'ModelRoot';
    root.add(vrm.scene);
    this.navRoot = root;
    cacheSpringSchedule(vrm.springBoneManager);

    // 手指静息姿势必须写在任何动作播放之前：mixer 会把那一刻的骨骼值当作原值缓存。
    // idle / world-walk / world-sit-idle 这些最常看的片段都没有手指轨道。
    new StageHands(vrm).applyRestPose();

    this.emoteController = new EmoteController(vrm, this._lookAtTargetParent);

    // 在这里调用 createHeadHitbox
    this.createHeadHitbox();
  }

  public unLoadVrm() {
    this.setDancePhysics(false);
    if (this.vrm) {
      this.vrm.lookAt?.target?.removeFromParent();
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
  }

  /** Give long hair more drag during rapid turns. Restore the model's values afterwards. */
  public setDancePhysics(enabled: boolean, jumping = false) {
    this.restoreHair?.();
    this.restoreHair = undefined;
    const springs = this.vrm?.springBoneManager;
    if (!enabled || !springs) return;
    const hair = [...springs.joints]
      .filter(({ bone }) => /hair|髪/i.test(bone.name))
      .map(({ settings }) => ({
        settings, stiffness: settings.stiffness, drag: settings.dragForce,
      }));
    for (const { settings, stiffness, drag } of hair) {
      settings.stiffness = Math.max(stiffness, jumping ? 3.4 : 1.65);
      settings.dragForce = Math.max(drag, jumping ? 0.84 : 0.68);
    }
    this.restoreHair = () => {
      for (const { settings, stiffness, drag } of hair) {
        settings.stiffness = stiffness;
        settings.dragForce = drag;
      }
    };
  }

  public async playMotionUrl(fileType: MotionFileType, url: string, loop: boolean = true) {
    await this.emoteController?.playMotionUrl(fileType, url, loop);
  }

  /**
   * 视线：不传点就看回镜头，传了点就看那个位置。
   * 转的是脖子和头（StageGaze 在 mixer 之后叠加），不是只动眼珠。
   */
  public lookAt(point?: { x: number; y?: number; z: number }) {
    const gaze = this.emoteController?.gaze;
    if (!gaze) return;
    if (point) {
      gaze.lookAt(new Vector3(point.x, point.y ?? 1.2, point.z));
      return;
    }
    gaze.lookAtCamera();
  }

  /** 房间地面高度（贴地层对齐用） */
  public setGroundY(y: number) {
    if (this.emoteController?.ground) this.emoteController.ground.groundY = y;
    if (this.emoteController?.legIk) this.emoteController.legIk.groundY = y;
  }

  /** 站着不动的时候打开逐腿 IK（走路/坐着时关掉，脚该由片段驱动） */
  /**
   * 足底 IK 的开关。
   *
   * walking=true 时切成「只防穿地」：走路片段的摆动相本来就把脚抬起来了，
   * 那时把脚拽回地面会变成拖脚。站着不动时才做完整解。
   */
  public setFootPlanting(enabled: boolean, walking = false) {
    const legIk = this.emoteController?.legIk;
    if (!legIk) return;
    // 走位期间整条腿一条都不解。
    // 以前是「走路时只防穿地」（penetrationOnly）：只要摆动腿的脚在某一帧落到地面以下，
    // IK 就把整条腿掰到够得着地面——实测大腿被掰到离竖直 106°（越过水平线、朝后甩），
    // 小腿却还是垂直向下，看上去就是马的后腿，也就是「半人马」。
    // 走路片段自己的落脚高度本来就是对的，地面又是平的（贴在 room.ground 上），不需要 IK 兜底。
    legIk.enabled = enabled && !walking;
    legIk.penetrationOnly = false;
  }

  /** 坐着的时候，贴地只做极轻微修正（脚可能本来就够不着地） */
  public setSeated(seated: boolean, seatY?: number) {
    const ground = this.emoteController?.ground;
    if (!ground) return;
    ground.seated = seated;
    ground.seatY = seated ? seatY : undefined;
  }

  /** 一次性动作是否正在播（待机轮换用） */
  public get isOneShotPlaying() {
    return Boolean(this.emoteController?.isOneShotPlaying);
  }

  /** 模型的静止髋高（米）：动作片段的时间/速度是按髋高归一的，换算真实速度要用它 */
  public hipsHeight(): number {
    const rest = this.vrm?.humanoid.normalizedRestPose?.hips?.position;
    return rest?.[1] ?? 0;
  }

  public async loadIdleAnimation() {
    // 一次性动作播完自动回到这个片段（Hanami 的 Overte 待机，不再是占位）
    this.emoteController?.setIdleUrl(IDLE_MOTION_URL);
    // 走位途中不许抢片段。模型/房间加载完成、触摸反应结束都会调到这里，
    // 而它们经常正好落在一次走位中间——硬切 idle 的结果就是「人还在往前滑、
    // 姿态却是站着不动」（实测 [clip] idle 紧跟在 world-walk 之后）。
    if (this.emoteController?.isWalkHeld) return;
    this.emoteController?.playEmotion(VRMExpressionPresetName.Neutral);
    this.emoteController?.playMotion(MotionPresetName.Idle, true);
  }

  public playScreenplay(screenplay: Screenplay) {
    this.emoteController?.playEmotion(screenplay.expression);
    if (screenplay.motion) this.emoteController?.playMotion(screenplay.motion);
  }

  // A skipped seat changes the root immediately, then the mixer blends hips
  // for another 240ms. Do not interpret either change as spring velocity.
  private springSettle = 0;
  public settleSprings() {
    if (!this.vrm?.springBoneManager) return;
    this.springSettle = 0.32;
    this.vrm.scene.updateWorldMatrix(true, true);
    this.vrm.springBoneManager.reset();
  }

  public mouthUntil = 0;
  private animatedMouth = false;

  public update(delta: number): void {
    const now = performance.now();
    if (this.mouthUntil > now) {
      const vowel = .23 + .15*Math.sin(now/43) + .088*Math.sin(now/24);
      this.emoteController?.lipSync('aa', Math.max(0, vowel*(.76+.48*Math.sin(now/137))));
      this.animatedMouth = true;
    } else if (this.animatedMouth) {
      this.emoteController?.lipSync('aa', 0);
      this.animatedMouth = false;
    }
    // 更新表情动作
    this.emoteController?.update(delta);
    if (this.springSettle > 0) {
      this.springSettle -= delta;
      this.vrm?.springBoneManager?.reset();
    }
    // 更新头部点击区域
    this.updateHeadHitbox();
  }

  public async preloadMotion(motion: MotionPresetName) {
    await this.emoteController?.preloadMotion(motion);
  }
  public async preloadAllMotions(onLoad?: (loaded: number, total: number) => void) {
    const motions = Object.values(MotionPresetName);
    let loaded = 0;
    const total = motions.length;
    for (const motion of motions) {
      await this.preloadMotion(motion);
      loaded++;
      onLoad?.(loaded, total);
    }
  }

  public async preloadMotionUrl(fileType: MotionFileType, url: string) {
    await this.emoteController?.preloadMotionUrl(fileType, url);
  }

  /**
   * 应用一个静态姿势预设（纯程序化骨骼姿势，不依赖素材文件）
   *
   * @param id `posturePresetMap` 里的预设 id，例如 `handsOnHips` / `sit`
   */
  public applyPosture(id: string) {
    const preset = posturePresetMap[id];

    if (!preset) {
      console.warn(`未知的姿势预设: ${id}`);
      return;
    }

    this.emoteController?.applyPosture(preset);
  }

  /** 清除姿势：骨骼归零并回到待机 idle */
  public clearPosture() {
    this.emoteController?.clearPosture();
  }

  /** 当前生效的静态姿势 id，姿势面板用它恢复卡片高亮 */
  public get currentPostureId(): string | undefined {
    return this.emoteController?.currentPostureId;
  }

  public createHeadHitbox() {
    if (!this.vrm) return;

    const headBone = this.vrm.humanoid.getNormalizedBoneNode('head');
    if (!headBone) return;

    const geometry = new THREE.BoxGeometry(
      this._headHitboxSize.x,
      this._headHitboxSize.y,
      this._headHitboxSize.z,
    );
    const material = new THREE.MeshBasicMaterial({
      color: 0x00ff00,
      transparent: true,
      opacity: 0.5,
      visible: false,
    });
    this._headHitbox = new THREE.Mesh(geometry, material);

    headBone.add(this._headHitbox);

    this._headHitbox.position.set(0, this._headHitboxSize.y * 0.3, 0);
  }

  public updateHeadHitbox() {
    if (!this.vrm || !this._headHitbox) return;

    const headBone = this.vrm.humanoid.getNormalizedBoneNode('head');
    if (!headBone) return;

    const scale = new THREE.Vector3();
    headBone.getWorldScale(scale);
    this._headHitbox.scale.copy(scale);
  }

  public getHeadHitbox(): THREE.Mesh | undefined {
    return this._headHitbox;
  }

  public handleRaycasterIntersection(
    mouse: THREE.Vector2,
    camera: THREE.Camera,
  ): THREE.Intersection[] | null {
    if (!this.vrm) {
      return null;
    }

    this._raycaster.setFromCamera(mouse, camera);

    return this._raycaster.intersectObject(this.vrm.scene, true);
  }

  public contactAt(intersects: THREE.Intersection[]) {
    const first = intersects?.[0];
    if (!first || !this.vrm) return;
    // A hand in front of the face wins over the invisible head box behind it.
    return locateContact(this.vrm, first.point, first.object === this._headHitbox);
  }

  public handleClick(intersects: THREE.Intersection[]) {
    const contact = this.contactAt(intersects);
    return contact ? areaByPart[contact.part] : null;
  }
}
