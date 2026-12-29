import { useQueries } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Card, Chips, counted, Frame, glowColor, matches, Menu, PageHead, Tools, useFilters, useTyped } from '../components/Browse';
import { Choice, Failed, Loading } from '../components/bits';
import { useAsk } from '../components/Dialog';
import { NameField, standard, useWorkbench, type WorkDraft } from '../components/Workbench';
import { api, type Library, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { light } from '../lib/glow';
import { mayLeave, useLeaveGuard } from '../lib/leave';
import { createPlayer, type Player } from '../lib/player.js';
import { pictureOf } from '../lib/thumbs';
import { migrateEffect, readControls } from '../../shared/params.mjs';
import { heavyCode } from '../../shared/rules.mjs';
import { signInHref, useLibrary, useMe } from '../lib/queries';
import { useWide } from '../lib/useWide';

interface Submission { number: number; id: string; manifest: Manifest; glsl: string; created_at: string; username: string; github_id: string; guest: boolean; published_source: string | null; edited?: boolean }
interface Draft { id: string; manifest: Manifest; glsl: string; revision: number; updated_at: string; github_id: string; username: string | null; guest: boolean; published: number | null; changed: boolean }
interface Report { number: number; id: string; reason: string; created_at: string; reporter: string | null; title: string | null; author: string | null; author_id: string | null }
interface Published { id: string; version: number; entry: { title: string; thumb: string; category?: string }; author: string | null; guest?: boolean; published_at?: string | null }
interface Blocked { github_id: string; username: string }

/** Two people can have an effect with the same id. */
const draftKey = (d: Draft) => `${d.github_id}/${d.id}`;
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
  const [undo, setUndo] = useState<{ run: () => void } | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // Effects whose categories are saving, and the action that is running, so nothing is pressed twice.
  const saving = useRef(new Set<string>());
  const [doing, setDoing] = useState('');
  const [open, setOpen] = useState<Submission | null>(null);
  // The admin revising someone's code: a saved draft, or an effect waiting for review.
  const [editing, setEditing] = useState<{ draft: Draft } | { sub: Submission } | null>(null);
  const [picked, setPicked] = useState('');
  // On a phone there is no room for the preview beside the list, so a tap opens the effect. This is the open draft.
  const wide = useWide();
  const [draftOpen, setDraftOpen] = useState('');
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
  const say = (text: string, bad = false) => { setMessage([text, bad]); setUndo(null); };
  const act = async (text: string, job: () => Promise<unknown>, key = text) => {
    if (doing) return;
    setDoing(key);
    try { await job(); say(text); } catch (e) { say((e as Error).message, true); }
    await refresh();
    setDoing('');
  };
  const unpublish = async (id: string, title: string) => {
    if (await ask(`Unpublish ${title}?`, <p>It disappears from this site and from the list in the app. Phones that installed it keep it.</p>, ['yes', 'Unpublish', true]))
      act(`${title} is unpublished.`, () => api('POST', '/api/admin/unpublish', { id }), 'unpublish:' + id);
  };
  const block = async (githubId: string, name: string) => {
    if (!(await ask(`Block ${name}?`, <p>They can no longer make or submit effects, and what they have waiting is withdrawn. What is published stays until you unpublish it.</p>, ['yes', 'Block', true]))) return false;
    await act(`${name} is blocked.`, () => api('POST', `/api/admin/people/${githubId}/block`, { blocked: true }), 'block:' + githubId);
    return true;
  };
  useEffect(() => { light(null); }, [tab]);
  // The editor and the review page come before the loading and failed screens: a refresh that fails must not close them.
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
  if (open) return <Check s={open} picture={thumbOf(live.data ?? [], open.id)} onClose={() => setOpen(null)} block={block} onEdit={() => { setOpen(null); setEditing({ sub: open }); }} done={async (text, bad) => { setOpen(null); say(text, bad); await refresh(); }} />;
  const failed = all.find(q => q.isError);
  if (all.some(q => q.isPending)) return <main><Loading>Loading the review queue…</Loading></main>;
  if (failed) return <main><Failed error={failed.error} retry={refresh}>The review queue could not be loaded.</Failed></main>;

  const preview = (d: Draft) => <DraftPreview draft={d} mine={d.github_id === myId} onEdit={() => setEditing({ draft: d })} onPublished={async text => { setDraftOpen(''); say(text); await refresh(); }} />;
  const opened = !wide && tab === 'drafts' && draftOpen ? drafts.data!.find(d => draftKey(d) === draftOpen) : undefined;
  if (opened) return (
    <Frame stageLabel="Preview" keepStage className="review" stage={<>
      <button type="button" className="back" onClick={() => setDraftOpen('')}><span aria-hidden="true" className="chevron" />Saved drafts</button>
      {preview(opened)}
    </>}><h1 className="hidden">{opened.manifest.title}</h1></Frame>
  );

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
  // On the Categories tab, "maker" holds the picked category and "sort" whether to show the effects in it or not.
  const cat = tab === 'categories' && sorted.data!.categories.includes(f.maker) ? f.maker : '';
  const inCategory = sorted.data!.effects.filter(e => (!cat || !f.sort || (f.sort === 'in') === e.categories.includes(cat)) && matches(f.q, e.title, e.id, ...e.categories));
  // Puts one effect in or out of the picked category at once, with Undo. An effect needs a category, so leaving its last goes to Other.
  const toggle = async (e: Sorted) => {
    const before = e.categories, inIt = before.includes(cat), order = sorted.data!.categories;
    let next = inIt ? before.filter(c => c !== cat) : order.filter(c => c === cat || before.includes(c));
    if (!next.length) {
      if (cat === 'Other') { say(`${e.title} has to be in a category. Put it in another one first.`, true); return; }
      next = ['Other'];
    }
    // Shown at once; the server catches up. A second tap waits until the first is saved, and a failed save goes back.
    const put = async (cats: string[], text: string, again?: () => void) => {
      if (saving.current.has(e.id)) return;
      const was = e.categories;
      saving.current.add(e.id); e.categories = cats; redraw();
      try {
        await api('PUT', `/api/admin/effects/${e.id}/categories`, { categories: cats });
        setMessage([text, false]); setUndo(again ? { run: again } : null);
      } catch (err) { e.categories = was; say(`${(err as Error).message} ${e.title} is back as it was.`, true); }
      saving.current.delete(e.id); redraw();
      // Read the counts again once every tap is saved, so a fresh list never undoes one still on its way.
      if (!saving.current.size) sorted.refetch();
    };
    put(next, inIt ? `${e.title} left ${cat}.` : `${e.title} is in ${cat}.`, () => put(before, `${e.title} is back as it was.`));
  };
  const shown = { waiting: waiting.length, drafts: unsent.length, reports: reports.length, published: published.length, categories: inCategory.length, blocked: blocked.length }[tab];
  const counts = { waiting: subs.data!.length, drafts: drafts.data!.length, reports: told.data!.length, published: live.data!.length, categories: sorted.data!.categories.length, blocked: people.data!.length };

  // What the phone shows: the picked card of this tab, or its first.
  const pickedSub = tab === 'waiting' ? (waiting.find(s => String(s.number) === picked) ?? waiting[0]) : undefined;
  const pickedDraft = tab === 'drafts' ? (unsent.find(d => draftKey(d) === picked) ?? unsent[0]) : undefined;
  const pickedLive = tab === 'published' ? (published.find(e => e.id === picked) ?? published[0]) : undefined;
  const pickedReport = tab === 'reports' ? (reports.find(r => String(r.number) === picked) ?? reports[0]) : undefined;
  const picture = pickedSub ? thumbOf(live.data!, pickedSub.id) : pickedLive ? '/' + pickedLive.entry.thumb : pickedReport ? thumbOf(live.data!, pickedReport.id) : undefined;
  const stage = tab === 'categories' ? <CategoryList data={sorted.data!} picked={cat} onPick={c => change({ maker: c === cat ? '' : c, sort: '' })}
      onDone={async (text, bad) => { say(text, bad); await sorted.refetch(); }} onRenamed={to => change({ maker: to })} />
    : pickedDraft ? wide && preview(pickedDraft) : <>
    <div className="screen">
      {picture ? <img src={picture} alt="" /> : <div className="empty-screen soft small" style={pickedSub?.manifest.glow ? { backgroundImage: `radial-gradient(circle at 50% 45%, ${glowColor(pickedSub.manifest.glow, .45)}, transparent 70%)` } : undefined}>{pickedSub ? 'A new effect has no picture yet. Open it to play it.' : 'Pick an effect to see it here.'}</div>}
    </div>
    {pickedSub && <div className="info">
      <div className="title"><h2>{pickedSub.manifest.title}</h2></div>
      <p className="soft small">by {pickedSub.username}{pickedSub.guest && <span className="tag">Guest</span>} · {pickedSub.manifest.category}{pickedSub.published_source ? ', an update' : ', new'}</p>
      <div className="row"><button type="button" className="main" onClick={() => setOpen(pickedSub)}>Check it</button>
        {pickedSub.github_id !== myId && <button type="button" className="quiet" disabled={!!doing} aria-busy={doing === 'block:' + pickedSub.github_id || undefined} onClick={() => block(pickedSub.github_id, pickedSub.username)}>Block this person</button>}</div>
    </div>}
    {pickedLive && <div className="info">
      <div className="title"><h2>{pickedLive.entry.title}</h2></div>
      <p className="soft small">version {pickedLive.version}{pickedLive.author ? `, by ${pickedLive.author}` : ''}{pickedLive.guest && <span className="tag">Guest</span>}</p>
      <div className="row"><button type="button" disabled={!!doing} aria-busy={doing === 'unpublish:' + pickedLive.id || undefined} onClick={() => unpublish(pickedLive.id, pickedLive.entry.title)}>Unpublish</button></div>
    </div>}
  </>;

  const lead = `${counted(counts.waiting, 'effect is', 'effects are')} waiting, and ${counted(counts.reports, 'report is', 'reports are')} open.`;
  return (
    <Frame stage={stage} stageLabel={tab === 'categories' ? 'Categories' : 'Picked effect'} keepStage={tab === 'categories'} className="review">
      <PageHead title="Admin" lead={lead}><RefreshButton refresh={refresh} /></PageHead>
      <Tools label="Search the queue" placeholder={tab === 'blocked' ? 'Search by name' : 'Search by name or maker'} value={typed} onChange={setTyped}>
        {(tab === 'waiting' || tab === 'drafts' || tab === 'published') && <Menu label="Maker" value={f.maker} options={MAKERS} onPick={v => change({ maker: v })} />}
        {tab === 'categories' && cat && <Menu label="Show" value={f.sort} options={[['', 'All'], ['in', `In ${cat}`], ['out', `Not in ${cat}`]]} onPick={v => change({ sort: v })} />}
        {tab === 'published' ? <Menu label="Sort" value={f.sort || 'name'} options={NAMED} onPick={v => change({ sort: v === 'name' ? '' : v })} />
          : tab !== 'blocked' && tab !== 'categories' && <Menu label="Sort" value={f.sort || 'oldest'} options={ORDER} onPick={v => change({ sort: v === 'oldest' ? '' : v })} />}
      </Tools>
      <Chips label="What to look at" value={tab} options={TABS.map(([value, text]) => ({ value, text, count: counts[value] }))} onPick={t => { setPicked(''); change({ tab: t, sort: '', maker: '' }); }} />
      <p className="soft small count" aria-live="polite">{counted(shown, 'shown', 'shown', f.q.trim()).replace(/^(\S+) shown/, '$1 shown')}</p>
      {message[0] && <p aria-live="polite" className={'note small' + (message[1] ? ' bad' : '')}>{message[0]}{undo && <> <button type="button" className="link" onClick={() => { const u = undo; setUndo(null); u.run(); }}>Undo</button></>}</p>}

      {tab === 'waiting' && (waiting.length ? <ul className="grid">{waiting.map(s => (
          <li key={s.number}><Card img={thumbOf(live.data!, s.id)} tint={s.manifest.glow}
            draw={library.data ? () => pictureOf(library.data!, { ...s.manifest, id: s.id }, s.glsl) : undefined} title={s.manifest.title} current={s === pickedSub}
            badge={s.published_source ? { text: 'Update', tone: 'waiting' } : { text: 'New', tone: 'draft' }}
            sub={<>by {s.username}{s.guest && <span className="tag">Guest</span>}</>} onClick={() => { setPicked(String(s.number)); if (!wide) setOpen(s); }} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>Nothing is waiting.</None>)}

      {tab === 'drafts' && (unsent.length ? <ul className="grid">{unsent.map(d => (
          <li key={draftKey(d)}><Card tint={d.manifest.glow} title={d.manifest.title} current={d === pickedDraft}
            draw={library.data ? () => pictureOf(library.data!, { ...d.manifest, id: d.id }, d.glsl) : undefined}
            badge={d.published ? { text: `Edited since version ${d.published}`, tone: 'waiting' } : { text: 'Draft', tone: 'draft' }}
            sub={<>by {d.username || `account ${d.github_id}`}{d.guest && <span className="tag">Guest</span>} · saved {when(d.updated_at)}</>}
            onClick={() => { setPicked(draftKey(d)); if (!wide) { setDraftOpen(draftKey(d)); scrollTo({ top: 0 }); } }} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>No saved drafts.</None>)}

      {tab === 'published' && (published.length ? <ul className="grid">{published.map(e => (
          <li key={e.id}><Card img={'/' + e.entry.thumb} title={e.entry.title} current={e === pickedLive}
            sub={<>version {e.version}{e.author ? `, by ${e.author}` : ''}</>} onClick={() => setPicked(e.id)} /></li>
        ))}</ul> : <None filtered={!!(f.q || f.maker)}>Nothing is published.</None>)}

      {tab === 'categories' && (!cat ? <div className="state"><p className="soft">Pick a category to choose its effects.</p></div>
        : inCategory.length ? <ul className="grid picking">{inCategory.map(e => {
          const inIt = e.categories.includes(cat), others = e.categories.filter(c => c !== cat);
          return <li key={e.id} className={inIt ? 'is-in' : 'not-in'}><Card img={e.thumb} title={e.title} current={inIt} busy={saving.current.has(e.id)}
            badge={inIt ? { text: '\u2713 ' + cat, tone: 'published' } : undefined}
            sub={others.length ? <span className="cat-chips">{others.map(c => <span key={c} className="tag">{c}</span>)}</span> : e.built_in ? 'In the app' : ''}
            onClick={() => toggle(e)} /></li>;
        })}</ul> : <None filtered={!!(f.q || f.sort)}>Nothing is published.</None>)}

      {tab === 'reports' && (reports.length ? <ul className="rows">{reports.map(r => (
          <li key={r.number} className="entry" aria-current={r === pickedReport ? 'true' : undefined}>
            <div><button type="button" className="link" onClick={() => setPicked(String(r.number))}>{r.title || r.id}</button><p>{r.reason}</p><p className="soft small">from {r.reporter || 'someone'}, {when(r.created_at)}</p></div>
            <div className="row">
              {r.title && <button type="button" disabled={!!doing} aria-busy={doing === 'unpublish:' + r.id || undefined} onClick={() => unpublish(r.id, r.title!)}>Unpublish</button>}
              {r.author_id && r.author_id !== myId && <button type="button" disabled={!!doing} aria-busy={doing === 'block:' + r.author_id || undefined} onClick={() => block(r.author_id!, r.author ?? 'this person')}>Block {r.author}</button>}
              <button type="button" className="quiet" disabled={!!doing} aria-busy={doing === 'close:' + r.number || undefined} onClick={() => act('The report is closed.', () => api('POST', `/api/admin/reports/${r.number}/close`), 'close:' + r.number)}>Close report</button>
            </div>
          </li>))}</ul> : <None filtered={!!f.q}>No open reports.</None>)}

      {tab === 'blocked' && (blocked.length ? <ul className="rows">{blocked.map(p => (
          <li key={p.github_id} className="entry">
            <div><strong>{p.username || `account ${p.github_id}`}</strong></div>
            <button type="button" disabled={!!doing} aria-busy={doing === 'unblock:' + p.github_id || undefined} onClick={() => act('Unblocked.', () => api('POST', `/api/admin/people/${p.github_id}/block`, { blocked: false }), 'unblock:' + p.github_id)}>Unblock</button>
          </li>))}</ul> : <None filtered={!!f.q}>Nobody is blocked.</None>)}
    </Frame>
  );
}

/** Refresh, with a spinner while it reads everything again. */
function RefreshButton({ refresh }: { refresh: () => Promise<unknown> }) {
  const [on, setOn] = useState(false);
  return <button type="button" disabled={on} aria-busy={on || undefined} onClick={async () => { setOn(true); try { await refresh(); } finally { setOn(false); } }}>Refresh</button>;
}

/** The published picture of an effect, when it has one: an update shows what it changes. */
const thumbOf = (live: Published[], id: string) => { const e = live.find(x => x.id === id); return e ? '/' + e.entry.thumb : undefined; };

const None = ({ filtered, children }: { filtered: boolean; children: string }) => (
  <div className="state"><p className="soft">{filtered ? 'Nothing here matches. Try other words, or anyone as the maker.' : children}</p></div>
);

function DraftPreview({ draft, mine, onEdit, onPublished }: { draft: Draft; mine: boolean; onEdit: () => void; onPublished: (text: string) => Promise<void> }) {
  const library = useLibrary(), ask = useAsk();
  const [busy, setBusy] = useState<'' | 'send' | 'publish'>(''), [error, setError] = useState('');
  const host = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  // Only the effect shows here, as on a charged alert. The Build page keeps the alert's words and both alerts.
  const low = 0, [live, setLive] = useState(1);
  const [playing, setPlaying] = useState(true), [message, setMessage] = useState('');
  // Publish needs the player for the picture. A ref alone would not redraw the button once the player is there.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!host.current || !library.data) return;
    const canvas = document.createElement('canvas');
    host.current.append(canvas);
    const made = createPlayer(canvas, library.data);
    if (!made) { setMessage('This browser has no WebGL2 preview.'); return; }
    player.current = made;
    setReady(true);
    loop.current = animate(made, canvas);
    const result = made.load(draft.manifest, draft.glsl);
    setMessage(result.ok ? '' : result.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n'));
    loop.current.playing = true;
    setPlaying(true);
    Object.assign(made.state, { live, kind: low, percent: low ? 20 : 80 });
    return () => { loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; setReady(false); };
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
      <p className="soft small">by {draft.username || `account ${draft.github_id}`}{draft.guest && <span className="tag">Guest</span>} · {draft.published ? `Version ${draft.published} is published; this draft has changes since` : 'Saved draft'}</p>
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
        {!mine && <button type="button" disabled={!!busy || !!message} aria-busy={busy === 'send' || undefined} onClick={async () => {
          const name = draft.username || 'this author';
          const yes = await ask(`Send ${draft.manifest.title} to review?`, <>
            <p>It moves to the Waiting tab as {name}'s submission, where you can approve or reject it. They see it as waiting for review.</p>
            <p className="soft small">It works even if they never accepted the terms. Those are what let an effect be shown here and offered in the app, so check before you approve one from someone who hasn't.</p>
          </>, ['yes', 'Send to review', false]);
          if (!yes) return;
          setBusy('send'); setError('');
          try {
            await api('POST', `/api/admin/drafts/${draft.github_id}/${draft.id}/submit`, {});
            await onPublished(`${draft.manifest.title} is waiting for review, as ${name}'s submission.`);
          } catch (e) { setError((e as Error).message); }
          setBusy('');
        }}>Send to review</button>}
        {(draft.guest || mine) && <button type="button" className="main" disabled={!!busy || !!message || !ready} aria-busy={busy === 'publish' || undefined} onClick={async () => {
          const name = draft.username || 'this guest';
          const yes = await ask(`Publish ${draft.manifest.title}?`, mine
            ? <p>It goes public under your name, on this site and in the app.</p>
            : <>
              <p>It goes public under {name}'s name, on this site and in the app, without them submitting it. They cannot take it down themselves; you can unpublish it later.</p>
              <p className="soft small">This works only if they accepted the terms when they submitted an effect before.</p>
            </>, ['yes', 'Publish', true]);
          if (!yes || !player.current) return;
          setBusy('publish'); setError('');
          try {
            const picture = await player.current.picture();
            if (mine) await api('POST', '/api/admin/publish', { id: draft.id, picture });
            else await api('POST', `/api/admin/drafts/${draft.github_id}/${draft.id}/publish`, { picture });
            await onPublished(mine ? `${draft.manifest.title} is published.` : `${draft.manifest.title} is published, with ${name}'s name on it.`);
          } catch (e) { setError((e as Error).message); }
          setBusy('');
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
  const [working, setWorking] = useState<'' | 'approve' | 'reject'>('');
  const finish = async (text: string, job: () => Promise<unknown>, key: 'approve' | 'reject') => {
    if (working) return;
    setCanApprove(false); setWorking(key);
    try { await job(); await done(text); } catch (e) {
      setWorking('');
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
        <button type="button" className="main" disabled={!canApprove || !!working} aria-busy={working === 'approve' || undefined} onClick={() => finish(`${s.manifest.title} is published.`, async () => api('POST', `/api/admin/submissions/${s.number}/approve`, { picture: await player.current!.picture() }), 'approve')}>{working === 'approve' ? 'Publishing' : 'Approve and publish'}</button>
        <button type="button" onClick={onEdit}>Edit the code</button>
        <button type="button" className="quiet" onClick={async () => { if (await block(s.github_id, s.username)) onClose(); }}>Block this person</button>
      </PageHead>
      <p className={'small message ' + (note[1] ? 'bad' : 'soft')} aria-live="polite">{note[0]}</p>
      {heavy.length > 0 && <p className="small bad">Too heavy for the rules people submit under. {heavy.map(h => `Line ${h.line}: ${h.text}.`).join(' ')}</p>}
      {canApprove && <p className="row small"><button type="button" className="small" onClick={measure}>Time it</button>
        {speed && <span className={speed.slow ? 'bad' : 'soft'} aria-live="polite">{speed.text}</span>}</p>}
      <div className="reject">
        <label className="field">Or say why not<textarea rows={2} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <button type="button" disabled={!!working} aria-busy={working === 'reject' || undefined} onClick={() => reason.trim() ? finish(`${s.manifest.title} was rejected.`, () => api('POST', `/api/admin/submissions/${s.number}/reject`, { note: reason }), 'reject') : stop('Write a short note, so they know what to change.')}>Reject</button>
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
  useLeaveGuard(dirty, () => 'Your changes to the code are not saved yet.');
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
    leave={async () => { if (await mayLeave(ask)) onClose(); }} />;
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
        <button type="button" className="main" disabled={!dirty || busy} aria-busy={busy || undefined} onClick={save}>{busy ? 'Saving' : 'Save changes'}</button>
      </PageHead>
      {bench.panel(work, { history, changed, said, lockName: true, saved, note: <p className={'small message' + (note[1] ? ' bad' : '')} aria-live="polite">{note[0]}</p> })}
    </Frame>
  );
}

/**
 * The Categories tab's list: drag a row by its handle to sort (or use the arrow keys on it), tap a row to pick it.
 * Other stays last. Each change signs the app's list again, so phones see it on their next look.
 */
function CategoryList({ data, picked, onPick, onDone, onRenamed }: {
  data: CategoryData; picked: string; onPick: (c: string) => void; onDone: (text: string, bad?: boolean) => Promise<void>; onRenamed: (to: string) => void;
}) {
  const ask = useAsk();
  const [busy, setBusy] = useState(''), [name, setName] = useState('');
  const movable = data.categories.filter(c => c !== 'Other');
  const [order, setOrder] = useState(movable);
  const [dragging, setDragging] = useState<string | null>(null);
  useEffect(() => { setOrder(data.categories.filter(c => c !== 'Other')); }, [data]);
  const run = async (text: string, job: () => Promise<unknown>, key = 'order') => {
    if (busy) return;
    setBusy(key);
    // A failed save puts the list back as the server has it.
    try { await job(); await onDone(text); } catch (e) { setOrder(data.categories.filter(c => c !== 'Other')); await onDone((e as Error).message, true); }
    setBusy('');
  };
  const count = (c: string) => data.effects.filter(e => e.categories.includes(c)).length;
  const save = (next: string[], text: string) => { if (next.join('\n') !== movable.join('\n')) run(text, () => api('POST', '/api/admin/categories/order', { names: next })); };
  const moved = (from: number, to: number) => { const next = [...order]; const [c] = next.splice(from, 1); next.splice(to, 0, c); return next; };
  const rename = async (c: string) => {
    let to = c;
    const yes = await ask(`Rename ${c}`, <label className="field">New name<input defaultValue={c} maxLength={24} autoFocus onInput={e => { to = e.currentTarget.value; }} /></label>, ['yes', 'Rename', true]);
    const n = to.trim();
    if (yes && n && n !== c) run(`${c} is now ${n}.`, async () => { await api('POST', '/api/admin/categories/rename', { from: c, to: n }); if (picked === c) onRenamed(n); }, 'rename:' + c);
  };
  const remove = async (c: string) => {
    if (await ask(`Delete ${c}?`, <p>{counted(count(c), 'effect leaves', 'effects leave')} it. Any left in no category go to Other.</p>, ['yes', 'Delete', true]))
      run(`${c} is deleted.`, async () => { await api('POST', '/api/admin/categories/delete', { name: c }); if (picked === c) onPick(c); }, 'delete:' + c);
  };
  const row = (c: string, i: number) => {
    const fixed = c === 'Other';
    return <li key={c} className={'cat' + (c === picked ? ' picked' : '') + (c === dragging ? ' dragging' : '') + (busy === 'order' ? ' saving' : '')}
      draggable={!fixed && !busy} onDragStart={e => { setDragging(c); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={e => { if (!dragging || fixed) return; e.preventDefault(); const from = order.indexOf(dragging); if (from !== i) setOrder(moved(from, i)); }}
      onDragEnd={() => { setDragging(null); save(order, 'The new order is saved.'); }}>
      {fixed ? <span className="grip" aria-hidden="true" />
        : <button type="button" className="grip" aria-label={`Move ${c}: drag, or press the up and down arrows`} disabled={!!busy}
            onKeyDown={e => {
              const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
              if (to < 0 || to >= order.length) return;
              e.preventDefault(); const next = moved(i, to); setOrder(next); save(next, `${c} moved ${to < i ? 'up' : 'down'}.`);
            }}>⠿</button>}
      <button type="button" className="cat-name" aria-pressed={c === picked} onClick={() => onPick(c)}>{c}<span className="soft small">{count(c)}</span></button>
      {!fixed && <span className="cat-tools">
        <button type="button" className="quiet" disabled={!!busy} aria-busy={busy === 'rename:' + c || undefined} onClick={() => rename(c)}>Rename</button>
        <button type="button" className="quiet" disabled={!!busy} aria-busy={busy === 'delete:' + c || undefined} onClick={() => remove(c)}>Delete</button>
      </span>}
    </li>;
  };
  return <div className="info cat-list">
    <div className="title"><h2>Categories</h2></div>
    <ul className="cats">{[...order, 'Other'].filter(c => data.categories.includes(c)).map(row)}</ul>
    <form className="new-cat" onSubmit={e => { e.preventDefault(); const n = name.trim(); if (n) run(`${n} is added.`, async () => { await api('POST', '/api/admin/categories', { name: n }); setName(''); }, 'add'); }}>
      <input aria-label="New category" value={name} maxLength={24} onChange={e => setName(e.target.value)} placeholder="New category" />
      <button type="submit" disabled={!!busy || !name.trim()} aria-busy={busy === 'add' || undefined}>Add</button>
    </form>
  </div>;
}
