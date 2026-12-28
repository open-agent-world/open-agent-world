import * as T from 'three';

type Brush = CanvasRenderingContext2D;

function canPaint() {
  return (
    typeof document !== 'undefined' &&
    typeof CanvasRenderingContext2D !== 'undefined' &&
    (typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent))
  );
}

// Keep the texture seed independent of placement, even without a canvas.
function paint(name: string, draw: (c: Brush, random: () => number) => void, size = 512) {
  if (!canPaint()) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) return null;
  let seed = 182;
  draw(c, () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296);
  const texture = new T.CanvasTexture(canvas);
  texture.name = 'garden-' + name;
  texture.anisotropy = 2;
  return texture;
}

function grey(v: number) {
  const n = Math.round(v);
  return 'rgb(' + n + ',' + n + ',' + n + ')';
}

// Pigment and a two-axis tilt are packed into one sampler for close foliage.
function pigment(value: number, angle: number, tilt: number) {
  return (
    'rgb(' +
    Math.round(value) +
    ',' +
    Math.round(128 + tilt * Math.cos(angle)) +
    ',' +
    Math.round(128 + tilt * Math.sin(angle)) +
    ')'
  );
}

function stroke(
  c: Brush,
  x: number,
  y: number,
  u: number,
  v: number,
  width: number,
  value: number,
  packed = true,
) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.strokeStyle = packed ? pigment(value, 0, 0) : grey(value);
  c.lineWidth = width;
  c.stroke();
}

// The seven, deeply divided lobes meet at the petiole. Each margin has
// teeth pointing to the apex, with a pale midrib that catches the light.
function palmate(c: Brush, radius: number, value: number, direction: number, tilt: number) {
  for (let j = -3; j <= 3; j++) {
    c.save();
    c.rotate(j * 0.67);
    const r = radius * (1 - j * j * 0.062);
    c.beginPath();
    c.moveTo(0, -r);
    for (const side of [-1, 1]) {
      for (let k = 1; k <= 6; k++) {
        const t = (side < 0 ? 7 - k : k) / 8;
        const w = side * r * (0.208 - 0.105 * t) * Math.sin(Math.PI * t);
        c.lineTo(w * (side < 0 ? 1.2 : 0.82), -(t + 0.04 * side) * r);
        c.lineTo(w * (side < 0 ? 0.82 : 1.2), -(t - 0.04 * side) * r);
      }
      c.lineTo(0, side < 0 ? r * 0.04 : -r);
    }
    const facet = direction + j * 0.67;
    const g = c.createLinearGradient(-r * 0.17, 0, r * 0.17, 0);
    g.addColorStop(0, pigment(value * 0.82, facet + 1.37, tilt));
    g.addColorStop(0.44, pigment(value * 0.93, facet + 0.71, tilt * 0.75));
    g.addColorStop(0.52, pigment(value * 1.1, facet - 0.49, tilt * 0.63));
    g.addColorStop(1, pigment(value, facet - 1.34, tilt));
    c.fillStyle = g;
    c.fill();
    c.globalAlpha = 0.55;
    for (let k = 2; k < 6; k++) {
      const t = k / 8;
      const w = r * (0.18 - 0.11 * t) * Math.sin(Math.PI * t);
      for (const side of [-1, 1]) {
        stroke(c, 0, -r * (t - 0.15), side * w, -r * t, 0.55, value + 47);
      }
    }
    c.globalAlpha = 0.8;
    stroke(c, 0, 0, 0, -r * 0.84, 0.92, value + 46);
    c.restore();
  }
}

type Plant = 'maple' | 'azalea' | 'bamboo' | 'cedar' | 'oak' | 'sedge';

