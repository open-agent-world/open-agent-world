import * as THREE from 'three';

import type { Sky } from './homePlan';

export function seeded(seed = 71) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
type Paint = CanvasRenderingContext2D;
export function paint(w: number, h: number, draw: (ctx: Paint) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function halo(c: Paint, x: number, y: number, r: number, tint: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, tint);
  g.addColorStop(1, tint.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// A continuous, seeded panorama. A change of light never moves the skyline.
export function skyline(sky: Sky) {
  const night = sky === 'night',
    day = sky === 'sunny';
  const rand = seeded(824);
  return paint(1440, 1024, (c) => {
    const colors = night
      ? ['#101637', '#293976', '#6962a5', '#e89893']
      : day
        ? ['#609fd7', '#95dafa', '#ffe9c7', '#fee4b8']
        : ['#49438c', '#a874b5', '#f99895', '#ffca80'];
    const gradient = c.createLinearGradient(0, 0, 0, 800);
    colors.forEach((color, i) => gradient.addColorStop(i / 3, color));
    c.fillStyle = gradient;
    c.fillRect(0, 0, 1440, 1024);
    for (let i = 0; i < 390; i++) {
      const x = rand() * 1440,
        y = rand() * 600,
        r = rand() ** 4 * 2 + 0.55;
      if (day) continue;
      c.fillStyle = '#fffbdf';
      c.globalAlpha = (1 - y / 800) * (0.45 + rand() * 0.55);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      if (r > 2.2) {
        halo(c, x, y, 14, '#fff5efab');
        c.fillStyle = '#fff6ee';
        c.fillRect(x - 0.7, y - 7, 1.4, 14);
        c.fillRect(x - 5, y - 0.7, 10, 1.4);
      }
    }
    c.globalAlpha = 1;
    const sx = 690,
      sy = day ? 302 : night ? 305 : 563;
    halo(c, sx, sy, day ? 460 : night ? 240 : 580, night ? '#e1d7ff55' : '#fff5b6e0');
    halo(c, sx, sy, 110, '#fffbe389');
    c.fillStyle = day ? '#fffdfa' : '#fff7d7';
    c.beginPath();
    c.arc(sx, sy, night ? 45 : 59, 0, Math.PI * 2);
    c.fill();
    const cloud = seeded(133);
    for (let k = 0; k < 21; k++) {
      const x = cloud() * 1700 - 160,
        y = cloud() * 520 + 100;
      c.globalAlpha = (0.1 + cloud() * 0.28) * (night ? 0.4 : 1);
      c.fillStyle = day ? '#fffefa' : '#ffd4c0';
      c.beginPath();
      c.moveTo(x - 110, y);
      for (let i = 0; i < 9; i++) {
        const rise = cloud() * 40;
        c.quadraticCurveTo(x - 80 + i * 40, y - rise, x - 70 + i * 40, y - cloud() * 10);
      }
      c.quadraticCurveTo(x + 380, y + 10, x - 110, y);
      c.fill();
    }
    c.globalAlpha = 1;
    for (let k = 0; k < 4; k++) {
      c.fillStyle = (
        day
          ? ['#afbdd0', '#98acbb', '#7e98ac', '#687f95']
          : ['#9d759e', '#725f8f', '#504477', '#333259']
      )[k];
      if (night) c.fillStyle = ['#555789', '#404776', '#323969', '#1d254c'][k];
      c.beginPath();
      c.moveTo(0, 1024);
      for (let i = 0; i <= 150; i++)
        c.lineTo(
          i * 10,
          618 + k * 62 + Math.sin(i * 0.079 + k * 9) * 52 + Math.sin(i * 0.19) * 13 + cloud() * 18,
        );
      c.lineTo(1440, 1024);
      c.fill();
    }
    for (let row = 0; row < 3; row++) {
      const rng = seeded(30 + row);
      for (let x = -10; x < 1440;) {
        const w = 23 + rng() * 78,
          top = 830 + row * 96 - rng() ** 2 * 225;
        c.fillStyle = day
          ? ['#8a92aa', '#747c91', '#586681'][row]
          : ['#534777', '#3b345e', '#212445'][row];
        c.fillRect(x, top, w, 1024 - top);
        c.fillRect(x + w * 0.18, top - 10, w * 0.4, 12);
        if (rng() < 0.35) c.fillRect(x + w * 0.4, top - 57, 2, 57);
        for (let j = top + 14; j < 1024; j += 18)
          for (let i = x + 7; i < x + w - 7; i += 13) {
            if (rng() < 0.58) continue;
            c.fillStyle = day ? '#d4d7de' : rng() > 0.3 ? '#ffc786' : '#fff8d2';
            c.fillRect(i, j, 6, 8);
            if (!day) halo(c, i + 3, j + 4, 14, '#ff9f524d');
          }
        x += w + 3;
      }
    }
  });
}

/** Tiny desktop illustration drawn once, including the bar and dock. */
export function desktopWallpaper() {
  const random = seeded(435);
  return paint(768, 432, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 432);
    sky.addColorStop(0, '#292750');
    sky.addColorStop(0.38, '#745392');
    sky.addColorStop(0.71, '#ff9686');
    sky.addColorStop(1, '#ffd69f');
    c.fillStyle = sky;
    c.fillRect(0, 0, 768, 432);
    for (let i = 0; i < 115; i++) {
      c.fillStyle = i % 3 ? '#fff6da' : '#eed6ff';
      const d = 1 + random() * 2;
      c.fillRect(random() * 768, random() * 229, d, d);
    }
    halo(c, 495, 228, 154, '#ffb687aa');
    c.fillStyle = '#fff2c0';
    c.beginPath();
    c.arc(495, 228, 62, 0, Math.PI * 2);
    c.fill();
    for (const [i, color] of ['#aa6882', '#634777', '#393259', '#231f40'].entries()) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, 432);
      for (let x = 0; x <= 768; x += 6) {
        const y =
          233 +
          i * 40 +
          Math.sin(x * 0.009 + i) * 55 +
          Math.sin(x * 0.022 + i * 8) * 19 +
          random() * 7;
        c.lineTo(x, y);
        if (i >= 2 && random() > 0.45) {
          c.lineTo(x + 4, y - random() * 29);
          c.lineTo(x + 7, y + 2);
        }
      }
      c.lineTo(768, 432);
      c.fill();
    }
    c.fillStyle = '#201b37a8';
    c.fillRect(0, 0, 768, 20);
    c.fillStyle = '#ffefd4';
    c.fillRect(14, 7, 8, 7);
    for (let i = 0; i < 4; i++) c.fillRect(37 + i * 44, 8, 29, 4);
    for (let i = 0; i < 5; i++) c.fillRect(665 + i * 18, 6, 10, 8);
    c.fillStyle = '#ffead34d';
    c.fillRect(238, 386, 292, 39);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = ['#8fe6ef', '#f5a8ad', '#ffd597', '#beacf4'][i % 4];
      c.beginPath();
      c.arc(261 + i * 35, 405, 13, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffffbc';
      c.fillRect(256 + i * 35, 401, 10, 8);
    }
    for (let i = 0; i < 3; i++) {
      c.fillStyle = '#a4d4ed';
      c.fillRect(710, 46 + i * 59, 32, 22);
      c.fillRect(710, 42 + i * 59, 14, 5);
      c.fillStyle = '#ffecea';
      c.fillRect(712, 74 + i * 59, 28, 3);
    }
  });
}

