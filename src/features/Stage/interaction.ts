export function getViewportFrame(
  height: number,
  visual?: Pick<VisualViewport, 'height' | 'offsetTop'> | null,
) {
  const visible = Math.min(height, Math.round(visual?.height || height));
  return {
    height: visible,
    top: Math.max(0, Math.min(height - visible, Math.round(visual?.offsetTop || 0))),
    compact: height - visible > 125,
  };
}

export function mergeSuggestion(draft: string, topic: string) {
  const text = draft ? draft + ' ' + topic : topic;
  return text.length <= 1200 ? text : null;
}

/** Keep the entire gesture, including an out-and-back drag, separate from a tap. */
export function pointerSession() {
  const active = new Map<number, { x: number; y: number }>();
  let moved = false;
  return {
    down(id: number, x: number, y: number) {
      moved = active.size > 0;
      active.set(id, { x, y });
    },
    move(id: number, x: number, y: number) {
      const start = active.get(id);
      if (start && Math.hypot(x - start.x, y - start.y) > 6) moved = true;
    },
    up(id: number) {
      active.delete(id);
    },
    cancel(id: number) {
      active.delete(id);
      moved = true;
    },
    blocked: () => moved,
  };
}
