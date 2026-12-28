import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Card, Chips, counted, Frame, Menu, PageHead, Tools, useFilters, useTyped } from '../components/Browse';
import { Failed, Likes, Loading } from '../components/bits';
import { Modal, useAsk } from '../components/Dialog';
import { EffectScreen } from '../components/EffectScreen';
import { APP } from '../components/Shell';
import { api, SORTS, type Listed, type Page, type Sort } from '../lib/api';
import { light } from '../lib/glow';
import { meQuery, signInHref, useCategories } from '../lib/queries';
import { useGuest } from '../lib/useGuest';
import { useWide } from '../lib/useWide';

const PAGE = 24;

export function Discover() {
  const [params] = useSearchParams();
  const { id } = useParams();
  const navigate = useNavigate();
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
  useEffect(() => { if (!chosen) light(null); }, [chosen]);

  const search = params.toString() ? '?' + params : '';
  const open = (e: Listed) => navigate(`/effects/${e.id}${search}`, { replace: wide && !!id });
  const close = () => navigate('/' + search);

  const stage = wide ? (chosen ? <Stage effect={chosen} key={chosen.id} />
    : id && single.isError ? <Failed error={single.error}>This effect could not be opened.</Failed>
    : <div className="screen placeholder" />) : null;

  return (
    <Frame stage={stage} stageLabel="Playing now" className="discover">
      <PageHead title="Explore effects" lead="Effects people made for the alarm, and the ones the app comes with.">
        <Link className="button main" to="/studio">Make your own</Link>
      </PageHead>
      <Tools label="Search effects" placeholder="Search by name or maker" value={typed} onChange={setTyped}>
        <Menu label="Sort" value={sort} options={SORTS} onPick={v => change({ sort: v })} />
      </Tools>
      <Chips label="Category" value={category} onPick={c => change({ category: c })} options={[{ value: '', text: 'All' }, ...categories.map(c => ({ value: c, text: c }))]} />
      <p className="soft small count" aria-live="polite">
        {list.isPending ? '\u00a0' : list.isError && !items.length ? '' : counted(total, 'effect', 'effects', q) + (list.isFetching && !list.isFetchingNextPage ? ' · updating' : '')}
      </p>

      {list.isPending ? <Skeletons />
        : list.isError && !items.length ? <Failed error={list.error} retry={() => list.refetch()}>The effects could not be loaded.</Failed>
        : !items.length ? <Empty q={q} category={category} reset={() => change({ q: '', category: '' })} />
        : <ul className={'grid' + (list.isPlaceholderData ? ' dimmed' : '')}>
            {items.map(e => (
              <li key={e.id}>
                <Card img={e.thumb} title={e.title} current={chosen?.id === e.id} onClick={() => open(e)}
                  aside={e.likes > 0 && <Likes n={e.likes} />}
                  sub={e.author ? `by ${e.author}` : e.built_in ? 'In the app' : (e.categories ?? [e.category]).join(', ')}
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

      {!wide && id && (chosen
        ? <Modal className="stage full" label={chosen.title} onClose={close} key={chosen.id}>
            {done => <><Stage effect={chosen} /><button type="button" className="close" aria-label="Close" onClick={() => done()}>{'\u2715'}</button></>}
          </Modal>
        : single.isError ? <Modal className="small-dialog" onClose={close}>{done => <><Failed error={single.error}>This effect could not be opened.</Failed><button type="button" onClick={() => done()}>Close</button></>}</Modal>
        : null)}
    </Frame>
  );
}

function Stage({ effect }: { effect: Listed }) {
  const report = useReport();
  return (
    <>
      <EffectScreen effect={effect} />
      <div className="info">
        <div className="title"><h2>{effect.title}</h2>{effect.likes > 0 && <Likes n={effect.likes} />}</div>
        <p className="soft small">{effect.author ? <>by {effect.author}{effect.guest && <span className="tag">Guest</span>}</> : effect.built_in ? 'Comes with the app' : ''} · {(effect.categories ?? [effect.category]).join(', ')}</p>
        <div className="row">
          <a className="button main" href={APP}>Get the app</a>
          {!effect.built_in && <button type="button" className="quiet" onClick={() => report(effect)}>Report</button>}
        </div>
      </div>
    </>
  );
}

function useReport() {
  const ask = useAsk(), client = useQueryClient(), guest = useGuest();
  return async (effect: Listed) => {
    const me = await client.fetchQuery(meQuery).catch(() => null);
    if (!me) {
      const how = await ask('Sign in to report', <p>Reports come from an account, so the admin can tell them apart. A guest account is fine.</p>, ['guest', 'Continue as guest'], ['github', 'Sign in with GitHub', true]);
      if (how === 'github') location.href = signInHref(location.pathname);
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