export function oak() {
  return paint(1536, 1536, (c) => {
    const r = seeded();
    for (let y = 0; y < 1536; y += 64)
      for (let x = -Math.floor(r() * 430); x < 1536; x += 496) {
        c.fillStyle = ['#ad6751', '#bd7859', '#b87352', '#c78461', '#b36e59'][Math.floor(r() * 5)];
        c.fillRect(x, y, 496, 64);
        c.fillStyle = '#713e3e94';
        c.fillRect(x, y, 495, 2);
        c.fillRect(x, y, 1.8, 64);
        c.fillStyle = '#ffe2ad75';
        c.fillRect(x, y + 2, 495, 1);
        for (let l = 0; l < 38; l++) {
          const py = y + 3 + r() * 59;
          c.strokeStyle = l % 3 === 0 ? '#ffd6aa38' : '#67343327';
          c.beginPath();
          c.moveTo(x, py);
          c.bezierCurveTo(x + 120, py - 3, x + 290, py + r() * 7, x + 495, py);
          c.stroke();
        }
      }
    halo(c, 935, 1470, 640, '#ffbf7873');
  });
}

export function plaster(sky: Sky) {
  return paint(1536, 768, (c) => {
    const r = seeded();
    const g = c.createLinearGradient(0, 0, 0, 768);
    const colors =
      sky === 'sunny'
        ? ['#cc957d', '#ffe4c2', '#d59580']
        : sky === 'night'
          ? ['#49375a', '#946071', '#492e47']
          : ['#895368', '#d18980', '#864b51'];
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.45, colors[1]);
    g.addColorStop(1, colors[2]);
    c.fillStyle = g;
    c.fillRect(0, 0, 1536, 768);
    halo(c, 958, 456, 365, '#ffab54bd');
    halo(c, 958, 456, 202, '#ffd484cf');
    halo(c, 954, 530, 143, '#ffebad80');
    halo(c, 560, 344, 525, '#7463d374');
    for (let i = 0; i < 52000; i++) {
      c.fillStyle = i % 2 ? '#30182b0c' : '#ffe9c10c';
      c.fillRect(r() * 1536, r() * 768, 1.5, 1.5);
    }
    for (let i = 0; i < 18; i++) {
      c.fillStyle = '#5622351c';
      c.fillRect(i * 90, 600, 3, 168);
      c.fillStyle = '#ffdab930';
      c.fillRect(i * 90 + 3, 600, 2, 168);
    }
  });
}

