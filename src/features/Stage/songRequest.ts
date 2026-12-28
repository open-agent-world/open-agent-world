import { createContext } from 'react';

type Sources = [string | undefined, string | undefined, (string | undefined)?];
export function songQueue(
  play: (title: string, src: string, audio: string, camera?: string) => void,
) {
  let current = 0;
  return {
    cancel: () => {
      current++;
    },
    async select(title: string, load: Promise<Sources>) {
      const request = ++current;
      try {
        const [src, audio, camera] = await load;
        if (request !== current) return;
        if (!src || !audio) throw new Error('无法载入这首舞曲');
        play(title, src, audio, camera);
      } catch (error) {
        if (request === current) throw error;
      }
    },
  };
}
export const StageSongs = createContext<ReturnType<typeof songQueue> | null>(null);
