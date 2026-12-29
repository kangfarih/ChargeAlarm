import { useRef, type PointerEvent } from 'react';

/** A sideways move at least this long, and clearly more sideways than up or down, is a swipe. */
const SWIPE = 60, EDGE = 24;

/** Tells [onSwipe] 1 for the next one and -1 for the one before. A move that starts at the edge of the screen is the phone's own Back. */
export function useSwipe(onSwipe: (by: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => { start.current = e.isPrimary && e.clientX > EDGE && e.clientX < innerWidth - EDGE ? { x: e.clientX, y: e.clientY } : null; },
    onPointerUp: (e: PointerEvent) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.abs(dx) >= SWIPE && Math.abs(dx) >= Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => { start.current = null; },
  };
}
