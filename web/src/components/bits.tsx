import type { ReactNode } from 'react';

/** A small choice of a few, like Charged or Low battery. */
export function Choice<T extends string | number>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{text}</button>)}
    </div>
  );
}

/** The alarm's text over the effect. */
export const Face = ({ dim, low = false }: { dim?: boolean; low?: boolean }) => (
  <span className={'face' + (dim ? ' dim' : '')} aria-hidden="true"><b>{low ? '20%' : '80%'}</b><i>{low ? 'Plug in your charger' : 'Unplug your charger'}</i></span>
);

export const Spinner = ({ label = 'Loading' }: { label?: string }) => <span className="spinner" role="status" aria-label={label} />;

export function Loading({ children = 'Loading…' }: { children?: ReactNode }) {
  return <div className="state loading-state" role="status"><Spinner label="" /><p>{children}</p></div>;
}

/** What failed, in words, and a way to try again without reloading the page. */
export function Failed({ error, retry, children }: { error: unknown; retry?: () => void; children?: ReactNode }) {
  return (
    <div className="state failed" role="alert">
      <p><strong>{children ?? 'This could not be loaded.'}</strong></p>
      <p className="soft">{(error as Error)?.message || 'Something went wrong.'}</p>
      {retry && <button type="button" className="main" onClick={retry}>Try again</button>}
    </div>
  );
}

export const Likes = ({ n }: { n: number }) => (
  <span className="likes"><span className="heart" aria-hidden="true">{'\u2665\uFE0E'}</span> {n.toLocaleString()}<span className="hidden">{n === 1 ? ' like' : ' likes'}</span></span>
);
