import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Card, counted, matches } from '../../components/Browse';
import { useAsk } from '../../components/Dialog';
import { Icon, IconButton } from '../../components/Icon';
import { api } from '../../lib/api';
import { useWide } from '../../lib/useWide';
import { CATEGORIES_KEY, useAdminCategories, useAnew, type CategoryData, type Sorted } from './data';
import { AdminFrame, Item, ListState, Message, Search, TextDialog, useBack, useSay } from './parts';

const HERE = '/admin/library/categories', to = (c: string) => `${HERE}/${encodeURIComponent(c)}`;
/** The order is saved this long after the last move, so moving one five places signs the app's list once. */
const SETTLE = 1000;

export function Categories({ name, q }: { name: string; q: string }) {
  const query = useAdminCategories(), data = query.data, wide = useWide(), say = useSay(), ask = useAsk(), anew = useAnew(), navigate = useNavigate(), back = useBack(HERE);
  const [dialog, setDialog] = useState<'new' | 'rename' | null>(null), [busy, setBusy] = useState(false);
  const cat = data ? (name ? data.categories.find(c => c === name) ?? '' : wide ? data.categories[0] ?? '' : '') : '';
  const count = (c: string) => data!.effects.filter(e => e.categories.includes(c)).length;

  // The order on screen while a new one is on its way; otherwise the server's.
  const [order, setOrder] = useState<string[] | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), wanted = useRef<string[] | null>(null);
  const saveOrder = useCallback(async () => {
    clearTimeout(timer.current);
    const names = wanted.current;
    if (!names) return;
    wanted.current = null;
    try { await api('POST', '/api/admin/categories/order', { names }); say({ text: 'The new order is saved.' }); } catch (e) { say({ text: (e as Error).message, bad: true }); }
    await query.refetch();
    if (!wanted.current) setOrder(null);
    anew();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') saveOrder(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); saveOrder(); };
  }, [saveOrder]);
  const names = order ?? (data?.categories ?? []).filter(c => c !== 'Other');
  const arrange = (next: string[]) => {
    if (next.join('\n') === names.join('\n') && !wanted.current) return;
    setOrder(next); wanted.current = next; clearTimeout(timer.current); timer.current = setTimeout(saveOrder, SETTLE);
  };

  /** Answers with what is wrong, or with nothing. */
  const change = async (text: string, job: () => Promise<unknown>, then?: () => void): Promise<string> => {
    setBusy(true);
    try { await saveOrder(); await job(); await query.refetch(); anew(); say({ text }); then?.(); return ''; } catch (e) { return (e as Error).message; } finally { setBusy(false); }
  };
  const remove = async () => {
    const n = count(cat);
    if (!(await ask(`Delete ${cat}?`, <p>{n ? `${counted(n, 'effect leaves', 'effects leave')} it. Any left in no category go to Other.` : 'It holds no effects.'}</p>, ['yes', 'Delete', true]))) return;
    const wrong = await change(`${cat} is deleted.`, () => api('POST', '/api/admin/categories/delete', { name: cat }), () => (wide ? navigate(HERE, { replace: true }) : back()));
    if (wrong) say({ text: wrong, bad: true });
  };

  return (
    <AdminFrame open={name} two list={<>
      <ListState query={query} what="The categories" />
      {data && <>
        <CategoryList names={names} count={count} picked={cat} arrange={arrange} />
        <button type="button" onClick={() => setDialog('new')}>New category</button>
      </>}
    </>}>
      {data && cat ? <Item key={cat} title={cat} back={HERE} lead={counted(count(cat), 'effect', 'effects') + (wide ? '. Press one to add it or take it out.' : '')}
          more={cat === 'Other' ? [] : [{ label: 'Rename', run: () => setDialog('rename'), off: busy }, { label: 'Delete', run: remove, bad: true, off: busy }]}>
          {!wide && <p className="soft small">Press one to add it or take it out.</p>}
          <Effects data={data} cat={cat} q={q} refetch={() => query.refetch()} /></Item>
        : name ? <Item title={query.isSuccess ? 'This category is gone' : 'Categories'} back={HERE}><ListState query={query} what="The categories" /></Item>
        : <section className="side"><Message /></section>}
      {dialog === 'new' && <TextDialog title="New category" label="Name" action="Add" max={24} missing="Type a name first." onClose={() => setDialog(null)}
        save={n => change(`${n} is added.`, () => api('POST', '/api/admin/categories', { name: n }))} />}
      {dialog === 'rename' && <TextDialog title={`Rename ${cat}`} label="New name" action="Rename" initial={cat} max={24} missing="Type a name first." onClose={() => setDialog(null)}
        save={async n => (n === cat ? '' : change(`${cat} is now ${n}.`, () => api('POST', '/api/admin/categories/rename', { from: cat, to: n }), () => navigate(to(n.replace(/\s+/g, ' ')), { replace: true, state: wide ? null : { fromList: true } })))} />}
    </AdminFrame>
  );
}