function leafSpray(c: Brush, rand: () => number, plant: Plant) {
  let px = 256,
    py = 512;
  for (let i = 0; i < 9; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = 255 - i * 1.5 + 14 * Math.sin(0.74 * i),
      y = 447 - i * 37 + rand() * 14;
    stroke(c, px, py, x, y, 5 - i * 0.28, 66);
    px = x;
    py = y;
    const w = side * (151 + rand() * 38 - Math.max(i - 4, 0) * 21),
      h = 48 + rand() * 42;
    const count = plant === 'azalea' ? 8 : 4;
    let u = x,
      v = y;
    for (let k = 1; k <= count; k++) {
      const t = (k - rand() * 0.66) / count,
        offset = k % 2 === 0 ? -1 : 1;
      const a = x + w * t,
        b = y - t * h - 16 * Math.sin(Math.PI * t) - rand() * 8;
      stroke(c, u, v, a, b, 2.6, 86);
      u = a;
      v = b;
      c.save();
      c.translate(u, v);
      const direction = side * (1.05 + offset * (0.35 + rand() * 1.12));
      c.rotate(direction);
      const value = 129 + rand() * 113,
        tilt = 37 + rand() * 53;
      if (plant === 'maple') {
        stroke(c, 0, 0, 0, -15, 1.5, 125);
        c.translate(0, -14);
        c.scale(1, 0.63 + rand() * 0.45);
        const radius = Math.min(37 + rand() * 28, Math.min(u, 512 - u) - 14, v - 13);
        palmate(c, radius, value, direction, tilt);
      } else {
        const long = plant === 'bamboo';
        const length = Math.min(
          long ? 84 + rand() * 56 : 41 + rand() * 32,
          252 - Math.abs(u - 256),
          v - 3,
          510 - v,
        );
        const width = length * (long ? 0.15 : 0.38);
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(width, -length * 0.24, width, -length * 0.73, 4, -length);
        c.bezierCurveTo(-width, -length * 0.8, -width, -length * 0.32, 0, 0);
        const g = c.createLinearGradient(-width, 0, width, 0);
        g.addColorStop(0.19, pigment(value * 0.66, direction + 0.79, tilt));
        g.addColorStop(0.49, pigment(value * 0.87, direction + 0.56, tilt));
        g.addColorStop(0.51, pigment(value * 1.12, direction - 0.39, tilt));
        g.addColorStop(0.8, pigment(value * 0.93, direction - 0.83, tilt));
        c.fillStyle = g;
        c.fill();
        stroke(c, 0, 0, 3, -length * 0.83, 1.6, value + 36);
      }
      c.restore();
    }
  }
}

export function foliageMap(plant: Plant) {
  const resolution = plant === 'maple' ? 1024 : 512;
  return paint(
    plant,
    (c, rand) => {
      c.scale(resolution / 512, resolution / 512);
      if (plant === 'sedge') {
        for (let i = 0; i < 46; i++) {
          const d = rand() * 2 - 1,
            x = 256 + d * 50,
            h = (0.5 + rand() * 0.47) * (1 - d * d * 0.6);
          const y = 512 * (1 - h);
          c.beginPath();
          c.moveTo(x, 512);
          c.quadraticCurveTo(x + d * 54, y - 65, 256 + d * 245, y);
          c.quadraticCurveTo(x + d * 56 + 15, y - 52, x + 8, 512);
          c.fillStyle = pigment(114 + rand() * 135, 7 * d, 64);
          c.fill();
        }
      } else if (plant === 'oak') {
        for (let i = 0; i < 51; i++) {
          const a = i * 2.4,
            r = Math.sqrt(rand());
          const y = 233 + 176 * r * Math.cos(a),
            x = 256 + 194 * r * Math.sin(a);
          stroke(c, 256, 512, x, y, 2.2, 55);
          const tint = 98 + rand() * 101;
          for (let j = 0; j < 51; j++) {
            const t = Math.sqrt(rand()),
              b = j * 2.4;
            const u = x + Math.cos(b) * t * 44,
              v = y + Math.sin(b) * t * 52;
            c.fillStyle = grey(tint + (y - v) * 1.54 + (rand() - 0.5) * 103);
            c.beginPath();
            c.ellipse(u, v, 4 + rand() * 9, 2.6 + rand() * 4, a + rand() * 2, 0, Math.PI * 2);
            c.fill();
          }
        }
      } else if (plant === 'cedar') {
        // Viewed edge-on, each bough has a drooping lower fringe and a
        // broken row of upright shoots. Keep large gaps between the tips.
        let x = 256,
          y = 512;
        for (let i = 0; i < 33; i++) {
          const v = 491 - i * 14;
          const u = 255 - i * 2.3 + 53 * Math.sin((Math.PI * i) / 32) + rand() * 9;
          stroke(c, x, y, u, v, 8 - i * 0.21, 64);
          x = u;
          y = v;
          for (const side of [-1, 1]) {
            const w = side * Math.min(168, v * 0.87) * (0.27 + 0.67 * rand());
            const h = Math.min(v - 20, 12 + rand() * 86);
            const tint = (side < 0 ? 112 : 57) + rand() * 77;
            stroke(c, x, y, x + w, y - h, 3.5, 82);
            for (let j = 0; j < 11; j++) {
              const p = (j + rand() * 0.65) / 11,
                a = x + p * w,
                b = y - p * h;
              const width = side * (9 + rand() * 34),
                rise = rand() * 36 - 11;
              stroke(c, a, b, a + width, b - rise, 3.9, tint + p * 34);
              for (let k = 0; k < 7; k++) {
                const r = a + (width * k) / 7,
                  s = b - (rise * k) / 7;
                stroke(c, r, s, r + side * 9, s + (rand() - 0.63) * 24, 2.2, tint + rand() * 74);
              }
            }
          }
        }
      } else leafSpray(c, rand, plant);
    },
    resolution,
  );
}

