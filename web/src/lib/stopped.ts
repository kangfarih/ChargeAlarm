import { useSyncExternalStore } from 'react';

// Which effects stopped the preview. An effect is marked before it plays and unmarked once it has played for a moment, so
// one that froze the page, or the whole browser, is still marked the next time and does not freeze it again by itself.
const key = (id: string) => 'trying:' + id;
/** Those being tried in this page right now, and in how many places. */
const trying = new Map<string, number>();
/** An effect that played this long is fine. */
export const FINE_AFTER = 2500;

const write = (id: string, on: boolean) => { try { if (on) localStorage.setItem(key(id), '1'); else localStorage.removeItem(key(id)); } catch { /* No storage: it plays every time. */ } };

// While one is tried the page has a pulse. A page that is stuck has none.
let pulse: ReturnType<typeof setInterval> | undefined, beat = 0;
const STUCK = 2500;

export function markTrying(id: string) {
  trying.set(id, (trying.get(id) ?? 0) + 1);
  if (!pulse) { beat = Date.now(); pulse = setInterval(() => { beat = Date.now(); if (!trying.size) { clearInterval(pulse); pulse = undefined; } }, 500); }
  write(id, true);
}
export function markFine(id: string) {
  const n = trying.get(id) ?? 0;
  if (n > 1) { trying.set(id, n - 1); return; }
  trying.delete(id);
  write(id, false);
}
/** It did stop the preview: the mark stays until it has played well. */
export function markStopped(id: string) { trying.delete(id); write(id, true); }
export function stoppedLastTime(id: string): boolean {
  try { return !trying.has(id) && localStorage.getItem(key(id)) !== null; } catch { return false; }
}

/**
 * Code that has played well during this visit. On the Admin page nothing of someone else's runs before Play is pressed;
 * once it has, the same code may start by itself and have its picture drawn.
 */
const played = new Set<string>(), listeners = new Set<() => void>();
export function markPlayed(glsl: string) {
  if (played.has(glsl)) return;
  played.add(glsl);
  for (const f of listeners) f();
}
export const hasPlayed = (glsl: string) => played.has(glsl);
/** Redraws the caller when more code has played. */
export const usePlayed = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, () => played.size);

// Leaving says nothing about the effect that plays, unless the page was stuck just before. In a tab that is not in view
// the browser itself slows everything down.
addEventListener('pagehide', () => {
  const stuck = document.visibilityState === 'visible' && Date.now() - beat > STUCK;
  if (!stuck) for (const id of trying.keys()) write(id, false);
});
