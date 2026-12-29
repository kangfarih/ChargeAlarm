import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Card, Chips, counted, Frame, Menu, useFilters, useTyped } from '../components/Browse';
import { Failed, Likes, Loading } from '../components/bits';
import { Modal, useAsk } from '../components/Dialog';
import { EffectScreen } from '../components/EffectScreen';
import { IconButton } from '../components/Icon';
import { APP, useSearchBar } from '../components/Shell';
import { api, SORTS, type Listed, type Page, type Sort } from '../lib/api';
import { meQuery, signInHref, useCategories } from '../lib/queries';
import { useGuest } from '../lib/useGuest';
import { useWide } from '../lib/useWide';

const PAGE = 24;
const FROM_LIST = { fromList: true };

export function Discover() {
  const [params] = useSearchParams();
  const { id } = useParams();
  const navigate = useNavigate(), location = useLocation();
  const { searching, openSearch, closeSearch } = useSearchBar();
  const wide = useWide();
  const categories = useCategories();
  const [{ q, category, sort: picked }, change] = useFilters({ q: '', category: '', sort: 'popular' }, { sort: SORTS.map(([s]) => s) });
  const sort = picked as Sort;
  const [typed, setTyped] = useTyped(q, v => change({ q: v }));

  const list = useInfiniteQuery({
    queryKey: ['effects', { q, category, sort }],
    queryFn: ({ pageParam }) => {
      const s = new URLSearchParams({ sort, limit: String(PAGE), offset: String(pageParam) });
      if (q) s.set('q', q);
      if (category) s.set('category', category);
      return api<Page>('GET', '/api/effects?' + s);
    },
    initialPageParam: 0,
    getNextPageParam: last => last.next ?? undefined,
    placeholderData: keepPreviousData,
  });
  const items = useMemo(() => list.data?.pages.flatMap(p => p.items) ?? [], [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;

  // More loads as the end of the list comes into view.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    if (!node) return;
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting && list.hasNextPage && !list.isFetchingNextPage && !list.isError) list.fetchNextPage(); }, { rootMargin: '600px' });
    watch.observe(node);
    return () => watch.disconnect();
  }, [list.hasNextPage, list.isFetchingNextPage, list.isError, list.fetchNextPage, items.length]);

  // The effect that is open: from the list when it is there, or asked for on its own when someone follows a link.
  const client = useQueryClient();
  const fromList = items.find(e => e.id === id);
  const single = useQuery({ queryKey: ['effect', id], queryFn: () => api<Listed>('GET', '/api/effects/' + id), enabled: !!id && !fromList && !list.isPending });
  const chosen = id ? (fromList ?? single.data) : wide ? items[0] : undefined;

  const search = params.toString() ? '?' + params : '';
  // Opening from the list adds one step to go back over, and marks it; changing effect after that replaces the step.
  // So Back always leads to the list, however many effects were looked at.
  const open = (e: Listed) => navigate(`/effects/${e.id}${search}`, { replace: !!id, state: id ? location.state : FROM_LIST });
  const close = () => { if (location.state?.fromList) navigate(-1); else navigate('/' + search, { replace: true }); };
  const loadMore = () => { if (list.hasNextPage && !list.isFetching) list.fetchNextPage(); };

  const [full, setFull] = useState(false);
  const stage = wide ? (chosen ? <Stage effect={chosen} idle={full} onFull={() => setFull(true)} />
    : id && single.isError ? <Failed error={single.error}>This effect could not be opened.</Failed>
    : <div className="screen placeholder" />) : null;

  const stopSearch = () => { setTyped(''); if (q) change({ q: '' }); closeSearch(); };
  // Back, or a link, can bring words to search for.
  useEffect(() => { if (q) openSearch(); }, [q, openSearch]);
  const sorting = <Menu plain label="Sort" value={sort} options={SORTS} onPick={v => change({ sort: v })} />;

  return (
    <Frame stage={stage} stageLabel="Playing now" className="discover">
      {searching
        ? <div className="search-bar" role="search">
            <h1 className="hidden">Discover</h1>
            <label className="search"><span className="hidden">Search effects</span>
              <input type="search" placeholder="Search by name or maker" value={typed} maxLength={60} autoFocus={!q} onChange={e => setTyped(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); stopSearch(); } }} /></label>
            <IconButton icon="close" label="Close search" className="quiet" onClick={stopSearch} />
          </div>
        : wide && <h1>Discover</h1>}
      <div className="sorted">
        <Chips label="Category" value={category} onPick={c => change({ category: c })} options={[{ value: '', text: 'All' }, ...categories.map(c => ({ value: c, text: c }))]} />
        {wide && sorting}
      </div>
      <div className={searching ? 'sorted found' : 'hidden'}>
        <p className="soft small" aria-live="polite">
          {list.isPending ? '\u00a0' : list.isError && !items.length ? '' : counted(total, 'effect', 'effects', q)}
        </p>
        {!wide && searching && sorting}
      </div>

      {list.isPending ? <Skeletons />
        : list.isError && !items.length ? <Failed error={list.error} retry={() => list.refetch()}>The effects could not be loaded.</Failed>
        : !items.length ? <Empty q={q} category={category} reset={() => change({ q: '', category: '' })} />
        : <ul className={'grid' + (list.isPlaceholderData ? ' dimmed' : '')}>
            {items.map(e => (
              <li key={e.id}>
                <Card img={e.thumb} title={e.title} current={chosen?.id === e.id} onClick={() => open(e)}
                  onHover={() => !e.built_in && client.prefetchQuery({ queryKey: ['source', e.id, e.version], queryFn: () => api('GET', `/api/effects/${e.id}/source`), staleTime: 60_000 })} />
              </li>
            ))}
          </ul>}

      <div ref={end} className="more">
        {list.isFetchingNextPage ? <Loading>Loading more…</Loading>
          : list.isError && items.length ? <Failed error={list.error} retry={() => list.fetchNextPage()}>More effects could not be loaded.</Failed>
          : list.hasNextPage ? <button type="button" onClick={() => list.fetchNextPage()}>Show more</button>
          : items.length > PAGE ? <p className="soft small">That is all of them.</p> : null}
      </div>

      {wide && full && chosen && (
        <Modal className="stage show" label={chosen.title} onClose={() => setFull(false)}>
          {done => <><IconButton icon="close" label="Close" className="close glass" onClick={() => done()} /><EffectScreen effect={chosen} /><Details effect={chosen} /></>}
        </Modal>
      )}
      {!wide && id && (chosen
        ? <PhoneView effect={chosen} items={items} more={loadMore} onOpen={open} onClose={close} />
        : single.isError ? <Modal className="small-dialog" onClose={close}>{done => <><Failed error={single.error}>This effect could not be opened.</Failed><button type="button" onClick={() => done()}>Close</button></>}</Modal>
        : null)}
    </Frame>
  );
}

