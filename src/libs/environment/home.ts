import type { VRMHumanoid } from '@pixiv/three-vrm';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import type { FurniturePose } from '../emoteController/furniturePose';
import { buildCourtyard } from './courtyard';
import { buildFoliage } from './foliage';
import { homeLighting } from './homeLighting';
import { Sky, cupRest, cushion, desk, lamp, rugCenter, sofa, stool, studyOffset } from './homePlan';
import { homeScreens } from './homeScreens';
import { desktopWallpaper, falloff, printArt, seeded, skyline } from './homeTextures';
import { buildHouse } from './house';
import { type DoorId, rise } from './housePlan';
import { blanket, cord, leafBlade, turned, upholstery } from './loungeGeometry';
import { buildPond } from './pond';
import { indirectLighting } from './villaIndirect';
import { villaMaterials } from './villaMaterials';
import { type AtmosphereMotion, type Weather, cupSteam } from './windowEffects';

type V = [number, number, number];
const UP = new T.Vector3(0, 1, 0);

/** All lengths are in metres, Y is vertical, the floor under the character is the origin.
 */
export function buildHome(sky: Sky, light?: T.DirectionalLight) {
  const root = new T.Group();
  root.name = 'starlit-home';
  const { piece, queue: pieces, flush, textures } = villaMaterials();
  let extension = false;
  const rand = seeded();
  const lighting = homeLighting(sky, root, light);
  const wood = '#825b3f',
    dark = '#412d24',
    gold = '#b39358',
    linen = '#eee4d1',
    rose = '#7a876d';
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    r = 0,
    rot: V = [0, 0, 0],
    lit = false,
  ) {
    piece(
      r ? new RoundedBoxGeometry(w, h, d, extension ? 1 : 2, r) : new T.BoxGeometry(w, h, d),
      color,
      [x, y, z],
      rot,
      lit,
    );
  }
  function orb(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    tilt = 0,
    lit = false,
  ) {
    piece(
      new T.SphereGeometry(1, extension ? 10 : 16, extension ? 8 : 12).scale(w, h, d),
      color,
      [x, y, z],
      [0, 0, tilt],
      lit,
    );
  }
  function cyl(
    x: number,
    y: number,
    z: number,
    top: number,
    base: number,
    h: number,
    color: string,
    lit = false,
  ) {
    piece(
      new T.CylinderGeometry(top, base, h, extension ? 16 : 32),
      color,
      [x, y, z],
      [0, 0, 0],
      lit,
    );
  }
  function rod(a: V, b: V, r: number, color: string) {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b);
    const g = new T.CylinderGeometry(r, r, p.distanceTo(q), 8);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, q.clone().sub(p).normalize()));
    piece(g, color, p.lerp(q, 0.5).toArray() as V);
  }
  function picture(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    map: T.Texture | T.ShaderMaterial,
    yaw = 0,
    floor = false,
    circle = false,
  ) {
    const m = new T.Mesh(
      circle ? new T.CircleGeometry(w / 2, 96) : new T.PlaneGeometry(w, h),
      map instanceof T.ShaderMaterial ? map : new T.MeshBasicMaterial({ map }),
    );
    m.position.set(x, y, z);
    m.rotation.set(floor ? -Math.PI / 2 : 0, yaw, 0);
    if (map === lighting.windowView) m.raycast = () => {};
    root.add(m);
    return m;
  }
  const soft = falloff();
  function shade(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    opacity = 0.6,
    vertical = false,
  ) {
    const m = picture(x, y, z, w, h, soft, 0, !vertical);
    Object.assign(m.material, { transparent: true, opacity, depthWrite: false });
    if (m.material instanceof T.MeshBasicMaterial) m.material.color.set('#21150f');
    m.renderOrder = 1;
    m.raycast = () => {};
    return m;
  }
  const { glowMaps } = lighting;
  function glow(x: number, y: number, z: number, size: number, power = 0.6) {
    let m = glowMaps.get(power);
    if (!m) {
      m = new T.SpriteMaterial({
        map: soft,
        blending: T.AdditiveBlending,
        opacity: power,
        color: '#ffac5c',
        depthWrite: false,
      });
      glowMaps.set(power, m);
    }
    const sprite = new T.Sprite(m);
    sprite.scale.setScalar(size);
    sprite.position.set(x, y, z);
    sprite.renderOrder = 3;
    sprite.raycast = () => {};
    root.add(sprite);
  }
  let animatedRain = false;
  let selected: Weather = 'clear',
    motion: AtmosphereMotion = 'system';
  function setWeather(value: Weather, preference: AtmosphereMotion = motion) {
    motion = preference;
    selected = value;
    lighting.setWeather(value);
  }
  const [rx, rz] = rugCenter;
  box(rx, 0, rz, 3.22, 0.009, 2.43, '#384e48');
  for (const side of [-1, 1]) {
    box(rx + side * 0.793, 0.002, rz, 1.56, 0.01, 2.34, '#b5a17d');
    for (const i of [-1, 1])
      box(rx + side * 0.793, 0.007, rz + i * 1.16, 1.56, 0.001, 0.006, linen);
  }
  shade(-1.18, 0.008, -1.39, 3.26, 1.71, 0.86);
  for (const x of [-2, -0.36]) for (const z of [-1.71, -1.07]) shade(x, 0.005, z, 0.38, 0.33, 0.89);
  shade(-2.42, 0.008, -1.48, 0.86, 0.73, 0.86);
  // Low upholstered sofa with curved piping and soft scatter cushions
  const { x: s, z: b, width: w } = sofa;
  for (const dx of [-0.82, 0.82])
    for (const dz of [-0.32, 0.32]) cyl(s + dx, 0.1, b + dz, 0.05, 0.04, 0.2, wood);
  box(s, 0.245, b, w, 0.235, 0.88, '#876047', 0.078);
  box(s, 0.595, b - 0.32, w, 0.77, 0.28, '#bca383', 0.125, [-0.12, 0, 0]);
  for (const side of [-1, 1]) {
    box(s + side * 0.888, 0.455, b, 0.23, 0.485, 0.916, '#d9c9ae', 0.11);
    function pad(kind: 'seat' | 'back' | 'scatter', center: V, rotation: V, tone: string) {
      const { geometry, welt, buttons } = upholstery(kind, side);
      piece(geometry, tone, center, rotation);
      piece(welt, kind === 'scatter' ? '#d9c9ae' : '#caba9e', center, rotation);
      for (const [x, y, z] of buttons) {
        const button = new T.SphereGeometry(1, 14, 8).scale(0.018, 0.018, 0.008);
        button.translate(x, y, z + 0.005);
        piece(button, kind === 'scatter' ? tone : '#caba9e', center, rotation);
      }
    }
    pad('seat', [s + side * 0.433, sofa.height - 0.072, b + 0.067], [-Math.PI / 2, 0, 0], linen);
    pad('back', [s + side * 0.417, 0.675, b - 0.205], [-0.14, 0, 0], '#e3d7c4');
    pad(
      'scatter',
      [s + side * 0.59, 0.65, b + 0.029],
      [-0.22, side * -0.29, side * -0.185],
      side === 1 ? '#626d56' : '#a4885b',
    );
  }
  function plant(x: number, y: number, z: number, scale: number) {
    shade(x, y + 0.003, z, 0.62 * scale, 0.56 * scale, 0.93);
    const vessel = turned(
      [
        [85, 0],
        [92, 4],
        [92, 14],
        [98, 19],
        [107, 44],
        [124, 140],
        [137, 208],
        [142, 222],
        [141, 235],
        [134, 239],
        [129, 234],
        [128, 210],
      ],
      extension ? 18 : 32,
    );
    piece(vessel.scale(scale, scale, scale), '#a4a99f', [x, y, z]);
    cyl(x, y + 0.216 * scale, z, 0.131 * scale, 0.13 * scale, 0.008 * scale, '#453426');
    // Perlite, bark and grit sit partly below the soil. Keep this deterministic
    // without consuming any of the random stream used for the plant silhouettes.
    for (let i = 0; i < 43; i++) {
      const a = i * 2.399963 + x;
      const d = (0.012 + 0.105 * Math.sqrt(i / 43)) * scale;
      const r = (0.0055 + 0.003 * Math.sin(37 * i + z)) * scale;
      const grit = new T.IcosahedronGeometry(r, 0).scale(1.35, 0.65, 0.88);
      piece(
        grit,
        ['#453426', '#635042', '#312a26', '#524c43', '#453426', '#9c9586'][i % 6],
        [x + d * Math.sin(a), y + 0.22 * scale, z + d * Math.cos(a)],
        [0.13, a, 0.22],
      );
    }
    for (const [h, r] of [
      [0.055, 0.109],
      [0.061, 0.11],
      [0.202, 0.136],
    ]) {
      piece(
        new T.TorusGeometry(r * scale, 0.0022 * scale, 4, extension ? 18 : 32),
        '#757e76',
        [x, y + h * scale, z],
        [Math.PI / 2, 0, 0],
      );
    }
    for (let i = 0; i < 13; i++) {
      const h = 0.151 + rand() * 0.303;
      const reach = 0.1 + rand() * 0.091 - 0.17 * (h - 0.15);
      const { sheet, stem, vein } = leafBlade(i, reach, h, scale);
      const rotation: V = [0, i * 2.4 + x + z, 0];
      piece(stem, '#42624c', [x, y, z], rotation);
      piece(sheet, ['#466248', '#617d4d', '#84975b', '#344e37'][i % 4], [x, y, z], rotation);
      piece(vein, '#84975b', [x, y, z], rotation);
    }
  }
  plant(-2.77, 0, -0.91, 1.33);
  const { cloth, point } = blanket();
  const arm: V = [s - 0.888, 0, b];
  piece(cloth, rose, arm);
  for (const t of [0.925, 0.944, 0.991]) {
    const hem = Array.from({ length: 45 }, (_, k) => point(k / 44 - 0.5, t));
    piece(cord(hem, 0.0019), '#c3b798', arm);
  }
  for (let i = 0; i < 39; i++) {
    const [x, y, z] = point(i / 39 - 0.49, 1);
    const drift = 0.009 * Math.sin(i * 2);
    piece(
      cord(
        [
          [x, y, z],
          [x + drift * 0.4, y - 0.014, z + 0.003],
          [x + drift, y - 0.036 + drift, z + 0.005],
        ],
        0.0026,
        false,
        4,
      ),
      rose,
      arm,
    );
  }
  // Pinch pleats gather the flax panels away from the door and autumn view.
  for (const side of [-1, 1]) {
    const linenPanel = new T.PlaneGeometry(1, 1, 76, 27);
    const { position, uv } = linenPanel.attributes;
    const light = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        t = uv.getY(i);
      const pull = Math.exp(-((t - 0.37) ** 2) * 23);
      const phase =
        14 * Math.PI * u +
        0.48 * Math.sin(u * 13 + side * 3 + t * 5) * (1 - t) +
        0.35 * Math.sin(9 * t + u * 3) * pull;
      const fold = Math.sin(phase) + 0.17 * Math.sin(phase * 2 + t * 2);
      const x = side * (3.293 - u * (0.57 + 0.16 * t - 0.31 * pull) + 0.01 * pull * fold);
      const y = 0.027 + t * 2.75 + 0.012 * fold * (1 - t) - 0.013 * Math.sin(phase / 2) ** 2 * t;
      const z =
        -1.872 +
        0.073 * fold * (1 - 0.6 * pull) +
        0.025 * Math.sin(t * 8 + u * 3) * (1 - pull) +
        0.01 * Math.cos(u * 58 + t * 4);
      position.setXYZ(i, x, y, z);
      uv.setXY(i, 1.98 * u, 2.76 * t);
      light[i] = 0.83 + 0.16 * fold - 0.18 * pull;
    }
    linenPanel.setAttribute('occlusion', new T.BufferAttribute(light, 1));
    linenPanel.userData.metricUV = true;
    linenPanel.computeVertexNormals();
    piece(linenPanel, '#dac7aa', [0, 0, 0]);
    for (let i = 0; i <= 7; i++) {
      piece(
        new T.TorusGeometry(0.038, 0.004, 5, 16),
        gold,
        [side * (3.29 - 0.104 * i), 2.799, -1.87],
        [0, Math.PI / 2, 0],
      );
    }
    for (const dy of [-0.014, 0, 0.014]) {
      piece(
        cord(
          Array.from({ length: 26 }, (_, j) => {
            const a = (Math.PI * j) / 13;
            return [
              0.183 * Math.sin(a),
              dy - 0.03 * Math.cos(a) + 0.022 * Math.sin(a),
              0.061 * Math.cos(a),
            ] as V;
          }),
          0.009,
          true,
        ),
        '#876047',
        [side * 3.132, 1.056, -1.87],
      );
    }
    piece(
      cord(
        [
          [side * 3.087, 1.035, -1.81],
          [side * 3.069, 0.997, -1.79],
          [side * 3.072, 0.95, -1.787],
        ],
        0.006,
      ),
      gold,
      [0, 0, 0],
    );
    piece(
      turned(
        [
          [32, 0],
          [31, 17],
          [12, 112],
          [15, 119],
          [13, 126],
          [6, 130],
        ],
        18,
      ),
      '#a4885b',
      [side * 3.072, 0.823, -1.787],
    );
    cyl(side * 3.072, 0.938, -1.787, 0.016, 0.016, 0.01, gold);
  }
  rod([-3.325, 2.807, -1.87], [3.325, 2.807, -1.87], 0.019, dark);
  // Brass reading lamp
  const { x: l, y: ly, z: lz } = lamp;
  cyl(l, 0.045, lz, 0.177, 0.201, 0.075, wood);
  cyl(l, 0.75, lz, 0.018, 0.024, 1.41, gold);
  orb(l, 1.195, lz, 0.06, 0.09, 0.06, gold);
  cyl(l, ly, lz, 0.161, 0.266, 0.334, '#ffda92', true);
  for (let i = 0; i < 42; i++) {
    const a = (i * Math.PI) / 21,
      dx = Math.sin(a),
      dz = Math.cos(a);
    rod(
      [l + dx * 0.161, ly + 0.167, lz + dz * 0.161],
      [l + dx * 0.266, ly - 0.167, lz + dz * 0.266],
      0.0034,
      '#f6a04e',
    );
  }
  cyl(l, ly - 0.166, lz, 0.272, 0.272, 0.018, '#fff4bd', true);
  cyl(l, ly + 0.168, lz, 0.165, 0.165, 0.018, '#ffeab4', true);
  glow(l, ly, lz + 0.25, 1.43, 0.43);
  glow(l, ly - 0.18, lz + 0.226, 0.63, 0.59);
  const screens = homeScreens();
  const steam = cupSteam();
  let game!: T.Mesh;
  const station = zone('study-computer', () => {
    const { x: cx, z: cz, width: dw, depth: dd, height: top } = desk;
    const front = cz + dd / 2;
    const ivory = '#ffe3c5',
      shell = '#efb6a3',
      walnut = '#713d37',
      ink = '#251e30';
    shade(cx, 0.006, cz, 1.97, 1.24, 0.94);
    box(cx, top - 0.035, cz, dw, 0.07, dd, '#b66c4d', 0.018);
    box(cx, top - 0.028, front, 0.007 + dw, 0.009, 0.006, '#eab278');
    box(cx, 0.62, cz - 0.26, 1.2, 0.17, 0.042, wood, 0.009);
    for (const z of [cz - 0.26, cz + 0.255]) {
      rod([0.682, 0.02, z], [0.7, 0.695, z], 0.035, walnut);
      cyl(0.682, 0.033, z, 0.037, 0.036, 0.047, gold);
    }
    box(0.693, 0.215, cz, 0.041, 0.052, 0.54, wood, 0.006);
    box(1.656, 0.366, cz, 0.37, 0.64, 0.573, walnut, 0.022);
    box(1.656, 0.047, cz, 0.306, 0.094, 0.51, dark, 0.01);
    for (let i = 0; i < 3; i++) {
      const y = 0.173 + 0.202 * i;
      box(1.656, y, front - 0.037, 0.346, 0.189, 0.042, '#b77256', 0.013);
      box(1.656, y, front - 0.014, 0.308, 0.153, 0.008, '#c68161', 0.006);
      for (const x of [1.606, 1.706]) rod([x, y, front - 0.01], [x, y, front + 0.014], 0.005, gold);
      rod([1.598, y, front + 0.014], [1.714, y, front + 0.014], 0.007, '#ffbf70');
    }
    // Pulled-out stool with brass foot ring.
    shade(stool.x, 0.008, stool.z, 0.66, 0.62, 0.75);
    for (const dx of [-0.116, 0.116])
      for (const dz of [-0.104, 0.104]) {
        rod(
          [stool.x + dx * 1.28, 0.01, stool.z + dz * 1.28],
          [stool.x + dx, stool.y - 0.092, stool.z + dz],
          0.022,
          wood,
        );
      }
    piece(
      new T.TorusGeometry(0.186, 0.009, 6, 32),
      gold,
      [stool.x, 0.16, stool.z],
      [Math.PI / 2, 0, 0],
    );
    piece(
      turned([
        [0, -127],
        [174, -127],
        [193, -112],
        [196, -94],
        [193, -86],
        [0, -86],
      ]),
      wood,
      [stool.x, stool.y, stool.z],
    );
    piece(
      turned([
        [0, -94],
        [176, -94],
        [197, -86],
        [207, -67],
        [209, -49],
        [202, -26],
        [183, -12],
        [143, -4],
        [83, -1],
        [0, 0],
      ]),
      '#a4885b',
      [stool.x, stool.y, stool.z],
    );
    piece(
      new T.TorusGeometry(0.209, 0.003, 5, 40),
      '#caba9e',
      [stool.x, stool.y - 0.054, stool.z],
      [Math.PI / 2, 0, 0],
    );

    // All-in-one computer with a recessed glass display and a cast metal stand.
    const mx = 1.057;
    game = picture(mx, 1.114, -1.071, 0.617, 0.347, screens.texture);
    game.visible = false;
    shade(mx, top + 0.003, -1.106, 0.48, 0.25, 0.82);
    box(mx, 0.764, -1.091, 0.265, 0.021, 0.154, shell, 0.009);
    box(mx, 0.884, -1.128, 0.112, 0.236, 0.038, ivory, 0.01);
    box(mx, 1.099, -1.116, 0.654, 0.405, 0.048, shell, 0.02);
    box(mx, 1.099, -1.09, 0.648, 0.401, 0.018, ivory, 0.009);
    box(mx, 1.114, -1.079, 0.634, 0.367, 0.009, ink, 0.004);
    picture(mx, 1.114, -1.073, 0.617, 0.347, desktopWallpaper()).name = 'desktop-display';
    orb(mx, 1.293, -1.072, 0.0035, 0.0035, 0.002, '#657389');
    orb(mx, 0.917, -1.079, 0.009, 0.009, 0.002, gold);
    box(mx + 0.274, 0.916, -1.079, 0.016, 0.004, 0.004, '#99ffe1', 0, [0, 0, 0], true);
    // Desk pad, offset keys, space bar, and a two-tone mouse.
    box(1.07, 0.756, -0.773, 0.703, 0.008, 0.276, '#754451', 0.004);
    box(1.07, 0.761, -0.773, 0.687, 0.003, 0.259, '#b96f73');
    box(1.007, 0.775, -0.766, 0.424, 0.025, 0.148, ivory, 0.009);
    box(1.007, 0.788, -0.766, 0.41, 0.004, 0.134, dark);
    for (let row = 0; row < 5; row++) {
      const z = -0.819 + 0.0265 * row;
      for (let key = 0; key < 15; key++) {
        if (row === 4 && key > 3 && key < 10) continue;
        const accent = key === 14 || key === 0 || row === 4;
        box(
          0.815 + key * 0.0273 + (row === 4 && key === 3 ? 0.0819 : 0),
          0.794,
          z,
          row === 4 && key === 3 ? 0.187 : 0.024,
          0.011,
          0.022,
          accent ? '#faafa4' : ivory,
        );
      }
    }
    orb(1.317, 0.784, -0.765, 0.038, 0.025, 0.056, ivory);
    box(1.317, 0.808, -0.78, 0.007, 0.005, 0.019, rose);
    // Compact stereo speakers with inset drivers.
    for (const x of [0.67, 1.45]) {
      box(x, 0.846, -1.062, 0.108, 0.19, 0.108, walnut, 0.011);
      box(x, 0.846, -1.006, 0.1, 0.181, 0.008, ink, 0.004);
      for (const [y, r] of [
        [0.821, 0.037],
        [0.902, 0.018],
      ]) {
        piece(new T.TorusGeometry(r, 0.003, 6, 20), gold, [x, y, -0.999]);
        orb(x, y, -1, r * 0.87, r * 0.87, 0.009, '#443044');
        orb(x, y, -0.992, r * 0.36, r * 0.36, 0.006, shell);
      }
    }
    plant(1.783, top, -1.089, 0.408);
    shade(1.544, 0.755, -0.774, 0.225, 0.208);
    cyl(1.544, 0.761, -0.774, 0.086, 0.086, 0.012, wood);
    cyl(1.544, 0.82, -0.774, 0.055, 0.047, 0.106, '#fff2d5');
    cyl(1.544, 0.874, -0.774, 0.048, 0.048, 0.002, dark);
    cyl(1.544, 0.853, -0.774, 0.054, 0.054, 0.006, gold);
    piece(new T.TorusGeometry(0.034, 0.008, 8, 20), linen, [1.597, 0.822, -0.774]);
    steam.position.set(1.544, 0.996, -0.774);
    root.add(steam);
  });
  station.position.set(studyOffset.x, rise, studyOffset.z);
  const covers = ['#60798b', '#b8645c', '#d49762', '#f6cea4', '#b04b55', '#718c7a', '#975572'];
  function bunny(x: number, y: number, z: number, size: number) {
    const puff = (
      dx: number,
      dy: number,
      dz: number,
      w: number,
      h: number,
      d: number,
      color: string,
      tilt = 0,
    ) =>
      orb(x + dx * size, y + dy * size, z + dz * size, w * size, h * size, d * size, color, tilt);
    puff(0, 0.105, 0, 0.105, 0.119, 0.09, linen);
    const head = new T.SphereGeometry(1, extension ? 12 : 26, extension ? 10 : 18);
    const points = head.attributes.position;
    const contact = new Float32Array(points.count);
    for (let i = 0; i < points.count; i++) {
      const h = points.getY(i);
      points.setXYZ(i, points.getX(i) * 0.14 * (1 - 0.13 * h), h * 0.118, points.getZ(i) * 0.123);
      contact[i] = 1 - 0.38 * Math.max(0, -h) ** 2;
    }
    head.setAttribute('occlusion', new T.BufferAttribute(contact, 1));
    head.computeVertexNormals();
    piece(head.scale(size, size, size), '#f5f0e2', [x, y + 0.222 * size, z]);
    for (const sign of [-1, 1]) {
      const tilt = sign < 0 ? 0.32 : -0.13;
      puff(0.063 * sign, 0.36, 0, 0.04, 0.104, 0.04, linen, tilt);
      puff(0.063 * sign, 0.36, 0.021, 0.026, 0.081, 0.022, '#e2a697', tilt);
      puff(0.042 * sign, 0.226, 0.116, 0.011, 0.015, 0.01, dark);
      puff(0.074 * sign, 0.202, 0.101, 0.017, 0.008, 0.006, '#e2a697');
      puff(0.067 * sign, 0.044, 0.065, 0.054, 0.044, 0.047, linen);
      puff(0.067 * sign, 0.043, 0.106, 0.025, 0.022, 0.008, '#dac7aa');
      const smile = cord(
        [
          [0, 0.205, 0.123],
          [0, 0.194, 0.121],
          [sign * 0.01, 0.19, 0.119],
          [sign * 0.017, 0.195, 0.119],
        ],
        0.0016,
      );
      piece(smile.scale(size, size, size), '#292e2c', [x, y, z]);
    }
    for (const side of [-1, 1]) {
      puff(side * 0.044, 0.231, 0.125, 0.0038, 0.004, 0.0035, '#fff4dc');
      puff(side * 0.107, 0.117, 0.054, 0.038, 0.062, 0.036, linen, side * 0.37);
      puff(side * 0.022, 0.13, 0.123, 0.024, 0.016, 0.011, '#d54f61', side * 0.32);
    }
    puff(0, 0.13, 0.136, 0.011, 0.011, 0.008, gold);
    puff(0, 0.206, 0.121, 0.01, 0.007, 0.007, dark);
    puff(0, 0.134, 0.041, 0.102, 0.026, 0.085, rose);
  }
  bunny(-1.72, 0.427, -1.13, 0.92);
  const doorwayPlants = [-2.72, 2.84].map((x) => ({
    x,
    group: zone('doorway-plant', () => plant(x, 0, 1.85, 1.59)),
  }));
  // Batch the two foreground zones separately so a reverse dolly never enters furniture.
  function zone(name: string, build: () => void) {
    const start = pieces.length,
      first = root.children.length;
    build();
    const group = new T.Group();
    group.name = name;
    flush(group, start);
    const extras = root.children.slice(first);
    if (extras.length) group.add(...extras);
    root.add(group);
    return group;
  }

  // A low tea setting just past the rug. Leave the centre line clear for full portraits.
  const tea = zone('tea-corner', () => {
    const x = -1.06,
      z = 2.55;
    shade(x, 0.004, z, 1.87, 1.39, 0.95);
    for (const dx of [-0.43, 0.43])
      for (const dz of [-0.195, 0.195]) {
        rod([x + dx, 0.338, z + dz], [x + dx * 1.12, 0.02, z + dz * 1.21], 0.038, wood);
        cyl(x + dx * 1.12, 0.024, z + dz * 1.21, 0.041, 0.041, 0.048, gold);
      }
    box(x, 0.323, z, 1.02, 0.066, 0.5, wood, 0.028);
    box(x, 0.384, z, 1.25, 0.076, 0.72, '#e5a56c', 0.038);
    // A stack of cloth-bound books with a ribbon bookmark.
    for (let i = 0; i < 3; i++) {
      const y = 0.443 + i * 0.039;
      box(x - 0.339 + i * 0.013, y, z, 0.25, 0.039, 0.313, covers[5 - i], 0.006);
      box(x - 0.344 + i * 0.013, y, z, 0.25, 0.028, 0.306, linen);
    }
    box(x - 0.38, 0.526, z - 0.168, 0.024, 0.004, 0.05, rose);
    // Recessed tea tray, with a raised lip and a narrow brass inlay.
    piece(
      turned(
        [
          [0, 0],
          [199, 0],
          [220, 4],
          [231, 16],
          [232, 25],
          [229, 28],
          [222, 26],
          [213, 15],
          [199, 12],
          [0, 12],
        ],
        48,
      ),
      wood,
      [x + 0.22, 0.422, z],
    );
    piece(
      new T.TorusGeometry(0.214, 0.0017, 5, 48),
      gold,
      [x + 0.22, 0.438, z],
      [Math.PI / 2, 0, 0],
    );
    const china = '#92c5b7';
    const pot: V = [x + 0.236, 0.434, z + 0.039];
    piece(
      turned(
        [
          [0, 0],
          [49, 0],
          [53, 3],
          [54, 11],
          [76, 22],
          [91, 44],
          [99, 75],
          [96, 102],
          [86, 123],
          [71, 138],
          [55, 145],
          [54, 151],
          [49, 154],
          [0, 154],
        ],
        40,
      ),
      china,
      pot,
    );
    piece(
      turned([
        [0, 152],
        [58, 152],
        [60, 156],
        [58, 159],
        [44, 166],
        [14, 170],
        [10, 175],
        [0, 175],
      ]),
      '#f3f1e7',
      pot,
    );
    piece(
      turned(
        [
          [7, 170],
          [10, 177],
          [17, 182],
          [18, 189],
          [13, 193],
          [0, 194],
        ],
        20,
      ),
      gold,
      pot,
    );
    const spout = turned(
      [
        [29, 0],
        [29, 14],
        [23, 38],
        [15, 77],
        [14, 97],
        [17, 109],
        [15, 111],
        [12, 108],
        [10, 98],
        [10, 72],
      ],
      20,
    );
    // The inner bore is visible when looking down into the pourer.
    piece(spout, china, [pot[0] + 0.081, pot[1] + 0.07, pot[2]], [0, 0, -0.79]);
    piece(
      new T.CircleGeometry(0.012, 18).rotateX(-Math.PI / 2).translate(0, 0.078, 0),
      '#335455',
      [pot[0] + 0.081, pot[1] + 0.07, pot[2]],
      [0, 0, -0.79],
    );
    const handle = Array.from({ length: 21 }, (_, j): V => {
      const a = (Math.PI * j) / 20;
      return [-0.075 - 0.075 * Math.sin(a), 0.086 + 0.051 * Math.cos(a), 0];
    });
    piece(cord(handle, 0.011, false, 8), china, pot);
    for (const dx of [0.152, 0.306]) teaBowl([x + dx, 0.434, z - 0.102]);
    for (const [px, pz, color] of [
      [-2.08, 2.58, rose],
      [cushion.x, cushion.z, '#6b9995'],
    ] as const) {
      shade(px, 0.004, pz, 1, 1, 0.86);
      const h = px === cushion.x ? cushion.y : 0.262;
      const bottom = -h * 1000;
      const pouf = turned(
        [
          [0, bottom],
          [269, bottom],
          [304, bottom + 7],
          [325, bottom + 25],
          [334, bottom + 60],
          [341, -155],
          [335, -122],
          [337, -98],
          [346, -92],
          [349, -74],
          [338, -48],
          [321, -31],
          [282, -12],
          [186, -2],
          [95, 0],
          [55, -6],
          [23, -21],
          [0, -23],
        ],
        48,
      );
      piece(pouf, color, [px, h, pz]);
      for (const [radius, height] of [
        [0.338, -0.101],
        [0.348, -0.073],
      ]) {
        piece(
          new T.TorusGeometry(radius, 0.0036, 5, 48),
          linen,
          [px, h + height, pz],
          [Math.PI / 2, 0, 0],
        );
      }
      orb(px, h - 0.015, pz, 0.026, 0.009, 0.026, '#caba9e');
    }
  });

  function teaBowl(origin: V) {
    piece(
      turned([
        [0, 0],
        [25, 0],
        [28, 2],
        [28, 7],
        [32, 11],
        [39, 25],
        [43, 47],
        [46, 68],
        [46, 70],
        [44, 71],
        [42, 69],
        [40, 48],
        [35, 26],
        [23, 13],
        [0, 13],
      ]),
      '#f3f1e7',
      origin,
    );
    piece(new T.TorusGeometry(0.045, 0.0013, 5, 32).translate(0, 0, -0.061), gold, origin, [
      Math.PI / 2,
      0,
      0,
    ]);
    piece(
      turned([
        [41, 62],
        [39, 61],
        [0, 61],
      ]),
      '#8d4424',
      origin,
    );
  }
  // One movable cup, in local coordinates, from saucer to lips and back.
  const cup = zone('porcelain-cup', () => {
    teaBowl([0, -0.0355, 0]);
    piece(new T.TorusGeometry(0.024, 0.005, 8, 24), '#f3f1e7', [0.052, 0, 0]);
  });
  const teaSteam = steam.clone();
  teaSteam.raycast = () => {};
  teaSteam.rotation.y = Math.PI / 2;
  tea.add(cup, teaSteam);
  cup.position.copy(cupRest);
  piece(
    turned([
      [0, 0],
      [46, 0],
      [65, 5],
      [74, 12],
      [73, 15],
      [69, 15],
      [60, 10],
      [42, 6],
      [0, 6],
    ]),
    '#f3f1e7',
    [cupRest.x, 0.422, cupRest.z],
  );
  let film: T.Mesh;
  const media = zone('listening-wall', () => {
    // Oak slats, a framed panoramic display and fluted console facing the sofa.
    const cx = 0.12;
    box(cx, 1.35, 4.91, 3.46, 2.7, 0.076, wood, 0.018);
    for (let i = -17; i <= 17; i++)
      box(cx + i * 0.096, 1.36, 4.852, 0.066, 2.62, 0.044, i % 3 ? '#cc8755' : '#df9c66');
    for (const y of [0.12, 2.67]) box(cx, y, 4.83, 3.5, 0.09, 0.123, wood, 0.012);
    box(cx, 1.526, 4.755, 2.06, 1.188, 0.128, dark, 0.035);
    box(cx, 1.526, 4.683, 2.012, 1.141, 0.033, '#291f32', 0.014);
    picture(cx, 1.526, 4.663, 1.965, 1.103, skyline('sunset'), Math.PI).name = 'panorama';
    film = picture(cx, 1.526, 4.659, 1.965, 1.103, screens.texture, Math.PI);
    film.visible = false;
    shade(cx, 0.004, 4.52, 4.1, 1.12, 0.95);
    for (const sign of [-1, 1]) {
      const x = cx + sign * 1.416;
      box(x, 1.566, 4.781, 0.134, 0.42, 0.108, wood, 0.018);
      rod([x, 1.426, 4.73], [x, 1.426, 4.518], 0.025, gold);
      cyl(x, 1.452, 4.518, 0.085, 0.055, 0.07, gold);
      orb(x, 1.591, 4.518, 0.102, 0.15, 0.102, '#ffeba3', 0, true);
      glow(x, 1.59, 4.38, 0.89, 0.64);
      for (const z of [4.33, 4.656]) cyl(x, 0.088, z, 0.051, 0.036, 0.176, wood);
    }
    box(cx, 0.362, 4.526, 3.16, 0.431, 0.515, dark, 0.026);
    box(cx, 0.59, 4.526, 3.247, 0.076, 0.579, '#dc9059', 0.023);
    box(cx, 0.166, 4.526, 3.2, 0.066, 0.554, wood, 0.012);
    box(cx, 0.367, 4.415, 1.158, 0.037, 0.346, wood);
    for (const sign of [-1, 1]) {
      const x = cx + sign * 1.075;
      box(x, 0.376, 4.249, 0.969, 0.347, 0.051, '#d9945f', 0.009);
      for (let i = -9; i <= 9; i++) box(x + 0.049 * i, 0.374, 4.214, 0.016, 0.32, 0.021, wood);
      box(x - sign * 0.34, 0.378, 4.186, 0.111, 0.023, 0.047, gold, 0.009);
    }
    for (let i = 0; i < 13; i++)
      box(cx - 0.49 + 0.047 * i, 0.271, 4.246, 0.042, 0.137, 0.176, covers[i % covers.length]);
    box(cx, 0.457, 4.24, 0.716, 0.115, 0.224, '#383045', 0.01);
    for (const dx of [-0.264, 0.264]) orb(cx + dx, 0.457, 4.12, 0.038, 0.038, 0.018, gold);
    box(cx, 0.457, 4.123, 0.21, 0.02, 0.012, '#91deb9', 0, [0, 0, 0], true);
    plant(1.321, 0.63, 4.516, 0.785);
    // Turntable and vinyl.
    box(-1.046, 0.679, 4.518, 0.537, 0.096, 0.398, wood, 0.021);
    cyl(-1.098, 0.735, 4.518, 0.176, 0.176, 0.018, '#31273a');
    cyl(-1.098, 0.746, 4.518, 0.057, 0.057, 0.005, rose);
    rod([-0.846, 0.759, 4.644], [-0.971, 0.759, 4.45], 0.009, linen);
    cyl(-0.846, 0.743, 4.644, 0.028, 0.028, 0.05, gold);
    plant(-2.393, 0, 4.229, 1.968);
    for (const y of [1.4, 2.139]) {
      box(-2.439, y, 4.885, 0.536, 0.676, 0.066, wood, 0.013);
      picture(-2.439, y, 4.845, 0.488, 0.626, printArt(y > 2), Math.PI);
    }
    shade(2.534, 0.003, 4.217, 1.6, 0.99, 0.75);
    box(2.534, 0.009, 4.217, 1.131, 0.025, 0.563, '#627c78', 0.012);
    for (const x of [2.05, 2.101, 2.967, 3.018]) box(x, 0.023, 4.217, 0.016, 0.003, 0.552, linen);
  });

  flush(root);
  const shadow = shade(0, 0.009, 0, 1.05, 0.553, 0.78);
  shadow.name = 'contact-shadow';
  const feet = (['leftFoot', 'rightFoot'] as const).map((name) => {
    const blob = shade(0, 0.011, 0, 0.36, 0.31, 0.76);
    blob.name = name + 'Shadow';
    return { name, blob };
  });
  const world = new T.Vector3();
  const points = new T.BufferGeometry();
  const specks = Array.from({ length: 65 }, () => [
    rand() * 5 - 2.5,
    0.22 + rand() * 2.27,
    -1.72 + rand() * 2.4,
  ]);
  points.setAttribute('position', new T.Float32BufferAttribute(specks.flat(), 3));
  const dust = new T.Points(
    points,
    new T.PointsMaterial({
      size: 0.026,
      map: soft,
      color: '#ffd48c',
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  dust.raycast = () => {};
  root.add(dust);
  extension = true;
  const house = buildHouse({
    piece,
    box,
    orb,
    rod,
    cyl,
    picture,
    plant,
    glow,
    shade,
    bunny,
    zone,
    view: lighting.windowView,
  });
  buildCourtyard(root, glow, textures);
  const wetFinish: Record<string, number> = {
    'courtyard-rock': 0.55,
    'courtyard-granite': 0.68,
    'courtyard-kawara': 0.57,
    'courtyard-cedar': 0.84,
  };
  const paving = new Map<T.MeshStandardMaterial, number>();
  root.traverse((node) => {
    if (
      node instanceof T.Mesh &&
      node.material instanceof T.MeshStandardMaterial &&
      node.material.name in wetFinish
    )
      paving.set(node.material, node.material.roughness);
  });
  const foliage = buildFoliage(root);
  const pond = buildPond(root, lighting.waterClock);
  const indirect = indirectLighting(root, lighting.blend);
  const subject = new T.Vector3();
  let altitude = 0;
  root.updateMatrixWorld(true);
  lighting.setSky(sky);
  return {
    root,
    fog: lighting.fog,
    lightReady: lighting.ready,
    get animatedRain() {
      return animatedRain;
    },
    exposure: lighting.exposure,
    evening: lighting.evening,
    dispose() {
      indirect.dispose();
      lighting.dispose();
      pond.dispose();
      house.dispose();
    },
    doorOpen: house.doorOpen,
    toggleDoor: house.toggleDoor,
    adjustForeground(camera: T.Vector3) {
      house.adjust(camera, subject, altitude);
      const climbing = altitude > 0 && altitude < rise;
      station.visible = !(climbing && subject.z < -0.4 && camera.z > -0.4);
      if (altitude >= rise / 2) {
        media.visible = tea.visible = true;
        for (const { group } of doorwayPlants) group.visible = true;
        return;
      }
      for (const { x, group } of doorwayPlants) {
        group.visible = !(subject.z < 1.85 && camera.z > 1.33 && Math.abs(subject.x - x) < 0.88);
      }
      media.visible = subject.z > 4.66 || camera.z < 3.89 || Math.abs(camera.x) > 2.7;
      tea.visible = camera.z < 2.04 || camera.y > 0.76 || camera.x > 0.08;
    },
    setWeather,
    setSky(value: Sky) {
      sky = value;
      lighting.setSky(value);
      setWeather(selected);
    },
    update(
      _t: number,
      position?: T.Vector3,
      sitting = false,
      dancer?: VRMHumanoid,
      delta = 0,
      pose?: FurniturePose,
      elevation = 0,
      passages?: ReadonlySet<DoorId>,
      onDoorsChange?: () => void,
    ) {
      lighting.advance(delta, elevation, !!dancer);
      const reduced = motion === 'system' ? !!lighting.reduced() : motion === 'off';
      animatedRain = selected === 'rain' && !reduced;
      if (position) subject.copy(position);
      if (elevation !== altitude) {
        altitude = elevation;
        root.position.y = -elevation;
      }
      house.update(position, elevation, passages, delta, reduced, onDoorsChange);
      game.visible = pose?.activity === 'computer';
      film.visible = pose?.activity === 'tv';
      screens.update(pose?.activity, pose?.elapsed ?? 0, reduced);
      cup.position.copy(pose?.cup ?? cupRest);
      cup.rotation.x = pose?.tilt ?? 0;
      teaSteam.position.copy(cup.position);
      const size = 0.58 * (1 - T.MathUtils.smoothstep(cup.position.y, 0.62, 0.86));
      teaSteam.visible = size > 0 && !reduced && pose?.activity === 'tea';
      teaSteam.scale.setScalar(size);
      teaSteam.position.y += 0.036 + 0.12 * size;
      pond.update(delta, reduced, selected, lighting.blend, light?.shadow.needsUpdate);
      const wet = selected === 'snow' ? 0 : lighting.wet();
      foliage.update(delta, reduced, wet);
      indirect.update(elevation, lighting.wet(), delta);
      for (const [surface, roughness] of paving) {
        surface.roughness = T.MathUtils.lerp(roughness, wetFinish[surface.name], wet);
        surface.color.setScalar(1 - 0.17 * wet);
      }
      dust.visible = !reduced && sky !== 'night';
      steam.visible = !reduced;
      if (!reduced) {
        steam.material.uniforms.time.value += delta;
        dust.position.y = Math.sin(steam.material.uniforms.time.value * 0.32) * 0.082;
        dust.rotation.y = steam.material.uniforms.time.value * 0.027;
        dust.updateMatrix();
      }
      shadow.visible = !!position && !sitting;
      const center = dancer?.getNormalizedBoneNode('hips')?.getWorldPosition(world) ?? position;
      if (center && shadow.visible) {
        shadow.position.set(center.x, elevation + 0.009, center.z);
        shadow.updateMatrix();
      }
      for (const { name, blob } of feet) {
        const ankle = dancer?.getNormalizedBoneNode(name)?.getWorldPosition(world);
        const contact = ankle ?? position;
        // At rest one soft contact under the pair is enough. In a dance each
        // foot leaves its own shadow as it lands and loses it as it rises.
        const weight = ankle ? 1 - T.MathUtils.smoothstep(ankle.y, 0.09, 0.29) : 1;
        blob.visible = shadow.visible && weight > 0 && (!!ankle || name === 'leftFoot');
        if (!blob.visible || !contact) continue;
        blob.position.set(contact.x, elevation + 0.011, contact.z);
        blob.material.opacity = 0.76 * weight;
        blob.scale.x = ankle ? 1 : 1.45;
        blob.updateMatrix();
      }
    },
  };
}
