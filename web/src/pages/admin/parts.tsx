import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { glowColor, Tools, usePicture } from '../../components/Browse';
import { Failed, Loading } from '../../components/bits';
import { Modal } from '../../components/Dialog';
import { IconButton } from '../../components/Icon';
import { useWide } from '../../lib/useWide';

/** What just happened, in one line. It stays when the next effect opens, and goes when the admin picks something. */
export interface Said { text: string; bad?: boolean; undo?: () => void }
export const SaidContext = createContext<{ said: Said | null; say: (s: Said | null) => void }>({ said: null, say: () => {} });
export const useSay = () => useContext(SaidContext).say;
export function Message() {
  const { said, say } = useContext(SaidContext);
  return <p role="status" className={'said small' + (said?.bad ? ' bad' : '')}>{said?.text}{said?.undo && <> <button type="button" className="link" onClick={() => { const { undo } = said; say(null); undo!(); }}>Undo</button></>}</p>;
}

const GROUPS = [['/admin', 'Review'], ['/admin/library', 'Library'], ['/admin/people', 'People']] as const;
const LIBRARY = [['/admin/library/published', 'Published'], ['/admin/library/drafts', 'Drafts'], ['/admin/library/categories', 'Categories']] as const;

function Tabs() {
  const { pathname } = useLocation(), within = (to: string) => pathname === to || pathname.startsWith(to + '/');
  const group = GROUPS.find(([to]) => to !== '/admin' && within(to))?.[0] ?? '/admin';
  return <>
    <nav className="admin-tabs" aria-label="Admin">{GROUPS.map(([to, text]) => <Link key={to} to={to === '/admin/library' ? LIBRARY[0][0] : to} aria-current={to === group ? 'page' : undefined}>{text}</Link>)}</nav>
    {group === '/admin/library' && <nav className="admin-tabs sub" aria-label="Library">{LIBRARY.map(([to, text]) => <Link key={to} to={to} aria-current={within(to) ? 'page' : undefined}>{text}</Link>)}</nav>}
  </>;
}

/**
 * The list and, beside it, what is open: [children], an Item. On a phone it is one or the other: [open] is the address
 * of what is open, or empty for the list, which keeps its place meanwhile.
 */
export function AdminFrame({ list, open, two = false, children }: { list?: ReactNode; open: string; two?: boolean; children?: ReactNode }) {
  const wide = useWide(), say = useSay(), at = useRef(0), showList = wide || !open;
  useLayoutEffect(() => { scrollTo({ top: open || wide ? 0 : at.current }); }, [open, wide]);
  return (
    <main id="main" className={'frame admin' + (two ? ' two' : '') + (showList ? '' : ' keep-stage building editing')}>
      {showList && <section className="queue" aria-label="List" onClickCapture={e => { at.current = scrollY; if ((e.target as HTMLElement).closest('a')) say(null); }}>
        {wide && <h1 className="hidden">Admin</h1>}
        <Tabs />
        {!wide && <Message />}
        {list}
      </section>}
      {showList && !wide ? null : children}
    </main>
  );
}

/** One line of a list: a small picture, the name, and a line under it. */
export function Row({ to, title, sub, img, draw, drawn = '', tint, current }: { to: string; title: string; sub: ReactNode; img?: string; draw?: () => Promise<string | null>; drawn?: string; tint?: number[]; current: boolean }) {
  const wide = useWide(), ref = useRef<HTMLAnchorElement>(null), shown = usePicture(ref, img, draw, title + drawn);
  // Beside the list one takes the place of the other, so Back leaves in one step.
  return <li><Link ref={ref} className="pick" to={to} replace={wide} state={wide ? null : { fromList: true }} aria-current={current ? 'true' : undefined}>
    {shown ? <img src={shown} alt="" loading="lazy" /> : <span className="blank" aria-hidden="true" style={tint ? { backgroundImage: `radial-gradient(circle at 50% 45%, ${glowColor(tint, .55)}, transparent 70%)` } : undefined}>{title.trim().charAt(0).toUpperCase() || '?'}</span>}
    <span><strong>{title}</strong><span className="soft small">{sub}</span></span>
  </Link></li>;
}

