// The parts every page shares: the frame with the phone on the left, the title row, the search box with its menus,
// the filter chips, and the cards. Explore, Create and Review look alike because they are built from these.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useSearchParams } from 'react-router';

/** The phone on the left, the page on the right. On a narrow screen the phone folds away unless the page asks for it. */
/** [head] is a row over both, for a page that has its own top bar. */
export function Frame({ head, stage, stageLabel, keepStage = false, className = '', busy = false, children }: { head?: ReactNode; stage: ReactNode; stageLabel: string; keepStage?: boolean; className?: string; busy?: boolean; children: ReactNode }) {
  return (
    <main id="main" className={'frame ' + className + (keepStage ? ' keep-stage' : '')}>
      {head ? <div className="head">{head}</div> : null}
      <section className="stage" aria-label={stageLabel}>{stage}</section>
      <section className="side" inert={busy}>{children}</section>
    </main>
  );
}

/** How far the edge of a filter row fades, as in the styles. */
const FADE = 32;

/** The search box and the menus beside it. */
export function Tools({ label, placeholder, value, onChange, children }: { label: string; placeholder: string; value: string; onChange: (v: string) => void; children?: ReactNode }) {
  return (
    <div className="tools" role="search">
      <label className="search">
        <span className="hidden">{label}</span>
        <input type="search" placeholder={placeholder} value={value} maxLength={60} onChange={e => onChange(e.target.value)} />
      </label>
      {children}
    </div>
  );
}

/** [plain] shows only the value, as a word that opens a list; the label stays for screen readers. */
export function Menu<T extends string>({ label, value, options, onPick, plain }: { plain?: boolean; label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) {
  return (
    <label className={plain ? 'menu plain' : 'menu'}>
      <span className={plain ? 'hidden' : 'soft small'}>{label}</span>
      <select value={value} onChange={e => onPick(e.target.value as T)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  );
}

/**
 * A row of filters, one picked at a time, each with how many it holds when that is known. On a phone the row scrolls, and
 * an edge with more behind it fades.
 */
export function Chips<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { value: T; text: string; count?: number }[]; value: T; onPick: (v: T) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = row.current!;
    const look = () => {
      r.toggleAttribute('data-before', r.scrollLeft > 1);
      r.toggleAttribute('data-after', r.scrollLeft + r.clientWidth < r.scrollWidth - 1);
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(r);
    for (const b of r.children) watch.observe(b);
    r.addEventListener('scroll', look, { passive: true });
    return () => { watch.disconnect(); r.removeEventListener('scroll', look); };
  }, [options.length]);
  // One picked by the address may be out of sight. Only the row moves, not the page.
  useEffect(() => {
    const r = row.current!, b = r.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!b || r.scrollWidth <= r.clientWidth) return;
    const at = r.getBoundingClientRect(), it = b.getBoundingClientRect();
    if (it.left < at.left + FADE || it.right > at.right - FADE) r.scrollLeft += it.left + it.width / 2 - at.left - at.width / 2;
  }, [value, options.length]);
  return (
    <div ref={row} className="filters" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
          {o.text}{o.count !== undefined && <span className="n">{o.count.toLocaleString()}</span>}
        </button>
      ))}
    </div>
  );
}

/** An effect's glow, three numbers from 0 to 1, as a colour for CSS. */
export const glowColor = (c: number[], alpha = 1) => `rgb(${c.slice(0, 3).map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(' ')} / ${alpha})`;

/** [img], or else what [draw] makes once [ref] comes into view. A new one is drawn when [key] changes. */
export function usePicture(ref: RefObject<HTMLElement | null>, img: string | undefined, draw: (() => Promise<string | null>) | undefined, key: string) {
  const [drawn, setDrawn] = useState<string | null>(null), latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    if (img || !draw || !ref.current) return;
    let gone = false;
    const watch = new IntersectionObserver(seen => {
      if (!seen.some(e => e.isIntersecting)) return;
      watch.disconnect();
      latest.current?.().then(url => { if (!gone) setDrawn(url); });
    }, { rootMargin: '200px' });
    watch.observe(ref.current);
    return () => { gone = true; watch.disconnect(); };
  }, [img, !!draw, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return img || drawn;
}

