import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { lanternStone } from './courtyardCarving';
import { courtyardSurfaces } from './courtyardSurfaces';

export type Point = [number, number, number];
type Finish = keyof ReturnType<typeof courtyardSurfaces>;
type Color = string | T.Color;
const up = new T.Vector3(0, 1, 0);

/** A parametric surface. Increasing u towards +X and v towards +Z faces up. */
export function sheet(
  cols: number,
  rows: number,
  point: (u: number, v: number) => Point,
  visible?: (column: number, row: number) => boolean,
  pole?: 'first' | 'last',
) {
  const positions: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      positions.push(...point(i / cols, j / rows));
      const a = j * (cols + 1) + i,
        b = a + cols + 1;
      if (j < rows && i < cols && (!visible || visible(i, j))) {
        if (pole !== 'first' || j !== 0) index.push(a, b, a + 1);
        if (pole !== 'last' || j !== rows - 1) index.push(a + 1, b, b + 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Everything is static. Bake orientation, grain direction and tint once, then
 * draw the whole courtyard in a single batch per surface finish. */
export class Garden {
  private readonly finishes: ReturnType<typeof courtyardSurfaces>;
  private readonly pieces = new Map<Finish, T.BufferGeometry[]>();
  constructor(textures?: Parameters<typeof courtyardSurfaces>[0]) {
    this.finishes = courtyardSurfaces(textures);
  }
  private seed = 458;
  random = () =>
    (this.seed = (Math.imul(this.seed, 1_664_525) + 1_013_904_223) >>> 0) / 4_294_967_296;

  add(g: T.BufferGeometry, finish: Finish, tint: Color, grain?: 'x' | 'y' | 'z' | 'native') {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const count = p.count;
    const color = new T.Color(tint);
    if (finish === 'wood') color.lerp(new T.Color('#77675b'), 0.19);
    color.multiply(this.finishes[finish].color);
    const rgb = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const du = this.random(),
      dv = this.random();
    const scale =
      finish === 'cloth'
        ? 1 / 0.27
        : finish === 'ground'
          ? 1 / 2.2
          : finish === 'slate'
            ? 1 / 0.55
            : finish === 'stone'
              ? 1 / 0.85
              : 1;
    const attr = g.getAttribute('color');
    const face = new T.Vector3();
    const box = g instanceof T.BoxGeometry;
    const post = box && finish === 'wood' && grain === 'y' && g.parameters.height > 0.43;
    for (let i = 0; i < count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const u = grain === 'y' ? y : grain === 'z' ? z : x;
      const v = grain === 'y' ? z : y;
      const w = grain === 'x' ? z : x;
      // Grain runs down the long axis and wraps the other two axes.
      uv[2 * i] = du + (grain ? u / 1.2 : (x + 0.39 * y) * scale);
      uv[2 * i + 1] = dv + (grain ? (w + v) / 0.9 : (z + 0.84 * y) * scale);
      if (box && finish !== 'lamp') {
        // BoxGeometry and RoundedBoxGeometry both store the six faces in
        // ±X, ±Y, ±Z order. Project each pair in its own plane. In particular
        // the cut ends of long beams must have non-zero UV area.
        const axis = Math.floor((3 * i) / count);
        const a = axis === 0 ? z : x;
        const b = axis === 1 ? z : y;
        const swap = (grain === 'y' && axis !== 1) || (grain === 'z' && axis === 1);
        uv[2 * i] = du + (swap ? b : a) * (grain ? 0.83 : scale);
        uv[2 * i + 1] = dv + (swap ? a : b) * (grain ? 1.14 : scale);
      } else if (finish === 'ground' && g.index) {
        // Keep the bank from stretching where the terrain meets the water.
        // A shallow warp also breaks up repeats across large patches of moss.
        uv[2 * i] = du + (x + 0.13 * Math.sin(z * 0.98 + x * 0.41)) * scale;
        uv[2 * i + 1] = dv + (z + 0.11 * Math.sin(x * 1.31 - z * 0.67)) * scale;
      } else if ((finish === 'stone' || finish === 'rock') && !g.index) {
        if (i % 3 === 0) face.fromBufferAttribute(n, i);
        const top = Math.abs(face.y) >= Math.max(Math.abs(face.x), Math.abs(face.z));
        uv[2 * i] = du + (top || Math.abs(face.z) > Math.abs(face.x) ? x : z) * scale;
        uv[2 * i + 1] = dv + (top ? z : y) * scale;
      }
      let shade = 0.86 + 0.14 * n.getY(i);
      if (post) {
        const t = y / g.parameters.height + 0.5;
        shade *= 0.56 + 0.45 * T.MathUtils.smoothstep(t, 0, 0.55);
      }
      // Burnished edges above the darker shoulders of the joinery.
      if (box && (finish === 'wood' || finish === 'iron')) {
        const bevel = 1 - Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)));
        shade *= 1 + bevel * (0.46 + 0.22 * Math.cos(51 * x + 27 * y + 18 * z + 7 * du));
      }
      rgb[3 * i] = color.r * shade * (attr?.getX(i) ?? 1);
      rgb[3 * i + 1] = color.g * shade * (attr?.getY(i) ?? 1);
      rgb[3 * i + 2] = color.b * shade * (attr?.getZ(i) ?? 1);
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    if (finish !== 'lamp' && grain !== 'native') g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    const batch = this.pieces.get(finish);
    if (batch) batch.push(g);
    else this.pieces.set(finish, [g]);
  }

  /** Slightly rolled edges catch light along each board. Bake soft contact
   * shadows under the furniture without adding transparent layers. */
  floorboard(
    x: number,
    z: number,
    w: number,
    d: number,
    color: Color,
    shade: (x: number, z: number) => number,
  ) {
    const rgb: number[] = [];
    const board = sheet(w > 2 ? 32 : 12, 4, (u, v) => {
      const border = u === 0 || u === 1 || v === 0 || v === 1;
      const a = x + (u - 0.5) * w;
      const b = z + (v === 0.25 ? -0.5 * d + 0.007 : v === 0.75 ? 0.5 * d - 0.007 : (v - 0.5) * d);
      const occlusion = shade(a, b) * (border ? 0.56 : 1);
      rgb.push(occlusion, occlusion, occlusion);
      return [a, border ? -0.0035 - 0.001 * Math.sin(43 * a + 77 * z) : 0, b];
    });
    board.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    this.add(board, 'wood', color, 'x');
  }

  box(
    f: Finish,
    color: Color,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bevel = 0,
    yaw = 0,
  ) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d);
    this.add(g, f, color, f === 'wood' ? (w > h && w > d ? 'x' : h > d ? 'y' : 'z') : undefined);
    g.rotateY(yaw).translate(x, y, z);
  }

  span(f: Finish, color: Color, start: Point, end: Point, width: number, depth = 0, sides = 8) {
    const a = new T.Vector3(...start),
      b = new T.Vector3(...end);
    const length = a.distanceTo(b);
    const g = depth
      ? new T.BoxGeometry(width, length, depth)
      : new T.CylinderGeometry(width, width, length, sides);
    if (!depth) {
      const uv = g.getAttribute('uv');
      const p = g.getAttribute('position');
      const normal = g.getAttribute('normal');
      const unit = f === 'wood' ? 1.2 : 0.48;
      for (let i = 0; i < p.count; i++) {
        const cap = Math.abs(normal.getY(i)) > 0.5;
        const u = cap ? p.getX(i) : p.getY(i);
        const v = cap ? p.getZ(i) : uv.getX(i) * width * 2 * Math.PI;
        uv.setXY(i, start[0] + u / unit, start[2] + v / unit);
      }
    }
    this.add(g, f, color, !depth ? 'native' : f === 'wood' ? 'y' : undefined);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, b.sub(a).normalize()));
    g.translate(...a.addScaledVector(b, length / 2).toArray());
  }

  lathe(
    f: Finish,
    color: Color,
    x: number,
    y: number,
    z: number,
    profile: number[][],
    sides = 16,
    yaw = 0,
  ) {
    const g =
      f === 'stone'
        ? lanternStone(profile, sides, x, y, z)
        : new T.LatheGeometry(
            profile.map(([r, h]) => new T.Vector2(r, h)),
            sides,
          );
    this.add(g, f, color, f === 'stone' ? 'native' : undefined);
    g.rotateY(yaw).translate(x, y, z);
  }

  emit(root: T.Group) {
    const group = new T.Group();
    group.name = 'courtyard';
    for (const [name, pieces] of this.pieces) {
      const g = mergeGeometries(pieces, false);
      const mesh = new T.Mesh(g, this.finishes[name]);
      // The texture gain is baked into vertex tint. Keep material.color free
      // for the weather transition shared with the other exterior materials.
      mesh.material.color.setScalar(1);
      mesh.name = mesh.material.name;
      mesh.castShadow = name !== 'ground' && name !== 'lamp';
      mesh.receiveShadow = true;
      mesh.userData.fixedCaster = mesh.castShadow;
      if (mesh.castShadow) mesh.matrixAutoUpdate = false;
      group.add(mesh);
      for (const piece of pieces) piece.dispose();
    }
    root.add(group);
  }
}
