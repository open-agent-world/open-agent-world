import { startAction } from '@/libs/dialogue/actions';
import { isWalkable } from '@/libs/environment';
import { homePlan, upperPlan } from '@/libs/environment/homePlan';
import { doors, hasFloor, inStairwell, rise, roomAt, rooms } from '@/libs/environment/housePlan';
import type { Viewer } from '@/libs/vrmViewer/viewer';

import {
  type Decision,
  type Observation,
  type PhotoAction,
  describeAction,
  mirrorSpot,
  placeName,
} from './protocol';

const round = (n: number) => Math.round(n * 100) / 100;
const failed = (result: string) => ({ ok: false, result });
const success = (result: string) => ({ ok: true, result });

export function observe(viewer: Viewer): Observation {
  const nav = viewer.navigator;
  const root = viewer.model?.navRoot;
  if (!root || nav?.environment !== homePlan) throw new Error('请先进入星灯小屋');
  const { x, z } = root.position,
    angle = root.rotation.y;
  return {
    x: round(x),
    z: round(z),
    yaw: Math.round((Math.atan2(Math.sin(angle), Math.cos(angle)) * 180) / Math.PI),
    room: roomAt(root.position, nav.elevation),
    elevation: round(nav.elevation),
    sitting:
      nav.furniture ??
      (nav.sitting ? (nav.sittingSeatId === 'bench' ? 'bench' : 'sofa') : 'standing'),
    open: doors.filter((d) => viewer.isDoorOpen(d.id)).map((d) => d.id),
  };
}

function atSpot(at: Observation, target: { x: number; z: number }, height: number, yaw: number) {
  const turn = Math.abs(at.yaw - yaw);
  return (
    at.room === roomAt(target, height) &&
    at.sitting === 'standing' &&
    Math.abs(at.elevation - height) < 0.1 &&
    Math.hypot(at.x - target.x, at.z - target.z) < 0.15 &&
    Math.min(turn, 360 - turn) < 3
  );
}

export function atPhotoSpot(at: Observation, action: PhotoAction) {
  const target = rooms[action.place];
  return atSpot(at, target, target.level * rise, action.yaw);
}

export async function execute(viewer: Viewer, a: Decision, signal: AbortSignal) {
  signal.throwIfAborted();
  const nav = viewer.navigator;
  if (
    !nav ||
    nav.environment !== homePlan ||
    nav.movementLocked ||
    viewer.dancing ||
    nav.travelling
  )
    throw new Error('角色正在进行其他活动');
  const at = observe(viewer);
  const arrived = (p: Observation, adjusted = false) => {
    const prefix = adjusted ? '原落点受阻，已走到附近空地 · ' : '已到达';
    return success(prefix + placeName(p.room) + ' (' + p.x + ', ' + p.z + ')');
  };
  const cancel = () => nav.cancelTransition();
  const travel = async (command: () => Promise<boolean>) => {
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const ok = await nav.runAgentCommand(command);
      signal.throwIfAborted();
      return ok;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };
  viewer.wake(3500);
  switch (a.tool) {
    case 'walk_to': {
      const upstairs = a.floor === 2;
      const goal = { x: a.x, z: a.z };
      if (!hasFloor(goal, upstairs) || inStairwell(goal)) return failed('这里没有可停留的平地');
      if (!(await travel(() => nav.walkTo(a.x, a.z, (a.yaw * Math.PI) / 180, upstairs))))
        return failed('未能走到目标位置或附近空地');
      const p = observe(viewer);
      return arrived(p, Math.hypot(p.x - a.x, p.z - a.z) > 0.01);
    }
    case 'take_photo': {
      const { x, z, level } = rooms[a.place];
      if (!isWalkable(level === 1 ? upperPlan : homePlan, x, z))
        return failed('取景点被挡住了，请换一个地方');
      if (
        !(await travel(() => nav.walkTo(x, z, (a.yaw * Math.PI) / 180, level === 1))) ||
        !atPhotoSpot(observe(viewer), a)
      )
        return failed('没能走到取景点，未拍照');
      return arrived(observe(viewer));
    }
    case 'mirror':
      if (
        !isWalkable(upperPlan, mirrorSpot.x, mirrorSpot.z) ||
        !(await travel(() => nav.walkTo(mirrorSpot.x, mirrorSpot.z, Math.PI, true))) ||
        !atSpot(observe(viewer), mirrorSpot, rise, 180)
      )
        return failed('未走到镜子前');
      return success('已站在主卧梳妆镜前，面向圆镜');
    case 'turn':
      if (inStairwell({ x: at.x, z: at.z })) return failed('还在楼梯间，请先走到平地');
      if (nav.sitting && !(await travel(() => nav.standUp()))) return failed('未能起身');
      signal.throwIfAborted();
      nav.faceDirection((a.yaw * Math.PI) / 180);
      return success('转向 ' + a.yaw + '°');
    case 'use_furniture':
      if (!(await travel(() => nav.sitAtSeatId(a.item))) || nav.sittingSeatId !== a.item)
        return failed('未能落座');
      return success('正在' + describeAction(a));
    case 'gesture': {
      if (inStairwell({ x: at.x, z: at.z })) return failed('在楼梯上不便做动作');
      const result = nav.runAgentCommand(() => startAction(viewer, a.gesture, true));
      return (await result.done) ? success('已做动作 · ' + result.label) : failed('动作未执行');
    }
    case 'door': {
      const d = doors.find((d) => d.id === a.door)!;
      if (
        nav.sitting ||
        Math.abs(rooms[d.from].level * rise - at.elevation) > 0.1 ||
        Math.hypot(d.x - at.x, d.z - at.z) > 2
      )
        return failed('需要站在这扇门附近两米内');
      if (viewer.isDoorOpen(a.door) !== a.open && !viewer.toggleDoor(a.door))
        return failed('门口被挡住了');
      return success(a.open ? '已开门' : '已关门');
    }
    case 'stay':
      return success('留在' + placeName(at.room));
    case 'diary':
      return success('写完今天的日记');
  }
}
