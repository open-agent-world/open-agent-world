import { type VRM, VRMSpringBoneJoint, VRMSpringBoneManager } from '@pixiv/three-vrm';
import {
  AnimationClip,
  AudioLoader,
  NumberKeyframeTrack,
  Object3D,
  PerspectiveCamera,
  Vector2,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadVMDAnimation } from '@/libs/VMDAnimation/loadVMDAnimation';
import { loadVRMAnimation } from '@/libs/VRMAnimation/loadVRMAnimation';
import { EmoteController } from '@/libs/emoteController/emoteController';
import { MotionController } from '@/libs/emoteController/motionController';
import { isWalkable } from '@/libs/environment';
import { homePlan, upperPlan } from '@/libs/environment/homePlan';
import { mirrorSpot, rise, rooms, stairs } from '@/libs/environment/housePlan';
import { execute, observe } from '@/libs/houseAgent/world';
import { TouchAreaEnum } from '@/types/touch';

import { Model } from './model';
import { Viewer } from './viewer';

vi.mock('@/libs/motionLibrary', () => ({ loadMotionIndex: async () => ({ clips: [] }) }));
vi.mock('@/libs/VRMAnimation/loadVRMAnimation', () => ({ loadVRMAnimation: vi.fn() }));
vi.mock('@/libs/VMDAnimation/loadVMDAnimation', () => ({
  loadVMDAnimation: vi.fn(),
}));
vi.mock('@/libs/VMDAnimation/loadVMDCamera', () => ({
  loadVMDCamera: async () =>
    new AnimationClip('camera', 5, [new NumberKeyframeTrack('.position[z]', [0, 5], [4, 3])]),
}));

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['performance', 'setTimeout', 'clearTimeout', 'requestAnimationFrame'],
  });
  vi.mocked(loadVRMAnimation).mockImplementation(async (url) => new AnimationClip(url, 1, []));
  vi.mocked(loadVMDAnimation).mockImplementation(async (url) => new AnimationClip(url, 20, []));
  vi.spyOn(AudioLoader.prototype, 'loadAsync').mockResolvedValue({} as AudioBuffer);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Exercise real navigation, clip loading generations, mixer and camera without a GPU or speakers.
async function scene() {
  const viewer = new Viewer();
  const camera = new PerspectiveCamera(43, 1.6);
  const controls = new OrbitControls(camera, document.createElement('canvas'));
  controls.addEventListener('start', viewer['userOrbit']);
  const sound = {
    context: { resume: async () => {} },
    onEnded: () => {},
    play: vi.fn(),
    setBuffer: () => {},
    setVolume: () => {},
    stop: () => {},
  };
  const model = new Model(camera);
  const root = new Object3D();
  const vrm = {
    humanoid: { getNormalizedBoneNode: () => null },
    scene: new Object3D(),
    update: () => {},
  } as unknown as VRM;
  root.add(vrm.scene);
  model.vrm = vrm;
  model.navRoot = root;
  model.emoteController = new EmoteController(vrm, camera);
  Object.assign(viewer, { _camera: camera, _cameraControls: controls, _sound: sound, model });
  await viewer['attachVrm'](model);
  const nav = viewer.navigator!;
  nav.setEnvironment(homePlan);
  await vi.advanceTimersByTimeAsync(30);
  const phases: (string | null)[] = [];
  viewer.onTransition = (state) => phases.push(state);
  const ended = vi.fn();
  viewer.onDanceEnd = ended;
  const advance = async (frames = 1) => {
    for (let i = 0; i < frames; i++) {
      await vi.advanceTimersByTimeAsync(50);
      viewer['renderFrame']();
    }
    await vi.advanceTimersByTimeAsync(0);
  };
  const clip = () => model.emoteController?.currentClipUrl;
  const sit = async () => {
    const done = nav.sitAtNearestSeat();
    viewer.skipTransition();
    expect(await done).toBe(true);
    await advance();
  };
  return { advance, camera, clip, controls, ended, model, nav, phases, root, sit, sound, viewer };
}

