import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, type Listed } from '../lib/api';
import { meQuery, signInHref, useMine } from '../lib/queries';
import { useGuest } from '../lib/useGuest';
import { useWide } from '../lib/useWide';
import { Modal, useAsk } from './Dialog';
import { IconButton } from './Icon';
import { APP } from './Shell';

/** What can be done with an effect: use it, remix it when it is the app's or your own, share it, report someone else's. */
export function EffectActions({ effect }: { effect: Listed }) {
  const wide = useWide(), mine = useMine().includes(effect.id), report = useReport();
  const [open, setOpen] = useState<'use' | 'more' | 'link' | null>(null);
  const { copied, share } = useShare(effect, () => setOpen('link'));
  const remix = effect.built_in || mine, others = !effect.built_in && !mine;
  const close = () => setOpen(null);
  return (
    <>
      <div className="row actions">
        <button type="button" className="main big" onClick={() => setOpen('use')}>Use in the app</button>
        {remix && <Link className={wide ? 'button quiet' : 'button'} to={'/studio?from=' + effect.id}>Remix</Link>}
        {wide ? <button type="button" className="quiet" onClick={share}>{copied ? 'Copied' : 'Share'}</button>
          : <IconButton icon={copied ? 'admin' : 'share'} label={copied ? 'Link copied' : 'Share'} onClick={share} />}
        {others && (wide ? <button type="button" className="quiet" onClick={() => report(effect)}>Report</button>
          : <IconButton icon="more" label="More" onClick={() => setOpen('more')} />)}
        <span className="hidden" aria-live="polite">{copied ? 'Link copied' : ''}</span>
      </div>

      {open === 'use' && <Modal light className="small-dialog sheet" label="Find it in the app" onClose={close}>{done => <>
        <h2>Find it in the app</h2>
        {/* The app has no search, so its category is part of the way there. */}
        <p>{wide ? 'On your phone, open' : 'Open'} Battery Alarm, then <strong>Effects</strong>, <strong>{effect.categories?.[0] ?? effect.category}</strong>, <strong>{effect.title}</strong>.</p>
        <div className="row end">
          <button type="button" className="quiet" onClick={() => done()}>Done</button>
          <a className="button main big" href={APP}>Get the app</a>
        </div>
      </>}</Modal>}

      {open === 'more' && <Modal light className="menu-panel" label="More" onClose={value => { close(); if (value === 'report') report(effect); }}>{done =>
        <button type="button" className="item" onClick={() => done('report')}>Report this effect</button>}</Modal>}

      {open === 'link' && <Modal light className="small-dialog sheet" label="Share this link" onClose={close}>{done => <>
        <h2>Share this link</h2>
        <label className="field">Your browser did not let the site copy it, so copy it from here.
          <input readOnly autoFocus value={linkTo(effect)} onFocus={e => { const field = e.target; requestAnimationFrame(() => field.select()); }} /></label>
        <div className="row end"><button type="button" className="main" onClick={() => done()}>Done</button></div>
      </>}</Modal>}
    </>
  );
}

const linkTo = (effect: Listed) => `${location.origin}/effects/${effect.id}`;

/** The phone's own share sheet on a touch screen; anywhere else, the link is copied, and [refused] is told when that fails. */
function useShare(effect: Listed, refused: () => void) {
  const [copied, setCopied] = useState(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const share = async () => {
    const url = linkTo(effect);
    if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
      try { return await navigator.share({ title: effect.title, url }); } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); } catch { return refused(); }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  return { copied, share };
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
