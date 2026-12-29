import { useQueryClient } from '@tanstack/react-query';
import { Component, Suspense, useEffect, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useRouteError } from 'react-router';
import { api } from '../lib/api';
import { looksStale, reloadForNewVersion } from '../lib/fresh';
import { light } from '../lib/glow';
import { dropLeaveGuard, mayLeave } from '../lib/leave';
import { signInHref, useMe } from '../lib/queries';
import { Loading } from './bits';
import { useAsk } from './Dialog';

const APP = 'https://play.google.com/store/apps/details?id=com.farih.chargealarm';
export { APP };

export function Shell() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  // Links from before the site was one app point at /#effect.
  useEffect(() => { if (pathname === '/' && /^#[a-z][a-z0-9]*$/.test(hash)) navigate('/effects/' + hash.slice(1), { replace: true }); }, [pathname, hash, navigate]);
  useEffect(() => { light(null); }, [pathname]);
  const wide = pathname === '/studio';
  return (
    <>
      <Header />
      <Boundary key={pathname}>
        <Suspense fallback={<main><Loading /></main>}>
          <Outlet />
        </Suspense>
      </Boundary>
      {!wide && <Footer />}
    </>
  );
}

function Header() {
  const me = useMe(), client = useQueryClient(), navigate = useNavigate(), { pathname } = useLocation(), ask = useAsk();
  const signOut = async () => {
    if (!(await mayLeave(ask))) return;
    if (me.data?.guest && !(await ask('Leave the guest account?', <p>A guest account lives only in this browser. Once you leave, you cannot come back to it, and its drafts are out of reach. Sign in with GitHub first to keep them.</p>, ['yes', 'Leave anyway', true]))) return;
    dropLeaveGuard();
    await api('POST', '/api/auth/signout').catch(() => {});
    client.clear();
    navigate('/');
  };
  return (
    <header id="top">
      <Link className="brand" to="/"><img src="/icon.svg" alt="" width={36} height={36} /><span>Battery Alarm <span>Effects Studio</span></span></Link>
      <nav aria-label="Pages">
        <NavLink to="/" end>Discover</NavLink>
        <NavLink to="/studio">Build</NavLink>
        <NavLink to="/guide">Guide</NavLink>
        {me.data?.admin && <NavLink to="/admin">Admin</NavLink>}
      </nav>
      <div className="account">
        {me.isPending ? <span className="skeleton-text" aria-hidden="true" />
          : me.data ? <>
              <span className="soft small">{me.data.username}{me.data.guest && <span className="tag">Guest</span>}</span>
              {me.data.guest && <a className="button quiet small" href={signInHref(pathname)}>Sign in with GitHub</a>}
              <button type="button" className="small" onClick={signOut}>{me.data.guest ? 'Leave' : 'Sign out'}</button>
            </>
          : <a className="button" href={signInHref(pathname)} aria-label="Sign in with GitHub">Sign in</a>}
      </div>
    </header>
  );
}

const Footer = () => (
  <footer>
    <a href={APP}>Get the app</a>
    <Link to="/terms">Terms</Link> <Link to="/privacy">Privacy</Link>
  </footer>
);

/** Catches a page that breaks, so the rest of the site keeps working, and offers to try again. */
class Boundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  componentDidCatch(error: unknown) { if (looksStale(error)) reloadForNewVersion(); }
  render() {
    return this.state.error ? <main><Broken error={this.state.error} retry={() => this.setState({ error: null })} /></main> : this.props.children;
  }
}

function Broken({ error, retry }: { error: unknown; retry: () => void }) {
  const stale = looksStale(error);
  return (
    <div className="state failed" role="alert">
      <h1>{stale ? 'A newer version of the site is out' : 'This page stopped working'}</h1>
      <p className="soft">{stale ? 'Reload to get it. Nothing you saved is lost.' : (error as Error)?.message || 'Something went wrong.'}</p>
      <div className="row">
        {!stale && <button type="button" className="main" onClick={retry}>Try again</button>}
        <button type="button" className={stale ? 'main' : ''} onClick={() => location.reload()}>Reload the page</button>
      </div>
    </div>
  );
}

export function RouteFailed() {
  const error = useRouteError();
  useEffect(() => { if (looksStale(error)) reloadForNewVersion(); }, [error]);
  return <main><Broken error={error} retry={() => location.reload()} /></main>;
}
