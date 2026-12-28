import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

import { type HouseKit, interiors } from './houseInteriors';
import { type DoorId, type RoomId, doors, rise, rooms } from './housePlan';
import { joinery } from './villaJoinery';
import { shell } from './villaShell';

const wood = '#825b3f',
  dark = '#412d24',
  gold = '#b39358';
export function buildHouse(k: HouseKit) {
  const { box, zone, picture, rod } = k;
  const beam = joinery(k);
  // Keep foreground plants separate from the baked walls. A follow shot
  // can otherwise spend several steps inside the leaves near a doorway.
  const foreground: { group: T.Group; x: number; z: number; radius: number }[] = [];
  const makeRoom = interiors({
    ...k,
    plant(x, y, z, size) {
      const build = () => k.plant(x, y, z, size);
      if (y > 0 || z < 0.7 || size < 1.65) return build();
      const group = k.zone('foreground-plant', build);
      foreground.push({ group, x, z, radius: 0.45 * size });
    },
  });
  const wings = new Map<RoomId, T.Group>();
  const buildShell = shell(k);
  for (const id of Object.keys(makeRoom) as (keyof typeof makeRoom)[]) {
    const room = zone(id, () => {
      buildShell(id);
      makeRoom[id]();
    });
    room.position.set(
      id === 'kitchen' || id === 'bath' ? -6.8 : id === 'hall' || id === 'study' ? 6.8 : 0,
      rooms[id].level * rise,
      id === 'garden' ? 5 : id === 'bedroom' ? 3.6 : 0,
    );
    wings.set(id, room);
  }

  // The little brass vanity in the bedroom. Keep the existing glass as the
  // distant surface, and only draw a second pass while in this room.
  const mirror = new Reflector(new T.CircleGeometry(0.394, 64), {
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    color: 0xbcbcbc,
    clipBias: 0.002,
  });
  mirror.name = 'vanity-mirror';
  mirror.position.set(1.87, 1.258, -1.502);
  mirror.camera.layers.enable(30);
  mirror.visible = false;
  wings.get('bedroom')!.add(mirror);

  // Door frames remain still. Each leaf has its own local hinge and both faces
  // are detailed so it can be used from either side.
  const entries = doors.map((d) => {
    const glass = d.id === 'engawa';
    const front = d.id === 'terrace' || glass;
    const base = rooms[d.from].level * rise;
    const yaw = front ? 0 : -Math.PI / 2;
    const half = glass ? 0.9 : 0.65;
    const height = glass ? 2.69 : 2.31;
    const frame = zone(d.id + '-wall', () => {
      const end = front ? 3.4 - d.x : 5 - d.z;
      const start = front ? -3.4 - d.x : -2.15 - d.z;
      for (const [a, b] of [
        [start, -half],
        [half, end],
      ]) {
        const x = (a + b) / 2,
          w = b - a;
        if (glass) {
          picture(x, 1.617, 0, w, 3.224, k.view);
          for (const y of [0.046, 2.71, 3.175]) beam(x, y, 0, w, 0.09, 0.15, dark, 0.005);
          if (w > 2) beam(a + 1.23, 1.59, 0, 0.067, 3.18, 0.115, dark);
          continue;
        }
        if (d.id === 'pantry' && a > 0) {
          // A pass-through opens the dining counter to the lounge without
          // changing the walkable threshold or swinging leaf.
          box(x, 0.491, 0, w, 0.982, 0.103, '#e4d6bf');
          box(x, 2.824, 0, w, 0.832, 0.103, '#e4d6bf');
          box(x, 1.006, 0, w, 0.072, 0.471, '#a5805c', 0.01);
          box(x, 2.401, 0, w, 0.082, 0.194, dark);
          for (const side of [-1, 1]) {
            box(x + side * (w / 2 - 0.14), 1.68, 0, 0.273, 1.44, 0.128, wood);
            for (let i = 0; i < 4; i++)
              box(x + side * (w / 2 - 0.32 - i * 0.073), 1.68, 0, 0.023, 1.44, 0.093, wood);
          }
          for (let i = 0; i < 3; i++) {
            const px = x + 0.45 + i * 0.152;
            k.cyl(px, 1.108, 0.017, 0.049, 0.052, 0.13, '#a8b9ae');
            k.cyl(px, 1.179, 0.017, 0.052, 0.052, 0.011, gold);
          }
        } else box(x, 1.62, 0, w, 3.24, 0.103, '#e4d6bf');
        // A rebated board on each side of a dark backing. Independent
        // grain and a narrow shadow at the tongue replace painted strips.
        beam(x, 3.14, 0, w, 0.122, 0.153, wood);
        beam(x, 0.062, 0, w, 0.122, 0.153, wood, 0.005, true);
        beam(x, 0.015, 0, w, 0.031, 0.168, dark, 0.004, true);
        box(x, 0.414, 0, w, 0.596, 0.11, dark);
        const count = Math.ceil(w / 0.197);
        for (let i = 0; i < count; i++)
          beam(
            a + (w * (i + 0.5)) / count,
            0.414,
            0,
            w / count - 0.002,
            0.599,
            0.126,
            [wood, '#866344', wood, '#7e573f'][i % 4],
            0.002,
          );
        beam(x, 0.702, 0, w, 0.023, 0.139, wood, 0.003, true);
        beam(x, 0.728, 0, w, 0.032, 0.154, dark, 0.004, true);
      }
      if (glass) picture(0, 2.945, 0, 2 * half, 0.503, k.view);
      else {
        box(0, 2.78, 0, 1.304, 0.92, 0.1, '#ecdfc8');
        for (let i = -6; i <= 6; i++) beam(i * 0.097, 2.56, 0, 0.024, 0.35, 0.136, wood, 0.0025);
        beam(0, 2.753, 0, 1.364, 0.051, 0.153, wood);
        box(0, 2.434, 0, 1.306, 0.015, 0.143, '#704831');
      }
      for (const s of [-1, 1]) {
        beam(s * (half + 0.042), 1.598, 0, 0.095, 3.196, 0.174, dark, 0.006, true);
        beam(s * half, height / 2, 0, 0.016, height, 0.182, wood, 0.0025);
      }
      beam(0, height + 0.04, 0, half * 2 + 0.194, 0.101, 0.192, dark, 0.006, true);
      beam(0, 0.008, 0, half * 2, 0.018, 0.167, wood, 0.004);
      for (const s of [-1, 1]) box(0, 0.018, s * 0.043, 2 * half, 0.005, 0.009, gold);
    });
    frame.position.set(d.x, base, d.z);
    frame.rotation.y = yaw;
    const leaf = zone('door-' + d.id, () => {
      if (glass)
        picture(half, height / 2, 0, half * 2, height, k.view).raycast = T.Mesh.prototype.raycast;
      else {
        box(half, height / 2, 0, 2 * half - 0.036, height - 0.032, 0.04, '#eee4d1');
        box(half, 0.235, 0, 2 * half - 0.054, 0.374, 0.049, '#704831');
        for (let i = 0; i < 3; i++)
          beam(half, 0.137 + i * 0.102, 0, 2 * half - 0.095, 0.1, 0.054, wood, 0.002);
        beam(half, 0.411, 0, 2 * half - 0.092, 0.043, 0.069, wood);
        for (let i = 1; i < 5; i++)
          beam(i * half * 0.4, 1.343, 0, 0.019, 1.848, 0.056, wood, 0.002);
        for (let i = 1; i < 8; i++)
          beam(half, 0.411 + i * 0.231, 0, 2 * half - 0.092, 0.017, 0.06, wood, 0.002);
      }
      for (const s of [-1, 1]) {
        beam(
          half + s * (half - 0.025),
          height / 2,
          0,
          0.048,
          height - 0.015,
          0.073,
          dark,
          0.004,
          true,
        );
        beam(half, height / 2 + s * (height / 2 - 0.05), 0, half * 2 - 0.05, 0.07, 0.067, wood);
        beam(2 * half - 0.1, 1.061, s * 0.037, 0.085, 0.291, 0.034, dark, 0.009, true);
        for (const y of [0.978, 1.143])
          box(2 * half - 0.105, y, s * 0.064, 0.032, 0.023, 0.033, gold);
        rod(
          [2 * half - 0.105, 0.969, s * 0.079],
          [2 * half - 0.105, 1.152, s * 0.079],
          0.015,
          gold,
        );
      }
    });
    frame.add(leaf);
    // Hinge the lower hall door on the far jamb to leave the stairs clear.
    const reversed = d.id === 'foyer';
    const rest = reversed ? Math.PI : 0;
    leaf.position.x = reversed ? half : -half;
    leaf.rotation.y = rest;
    leaf.userData.door = d.id;
    const swing = front || d.x < 0 || reversed ? -1 : 1;
    return { d, frame, leaf, swing, base, rest, glass, half, angle: 0, open: false };
  });

  const cutaway = ['landing-floor', 'mezzanine-desk', 'hall-soffit'].map((name) =>
    (name === 'hall-soffit' ? wings.get('hall') : wings.get('study'))!.getObjectByName(name)!,
  );
  const dining = wings.get('kitchen')!.getObjectByName('dining-set')!;
  const windowPlants = wings.get('garden')!.getObjectByName('garden-window-plants')!;
  foreground.push({
    group: wings.get('study')!.getObjectByName('reading-chair') as T.Group,
    x: -2.376,
    z: 2.26,
    radius: 0.9,
  });
  function toggleDoor(id: DoorId, pos?: T.Vector3) {
    const e = entries.find(({ d }) => d.id === id);
    if (!e) return false;
    if (
      pos &&
      e.open &&
      (e.glass
        ? Math.abs(pos.z - e.d.z) < 0.36 && Math.abs(pos.x - e.d.x) < 1.13
        : Math.hypot(pos.x - e.d.x, pos.z - e.d.z) < 1.13)
    )
      return false;
    e.open = !e.open;
    return true;
  }
  return {
    dispose: () => mirror.getRenderTarget().dispose(),
    toggleDoor,
    doorOpen: (id: DoorId) => entries.some((e) => e.d.id === id && e.open),
    update(
      position: T.Vector3 | undefined,
      elevation: number,
      passages: ReadonlySet<DoorId> | undefined,
      delta: number,
      reduced: boolean,
      onDoorsChange?: () => void,
    ) {
      for (const e of entries) {
        if (
          !e.open &&
          passages?.has(e.d.id) &&
          position &&
          Math.abs(elevation - e.base) < 0.1 &&
          Math.hypot(position.x - e.d.x, position.z - e.d.z) < 1.61
        ) {
          e.open = true;
          onDoorsChange?.();
        }
        const target = e.open ? 1 : 0;
        if (e.angle === target) continue;
        e.angle = reduced
          ? target
          : T.MathUtils.clamp(e.angle + Math.sign(target - e.angle) * delta * 2.23, 0, 1);
        const travel = T.MathUtils.smoothstep(e.angle, 0, 1);
        if (e.glass) {
          e.leaf.position.x = -e.half - 2 * e.half * travel;
          e.leaf.position.z = 0.137 * Math.min(1, travel * 8);
        } else e.leaf.rotation.y = e.rest + e.swing * travel * Math.PI * 0.51;
        e.leaf.updateMatrix();
      }
    },
    adjust(camera: T.Vector3, p: T.Vector3, elevation: number) {
      const onFlight = elevation > 0 && elevation < rise;
      const upstairs = elevation >= rise / 2;
      mirror.visible = upstairs && Math.abs(p.x) < 3.4 && camera.z > 2.1;
      windowPlants.visible = camera.z < 7.55;
      const dx = camera.x - p.x,
        dz = camera.z - p.z;
      const length2 = dx * dx + dz * dz;
      for (const { group, x, z, radius } of foreground) {
        const base = group.parent!.position;
        const ax = x + base.x - p.x,
          az = z + base.z - p.z;
        const t = length2 > 0.25 ? T.MathUtils.clamp((ax * dx + az * dz) / length2, 0, 1) : 0;
        group.visible = t === 0 || (ax - t * dx) ** 2 + (az - t * dz) ** 2 > radius ** 2;
      }
      dining.visible = !(p.z < 1.7 && p.x < -4.48 && camera.z > 1.65 && camera.y < 1.6);
      for (const group of cutaway) group.visible = !(onFlight && camera.z > -0.4 && p.z < -0.4);
      for (const { frame, d, base, leaf, angle, glass } of entries) {
        const front = d.id === 'terrace' || glass;
        const across = front
          ? (camera.z - d.z) * (p.z - d.z) < 0
          : (camera.x - d.x) * (p.x - d.x) < 0;
        frame.visible = !(Math.abs(base - elevation) < rise * 0.65 && across && !glass);
        const blocksView =
          d.id === 'foyer' && p.x > d.x - 0.15 && p.x < d.x + 1.6 && p.z < 1.21 && camera.z > 1.04;
        leaf.visible = !blocksView || angle < 0.8;
      }
    },
  };
}
