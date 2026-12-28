import { useEffect, useRef, useState } from 'react';

export type Soundscape = 'rain' | 'bells' | 'silent';

export function useSoundscape(volume: number, muted = false) {
  const [sound, setSound] = useState<Soundscape>('silent');
  const gain = useRef<GainNode>();
  const close = useRef<() => void>();
  useEffect(() => () => close.current?.(), []);
  useEffect(() => {
    if (gain.current)
      gain.current.gain.setTargetAtTime(muted ? 0 : volume, gain.current.context.currentTime, 0.15);
  }, [volume, muted]);
  const play = (next: Soundscape) => {
    close.current?.();
    close.current = undefined;
    gain.current = undefined;
    setSound(next);
    if (next === 'silent') return;
    const ac = new AudioContext();
    void ac.resume();
    const master = ac.createGain();
    gain.current = master;
    master.connect(ac.destination);
    master.gain.value = 0;
    master.gain.linearRampToValueAtTime(muted ? 0 : volume, ac.currentTime + 0.8);
    let timer: number | undefined;
    if (next === 'rain') {
      const buffer = ac.createBuffer(2, ac.sampleRate * 9, ac.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel);
        let water = 0;
        for (let i = 0; i < data.length; i++) {
          const hiss = Math.random() - 0.5;
          water = 0.968 * water + 0.049 * hiss;
          data[i] = water + 0.052 * hiss;
        }
      }
      const source = ac.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(master);
      source.start();
    } else {
      const melody = [
        62, 69, 73, 76, 81, 78, 76, 69, 59, 66, 69, 74, 76, 73, 69, 66, 55, 62, 66, 71, 74, 71, 69,
        66, 57, 64, 69, 71, 73, 69, 64, 61,
      ];
      let beat = 0;
      const chime = () => {
        const note = melody[beat++ % melody.length];
        const t = ac.currentTime;
        for (const factor of [1, 2.004, 3.007]) {
          const osc = ac.createOscillator(),
            env = ac.createGain();
          osc.frequency.value = 440 * 2 ** ((note - 69) / 12) * factor;
          env.gain.setValueAtTime(0, t);
          env.gain.linearRampToValueAtTime(0.112 / (factor * factor), t + 0.045);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 3.65 / factor);
          osc.connect(env).connect(master);
          osc.start(t);
          osc.stop(t + 4);
        }
      };
      chime();
      timer = window.setInterval(chime, 605);
    }
    close.current = () => {
      window.clearInterval(timer);
      master.gain.setTargetAtTime(0, ac.currentTime, 0.08);
      setTimeout(() => void ac.close(), 380);
    };
  };
  return { sound, play };
}
