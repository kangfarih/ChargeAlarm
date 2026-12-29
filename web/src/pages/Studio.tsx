import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { migrateEffect } from '../../shared/params.mjs';
import { checkManifest, checkOnline, heavyCode } from '../../shared/rules.mjs';
import { Blocked, Forget } from '../components/Account';
import { Card, Chips, counted, Frame, matches, Menu, Tools, useFilters, useTyped } from '../components/Browse';
import { Failed, Loading } from '../components/bits';
import { useAsk } from '../components/Dialog';
import { Icon, IconButton } from '../components/Icon';
import { History, useWorkbench } from '../components/Workbench';
import { api, type BuiltIn, type Library, type Me } from '../lib/api';
import { textOf, useAutosave } from '../lib/autosave';
import { draftFrom, standard, STATUSES, statusOf, usePictures, when, type Draft, type Status } from '../lib/drafts';
import { useLeaveGuard } from '../lib/leave';
import { signInHref, useCategories, useLibrary, useMe } from '../lib/queries';
import { pictureOf } from '../lib/thumbs';
import { useGuest } from '../lib/useGuest';
import { useWide } from '../lib/useWide';
import { EditorHead, More, type Main, type MoreActions } from './StudioEditor';

/** Your effects at /studio, and the editor of one at /studio/<id>. Both are one page, so the preview stays as it is. */
export default function Studio() {
  const me = useMe(), from = useSearchParams()[0].get('from');
  useEffect(() => { document.title = 'Build - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  if (from) return <Navigate to={'/start?from=' + encodeURIComponent(from)} replace />;   // links from before /start
  if (me.isPending) return <main><Loading>Checking who you are…</Loading></main>;
  // A later refresh that fails keeps the page, and the text in the editor.
  if (me.isError && me.data === undefined) return <main><Failed error={me.error} retry={() => me.refetch()}>The Studio could not start.</Failed></main>;
  if (!me.data) return <Welcome />;
  if (me.data.blocked) return <Blocked />;
  return <Loader key={me.data.githubId} me={me.data} />;
}

function Welcome() {
  const guest = useGuest(), { pathname } = useLocation();
  const [busy, setBusy] = useState(false);
  return (
    <main className="welcome-page">
      <h1>Make your own effect</h1>
      <p className="soft">Write a shader, try it on a phone screen, and submit it for review. Once the admin approves it, everyone with the app can use it.</p>
      <div className="ways">
        <section className="panel">
          <h2>Start as a guest</h2>
          <p className="soft small">No account needed. Your effects are kept for this browser. You can sign in with GitHub later, and they come with you.</p>
          <button type="button" className="main" disabled={busy} onClick={async () => { setBusy(true); await guest(); setBusy(false); }}>{busy ? 'Starting…' : 'Continue as guest'}</button>
        </section>
        <section className="panel">
          <h2>Sign in with GitHub</h2>
          <p className="soft small">Keep your effects on any device, with your GitHub name next to the ones that are published.</p>
          <a className="button" href={signInHref(pathname)}>Sign in with GitHub</a>
        </section>
      </div>
    </main>
  );
}

function Loader({ me }: { me: Me }) {
  const library = useLibrary();
  const drafts = useQuery({ queryKey: ['drafts', me.githubId], queryFn: () => api<Draft[]>('GET', '/api/drafts'), staleTime: Infinity, gcTime: 0 });
  if (library.isPending || drafts.isPending) return <main><Loading>Opening the Studio…</Loading></main>;
  if (!library.data || !drafts.data) return <main><Failed error={library.error ?? drafts.error} retry={() => { library.refetch(); drafts.refetch(); }}>The Studio could not open.</Failed></main>;
  return <Workspace me={me} library={library.data} first={drafts.data} />;
}

/** From this many effects on, there is something to search. */
const MANY = 9;

/**
 * Your effects. Drafts are plain objects that the inputs change in place, and render() redraws: that keeps the
 * text and the focus where they are while someone types, the way an editor should.
 */
function Workspace({ me, library, first }: { me: Me; library: Library; first: Draft[] }) {
  const ask = useAsk(), client = useQueryClient(), navigate = useNavigate(), location = useLocation(), { id } = useParams();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const wide = useWide(), categories = useCategories(), pictures = usePictures(library);

  const original = (e: BuiltIn): Draft => ({ ...draftFrom(e, e.manifest.id, e.manifest.title), untouched: true });
  const mine = useRef<Draft[] | null>(null);
  // The admin also gets the app's own effects in the list, ready to change and publish.
  mine.current ??= [...structuredClone(first), ...(me.admin ? library.builtIn.filter(e => !first.some(d => d.id === e.manifest.id)).map(original) : [])];
  const drafts = mine.current, many = drafts.length >= MANY;

  const [filters, change] = useFilters({ q: '', status: 'all', category: '', sort: 'edited' }, { status: STATUSES.map(([v]) => v), sort: ['edited', 'name'] });
  const [typed, setTyped] = useTyped(filters.q, v => change({ q: v }), 150);
  const shown = drafts.filter(d => !many || ((filters.status === 'all' || statusOf(d) === filters.status) && (!filters.category || d.manifest.category === filters.category) && matches(filters.q, d.manifest.title, d.id)));
  // Last edited first; the app's own effects, which nobody edited, come after.
  shown.sort((x, y) => (many && filters.sort === 'name' ? (x.manifest.title || x.id).localeCompare(y.manifest.title || y.id) : (y.updated_at ?? '').localeCompare(x.updated_at ?? '')));

  // The open effect: the address says which one is edited. Beside the list, with room for it, the picked one plays.
  const [picked, setPicked] = useState('');
  const find = (x: string) => drafts.find(d => d.id === x);
  const cur = (id ? find(id) : wide ? find(picked) ?? shown[0] : null) ?? null;
  useEffect(() => { if (id) setPicked(id); }, [id]);
  const ready = useRef(new WeakSet<Draft>());
  if (cur && !ready.current.has(cur)) {
    ready.current.add(cur);
    // An older effect keeps its sliders in the manifest: move them into the code, as declarations.
    const moved = migrateEffect(cur.manifest, cur.glsl);
    if (moved.changed) { cur.manifest = moved.manifest; cur.glsl = moved.glsl; }
    cur.glsl = standard(cur.id, cur.glsl);
  }

  const { saver, state } = useAutosave(cur, d => {
    checkManifest({ ...d.manifest, version: 1 }, d.glsl, library.textureFiles, { unfinished: true });
    checkOnline(d.manifest, d.glsl);
  });
  useLeaveGuard(() => !!saver?.dirty(), () => `Your latest changes to ${cur?.manifest.title || cur?.id} are not saved${state.kind === 'failed' ? `: ${state.reason}` : '.'}`, () => saver!.flush());
  const bench = useWorkbench(library, cur), { player, result, mustRun } = bench;
  const changed = () => { saver?.touch(); render(); };
  // The code as it was when the editor opened, for the Controls tab to mark what changed since.
  const before = useMemo(() => cur?.glsl ?? null, [cur, id]);

  const [doing, setDoing] = useState('');
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const [showHistory, setShowHistory] = useState(false);
  useEffect(() => { setMessage(['', false]); setShowHistory(false); }, [cur]);
  async function act(label: string, job: () => Promise<string | void>) {
    if (doing) return;
    setDoing(label); setMessage(['', false]);
    try { setMessage([(await job()) || '', false]); } catch (e) { setMessage([(e as Error).message, true]); }
    setDoing('');
  }

  /** What the server knows now: reviews and versions, and the text too where someone else changed it. */
  async function refresh() {
    const fresh = await api<Draft[]>('GET', '/api/drafts');
    for (const f of fresh) {
      const d = mine.current!.find(x => x.id === f.id);
      if (!d) mine.current!.push(f);
      else if (f.revision !== d.revision && !(d === cur && saver!.dirty())) {
        Object.assign(d, f); ready.current.delete(d);
        if (d === cur) { d.glsl = standard(d.id, d.glsl); saver!.accept(); bench.open(d); }
      } else Object.assign(d, { published: f.published, submission: f.submission });
    }
    render();
  }
  const saveNow = async (even = false) => {
    if (!(await saver!.flush(even))) throw new Error('It could not be saved, so nothing was sent. The reason is shown by the name.');
  };
  // The picture people see is drawn at the effect's own detail level.
  const publish = () => act('Publish', async () => {
    mustRun(); await saveNow(true);
    const r = await api<{ version: number }>('POST', '/api/admin/publish', { id: cur!.id, picture: await player.current!.picture() });
    await refresh();
    client.invalidateQueries({ queryKey: ['discover'] });
    return `Published as version ${r.version}. The app offers it the next time it is opened.`;
  });
  /** Other is where an effect starts, so the first time it is sent someone should have looked at it. */
  async function pickCategory(d: Draft): Promise<boolean> {
    if (categories.includes(d.manifest.category) && (d.manifest.category !== 'Other' || d.submission || d.published)) return true;
    const pick = { current: 'Other' };
    if (!(await ask('Pick a category', <label className="field">Where people find it in the app<select autoFocus defaultValue="Other" onChange={e => { pick.current = e.target.value; }}>
      {categories.map(c => <option key={c}>{c}</option>)}</select></label>, ['yes', 'Submit', true]))) return false;
    if (d.manifest.category !== pick.current) { d.manifest.category = pick.current; changed(); }
    return true;
  }
  const submit = () => act('Submit', async () => {
    const d = cur!;
    mustRun();
    const [heavy] = heavyCode(d.glsl);
    if (heavy) throw new Error(`It would be too slow on a phone. Line ${heavy.line}: ${heavy.text}.`);
    if (!(await pickCategory(d))) return;
    await saveNow();
    try { await api('POST', '/api/submissions', { id: d.id }); } catch (e) {
      if ((e as { code?: string }).code !== 'terms') throw e;
      const yes = await ask('Before your first submission', <>
        <p>The effect is your own work, and Battery Alarm may show it here and offer it in its apps for free. It stays yours.</p>
        <p><Link to="/terms" target="_blank">Read the full terms</Link></p>
      </>, ['yes', 'Accept and submit', true]);
      if (!yes) return 'Not submitted.';
      await api('POST', '/api/terms');
      await api('POST', '/api/submissions', { id: d.id });
    }
    await refresh();
    return 'Submitted. You will see the answer here.';
  });
  const withdraw = () => act('Withdraw', async () => {
    await api('POST', `/api/submissions/${cur!.submission!.number}/withdraw`);
    await refresh();
    saver!.again();
    return 'Withdrawn. You can change it and submit it again.';
  });
  const unpublish = async () => {
    if (await ask(`Unpublish ${cur!.manifest.title}?`, <p>It disappears from this site and from the list in the app. Phones that installed it keep it.</p>, ['yes', 'Unpublish', true]))
      act('Unpublish', async () => { await api('POST', '/api/admin/unpublish', { id: cur!.id }); await refresh(); return 'Unpublished.'; });
  };
  const keep = () => act('Keep', async () => { await saveNow(); await api('POST', `/api/drafts/${cur!.id}/keep`); return 'Version saved. You find it in History.'; });
  const remove = async () => {
    const d = cur!, base = me.admin && library.builtIn.find(e => e.manifest.id === d.id);
    if (!(await ask(`Delete ${d.manifest.title || d.id}?`, <p>{base ? 'Your changes are removed. The one that comes with the app stays.' : d.published ? 'The published version stays published.' : 'This cannot be undone.'}</p>, ['yes', 'Delete', true]))) return;
    act('Delete', async () => {
      // A save that arrives after the deletion would make the effect again.
      await saver!.stop();
      try { await api('DELETE', '/api/drafts/' + d.id); } catch (e) { saver!.resume(); throw e; }
      saver!.accept();
      if (id) back();
      mine.current = mine.current!.flatMap(x => (x !== d ? [x] : base ? [original(base)] : []));
      setPicked('');
    });
  };

  // Someone else sent it into review, or this did in another tab: show that, with the way out.
  const held = state.kind === 'failed' && state.stuck === 'waiting';
  useEffect(() => { if (held) refresh().catch(() => {}); }, [held]); // eslint-disable-line react-hooks/exhaustive-deps

  // Editing from the list adds one step to go back over; opened from a link, the list takes the editor's place.
  const back = () => { if (location.state?.fromList) navigate(-1); else navigate('/studio', { replace: true }); };
  const listAt = useRef(0), FROM_LIST = { fromList: true }, leaveList = () => { listAt.current = scrollY; };
  const edit = (d: Draft) => { leaveList(); navigate('/studio/' + d.id, { state: FROM_LIST }); };
  useLayoutEffect(() => { scrollTo({ top: id ? 0 : listAt.current }); }, [id]);

  const waits = cur?.submission?.status === 'submitted', saved = !!cur?.revision;
  const main: Main = waits ? { label: 'Withdraw', run: withdraw, quiet: true }
    : me.admin ? { label: 'Publish', run: publish, off: !result.ok } : { label: 'Submit', run: submit, off: !result.ok };
  main.busy = doing === main.label; main.off ||= !!doing;
  const more: MoreActions = {
    ...(id && !waits && { category: (c: string) => { cur!.manifest.category = c; changed(); } }),
    ...(id && saved && !waits && { keep, history: () => setShowHistory(true) }),
    ...(me.admin && cur?.published && { unpublish }), ...(saved && { remove }),
  };
  const note = <p className={'small message' + (message[1] ? ' bad' : '')} aria-live="polite">{message[0]}</p>;

  const st = cur && statusOf(cur);
  const line = !cur ? '' : [st === 'published' ? `Published, version ${cur.published}` : STATUSES.find(([v]) => v === st)![2], cur.updated_at && `saved ${when(cur.updated_at)}`].filter(Boolean).join(', ');
  const stage = bench.stage(!!id, cur && (
    <div className="info">
      <div><h2>{cur.manifest.title || cur.id}</h2><p className="soft small">{line}</p></div>
      <div className="row actions">
        {waits ? <button type="button" className="big" disabled={main.off} aria-busy={main.busy || undefined} onClick={main.run}>Withdraw</button> : <>
          <button type="button" className="main big" onClick={() => edit(cur)}>Edit</button>
          <button type="button" className="quiet" disabled={main.off} aria-busy={main.busy || undefined} onClick={main.run}>{main.label}</button></>}
        <More draft={cur} actions={more} />
      </div>
      {note}
    </div>
  ));

  // The preview stays in the page, unseen, so it is there when they go on to their effects.
  if (id && !cur) return (
    <Frame key="studio" stage={stage} stageLabel="Preview" className="studio alone">
      <h1>This is not one of your effects</h1>
      <p className="soft">It may belong to another account, or it was deleted.</p>
      <Link className="button main" to="/studio" replace>Your effects</Link>
    </Frame>
  );
  if (id && cur) return (
    <Frame key="studio" busy={!!doing} stage={stage} stageLabel="Preview" keepStage className={'studio editing building' + (showHistory ? ' looking-back' : '')}
      head={<EditorHead draft={cur} state={state} locked={waits} main={main} more={more} onBack={back} onName={changed} />}>
      {waits && <p className="note small">Waiting for review. Withdraw it to change it.{cur.published ? ` Version ${cur.published} stays published meanwhile.` : ''}</p>}
      {cur.submission?.status === 'rejected' && <p className="note small"><strong>Changes asked:</strong> {cur.submission.note}</p>}
      {showHistory ? <>
        <div className="between"><h2>History</h2><IconButton icon="close" label="Close history" className="quiet" onClick={() => setShowHistory(false)} /></div>
        <History draft={cur} base={`/api/drafts/${cur.id}`} onOpen={async old => {
          // The text it replaces goes into History first, so opening one never loses anything.
          const kept = async () => { try { return (await saver!.flush()) && !!(await api('POST', `/api/drafts/${cur.id}/keep`)); } catch { return false; } };
          if (textOf(cur) !== JSON.stringify([old.manifest, old.glsl]) && !(await kept())
            && !(await ask('Open it anyway?', <p>Your latest text could not be put in the history, so it would be lost.</p>, ['yes', 'Open', true]))) return;
          bench.replace(cur, old); changed(); setShowHistory(false);
          setMessage([`Opened the version from ${when(old.saved_at)}.`, false]);
        }} />
      </> : bench.panel(cur, { history: '', changed, said: () => {}, saved: before, readOnly: waits, autosaves: true, note })}
    </Frame>
  );

  const counts = Object.fromEntries(STATUSES.map(([v]) => [v, v === 'all' ? drafts.length : drafts.filter(d => statusOf(d) === v).length]));
  const chips = STATUSES.filter(([v]) => v !== 'app' || counts.app).map(([value, text]) => ({ value, text, count: counts[value] }));
  return (
    <Frame key="studio" stage={stage} stageLabel="Preview" className={'studio' + (drafts.length ? '' : ' alone no-effects')}>
      {(wide || !drafts.length) && <div className="bar">
        <h1 className={wide ? '' : 'hidden'}>Your effects</h1>
        {drafts.length > 0 && <Link className="button" to="/start" state={FROM_LIST}>New effect</Link>}
      </div>}
      {!drafts.length && <div className="state"><p>You have not made an effect yet. Start from one of the app’s, or from nothing.</p><p /><Link className="button main" to="/start" state={FROM_LIST}>New effect</Link></div>}
      {many && <>
        <Tools label="Search your effects" placeholder="Search your effects by name" value={typed} onChange={setTyped}>
          <Menu label="Category" value={filters.category} options={[['', 'All'], ...categories.map(c => [c, c] as const)]} onPick={v => change({ category: v })} />
          <Menu label="Sort" value={filters.sort} options={[['edited', 'Last edited'], ['name', 'A to Z']] as const} onPick={v => change({ sort: v })} />
        </Tools>
        <Chips label="Status" value={filters.status as Status} options={chips} onPick={v => change({ status: v })} />
        <p className="soft small count" aria-live="polite">{counted(shown.length, 'effect', 'effects', filters.q.trim())}</p>
      </>}
      {shown.length > 0 && <ul className="grid">
        {shown.map(d => {
          const s = statusOf(d), name = d.manifest.title || d.id;
          return <li key={d.id} className="own">
            <Card title={name} current={d === cur} tint={d.manifest.glow} img={s === 'app' ? pictures[d.id] : undefined} drawn={d.revision}
              draw={async () => (await pictureOf(library, { ...d.manifest, id: d.id }, d.glsl)) ?? pictures[d.id] ?? null}
              sub={s === 'changes' ? `Changes asked: ${d.submission!.note}` : STATUSES.find(([v]) => v === s)![2]} onClick={() => (wide ? setPicked(d.id) : edit(d))} />
            {wide && s !== 'waiting' && <Link className="pencil" to={'/studio/' + d.id} state={FROM_LIST} onClick={leaveList} aria-label={`Edit ${name}`} title="Edit"><Icon name="edit" size={18} /></Link>}
          </li>;
        })}
      </ul>}
      {drafts.length > 0 && !shown.length && <div className="state"><p><strong>None of your effects match.</strong></p><button type="button" onClick={() => change({ q: '', status: 'all', category: '' })}>Show all your effects</button></div>}
      {me.guest && <p className="soft small guest-line">You are a guest, so your effects stay in this browser. <a href={signInHref('/studio')}>Sign in with GitHub</a> to keep them anywhere.</p>}
      <div className="more"><Forget /></div>
    </Frame>
  );
}
