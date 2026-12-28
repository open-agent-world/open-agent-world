import type { HomeActivity } from './homePlan';
import { paint, seeded } from './homeTextures';

// Share one small canvas across the two displays. No uploads when nobody is watching.
export function homeScreens() {
  const texture = paint(512, 288, () => {});
  texture.generateMipmaps = false;
  const ctx = (texture.image as HTMLCanvasElement).getContext('2d')!;
  let last = '';
  function circle(x: number, y: number, r: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function sky(top: string, bottom: string) {
    const g = ctx.createLinearGradient(0, 0, 0, 217);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 288);
  }
  function film(t: number) {
    sky('#4780b9', '#ffcca0');
    circle(367, 107, 51, '#fff0bb');
    const rng = seeded(52);
    for (let i = 0; i < 8; i++) {
      const x = ((rng() * 654 + t * 5) % 654) - 71,
        y = 24 + rng() * 85;
      for (let j = -2; j <= 2; j++)
        circle(x + j * 16, y + Math.abs(j) * 3, 20 - Math.abs(j) * 5, '#fce4d9');
    }
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = ['#b493ac', '#887e9e', '#595f83'][k];
      ctx.beginPath();
      ctx.moveTo(0, 180);
      for (let x = 0; x <= 512; x += 4) {
        const u = x * 0.018 + k + t * 0.026;
        ctx.lineTo(x, 143 + k * 13 - 20 * Math.cos(u) - 6 * Math.sin(u * 3.2));
      }
      ctx.lineTo(512, 200);
      ctx.lineTo(0, 200);
      ctx.fill();
    }
    ctx.fillStyle = '#418ea1';
    ctx.fillRect(0, 178, 512, 110);
    for (let i = 0; i < 128; i++) {
      const x = rng() * 574 + Math.sin(t * 1.7 + i) * 12 - 32;
      ctx.fillStyle = Math.abs(x - 348) < 54 ? '#ffdb98' : '#91ced3';
      ctx.fillRect(x, 180 + rng() * 108, 7 + rng() * 29, 1 + rng() * 2);
    }
    ctx.save();
    ctx.translate(217 + 91 * Math.sin(t * 0.18), 215 + 4 * Math.sin(t * 1.67));
    ctx.rotate(Math.sin(t * 1.35) * 0.055);
    ctx.fillStyle = '#fff4df';
    ctx.fill(new Path2D('M -4 -9 L -4 -99 L -62 -9 Z M 2 -9 L 2 -75 L 41 -9 Z'));
    ctx.fillStyle = '#c84f47';
    ctx.fill(new Path2D('M -1 -99 L 27 -92 L -1 -85 Z M -68 -2 L 60 -2 L 42 14 L -50 14 Z'));
    ctx.restore();
  }
  function game(t: number) {
    sky('#16214a', '#6743a4');
    const rng = seeded(47);
    for (let i = 0; i < 93; i++)
      circle((rng() * 512 + 512 - ((t * 28) % 512)) % 512, rng() * 288, rng() * 1.9, '#ffebce');
    const step = Math.floor(t),
      phase = t - step;
    const lane = (i: number) => 136 + Math.sin(i * 1.6) * 72;
    const y = lane(step) + (lane(step + 1) - lane(step)) * Math.min(1, phase * 1.5);
    for (let i = 1; i < 5; i++) {
      ctx.save();
      ctx.translate(106 + (i - phase) * 139, lane(step + i));
      ctx.rotate(t * 2);
      ctx.fillStyle = '#ffde66';
      ctx.fill(
        new Path2D(
          'M 0 -17 L 5 -5 L 17 -4 L 8 5 L 10 16 L 0 10 L -10 16 L -8 5 L -17 -4 L -5 -5 Z',
        ),
      );
      ctx.restore();
    }
    ctx.save();
    ctx.translate(91, y);
    circle(-30, 0, 11 + Math.sin(t * 23) * 4, '#ffaf65');
    ctx.fillStyle = '#ff8a96';
    ctx.fill(new Path2D('M -29 -26 L 6 -7 L 6 7 L -29 26 Z'));
    ctx.fillStyle = '#fff5de';
    ctx.fill(new Path2D('M -24 -12 Q 14 -19 39 0 Q 14 19 -24 12 Z'));
    circle(6, 0, 9, '#76d7ff');
    ctx.restore();
    ctx.fillStyle = '#fff0bd';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('STAR  ' + String(step).padStart(4, '0'), 20, 34);
    for (let i = 0; i < 3; i++) circle(426 + 26 * i, 24, 8, '#ff9cb5');
  }
  return {
    texture,
    update(id: HomeActivity | undefined, elapsed: number, reduced: boolean) {
      if (id !== 'computer' && id !== 'tv') return;
      const frame = reduced ? 0 : Math.floor(elapsed * 15);
      const key = id + frame;
      if (key === last) return;
      last = key;
      if (id === 'computer') game(frame / 15);
      else film(frame / 15);
      texture.needsUpdate = true;
    },
  };
}
