import { t } from 'i18next';
import { createJSONStorage, persist } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';
import { createWithEqualityFn } from 'zustand/traditional';

import {
  DEFAULT_TOUCH_ACTION_CONFIG_FEMALE,
  DEFAULT_TOUCH_ACTION_CONFIG_MALE,
} from '@/constants/touch';
import { isPreview, temporaryStorage } from '@/libs/dialogue/preview';
import { GenderEnum } from '@/types/character';
import type { TouchAction, TouchActionConfig, TouchAreaEnum } from '@/types/touch';
import { worldStorage } from '@/utils/storage';

import { touchReducer } from './reducer';

export type TouchConfig = Record<GenderEnum, TouchActionConfig>;
export const defaultTouch: TouchConfig = {
  [GenderEnum.FEMALE]: DEFAULT_TOUCH_ACTION_CONFIG_FEMALE,
  [GenderEnum.MALE]: DEFAULT_TOUCH_ACTION_CONFIG_MALE,
};

interface TouchState {
  touch: TouchConfig;
  createTouchAction(gender: GenderEnum, area: TouchAreaEnum, action: TouchAction): void;
  updateTouchAction(
    gender: GenderEnum,
    area: TouchAreaEnum,
    index: number,
    action: TouchAction,
  ): void;
  removeTouchAction(gender: GenderEnum, area: TouchAreaEnum, index: number): void;
}

export const useTouchStore = createWithEqualityFn<TouchState>()(
  persist(
    (set) => {
      const dispatch = (payload: Parameters<typeof touchReducer>[1]) =>
        set(({ touch }) => ({ touch: touchReducer(touch, payload) }));
      return {
        touch: defaultTouch,
        createTouchAction: (gender, touchArea, action) =>
          dispatch({ type: 'CREATE_TOUCH_ACTION', payload: { gender, touchArea, action } }),
        updateTouchAction: (gender, touchArea, index, action) =>
          dispatch({ type: 'UPDATE_TOUCH_ACTION', payload: { gender, touchArea, index, action } }),
        removeTouchAction: (gender, touchArea, index) =>
          dispatch({ type: 'DELETE_TOUCH_ACTION', payload: { gender, touchArea, index } }),
      };
    },
    {
      name: 'touch',
      storage: createJSONStorage(() => (isPreview() ? temporaryStorage() : worldStorage)),
    },
  ),
  shallow,
);

export function touchActions(state: TouchState, gender: GenderEnum, area: TouchAreaEnum) {
  return (state.touch[gender]?.[area] ?? []).map((item) => ({
    ...item,
    text: item.text.startsWith('touch.') ? t(item.text, { ns: 'role' }) : item.text,
  }));
}
