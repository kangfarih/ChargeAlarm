import { useQueries } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Choice, Face, Failed, Loading } from '../components/bits';
import { Modal, useAsk } from '../components/Dialog';
import { api, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { createPlayer, type Player } from '../lib/player.js';
import { signInHref, useLibrary, useMe } from '../lib/queries';

interface Submission { number: number; id: string; manifest: Manifest; glsl: string; created_at: string; username: string; github_id: string; guest: boolean; published_source: string | null }
interface Draft { id: string; manifest: Manifest; glsl: string; revision: number; updated_at: string; github_id: string; username: string | null; guest: boolean }
interface Report { number: number; id: string; reason: string; created_at: string; reporter: string | null; title: string | null; author: string | null; author_id: string | null }
interface Published { id: string; version: number; entry: { title: string; thumb: string }; author: string | null }
interface Blocked { github_id: string; username: string }

const when = (t: string) => new Date(t).toLocaleString();
type ReviewTab = 'all' | 'waiting' | 'drafts' | 'reports' | 'published' | 'blocked';
type ReviewSort = 'newest' | 'oldest' | 'name';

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
  const library = useLibrary();
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const [open, setOpen] = useState<Submission | null>(null);
  const [openDraft, setOpenDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<ReviewTab>('waiting');
  const [query, setQuery] = useState('');
  const [maker, setMaker] = useState('any');
  const [sort, setSort] = useState<ReviewSort>('newest');
  const previewHost = useRef<HTMLDivElement>(null);
  const previewPlayer = useRef<Player | null>(null);
  const previewLoop = useRef<Loop | null>(null);
  const [preview, setPreview] = useState<{ key: string; title: string; manifest?: Manifest; glsl?: string; thumb?: string } | null>(null);
  const [previewLow, setPreviewLow] = useState(0);
  const [previewLive, setPreviewLive] = useState(1);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [subs, drafts, live, told, people] = useQueries({ queries: [
    { queryKey: ['admin', 'submissions'], queryFn: () => api<Submission[]>('GET', '/api/admin/submissions') },
    { queryKey: ['admin', 'drafts'], queryFn: () => api<Draft[]>('GET', '/api/admin/drafts') },
    { queryKey: ['discover'], queryFn: () => api<Published[]>('GET', '/api/discover') },
    { queryKey: ['admin', 'reports'], queryFn: () => api<Report[]>('GET', '/api/admin/reports') },
    { queryKey: ['admin', 'people'], queryFn: () => api<Blocked[]>('GET', '/api/admin/people') },
  ] });
  const all = [subs, drafts, live, told, people];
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
  const none = (text: string) => <p className="soft">{text}</p>;
  const text = query.trim().toLowerCase();
  const matches = (title: string, owner = '') => (!text || title.toLowerCase().includes(text) || owner.toLowerCase().includes(text))
    && (maker === 'any' || (maker === 'guest' ? owner.startsWith('guest-') : !owner.startsWith('guest-')));
  const waiting = [...(subs.data ?? [])].filter(s => matches(s.manifest.title, s.username)).sort((a, b) => sort === 'name'
    ? a.manifest.title.localeCompare(b.manifest.title)
    : sort === 'oldest' ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at));
  const unsent = [...(drafts.data ?? [])].filter(d => matches(d.manifest.title, d.username || d.github_id)).sort((a, b) => sort === 'name'
    ? a.manifest.title.localeCompare(b.manifest.title)
    : sort === 'oldest' ? a.updated_at.localeCompare(b.updated_at) : b.updated_at.localeCompare(a.updated_at));
  const reports = [...(told.data ?? [])].filter(r => matches(r.title || r.id, r.reporter || '')).sort((a, b) => sort === 'name'
    ? (a.title || a.id).localeCompare(b.title || b.id)
    : sort === 'oldest' ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at));
  const published = [...(live.data ?? [])].filter(e => matches(e.entry.title, e.author || '')).sort((a, b) => sort === 'name'
    ? a.entry.title.localeCompare(b.entry.title)
    : b.version - a.version);
  const blocked = [...(people.data ?? [])].filter(p => matches(p.username || p.github_id)).sort((a, b) => (a.username || a.github_id).localeCompare(b.username || b.github_id));
  const tabs: [ReviewTab, string, number][] = [
    ['all', 'All', (subs.data?.length ?? 0) + (drafts.data?.length ?? 0) + (told.data?.length ?? 0) + (live.data?.length ?? 0) + (people.data?.length ?? 0)],
    ['waiting', 'Waiting', subs.data?.length ?? 0],
    ['drafts', 'Saved drafts', drafts.data?.length ?? 0],
    ['reports', 'Reports', told.data?.length ?? 0],
    ['published', 'Published', live.data?.length ?? 0],
    ['blocked', 'Blocked', people.data?.length ?? 0],
  ];
  useEffect(() => {
    if (!preview && waiting[0]) setPreview({ key: `submission-${waiting[0].number}`, title: waiting[0].manifest.title, manifest: waiting[0].manifest, glsl: waiting[0].glsl });
  }, [waiting, preview]);
  useEffect(() => {
    if (!previewHost.current || preview?.manifest === undefined || preview?.glsl === undefined || !library.data) return;
    const canvas = document.createElement('canvas');
    previewHost.current.replaceChildren(canvas);
    const made = createPlayer(canvas, library.data);
    if (!made) return;
    previewPlayer.current = made;
    previewLoop.current = animate(made, canvas);
    previewLoop.current.playing = previewPlaying;
    made.load(preview.manifest, preview.glsl);
    Object.assign(made.state, { live: previewLive, kind: previewLow, percent: previewLow ? 20 : 80 });
    return () => { previewLoop.current?.stop(); made.destroy(); previewPlayer.current = null; };
  }, [preview, library.data]);
  useEffect(() => {
    if (previewPlayer.current) Object.assign(previewPlayer.current.state, { live: previewLive, kind: previewLow, percent: previewLow ? 20 : 80 });
  }, [previewLow, previewLive]);
  if (all.some(q => q.isPending)) return <main><Loading>Loading the review queue…</Loading></main>;
  if (failed) return <main><Failed error={failed.error} retry={refresh}>The review queue could not be loaded.</Failed></main>;

  return (
    <main className="review browse">
      <aside className="review-stage">
        <div className="review-preview">
          {preview?.thumb ? <img src={preview.thumb} alt="" /> : <div ref={previewHost} className="screen"><Face dim={preview?.manifest?.dimCenter} /></div>}
          {preview && <div className="review-preview-info"><strong>{preview.title}</strong></div>}
        </div>
        {preview && preview.glsl && (
          <div className="review-preview-controls">
            <Choice label="Alarm" options={[[0, 'Charged'], [1, 'Low battery']]} value={previewLow} onPick={setPreviewLow} />
            <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={previewLive} onPick={setPreviewLive} />
            <button type="button" onClick={() => {
              if (!previewLoop.current) return;
              previewLoop.current.playing = !previewLoop.current.playing;
              setPreviewPlaying(previewLoop.current.playing);
            }}>{previewPlaying ? 'Pause' : 'Play'}</button>
          </div>
        )}
      </aside>
      <section className="review-browse">
      <div className="bar">
        <div><h1>Review</h1><p className="soft small">{subs.data!.length} waiting · {drafts.data!.length} saved drafts · {told.data!.length} reports</p></div>
        <button type="button" onClick={() => refresh()}>Refresh</button>
      </div>
      <p aria-live="polite" className={message[1] ? 'bad' : ''}>{message[0]}</p>
      <div className="tools" role="search">
        <label className="search"><span className="hidden">Search review items</span><input type="search" placeholder="Search name or maker" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="sort"><span className="soft small">Maker</span><select value={maker} onChange={e => setMaker(e.target.value)}><option value="any">Anyone</option><option value="guest">Guests</option><option value="github">GitHub</option></select></label>
        <label className="sort"><span className="soft small">Sort</span><select value={sort} onChange={e => setSort(e.target.value as ReviewSort)}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option></select></label>
      </div>
      <div className="filters" role="group" aria-label="Review category">
        {tabs.map(([value, label, count]) => <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>{label} <span className="count-badge">{count}</span></button>)}
      </div>

      {(tab === 'all' || tab === 'waiting') && <section className="review-section">
        <h2>Waiting for review <span className="count-badge">{waiting.length}</span></h2>
        {waiting.length ? <ul className="review-grid">{waiting.map(s => (
          <li className={`review-card waiting-card${preview?.key === `submission-${s.number}` ? ' selected' : ''}`} key={s.number}
            onClick={() => setPreview({ key: `submission-${s.number}`, title: s.manifest.title, manifest: s.manifest, glsl: s.glsl })}
            onMouseEnter={() => setPreview({ key: `submission-${s.number}`, title: s.manifest.title, manifest: s.manifest, glsl: s.glsl })}>
            <ReviewMiniPreview manifest={s.manifest} glsl={s.glsl} />
            <div className="review-card-body"><span className="status new">Waiting</span><strong>{s.manifest.title}</strong><p className="soft small">by {s.username}{s.guest && <span className="tag">Guest</span>}</p><p className="soft small">{when(s.created_at)}{s.published_source ? ' · update' : ''}</p></div>
            <button type="button" className="main" onClick={() => setOpen(s)}>Review</button>
          </li>))}</ul> : none(tab === 'waiting' ? 'Nothing is waiting.' : '')}
      </section>}

      {(tab === 'all' || tab === 'drafts') && <section className="review-section">
        <h2>Saved drafts, not submitted <span className="count-badge">{unsent.length}</span></h2>
        {unsent.length ? <ul className="review-grid">{unsent.map(d => (
          <li className={`review-card${preview?.key === `draft-${d.github_id}-${d.id}` ? ' selected' : ''}`} key={`${d.github_id}-${d.id}`}
            onClick={() => setPreview({ key: `draft-${d.github_id}-${d.id}`, title: d.manifest.title, manifest: d.manifest, glsl: d.glsl })}>
            <ReviewMiniPreview manifest={d.manifest} glsl={d.glsl} />
            <div className="review-card-body"><span className="status draft">Draft</span><strong>{d.manifest.title}</strong><p className="soft small">by {d.username || `account ${d.github_id}`}{d.guest && <span className="tag">Guest</span>}</p><p className="soft small">Saved {when(d.updated_at)}</p></div>
            <button type="button" onClick={() => setOpenDraft(d)}>View & edit</button>
          </li>))}</ul> : none(tab === 'drafts' ? 'No unsent drafts.' : '')}
      </section>}

      {(tab === 'all' || tab === 'reports') && <section className="review-section">
        <h2>Reports <span className="count-badge">{reports.length}</span></h2>
        {reports.length ? <ul className="review-list">{reports.map(r => (
          <li className="entry" key={r.number}><div><strong>{r.title || r.id}</strong><p>{r.reason}</p><p className="soft small">from {r.reporter || 'someone'}, {when(r.created_at)}</p></div><div className="row">
            {r.title && <button type="button" onClick={() => unpublish(r.id, r.title!)}>Unpublish</button>}
            {r.author_id && r.author_id !== myId && <button type="button" onClick={() => block(r.author_id!, r.author ?? 'this person')}>Block {r.author}</button>}
            <button type="button" onClick={() => act('The report is closed.', () => api('POST', `/api/admin/reports/${r.number}/close`))}>Close report</button>
          </div></li>))}</ul> : none('No open reports.')}
      </section>}

      {(tab === 'all' || tab === 'published') && <section className="review-section">
        <h2>Published <span className="count-badge">{published.length}</span></h2>
        {published.length ? <ul className="review-grid">{published.map(e => (
          <li className={`review-card published-card${preview?.key === `published-${e.id}` ? ' selected' : ''}`} key={e.id}
            onClick={() => setPreview({ key: `published-${e.id}`, title: e.entry.title, thumb: '/' + e.entry.thumb })}><img src={'/' + e.entry.thumb} alt="" loading="lazy" /><div className="review-card-body"><span className="status published-status">Published</span><strong>{e.entry.title}</strong><p className="soft small">version {e.version}{e.author ? ', by ' + e.author : ''}</p></div><button type="button" onClick={event => { event.stopPropagation(); unpublish(e.id, e.entry.title); }}>Unpublish</button></li>))}</ul> : none('Nothing is published.')}
      </section>}

      {(tab === 'all' || tab === 'blocked') && <section className="review-section">
        <h2>Blocked people <span className="count-badge">{blocked.length}</span></h2>
        {blocked.length ? <ul className="review-list">{blocked.map(p => (
          <li className="entry" key={p.github_id}><div><strong>{p.username || `account ${p.github_id}`}</strong></div><button type="button" onClick={() => act('Unblocked.', () => api('POST', `/api/admin/people/${p.github_id}/block`, { blocked: false }))}>Unblock</button></li>))}</ul> : none('Nobody.')}
      </section>}
      </section>
      {openDraft && <DraftEditor draft={openDraft} onClose={() => setOpenDraft(null)} done={async (text, bad) => { say(text, bad); await refresh(); }} />}
      {open && <Check s={open} onClose={() => setOpen(null)} block={block} done={async (text, bad) => { say(text, bad); await refresh(); }} />}
    </main>
  );
}