/** Drag a row by its handle or press the arrow keys on it; on a phone there are buttons, since dragging does not work by touch. Other stays last. */
function CategoryList({ names, count, picked, arrange }: { names: string[]; count: (c: string) => number; picked: string; arrange: (next: string[]) => void }) {
  const wide = useWide(), [dragged, setDragged] = useState<{ name: string; order: string[] } | null>(null);
  const shown = dragged?.order ?? names;
  const moved = (from: number, to: number) => { const next = [...shown]; const [c] = next.splice(from, 1); next.splice(to, 0, c); return next; };
  const move = (from: number, by: number) => { const to = from + by; if (to >= 0 && to < shown.length) arrange(moved(from, to)); };
  return <ul className="cats">{[...shown, 'Other'].map((c, i) => {
    const fixed = c === 'Other';
    return <li key={c} className={'cat' + (c === dragged?.name ? ' dragging' : '')} aria-current={c === picked ? 'true' : undefined} draggable={wide && !fixed}
      onDragStart={e => { setDragged({ name: c, order: names }); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={e => { if (!dragged || fixed) return; e.preventDefault(); const from = dragged.order.indexOf(dragged.name); if (from !== i) setDragged({ ...dragged, order: moved(from, i) }); }}
      onDragEnd={() => { if (dragged) arrange(dragged.order); setDragged(null); }}>
      <Link className="cat-name" to={to(c)} replace={wide} state={wide ? null : { fromList: true }} draggable={false}>{c}<span className="soft small">{count(c)}</span></Link>
      {!fixed && (wide ? <button type="button" className="grip" aria-label={`Move ${c}: drag, or press the up and down arrows`}
          onKeyDown={e => { const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (by) { e.preventDefault(); move(i, by); } }}>⠿</button>
        : <><IconButton icon="up" label={`Move ${c} up`} className="quiet" disabled={!i} onClick={() => move(i, -1)} /><IconButton icon="down" label={`Move ${c} down`} className="quiet" disabled={i === shown.length - 1} onClick={() => move(i, 1)} /></>)}
    </li>;
  })}</ul>;
}

function Effects({ data, cat, q, refetch }: { data: CategoryData; cat: string; q: string; refetch: () => Promise<unknown> }) {
  const client = useQueryClient(), say = useSay(), anew = useAnew(), [words, setWords] = useState(q);
  // Those in it come first, as it was when it was opened: pressing one must not move the others.
  const [firsts] = useState(() => new Set(data.effects.filter(e => e.categories.includes(cat)).map(e => e.id)));
  const all = [...data.effects.filter(e => firsts.has(e.id)), ...data.effects.filter(e => !firsts.has(e.id))];
  const shown = all.filter(e => matches(words, e.title, e.id, ...e.categories));
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set()), going = useRef(new Set<string>());

  // Shown at once; the server catches up. A second press waits until the first is saved, and a failed save goes back.
  const put = async (e: Sorted, categories: string[], text: string, again?: () => void) => {
    if (going.current.has(e.id)) return;
    const show = (c: string[]) => client.setQueryData<CategoryData>(CATEGORIES_KEY, d => d && { ...d, effects: d.effects.map(x => (x.id === e.id ? { ...x, categories: c } : x)) });
    const mark = (on: boolean) => { if (on) going.current.add(e.id); else going.current.delete(e.id); setSaving(new Set(going.current)); };
    await client.cancelQueries({ queryKey: CATEGORIES_KEY });
    mark(true); show(categories);
    try { await api('PUT', `/api/admin/effects/${e.id}/categories`, { categories }); say({ text, undo: again }); } catch (x) { show(e.categories); say({ text: `${(x as Error).message} ${e.title} is back as it was.`, bad: true }); }
    mark(false);
    // Read again once every press is saved, so a fresh list never undoes one still on its way.
    if (!going.current.size) { await refetch(); anew(); }
  };
  const press = (e: Sorted) => {
    const before = e.categories, isIn = before.includes(cat);
    let next = isIn ? before.filter(c => c !== cat) : data.categories.filter(c => c === cat || before.includes(c));
    if (!next.length) {
      if (cat === 'Other') return say({ text: `${e.title} has to be in a category. Put it in another one first.`, bad: true });
      next = ['Other'];
    }
    put(e, next, isIn ? `${e.title} left ${cat}.` : `${e.title} is in ${cat}.`, () => put({ ...e, categories: next }, before, `${e.title} is back as it was.`));
  };
  return <>
    <Search label="Search effects" count={all.length} value={words} onChange={setWords} />
    {!shown.length && <p className="soft nothing">{all.length ? 'Nothing matches.' : 'Nothing is published.'}</p>}
    <ul className="grid picking">{shown.map(e => {
      const isIn = e.categories.includes(cat);
      return <li key={e.id} className={isIn ? 'is-in' : 'not-in'}>
        <Card img={e.thumb} title={e.title} busy={saving.has(e.id)} pressed={isIn} sub={e.categories.join(', ')} mark={<span className="mark"><Icon name={isIn ? 'admin' : 'build'} size={16} /></span>} onClick={() => press(e)} /></li>;
    })}</ul>
  </>;
}
