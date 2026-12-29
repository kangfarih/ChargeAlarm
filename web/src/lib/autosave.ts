import { useEffect, useMemo, useReducer, useRef } from 'react';
import { api, ApiError, passing } from './api';
import type { Draft } from './drafts';

/** How the saving goes. [stuck] is what the person has to settle first: typing on does not help. */
export type SaveState = { kind: 'saved' | 'saving' } | { kind: 'failed'; reason: string; stuck: 'changed' | 'waiting' | 'signin' | null };

const PAUSE = 2000, KEEP_EVERY = 10 * 60_000, TRY_AGAIN = [5000, 10_000, 20_000, 30_000];
export const textOf = (d: Draft) => JSON.stringify([d.manifest, d.glsl]);

/**
 * Saves one draft by itself: a moment after the typing stops, one save at a time. The draft is changed in place by
 * the page; [check] throws when the server would refuse it.
 */
class Saver {
  state: SaveState = { kind: 'saved' };
  /** The draft as the server has it. */
  saved: string;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<boolean> | null = null;
  private keptAt = 0;
  private tries = 0;
  /** A save that got no answer: it may have arrived. Sending exactly it again tells, without a false "changed elsewhere". */
  private unsure: string | null = null;
  private stopped = false;
  private closed = false;

  constructor(readonly draft: Draft, private check: (d: Draft) => void, private tell: () => void) { this.saved = textOf(draft); }

  dirty = () => textOf(this.draft) !== this.saved;

  touch = () => {
    if (this.stopped) return;
    if (!this.dirty() && !this.running && !this.unsure) { clearTimeout(this.timer); return this.set({ kind: 'saved' }); }
    if (this.state.kind === 'failed' && this.state.stuck === 'changed') return;
    // A problem stays in view until a save works, instead of coming and going with each letter.
    if (this.state.kind !== 'failed') this.set({ kind: 'saving' });
    this.tries = 0;
    this.later(PAUSE);
  };

  /** Saves now. True when the server has everything. [even] saves an effect of the app that nobody changed, too. */
  flush = async (even = false): Promise<boolean> => {
    for (;;) {
      clearTimeout(this.timer);
      if (this.running) { if (!(await this.running)) return false; continue; }
      if (!this.dirty() && !this.unsure && !(even && !this.draft.revision)) return true;
      if (this.stopped || !(await this.start())) return false;
    }
  };

  /** Before deleting: nothing is saved after this, and a save on its way has ended. */
  stop = async () => { this.stopped = true; clearTimeout(this.timer); await this.running; };
  resume = () => { this.stopped = false; this.touch(); };
  /** The draft was replaced by the server's own copy. */
  accept = () => { this.saved = textOf(this.draft); this.unsure = null; clearTimeout(this.timer); this.set({ kind: 'saved' }); };
  /** What stood in the way is settled, such as a review that was withdrawn. */
  again = () => { this.set({ kind: 'saved' }); this.touch(); };
  now = () => { if (this.state.kind === 'failed' && this.state.stuck) return; if (this.dirty() || this.unsure) this.flush(); };

  open = () => { this.closed = false; };
  /** The person left. Whatever they chose not to keep goes. */
  close = () => {
    this.closed = true;
    clearTimeout(this.timer);
    if (this.dirty()) [this.draft.manifest, this.draft.glsl] = JSON.parse(this.saved);
  };

  private set(state: SaveState) { this.state = state; if (!this.closed) this.tell(); }
  /** The checks name the effect by its id, which the page shows already. */
  private words(e: unknown) { return (e as Error).message.replace(`${this.draft.id}: `, ''); }
  private later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (!this.running) this.start(); }, ms); }

  private start() {
    const job = this.send();
    this.running = job;
    return job.finally(() => {
      this.running = null;
      // Edits made while it was on its way.
      if (!this.closed && !this.stopped && this.state.kind !== 'failed' && this.dirty()) this.later(300);
    });
  }

  private async send(): Promise<boolean> {
    const d = this.draft;
    if (!this.unsure) {
      try { this.check(d); } catch (e) { this.set({ kind: 'failed', reason: this.words(e), stuck: null }); return false; }
    }
    const text = this.unsure ?? textOf(d), [manifest, glsl] = JSON.parse(text);
    // The history gets the text from before someone started editing, and then one at most every 10 minutes.
    const keep = Date.now() - this.keptAt > KEEP_EVERY;
    if (this.state.kind !== 'failed') this.set({ kind: 'saving' });
    try {
      const { revision } = await api<{ revision: number }>('PUT', '/api/drafts/' + d.id, { manifest, glsl, revision: d.revision, keep });
      Object.assign(d, { revision, updated_at: new Date().toISOString(), by_admin: false });
      this.saved = text; this.unsure = null; this.tries = 0;
      if (keep) this.keptAt = Date.now();
      if (this.closed) { [d.manifest, d.glsl] = JSON.parse(text); return true; }
      this.set(this.dirty() ? { kind: 'saving' } : { kind: 'saved' });
      return true;
    } catch (e) {
      const { status = 0, code } = e as ApiError, message = this.words(e);
      if (passing(e)) {
        this.unsure = text;
        this.set({ kind: 'failed', reason: code === 'offline' ? 'no connection. It will be saved once you are back online.' : message, stuck: null });
        if (!this.closed && !this.stopped) this.later(TRY_AGAIN[Math.min(this.tries++, TRY_AGAIN.length - 1)]);
        return false;
      }
      this.unsure = null;
      const stuck = status === 401 ? 'signin' : code === 'changed' || code === 'waiting' ? code : null;
      this.set({ kind: 'failed', stuck, reason: stuck === 'signin' ? 'you are signed out. Sign in again in another tab, then keep typing.'
        : stuck === 'changed' ? 'this effect was changed or deleted somewhere else.' : message });
      return false;
    }
  }
}

const NONE = { state: { kind: 'saved' } as SaveState };

/** Keeps [draft] saved while it is open. The same object comes back until another draft opens. */
export function useAutosave(draft: Draft | null, check: (d: Draft) => void) {
  const [, tell] = useReducer((n: number) => n + 1, 0);
  const latest = useRef(check);
  latest.current = check;
  const saver = useMemo(() => (draft ? new Saver(draft, d => latest.current(d), tell) : null), [draft]);
  useEffect(() => {
    if (!saver) return;
    saver.open();
    const hidden = () => { if (document.visibilityState === 'hidden') saver.now(); };
    addEventListener('online', saver.now);
    document.addEventListener('visibilitychange', hidden);
    return () => { removeEventListener('online', saver.now); document.removeEventListener('visibilitychange', hidden); saver.close(); };
  }, [saver]);
  return { saver, state: saver?.state ?? NONE.state };
}
