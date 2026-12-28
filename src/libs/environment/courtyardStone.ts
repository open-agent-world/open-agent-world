import * as T from 'three';

import { type Garden, sheet } from './courtyardGeometry';

const tau = Math.PI * 2;
const { clamp, smoothstep } = T.MathUtils;

/** A weathered outcrop, built in strata. A shared tilt and two fracture planes
 * run through each piece, with a smaller independent chip field at the rim. */
export function boulder(
  g: Garden,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
) {
  const random = g.random;
  const phase = random() * tau,
    yaw = random() * tau;
  const skew = random() * 0.46 - 0.23,
    tilt = (random() - 0.5) * 0.68;
  const steep = random(),
    power = 2.5 + random() * 2.4;
  const moss = 0.21 + 0.66 * random(),
    light = 0.74 + random() * 0.38;
  const large = rx >= 0.34,
    columns = large ? 17 : 10;
  const levels = large
    ? [-0.78, -0.14, 0.12, 0.23, 0.47, 0.65, 0.777, 0.84, 0.886]
    : [-0.68, 0.06, 0.41, 0.6, 0.76, 0.82];
  const widths = large
    ? [0.87, 1, 0.98, 0.94 + steep * 0.04, 0.96, 0.857, 0.699, 0.396, 0]
    : [0.92, 1, 0.95, 0.85, 0.63, 0];
  const rgb: number[] = [],
    uv: number[] = [];
  const surface = sheet(
    columns,
    levels.length - 1,
    (u, v) => {
      const i = Math.round(v * (levels.length - 1));
      const h = levels[i];
      const a = tau * u,
        c = Math.cos(a),
        s = Math.sin(a);
      const joint = Math.sin(3 * a + phase + 0.71 * h) * Math.cos(a + phase - h);
      const split = Math.sin(6 * a + phase + h) * Math.sin(3 * a - phase + 5 * h);
      const face = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
      const cut = Math.min(
        face,
        0.822 / Math.max(0.01, Math.cos(a + phase)),
        (0.83 + 0.16 * steep - 0.09 * h) / Math.max(0.01, Math.sin(a + phase - 0.23)),
      );
      // Offset the strata on either side of a slanting fracture, pinching the
      // silhouette at the seam. Keep the top broad rather than dome-shaped.
      const crack = Math.abs(h - 0.12 + 0.1 * joint);
      const cleft = smoothstep(crack, 0, 0.16);
      const shelf = large && i === 6 ? 0.08 : 0;
      const radius =
        (widths[i] + shelf) *
        cut *
        (1 + 0.11 * joint + 0.066 * split - 0.094 * (1 - cleft) * (0.61 + 0.39 * steep));
      const dx = radius * c + skew * h;
      const dz = radius * s + 0.14 * h * skew;
      const elevation = h + tilt * dx + 0.076 * dz + (0.039 * split + 0.058 * joint) * widths[i];
      const moisture = smoothstep(0.035 - (y + ry * elevation), 0, 0.18);
      const patina = clamp(0.2 + elevation * 0.79 + 0.28 * joint + 0.32 * split, 0, 1);
      const green = moss * smoothstep(patina, 0.39, 0.95) * (1 - moisture * 0.74);
      const fissure = 0.61 + 0.39 * cleft;
      const tone =
        light *
        (0.42 + 0.58 * smoothstep(elevation, -0.26, 0.52)) *
        (1 - 0.36 * moisture) *
        fissure;
      rgb.push(tone * (1 - 0.33 * green), tone * (1 + 0.21 * green), tone * (1 - 0.64 * green));
      // Unfold the flanks outward, keeping the broad top continuous. This avoids
      // a pole or a visible change of projection across a wet specular highlight.
      const unfold = Math.max(0, 0.58 - h) * ry * 0.94;
      uv.push(phase + (dx * rx + unfold * c) / 1.5, yaw + (dz * rz + unfold * s) / 1.5);
      return [dx * rx, elevation * ry, dz * rz];
    },
    undefined,
    'last',
  );
  const normals = surface.getAttribute('normal');
  const n = new T.Vector3(),
    m = new T.Vector3();
  for (let i = 0; i < levels.length; i++) {
    const start = i * (columns + 1),
      end = start + columns;
    if (i === levels.length - 1) {
      n.set((-tilt * ry) / rx, 1, (-0.076 * ry) / rz).normalize();
      for (let j = start; j <= end; j++) normals.setXYZ(j, n.x, n.y, n.z);
    } else {
      n.fromBufferAttribute(normals, start).add(m.fromBufferAttribute(normals, end)).normalize();
      normals.setXYZ(start, n.x, n.y, n.z);
      normals.setXYZ(end, n.x, n.y, n.z);
    }
  }
  surface.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  surface.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.add(surface.rotateY(yaw).translate(x, y, z), 'rock', '#858277', 'native');
}

/** Small plants between the stepping stones and on the far bank. Fold the
 * blades into the same material batch as the soil and avoid alpha overdraw. */
export class StoneSeams {
  private readonly positions: number[] = [];
  private readonly rgb: number[] = [];
  private seed = 199;
  private random = () =>
    (this.seed = (Math.imul(this.seed, 1_664_525) + 1_013_904_223) >>> 0) / 4_294_967_296;

  tuft(x: number, z: number, height: number, radius: number) {
    if (z + radius + height > -4.15 || z < -17.65 || Math.abs(x) > 9.87) return;
    const random = this.random;
    const patch = 1.2 + random() * 0.6;
    for (let j = 0; j < 11; j++) {
      const a = random() * tau,
        c = Math.cos(a),
        s = Math.sin(a);
      const h = height * (0.45 + 0.55 * random()),
        d = radius * random();
      const w = h * (0.043 + 0.073 * random()),
        bend = h * (0.18 + 0.54 * random());
      const u = x + d * c,
        v = z + d * s;
      this.positions.push(
        u + w * s,
        -0.024,
        v - w * c,
        u - w * s,
        -0.024,
        v + w * c,
        u + bend * c,
        h - 0.018,
        v + bend * s,
      );
      const tip = patch * (1 + random() * 0.8);
      this.rgb.push(0.32, 0.38, 0.26, 0.41, 0.44, 0.28, tip * 0.95, tip, tip * 0.76);
    }
  }

  scatter(g: Garden) {
    const grass = new T.BufferGeometry();
    grass.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    grass.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    grass.computeVertexNormals();
    g.add(grass, 'ground', '#859560');
  }
}