describe('room movement', () => {
  it('finishes the corner beside the sofa before approaching an off-centre target', async () => {
    const { nav, viewer, root, advance } = await scene();
    root.position.set(0, 0, -0.6);
    root.rotation.y = Math.PI / 2;
    const walk = execute(viewer, {
      tool: 'walk_to', floor: 1, x: 0.051, z: -0.749, yaw: 180, seen: '沙发', note: '绕开扶手',
    }, new AbortController().signal);
    for (let i = 0; i < 40 && !nav.isWalking; i++) await advance();
    expect(nav.isWalking).toBe(true);
    for (let i = 0; i < 180 && nav.isWalking; i++) {
      const last = root.position.clone();
      nav.update(1 / 60, false);
      expect(isWalkable(homePlan, root.position.x, root.position.z)).toBe(true);
      expect(root.position.distanceTo(last)).toBeLessThan(0.03);
    }
    await advance(50);
    expect(await walk).toMatchObject({ ok: true });
    expect(root.position).toMatchObject({ x: 0.051, z: -0.749 });
  });

  it('steps off the computer seat and finds open space when asked to walk to the stool', async () => {
    const { nav, viewer, advance, root } = await scene();
    const sit = nav.sitAtSeatId('computer');
    viewer.skipTransition();
    expect(await sit).toBe(true);
    expect(observe(viewer)).toMatchObject({ sitting: 'computer', x: 6.63, z: 0.91 });
    const action = {
      tool: 'walk_to', floor: 2, x: 6.63, z: 0.91, yaw: 180, seen: '屏幕', note: '从书房出发',
    } as const;
    const walk = execute(viewer, action, new AbortController().signal);
    viewer.skipTransition();
    for (let i = 0; nav.travelling && i < 250; i++) {
      const last = root.position.clone();
      await advance();
      expect(root.position.distanceTo(last)).toBeLessThan(0.1);
      expect(nav.elevation).toBe(rise);
      if (!nav.sitting) expect(isWalkable(upperPlan, root.position.x, root.position.z)).toBe(true);
    }
    expect(nav.travelling).toBe(false);
    expect(await walk).toMatchObject({ ok: true });
    const at = observe(viewer);
    expect(at).toMatchObject({ room: 'study', sitting: 'standing', yaw: 180 });
    expect(Math.hypot(at.x - action.x, at.z - action.z)).toBeLessThan(1);
    for (const dx of [-0.1, 0, 0.1]) for (const dz of [-0.1, 0, 0.1])
      expect(isWalkable(upperPlan, at.x + dx, at.z + dz)).toBe(true);
  });

  it('cancels a blocked-target command while rising and leaves the original seat usable', async () => {
    const { nav, viewer, advance } = await scene();
    const sit = nav.sitAtSeatId('computer');
    viewer.skipTransition();
    expect(await sit).toBe(true);
    const ctrl = new AbortController();
    const walk = execute(viewer, {
      tool: 'walk_to', floor: 2, x: 6.8, z: 0.3, yaw: 180, seen: '屏幕', note: '走到桌边',
    }, ctrl.signal).catch((err) => err.name);
    await advance(10);
    ctrl.abort();
    expect(await walk).toBe('AbortError');
    await advance(5);
    expect(observe(viewer)).toMatchObject({ sitting: 'computer', x: 6.63, z: 0.91, elevation: rise });
    expect(nav.travelling).toBe(false);
  });

  it('keeps water clicks off the bank even when repeatedly clicking from the tea pavilion seat', async () => {
    const { nav, root, viewer } = await scene();
    const sit = nav.sitAtSeatId('bench');
    expect([...nav.passages!]).toEqual(['engawa']);
    viewer.skipTransition();
    expect(await sit).toBe(true);
    expect(nav.nearestSeat(root.position.x, root.position.z)?.id).toBe('bench');
    const original = root.position.clone();
    const water = { x: -1, z: -5.55 };
    for (let i = 0; i < 6; i++) expect(await nav.handleFloorPoint(water)).toBe('refuse-void');
    expect(await nav.walkTo(water.x, water.z)).toBe(false);
    expect(nav.sittingSeatId).toBe('bench');
    expect(root.position.equals(original)).toBe(true);
    const useComputer = nav.sitAtSeatId('computer');
    expect([...nav.passages!]).toEqual(['engawa', 'foyer']);
    viewer.skipTransition();
    expect(await useComputer).toBe(true);
    expect(nav.elevation).toBe(rise);
    expect(nav.sittingSeatId).toBe('computer');
    const stand = nav.standUp();
    viewer.skipTransition();
    expect(await stand).toBe(true);
    expect(nav.upstairs).toBe(true);
    expect([root.position.x, root.position.z]).toEqual(upperPlan.seats[0].approach);
    expect(await nav.handleFloorPoint({ x: 0, z: 0 })).toBe('refuse-void');
    expect(await nav.handleFloorPoint(rooms.bridge, false)).toBe('walk');
    viewer.skipTransition();
    expect(nav.elevation).toBe(0);
    expect(root.position.z).toBe(rooms.bridge.z);
  });

  it('can retarget a floor click in either direction while crossing a stair', async () => {
    const { nav, root, viewer } = await scene();
    for (const target of [rooms.balcony, rooms.pavilion]) {
      root.position.set(6.8, 0, stairs.z);
      nav.elevation = rise / 2;
      expect(await nav.handleFloorPoint(target, !!target.level)).toBe('walk');
      expect([...nav.passages!]).toEqual(target.level ? ['library'] : ['foyer', 'engawa']);
      viewer.skipTransition();
      expect([root.position.x, root.position.z, nav.elevation]).toEqual([target.x, target.z, target.level * rise]);
    }
  });

  it('turns onto the bridge at jogging speed before sitting in the pavilion', async () => {
    const { nav, root, advance } = await scene();
    const trip = nav.sitAtSeatId('bench');
    let crossed = false;
    for (let i = 0; nav.travelling && i < 500; i++) {
      await advance();
      if (root.position.z < -6 && root.position.z > -11) {
        crossed = true;
        expect(Math.abs(root.position.x - rooms.bridge.x)).toBeLessThan(0.5);
        expect(Math.cos(root.rotation.y)).toBeLessThan(-0.8);
        expect(nav.elevation).toBe(0);
      }
    }
    expect(crossed && nav.sitting).toBe(true);
    expect(await trip).toBe(true);
    expect(Math.cos(root.rotation.y)).toBeCloseTo(1);
  });

  it('uses the rendered surface to pick the bench and computer and leaves pond clicks inert', async () => {
    const { nav, viewer, camera, root, advance } = await scene();
    viewer.setHome('sunny');
    const home = viewer['home']!;
    const visit = viewer.visitRoom('pavilion');
    viewer.skipTransition();
    expect(await visit).toBe(true);
    await advance(12);
    expect(viewer.isDoorOpen('engawa')).toBe(true);
    expect(viewer.room).toBe('pavilion');
    const project = (point: Vector3) => {
      home.adjustForeground(camera.position);
      home.root.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      const { x, y } = point.project(camera);
      return new Vector2(x, y);
    };
    const bench = new Vector3(1.38, 0.44, -15.25);
    camera.position.set(1.38, 1.3, -13.4);
    camera.lookAt(bench);
    expect(viewer['pickSeatAt'](project(bench))?.id).toBe('bench');

    const water = new Vector3(-0.45, -0.115, -8.55);
    camera.position.set(-0.45, 1.4, -7.6);
    camera.lookAt(water);
    viewer['handleFloorClick'](viewer['stageHit'](project(water)));
    expect(nav.travelling).toBe(false);
    expect(root.position.z).toBe(rooms.pavilion.z);

    const computer = nav.sitAtSeatId('computer');
    viewer.skipTransition();
    expect(await computer).toBe(true);
    await advance(2);
    home.root.updateMatrixWorld(true);
    const display = home.root.getObjectByName('desktop-display')!.getWorldPosition(new Vector3());
    expect(display.y).toBeCloseTo(1.114);
    expect(viewer['pickSeatAt'](project(display))?.id).toBe('computer');
    viewer.removeStage();
  }, 15000);

  it('walks the entire route to the mirror, even with reduced motion and a skip request', async () => {
    const {viewer,root,nav,clip,advance}=await scene();
    viewer.setHome('sunny');
    vi.stubGlobal('matchMedia',()=>({matches:true}));
    const task=execute(viewer,{tool:'mirror',note:'镜子',seen:'木门'},new AbortController().signal);
    viewer.skipTransition();
    expect(root.position.x).toBe(0);
    let climbed=false,walked=false;
    for(let i=0;i<1450&&nav.travelling;i++){
      const last=root.position.clone();
      await advance();
      if(nav.elevation>0.1&&nav.elevation<3.25)climbed=true;
      if(nav.isWalking){
        walked=true;
        expect(clip()).toContain('world-walk');
      }
      expect(root.position.distanceTo(last)).toBeLessThan(.16);
    }
    expect(nav.travelling).toBe(false);
    expect(await task).toMatchObject({ok:true});
    expect(walked&&climbed).toBe(true);
    expect(observe(viewer)).toMatchObject({room:'bedroom', ...mirrorSpot});
    expect(Math.cos(root.rotation.y)).toBeCloseTo(-1);
    expect(viewer.isDoorOpen('library')).toBe(true);
    viewer.removeStage();
  },25000);

  it('freezes at the actual position when a house command is cancelled or its gait cannot load', async()=>{
    const {viewer,root,nav,advance,model}=await scene();
    const ctrl=new AbortController();
    const walk=execute(viewer,{tool:'mirror',seen:'门',note:'上楼'},ctrl.signal).catch(e=>e.name);
    await advance(50);
    expect(nav.isWalking).toBe(true);
    ctrl.abort();
    const stopped=root.position.clone();
    expect(await walk).toBe('AbortError');
    await advance(4);
    expect(root.position.equals(stopped)).toBe(true);
    const play=model.playMotionUrl.bind(model);
    vi.spyOn(model,'playMotionUrl').mockImplementation((type,url,loop)=>
      url.endsWith('world-walk.vrma')?Promise.reject(new Error('missing walk')):play(type,url,loop));
    const trip=nav.runAgentCommand(()=>nav.walkTo(0,6.5));
    await advance(30);
    expect(await trip).toBe(false);
    expect(root.position.equals(stopped)).toBe(true);
  });

  it('routes touch through movement lock but leaves travel, dances and VRMA playback in control', async () => {
    const { viewer, nav, model } = await scene();
    const handle = vi.fn(() => true);
    Object.assign(viewer, { _onBodyTouch: handle });
    const hit = { part: 'hand', side: 'right' } as const;
    viewer.setMovementLocked(true);
    viewer.respondToTouch(hit);
    expect(handle).toHaveBeenCalledWith(TouchAreaEnum.Arm, hit);
    viewer.setMovementLocked(false);
    const sitting = nav.sitAtNearestSeat();
    viewer.respondToTouch(hit);
    viewer.skipTransition();
    await sitting;
    expect(handle).toHaveBeenCalledTimes(1);
    viewer.respondToTouch(hit);
    expect(handle).toHaveBeenCalledTimes(2);
    model.emoteController!.playLibraryClip(new AnimationClip('test', 1, []), 'local-vrma:test:0', true, {
      freeHeight: false, onEnd: vi.fn(), speed: 1,
    });
    viewer.respondToTouch(hit);
    expect(handle).toHaveBeenCalledTimes(2);
    const other = await scene();
    Object.assign(other.viewer, { _onBodyTouch: handle });
    other.viewer.setMovementLocked(true);
    await other.viewer.dance('one.vmd', 'one.mp3');
    other.viewer.respondToTouch(hit);
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it('keeps looping previews out of the idle scheduler and disposes replaced preview actions', async () => {
    const { model, nav, advance, clip } = await scene();
    const controller = model.emoteController!;
    const onEnd = vi.fn();
    const library = { onEnd, speed: 2, freeHeight: false };
    const preview = new AnimationClip('gesture', 0.8, []);
    controller.playLibraryClip(preview, 'local-vrma:test:0', true, library);
    nav.update(120);
    await advance(20);
    expect(controller.playingLibrary).toBe(true);
    expect(clip()).toBe('local-vrma:test:0');
    expect(onEnd).not.toHaveBeenCalled();
    const finished = vi.fn();
    controller.playLibraryClip(new AnimationClip('idle', 0.8, []), '/vrma/idle.vrma', false, {
      ...library, onEnd: finished,
    });
    expect(onEnd).toHaveBeenCalledWith(false);
    for (let i = 0; i < 10; i++) model.update(0.05);
    await advance();
    expect(finished).toHaveBeenCalledWith(true);
    expect(controller.playingLibrary).toBe(false);
    expect(controller.isOneShotPlaying).toBe(false);
    expect(controller['_motionController']['mixer'].existingAction(preview)).toBeNull();
  });

  it('temporarily widens the shot and preserves locked or manually adjusted framing', async () => {
    const { viewer, camera, advance } = await scene();
    viewer.portrait('chat');
    const initial = camera.position.clone();
    viewer.frameLibraryMotion(true);
    await advance(15);
    expect(camera.position.z).toBeGreaterThan(initial.z);
    viewer.frameLibraryMotion(false);
    await advance(15);
    expect(camera.position.distanceTo(initial)).toBeLessThan(0.001);
    viewer.frameLibraryMotion(true);
    await advance(15);
    viewer.portrait('close');
    const manual = camera.position.clone();
    viewer.frameLibraryMotion(false);
    await advance(15);
    expect(camera.position.distanceTo(manual)).toBeLessThan(0.001);
    viewer.setCameraLocked(true);
    viewer.frameLibraryMotion(true);
    expect(viewer['beforeLibrary']).toBeUndefined();
  });
  it('walks up through the hall, operates doors and returns downstairs for tea', async () => {
    const { viewer, nav, root, advance } = await scene();
    viewer.setHome('sunset');
    const house = viewer['home']!.root;
    const door = house.getObjectByName('door-foyer')!;
    const closed = door.rotation.y;
    const climb = viewer.visitRoom('bedroom');
    let halfway = false;
    for (let i = 0; i < 800; i++) {
      await advance();
      if (nav.elevation > 0.5 && nav.elevation < 3) {
        halfway = true;
        expect(house.position.y).toBeCloseTo(-nav.elevation);
        expect(root.position.z).toBeCloseTo(-1.15, 1);
        viewer['home']!.adjustForeground(viewer['_camera']!.position);
        expect(house.getObjectByName('mezzanine-desk')!.visible).toBe(false);
      }
      if (viewer.room === 'bedroom' && !nav.isWalking) break;
    }
    expect(halfway).toBe(true);
    expect(viewer.room).toBe('bedroom');
    await advance(70);
    expect(await climb).toBe(true);
    // Passing the rear wall of the study must not leave the camera pressed
    // against the character after arriving in the much deeper bedroom.
    expect(viewer['_camera']!.position.z - root.position.z).toBeGreaterThan(2.5);
    expect(Math.abs(door.rotation.y - closed)).toBeGreaterThan(1.5);
    expect(viewer.isDoorOpen('library')).toBe(true);
    expect(viewer.isDoorOpen('pantry')).toBe(false);
    expect(viewer.toggleDoor('library')).toBe(true);
    await advance(15);
    expect(house.getObjectByName('door-library')!.rotation.y).toBeCloseTo(0);
    const tea = nav.sitAtSeatId('tea');
    viewer.skipTransition();
    await advance(2);
    expect(await tea).toBe(true);
    expect(nav.furniture).toBe('tea');
    expect(nav.elevation).toBe(0);
    expect(viewer.room).toBe('lounge');
    expect(viewer.isDoorOpen('library')).toBe(true);
    viewer.removeStage();
  }, 20000);
  it('locks the shot to the character across jumps and ignores dance camera tracks', async () => {
    const { viewer, camera, controls, root, nav, advance } = await scene();
    viewer.setCameraLocked(true);
    expect(controls.enabled).toBe(false);
    camera.position.set(3, 2, -2);
    const walk = nav.walkTo(-1.59, -0.52);
    viewer.skipTransition();
    expect(await walk).toBe(true);
    await advance(2);
    expect(camera.position.x).toBeCloseTo(root.position.x);
    expect(controls.target.z).toBeCloseTo(root.position.z);
    expect(nav.focusUser).toBe(false);
    const distance = camera.position.z - root.position.z;
    const fov = camera.fov;
    const dance = viewer.dance('one.vmd', 'one.mp3', 'camera.vmd');
    viewer.skipTransition();
    await dance;
    await advance(4);
    expect(viewer['_cameraAction']).toBeUndefined();
    expect(camera.position.z - root.position.z).toBeCloseTo(distance);
    expect(camera.fov).toBeCloseTo(fov);
    viewer.setCameraLocked(true, 'full');
    await advance(2);
    expect(root.position.clone().project(camera).y).toBeGreaterThan(-0.85);
    expect(controls.enabled).toBe(false);
    viewer.setCameraLocked(true, 'half');
    await advance(2);
    expect(root.position.clone().project(camera).y).toBeLessThan(-1);
    expect(camera.fov).toBeCloseTo(fov);
    expect(controls.enabled).toBe(false);
    viewer.resetToIdle();
    viewer.setCameraLocked(false);
    expect(controls.enabled).toBe(true);
  });
  it('faces the listener while stationary and leaves seated facing and walking intact', async () => {
    const { viewer, nav, camera, root, advance } = await scene();
    camera.position.set(2, 1.5, 0);
    viewer.setUserFocus(true);
    await advance(20);
    expect(root.rotation.y).toBeCloseTo(Math.PI / 2);
    const trip = nav.sitAtSeatId('computer');
    viewer.skipTransition();
    expect(await trip).toBe(true);
    await advance(20);
    expect(root.rotation.y).toBeCloseTo(Math.PI);
    viewer.setUserFocus(false);
    await advance();
    expect(nav.focusUser).toBe(false);
    expect(nav.sittingSeatId).toBe('computer');
  });
  it('switches activities, cancels an exit, and restores the original orbit and facing on skip', async () => {
    const { advance, camera, controls, model, nav, root, viewer } = await scene();
    viewer.setHome('sunny');
    const updates = vi.fn();
    viewer.onFurnitureChange = updates;
    camera.position.set(0, 1.43, 1.4);
    controls.target.set(0, 1.2, 0);
    controls.update();
    for (const id of ['computer', 'tv', 'tea'] as const) {
      const done = nav.sitAtSeatId(id);
      viewer.skipTransition();
      expect(await done).toBe(true);
      await advance(2);
      expect(nav.furniture).toBe(id);
      expect(model.emoteController?.furniture.activity).toBe(id);
      expect(updates).toHaveBeenLastCalledWith(id);
      const plan = id === 'computer' ? upperPlan : homePlan;
      expect(nav.elevation).toBe(id === 'computer' ? rise : 0);
      const seat = plan.seats.find((s) => s.id === id)!;
      expect([root.position.x, root.position.z]).toEqual(seat.center);
      expect(root.rotation.y).toBeCloseTo((seat.yaw * Math.PI) / 180);
    }
    const leaving = nav.standUp();
    await advance(5);
    expect(model.emoteController!.furniture.release).toBeGreaterThan(0);
    viewer.cancelTransition();
    expect(await leaving).toBe(false);
    expect(nav.usingFurniture).toBe('tea');
    const done = nav.standUp();
    viewer.skipTransition();
    expect(await done).toBe(true);
    await advance();
    expect(nav.furniture).toBeUndefined();
    expect(model.emoteController!.furniture.activity).toBeUndefined();
    expect(root.rotation.y).toBeCloseTo(0);
    expect(camera.position.z - root.position.z).toBeCloseTo(1.4);
    expect(controls.target.y).toBeCloseTo(1.2);
    viewer.removeStage();
  }, 15000);
  it('can play the entire trip to tea and then leave for a dance without stale props', async () => {
    const { nav, viewer, advance, root } = await scene();
    const tea = nav.sitAtSeatId('tea');
    for (let i = 0; !nav.sitting && i < 250; i++) await advance();
    expect(nav.usingFurniture).toBe('tea');
    expect(await tea).toBe(true);
    const dance = viewer.dance('one.vmd', 'one.mp3');
    viewer.skipTransition();
    await dance;
    expect(nav.sitting).toBe(false);
    expect(nav.furniture).toBeUndefined();
    expect(root.position.z).toBeCloseTo(0.46);
  });

  it('completes camera height on skip and preserves panning across repeated reversals', async () => {
    const { advance, camera, controls, nav, viewer } = await scene();
    controls.target.y += 0.09;
    camera.position.y += 0.09;
    controls.update();
    const original = controls.target.y;
    for (let i = 0; i < 3; i++) {
      const seat = nav.sitAtNearestSeat();
      viewer.skipTransition();
      expect(await seat).toBe(true);
      expect(controls.target.y).toBeCloseTo(original - 0.3);
      await advance(2);
      const stand = nav.standUp();
      viewer.skipTransition();
      expect(await stand).toBe(true);
      expect(controls.target.y).toBeCloseTo(original);
      await advance(4);
    }
    await advance(12);
    expect(controls.target.y).toBeCloseTo(original);
  });

  it('resets hair through the pose crossfade only on instant placement', async () => {
    const { model, sit, advance } = await scene();
    const reset = vi.fn();
    Object.assign(model.vrm!, { springBoneManager: { reset } });
    await sit();
    expect(reset.mock.calls.length).toBeGreaterThan(1);
    await advance(12);
    reset.mockClear();
    await advance(2);
    expect(reset).not.toHaveBeenCalled();
  });

  it('reverses a partially completed seat camera move from its intended height', async () => {
    const { advance, controls, nav, viewer } = await scene();
    const original = controls.target.y;
    const seat = nav.sitAtNearestSeat();
    for (let i = 0; i < 180 && !nav.sitting; i++) await advance();
    expect(await seat).toBe(true);
    await advance(3);
    const stand = nav.standUp();
    viewer.skipTransition();
    await stand;
    await advance(14);
    expect(controls.target.y).toBeCloseTo(original);
  });

  it('moves the spring simulation with a skipped seat and direct dance placement', async () => {
    const { model, sit, viewer } = await scene();
    const bone = new Object3D();
    const tail = new Object3D();
    tail.position.y = -0.25;
    bone.add(tail);
    model.vrm!.scene.add(bone);
    const springs = new VRMSpringBoneManager();
    springs.addJoint(new VRMSpringBoneJoint(bone, tail));
    springs.setInitState();
    Object.assign(model.vrm!, { springBoneManager: springs });
    await sit();
    springs.update(1 / 60);
    expect(bone.quaternion.w).toBeCloseTo(1);
    viewer.setMovementLocked(true);
    await viewer.dance('one.vmd', 'one.mp3');
    springs.update(1 / 60);
    expect(bone.quaternion.w).toBeCloseTo(1);
  });

  it('damps hair for jumps and restores model-specific spring settings', async () => {
    const { model } = await scene();
    const settings = { stiffness: 0.76, dragForce: 0.35 };
    const other = { ...settings };
    Object.assign(model.vrm!, { springBoneManager: { joints: [
      {bone:{name:'HairJoint-1'}, settings},
      {bone:{name:'Hood'}, settings:other},
    ] } });
    model.setDancePhysics(true, true);
    expect(settings.dragForce).toBeGreaterThan(0.7);
    expect(settings.stiffness).toBeGreaterThan(2);
    expect(other.dragForce).toBe(0.35);
    model.setDancePhysics(false);
    expect(settings).toEqual(other);
  });

  it('keeps the full dance visible on rotation and respects a manual override', async () => {
    const { viewer, camera, advance, root, sound } = await scene();
    const play = viewer.dance('one.vmd', 'one.mp3');
    viewer.skipTransition();
    await play;
    const desktop = camera.position.z - root.position.z;
    Object.assign(viewer, { _renderer: { setSize: vi.fn(), render: vi.fn() } });
    viewer['resizeRenderer'](360, 800);
    await advance(14);
    expect(camera.position.z - root.position.z).toBeGreaterThan(desktop);
    expect(sound.play).toHaveBeenCalledOnce();
    viewer.portrait('close');
    const manual = camera.position.clone();
    viewer['resizeRenderer'](844, 390);
    await advance(14);
    expect(camera.position.toArray()).toEqual(manual.toArray());
  });
  it('keeps a full pose when a partial crossfade is immediately reversed', async () => {
    const { camera, model } = await scene();
    const motion = new MotionController(model.vrm!, camera);
    const track = () => new NumberKeyframeTrack('.position[x]', [0, 1], [1, 1]);
    const idle = new AnimationClip('idle', 1, [track()]);
    motion.playClip(idle);
    motion.update(0.1);
    motion.playClip(new AnimationClip('start', 1, [track()]), { fadeS: 1 });
    motion.update(0.1);
    motion.playClip(idle);
    motion.update(0.01);
    expect(model.vrm!.scene.position.x).toBeCloseTo(1);
  });

  it('skips the whole seat approach, then cancels standing without a late walk', async () => {
    const { advance, clip, nav, phases, sit, viewer } = await scene();
    await sit();
    expect(phases).toEqual(['moving', null]);
    expect(nav.sittingSeatId).toBe('sofa');
    const walk = nav.walkTo(-1.59, -0.52);
    await advance(6);
    expect(clip()).toContain('sit-exit');
    viewer.cancelTransition();
    expect(await walk).toBe(false);
    await advance(40);
    expect(nav.isWalking).toBe(false);
    expect(clip()).toContain('sit-idle');
    const stand = nav.standUp();
    viewer.skipTransition();
    expect(await stand).toBe(true);
    expect(nav.sitting).toBe(false);
  });

  it('discards a superseded destination even before the motion index is ready', async () => {
    const { advance, nav, root, viewer } = await scene();
    const seat = nav.sitAtNearestSeat();
    const walk = nav.walkTo(-1.59, -0.52);
    viewer.skipTransition();
    expect(await seat).toBe(false);
    expect(await walk).toBe(true);
    await advance(20);
    expect(root.position.toArray()).toEqual([-1.59, 0, -0.52]);
    expect(nav.sitting).toBe(false);
  });
});

describe('speech motion ownership', () => {
  it('keeps a newer posture after an earlier looping touch times out', async () => {
    const { advance, model, nav } = await scene();
    await nav.playTouchClip('idle-2', true, 'happy', 1);
    model.applyPosture('handsOnHips');
    await advance(22);
    expect(model.currentPostureId).toBe('handsOnHips');
  });

  it('ignores a previous one-shot finishing while the next clip loads', async () => {
    const { advance, clip, nav } = await scene();
    await nav.playTouchClip('nod', false);
    await advance(18);
    let release!: (clip: AnimationClip) => void;
    vi.mocked(loadVRMAnimation).mockImplementationOnce(() => new Promise((r) => (release = r)));
    const pending = nav.playTouchClip('raise-hand', false);
    await advance(4);
    release(new AnimationClip('raise-hand', 1, []));
    await pending;
    expect(clip()).toContain('raise-hand');
  });

  it('uses seated talking and restores seated idle on timeout', async () => {
    const { advance, clip, nav, sit } = await scene();
    await sit();
    nav.startSpeechGesture(1, 'happy');
    await advance();
    expect(clip()).toContain('world-sit-talking');
    await advance(24);
    expect(clip()).toContain('world-sit-idle');
  });

  it('cannot steal a newer touch clip, walking or a posture', async () => {
    const { advance, clip, model, nav, viewer } = await scene();
    nav.startSpeechGesture(2, 'happy');
    await nav.playTouchClip('nod', false);
    nav.stopSpeechGesture();
    nav.startSpeechGesture(2, 'neutral');
    await advance();
    expect(clip()).toContain('nod');
    const walk = nav.walkTo(1, 1);
    await advance(18);
    nav.startSpeechGesture(2, 'happy');
    nav.stopSpeechGesture();
    await advance();
    expect(clip()).toContain('walk');
    viewer.cancelTransition();
    expect(await walk).toBe(false);
    model.applyPosture('handsOnHips');
    nav.startSpeechGesture(1, 'happy');
    await advance(24);
    expect(model.currentPostureId).toBe('handsOnHips');
  });

  it('stops before a late speech load can overwrite idle', async () => {
    const { advance, clip, nav } = await scene();
    let release!: (clip: AnimationClip) => void;
    vi.mocked(loadVRMAnimation).mockImplementationOnce(() => new Promise((r) => (release = r)));
    nav.startSpeechGesture(5, 'neutral');
    nav.stopSpeechGesture();
    release(new AnimationClip('talk', 2, []));
    await advance();
    expect(clip()).toBe('/vrma/idle.vrma');
  });
});

describe('dance transitions', () => {
  it.each(['close', 'full', 'pointerdown', 'wheel'] as const)(
    'hands an animated camera to %s without stopping the dance',
    async (input) => {
      const { advance, camera, clip, controls, root, sound, viewer } = await scene();
      const start = viewer.dance('one.vmd', 'one.mp3', 'camera.vmd');
      viewer.skipTransition();
      await start;
      await advance(5);
      expect(camera.position.z).toBeGreaterThan(3.8);
      const before = camera.position.z;
      const canvas = controls.domElement;
      if (input === 'pointerdown') {
        Object.assign(canvas, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() });
        canvas.dispatchEvent(
          new MouseEvent('pointerdown', { button: 0, clientX: 10, clientY: 20 }),
        );
        expect(camera.position.z).toBeCloseTo(before);
        canvas.dispatchEvent(new MouseEvent('pointerup'));
      } else if (input === 'wheel') {
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120 }));
        expect(camera.position.z).toBeLessThan(before);
        expect(camera.position.z).toBeGreaterThan(3);
      } else {
        viewer.portrait(input);
        if (input === 'close') expect(camera.position.z - root.position.z).toBeCloseTo(1.1);
        else expect(camera.position.z - root.position.z).toBeGreaterThan(3);
      }
      const manual = camera.position.clone();
      await advance(16);
      expect(camera.position.toArray()).toEqual(manual.toArray());
      expect(controls.enabled).toBe(true);
      expect(clip()).toBe('one.vmd');
      expect(sound.play).toHaveBeenCalledOnce();
      expect(viewer.dancing).toBe(true);
    },
  );

  it.each(['stop', 'fail'])(
    'retains the original view on replacement during return (%s)',
    async (reason) => {
      const { advance, camera, root, viewer } = await scene();
      const original = camera.position.z - root.position.z;
      const first = viewer.dance('one.vmd', 'one.mp3');
      viewer.skipTransition();
      await first;
      viewer.resetToIdle();
      await advance(2);
      if (reason === 'fail')
        vi.mocked(AudioLoader.prototype.loadAsync).mockRejectedValueOnce(new Error('offline'));
      const replacement = viewer.dance('two.vmd', 'two.mp3');
      if (reason === 'stop') {
        viewer.resetToIdle();
        await replacement;
      } else await expect(replacement).rejects.toThrow('offline');
      await advance(14);
      expect(camera.position.z - root.position.z).toBeCloseTo(original);
    },
  );

  it('restores the elevated standing chat view after a seated dance request', async () => {
    const { advance, controls, nav, sit, viewer } = await scene();
    const original = controls.target.y;
    await sit();
    await advance(14);
    const play = viewer.dance('one.vmd', 'one.mp3');
    viewer.skipTransition();
    await play;
    viewer.resetToIdle();
    await advance(14);
    expect(nav.sitting).toBe(false);
    expect(controls.target.y).toBeCloseTo(original);
  });

  it('invalidates a pending seated touch on canceled dance preparation', async () => {
    const { advance, clip, nav, sit, viewer } = await scene();
    await sit();
    let release!: (clip: AnimationClip) => void;
    vi.mocked(loadVRMAnimation).mockImplementationOnce(() => new Promise((r) => (release = r)));
    const touch = nav.playTouchClip('world-sit-ack', true, 'happy', 1);
    const play = viewer.dance('one.vmd', 'one.mp3');
    viewer.resetToIdle();
    release(new AnimationClip('ack', 1, []));
    await Promise.all([play, touch]);
    await advance(25);
    expect(nav.sitting).toBe(true);
    expect(clip()).toContain('world-sit-idle');
  });

  it('rejects an undecodable VMD before starting sound', async () => {
    const { ended, sound, viewer } = await scene();
    vi.mocked(loadVMDAnimation).mockResolvedValueOnce(undefined);
    await expect(viewer.dance('invalid.vmd', 'one.mp3')).rejects.toThrow();
    expect(sound.play).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledOnce();
    expect(viewer.dancing).toBe(false);
  });

  it('stands, walks, turns and only then starts music at the rug', async () => {
    const { advance, clip, phases, root, sit, sound, viewer } = await scene();
    await sit();
    const start = viewer.dance('one.vmd', 'one.mp3');
    expect(viewer.dancing).toBe(true);
    expect(phases.at(-1)).toBe('preparing');
    await advance(6);
    expect(clip()).toContain('sit-exit');
    expect(root.position.z).toBeLessThan(-0.45);
    await advance(36);
    expect(clip()).toContain('walk');
    expect(sound.play).not.toHaveBeenCalled();
    await advance(100);
    await start;
    expect(root.position.toArray()).toEqual([0, 0, 0.46]);
    expect(root.rotation.y).toBeCloseTo(0);
    expect(clip()).toBe('one.vmd');
    expect(sound.play).toHaveBeenCalledOnce();
    expect(phases.slice(-3)).toEqual(['preparing', 'moving', null]);
  });

  it('stops the walk without starting audio or allowing a late callback', async () => {
    const { advance, clip, ended, nav, sound, viewer } = await scene();
    const start = viewer.dance('one.vmd', 'one.mp3');
    await advance(6);
    viewer.resetToIdle();
    await start;
    await advance(40);
    expect(nav.isWalking).toBe(false);
    expect(clip()).toBe('/vrma/idle.vrma');
    expect(ended).toHaveBeenCalledOnce();
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('remembers skip during loading and ignores the previous sound ending', async () => {
    const { advance, clip, ended, phases, root, sound, viewer } = await scene();
    const first = viewer.dance('one.vmd', 'one.mp3');
    viewer.skipTransition();
    expect(phases.at(-1)).toBe('preparing');
    await first;
    expect(phases.at(-1)).toBeNull();
    const oldEnd = sound.onEnded;
    const second = viewer.dance('two.vmd', 'two.mp3');
    await advance();
    viewer.skipTransition();
    await second;
    oldEnd();
    expect(root.position.z).toBeCloseTo(0.46);
    expect(clip()).toBe('two.vmd');
    expect(viewer.dancing).toBe(true);
    sound.onEnded();
    expect(ended).toHaveBeenCalledOnce();
  });

  it('cancels unresolved audio immediately and discards a late successful load', async () => {
    const { advance, clip, phases, sound, viewer } = await scene();
    let release!: (value: AudioBuffer) => void;
    vi.mocked(AudioLoader.prototype.loadAsync).mockImplementationOnce(
      () => new Promise((r) => (release = r)),
    );
    const pending = viewer.dance('one.vmd', 'one.mp3');
    viewer.skipTransition();
    viewer.resetToIdle();
    await pending;
    expect(phases.at(-1)).toBeNull();
    release({} as AudioBuffer);
    await advance();
    expect(clip()).toBe('/vrma/idle.vrma');
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('keeps the movement lock and respects a manual change during camera return', async () => {
    const { advance, camera, nav, phases, root, viewer } = await scene();
    viewer.setMovementLocked(true);
    await viewer.dance('one.vmd', 'one.mp3');
    expect(nav.movementLocked).toBe(true);
    expect(root.position.z).toBeCloseTo(0.46);
    viewer.resetToIdle();
    await advance(2);
    viewer.portrait('close');
    const position = camera.position.clone();
    await advance(20);
    expect(camera.position.toArray()).toEqual(position.toArray());
    expect(phases.at(-1)).toBeNull();
  });

  it('can start directly when the rug is disconnected from navigation', async () => {
    const { nav, root, viewer } = await scene();
    const grid = homePlan.grid;
    nav.setEnvironment({
      ...homePlan,
      grid: { ...grid, map: grid.map.map((row) => '#'.repeat(row.length)) },
    });
    await viewer.dance('one.vmd', 'one.mp3');
    expect(root.position.z).toBeCloseTo(0.46);
    expect(nav.isWalking).toBe(false);
  });

  it('absorbs a canceled failure but rejects a live load error once', async () => {
    const { ended, viewer } = await scene();
    vi.mocked(AudioLoader.prototype.loadAsync).mockRejectedValue(new Error('offline'));
    const stale = viewer.dance('one.vmd', 'one.mp3');
    viewer.resetToIdle();
    await expect(stale).resolves.toBeUndefined();
    await expect(viewer.dance('two.vmd', 'two.mp3')).rejects.toThrow('offline');
    expect(ended).toHaveBeenCalledTimes(2);
    expect(viewer.dancing).toBe(false);
  });

  it('restores the user orbit relative to the new position and permits skipping the return', async () => {
    const { advance, camera, controls, phases, root, viewer } = await scene();
    camera.position.set(1.1, 1.8, 1.5);
    controls.target.set(0.14, 1.24, 0.06);
    controls.update();
    const start = viewer.dance('one.vmd', 'one.mp3');
    await advance(4);
    viewer.skipTransition();
    await start;
    expect(camera.position.z - root.position.z).toBeGreaterThan(3);
    viewer.resetToIdle();
    expect(phases.at(-1)).toBe('returning');
    await advance(2);
    viewer.skipTransition();
    expect(camera.position.x).toBeCloseTo(1.1);
    expect(camera.position.z - root.position.z).toBeCloseTo(1.5);
    expect(controls.target.x).toBeCloseTo(0.14);
    expect(phases.at(-1)).toBeNull();
  });

  it('honors reduced motion for navigation, performance and return', async () => {
    const { camera, nav, phases, root, viewer } = await scene();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await nav.sitAtNearestSeat();
    expect(nav.sitting).toBe(true);
    const distance = camera.position.z - root.position.z;
    await viewer.dance('one.vmd', 'one.mp3');
    expect(nav.sitting).toBe(false);
    viewer.resetToIdle();
    expect(camera.position.z - root.position.z).toBeCloseTo(distance);
    expect(phases).not.toContain('returning');
  });
});
