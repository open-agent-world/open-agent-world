import {
  type VRMSpringBoneCollider,
  VRMSpringBoneColliderShapeSphere,
  type VRMSpringBoneJoint,
  type VRMSpringBoneManager,
} from '@pixiv/three-vrm';
import { type Object3D, Vector3 } from 'three';

type Sphere = {
  object: VRMSpringBoneCollider;
  shape: VRMSpringBoneColliderShapeSphere;
  center: Vector3;
  tick: number;
};

// Tail positions are constrained to the bone length before contact resolution
// and after every contact. Only spheres outside that entire ball can be culled.
// Keep capsules, unbounded tails and non-standard colliders in the original solver.
function sphereFilter() {
  let tick = 0;
  const spheres = new Map<VRMSpringBoneCollider, Sphere>();
  const active: VRMSpringBoneCollider[] = [];
  const group = [{ colliders: active }];
  const empty: typeof group = [];
  const bone = new Vector3();
  const tip = new Vector3();

  function compile(joint: VRMSpringBoneJoint) {
    const child = joint.child;
    if (!child || !joint.colliderGroups.length) return;
    const candidates = joint.colliderGroups.flatMap(({ colliders }) =>
      colliders.map((object) => {
        const shape = object.shape;
        if (!(shape instanceof VRMSpringBoneColliderShapeSphere)) return { object };
        let bound = spheres.get(object);
        if (!bound) {
          bound = { object, shape, center: new Vector3(), tick: -1 };
          spheres.set(object, bound);
        }
        return bound;
      }),
    );
    if (!candidates.some((item) => 'center' in item)) return;
    return (dt: number) => {
      bone.setFromMatrixPosition(joint.bone.matrixWorld);
      const reach =
        bone.distanceTo(tip.setFromMatrixPosition(child.matrixWorld)) +
        joint.settings.hitRadius +
        1e-6;
      let count = 0;
      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i];
        if ('center' in item && item.shape === item.object.shape) {
          if (item.tick !== tick) {
            item.center.copy(item.shape.offset).applyMatrix4(item.object.matrixWorld);
            item.tick = tick;
          }
          const radius = reach + item.shape.radius;
          if (bone.distanceToSquared(item.center) > radius * radius) continue;
        }
        active[count++] = item.object;
      }
      active.length = count;
      const original = joint.colliderGroups;
      try {
        joint.colliderGroups = count ? group : empty;
        joint.update(dt);
      } finally {
        joint.colliderGroups = original;
      }
    };
  }
  return { compile, begin: () => tick++ };
}

// Loaded avatars keep a fixed rig. Compile the dependency traversal once instead
// of allocating an ancestor list for every joint / collider pair on every frame.
// Each joint still runs its original integrator and collision solver every tick.
function schedule(manager: VRMSpringBoneManager) {
  const joints = Array.from(manager.joints);
  const driving = new Map<Object3D, VRMSpringBoneJoint[]>();
  const waiting = new Set<VRMSpringBoneJoint>();
  const solved = new Set<VRMSpringBoneJoint>();
  const matrices = new Set<Object3D>();
  const filter = sphereFilter();
  const operations: {
    object: Object3D;
    joint?: VRMSpringBoneJoint;
    filtered?: (dt: number) => void;
  }[] = [];
  const hierarchy = new Map<Object3D, Object3D | null>();
  for (const joint of joints) {
    const group = driving.get(joint.bone);
    if (group) group.push(joint);
    else driving.set(joint.bone, [joint]);
  }

  function dependency(object: Object3D | null) {
    if (!object || matrices.has(object)) return;
    dependency(object.parent);
    const drivers = driving.get(object);
    if (drivers) {
      for (const driver of drivers) solve(driver);
    } else {
      operations.push({ object });
      matrices.add(object);
    }
  }

  function solve(joint: VRMSpringBoneJoint) {
    if (solved.has(joint)) return;
    if (waiting.has(joint)) throw new Error('Circular spring dependency');
    waiting.add(joint);
    dependency(joint.bone.parent);
    for (const group of joint.colliderGroups)
      for (const collider of group.colliders) dependency(collider);
    operations.push({ object: joint.bone, joint, filtered: filter.compile(joint) });
    waiting.delete(joint);
    solved.add(joint);
    // Multiple springs can drive one object. Do not skip a later driver.
    if (driving.get(joint.bone)?.length === 1) matrices.add(joint.bone);
  }

  function descendants(parent: Object3D) {
    for (const object of parent.children) {
      if (driving.has(object)) continue;
      operations.push({ object });
      descendants(object);
    }
  }

  for (const joint of joints) {
    solve(joint);
    descendants(joint.bone);
  }
  for (const { object } of operations) hierarchy.set(object, object.parent);
  const nodes = Array.from(hierarchy.keys());
  const parents = nodes.map((node) => node.parent);
  const childCounts = nodes.map((node) => node.children.length);

  return {
    current() {
      if (manager.joints.size !== joints.length) return false;
      for (const joint of joints) if (!manager.joints.has(joint)) return false;
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].parent !== parents[i] || nodes[i].children.length !== childCounts[i])
          return false;
      }
      return true;
    },
    advance(dt: number) {
      filter.begin();
      for (let i = 0; i < operations.length; i++) {
        const { object, joint, filtered } = operations[i];
        // updateWorldMatrix composes the local transform for auto-updating bones.
        if (joint && !object.matrixAutoUpdate) object.updateMatrix();
        object.updateWorldMatrix(false, false);
        if (filtered) filtered(dt);
        else if (joint) joint.update(dt);
      }
    },
  };
}

export function cacheSpringSchedule(manager?: VRMSpringBoneManager | null) {
  if (!manager?.joints.size) return;
  let plan: ReturnType<typeof schedule> | undefined;
  const original = manager.update;
  manager.update = function (dt: number) {
    if (!plan?.current()) {
      try {
        plan = schedule(manager);
      } catch {
        // Unusual rigs retain three-vrm's own dependency handling and diagnostics.
        manager.update = original;
        return manager.update(dt);
      }
    }
    plan.advance(dt);
  };
}
