import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Card, matches } from '../../components/Browse';
import { Icon } from '../../components/Icon';
import { api } from '../../lib/api';
import { useWide } from '../../lib/useWide';
import { DEFAULTS_KEY, useAdminCategories, useDefaults, type DefaultData, type Sorted } from './data';
import { OrderList } from './OrderList';
import { AdminFrame, Item, ListState, Message, Search, useSay } from './parts';

const HERE = '/admin/library/defaults';
/** Saved this long after the last change, so several in a row sign the app's list once. */
const SETTLE = 1000;

/** The effects every phone gets by itself: their order in the list, and on the right (a page of its own on a phone) which ones. */
export function Defaults({ picking, q }: { picking: boolean; q: string }) {
  const effects = useAdminCategories(), query = useDefaults(), wide = useWide(), say = useSay(), client = useQueryClient();
  const [words, setWords] = useState(q);
  // What is on screen while it is on its way; otherwise the server's list.
  const [local, setLocal] = useState<string[] | null>(null), wanted = useRef<string[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), going = useRef(Promise.resolve());

  const save = useCallback(() => {
    clearTimeout(timer.current);
    // One at a time: each save tells the server which list it started from.
    going.current = going.current.then(async () => {
      const ids = wanted.current, before = client.getQueryData<DefaultData>(DEFAULTS_KEY);
      if (!ids || !before) return;
      wanted.current = null;
      try {
        await client.cancelQueries({ queryKey: DEFAULTS_KEY });
        await api('PUT', '/api/admin/defaults', { ids, from: before.ids });
        client.setQueryData<DefaultData>(DEFAULTS_KEY, { ...before, ids });
      } catch (e) {
        wanted.current = null; clearTimeout(timer.current);
        say({ text: `${(e as Error).message} The list is back as it was.`, bad: true });
        await client.invalidateQueries({ queryKey: DEFAULTS_KEY });
      }
      if (!wanted.current) setLocal(null);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); save(); };
  }, [save]);

  const data = query.data, all = effects.data?.effects ?? [], ids = local ?? data?.ids ?? [], now = useRef(ids);
  now.current = ids;
  const change = (next: string[]) => {
    if (next.join() === now.current.join()) return;
    now.current = next; setLocal(next); wanted.current = next; clearTimeout(timer.current); timer.current = setTimeout(save, SETTLE);
  };
  const press = (e: Sorted) => {
    const before = now.current, at = before.indexOf(e.id);
    if (at < 0) {
      if (before.length >= data!.most) return say({ text: `At most ${data!.most} effects can be defaults. Take one off first.`, bad: true });
      change([...before, e.id]);
      say({ text: `${e.title} is a default.`, undo: () => change(now.current.filter(x => x !== e.id)) });
    } else {
      if (data!.always.includes(e.id)) return say({ text: `${e.title} stays: new alerts start with this effect.`, bad: true });
      change(before.filter(x => x !== e.id));
      say({ text: `${e.title} is no longer a default.`, undo: () => { if (!now.current.includes(e.id)) change([...now.current.slice(0, at), e.id, ...now.current.slice(at)]); } });
    }
  };

  // Those in it come first, as it was when it was opened: pressing one must not move the others.
  const firsts = useRef<Set<string>>(undefined);
  if (data && !firsts.current) firsts.current = new Set(data.ids);
  const sorted = [...all.filter(e => firsts.current?.has(e.id)), ...all.filter(e => !firsts.current?.has(e.id))];
  const shown = sorted.filter(e => matches(words, e.title, e.id, ...e.categories));
  const ready = data && effects.data;
  return (
    <AdminFrame open={picking ? 'effects' : ''} two list={<>
      <ListState query={query.data ? effects : query} what="The default effects" />
      {ready && <>
        <p className="soft small">Phones get these the next time the app is opened online.</p>
        {!wide && <Link className="button" to={`${HERE}/effects`} state={{ fromList: true }}>Add or remove effects</Link>}
        <OrderList items={ids.map(id => ({ id, name: all.find(e => e.id === id)?.title ?? id }))} arrange={change} />
      </>}
    </>}>
      {ready ? <Item title="Default in app" back={HERE} lead={`${ids.length} of at most ${data.most}` + (wide ? '. Press one to add it or take it off.' : '')}>
          {!wide && <p className="soft small">Press one to add it or take it off.</p>}
          <Search label="Search effects" count={all.length} value={words} onChange={setWords} />
          {!shown.length && <p className="soft nothing">Nothing matches.</p>}
          <ul className="grid picking">{shown.map(e => {
            const isIn = ids.includes(e.id);
            return <li key={e.id} className={isIn ? 'is-in' : 'not-in'}>
              <Card img={e.thumb} title={e.title} pressed={isIn} sub={data.always.includes(e.id) ? 'Always a default' : e.built_in ? 'Comes with the app' : 'Published'} mark={<span className="mark"><Icon name={isIn ? 'admin' : 'build'} size={16} /></span>} onClick={() => press(e)} /></li>;
          })}</ul>
        </Item>
        : picking && !wide ? <Item title="Default in app" back={HERE}><ListState query={query.data ? effects : query} what="The default effects" /></Item>
        : <section className="side"><Message /></section>}
    </AdminFrame>
  );
}
