import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useRouteError } from 'react-router';
import { looksStale, reloadForNewVersion } from '../lib/fresh';
import { useMe } from '../lib/queries';
import { useWide } from '../lib/useWide';
import { AccountMenu } from './AccountMenu';
import { Loading } from './bits';
import { Icon, IconButton } from './Icon';

const APP = 'https://play.google.com/store/apps/details?id=com.farih.chargealarm';
export { APP };

/** What Discover shares with the top bar: whether its search is open. */
export interface SearchContext { searching: boolean; openSearch: () => void; closeSearch: () => void }
export const useSearchBar = () => useOutletContext<SearchContext>();

export function Shell() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  // Links from before the site was one app point at /#effect.
  useEffect(() => { if (pathname === '/' && /^#[a-z][a-z0-9]*$/.test(hash)) navigate('/effects/' + hash.slice(1), { replace: true }); }, [pathname, hash, navigate]);
  const discover = pathname === '/' || pathname.startsWith('/effects/');

  const [searching, setSearching] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null), refocus = useRef(false);
  const openSearch = useCallback(() => setSearching(true), []);
  const closeSearch = useCallback(() => { refocus.current = true; setSearching(false); }, []);
  useEffect(() => { if (!discover) setSearching(false); }, [discover]);
  // The icon may be out of the page while search is open, so the focus goes back once it is there again.
  useEffect(() => { if (!searching && refocus.current) { refocus.current = false; searchButton.current?.focus(); } }, [searching]);
  const context = useMemo<SearchContext>(() => ({ searching, openSearch, closeSearch }), [searching, openSearch, closeSearch]);

  return (
    <>
      <Header discover={discover} searching={searching} openSearch={openSearch} searchButton={searchButton} />
      {/* Discover stays as it is while effects are opened in it; any other page starts afresh. */}
      <Boundary key={discover ? 'discover' : pathname}>
        <Suspense fallback={<main><Loading /></main>}>
          <Outlet context={context} />
        </Suspense>
      </Boundary>
      {pathname !== '/studio' && <Footer />}
      <BottomBar discover={discover} />
    </>
  );
}

const here = (on: boolean) => (on ? 'page' as const : undefined);

function Header({ discover, searching, openSearch, searchButton }: { discover: boolean; searching: boolean; openSearch: () => void; searchButton: RefObject<HTMLButtonElement | null> }) {
  const me = useMe(), wide = useWide();
  // On a phone the search field takes the whole bar; Discover draws it.
  if (!wide && discover && searching) return null;
  return (
    <header id="top">
      {!wide && discover ? <h1>Discover</h1>
        : <Link className="brand" to="/" aria-label="Battery Alarm Effects Studio"><img src="/icon.svg" alt="" width={28} height={28} />{!wide && <span>Effects Studio</span>}</Link>}
      {wide && <nav aria-label="Pages">
        <Link to="/" aria-current={here(discover)}>Discover</Link>
        <NavLink to="/studio">Build</NavLink>
        <NavLink to="/guide">Guide</NavLink>
        {me.data?.admin && <NavLink to="/admin">Admin</NavLink>}
      </nav>}
      <div className="account">
        {discover && !searching && <IconButton ref={searchButton} icon="search" label="Search effects" className="quiet" onClick={openSearch} />}
        <AccountMenu />
      </div>
    </header>
  );
}

/** The main pages, under the thumb. The styles show it on a phone only, and hide it while an effect is being edited or checked. */
function BottomBar({ discover }: { discover: boolean }) {
  const me = useMe(), wide = useWide();
  if (wide) return null;
  return (
    <nav id="tabs" aria-label="Pages">
      <Link to="/" aria-current={here(discover)}><Icon name="discover" size={22} />Discover</Link>
      <NavLink to="/studio"><Icon name="build" size={22} />Build</NavLink>
      {me.data?.admin && <NavLink to="/admin"><Icon name="admin" size={22} />Admin</NavLink>}
    </nav>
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
