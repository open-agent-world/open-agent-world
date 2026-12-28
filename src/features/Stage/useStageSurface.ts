import { type RefObject, useEffect, useRef } from 'react';

import { getViewportFrame, pointerSession } from './interaction';

/** Size the stage and the top-layer dialogs to the same unobscured rectangle. */
export function useStageSurface(root: RefObject<HTMLElement>) {
  const pointers = useRef(pointerSession()).current;
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const viewport = window.visualViewport;
    let frame = 0;
    function measure() {
      if (!node) return;
      const view = getViewportFrame(window.innerHeight, viewport);
      node.style.setProperty('--visible-height', view.height + 'px');
      node.style.setProperty('--visible-top', view.top + 'px');
      node.style.setProperty(
        '--covered-bottom',
        Math.max(0, window.innerHeight - view.height - view.top) + 'px',
      );
      node.dataset.compact = String(view.compact);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    }
    measure();
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    const up = (event: PointerEvent) => pointers.up(event.pointerId);
    const cancel = (event: PointerEvent) => pointers.cancel(event.pointerId);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
    };
  }, [pointers, root]);
  return pointers;
}