export function bambooMap() {
  const texture = paint('culm', (c, rand) => {
    c.fillStyle = grey(219);
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3200; i++) {
      const x = rand() * 512,
        y = rand() * 600 - 88;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, y + 72 * rand());
      c.lineWidth = 1.1;
      c.strokeStyle = grey(158 + rand() * 94);
      c.stroke();
    }
    for (const [y, w, v] of [
      [249, 14, 104],
      [259, 8, 250],
      [267, 6, 152],
    ]) {
      stroke(c, 0, y, 512, y, w, v, false);
    }
  });
  if (texture) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

// A periodic relief field gives the colour and the tangent-space normals the
// same crevices, flaking plates and small patches of pale grey-green lichen.
export function barkMaps() {
  if (!canPaint()) return {};
  const size = 512,
    mask = size - 1;
  const field = () => new Float32Array(size * size);
  let seed = 219;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1;
  function noise(cols: number, rows: number) {
    const grid = Float32Array.from({ length: cols * rows }, random);
    const out = field();
    for (let y = 0; y < size; y++) {
      const v = (y * rows) / size,
        a = Math.floor(v);
      const b = ((a + 1) % rows) * cols,
        t = (v - a) ** 2 * (3 - 2 * (v - a));
      for (let x = 0; x < size; x++) {
        const u = (x * cols) / size,
          i = Math.floor(u),
          j = (i + 1) % cols;
        const p = (1 - t) * grid[a * cols + i] + t * grid[b + i];
        const q = (1 - t) * grid[a * cols + j] + t * grid[b + j];
        const s = u - i;
        out[y * size + x] = p + (q - p) * s * s * (3 - 2 * s);
      }
    }
    return out;
  }
  const large = noise(7, 5),
    knots = noise(19, 21),
    scales = noise(49, 13);
  const grooves = noise(126, 29),
    flakes = noise(134, 112);
  const height = field();
  const albedo = new Uint8ClampedArray(size * size * 4);
  const normals = new Uint8ClampedArray(albedo.length);
  const index = (x: number, y: number) => (y & mask) * size + (x & mask);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = index(x, y);
      const speck = random();
      const u = x + 8 * large[p] + 3.4 * knots[p] + 1.4 * flakes[p];
      const i = index(Math.floor(u), y),
        j = index(Math.ceil(u), y);
      const plate = scales[i] + (scales[j] - scales[i]) * (u - Math.floor(u));
      const edge = Math.abs(plate + 0.11 * grooves[i] + 0.036 * speck);
      const crack = 1 - T.MathUtils.smoothstep(edge, 0.015, 0.17);
      const lip = 1 - T.MathUtils.smoothstep(Math.abs(edge - 0.2), 0.02, 0.11);
      const relief =
        plate * 0.28 + grooves[i] * 0.26 + flakes[p] * 0.19 - crack * 0.49 + lip * 0.13;
      const lichen = T.MathUtils.smoothstep(knots[p] + flakes[p] * 0.44 + speck * 0.25, 0.61, 0.83);
      height[p] = relief + speck * 0.088 + lichen * 0.18;
      const grain = 141 + 36 * large[p] + 13 * knots[p] + 143 * height[p] + 22 * speck;
      albedo[4 * p] = grain - lichen * 11 + 11 * plate;
      albedo[4 * p + 1] = grain + lichen * 54;
      albedo[4 * p + 2] = grain - 13 * plate + lichen * 31;
      albedo[4 * p + 3] = 255;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = index(x, y) * 4;
      normals[p] = 128 + (height[index(x - 1, y)] - height[index(x + 1, y)]) * 94;
      normals[p + 1] = 128 + (height[index(x, y - 1)] - height[index(x, y + 1)]) * 94;
      normals[p + 2] = normals[p + 3] = 255;
    }
  }
  function texture(name: string, pixels: Uint8ClampedArray<ArrayBuffer>) {
    const map = new T.DataTexture(new Uint8Array(pixels.buffer), size, size);
    map.name = 'garden-bark-' + name;
    map.anisotropy = 4;
    map.generateMipmaps = true;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.needsUpdate = true;
    return map;
  }
  return { map: texture('colour', albedo), normalMap: texture('relief', normals) };
}

export function groundShade() {
  return paint(
    'root-shade',
    (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#100c08ca');
      g.addColorStop(0.64, '#100c0855');
      g.addColorStop(1, '#100c0800');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    },
    64,
  );
}
