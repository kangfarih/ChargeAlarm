import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { Loading } from '../components/bits';
import { signInHref, useMe } from '../lib/queries';
import { Categories } from './admin/Categories';
import { Defaults } from './admin/Defaults';
import { Drafts } from './admin/Drafts';
import { People } from './admin/People';
import { SaidContext, type Said } from './admin/parts';
import { PublishedEffects } from './admin/Published';
import { Queue } from './admin/Queue';

/** Links from when the Admin page was one address with ?tab=. */
const OLD: Record<string, string> = { drafts: '/admin/library/drafts', published: '/admin/library/published', categories: '/admin/library/categories', blocked: '/admin/people' };

export default function Admin() {
  const me = useMe(), { pathname, search } = useLocation(), path = useParams()['*'] ?? '';
  const [said, say] = useState<Said | null>(null), message = useMemo(() => ({ said, say }), [said]);
  useEffect(() => { document.title = 'Admin - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  // The lists also refresh when the window only got the focus back; the query library notices just a changed tab.
  const client = useQueryClient();
  useEffect(() => {
    const again = () => { client.refetchQueries({ queryKey: ['admin'], type: 'active', stale: true }); };
    addEventListener('focus', again);
    return () => removeEventListener('focus', again);
  }, [client]);
  if (me.isPending) return <main><Loading /></main>;
  if (!me.data?.admin) return (
    <main><h1>Only the admin can open this page</h1>
      {/* Signing in comes back to a list or a waiting effect; the server knows no longer addresses than those. */}
      {me.data ? <p>You are signed in as {me.data.username}. <Link to="/">Go to Discover</Link></p> : <a className="button main" href={signInHref(pathname.split('/').slice(0, 4).join('/'))}>Sign in with GitHub</a>}</main>
  );

  const old = new URLSearchParams(search), tab = old.get('tab'), q = old.get('q') ?? '';
  if (tab !== null) {
    const to = OLD[tab] ?? '/admin', category = tab === 'categories' && old.get('maker');
    return <Navigate replace to={to + (category ? '/' + encodeURIComponent(category) : '') + (q ? '?q=' + encodeURIComponent(q) : '')} />;
  }
  const myId = me.data.githubId, [group = '', a = '', b = '', c = '', d = ''] = path.split('/').filter(Boolean);
  const page = !group ? <Queue key="queue" myId={myId} q={q} />
    : (group === 'review' || group === 'reports') && /^\d{1,9}$/.test(a) && (!b || (b === 'edit' && group === 'review')) ? <Queue key="queue" myId={myId} q={q} open={`${group}/${a}`} edit={!!b} />
    : group === 'library' && a === 'published' ? <PublishedEffects id={b} q={q} />
    : group === 'library' && a === 'drafts' && (!b || c) ? <Drafts myId={myId} q={q} open={b && `${b}/${c}`} edit={d === 'edit'} />
    : group === 'library' && a === 'categories' ? <Categories name={b} q={q} />
    : group === 'library' && a === 'defaults' ? <Defaults picking={b === 'effects'} q={q} />
    : group === 'library' && !a ? <Navigate replace to="/admin/library/published" />
    : group === 'people' ? <People q={q} /> : <Navigate replace to="/admin" />;
  return <SaidContext.Provider value={message}>{page}</SaidContext.Provider>;
}
