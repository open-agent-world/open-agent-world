export interface AlbumShot {
  characterId: string;
  createdAt: number;
  hour?: number;
  id: string;
  location: string;
  name: string;
  sky: string;
  source: 'manual' | 'partner';
  weather?: string;
}

export class AlbumError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// A 3840 x 3840 RGBA capture can take over 56 MiB before PNG compression.
export const maxPngBytes = 64 * 1024 * 1024;
export const maxThumbBytes = 1024 * 1024;
