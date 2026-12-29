import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import { useAsk } from '../components/Dialog';

type Ask = ReturnType<typeof useAsk>;
interface Guard { dirty: () => boolean; lost: () => string; settle?: () => Promise<boolean> }
/** How long leaving may wait for a last save. */
const SETTLE = 4000;

/** The editor that is open, if any. React Router takes one blocker at a time, so there is never more than one. */
let guard: Guard | null = null;

/**
 * For a page with an editor: asks before a link, Back or a reload drops unsaved work. [lost] says what would be lost.
 * [settle] saves it instead, where the page can: then the question comes only when that did not work.
 */
export function useLeaveGuard(dirty: () => boolean, lost: () => string, settle?: () => Promise<boolean>) {
  const ask = useAsk();
  const latest = useRef<Guard>({ dirty, lost, settle });
  latest.current = { dirty, lost, settle };
  useEffect(() => {
    const mine: Guard = { dirty: () => latest.current.dirty(), lost: () => latest.current.lost(), settle: async () => (await latest.current.settle?.()) ?? false };
    const warn = (e: BeforeUnloadEvent) => { if (guard === mine && mine.dirty()) e.preventDefault(); };
    guard = mine;
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); if (guard === mine) guard = null; };
  }, []);

  // Filters and search only change the part after the "?", and lose nothing.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && !!guard?.dirty());
  // Pressing Back again while the question is open makes a new blocker, so the answer goes to the latest one.
  const now = useRef(blocker);
  now.current = blocker;
  useEffect(() => {
    if (blocker.state === 'blocked') mayLeave(ask).then(yes => (yes ? now.current.proceed?.() : now.current.reset?.()));
  }, [blocker.state, ask]);
}

/** True when nothing is unsaved, it could still be saved, or the person chose Leave. Does not switch the guard off. */
export async function mayLeave(ask: Ask): Promise<boolean> {
  if (!guard?.dirty()) return true;
  if (guard.settle && await Promise.race([guard.settle(), new Promise<boolean>(r => setTimeout(r, SETTLE, false))])) return true;
  if (!guard?.dirty()) return true;
  return !!(await ask('Leave without saving?', <p>{guard.lost()}</p>, ['yes', 'Leave', true]));
}

/** Switches the guard off until the page is opened again. For after signing out or deleting the account. */
export function dropLeaveGuard() { guard = null; }
