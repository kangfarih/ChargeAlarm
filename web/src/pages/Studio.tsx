import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { migrateEffect } from '../../shared/params.mjs';
import { checkManifest, checkOnline, heavyCode, idFromTitle } from '../../shared/rules.mjs';
import { Card, Chips, counted, Frame, matches, Menu, PageHead, Tools, useFilters, useTyped } from '../components/Browse';
import { Failed, Loading } from '../components/bits';
import { NameField, standard, useWorkbench } from '../components/Workbench';
import { useAsk } from '../components/Dialog';
import { api, type BuiltIn, type Library, type Manifest, type Me } from '../lib/api';
import { dropLeaveGuard, useLeaveGuard } from '../lib/leave';
import { pictureOf } from '../lib/thumbs';
import { mineQuery, signInHref, useCategories, useLibrary, useMe } from '../lib/queries';
import { rememberRemix, takeRemix } from '../lib/remix';
import { useGuest } from '../lib/useGuest';
import { useWide } from '../lib/useWide';

interface Draft {
  id: string; manifest: Manifest; glsl: string; revision: number | null; published: number | null; by_admin?: boolean;
  submission: { number: number; status: 'submitted' | 'published' | 'rejected'; note: string } | null;
  untouched?: boolean;
}

export default function Studio() {
  const me = useMe();
  useEffect(() => { document.title = 'Build - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  if (me.isPending) return <main><Loading>Checking who you are…</Loading></main>;
  // A later refresh that fails keeps the page, and the text in the editor.
  if (me.isError && me.data === undefined) return <main><Failed error={me.error} retry={() => me.refetch()}>The Studio could not start.</Failed></main>;
  if (!me.data) return <Welcome />;
  if (me.data.blocked) return (
    <main><h1>Your account has been blocked</h1><p>You can still discover effects, but not make or submit them.</p><Forget /></main>
  );
  return <Loader me={me.data} />;
}

function Welcome() {
  const guest = useGuest(), from = useSearchParams()[0].get('from');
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
          <a className="button" href={signInHref('/studio')} onClick={() => { if (from) rememberRemix(from); }}>Sign in with GitHub</a>
        </section>
      </div>
    </main>
  );
}

function Forget() {
  const ask = useAsk(), client = useQueryClient();
  return (
    <button type="button" className="quiet small" onClick={async () => {
      const sure = await ask('Delete your account?', <p>Your drafts, submissions and username are removed for good. Effects of yours that were published stay, without your name.</p>, ['yes', 'Delete my account', true]);
      if (!sure) return;
      try { await api('DELETE', '/api/me'); dropLeaveGuard(); client.clear(); location.href = '/'; } catch (e) { ask((e as Error).message); }
    }}>Delete my account</button>
  );
}

function Loader({ me }: { me: Me }) {
  const library = useLibrary();
  const drafts = useQuery({ queryKey: ['drafts', me.githubId], queryFn: () => api<Draft[]>('GET', '/api/drafts'), staleTime: Infinity, gcTime: 0 });
  const online = useQuery({ queryKey: ['discover'], queryFn: () => api<{ id: string; entry: { thumb: string } }[]>('GET', '/api/discover') });
  if (library.isPending || drafts.isPending) return <main><Loading>Opening the Studio…</Loading></main>;
  if (!library.data || !drafts.data) return <main><Failed error={library.error ?? drafts.error} retry={() => { library.refetch(); drafts.refetch(); }}>The Studio could not open.</Failed></main>;
  return <Editor me={me} library={library.data} first={drafts.data} pictures={online.data} reloadDrafts={async () => (await drafts.refetch()).data ?? []} />;
}

/**
 * The editor. Drafts are plain objects that the inputs change in place, and render() redraws: that keeps the
 * text and the focus where they are while someone types, the way an editor should.
 */
function Editor({ me, library, first, pictures: online, reloadDrafts }: { me: Me; library: Library; first: Draft[]; pictures?: { id: string; entry: { thumb: string } }[]; reloadDrafts: () => Promise<Draft[]> }) {
  const ask = useAsk(), client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const original = (e: BuiltIn): Draft => ({ ...draftFrom(e, e.manifest.id, e.manifest.title), untouched: true });
  const mine = useRef<Draft[] | null>(null);
  // The admin also gets the app's own effects in the list, ready to change and publish.
  mine.current ??= [...first, ...(me.admin ? library.builtIn.filter(e => !first.some(d => d.id === e.manifest.id)).map(original) : [])];
  const drafts = mine.current;
  const [cur, setCur] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const wide = useWide();
  const categories = useCategories();
  const [filters, change] = useFilters({ q: '', status: 'all', category: '', sort: 'edited' }, { status: STATUSES.map(([v]) => v), sort: ['edited', 'name'] });
  const [typed, setTyped] = useTyped(filters.q, v => change({ q: v }), 150);
  const saved = useRef('');
  const [busy, setBusy] = useState(false), [doing, setDoing] = useState('');
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const pictures = useMemo(() => {
    const p: Record<string, string> = {};
    for (const e of library.builtIn) p[e.manifest.id] = `/app/${e.manifest.id}.jpg`;
    for (const e of online ?? []) p[e.id] = '/' + e.entry.thumb;
    return p;
  }, [library, online]);

  const bench = useWorkbench(library, cur), player = bench.player, result = bench.result, lostPreview = bench.lostPreview;

  const text = (d: Draft) => JSON.stringify([d.manifest, d.glsl]);
  const dirty = () => !!cur && text(cur) !== saved.current;
  const lost = () => `Your changes to ${cur?.manifest.title || cur?.id} would be lost.`;
  useLeaveGuard(dirty, lost);
  const say = (t: string, bad = false) => setMessage([t, bad]);

  const about = (d: Draft) => {
    if (!d.revision) return d.untouched && (d !== cur || !dirty()) ? 'Comes with the app' : 'Not saved yet';
    const s = d.submission;
    if (s?.status === 'submitted') return 'Waiting for review';
    if (s?.status === 'rejected') return 'Not accepted';
    return d.published ? `Published, version ${d.published}` : 'Draft';
  };

  async function act(done: string, job: () => Promise<string | void>) {
    if (busy) return;
    setBusy(true); say('Working…');
    try { say((await job()) || done); } catch (e) { say((e as Error).message, true); }
    setBusy(false);
  }
  async function refresh() {
    const fresh = await reloadDrafts();
    for (const f of fresh) {
      const d = mine.current!.find(x => x.id === f.id);
      if (d) Object.assign(d, { published: f.published, submission: f.submission, revision: f.revision }); else mine.current!.push(f);
    }
    render();
  }
  async function save() {
    const d = cur!;
    checkManifest({ ...d.manifest, version: 1 }, d.glsl, library.textureFiles);
    checkOnline(d.manifest, d.glsl);
    if (!dirty() && d.revision) return;
    // Until the first save, the effect's address follows its name, so a renamed new effect saves under the new name.
    if (!d.revision && !d.untouched) {
      const id = idFromTitle(d.manifest.title.trim());
      if (!id) throw new Error('The name needs at least one letter.');
      if (id !== d.id) {
        if (mine.current!.some(x => x !== d && x.id === id)) throw new Error('You already have an effect with that name.');
        if (!me.admin && library.builtIn.some(e => e.manifest.id === id)) throw new Error('That name is used by an effect in the app. Please pick another.');
        d.id = id; d.manifest.id = id;
      }
    }
    const sent = text(d);
    d.revision = (await api<{ revision: number }>('PUT', '/api/drafts/' + d.id, { manifest: d.manifest, glsl: d.glsl, revision: d.revision })).revision;
    saved.current = sent;
    render();
  }
  // The picture people see is drawn at the effect's own detail level.
  const mustRun = bench.mustRun;
  const publish = () => act('', async () => {
    mustRun(); await save();
    const picture = await player.current!.picture();
    const r = await api<{ version: number }>('POST', '/api/admin/publish', { id: cur!.id, picture });
    await refresh();
    return `Published as version ${r.version}. The app offers it the next time it is opened.`;
  });
  const submit = () => act('Submitted. The admin will review it, and you will see the answer here.', async () => {
    mustRun();
    const [heavy] = heavyCode(cur!.glsl);
    if (heavy && !me.admin) throw new Error(`It would be too slow on a phone. Line ${heavy.line}: ${heavy.text}.`);
    await save();
    try { await api('POST', '/api/submissions', { id: cur!.id }); } catch (e) {
      if ((e as { code?: string }).code !== 'terms') throw e;
      const yes = await ask('Before your first submission', <>
        <p>The effect is your own work, and Battery Alarm may show it here and offer it in its apps for free. It stays yours.</p>
        <p><Link to="/terms" target="_blank">Read the full terms</Link></p>
      </>, ['yes', 'Accept and submit', true]);
      if (!yes) return 'Not submitted.';
      await api('POST', '/api/terms');
      await api('POST', '/api/submissions', { id: cur!.id });
    }
    await refresh();
  });
  const withdraw = () => act('Withdrawn. You can change it and submit it again.', async () => { await api('POST', `/api/submissions/${cur!.submission!.number}/withdraw`); await refresh(); });
  const unpublish = async () => {
    if (await ask(`Unpublish ${cur!.manifest.title}?`, <p>It disappears from this site and from the list in the app. Phones that installed it keep it.</p>, ['yes', 'Unpublish', true]))
      act('Unpublished.', async () => { await api('POST', '/api/admin/unpublish', { id: cur!.id }); await refresh(); });
  };
  const remove = async () => {
    const d = cur!;
    const extra = d.published ? 'The published version stays published.' : 'This cannot be undone.';
    if (!(await ask(`Delete ${d.manifest.title || d.id}?`, <p>{extra}</p>, ['yes', 'Delete', true]))) return;
    act('', async () => {
      if (d.revision) await api('DELETE', '/api/drafts/' + d.id);
      const base = me.admin && library.builtIn.find(e => e.manifest.id === d.id);
      mine.current = mine.current!.flatMap(x => (x !== d ? [x] : base ? [original(base)] : []));
      saved.current = ''; bench.open(null); setCur(null); setEditing(false);
    });
  };

  async function pick(d: Draft) {
    if (d === cur || busy) return false;
    if (cur && dirty()) {
      if (!(await ask('Leave without saving?', <p>{lost()}</p>, ['yes', 'Leave', true]))) return false;
      if (!cur.revision && !cur.untouched) mine.current = mine.current!.filter(x => x !== cur);
      else [cur.manifest, cur.glsl] = JSON.parse(saved.current);
    }
    // An older effect keeps its sliders in the manifest: move them into the code, as declarations.
    const moved = migrateEffect(d.manifest, d.glsl);
    if (moved.changed) { d.manifest = moved.manifest; d.glsl = moved.glsl; }
    d.glsl = standard(d.id, d.glsl);
    saved.current = d.revision || d.untouched ? text(d) : '';
    setCur(d); say(''); bench.open(d);
    return true;
  }

  /** Asks for a name and opens a new effect: from scratch, from [start], one of the app's effects, or as a remix of [copy]. */
  async function create(start = '', copy?: BuiltIn) {
    const name = { current: '' }, from = { current: start };
    const yes = await ask(copy ? `Remix ${copy.manifest.title}` : 'New effect', <>
      <label className="field">Name<input maxLength={40} placeholder="Northern lights" autoFocus onChange={e => { name.current = e.target.value; }} /></label>
      {!copy && <label className="field">Start from<select defaultValue={start} onChange={e => { from.current = e.target.value; }}>
        <option value="">A simple glow</option>{library.builtIn.map(e => <option key={e.manifest.id} value={e.manifest.id}>{e.manifest.title}</option>)}
      </select></label>}
    </>, ['yes', 'Build', true]);
    if (!yes) return;
    const base = copy ?? library.builtIn.find(e => e.manifest.id === from.current), title = name.current.trim(), id = idFromTitle(title);
    const no = !id ? 'The name needs at least one letter.' : mine.current!.some(d => d.id === id) ? 'You already have an effect with that name.'
      : !me.admin && library.builtIn.some(e => e.manifest.id === id) ? 'That name is used by an effect in the app. Please pick another.' : '';
    if (no) { await ask(no); return; }
    const d: Draft = base ? draftFrom(base, id, title) : { id, revision: null, published: null, submission: null,
      manifest: { id, title, textures: [], category: 'Magic', dimCenter: false, glow: [0.2, 0.6, 1], params: [] },
      glsl: `uniform float p_amount; // @label("Amount") @range(0.0, 1.5) @default(1.0)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;          // 0,0 is the bottom left, as in Shadertoy
    float pulse = 0.6 + 0.4 * sin(iTime * 3.0);
    float glow = smoothstep(0.45, 1.1, edge(uv)) * pulse * p_amount;
    vec3 col = vec3(0.2, 0.6, 1.0);
    // Alpha is how much the effect covers the phone: 0 shows the apps behind it.
    fragColor = vec4(col, glow);
}
` };
    mine.current!.unshift(d);
    if (!(await pick(d))) mine.current = mine.current!.filter(x => x !== d); else edit();
    render();
  }

  /** Opens a copy of one of the app's effects, or of the person's own published one. */
  async function remix(id: string) {
    let copy = library.builtIn.find(e => e.manifest.id === id);
    if (!copy) {
      try {
        if (!(await client.fetchQuery(mineQuery(me.githubId))).includes(id)) { await ask('This effect cannot be remixed', <p>You can remix the app’s own effects and your own.</p>); return; }
        const own = await api<BuiltIn>('GET', `/api/effects/${id}/source`), moved = migrateEffect(own.manifest, own.glsl);
        copy = { manifest: moved.manifest, glsl: moved.glsl };
      } catch (e) { await ask('This effect could not be opened', <p>{(e as Error).message}</p>); return; }
    }
    await create('', copy);
  }
  const asked = useRef(false);
  useEffect(() => {
    const waiting = takeRemix(), id = params.get('from') ?? waiting;
    if (!id || asked.current) return;
    asked.current = true;
    setParams(p => { const n = new URLSearchParams(p); n.delete('from'); return n; }, { replace: true });
    remix(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = () => render();
  const s = cur?.submission, waits = s?.status === 'submitted', state = cur ? about(cur) : '';
  const btn = (label: string, onClick: () => void, main?: boolean, off?: boolean, quiet?: boolean) =>
    <button type="button" key={label} className={main ? 'main' : quiet ? 'quiet' : ''} disabled={busy || !!off} aria-busy={(busy && doing === label) || undefined}
      onClick={() => { setDoing(label); onClick(); }}>{label}</button>;

  const edit = () => { setEditing(true); scrollTo({ top: 0 }); };
  // With room for the phone, it plays the first effect at once, so the page never opens on an empty screen.
  useEffect(() => { if (wide && !cur && drafts.length) pick(drafts[0]); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // On a phone there is no room for the phone beside the list, so picking an effect opens it.
  const open = async (d: Draft) => { if (d === cur || (await pick(d))) { if (!wide) edit(); } };
  const statusOf = (d: Draft): Status => d.untouched && !d.revision ? 'app'
    : d.submission?.status === 'submitted' ? 'waiting' : d.submission?.status === 'rejected' ? 'changes' : d.published ? 'published' : 'draft';
  const shown = drafts.filter(d => (filters.status === 'all' || statusOf(d) === filters.status) && (!filters.category || d.manifest.category === filters.category) && matches(filters.q, d.manifest.title, d.id));
  if (filters.sort === 'name') shown.sort((x, y) => (x.manifest.title || x.id).localeCompare(y.manifest.title || y.id));
  const counts = Object.fromEntries(STATUSES.map(([v]) => [v, v === 'all' ? drafts.length : drafts.filter(d => statusOf(d) === v).length]));
  const chips = STATUSES.filter(([v]) => v !== 'app' || counts.app).map(([value, text]) => ({ value, text, count: counts[value] }));

  const stage = bench.stage(!!(cur && editing), cur && (
    <div className="info">
      <div className="title"><h2>{cur.manifest.title || cur.id}</h2></div>
      <p className="soft small">{state} · {cur.manifest.category}</p>
      <div className="row"><button type="button" className="main" onClick={edit}>Open in editor</button>{!(cur.untouched && !cur.revision) && <button type="button" className="quiet" onClick={remove}>Delete</button>}</div>
    </div>
  ));

  // One frame for both, so the phone and its player stay in place when the editor opens.
  const editor = cur && editing && <>
      <PageHead back={{ label: 'Build effects', onClick: () => setEditing(false) }} title={cur.manifest.title || cur.id} field={<NameField key={cur.id} draft={cur} onChange={changed} />}
        lead={<>{state}{dirty() && state !== 'Not saved yet' ? ', with unsaved changes' : ''}
          {waits && cur.published ? `. Version ${cur.published} stays published meanwhile.` : ''}
          {s?.status === 'rejected' && <><br />The admin wrote: {s.note}</>}</>}>
        {btn('Save', () => act('Saved.', save), !me.admin && waits, !dirty() && !!(cur.revision || cur.untouched))}
        {me.admin ? btn('Publish', publish, true, !result.ok || lostPreview)
          : waits ? btn('Withdraw', withdraw)
          : btn('Submit for review', submit, true, !result.ok || lostPreview)}
        {me.admin && cur.published && btn('Unpublish', unpublish)}
        {!(cur.untouched && !cur.revision) && btn('Delete', remove, false, false, true)}
      </PageHead>
      {bench.panel(cur, { history: `/api/drafts/${cur.id}`, changed, said: say, saved: saved.current ? JSON.parse(saved.current)[1] : null,
        note: <p className={'small message' + (message[1] ? ' bad' : '')} aria-live="polite">{message[0]}</p> })}
  </>;

  return (
    <Frame stage={stage} stageLabel="Preview" keepStage={!!editor} className={'studio' + (editor ? ' editing' : '')}>
      {editor || <>
      <PageHead title="Build an effect" lead={drafts.length ? 'Drafts, and what you sent for review. Pick one to see it on the phone.' : 'Start from scratch, or build on one of the app\u2019s effects.'}>
        <button type="button" className="main" onClick={() => create()}>New effect</button>
      </PageHead>
      {me.guest && <p className="note small">You are a guest. Your effects are kept for this browser. <a href={signInHref('/studio')}>Sign in with GitHub</a> to keep them anywhere: they come with you.</p>}
      {drafts.length > 0 && <>
        <Tools label="Search your effects" placeholder="Search your effects by name" value={typed} onChange={setTyped}>
          <Menu label="Category" value={filters.category} options={[['', 'All'], ...categories.map(c => [c, c] as const)]} onPick={v => change({ category: v })} />
          <Menu label="Sort" value={filters.sort} options={[['edited', 'Last edited'], ['name', 'A to Z']] as const} onPick={v => change({ sort: v })} />
        </Tools>
        <Chips label="Status" value={filters.status} options={chips} onPick={v => change({ status: v })} />
        <p className="soft small count" aria-live="polite">{counted(shown.length, 'effect', 'effects', filters.q.trim())}</p>
        {shown.length ? <ul className="grid">
            {shown.map(d => {
              const st = statusOf(d);
              return <li key={d.id}><Card img={pictures[d.id]} draw={() => pictureOf(library, { ...d.manifest, id: d.id }, d.glsl)} tint={d.manifest.glow} title={d.manifest.title || d.id} sub={d.manifest.category} current={d === cur}
                badge={{ text: STATUSES.find(([v]) => v === st)![2], tone: st }} onClick={() => open(d)} /></li>;
            })}
          </ul>
          : <div className="state"><p><strong>None of your effects match.</strong></p><button type="button" onClick={() => change({ q: '', status: 'all', category: '' })}>Show all your effects</button></div>}
      </>}
      {!drafts.length && <>
        <h2 className="section">Start from one of the app’s effects</h2>
        <ul className="grid">{library.builtIn.map(e => (
          <li key={e.manifest.id}><Card img={`/app/${e.manifest.id}.jpg`} title={e.manifest.title} sub={e.manifest.category} onClick={() => create(e.manifest.id)} /></li>
        ))}</ul>
      </>}
      <div className="more"><Forget /></div>
      </>}
    </Frame>
  );
}

type Status = 'all' | 'draft' | 'waiting' | 'published' | 'changes' | 'app';
/** The filters, and the short word on each card. */
const STATUSES: [Status, string, string][] = [
  ['all', 'All', ''], ['draft', 'Drafts', 'Draft'], ['waiting', 'Waiting for review', 'Waiting'], ['published', 'Published', 'Published'],
  ['changes', 'Changes asked', 'Changes asked'], ['app', 'In the app', 'In the app'],
];

function draftFrom(base: BuiltIn, id: string, title: string): Draft {
  const { androidName: _a, swiftCase: _s, version: _v, bundled: _b, native: _n, ...m } = structuredClone(base.manifest);
  // In mainImage form the code does not name the effect, so it carries over as it is.
  const glsl = standard(base.manifest.id, base.glsl);
  return { id, manifest: { ...m, id, title, params: [] }, glsl: glsl.replace(new RegExp(`^vec4 ${base.manifest.id}\\(\\)`, 'm'), `vec4 ${id}()`), revision: null, published: null, submission: null };
}