/** The soft colour of a card whose picture is not there yet. */
export const tinted = (tint: number[] | undefined) => (tint ? { backgroundImage: `radial-gradient(circle at 50% 45%, ${glowColor(tint, .55)}, transparent 70%)` } : undefined);

/** One effect in a grid: its picture, its name, and a line under it. Without a picture it shows its first letter. */
export function Card({ img, draw, drawn: key, tint, title, aside, sub, badge, mark, current, pressed, busy, eager, onClick, onHover }: {
  /** For a card that is switched on and off: whether it is on, and the sign on its picture. */
  pressed?: boolean; mark?: ReactNode;
  img?: string; tint?: number[]; title: string; aside?: ReactNode; sub?: ReactNode; badge?: { text: string; tone: string }; current?: boolean; onClick: () => void; onHover?: () => void;
  /** In the first row: its picture is asked for before the others, seen or not. */
  eager?: boolean;
  /** Saving: shows a spinner and takes no second press. */
  busy?: boolean;
  /** Draws a picture when the card has none, once the card comes into view. */
  draw?: () => Promise<string | null>;
  /** What the drawn picture was made from: a new one is drawn when this changes. */
  drawn?: string | number | null;
}) {
  const ref = useRef<HTMLButtonElement>(null), shown = usePicture(ref, img, draw, title + key);
  return (
    <button ref={ref} type="button" className="card" aria-current={current ? 'true' : undefined} aria-pressed={pressed} aria-busy={busy || undefined} onClick={() => { if (!busy) onClick(); }} onMouseEnter={onHover}>
      <span className="picture">
        {shown ? <img src={shown} alt="" loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} style={tinted(tint)} /> : <span className="blank" aria-hidden="true" style={tinted(tint)}>{title.trim().charAt(0).toUpperCase() || '?'}</span>}
        {badge && <span className={'badge ' + badge.tone}>{badge.text}</span>}
        {!busy && mark}
      </span>
      <span className="name"><span>{title}</span>{aside}</span>
      {sub && <span className="by soft small">{sub}</span>}
    </button>
  );
}

/**
 * Filters kept in the address, so a link or the back button brings them back. Each key falls back to its default,
 * and a value that is not allowed counts as the default.
 */
export function useFilters<K extends string>(defaults: Record<K, string>, allowed: Partial<Record<K, readonly string[]>> = {}) {
  const [params, setParams] = useSearchParams();
  const values = {} as Record<K, string>;
  for (const k of Object.keys(defaults) as K[]) {
    const v = params.get(k) ?? defaults[k], ok = allowed[k];
    values[k] = ok && !ok.includes(v) ? defaults[k] : v;
  }
  const change = (next: Partial<Record<K, string>>) => setParams(p => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(next) as [K, string][]) { if (v && v !== defaults[k]) n.set(k, v); else n.delete(k); }
    return n;
  }, { replace: true });
  return [values, change] as const;
}

/** What is typed in the search box, sent on a moment after the last key, so each letter does not start a search. */
export function useTyped(value: string, commit: (v: string) => void, wait = 300) {
  const [typed, setTyped] = useState(value);
  useEffect(() => { setTyped(value); }, [value]);
  useEffect(() => {
    if (typed.trim() === value) return;
    const t = setTimeout(() => commit(typed.trim()), wait);
    return () => clearTimeout(t);
  });
  return [typed, setTyped] as const;
}

/** Whether a thing matches the words typed: every word has to appear in one of its texts. */
export function matches(words: string, ...texts: (string | false | null | undefined)[]) {
  const all = texts.filter(Boolean).join(' ').toLowerCase();
  return words.toLowerCase().split(/\s+/).filter(Boolean).every(w => all.includes(w));
}

export const counted = (n: number, one: string, many: string, q = '') => `${n.toLocaleString()} ${n === 1 ? one : many}${q ? ` for “${q}”` : ''}`;
