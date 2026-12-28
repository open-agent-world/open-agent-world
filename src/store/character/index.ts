import { PersistOptions, createJSONStorage, devtools, persist } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';
import { createWithEqualityFn } from 'zustand/traditional';

import { DEFAULT_CHARACTER_ID, defaultCharacter, getCharacterById } from '@/constants/characters';
import { isPreview, temporaryStorage } from '@/libs/dialogue/preview';
import {
  listLocalVrms,
  partnerName,
  removeLocalVrm,
  saveLocalVrm,
} from '@/libs/vrmViewer/localVrm';
import type { Character, GenderEnum } from '@/types/character';
import { worldStorage } from '@/utils/storage';

export const CHARACTER_STORAGE_KEY = 'character';

export interface CharacterStore {
  addLocalCharacter: (character: Character) => void;
  /** 当前上台的人物 id */
  currentCharacterId: string;
  /** 触摸交互开关 */
  interactive: boolean;
  libraryError: boolean;
  libraryReady: boolean;
  localCharacters: Character[];
  /**
   * 移动锁
   *
   * 打开后她不再因为「点地面/点椅子/自己闲逛」而换位置或换姿势——
   * 摆好一个画面想仔细看的时候用。触摸反应（点身体）不受影响，
   * 那是「看她被碰到怎么反应」，不是「把她挪走」。
   */
  moveLocked: boolean;
  removeLocalCharacter: (id: string) => Promise<void>;
  resetCharacter: () => void;
  restoreLibrary: () => Promise<void>;
  setCurrentCharacterId: (id: string) => void;
  toggleInteractive: () => void;
  toggleMoveLock: () => void;
  updateLocalCharacter: (id: string, name: string, gender: GenderEnum) => Promise<void>;
}

const persistOptions: PersistOptions<CharacterStore> = {
  name: CHARACTER_STORAGE_KEY,
  storage: createJSONStorage(() => (isPreview() ? temporaryStorage() : worldStorage)),
  onRehydrateStorage: (initial) => () => {
    queueMicrotask(() => void initial.restoreLibrary());
  },
  // 只持久化身份、交互开关和移动锁，其余都是派生值
  partialize: (state) =>
    ({
      currentCharacterId: state.currentCharacterId,
      interactive: state.interactive,
      moveLocked: state.moveLocked,
    }) as CharacterStore,
};

export const useCharacterStore = createWithEqualityFn<CharacterStore>()(
  persist(
    devtools<CharacterStore>(
      (set, get) => ({
        localCharacters: [],
        libraryReady: false,
        libraryError: false,
        restoreLibrary: async () => {
          try {
            const localCharacters = await listLocalVrms();
            set({ localCharacters, libraryReady: true, libraryError: false });
          } catch {
            set({ libraryReady: true, libraryError: true });
          }
        },
        addLocalCharacter: (character) =>
          set((state) => ({
            localCharacters: [
              character,
              ...state.localCharacters.filter((item) => item.id !== character.id),
            ],
            currentCharacterId: character.id,
            libraryError: false,
          })),
        updateLocalCharacter: async (id, nickname, gender) => {
          const character = get().localCharacters.find((item) => item.id === id);
          const name = partnerName(nickname);
          if (!character || !name) throw new Error('请填写伙伴名字');
          const edited = { ...character, name, gender };
          await saveLocalVrm(edited);
          set((state) => ({
            localCharacters: state.localCharacters.map((item) => (item.id === id ? edited : item)),
          }));
        },
        removeLocalCharacter: async (id) => {
          await removeLocalVrm(id);
          set((state) => ({
            localCharacters: state.localCharacters.filter((item) => item.id !== id),
            currentCharacterId:
              state.currentCharacterId === id ? DEFAULT_CHARACTER_ID : state.currentCharacterId,
          }));
        },
        currentCharacterId: DEFAULT_CHARACTER_ID,
        interactive: true,
        moveLocked: false,
        setCurrentCharacterId: (id) => {
          if (!getCharacterById(id) && !get().localCharacters.some((c) => c.id === id)) return;
          set({ currentCharacterId: id });
        },
        toggleInteractive: () => {
          set((state) => ({ interactive: !state.interactive }));
        },
        toggleMoveLock: () => {
          set((state) => ({ moveLocked: !state.moveLocked }));
        },
        resetCharacter: () => {
          set({ currentCharacterId: DEFAULT_CHARACTER_ID, interactive: true, moveLocked: false });
        },
      }),
      { name: 'character' },
    ),
    persistOptions,
  ),
  shallow,
);

/**
 * 取当前人物对象
 *
 * 持久化里可能存着已经不存在的 id（比如人物库改了），这里统一兜底到默认人物。
 */
export const getCurrentCharacter = (state: CharacterStore): Character =>
  getCharacterById(state.currentCharacterId) ||
  state.localCharacters.find((item) => item.id === state.currentCharacterId) ||
  defaultCharacter;

export const characterSelectors = {
  currentCharacter: (s: CharacterStore) => getCurrentCharacter(s),
  currentCharacterId: (s: CharacterStore) => getCurrentCharacter(s).id,
  interactive: (s: CharacterStore) => s.interactive,
  moveLocked: (s: CharacterStore) => s.moveLocked,
};
