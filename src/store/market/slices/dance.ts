import { isEqual } from 'lodash-es';
import { StateCreator } from 'zustand/vanilla';

import { getDanceIndex } from '@/services/dance';
import { MarketStore } from '@/store/market';
import { Dance } from '@/types/dance';

export interface DanceStore {
  activateDance: (identifier: string) => void;
  currentDanceId: string;
  danceList: Dance[];
  danceLoading: boolean;
  deactivateDance: () => void;
  fetchDanceIndex: () => void;
}

export const createDanceStore: StateCreator<
  MarketStore,
  [['zustand/devtools', never]],
  [],
  DanceStore
> = (set, get) => {
  return {
    activateDance: (identifier) => {
      set({ currentDanceId: identifier });
    },

    currentDanceId: '',

    danceList: [],
    danceLoading: false,
    deactivateDance: () => {
      set({ currentDanceId: undefined });
    },
    fetchDanceIndex: async () => {
      set({ danceLoading: true });
      try {
        const { dances = [] } = await getDanceIndex();
        const { danceList } = get();
        if (!isEqual(danceList, dances)) set({ danceList: dances });
      } catch {
        set({ danceList: [] });
      } finally {
        set({ danceLoading: false });
      }
    },
  };
};