export function rug() {
  return paint(768, 768, (c) => {
    const r = seeded();
    c.fillStyle = '#cb7668';
    c.fillRect(0, 0, 768, 768);
    for (const [rad, width] of [
      [379, 6],
      [370, 2],
      [342, 4],
      [334, 2],
      [306, 3],
      [290, 1],
      [112, 3],
      [103, 2],
    ]) {
      c.strokeStyle = '#ffdaa5';
      c.lineWidth = width;
      c.beginPath();
      c.arc(384, 384, rad, 0, Math.PI * 2);
      c.stroke();
    }
    c.translate(384, 384);
    for (let i = 0; i < 48; i++) {
      c.rotate(Math.PI / 24);
      c.fillStyle = '#ffddb4';
      c.beginPath();
      c.moveTo(-11, 321);
      c.lineTo(0, 312);
      c.lineTo(11, 321);
      c.lineTo(0, 330);
      c.fill();
      if (i % 2 === 0) {
        c.fillStyle = '#e5977c';
        c.beginPath();
        c.ellipse(0, 198, 17, 74, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    for (let i = 0; i < 66000; i++) {
      c.fillStyle = i % 2 ? '#46204022' : '#fff4db35';
      c.fillRect(r() * 768 - 384, r() * 768 - 384, 2, 1);
    }
  });
}
export function printArt(flower: boolean) {
  return paint(320, 412, (c) => {
    c.fillStyle = '#ffedcb';
    c.fillRect(0, 0, 320, 412);
    c.fillStyle = flower ? '#efb782' : '#69618b';
    c.fillRect(23, 23, 274, 366);
    c.fillStyle = '#ffe2aa';
    c.beginPath();
    c.arc(165, 140, 68, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 3; i++) {
      c.fillStyle = (
        flower ? ['#dc7a59', '#b34e47', '#7c4754'] : ['#c391a1', '#966187', '#374572']
      )[i];
      c.beginPath();
      c.moveTo(23, 235 + i * 60);
      c.bezierCurveTo(110, 130 + i * 120, 210, 360 - i * 70, 297, 192 + i * 74);
      c.lineTo(297, 389);
      c.lineTo(23, 389);
      c.fill();
    }
  });
}

export function falloff() {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [r, v] of [
      [0, 1],
      [0.23, 0.69],
      [0.56, 0.21],
      [1, 0],
    ])
      g.addColorStop(r, 'rgba(255,255,255,' + v + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}
