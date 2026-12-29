import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { dropLeaveGuard, mayLeave } from '../lib/leave';
import { signInHref, useMe } from '../lib/queries';
import { useWide } from '../lib/useWide';
import { useForget } from './Account';
import { Modal, useAsk } from './Dialog';
import { Icon } from './Icon';
import { APP } from './Shell';

/** The account button and its menu. On a phone it also holds the pages that do not fit the bottom bar, signed in or not. */
export function AccountMenu() {
  const me = useMe(), client = useQueryClient(), navigate = useNavigate(), { pathname } = useLocation(), ask = useAsk(), wide = useWide(), forget = useForget();
  const [open, setOpen] = useState(false);
  const person = me.data;

  const signOut = async () => {
    if (!(await mayLeave(ask))) return;
    if (person?.guest && !(await ask('Leave the guest account?', <p>A guest account lives only in this browser. Once you leave, you cannot come back to it, and its drafts are out of reach. Sign in with GitHub first to keep them.</p>, ['yes', 'Leave anyway', true]))) return;
    dropLeaveGuard();
    await api('POST', '/api/auth/signout').catch(() => {});
    client.clear();
    navigate('/');
  };

  if (me.isPending) return <span className="avatar skeleton-text" aria-hidden="true" />;
  if (!person && wide) return <a className="button" href={signInHref(pathname)} aria-label="Sign in with GitHub">Sign in</a>;
  return (
    <>
      <button type="button" className="avatar" aria-label={person ? `Account, ${person.username}` : 'Account'} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {person ? person.username.charAt(0).toUpperCase() : <Icon name="person" />}
      </button>
      {open && (
        <Modal light className="menu-panel" label="Account" onClose={value => { setOpen(false); if (value === 'out') signOut(); if (value === 'delete') forget(); }}>
          {done => (
            <>
              {person && <p className="who"><strong>{person.username}</strong>{person.guest && <span className="soft small">Guest, in this browser only</span>}</p>}
              {(!person || person.guest) && <a className="button main" href={signInHref(pathname)}>Sign in with GitHub</a>}
              <nav aria-label="More pages">
                {!wide && <Link to="/guide" onClick={() => done()}>Guide</Link>}
                <a href={APP}>Get the app</a>
                <Link to="/terms" onClick={() => done()}>Terms</Link>
                <Link to="/privacy" onClick={() => done()}>Privacy</Link>
              </nav>
              {person && <>
                <hr />
                <button type="button" className="item" onClick={() => done('out')}>{person.guest ? 'Leave guest account' : 'Sign out'}</button>
                <button type="button" className="item bad" onClick={() => done('delete')}>Delete my account</button>
              </>}
            </>
          )}
        </Modal>
      )}
    </>
  );
}
