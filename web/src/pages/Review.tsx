import { useQueries } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Card, Chips, counted, Frame, glowColor, matches, Menu, PageHead, Tools, useFilters, useTyped } from '../components/Browse';
import { Choice, Failed, Loading } from '../components/bits';
import { useAsk } from '../components/Dialog';
import { NameField, standard, useWorkbench, type WorkDraft } from '../components/Workbench';
import { api, type Library, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { light } from '../lib/glow';
import { createPlayer, type Player } from '../lib/player.js';
import { pictureOf } from '../lib/thumbs';
import { migrateEffect, readControls } from '../../shared/params.mjs';
import { heavyCode } from '../../shared/rules.mjs';
import { signInHref, useLibrary, useMe } from '../lib/queries';

interface Submission { number: number; id: string; manifest: Manifest; glsl: string; created_at: string; username: string; github_id: string; guest: boolean; published_source: string | null; edited?: boolean }
interface Draft { id: string; manifest: Manifest; glsl: string; revision: number; updated_at: string; github_id: string; username: string | null; guest: boolean }
interface Report { number: number; id: string; reason: string; created_at: string; reporter: string | null; title: string | null; author: string | null; author_id: string | null }
interface Published { id: string; version: number; entry: { title: string; thumb: string; category?: string }; author: string | null; guest?: boolean; published_at?: string | null }
interface Blocked { github_id: string; username: string }

const when = (t: string) => new Date(t).toLocaleString();
const TABS = [['waiting', 'Waiting'], ['drafts', 'Saved drafts'], ['reports', 'Reports'], ['published', 'Published'], ['categories', 'Categories'], ['blocked', 'Blocked people']] as const;
interface Sorted { id: string; title: string; thumb: string; built_in: boolean; categories: string[] }
interface CategoryData { categories: string[]; effects: Sorted[] }
type Tab = typeof TABS[number][0];
const MAKERS = [['', 'Anyone'], ['guest', 'Guests'], ['github', 'GitHub accounts']] as const;
const ORDER = [['oldest', 'Oldest first'], ['newest', 'Newest first']] as const;
const NAMED = [['name', 'A to Z'], ['newest', 'Newest first']] as const;

export default function Review() {
  const me = useMe();
  useEffect(() => { document.title = 'Admin - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  if (me.isPending) return <main><Loading /></main>;
  if (!me.data?.admin) return (
    <main><h1>Only the admin can open this page</h1>
      {me.data ? <p>You are signed in as {me.data.username}.</p> : <a className="button main" href={signInHref('/admin')}>Sign in with GitHub</a>}</main>
  );
  return <Queue myId={me.data.githubId} />;
}

function Queue({ myId }: { myId: string }) {
  const ask = useAsk();
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const [open, setOpen] = useState<Submission | null>(null);
  // The admin revising someone's code: a saved draft, or an effect waiting for review.
  const [editing, setEditing] = useState<{ draft: Draft } | { sub: Submission } | null>(null);
  const [picked, setPicked] = useState('');
  const [f, change] = useFilters({ tab: 'waiting', q: '', maker: '', sort: '' }, { tab: TABS.map(([t]) => t) });
  const tab = f.tab as Tab;
  const [typed, setTyped] = useTyped(f.q, v => change({ q: v }), 150);
  const library = useLibrary();   // the shared shader code, to draw pictures of drafts
  const [subs, drafts, live, told, people, sorted] = useQueries({ queries: [
    { queryKey: ['admin', 'submissions'], queryFn: () => api<Submission[]>('GET', '/api/admin/submissions') },
    { queryKey: ['admin', 'drafts'], queryFn: () => api<Draft[]>('GET', '/api/admin/drafts') },
    { queryKey: ['discover'], queryFn: () => api<Published[]>('GET', '/api/discover') },
    { queryKey: ['admin', 'reports'], queryFn: () => api<Report[]>('GET', '/api/admin/reports') },
    { queryKey: ['admin', 'people'], queryFn: () => api<Blocked[]>('GET', '/api/admin/people') },
    { queryKey: ['admin', 'categories'], queryFn: () => api<CategoryData>('GET', '/api/admin/categories') },
  ] });
  const all = [subs, drafts, live, told, people, sorted];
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
  useEffect(() => { light(null); }, [tab]);
  const failed = all.find(q => q.isError);
  if (all.some(q => q.isPending)) return <main><Loading>Loading the review queue…</Loading></main>;
  if (failed) return <main><Failed error={failed.error} retry={refresh}>The review queue could not be loaded.</Failed></main>;
  if (editing && 'draft' in editing) {
    const d = editing.draft;
    return <AdminEditor title={d.manifest.title} lead={<>by {d.username || `account ${d.github_id}`}{d.guest && <span className="tag">Guest</span>} · saved draft</>}
      draft={{ id: d.id, manifest: d.manifest, glsl: d.glsl, revision: d.revision }} history={`/api/admin/drafts/${d.github_id}/${d.id}`}
      back="Saved drafts" onClose={async () => { setEditing(null); await refresh(); }}
      onSave={async w => {
        const r = await api<{ revision: number }>('PUT', `/api/admin/drafts/${d.github_id}/${d.id}`, { manifest: w.manifest, glsl: w.glsl, revision: d.revision });
        Object.assign(d, { manifest: w.manifest, glsl: w.glsl, revision: r.revision });
        w.revision = r.revision; w.by_admin = true;
        return 'Saved in their draft. It stays theirs, and their version before it is in its history.';
      }} />;
  }
  if (editing) {
    const sub = editing.sub;
    // The author's draft holds the earlier saves; its revision is not known here, so any number lists them.
    return <AdminEditor title={sub.manifest.title} lead={<>by {sub.username}{sub.guest && <span className="tag">Guest</span>} · waiting for review</>}
      draft={{ id: sub.id, manifest: sub.manifest, glsl: sub.glsl, revision: 1 }} history={`/api/admin/drafts/${sub.github_id}/${sub.id}`}
      back="Check it" onClose={async () => { setEditing(null); setOpen(sub); await refresh(); }}
      onSave={async w => {
        await api('PUT', `/api/admin/submissions/${sub.number}`, { manifest: w.manifest, glsl: w.glsl });
        Object.assign(sub, { manifest: w.manifest, glsl: w.glsl, edited: true });
        w.revision = (w.revision ?? 1) + 1; w.by_admin = true;
        return 'Saved. It is still waiting for review, now with your code, and their draft has it too. Go back to play it and approve it.';
      }} />;
  }
  if (open) return <Check s={open} picture={thumbOf(live.data!, open.id)} onClose={() => setOpen(null)} block={block} onEdit={() => { setOpen(null); setEditing({ sub: open }); }} done={async (text, bad) => { setOpen(null); say(text, bad); await refresh(); }} />;

  const who = MAKERS.some(([m]) => m === f.maker) ? f.maker : '';
  const maker = (guest: boolean) => !who || (who === 'guest') === guest;
  const newest = f.sort === 'newest';
  const waiting = subs.data!.filter(s => maker(s.guest) && matches(f.q, s.manifest.title, s.username, s.id));
  if (newest) waiting.reverse();
  const unsent = drafts.data!.filter(d => maker(d.guest) && matches(f.q, d.manifest.title, d.username, d.id));
  if (newest) unsent.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const reports = told.data!.filter(r => matches(f.q, r.title, r.id, r.author, r.reporter, r.reason));
  if (newest) reports.reverse();
  const published = live.data!.filter(e => maker(!!e.guest) && matches(f.q, e.entry.title, e.author, e.id));
  if (newest) published.sort((x, y) => (y.published_at ?? '').localeCompare(x.published_at ?? ''));
  const blocked = people.data!.filter(p => matches(f.q, p.username, p.github_id));
  const inCategory = sorted.data!.effects.filter(e => (!f.maker || e.categories.includes(f.maker)) && matches(f.q, e.title, e.id, ...e.categories));
  const shown = { waiting: waiting.length, drafts: unsent.length, reports: reports.length, published: published.length, categories: inCategory.length, blocked: blocked.length }[tab];
  const counts = { waiting: subs.data!.length, drafts: drafts.data!.length, reports: told.data!.length, published: live.data!.length, categories: sorted.data!.categories.length, blocked: people.data!.length };

  // What the phone shows: the picked card of this tab, or its first.
  const pickedSub = tab === 'waiting' ? (waiting.find(s => String(s.number) === picked) ?? waiting[0]) : undefined;
  const pickedDraft = tab === 'drafts' ? (unsent.find(d => `${d.github_id}/${d.id}` === picked) ?? unsent[0]) : undefined;
  const pickedLive = tab === 'published' ? (published.find(e => e.id === picked) ?? published[0]) : undefined;
  const pickedReport = tab === 'reports' ? (reports.find(r => String(r.number) === picked) ?? reports[0]) : undefined;
  const pickedSorted = tab === 'categories' ? inCategory.find(e => e.id === picked) : undefined;
  const picture = pickedSub ? thumbOf(live.data!, pickedSub.id) : pickedLive ? '/' + pickedLive.entry.thumb : pickedReport ? thumbOf(live.data!, pickedReport.id) : undefined;
  const stage = tab === 'categories' ? <Categories data={sorted.data!} effect={pickedSorted} onDone={async (text, bad) => { say(text, bad); await refresh(); }} />
    : pickedDraft ? <DraftPreview draft={pickedDraft} mine={pickedDraft.github_id === myId} onEdit={() => setEditing({ draft: pickedDraft })} onPublished={async text => { say(text); await refresh(); }} /> : <>
    <div className="screen">
      {picture ? <img src={picture} alt="" /> : <div className="empty-screen soft small" style={pickedSub?.manifest.glow ? { backgroundImage: `radial-gradient(circle at 50% 45%, ${glowColor(pickedSub.manifest.glow, .45)}, transparent 70%)` } : undefined}>{pickedSub ? 'A new effect has no picture yet. Open it to play it.' : 'Pick an effect to see it here.'}</div>}
    </div>
    {pickedSub && <div className="info">
      <div className="title"><h2>{pickedSub.manifest.title}</h2></div>
      <p className="soft small">by {pickedSub.username}{pickedSub.guest && <span className="tag">Guest</span>} · {pickedSub.manifest.category}{pickedSub.published_source ? ', an update' : ', new'}</p>
      <div className="row"><button type="button" className="main" onClick={() => setOpen(pickedSub)}>Check it</button>
        {pickedSub.github_id !== myId && <button type="button" className="quiet" onClick={() => block(pickedSub.github_id, pickedSub.username)}>Block this person</button>}</div>
    </div>}
    {pickedLive && <div className="info">
      <div className="title"><h2>{pickedLive.entry.title}</h2></div>
      <p className="soft small">version {pickedLive.version}{pickedLive.author ? `, by ${pickedLive.author}` : ''}{pickedLive.guest && <span className="tag">Guest</span>}</p>
      <div className="row"><button type="button" onClick={() => unpublish(pickedLive.id, pickedLive.entry.title)}>Unpublish</button></div>
    </div>}
  </>;

  const lead = `${counted(counts.waiting, 'effect is', 'effects are')} waiting, and ${counted(counts.reports, 'report is', 'reports are')} open.`;
  return (
    <Frame stage={stage} stageLabel="Picked effect" className="review">
      <PageHead title="Admin" lead={lead}><button type="button" onClick={() => refresh()}>Refresh</button></PageHead>
      <Tools label="Search the queue" placeholder={tab === 'blocked' ? 'Search by name' : 'Search by name or maker'} value={typed} onChange={setTyped}>
        {(tab === 'waiting' || tab === 'drafts' || tab === 'published') && <Menu label="Maker" value={f.maker} options={MAKERS} onPick={v => change({ maker: v })} />}
        {tab === 'categories' && <Menu label="Category" value={f.maker} options={[['', 'All'], ...sorted.data!.categories.map(c => [c, c] as const)]} onPick={v => change({ maker: v })} />}
        {tab === 'published' ? <Menu label="Sort" value={f.sort || 'name'} options={NAMED} onPick={v => change({ sort: v === 'name' ? '' : v })} />
          : tab !== 'blocked' && tab !== 'categories' && <Menu label="Sort" value={f.sort || 'oldest'} options={ORDER} onPick={v => change({ sort: v === 'oldest' ? '' : v })} />}
      </Tools>
      <Chips label="What to look at" value={tab} options={TABS.map(([value, text]) => ({ value, text, count: counts[value] }))} onPick={t => { setPicked(''); change({ tab: t, sort: '', maker: '' }); }} />
      <p className="soft small count" aria-live="polite">{counted(shown, 'shown', 'shown', f.q.trim()).replace(/^(\S+) shown/, '$1 shown')}</p>
      {message[0] && <p aria-live="polite" className={'note small' + (message[1] ? ' bad' : '')}>{message[0]}</p>}

      {tab === 'waiting' && (waiting.length ? <ul className="grid">{waiting.map(s => (
          <li key={s.number}><Card img={thumbOf(live.data!, s.id)} tint={s.manifest.glow}
            draw={library.data ? () => pictureOf(library.data!, { ...s.manifest, id: s.id }, s.glsl) : undefined} title={s.manifest.title} current={s === pickedSub}
            badge={s.published_source ? { text: 'Update', tone: 'waiting' } : { text: 'New', tone: 'draft' }}
            sub={<>by {s.username}{s.guest && <span className="tag">Guest</span>}</>} onClick={() => setPicked(String(s.number))} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>Nothing is waiting.</None>)}

      {tab === 'drafts' && (unsent.length ? <ul className="grid">{unsent.map(d => (
          <li key={`${d.github_id}/${d.id}`}><Card tint={d.manifest.glow} title={d.manifest.title} current={d === pickedDraft}
            draw={library.data ? () => pictureOf(library.data!, { ...d.manifest, id: d.id }, d.glsl) : undefined}
            badge={{ text: 'Draft', tone: 'draft' }}
            sub={<>by {d.username || `account ${d.github_id}`}{d.guest && <span className="tag">Guest</span>} · saved {when(d.updated_at)}</>}
            onClick={() => setPicked(`${d.github_id}/${d.id}`)} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>No saved drafts.</None>)}

      {tab === 'published' && (published.length ? <ul className="grid">{published.map(e => (
          <li key={e.id}><Card img={'/' + e.entry.thumb} title={e.entry.title} current={e === pickedLive}
            sub={<>version {e.version}{e.author ? `, by ${e.author}` : ''}</>} onClick={() => setPicked(e.id)} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>Nothing is published.</None>)}

      {tab === 'categories' && (inCategory.length ? <ul className="grid">{inCategory.map(e => (
          <li key={e.id}><Card img={e.thumb} title={e.title} current={e === pickedSorted}
            badge={e.built_in ? { text: 'In the app', tone: 'app' } : undefined}
            sub={e.categories.join(', ')} onClick={() => setPicked(e.id)} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>Nothing is published.</None>)}

      {tab === 'reports' && (reports.length ? <ul className="rows">{reports.map(r => (
          <li key={r.number} className="entry" aria-current={r === pickedReport ? 'true' : undefined}>
            <div><button type="button" className="link" onClick={() => setPicked(String(r.number))}>{r.title || r.id}</button><p>{r.reason}</p><p className="soft small">from {r.reporter || 'someone'}, {when(r.created_at)}</p></div>
            <div className="row">
              {r.title && <button type="button" onClick={() => unpublish(r.id, r.title!)}>Unpublish</button>}
              {r.author_id && r.author_id !== myId && <button type="button" onClick={() => block(r.author_id!, r.author ?? 'this person')}>Block {r.author}</button>}
              <button type="button" className="quiet" onClick={() => act('The report is closed.', () => api('POST', `/api/admin/reports/${r.number}/close`))}>Close report</button>
            </div>
          </li>))}</ul> : <None filtered={!!f.q}>No open reports.</None>)}

      {tab === 'blocked' && (blocked.length ? <ul className="rows">{blocked.map(p => (
          <li key={p.github_id} className="entry">
            <div><strong>{p.username || `account ${p.github_id}`}</strong></div>
            <button type="button" onClick={() => act('Unblocked.', () => api('POST', `/api/admin/people/${p.github_id}/block`, { blocked: false }))}>Unblock</button>
          </li>))}</ul> : <None filtered={!!f.q}>Nobody is blocked.</None>)}
    </Frame>
  );
}

/** The published picture of an effect, when it has one: an update shows what it changes. */
const thumbOf = (live: Published[], id: string) => { const e = live.find(x => x.id === id); return e ? '/' + e.entry.thumb : undefined; };

const None = ({ filtered, children }: { filtered: boolean; children: string }) => (
  <div className="state"><p className="soft">{filtered ? 'Nothing here matches. Try other words, or anyone as the maker.' : children}</p></div>
);

function DraftPreview({ draft, mine, onEdit, onPublished }: { draft: Draft; mine: boolean; onEdit: () => void; onPublished: (text: string) => Promise<void> }) {
  const library = useLibrary(), ask = useAsk();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const host = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  // Only the effect shows here, as on a charged alert. The Build page keeps the alert's words and both alerts.
  const low = 0, [live, setLive] = useState(1);
  const [playing, setPlaying] = useState(true), [message, setMessage] = useState('');
  useEffect(() => {
    if (!host.current || !library.data) return;
    const canvas = document.createElement('canvas');
    host.current.append(canvas);
    const made = createPlayer(canvas, library.data);
    if (!made) { setMessage('This browser has no WebGL2 preview.'); return; }
    player.current = made;
    loop.current = animate(made, canvas);
    const result = made.load(draft.manifest, draft.glsl);
    setMessage(result.ok ? '' : result.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n'));
    loop.current.playing = true;
    setPlaying(true);
    Object.assign(made.state, { live, kind: low, percent: low ? 20 : 80 });
    return () => { loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; };
  }, [draft, library.data]);
  useEffect(() => {
    if (player.current) Object.assign(player.current.state, { live, kind: low, percent: low ? 20 : 80 });
  }, [live, low]);
  return <>
    <div className="screen">
      <div ref={host} className="layer" />
    </div>
    <div className="info">
      <div className="title"><h2>{draft.manifest.title}</h2></div>
      <p className="soft small">by {draft.username || `account ${draft.github_id}`}{draft.guest && <span className="tag">Guest</span>} · Saved draft</p>
      <p className={'small ' + (message ? 'bad' : 'soft')} aria-live="polite">{message || 'It runs.'}</p>
      {error && <p className="small bad" aria-live="polite">{error}</p>}
      {!mine && <p className="small soft">Send to review puts it in the Waiting tab for you to approve, as if {draft.username || 'they'} pressed Submit.</p>}
      <div className="controls">
        <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} />
        <button type="button" onClick={() => {
          if (!loop.current) return;
          loop.current.playing = !loop.current.playing;
          setPlaying(loop.current.playing);
        }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" onClick={onEdit}>Edit the code</button>
        {!mine && <button type="button" disabled={busy || !!message} onClick={async () => {
          const name = draft.username || 'this author';
          const yes = await ask(`Send ${draft.manifest.title} to review?`, <>
            <p>It moves to the Waiting tab as {name}'s submission, where you can approve or reject it. They see it as waiting for review.</p>
            <p className="soft small">It works even if they never accepted the terms. Those are what let an effect be shown here and offered in the app, so check before you approve one from someone who hasn't.</p>
          </>, ['yes', 'Send to review', false]);
          if (!yes) return;
          setBusy(true); setError('');
          try {
            await api('POST', `/api/admin/drafts/${draft.github_id}/${draft.id}/submit`, {});
            await onPublished(`${draft.manifest.title} is waiting for review, as ${name}'s submission.`);
          } catch (e) { setError((e as Error).message); }
          setBusy(false);
        }}>Send to review</button>}
        {(draft.guest || mine) && <button type="button" className="main" disabled={busy || !!message || !player.current} onClick={async () => {
          const name = draft.username || 'this guest';
          const yes = await ask(`Publish ${draft.manifest.title}?`, mine
            ? <p>It goes public under your name, on this site and in the app.</p>
            : <>
              <p>It goes public under {name}'s name, on this site and in the app, without them submitting it. They cannot take it down themselves; you can unpublish it later.</p>
              <p className="soft small">This works only if they accepted the terms when they submitted an effect before.</p>
            </>, ['yes', 'Publish', true]);
          if (!yes || !player.current) return;
          setBusy(true); setError('');
          try {
            const picture = await player.current.picture();
            if (mine) await api('POST', '/api/admin/publish', { id: draft.id, picture });
            else await api('POST', `/api/admin/drafts/${draft.github_id}/${draft.id}/publish`, { picture });
            await onPublished(mine ? `${draft.manifest.title} is published.` : `${draft.manifest.title} is published, with ${name}'s name on it.`);
          } catch (e) { setError((e as Error).message); }
          setBusy(false);
        }}>Publish</button>}
      </div>
    </div>
  </>;
}

function Check({ s, picture, onClose, onEdit, block, done }: { s: Submission; picture?: string; onClose: () => void; onEdit: () => void; block: (id: string, name: string) => Promise<boolean>; done: (text: string, bad?: boolean) => Promise<void> }) {
  const library = useLibrary();
  const host = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  const [note, setNote] = useState<[string, boolean]>(['Read the code first. A bad effect can freeze this page once it plays.', false]);
  const [canApprove, setCanApprove] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Only the effect shows here, as on a charged alert. The Build page keeps the alert's words and both alerts.
  const low = 0, [live, setLive] = useState(1);
  const [reason, setReason] = useState('');
  const [speed, setSpeed] = useState<{ text: string; slow: boolean } | null>(null);
  const heavy = heavyCode(s.glsl);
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
  useEffect(() => { scrollTo({ top: 0 }); }, []);
  // Times each detail level at a phone's size, on a canvas of its own, so the preview keeps playing.
  const measure = async () => {
    const made = library.data && createPlayer(document.createElement('canvas'), library.data);
    if (!made) return;
    const det = readControls(s.glsl).detail as { levels: string[] } | null;
    const levels: [number | null, string][] = det ? det.levels.map((n, i) => [i, n]) : [[null, '']];
    const parts: string[] = [];
    let slow = false;
    setSpeed({ text: 'Timing it…', slow: false });
    await new Promise(r => setTimeout(r, 50));   // lets the page show that first
    try {
      for (const [level, name] of levels) {
        made.state.detail = level;
        if (!made.load(s.manifest, s.glsl).ok) { parts.push(`${name || 'It'} does not run`); continue; }
        await made.ready().catch(() => {});
        const ms = made.measure(1080, 2400);
        if (ms === null) { parts.push(`${name || 'It'} stopped the graphics`); slow = true; break; }
        slow ||= ms > SLOW_MS;
        parts.push(`${name ? name + ': ' : ''}${ms.toFixed(1)} ms`);
      }
    } finally { made.destroy(); }
    setSpeed({ slow, text: `${parts.join(', ')} a frame at 1080 by 2400 on this computer.${slow ? ` Over ${SLOW_MS} ms here is heavy for a phone.` : ''}` });
  };
  const finish = async (text: string, job: () => Promise<unknown>) => {
    setCanApprove(false);
    try { await job(); await done(text); } catch (e) {
      if ((e as { code?: string }).code === 'gone') { await done((e as Error).message, true); return; }
      stop((e as Error).message); setCanApprove(!!loop.current && !player.current?.lost());
    }
  };

  const stage = <>
    <div className="screen">
      {picture && !playing && !player.current && <img src={picture} alt="" />}
      <div ref={host} className="layer" />
    </div>
    <div className="controls">
      <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} />
      <button type="button" className={player.current ? '' : 'main'} onClick={play} disabled={library.isPending}>{playing ? 'Pause' : 'Play'}</button>
    </div>
  </>;

  return (
    <Frame stage={stage} stageLabel="Preview" keepStage className="review checking">
      <PageHead back={{ label: 'Waiting for review', onClick: onClose }} title={s.manifest.title}
        lead={<>{s.manifest.category}, by {s.username}{s.guest && <span className="tag">Guest</span>}{s.published_source ? ', an update to the published version' : ', new'}{s.edited ? ', with your changes' : ''}</>}>
        <button type="button" className="main" disabled={!canApprove} onClick={() => finish(`${s.manifest.title} is published.`, async () => api('POST', `/api/admin/submissions/${s.number}/approve`, { picture: await player.current!.picture() }))}>Approve and publish</button>
        <button type="button" onClick={onEdit}>Edit the code</button>
        <button type="button" className="quiet" onClick={async () => { if (await block(s.github_id, s.username)) onClose(); }}>Block this person</button>
      </PageHead>
      <p className={'small message ' + (note[1] ? 'bad' : 'soft')} aria-live="polite">{note[0]}</p>
      {heavy.length > 0 && <p className="small bad">Too heavy for the rules people submit under. {heavy.map(h => `Line ${h.line}: ${h.text}.`).join(' ')}</p>}
      {canApprove && <p className="row small"><button type="button" className="small" onClick={measure}>Time it</button>
        {speed && <span className={speed.slow ? 'bad' : 'soft'} aria-live="polite">{speed.text}</span>}</p>}
      <div className="reject">
        <label className="field">Or say why not<textarea rows={2} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <button type="button" onClick={() => reason.trim() ? finish(`${s.manifest.title} was rejected.`, () => api('POST', `/api/admin/submissions/${s.number}/reject`, { note: reason })) : stop('Write a short note, so they know what to change.')}>Reject</button>
      </div>
      <h2>{s.published_source ? 'Changes from the published version' : 'Code'}</h2>
      <Code s={s} />
    </Frame>
  );
}

/** Above this many milliseconds a frame on the computer that reviews, an effect is likely to stutter on phones. */
const SLOW_MS = 8;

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

/**
 * The admin's editor for someone else's effect: the same editor as the Build page, with its preview, tabs and
 * history. The effect stays its author's: the name is kept, and saving goes through [onSave], which marks it as the
 * admin's change.
 */
function AdminEditor({ title, lead, draft, history, back, onSave, onClose }: {
  title: string; lead: ReactNode; draft: WorkDraft; history: string; back: string; onSave: (draft: WorkDraft) => Promise<string>; onClose: () => void;
}) {
  const library = useLibrary(), ask = useAsk();
  // A copy, changed in place while editing, so leaving without saving leaves the list as it was.
  const [work] = useState<WorkDraft>(() => {
    const manifest = structuredClone(draft.manifest), moved = migrateEffect(manifest, draft.glsl);
    return { ...draft, manifest: moved.changed ? moved.manifest : manifest, glsl: standard(draft.id, moved.changed ? moved.glsl : draft.glsl) };
  });
  const text = () => JSON.stringify([work.manifest, work.glsl]);
  const saved = useRef(text());
  const [, render] = useReducer((n: number) => n + 1, 0);
  const [note, setNote] = useState<[string, boolean]>(['', false]), [busy, setBusy] = useState(false);
  const dirty = () => text() !== saved.current;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty()) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  });
  useEffect(() => { scrollTo({ top: 0 }); }, []);
  if (library.isPending) return <main><Loading>Opening the editor…</Loading></main>;
  if (library.isError) return <main><Failed error={library.error} retry={() => library.refetch()}>The editor could not open.</Failed></main>;
  return <AdminBench library={library.data} work={work} title={title} lead={lead} history={history} back={back} busy={busy} note={note} dirty={dirty()} saved={JSON.parse(saved.current)[1]}
    changed={render} said={t => setNote([t, false])}
    save={async () => {
      setBusy(true);
      try { const sent = text(); setNote([await onSave(work), false]); saved.current = sent; } catch (e) { setNote([(e as Error).message, true]); }
      setBusy(false);
    }}
    leave={async () => { if (!dirty() || await ask('Leave without saving?', <p>Your changes to the code are not saved yet.</p>, ['yes', 'Leave', true])) onClose(); }} />;
}

/** The editor itself, once the shared shader code is loaded. */
function AdminBench({ library, work, title, lead, history, back, busy, note, dirty, saved, changed, said, save, leave }: {
  library: Library; work: WorkDraft; title: string; lead: ReactNode; history: string; back: string; busy: boolean; note: [string, boolean]; dirty: boolean; saved: string;
  changed: () => void; said: (t: string) => void; save: () => void; leave: () => void;
}) {
  const bench = useWorkbench(library, work);
  return (
    <Frame stage={bench.stage(true)} stageLabel="Preview" keepStage className="studio editing review">
      <PageHead back={{ label: back, onClick: leave }} title={title} field={<NameField draft={work} lockName onChange={changed} />} lead={<>{lead}{dirty ? ', with unsaved changes' : ''}</>}>
        <button type="button" className="main" disabled={!dirty || busy} onClick={save}>Save changes</button>
      </PageHead>
      {bench.panel(work, { history, changed, said, lockName: true, saved, note: <p className={'small message' + (note[1] ? ' bad' : '')} aria-live="polite">{note[0]}</p> })}
    </Frame>
  );
}

/**
 * The Categories tab's panel: the categories in order, to add, rename, move and delete, and the picked effect's
 * categories to tick. Each change signs the app's list again, so phones see it on their next look.
 */
function Categories({ data, effect, onDone }: { data: CategoryData; effect?: Sorted; onDone: (text: string, bad?: boolean) => Promise<void> }) {
  const ask = useAsk();
  const [busy, setBusy] = useState(false), [name, setName] = useState('');
  const [ticked, setTicked] = useState<string[]>(effect?.categories ?? []);
  useEffect(() => { setTicked(effect?.categories ?? []); }, [effect]);
  const run = async (text: string, job: () => Promise<unknown>) => {
    setBusy(true);
    try { await job(); await onDone(text); } catch (e) { await onDone((e as Error).message, true); }
    setBusy(false);
  };
  const count = (c: string) => data.effects.filter(e => e.categories.includes(c)).length;
  const rename = async (c: string) => {
    let to = c;
    const yes = await ask(`Rename ${c}`, <label className="field">New name<input defaultValue={c} maxLength={24} autoFocus onInput={e => { to = e.currentTarget.value; }} /></label>, ['yes', 'Rename', true]);
    if (yes && to.trim() && to.trim() !== c) run(`${c} is now called ${to.trim()}.`, () => api('POST', '/api/admin/categories/rename', { from: c, to }));
  };
  const remove = async (c: string) => {
    if (await ask(`Delete ${c}?`, <p>{counted(count(c), 'effect leaves', 'effects leave')} it. Any effect left in no category goes to Other, on this site and in the app.</p>, ['yes', 'Delete', true]))
      run(`${c} is deleted.`, () => api('POST', '/api/admin/categories/delete', { name: c }));
  };
  const changed = effect && (ticked.length !== effect.categories.length || ticked.some(c => !effect.categories.includes(c)));
  return <>
    {effect ? <>
      <div className="screen"><img src={effect.thumb} alt="" /></div>
      <div className="info">
        <div className="title"><h2>{effect.title}</h2></div>
        <p className="soft small">{effect.built_in ? 'Comes with the app' : 'Published'} · tick every category it belongs in</p>
        <fieldset className="ticks" disabled={busy}>{data.categories.map(c => (
          <label key={c} className="row"><input type="checkbox" checked={ticked.includes(c)}
            onChange={e => setTicked(t => e.target.checked ? [...t, c] : t.filter(x => x !== c))} />{c}</label>))}</fieldset>
        {!ticked.length && <p className="small bad">Pick at least one category.</p>}
        <div className="row"><button type="button" className="main" disabled={busy || !changed || !ticked.length}
          onClick={() => run(`${effect.title} is in ${data.categories.filter(c => ticked.includes(c)).join(', ')}.`, () => api('PUT', `/api/admin/effects/${effect.id}/categories`, { categories: data.categories.filter(c => ticked.includes(c)) }))}>Save categories</button></div>
      </div>
    </> : <div className="info">
      <div className="title"><h2>Categories</h2></div>
      <p className="soft small">Pick an effect to choose its categories. An effect can be in several. Phones on an older app show only its first.</p>
    </div>}
    <div className="info">
      <h3>All categories</h3>
      <ul className="rows cats">{data.categories.map((c, i) => (
        <li key={c} className="entry"><div><strong>{c}</strong> <span className="soft small">{counted(count(c), 'effect', 'effects')}</span></div>
          {c !== 'Other' && <div className="row">
            <button type="button" className="quiet" aria-label={`Move ${c} up`} disabled={busy || i === 0} onClick={() => run(`${c} moved up.`, () => api('POST', '/api/admin/categories/move', { name: c, by: -1 }))}>↑</button>
            <button type="button" className="quiet" aria-label={`Move ${c} down`} disabled={busy || i >= data.categories.length - 2} onClick={() => run(`${c} moved down.`, () => api('POST', '/api/admin/categories/move', { name: c, by: 1 }))}>↓</button>
            <button type="button" className="quiet" disabled={busy} onClick={() => rename(c)}>Rename</button>
            <button type="button" className="quiet" disabled={busy} onClick={() => remove(c)}>Delete</button>
          </div>}
        </li>))}</ul>
      <form className="row" onSubmit={e => { e.preventDefault(); const n = name.trim(); if (n) run(`${n} is added.`, async () => { await api('POST', '/api/admin/categories', { name: n }); setName(''); }); }}>
        <label className="field grow">New category<input value={name} maxLength={24} onChange={e => setName(e.target.value)} placeholder="For example Space" /></label>
        <button type="submit" disabled={busy || !name.trim()}>Add</button>
      </form>
    </div>
  </>;
}