function ReviewMiniPreview({ manifest, glsl }: { manifest: Manifest; glsl: string }) {
  const library = useLibrary();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current || !library.data) return;
    const canvas = document.createElement('canvas');
    host.current.replaceChildren(canvas);
    const made = createPlayer(canvas, library.data);
    if (!made) return;
    const loop = animate(made, canvas);
    made.load(manifest, glsl);
    return () => { loop.stop(); made.destroy(); canvas.remove(); };
  }, [library.data, manifest, glsl]);
  return <div className="mini-preview screen"><div ref={host} className="layer" /><Face dim={manifest.dimCenter} /></div>;
}

function DraftEditor({ draft, onClose, done }: { draft: Draft; onClose: () => void; done: (text: string, bad?: boolean) => Promise<void> }) {
  const library = useLibrary();
  const host = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  const [code, setCode] = useState(draft.glsl);
  const [manifest, setManifest] = useState(draft.manifest);
  const [revision, setRevision] = useState(draft.revision);
  const [message, setMessage] = useState('The saved draft is ready to preview.');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!host.current || !library.data) return;
    const canvas = document.createElement('canvas');
    host.current.append(canvas);
    const made = createPlayer(canvas, library.data);
    if (!made) { setMessage('This browser has no WebGL2 preview.'); return; }
    player.current = made;
    loop.current = animate(made, canvas);
    const result = made.load(manifest, code);
    if (!result.ok) setMessage(result.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n'));
    return () => { loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; };
  }, [library.data]);

  const rebuild = (next = code) => {
    if (!player.current) return;
    const result = player.current.load(manifest, next);
    setMessage(result.ok ? 'It runs.' : result.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n'));
  };
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await api<{ revision: number }>('PUT', `/api/admin/drafts/${encodeURIComponent(draft.github_id)}/${draft.id}`, {
        manifest, glsl: code, revision,
      });
      setRevision(result.revision);
      setMessage('Saved.');
      await done(`${draft.manifest.title} was saved.`);
    } catch (e) {
      setMessage((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Modal onClose={onClose} label={draft.manifest.title}>
      {close => <>
        <div className="draft-editor">
          <div className="draft-preview">
            <div className="screen"><div ref={host} className="layer" /><Face dim={manifest.dimCenter} /></div>
          </div>
          <div className="draft-work">
            <h1>{manifest.title}</h1>
            <p className="soft small">by {draft.username || `account ${draft.github_id}`}{draft.guest && <span className="tag">Guest</span>}</p>
            <label className="field">Name<input value={manifest.title} maxLength={40} onChange={e => setManifest(m => ({ ...m, title: e.target.value }))} /></label>
            <p className={'small ' + (message === 'It runs.' || message === 'Saved.' || message.startsWith('The saved') ? 'soft' : 'bad')} aria-live="polite">{message}</p>
            <textarea className="draft-code" aria-label="Shader code" value={code} wrap="off" onChange={e => { const next = e.target.value; setCode(next); rebuild(next); }} />
            <div className="row end">
              <button type="button" disabled={busy} onClick={() => close()}>Close</button>
              <button type="button" className="main" disabled={busy} onClick={save}>Save draft</button>
            </div>
          </div>
        </div>
      </>}
    </Modal>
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
