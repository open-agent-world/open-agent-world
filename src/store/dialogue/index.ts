import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_CHARACTER_ID } from '@/constants/characters';
import { remember } from '@/libs/dialogue/companion';
import { isPreview, temporaryStorage } from '@/libs/dialogue/preview';
import type { Sky, Stage } from '@/libs/environment/homePlan';
import type { AtmosphereMotion, Weather } from '@/libs/environment/windowEffects';
import { worldStorage } from '@/utils/storage';

export const DIALOGUE_STORAGE_KEY = 'dialogue';
export interface DialogueLine {
  at: number;
  id: string;
  placeholder?: boolean;
  role: 'assistant' | 'user';
  text: string;
}
export interface Journal {
  draft: string;
  lines: DialogueLine[];
  notes: string[];
  persona: string;
  remember: boolean;
  since: number;
  turns: number;
}
export const blankJournal: Journal = {
  since: 0,
  lines: [],
  persona: '',
  notes: [],
  turns: 0,
  draft: '',
  remember: true,
};
interface Preferences {
  lockMode: 'half' | 'full' | 'custom';
  lockDistance: number;
  atmosphereMotion: AtmosphereMotion;
  scene: Stage;
  sky: Sky;
  speed: number;
  voice: boolean;
  voiceURI: string;
  volume: number;
  wander: boolean;
  weather: Weather;
}
interface DialogueStore extends Preferences {
  append: (id: string, role: DialogueLine['role'], text: string, preserveDraft?: boolean) => void;
  configure: (patch: Partial<Preferences>) => void;
  finishHydration: (failed: boolean) => void;
  hydrated: boolean;
  journals: Record<string, Journal>;
  patch: (id: string, patch: Partial<Journal>) => void;
  storageIssue: boolean;
}
export const noteList = (existing: string[], note: string) =>
  [note, ...existing.filter((n) => n !== note)].slice(0, 16);

export function addLine(
  current: Journal,
  role: DialogueLine['role'],
  text: string,
  preserveDraft = false,
): Journal {
  const at = Date.now();
  const note = role === 'user' && current.remember ? remember(text) : undefined;
  const line: DialogueLine = { id: crypto.randomUUID(), at, role, text };
  return {
    ...current,
    since: current.since || at,
    turns: current.turns + (role === 'assistant' ? 1 : 0),
    lines: [...current.lines, line].slice(-300),
    notes: note && current.notes.length < 16 ? noteList(current.notes, note) : current.notes,
    draft: role === 'user' && !preserveDraft ? '' : current.draft,
  };
}

export const useDialogueStore = create<DialogueStore>()(
  persist(
    (set) => ({
      journals: {},
      scene: 'home',
      sky: 'sunset',
      voice: false,
      voiceURI: '',
      speed: 1,
      wander: false,
      lockMode: 'half',
      lockDistance: 25,
      weather: 'clear',
      atmosphereMotion: 'system',
      volume: 0.4,
      hydrated: false,
      storageIssue: false,
      finishHydration: (failed) => set({ hydrated: true, storageIssue: failed }),
      patch: (id, patch) =>
        set((state) => ({
          journals: {
            ...state.journals,
            [id]: { ...(state.journals[id] ?? blankJournal), ...patch },
          },
        })),
      configure: (patch) => set(patch),
      append: (id, role, text, preserveDraft) =>
        set((state) => ({
          journals: {
            ...state.journals,
            [id]: addLine(state.journals[id] ?? blankJournal, role, text, preserveDraft),
          },
        })),
    }),
    {
      name: DIALOGUE_STORAGE_KEY,
      version: 2,
      storage: createJSONStorage(() =>
        isPreview()
          ? temporaryStorage()
          : {
              ...worldStorage,
              async setItem(key: string, value: string) {
                try {
                  await worldStorage.setItem(key, value);
                } catch {
                  if (!useDialogueStore.getState().storageIssue)
                    useDialogueStore.setState({ storageIssue: true });
                }
              },
            },
      ),
      partialize: ({
        journals,
        scene,
        sky,
        weather,
        atmosphereMotion,
        lockMode,
        lockDistance,
        wander,
        voice,
        voiceURI,
        volume,
        speed,
      }) => ({
        journals,
        scene,
        sky,
        weather,
        atmosphereMotion,
        lockMode,
        lockDistance,
        wander,
        voice,
        voiceURI,
        volume,
        speed,
      }),
      migrate: (previous, version) => {
        if (version === 1) {
          const { fullBodyLock, ...saved } = previous as Omit<
            Preferences,
            'lockMode' | 'lockDistance'
          > & {
            fullBodyLock?: boolean;
            journals: Record<string, Journal>;
          };
          return {
            ...saved,
            lockMode: fullBodyLock ? ('full' as const) : ('half' as const),
            lockDistance: 25,
          };
        }
        const lines = (previous as { lines?: DialogueLine[] })?.lines ?? [];
        return {
          scene: 'home' as const,
          sky: 'sunset' as const,
          voice: false,
          voiceURI: '',
          speed: 1,
          wander: false,
          lockMode: 'half',
          lockDistance: 25,
          weather: 'clear',
          atmosphereMotion: 'system',
          volume: 0.4,
          journals: {
            [DEFAULT_CHARACTER_ID]: { ...blankJournal, lines, since: lines[0]?.at ?? 0 },
          },
        };
      },
      onRehydrateStorage: (initial) => (_state, error) => {
        queueMicrotask(() => initial.finishHydration(Boolean(error)));
      },
    },
  ),
);
export const useJournal = (id: string) => useDialogueStore((s) => s.journals[id] ?? blankJournal);
