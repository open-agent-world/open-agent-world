import { MathUtils, Vector3, Vector4 } from 'three';

import { seeded } from './homeTextures';
import { bridge, pond } from './housePlan';
import { currentAt } from './pondCurrent';

// X and Z are relative to the middle of the pond. Body length includes the tail.
const start = [
  [-1.61, 0.93, 0.78, -0.51],
  [-0.43, -0.31, 0.67, -2.97],
  [-2.54, -0.81, 0.71, 0.26],
  [-0.38, 1.64, 0.57, -2.65],
  [-3.08, 0.34, 0.61, 0.91],
  [3.14, -0.46, 0.74, 2.12],
];

const piers = [bridge.x - pond.x - 0.774, bridge.x - pond.x + 0.774];
const spacing = 1.082;
const tau = 2 * Math.PI;
export const koiCount = start.length;
const step = 1 / 60;

// Re-use the three most recent impulses per tail. Their centres remain where
// each stroke occurred, even when the fish turns, stops, or dives.
export function koiSchool() {
  const random = seeded(2239);
  const pose = start.map(([x, z, size]) => new Vector4(x, z, size, 0.195));
  const swim = start.map(
    ([, , , heading]) => new Vector4(Math.cos(heading), Math.sin(heading), random() * tau, 0.65),
  );
  const turn = start.map(() => 0);
  const pulses = Array.from({ length: koiCount * 3 }, () => new Vector4(0, 0, 3, 0));
  const fish = start.map(([x, z, , angle], i) => ({
    angle,
    speed: 0.24 + i * 0.026,
    goalX: x + 2.12 * Math.cos(angle),
    goalZ: z + 1.88 * Math.sin(angle),
    next: 3 + i * 0.61,
    cruise: 0.26 + 0.11 * random(),
    phase: random() * tau,
    stroke: 0,
  }));
  const flow = new Vector3();
  let elapsed = 0,
    carry = 0;

  function tick() {
    elapsed += step;
    for (const pulse of pulses) if (pulse.z < 2) pulse.z += step;
    for (let i = 0; i < koiCount; i++) {
      const f = fish[i],
        p = pose[i],
        s = swim[i];
      if (elapsed >= f.next || (p.x - f.goalX) ** 2 + (p.y - f.goalZ) ** 2 < 0.25) {
        const a = random() * tau;
        const r = 0.33 + 0.42 * random();
        f.goalX = Math.cos(a) * r * pond.rx;
        // The west side has a broad feeding area. Do not crowd the shaded
        // strip between the bridge rails when several fish change course.
        if (f.goalX > 0 && random() < 0.48) f.goalX *= -1;
        f.goalZ = Math.sin(a) * r * pond.rz;
        f.next = elapsed + 4.5 + random() * 8.2;
        f.cruise = random() < 0.22 ? 0.105 + random() * 0.07 : 0.22 + random() * 0.24;
      }
      const target =
        Math.atan2(f.goalZ - p.y, f.goalX - p.x) + 0.24 * Math.sin(elapsed * 0.87 + f.phase);
      let vx = Math.cos(target),
        vz = Math.sin(target);
      const aheadX = p.x + 0.42 * s.x,
        aheadZ = p.y + 0.42 * s.y;
      const shore = Math.max(
        Math.hypot(p.x / pond.rx, p.y / pond.rz),
        Math.hypot(aheadX / pond.rx, aheadZ / pond.rz),
      );
      const avoid = 3.5 * MathUtils.smoothstep(shore, 0.61, 0.86);
      vx -= (p.x / pond.rx) * avoid;
      vz -= (p.y / pond.rz) * avoid * 1.33;
      // Deflect from the closest point on the approach segment. A nose
      // already past a pier must never steer the centre back into the wood.
      for (const x of piers) {
        const dx = p.x - x;
        if (Math.abs(dx) > 0.97) continue;
        const dz = p.y - Math.round(p.y / spacing) * spacing;
        const ahead = MathUtils.clamp(-(s.x * dx + s.y * dz), 0, 0.47);
        const lateralX = dx + ahead * s.x,
          lateralZ = dz + ahead * s.y;
        const clearance = Math.hypot(lateralX, lateralZ);
        const weight = 1 - MathUtils.smoothstep(clearance, 0.14, 0.47);
        const side = Math.sign(s.x * dz - s.y * dx) || 1;
        const repel = 6 * (1 - MathUtils.smoothstep(Math.hypot(dx, dz), 0.385, 0.535));
        vx += weight * (lateralX * 5.2 - side * s.y * 0.9) + dx * repel;
        vz += weight * (lateralZ * 5.2 + side * s.x * 0.9) + dz * repel;
      }
      for (let j = 0; j < koiCount; j++) {
        if (i === j) continue;
        const other = pose[j],
          dir = swim[j];
        const x = aheadX - other.x,
          z = aheadZ - other.y;
        const d = x * x + z * z;
        if (d < 0.52) {
          const force = 6.8 * (1 - MathUtils.smoothstep(d, 0.03, 0.52));
          vx += x * force;
          vz += z * force;
        } else if (d < 3.4) {
          // Briefly shoal before returning to independent foraging.
          vx += dir.x * 0.145;
          vz += dir.y * 0.145;
        }
      }
      let error = Math.atan2(s.x * vz - s.y * vx, s.x * vx + s.y * vz);
      if (Math.abs(error) > 2.65 && Math.abs(turn[i]) > 0.18)
        error = Math.sign(turn[i]) * Math.abs(error);
      turn[i] += (MathUtils.clamp(error * 2.6, -1.62, 1.62) - turn[i]) * 0.088;
      f.angle += turn[i] * step;
      const pace =
        (f.cruise * (1 + 0.18 * Math.sin(elapsed * 1.42 + f.phase))) /
        (1 + 0.22 * Math.abs(turn[i]));
      f.speed += (pace - f.speed) * 0.04;
      s.x = Math.cos(f.angle);
      s.y = Math.sin(f.angle);
      currentAt(p.x, p.y, flow);
      p.x += (s.x * f.speed + flow.x * 0.13) * step;
      p.y += (s.y * f.speed + flow.y * 0.13) * step;
      // Separate close encounters at the centre, in addition to steering
      // ahead of the nose. No retries or new waypoints on a dropped frame.
      for (let j = 0; j < i; j++) {
        const other = pose[j];
        const dx = p.x - other.x,
          dz = p.y - other.y;
        const min = (p.z + other.z) * 0.365;
        const d = Math.hypot(dx, dz);
        if (d < min && d > 1e-6) {
          const push = 0.5 * (min / d - 1);
          p.x += dx * push;
          p.y += dz * push;
          other.x -= dx * push;
          other.y -= dz * push;
        }
      }
      p.w =
        0.171 +
        0.094 * (0.5 + 0.5 * Math.sin(elapsed * 0.54 + f.phase)) +
        0.061 * (0.5 + 0.5 * Math.cos(elapsed * 0.96 + 2 * f.phase));
      s.w = Math.min(1, f.speed * 1.94 + Math.abs(turn[i]) * 0.1);
      const before = s.z;
      s.z += (0.48 + 1.85 * f.speed + 0.12 * Math.abs(turn[i])) * tau * step;
      // Tail wave peaks on alternate sides of the caudal fin.
      if (Math.floor((s.z - 5.6) / Math.PI) !== Math.floor((before - 5.6) / Math.PI)) {
        const lash = Math.sin(s.z - 4.03) * (0.047 + 0.102 * s.w) + turn[i] * 0.073;
        pulses[3 * i + f.stroke].set(
          p.x - p.z * (0.51 * s.x + lash * s.y),
          p.y + p.z * (-0.51 * s.y + lash * s.x),
          0,
          (0.28 + 0.72 * s.w) * (1 - MathUtils.smoothstep(p.w, 0.17, 0.38)),
        );
        f.stroke = (f.stroke + 1) % 3;
      }
      if (s.z > tau) s.z -= tau;
    }
    for (const p of pose) {
      const r = Math.hypot(p.x / pond.rx, p.y / pond.rz);
      if (r > 0.765) {
        p.x *= 0.765 / r;
        p.y *= 0.765 / r;
      }
      for (const x of piers) {
        const dx = p.x - x,
          dz = p.y - Math.round(p.y / spacing) * spacing;
        const d = Math.hypot(dx, dz);
        const clearance = 0.114 + 0.41 * p.z;
        if (d < clearance && d > 1e-7) {
          p.x += dx * (clearance / d - 1);
          p.y += dz * (clearance / d - 1);
        }
      }
    }
  }
  return {
    pose,
    swim,
    turn,
    pulses,
    advance(delta: number) {
      if (!Number.isFinite(delta) || delta <= 0) return;
      carry += delta;
      while (carry + 1e-10 >= step) {
        tick();
        carry -= step;
      }
    },
  };
}
