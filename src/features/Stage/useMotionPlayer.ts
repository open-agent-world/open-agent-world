import { useCallback, useEffect, useRef, useState } from 'react';

import { loadVRMAnimation } from '@/libs/VRMAnimation/loadVRMAnimation';
import { stopVoice } from '@/libs/dialogue/say';
import { toStageEmotion } from '@/libs/emoteController/stageExpression';
import { MotionFileType } from '@/libs/emoteController/type';
import type { MotionClipMeta } from '@/libs/motionLibrary';
import { createJump } from '@/libs/motionLibrary/jump';
import type { Viewer } from '@/libs/vrmViewer/viewer';

type Mode = 'once' | 'repeat' | 'sequence';
type Session = { clip: MotionClipMeta; queue: MotionClipMeta[]; loading: boolean };

export function useMotionPlayer(
  viewer: Viewer,
  characterId: string,
  notify: (text: string) => void,
) {
  const [mode, setMode] = useState<Mode>('once');
  const [speed, setSpeed] = useState(1);
  const [active, setActive] = useState<Session>();
  const current = useRef<Session>();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');

  const stop = useCallback(() => {
    if (!current.current) return;
    current.current = undefined;
    setActive(undefined);
    const controller = viewer.model?.emoteController;
    if (controller?.playingLibrary) {
      const idle = viewer.navigator?.sitting ? '/vrma/world-sit-idle.vrma' : '/vrma/idle.vrma';
      void controller.playMotionUrl(MotionFileType.VRMA, idle, true);
    }
  }, [viewer]);

  useEffect(() => stop, [stop, characterId]);
  const wide =
    active &&
    (active.clip.family === 'jump' ||
      active.clip.category === 'local' ||
      active.clip.category === 'locomotion');
  // Wait for a seated character to finish standing before borrowing the camera.
  const useWideShot = Boolean(wide && (!active?.loading || !viewer.navigator?.sitting));
  useEffect(() => {
    if (!useWideShot) return;
    viewer.frameLibraryMotion(true);
    return () => viewer.frameLibraryMotion(false);
  }, [viewer, useWideShot]);

  async function play(clip: MotionClipMeta, queue: MotionClipMeta[]) {
    const model = viewer.model,
      nav = viewer.navigator;
    const controller = model?.emoteController,
      vrm = model?.vrm;
    if (!vrm || !controller || !model) return notify('请等待人物加载完成');
    if (viewer.dancing) viewer.resetToIdle();
    stopVoice();
    nav?.interrupt();
    const run = { clip, queue, loading: true };
    current.current = run;
    setActive({ ...run });
    const valid = () => current.current === run && viewer.model?.vrm === vrm && !viewer.dancing;
    const revision = controller.motionRevision;
    try {
      const animation =
        clip.category === 'combo'
          ? await createJump(vrm, clip.id === 'combo-run-jump')
          : await loadVRMAnimation(clip.file, vrm);
      if (!valid() || controller.motionRevision !== revision) return;
      if (!animation?.tracks.length) throw new Error('当前角色无法播放这个动作');
      if (nav) {
        if (
          clip.category === 'seated' &&
          nav.environment?.seats?.some((seat) => seat.id === 'sofa') &&
          !nav.sitting
        ) {
          if (nav.movementLocked) throw new Error('请先解锁移动，方便她去沙发坐下');
          if (!(await nav.sitAtSeatId('sofa'))) return;
        } else if (nav.sitting && clip.category !== 'seated') {
          if (!(await nav.standUp())) return;
        }
      }
      if (!valid()) return;
      const index = queue.indexOf(clip);
      const emotion = toStageEmotion(
        clip.id.replace(/^(extra\/|rb-|world-sit-)/, '').split('-')[0],
      );
      if (emotion) controller.expression.set(emotion, Math.min(animation.duration / speed, 4));
      const fastMotion = clip.category === 'local' || clip.family === 'jump';
      controller.playLibraryClip(animation, clip.file, mode === 'repeat', {
        speed,
        freeHeight: fastMotion,
        onEnd(finished) {
          if (fastMotion && !viewer.dancing) model.setDancePhysics(false);
          if (current.current !== run) return;
          if (finished && mode === 'sequence' && queue[index + 1] && valid()) {
            // Let the mixer complete its finished event before requesting another action.
            queueMicrotask(() => {
              if (valid()) void play(queue[index + 1], queue);
            });
          } else {
            current.current = undefined;
            setActive(undefined);
          }
        },
      });
      if (fastMotion) model.setDancePhysics(true, clip.family === 'jump');
      run.loading = false;
      setActive({ ...run });
      viewer.wake(1600);
    } catch (err) {
      if (valid())
        notify(
          err instanceof Error && /[\u4e00-\u9fa5]/.test(err.message)
            ? err.message
            : '动作加载失败，请检查文件后重试',
        );
    } finally {
      if (current.current === run && run.loading) stop();
    }
  }
  const next = () => {
    if (!active) return;
    const { clip, queue } = active;
    void play(queue[(queue.indexOf(clip) + 1) % queue.length], queue);
  };
  return {
    active,
    play,
    next,
    stop,
    mode,
    setMode,
    speed,
    setSpeed,
    query,
    setQuery,
    category,
    setCategory,
  };
}

export type MotionPlayer = ReturnType<typeof useMotionPlayer>;