/** What one list says while it loads, when it failed, or when there is nothing to show. Only for its own list. */
export function ListState({ query, what, children }: { query: Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch' | 'data'>; what: string; children?: ReactNode }) {
  if (query.isPending) return <Loading />;
  if (query.data === undefined || query.isError) return <Failed error={query.error} retry={() => query.refetch()}>{what} could not be loaded.</Failed>;
  return children ? <p className="soft nothing">{children}</p> : null;
}

/** From nine on, a list can be searched, as in Build. */
export function Search({ label, count, value, onChange }: { label: string; count: number; value: string; onChange: (v: string) => void }) {
  return count < 9 && !value ? null : <Tools label={label} placeholder={label} value={value} onChange={onChange} />;
}

export interface MoreItem { label: string; run: () => void; bad?: boolean; off?: boolean }
export function MoreMenu({ items }: { items: MoreItem[] }) {
  const [open, setOpen] = useState(false), wide = useWide();
  if (!items.length) return null;
  return <>
    <IconButton icon="more" label="More" className="quiet" onClick={() => setOpen(true)} />
    {open && <Modal light className="menu-panel" label="More" onClose={v => { setOpen(false); items.find(i => i.label === v)?.run(); }}>{done => <>
      {items.map(i => <button key={i.label} type="button" className={'item' + (i.bad ? ' bad' : '')} disabled={i.off} onClick={() => done(i.label)}>{i.label}</button>)}
      {!wide && <button type="button" className="quiet wide" onClick={() => done()}>Close</button>}
    </>}</Modal>}
  </>;
}

/** What was just decided stays on screen until the next one opens, although the list no longer has it. */
export function useHeld<T>() {
  const { key: at } = useLocation(), ref = useRef<{ at: string; item: T }>(undefined);
  return { held: ref.current?.at === at ? ref.current.item : undefined, hold: (item?: T) => { ref.current = item && { at, item }; } };
}

/** The way back to a list: a step back when it was opened from there, so Back does not lead in circles. */
export function useBack(to: string) {
  const navigate = useNavigate(), location = useLocation();
  return () => { if (location.state?.fromList) navigate(-1); else navigate(to, { replace: true }); };
}

/** One thing that is open: its preview, its name, what there is to read, and what can be decided. */
export function Item({ title, lead, back, more = [], stage, actions, children }: { title: string; lead?: ReactNode; back: string; more?: MoreItem[]; stage?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  const wide = useWide(), leave = useBack(back), location = useLocation(), heading = useRef<HTMLHeadingElement>(null);
  // It opened by itself after a decision: whoever uses the keyboard or a screen reader goes on from here.
  useEffect(() => { if (location.state?.decided) heading.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const Heading = wide ? 'h2' : 'h1';
  const name = <div className="item-name"><Heading ref={heading} tabIndex={-1}>{title}</Heading>{lead && <p className="soft small">{lead}</p>}</div>;
  return <>
    {!wide && <div key="head" className="head"><IconButton icon="back" label="Back" className="quiet" onClick={leave} />{name}<MoreMenu items={more} /></div>}
    {stage && <section key="stage" className="stage" aria-label="Preview">{stage}</section>}
    <section key="side" className="side">
      <Message />
      {wide && <div className="between item-head">{name}<MoreMenu items={more} /></div>}
      {children}
      {actions && <div className="decide">{actions}</div>}
    </section>
  </>;
}

/** Asks for a few words and stays open until they are saved. [save] answers with what is wrong, or with nothing. */
export function TextDialog({ title, label, hint, action, initial = '', long = false, max, missing, onText, save, onClose }: {
  title: string; label: string; hint?: string; action: string; initial?: string; long?: boolean; max: number; missing: string; onText?: (text: string) => void; save: (text: string) => Promise<string>; onClose: () => void;
}) {
  const [text, setText] = useState(initial), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const change = (v: string) => { setText(v); setProblem(''); onText?.(v); };
  return <Modal className="small-dialog sheet" label={title} onClose={onClose}>{close => {
    const go = async (e: FormEvent) => {
      e.preventDefault();
      if (busy) return;
      if (!text.trim()) return setProblem(missing);
      setBusy(true); setProblem('');
      const wrong = await save(text.trim());
      if (wrong) { setProblem(wrong); setBusy(false); } else close();
    };
    const field = { autoFocus: true, value: text, maxLength: max, 'aria-invalid': !!problem };
    return <form onSubmit={go}>
      <h2>{title}</h2>
      <label className="field"><span className="hidden">{label}</span>
        {long ? <textarea rows={4} {...field} onChange={e => change(e.target.value)} /> : <input {...field} onChange={e => change(e.target.value)} />}</label>
      <p className="bad small" role="alert" hidden={!problem}>{problem}</p>
      {hint && <p className="soft small">{hint}</p>}
      <div className="row end"><button type="button" className="quiet" onClick={() => close()}>Cancel</button><button type="submit" className="main" aria-busy={busy || undefined}>{action}</button></div>
    </form>;
  }}</Modal>;
}