/** The preview beside the list. [idle] while the same effect plays full screen, so only one plays. */
const Stage = ({ effect, idle, onFull }: { effect: Listed; idle: boolean; onFull: () => void }) => <><EffectScreen effect={effect} idle={idle} onFull={onFull} /><Details effect={effect} /></>;

/** What an effect is called, who made it, and what can be done with it. */
function Details({ effect, children }: { effect: Listed; children?: ReactNode }) {
  const report = useReport();
  return (
    <div className="info">
      <div>
        <h2>{effect.title}</h2>
        <p className="made soft small">{effect.author ? <span>by {effect.author}{effect.guest && <span className="tag">Guest</span>}</span> : effect.built_in ? <span>Comes with the app</span> : null}{effect.likes > 0 && <Likes n={effect.likes} />}</p>
      </div>
      <div className="row">
        <a className="button main big" href={APP}>Get the app</a>
        {!effect.built_in && <button type="button" className="quiet" onClick={() => report(effect)}>Report</button>}
      </div>
      {children}
    </div>
  );
}

/** A sideways move at least this long, and clearly more sideways than up or down, is a swipe. */
const SWIPE = 60, EDGE = 24;

/** An effect over the whole phone, with the rest of the list as small pictures under it. It stays open while effects change. */
function PhoneView({ effect, items, more, onOpen, onClose }: { effect: Listed; items: Listed[]; more: () => void; onOpen: (e: Listed) => void; onClose: () => void }) {
  const strip = useRef<HTMLUListElement>(null), start = useRef<{ x: number; y: number } | null>(null);
  // An effect from a link may be further down the list than what has loaded: it comes first, with the list after it.
  const at = items.findIndex(e => e.id === effect.id), all = at < 0 ? [effect, ...items] : items, now = Math.max(0, at);

  useEffect(() => {
    const row = strip.current, one = row?.children[now] as HTMLElement | undefined;
    if (row && one) row.scrollLeft = one.offsetLeft - (row.clientWidth - one.offsetWidth) / 2;
    if (now >= all.length - 4) more();
  }, [effect.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const swiped = (e: PointerEvent) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const next = all[now + (dx < 0 ? 1 : -1)];
    if (next) onOpen(next);
  };

  return (
    <Modal className="stage full" label={effect.title} onClose={onClose}>
      {done => <>
        {/* A move that starts at the edge of the screen is the phone's own Back. */}
        <div className="swipe" onPointerDown={e => { start.current = e.isPrimary && e.clientX > EDGE && e.clientX < innerWidth - EDGE ? { x: e.clientX, y: e.clientY } : null; }}
          onPointerUp={swiped} onPointerCancel={() => { start.current = null; }}>
          <EffectScreen effect={effect} />
        </div>
        <IconButton icon="close" label="Close" className="close glass" onClick={() => done()} />
        <Details effect={effect}>
          <ul ref={strip} className="strip" aria-label="More effects" onScroll={e => { const r = e.currentTarget; if (r.scrollLeft + r.clientWidth > r.scrollWidth - 400) more(); }}>
            {all.map(e => (
              <li key={e.id}><button type="button" aria-label={e.title} aria-current={e.id === effect.id ? 'true' : undefined} onClick={() => { if (e.id !== effect.id) onOpen(e); }}><img src={e.thumb} alt="" loading="lazy" draggable={false} /></button></li>
            ))}
          </ul>
        </Details>
      </>}
    </Modal>
  );
}

function useReport() {
  const ask = useAsk(), client = useQueryClient(), guest = useGuest();
  return async (effect: Listed) => {
    const me = await client.fetchQuery(meQuery).catch(() => null);
    if (!me) {
      const how = await ask('Sign in to report', <p>Reports come from an account, so the admin can tell them apart. A guest account is fine.</p>, ['guest', 'Continue as guest'], ['github', 'Sign in with GitHub', true]);
      if (how === 'github') window.location.href = signInHref(window.location.pathname);
      if (how !== 'guest' || !(await guest())) return;
    }
    const reason = { current: '' };
    const yes = await ask(`Report ${effect.title}`, <label className="field">What is wrong with it?<textarea rows={4} maxLength={1000} required onChange={e => { reason.current = e.target.value; }} /></label>, ['send', 'Send report', true]);
    if (!yes) return;
    let answer = 'Thank you. The admin will look at it.';
    try { await api('POST', '/api/reports', { id: effect.id, reason: reason.current }); } catch (e) { answer = (e as Error).message; }
    await ask(answer);
  };
}

const Skeletons = () => (
  <ul className="grid" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <li key={i}><span className="card skeleton"><span /><span className="line" /></span></li>)}</ul>
);

const Empty = ({ q, category, reset }: { q: string; category: string; reset: () => void }) => (
  <div className="state">
    <p><strong>No effects match{q ? ` “${q}”` : ''}{category ? ` in ${category}` : ''}.</strong></p>
    <p className="soft">Try other words, or look in every category.</p>
    <button type="button" onClick={reset}>Show all effects</button>
  </div>
);
