import { StateCreator } from 'zustand';
import { PersistOptions, createJSONStorage, devtools, persist } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';
import { createWithEqualityFn } from 'zustand/traditional';

import { isPreview, temporaryStorage } from '@/libs/dialogue/preview';
import { Dance } from '@/types/dance';
import { worldStorage } from '@/utils/storage';

import { initialState } from './initialState';
import { DanceListStore, createDanceStore } from './slices/dancelist';

export type DanceStore = DanceListStore & {
  /**
   * 清除音乐配置
   */
  clearDanceStorage: () => Promise<void>;
  currentIdentifier: string;
  currentPlayId: string;
  danceList: Dance[];
  danceLoading: boolean;
};

export const DANCE_STORAGE_KEY = 'dance';

const createStore: StateCreator<DanceStore, [['zustand/devtools', never]]> = (set, get, store) => ({
  ...initialState,
  ...createDanceStore(set, get, store),
  clearDanceStorage: async () => {
    await worldStorage.removeItem(DANCE_STORAGE_KEY);
    set({ ...initialState });
  },
});

const persistOptions: PersistOptions<DanceStore> = {
  name: DANCE_STORAGE_KEY, // name of the item in the storage (must be unique)
  storage: createJSONStorage(() => (isPreview() ? temporaryStorage() : worldStorage)),
  version: 0,
};

export const useDanceStore = createWithEqualityFn<DanceStore>()(
  persist(
    devtools(createStore, {
      name: 'World/Dance',
    }),
    persistOptions,
  ),
  shallow,
);

export { danceListSelectors } from './selectors/dancelist';
