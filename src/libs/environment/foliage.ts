import * as T from 'three';

import { Growth, leafMaterial } from './foliageGeometry';
import { bambooMap, barkMaps, groundShade } from './foliageTextures';

const V = T.Vector3;
type V = T.Vector3;
const tau = Math.PI * 2;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

function offset(p: V, angle: number, distance: number, rise: number) {
  return new V(Math.cos(angle) * distance, rise, Math.sin(angle) * distance).add(p);
}

// A hollow skirt starts outside the walls, preserving the sunken pond. Its
// far edge rises into the haze behind the two rows of trees seen from upstairs.
function forestFloor(root: T.Group) {
  const ground = new T.PlaneGeometry(1, 1, 192, 14);
  const positions = ground.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const pine = new T.Color('#334126'),
    ridge = new T.Color('#36574d');
  for (let i = 0; i < positions.count; i++) {
    const a = tau * positions.getX(i),
      t = 0.5 - positions.getY(i);
    const x = Math.sin(a),
      z = Math.cos(a);
    const wall = 1 / Math.max(Math.abs(x) / 10.17, Math.abs(z) / 13.19);
    const r = T.MathUtils.lerp(wall, 48, t);
    const slope = T.MathUtils.smoothstep(r, 22, 47);
    const h = 7.66 + 2.26 * Math.cos(5 * a) + 1.03 * Math.sin(13 * a) + 0.23 * Math.cos(67 * a);
    positions.setXYZ(i, x * r, -0.24 + h * slope, z * r - 4.73);
    pine
      .clone()
      .lerp(ridge, slope)
      .multiplyScalar(0.65 + 0.24 * Math.sin(x * r + z * r))
      .toArray(colors, 3 * i);
  }
  ground.setAttribute('color', new T.BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const mesh = new T.Mesh(ground, new T.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'garden-forest-floor';
  mesh.raycast = () => {};
  root.add(mesh);
}

/** Japanese maple, clipped azaleas, sedges and a screen of bamboo and sugi.
 * Coordinates are in metres, in the same frame as the veranda and pond. */
export function buildFoliage(root: T.Group) {
  const garden = new T.Group();
  garden.name = 'courtyard-planting';
  root.add(garden);
  forestFloor(garden);
  const wind = { time: { value: 0 }, rain: { value: 0 } };
  let seed = 607;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const range = (lo: number, hi: number) => lo + (hi - lo) * random();
  const tint = (low: string, high: string, t = random()) =>
    new T.Color(low).lerp(new T.Color(high), t);
  const wood = new Growth(),
    twigs = new Growth(),
    leaves = new Growth(true),
    shadows = new Growth();
  const shade = (x: number, z: number, w: number, d: number) => {
    shadows.spray(new V(x, -0.014, z + d), -Math.PI / 2, 0, 0, 2 * w, 2 * d, new T.Color(), 1);
  };

  function maple(x: number, z: number, sx: number, sz: number, height: number, amber = false) {
    const p = (a: number, y: number, b: number) => new V(x + a * sx, y * height, z + b * sz);
    const bark = tint('#847665', '#695e4f');
    // Each branch begins at a crotch on the previous one. The low limb
    // reaches over the pond, leaving a window between it and the upper crown.
    const trunk = [
      p(0, -0.06, 0),
      p(0.06, 0.17, -0.04),
      p(0.15, 0.47, -0.1),
      p(0.11, 0.84, -0.2),
      p(0.26, 1.15, -0.3),
      p(0.51, 1.46, -0.49),
      p(0.62, 1.72, -0.66),
      p(0.56, 1.95, -0.81),
      p(0.32, 2.2, -0.89),
      p(0.36, 2.45, -0.99),
      p(0.6, 2.72, -1.1),
      p(0.92, 2.89, -1.26),
    ];
    const low = [
      trunk[6],
      p(1, 1.87, -0.67),
      p(1.42, 1.94, -0.76),
      p(1.71, 2.11, -0.78),
      p(1.95, 2.2, -0.83),
      p(2.35, 2.23, -0.93),
      p(2.58, 2.35, -1.08),
    ];
    const outer = [
      trunk[4],
      p(0.08, 1.5, -0.32),
      p(-0.27, 1.75, -0.34),
      p(-0.42, 2.05, -0.45),
      p(-0.6, 2.16, -0.52),
      p(-1.12, 2.27, -0.55),
    ];
    const scale = Math.abs(sx);
    const limb = (points: V[], widths: number[]) =>
      wood.branch(
        points,
        widths.map((w) => w * scale),
        points === trunk ? 18 : 16,
        bark,
      );
    limb(trunk, [0.38, 0.27, 0.218, 0.188, 0.18, 0.154, 0.143, 0.109, 0.092, 0.082, 0.071, 0.053]);
    limb(low, [0.102, 0.089, 0.082, 0.075, 0.068, 0.057, 0.04]);
    limb(outer, [0.123, 0.103, 0.092, 0.072, 0.063, 0.048]);
    for (let i = 0; i < 10; i++) {
      const a = (i * tau) / 10;
      wood.branch(
        [
          trunk[1],
          offset(trunk[0], a, 0.31 * scale, 0.112),
          offset(trunk[0], a + range(-0.4, 0.4), range(0.54, 0.88) * scale, -0.015),
        ],
        [0.128 * scale, 0.093 * scale, 0.014],
        8,
        bark,
      );
    }
    shade(x, z, 1.19 * scale, 0.97 * scale);

    function crown(fork: V, tip: V, radius: number) {
      const bearing = Math.atan2(tip.z - fork.z, tip.x - fork.x);
      const elbow = offset(fork.clone().lerp(tip, 0.4), bearing + 1.57, range(-0.21, 0.21), -0.075);
      const joint = offset(elbow.clone().lerp(tip, 0.53), bearing - 1.57, range(-0.15, 0.15), 0.07);
      wood.branch([fork, elbow, joint, tip], [radius * scale, 0.035 * scale, 0.02, 0.009], 8, bark);
      const hue = random();
      for (let i = 0; i < 8; i++) {
        const start = i < 2 ? elbow : i < 5 ? joint : tip;
        const a = bearing + (i % 2 ? 1 : -1) * (i === 7 ? 0.1 : range(0.54, 1.85));
        const node = offset(start, a, range(0.22, 0.42) * scale, range(0.08, 0.27));
        const end = offset(
          node,
          a + range(-0.37, 0.37),
          range(0.16, 0.45) * scale,
          range(-0.14, 0.12),
        );
        twigs.branch([start, node, end], [0.014, 0.009, 0.004], 4, bark);
        const sun = 0.33 * hue + 0.31 * random() + 0.36 * T.MathUtils.smoothstep(end.y, 2, 4.45);
        const base = amber ? tint('#9f2610', '#ffbb50', sun) : tint('#10472e', '#b8dc61', sun);
        for (let j = -1; j <= 1; j++) {
          const dir = a + j * 1.15;
          const from = j === 0 ? end : node;
          const sprig = offset(from, dir, range(0.17, 0.36) * scale, range(-0.08, 0.14));
          twigs.branch([from, sprig], [0.005, 0.0016], 3, bark);
          for (let n = 0; n < 3; n++) {
            const leaf = n < 1 ? from : sprig;
            const size = range(0.38, 0.61) * (0.55 + scale * 0.45);
            leaves.spray(
              leaf,
              dir + range(-1.95, 1.95),
              range(-0.67, 0.51),
              range(-1.16, 1.16),
              size,
              size * range(0.8, 1.08),
              base.clone().multiplyScalar(range(0.69, 1.48)),
              0.55 + 0.16 * sun,
              n === 2 ? 0.12 + 0.044 * Math.sin(dir + i) : 0,
            );
          }
        }
      }
    }
    crown(low[6], p(4.31, 2.17, -1.66), 0.037);
    crown(low[6], p(3.51, 2.85, -0.7), 0.032);
    crown(low[4], p(2.86, 2.55, -2.54), 0.047);
    crown(low[2], p(2.25, 2.73, -0.59), 0.048);
    crown(outer[5], p(-2.42, 2.68, -0.77), 0.046);
    crown(outer[5], p(-1.79, 2.65, -1.96), 0.038);
    crown(outer[3], p(-1.22, 3.31, 0.08), 0.059);
    crown(outer[2], p(-0.17, 2.68, -2.24), 0.058);
    crown(trunk[8], p(-0.38, 3.76, -0.69), 0.061);
    crown(trunk[9], p(-1.24, 3.56, -1.73), 0.045);
    crown(trunk[10], p(0.3, 3.67, -2.8), 0.053);
    crown(trunk[10], p(1.32, 3.69, -0.54), 0.048);
    crown(trunk[11], p(2.23, 3.39, -2.28), 0.046);
    crown(trunk[11], p(1.64, 4.13, -1.62), 0.041);
    crown(trunk[11], p(2.98, 3.53, -0.77), 0.039);
  }
  maple(-5.6, -5.15, 1, 1, 1);
  maple(5, -10.3, -0.7, -1.05, 0.94, true);
  maple(-6.98, -17.25, 0.68, -0.78, 1.14);

  const azaleas = new Growth(true),
    sedges = new Growth(true);
  function planting(x: number, z: number, w: number, h: number, d: number) {
    const color = tint('#446e34', '#96b449');
    shade(x, z, 1.68 * w, 1.68 * d);
    // Low, overlapping drifts, with dark old leaves below new growth.
    const inner = color.clone().multiplyScalar(0.46);
    for (let i = 0; i < 10 + 20 * w * d; i++) {
      const a = i * goldenAngle;
      const reach = Math.hypot(w * Math.cos(a), d * Math.sin(a)) * 0.51;
      const rise = (0.48 + 0.21 * Math.cos(i * 1.8)) * h;
      const root = new V(x + 0.22 * w * Math.cos(a), -0.035, z + 0.22 * d * Math.sin(a));
      azaleas.spray(
        root,
        a,
        Math.atan2(rise, reach),
        0.67 * Math.sin(i),
        0.21 + 0.34 * reach,
        Math.hypot(reach, rise) + 0.1,
        inner,
        0.21,
      );
    }
    for (let i = 0; i < 43 + w * d * 127; i++) {
      const a = i * goldenAngle,
        r = Math.sqrt(random());
      const y = h * (1 - 0.71 * r * r) * (0.74 + 0.18 * Math.sin(3 * a) + random() * 0.24);
      const base = new V(x + r * w * Math.cos(a), y * 0.81 - 0.05, z + r * d * Math.sin(a));
      if (h > 0.5 && i % 9 === 0 && base.y > 0.13) {
        const root = new V(x, -0.035, z);
        const elbow = root.clone().lerp(base, 0.31);
        elbow.y += base.y * 0.21;
        twigs.branch([root, elbow, base], [0.021, 0.013, 0.003], 3, new T.Color('#59432c'));
      }
      const size = range(0.26, 0.46);
      azaleas.spray(
        base,
        a + range(-0.73, 0.73),
        1.34 - r + range(-0.4, 0.4),
        range(-1, 1),
        size,
        size * 0.76,
        color.clone().multiplyScalar((0.28 + y / h) * range(0.55, 1.45)),
        0.27,
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = i * goldenAngle;
      const base = new V(x + 1.17 * w * Math.cos(a), -0.031, z + 1.17 * d * Math.sin(a));
      for (let j = 0; j < 3; j++) {
        sedges.spray(
          base,
          a + j * 2.09,
          range(0.72, 1.44),
          range(-0.29, 0.29),
          range(0.24, 0.4),
          range(0.16, 0.42),
          tint('#4b6c30', '#b9c85a'),
          0.24,
        );
      }
    }
  }
  for (const [x, z, w, h, d] of [
    [-5.96, -5.37, 0.35, 0.33, 0.37],
    [-5.36, -5.6, 0.32, 0.22, 0.28],
    [5.06, -10, 0.4, 0.42, 0.41],
    [4.67, -10.35, 0.29, 0.21, 0.32],
    [-3.99, -11.18, 0.49, 0.41, 0.3],
    [-3.42, -11.41, 0.33, 0.24, 0.24],
    [-6.06, -9.17, 0.26, 0.36, 0.56],
    [3.75, -6.23, 0.38, 0.28, 0.26],
    [5.1, -8.25, 0.28, 0.38, 0.48],
    [-4.28, -6.19, 0.24, 0.35, 0.27],
    [-8.95, -11.44, 0.53, 0.61, 0.49],
    [-8.38, -12.73, 0.67, 0.47, 0.43],
    [9.24, -15.07, 0.39, 0.65, 0.68],
    [-4.91, -16.16, 0.46, 0.57, 0.33],
  ])
    planting(x, z, w, h, d);
  for (const side of [-1, 1]) {
    for (let z = -16.88; z < -4.7; z += range(0.82, 1.76)) {
      planting(
        side * range(9.64, 9.91),
        z,
        range(0.32, 0.63),
        range(0.39, 1.34),
        range(0.53, 1.05),
      );
    }
    for (let x = 2.8; x < 9.7; x += range(0.71, 1.38)) {
      planting(side * x, -17.53, range(0.48, 0.93), range(0.38, 1.61), range(0.37, 0.62));
    }
  }

  const culms = new Growth(),
    bamboo = new Growth(true);
  for (const [x, z, count] of [
    [-9.7, -9.3, 9],
    [9.7, -13.64, 14],
    [5.64, -17.43, 9],
    [-3.7, -17.43, 8],
  ]) {
    const rear = z < -17;
    shade(x, z, 0.61, 0.61);
    for (let i = 0; i < count; i++) {
      const base = new V(
        x + range(-1, 1) * (rear ? 0.41 : 0.13),
        -0.09,
        z + range(-1, 1) * (rear ? 0.13 : 0.41),
      );
      const a = goldenAngle * i,
        h = range(3.54, 6.98),
        r = range(0.026, 0.057);
      const tip = offset(base, a, range(0.54, 1.64), h);
      // Lean into the courtyard. A culm crossing the plaster at mid-height
      // appears to start above the soil when seen from the bridge.
      if (rear) tip.z = base.z + 0.66 * Math.abs(tip.z - base.z);
      else tip.x = base.x - Math.sign(x) * 0.66 * Math.abs(tip.x - base.x);
      culms.branch([base, tip], [r, 0.009], 8, tint('#415732', '#a8a857'), true);
      for (let j = 0; j < 9; j++) {
        const from = base.clone().lerp(tip, 1 - j * 0.069);
        const angle = j * 2.78 + a,
          end = offset(from, angle, range(0.19, 0.55), range(0.07, 0.34));
        twigs.branch([from, end], [0.006, 0.002], 3, new T.Color('#757437'));
        for (let k = -1; k <= 1; k++) {
          bamboo.spray(
            end,
            angle + k * 1.1,
            range(-0.78, 0.71),
            range(-1, 1),
            range(0.46, 0.81),
            range(0.51, 0.87),
            tint('#305b29', '#99ad48'),
          );
        }
      }
    }
  }

  // Keep each distant side cullable and out of the garden's shadow map.
  const cedars = leafMaterial('cedar', wind);
  const broadleaf = leafMaterial('oak', wind);
  const timber = new T.MeshStandardMaterial({
    name: 'garden-bark',
    vertexColors: true,
    roughness: 0.93,
    ...barkMaps(),
  });
  // Reuse the bark atlas at a finer scale for fibres under the broad plates.
  // Integer repeats keep the extra detail continuous across the trunk seam.
  timber.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       #ifdef USE_MAP
         vec3 fibre = texture2D(map, vMapUv * vec2(5., 3.) + vec2(.27, .61)).rgb;
         diffuseColor.rgb *= .71 + .56 * fibre;
       #endif`,
    );
  };
  const shoots = new T.MeshLambertMaterial({
    name: 'garden-shoots',
    vertexColors: true,
    color: '#bab2a4',
  });
  for (const side of [-1, 1]) {
    for (const across of [false, true]) {
      const trunks = new Growth(),
        green = new Growth(),
        oaks = new Growth();
      for (const far of [false, true]) {
        const radius = (far ? 16 : 12.56) + random();
        for (let s = -radius - 3; s < radius + 3; s += range(1.46, 2.94)) {
          const acrossWall = side * (radius + random());
          const base = new V(
            across ? s : acrossWall,
            -0.26,
            (across ? acrossWall + 2.45 * side : s) - 4.74,
          );
          const height = far ? range(7.8, 13.53) : range(5.18, 8.64);
          const spread = range(1.76, 2.72);
          const apex = offset(base, random() * tau, random() * 0.72, height);
          trunks.branch([base, apex], [height * 0.016, 0.012], 6, new T.Color('#51483e'));
          const color = far ? tint('#26494c', '#657f72') : tint('#183831', '#688742');
          // Rounded, spreading oaks interrupt the pointed cedar skyline.
          if (random() < (far ? 0.31 : 0.62)) {
            for (let i = 0; i < 11; i++) {
              const a = i * goldenAngle + s,
                t = i / 11;
              const origin = apex.clone().lerp(base, t * 0.47 + 0.11);
              const crown = offset(origin, a, spread * Math.sqrt(t) * 0.82, range(0.26, 0.92));
              trunks.branch([origin, crown], [0.058, 0.012], 4, new T.Color('#403a2d'));
              for (let j = 0; j < 6; j++) {
                const size = range(1.32, 2.31);
                oaks.spray(
                  crown,
                  a + j * goldenAngle,
                  range(-0.54, 1.28),
                  range(-1.48, 1.48),
                  size,
                  size * 0.81,
                  color.clone().multiplyScalar((1.52 - t * 0.91) * range(0.71, 1.33)),
                  0.48,
                );
              }
            }
            continue;
          }
          const branches = Math.floor(30 + 3.7 * height);
          for (let k = 0; k < branches; k++) {
            const a = k * goldenAngle + s,
              t = k / branches;
            const reach = spread * (0.16 + 1.08 * Math.sqrt(t)) * range(0.79, 1.19);
            const start = apex.clone().lerp(base, t * 0.76);
            green.spray(
              start,
              a,
              1.13 - 1.39 * Math.sqrt(t) + range(-0.26, 0.23),
              range(0.28, 1.59) * (k % 2 ? 1 : -1),
              reach * (0.7 + 0.19 * Math.sin(a)),
              reach,
              color.clone().multiplyScalar((1.61 - t * 0.98) * range(0.69, 1.36)),
              0.29,
            );
          }
        }
      }
      trunks.emit(garden, shoots, false);
      cedars(garden, green, false);
      broadleaf(garden, oaks, false);
    }
  }
  wood.emit(garden, timber);
  twigs.emit(garden, shoots, false);
  culms.emit(
    garden,
    new T.MeshLambertMaterial({
      name: 'garden-culms',
      vertexColors: true,
      map: bambooMap(),
    }),
  );
  leafMaterial('maple', wind)(garden, leaves);
  leafMaterial('bamboo', wind)(garden, bamboo);
  leafMaterial('azalea', wind)(garden, azaleas);
  leafMaterial('sedge', wind)(garden, sedges, false);
  shadows.emit(
    garden,
    new T.MeshBasicMaterial({
      name: 'garden-root-shade',
      map: groundShade(),
      transparent: true,
      depthWrite: false,
    }),
    false,
  );

  return {
    update(dt: number, reduced: boolean, wet = 0) {
      if (!reduced) wind.time.value += dt;
      if (wet !== wind.rain.value) {
        wind.rain.value = wet;
        timber.roughness = T.MathUtils.lerp(0.93, 0.49, wet);
        timber.color.setScalar(1 - wet * 0.28);
      }
    },
  };
}
