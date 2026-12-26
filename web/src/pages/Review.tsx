import { useQueries } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Choice, Face, Failed, Loading } from '../components/bits';
import { Modal, useAsk } from '../components/Dialog';
import { api, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { createPlayer, type Player } from '../lib/player.js';
import { signInHref, useLibrary, useMe } from '../lib/queries';

interface Submission { number: number; id: string; manifest: Manifest; glsl: string; created_at: string; username: string; github_id: string; guest: boolean; published_source: string | null }
interface Report { number: number; id: string; reason: string; created_at: string; reporter: string | null; title: string | null; author: string | null; author_id: string | null }
interface Published { id: string; version: number; entry: { title: string; thumb: string }; author: string | null }
interface Blocked { github_id: string; username: string }

const when = (t: string) => new Date(t).toLocaleString();

export default function Review() {
  const me = useMe();
  if (me.isPending) return <main><Loading /></main>;
  if (!me.data?.admin) return (
    <main><h1>Only the admin can review effects</h1>
      {me.data ? <p>You are signed in as {me.data.username}.</p> : <a className="button main" href={signInHref('/admin')}>Sign in with GitHub</a>}</main>
  );
  return <Queue myId={me.data.githubId} />;
}

function Queue({ myId }: { myId: string }) {
  const ask = useAsk();
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const [open, setOpen] = useState<Submission | null>(null);
  const [subs, live, told, people] = useQueries({ queries: [
    { queryKey: ['admin', 'submissions'], queryFn: () => api<Submission[]>('GET', '/api/admin/submissions') },
    { queryKey: ['discover'], queryFn: () => api<Published[]>('GET', '/api/discover') },
    { queryKey: ['admin', 'reports'], queryFn: () => api<Report[]>('GET', '/api/admin/reports') },
    { queryKey: ['admin', 'people'], queryFn: () => api<Blocked[]>('GET', '/api/admin/people') },
  ] });
  const all = [subs, live, told, people];
  const refresh = () => Promise.all(all.map(q => q.refetch()));
  const say = (text: string, bad = false) => setMessage([text, bad]);
  const act = async (text: string, job: () => Promise<unknown>) => { try { await job(); say(text); } catch (e) { say((e as Error).message, true); } await refresh(); };
  const unpublish = async (id: string, title: string) => {
    if (await ask(`Unpublish ${title}?`, <p>It disappears from this site and from the list in the app. Phones that installed it keep it.</p>, ['yes', 'Unpublish', true]))
      act(`${title} is unpublished.`, () => api('POST', '/api/admin/unpublish', { id }));
  };
  const block = async (githubId: string, name: string) => {
    if (!(await ask(`Block ${name}?`, <p>They can no longer make or submit effects, and what they have waiting is withdrawn. What is published stays until you unpublish it.</p>, ['yes', 'Block', true]))) return false;
    await act(`${name} is blocked.`, () => api('POST', `/api/admin/people/${githubId}/block`, { blocked: true }));
    return true;
  };
  const failed = all.find(q => q.isError);
  if (all.some(q => q.isPending)) return <main><Loading>Loading the review queue…</Loading></main>;
  if (failed) return <main><Failed error={failed.error} retry={refresh}>The review queue could not be loaded.</Failed></main>;
  const none = (text: string) => <p className="soft">{text}</p>;

  return (
    <main className="review">
      <h1>Review</h1>
      <p aria-live="polite" className={message[1] ? 'bad' : ''}>{message[0]}</p>
      <section><h2>Waiting for review</h2>
        {subs.data!.length ? subs.data!.map(s => (
          <div className="entry" key={s.number}>
            <div><strong>{s.manifest.title}</strong><p className="soft small">by {s.username}{s.guest && <span className="tag">Guest</span>}, {when(s.created_at)}{s.published_source ? ', an update' : ''}</p></div>
            <button type="button" className="main" onClick={() => setOpen(s)}>Review</button>
          </div>)) : none('Nothing is waiting.')}
      </section>
      <section><h2>Reports</h2>
        {told.data!.length ? told.data!.map(r => (
          <div className="entry" key={r.number}>
            <div><strong>{r.title || r.id}</strong><p>{r.reason}</p><p className="soft small">from {r.reporter || 'someone'}, {when(r.created_at)}</p></div>
            <div className="row">
              {r.title && <button type="button" onClick={() => unpublish(r.id, r.title!)}>Unpublish</button>}
              {r.author_id && r.author_id !== myId && <button type="button" onClick={() => block(r.author_id!, r.author ?? 'this person')}>Block {r.author}</button>}
              <button type="button" onClick={() => act('The report is closed.', () => api('POST', `/api/admin/reports/${r.number}/close`))}>Close report</button>
            </div>
          </div>)) : none('No open reports.')}
      </section>
      <section><h2>Published</h2>
        {live.data!.length ? live.data!.map(e => (
          <div className="entry" key={e.id}>
            <img src={'/' + e.entry.thumb} alt="" loading="lazy" />
            <div><strong>{e.entry.title}</strong><p className="soft small">version {e.version}{e.author ? ', by ' + e.author : ''}</p></div>
            <button type="button" onClick={() => unpublish(e.id, e.entry.title)}>Unpublish</button>
          </div>)) : none('Nothing is published.')}
      </section>
      <section><h2>Blocked people</h2>
        {people.data!.length ? people.data!.map(p => (
          <div className="entry" key={p.github_id}>
            <div><strong>{p.username || `account ${p.github_id}`}</strong></div>
            <button type="button" onClick={() => act('Unblocked.', () => api('POST', `/api/admin/people/${p.github_id}/block`, { blocked: false }))}>Unblock</button>
          </div>)) : none('Nobody.')}
      </section>
      {open && <Check s={open} onClose={() => setOpen(null)} block={block} done={async (text, bad) => { say(text, bad); await refresh(); }} />}
    </main>
  );
}

function Check({ s, onClose, block, done }: { s: Submission; onClose: () => void; block: (id: string, name: string) => Promise<boolean>; done: (text: string, bad?: boolean) => Promise<void> }) {
  const library = useLibrary();
  const host = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  const [note, setNote] = useState<[string, boolean]>(['Read the code first. A bad effect can freeze this page once it plays.', false]);
  const [canApprove, setCanApprove] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [low, setLow] = useState(0), [live, setLive] = useState(1);
  const [reason, setReason] = useState('');
  useEffect(() => { if (player.current) Object.assign(player.current.state, { live, kind: low, percent: low ? 20 : 80 }); }, [live, low, playing]);
  useEffect(() => () => { loop.current?.stop(); player.current?.destroy(); }, []);
  const stop = (text: string) => { setCanApprove(false); setNote([text, true]); };

  const play = () => {
    if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); return; }
    const canvas = document.createElement('canvas');
    host.current!.append(canvas);
    const made = library.data && createPlayer(canvas, library.data);
    if (!made) return stop('This browser has no WebGL2, so it cannot check effects.');
    const r = made.load(s.manifest, s.glsl);
    if (!r.ok) { made.destroy(); return stop('It does not run: ' + r.errors.map(e => (e.line ? `line ${e.line}: ` : '') + e.text).join('; ')); }
    player.current = made;
    loop.current = animate(made, canvas);
    loop.current.playing = true; setPlaying(true);
    loop.current.onlost = () => stop('It was too heavy and the graphics stopped. Better not to approve it.');
    setNote(['It runs. Look for fast flashing, and check that the text stays readable.', false]);
    setCanApprove(true);
  };
  const finish = async (close: () => void, text: string, job: () => Promise<unknown>) => {
    setCanApprove(false);
    try { await job(); close(); await done(text); } catch (e) {
      if ((e as { code?: string }).code === 'gone') { close(); await done((e as Error).message, true); return; }
      stop((e as Error).message); setCanApprove(!!loop.current && !player.current?.lost());
    }
  };

  return (
    <Modal onClose={onClose} label={s.manifest.title}>
      {close => <>
        <div className="detail">
          <div>
            <div className="screen"><div ref={host} className="layer" /><Face dim={s.manifest.dimCenter} /></div>
            <p />
            <div className="row">
              <button type="button" onClick={play} disabled={library.isPending}>{playing ? 'Pause' : 'Play'}</button>
              <Choice label="Alarm" options={[[0, 'Charged'], [1, 'Low battery']]} value={low} onPick={setLow} />
              <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} />
            </div>
          </div>
          <div>
            <h1>{s.manifest.title}</h1>
            <p className="soft">{s.manifest.category}, by {s.username}{s.guest && <span className="tag">Guest</span>}</p>
            <p className={'small ' + (note[1] ? 'bad' : 'soft')} aria-live="polite">{note[0]}</p>
            <div className="row">
              <button type="button" className="main" disabled={!canApprove} onClick={() => finish(close, `${s.manifest.title} is published.`, async () => api('POST', `/api/admin/submissions/${s.number}/approve`, { picture: await player.current!.picture() }))}>Approve and publish</button>
              <button type="button" onClick={async () => { if (await block(s.github_id, s.username)) close(); }}>Block this person</button>
            </div>
            <p />
            <label className="field">Or say why not<textarea rows={3} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
            <div className="row">
              <button type="button" onClick={() => reason.trim() ? finish(close, `${s.manifest.title} was rejected.`, () => api('POST', `/api/admin/submissions/${s.number}/reject`, { note: reason })) : stop('Write a short note, so they know what to change.')}>Reject</button>
              <button type="button" onClick={() => close()}>Close</button>
            </div>
          </div>
        </div>
        <h2>{s.published_source ? 'Changes from the published version' : 'Code'}</h2>
        <Code s={s} />
      </>}
    </Modal>
  );
}

function Code({ s }: { s: Submission }) {
  const now = s.glsl.split('\n'), old = s.published_source?.split('\n');
  if (!old || old.length * now.length > 4e6) return <pre className="code source">{now.map((l, i) => <span key={i}>{l}</span>)}</pre>;
  // Longest common lines, so only real changes are marked.
  const n = old.length, m = now.length, best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = old[i] === now[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const all: [string, string][] = [];
  for (let i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && old[i] === now[j]) { all.push(['  ' + now[j], '']); i++; j++; }
    else if (j < m && (i >= n || best[i][j + 1] >= best[i + 1][j])) all.push(['+ ' + now[j++], 'add']);
    else all.push(['- ' + old[i++], 'del']);
  }
  return <pre className="code source">{all.map(([t, k], i) => <span key={i} className={k}>{t}</span>)}</pre>;
}
