import {
  Coffee,
  Footprints,
  LoaderCircle,
  Monitor,
  Music2,
  PersonStanding,
  SkipForward,
  Square,
  Tv,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { type HomeActivity, activities } from '@/libs/environment/homePlan';

export type Transition = 'preparing' | 'moving' | 'returning' | null;

interface Props {
  cancel: () => void;
  dance: string;
  furniture?: HomeActivity;
  skip: () => void;
  stop: () => void;
  transition: Transition;
}

export function ActivityBar({ dance, transition, skip, cancel, stop, furniture }: Props) {
  const requested = useRef(false);
  const [skipping, setSkipping] = useState(false);
  useEffect(() => {
    if (!transition || transition === 'returning') {
      requested.current = false;
      setSkipping(false);
    }
  }, [transition]);
  const Icon =
    transition === 'preparing'
      ? LoaderCircle
      : transition
        ? Footprints
        : furniture
          ? { computer: Monitor, tea: Coffee, tv: Tv }[furniture]
          : Music2;
  const label =
    transition === 'preparing'
      ? '准备中'
      : transition === 'moving'
        ? dance
          ? '正在就位'
          : '移动中'
        : transition === 'returning'
          ? '收势中'
          : furniture
            ? '正在' + activities[furniture]
            : dance;
  return (
    <div className="sh-activity sh-glass" data-phase={transition || 'performing'}>
      <Icon size={17} aria-hidden />
      <span role="status">{label}</span>
      {transition ? (
        <>
          <button
            type="button"
            className="sh-skip"
            disabled={skipping}
            onClick={() => {
              if (requested.current) return;
              requested.current = true;
              setSkipping(true);
              skip();
            }}
          >
            <SkipForward size={15} />
            {skipping ? '已跳过' : '跳过过渡'}
          </button>
          {transition !== 'returning' && (
            <button type="button" key="cancel" onClick={cancel}>
              取消
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          key="stop"
          className="sh-performance-stop"
          onClick={(event) => {
            if (event.detail < 2) stop();
          }}
        >
          {furniture ? (
            <>
              <PersonStanding size={15} />
              起身
            </>
          ) : (
            <>
              <Square size={12} fill="currentColor" />
              停止
            </>
          )}
        </button>
      )}
    </div>
  );
}
