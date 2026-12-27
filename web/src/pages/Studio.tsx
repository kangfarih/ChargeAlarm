import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router';
import { paramsOf } from '../../shared/assemble.mjs';
import { CATEGORIES, checkManifest, checkOnline, idFromTitle } from '../../shared/rules.mjs';
import { Choice, Face, Failed, Loading } from '../components/bits';
import { useAsk } from '../components/Dialog';
import { api, type BuiltIn, type Library, type Manifest, type Me } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { light } from '../lib/glow';
import { createPlayer, type Player } from '../lib/player.js';
import { signInHref, useLibrary, useMe } from '../lib/queries';
import { useGuest } from '../lib/useGuest';

interface Draft {
  id: string; manifest: Manifest; glsl: string; revision: number | null; published: number | null;
  submission: { number: number; status: 'submitted' | 'published' | 'rejected'; note: string } | null;
  untouched?: boolean;
}

export default function Studio() {
  const me = useMe();
  useEffect(() => { document.title = 'Build - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  if (me.isPending) return <main><Loading>Checking who you are…</Loading></main>;
  if (me.isError) return <main><Failed error={me.error} retry={() => me.refetch()}>The Studio could not start.</Failed></main>;
  if (!me.data) return <Welcome />;
  if (me.data.blocked) return (
    <main><h1>Your account has been blocked</h1><p>You can still discover effects, but not make or submit them.</p><Forget /></main>
  );
  return <Loader me={me.data} />;
}

function Welcome() {
  const guest = useGuest();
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
          <a className="button" href={signInHref('/studio')}>Sign in with GitHub</a>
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
      try { await api('DELETE', '/api/me'); client.clear(); location.href = '/'; } catch (e) { ask((e as Error).message); }
    }}>Delete my account</button>
  );
}

function Loader({ me }: { me: Me }) {
  const library = useLibrary();
  const drafts = useQuery({ queryKey: ['drafts', me.githubId], queryFn: () => api<Draft[]>('GET', '/api/drafts'), staleTime: Infinity, gcTime: 0 });
  if (library.isPending || drafts.isPending) return <main><Loading>Opening the Studio…</Loading></main>;
  if (library.isError || drafts.isError) return <main><Failed error={library.error ?? drafts.error} retry={() => { library.refetch(); drafts.refetch(); }}>The Studio could not open.</Failed></main>;
  return <Editor me={me} library={library.data} first={drafts.data} reloadDrafts={async () => (await drafts.refetch()).data ?? []} />;
}

const CODE = 0, PARAMS = 1, SETTINGS = 2;

/**
 * The editor. Drafts are plain objects that the inputs change in place, and render() redraws: that keeps the
 * text and the focus where they are while someone types, the way an editor should.
 */
function Editor({ me, library, first, reloadDrafts }: { me: Me; library: Library; first: Draft[]; reloadDrafts: () => Promise<Draft[]> }) {
  const ask = useAsk();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const original = (e: BuiltIn): Draft => ({ ...draftFrom(e, e.manifest.id, e.manifest.title), untouched: true });
  const mine = useRef<Draft[] | null>(null);
  // The admin also gets the app's own effects in the list, ready to change and publish.
  mine.current ??= [...first, ...(me.admin ? library.builtIn.filter(e => !first.some(d => d.id === e.manifest.id)).map(original) : [])];
  const drafts = mine.current;
  const [cur, setCur] = useState<Draft | null>(null);
  const [previewBuiltIn, setPreviewBuiltIn] = useState<BuiltIn | null>(null);
  const [previewDraft, setPreviewDraft] = useState<Draft | null>(null);
  const [draftQuery, setDraftQuery] = useState('');
  const [draftCategory, setDraftCategory] = useState('');
  const [draftSort, setDraftSort] = useState<'name' | 'category'>('name');
  type BuildFilter = 'all' | 'draft' | 'waiting' | 'published' | 'app';
  const [buildFilter, setBuildFilter] = useState<BuildFilter>('all');
  const saved = useRef('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const [part, setPart] = useState(CODE);
  const [low, setLow] = useState(0);
  const [live, setLive] = useState(1);
  const [result, setResult] = useState<{ ok: boolean; text: string; bad: number[] }>({ ok: false, text: '', bad: [] });
  const [playing, setPlaying] = useState(true);
  const [lostPreview, setLost] = useState(false);

  const buildText = draftQuery.trim().toLowerCase();
  const visibleBuiltIns = useMemo(() => [...library.builtIn]
    .filter(e => (!buildText || e.manifest.title.toLowerCase().includes(buildText) || e.manifest.id.includes(buildText))
      && (!draftCategory || e.manifest.category === draftCategory))
    .sort((a, b) => draftSort === 'category'
      ? a.manifest.category.localeCompare(b.manifest.category) || a.manifest.title.localeCompare(b.manifest.title)
      : a.manifest.title.localeCompare(b.manifest.title)), [library.builtIn, buildText, draftCategory, draftSort]);
  const ownDrafts = useMemo(() => [...drafts].filter(d => !d.untouched), [drafts]);
  const visibleOwnDrafts = useMemo(() => ownDrafts
    .filter(d => (!buildText || d.manifest.title.toLowerCase().includes(buildText) || d.id.includes(buildText))
      && (!draftCategory || d.manifest.category === draftCategory)
      && (buildFilter === 'all'
        || (buildFilter === 'draft' && !d.published && d.submission?.status !== 'submitted')
        || (buildFilter === 'waiting' && d.submission?.status === 'submitted')
        || (buildFilter === 'published' && !!d.published)))
    .sort((a, b) => draftSort === 'category'
      ? a.manifest.category.localeCompare(b.manifest.category) || a.manifest.title.localeCompare(b.manifest.title)
      : a.manifest.title.localeCompare(b.manifest.title)), [ownDrafts, buildText, draftCategory, draftSort, buildFilter]);

  // The preview: one canvas and one player for as long as the Studio is open.
  const host = useRef<HTMLDivElement>(null), other = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  const [noWebGL, setNoWebGL] = useState(false);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    host.current!.append(canvas);
    const made = createPlayer(canvas, library);
    if (!made) { setNoWebGL(true); canvas.remove(); return; }
    player.current = made;
    loop.current = animate(made, canvas);
    loop.current.onlost = () => { setLost(true); setResult({ ok: false, text: 'The effect was too heavy and the preview stopped. Save your work, then reload the page.', bad: [] }); };
    setPlaying(loop.current.playing);
    return () => { loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; };
  }, [library]);
  useEffect(() => { const c = other.current?.getContext('2d'); if (c) phone(c, 360, 780); }, []);
  useEffect(() => { if (player.current) Object.assign(player.current.state, { live, kind: low, percent: low ? 20 : 80 }); }, [live, low, cur]);
  useEffect(() => {
    if (!previewBuiltIn || cur || !player.current) return;
    player.current.load(previewBuiltIn.manifest, previewBuiltIn.glsl);
    light(previewBuiltIn.manifest.glow);
  }, [previewBuiltIn, cur]);
  useEffect(() => {
    if (!previewDraft || cur || !player.current) return;
    player.current.load(previewDraft.manifest, previewDraft.glsl);
    light(previewDraft.manifest.glow);
  }, [previewDraft, cur]);

  const text = (d: Draft) => JSON.stringify([d.manifest, d.glsl]);
  const dirty = () => !!cur && text(cur) !== saved.current;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty()) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  });
  const say = (t: string, bad = false) => setMessage([t, bad]);

  const build = (d = cur): boolean => {
    if (!d || !player.current) return false;
    const r = player.current.load(d.manifest, d.glsl);
    const bad = r.errors.map(e => e.line).filter((l): l is number => !!l);
    setResult({ ok: r.ok, bad, text: r.ok ? 'It runs.' : r.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n') });
    player.current.ready().catch(e => setResult(x => ({ ...x, ok: false, text: e.message })));
    return r.ok;
  };
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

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
    const sent = text(d);
    d.revision = (await api<{ revision: number }>('PUT', '/api/drafts/' + d.id, { manifest: d.manifest, glsl: d.glsl, revision: d.revision })).revision;
    saved.current = sent;
    render();
  }
  const mustRun = () => { clearTimeout(timer.current); if (!build()) throw new Error('Fix the shader first. The problem is shown under the code.'); };
  const publish = () => act('', async () => {
    mustRun(); await save();
    const picture = await player.current!.picture();
    const r = await api<{ version: number }>('POST', '/api/admin/publish', { id: cur!.id, picture });
    await refresh();
    return `Published as version ${r.version}. The app offers it the next time it is opened.`;
  });
  const submit = () => act('Submitted. The admin will review it, and you will see the answer here.', async () => {
    mustRun(); await save();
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
      saved.current = ''; player.current?.clear(); light(null); setCur(null);
    });
  };

  async function pick(d: Draft) {
    if (d === cur || busy) return false;
    if (cur && dirty()) {
      if (!(await ask('Leave without saving?', <p>Your changes to {cur.manifest.title} would be lost.</p>, ['yes', 'Leave', true]))) return false;
      if (!cur.revision && !cur.untouched) mine.current = mine.current!.filter(x => x !== cur);
      else [cur.manifest, cur.glsl] = JSON.parse(saved.current);
    }
    saved.current = d.revision || d.untouched ? text(d) : '';
    if (player.current) for (const k of Object.keys(player.current.values)) delete player.current.values[k];
    setCur(d); say(''); build(d); light(d.manifest.glow);
    if (matchMedia('(max-width: 700px)').matches) requestAnimationFrame(() => document.querySelector('.studio .preview')?.scrollIntoView());
    return true;
  }

  async function backToBuild() {
    if (!cur) return;
    if (cur && dirty()) {
      if (!(await ask('Leave without saving?', <p>Your changes to {cur.manifest.title} would be lost.</p>, ['yes', 'Leave', true]))) return;
    }
    if (!cur.revision && !cur.untouched) mine.current = mine.current!.filter(x => x !== cur);
    else [cur.manifest, cur.glsl] = JSON.parse(saved.current || text(cur));
    saved.current = '';
    player.current?.clear();
    light(null);
    setCur(null);
  }

  async function editBuiltIn(effect: BuiltIn) {
    const found = mine.current?.find(d => d.id === effect.manifest.id);
    if (found) await pick(found);
  }

  async function create(start = '') {
    const name = { current: '' }, from = { current: start };
    const yes = await ask('New effect', <>
      <label className="field">Name<input maxLength={40} placeholder="Northern lights" autoFocus onChange={e => { name.current = e.target.value; }} /></label>
      <label className="field">Start from<select defaultValue={start} onChange={e => { from.current = e.target.value; }}>
        <option value="">A simple glow</option>{library.builtIn.map(e => <option key={e.manifest.id} value={e.manifest.id}>{e.manifest.title}</option>)}
      </select></label>
    </>, ['yes', 'Build', true]);
    if (!yes) return;
    const base = library.builtIn.find(e => e.manifest.id === from.current), title = name.current.trim(), id = idFromTitle(title);
    const no = !id ? 'The name needs at least one letter.' : mine.current!.some(d => d.id === id) ? 'You already have an effect with that name.'
      : !me.admin && library.builtIn.some(e => e.manifest.id === id) ? 'That name is used by an effect in the app. Please pick another.' : '';
    if (no) { await ask(no); return; }
    const d: Draft = base ? draftFrom(base, id, title) : { id, revision: null, published: null, submission: null,
      manifest: { id, title, textures: [], category: 'Magic', dimCenter: false, glow: [0.2, 0.6, 1], params: [{ name: 'amount', label: 'Amount', min: 0, max: 1.5, default: 1, step: 0.01 }] },
      glsl: `vec4 ${id}() {\n    vec2 uv = vUv;                       // 0,0 is the top left of the screen\n    float pulse = 0.6 + 0.4 * sin(uTime * 3.0);\n    float glow = smoothstep(0.45, 1.1, edge(uv)) * pulse * p_amount;\n    vec3 col = vec3(0.2, 0.6, 1.0);\n    if (uLive > 0.5) {\n        // Alarm screen: change the picture behind.\n        return liveOut(mix(scr(uv), col, sat(glow)), 1.0);\n    }\n    // Over other apps: paint on top, see-through where the second value is 0.\n    return paint(col, glow);\n}\n` };
    mine.current!.unshift(d);
    if (!(await pick(d))) mine.current = mine.current!.filter(x => x !== d);
    render();
  }

  const changed = () => render();
  const s = cur?.submission, waits = s?.status === 'submitted', state = cur ? about(cur) : '';
  const btn = (label: string, onClick: () => void, main?: boolean, off?: boolean) =>
    <button type="button" key={label} className={main ? 'main' : ''} disabled={busy || !!off} onClick={onClick}>{label}</button>;

  return (
    <main id="main" className="studio">
      {!cur && (
        <section className="welcome">
          <div className="bar">
            <div><h1>Build an effect</h1><p className="soft">Start from scratch, or build on one of the app’s effects.</p></div>
            <button type="button" className="main" onClick={() => create()}>New effect</button>
          </div>
          <div className="tools" role="search">
            <label className="search"><span className="hidden">Search effects</span><input type="search" placeholder="Search your effects" value={draftQuery} onChange={e => setDraftQuery(e.target.value)} /></label>
            <label className="sort"><span className="soft small">Sort</span><select value={draftSort} onChange={e => setDraftSort(e.target.value as 'name' | 'category')}><option value="name">Name</option><option value="category">Category</option></select></label>
          </div>
          <div className="filters" role="group" aria-label="Effect category">
            {['', ...CATEGORIES].map(category => <button key={category} type="button" aria-pressed={draftCategory === category} onClick={() => setDraftCategory(category)}>{category || 'All'}</button>)}
          </div>
          <div className="filters build-status-filter" role="group" aria-label="Effect status">
            {([
              ['all', 'All'],
              ['draft', 'Draft'],
              ['waiting', 'Waiting'],
              ['published', 'Published'],
              ['app', 'App effects'],
            ] as [BuildFilter, string][]).map(([value, label]) => <button key={value} type="button" aria-pressed={buildFilter === value} onClick={() => setBuildFilter(value)}>{label}</button>)}
          </div>
          <p className="soft small count">{visibleBuiltIns.length} app effects · {visibleOwnDrafts.length} matching drafts</p>
          <ul className="grid">
            {(buildFilter === 'all' || buildFilter === 'app') && visibleBuiltIns.map(e => (
            <li key={`app-${e.manifest.id}`}><div className="card effect-card" aria-current={previewBuiltIn?.manifest.id === e.manifest.id ? 'true' : undefined}
              onMouseEnter={() => { setPreviewDraft(null); setPreviewBuiltIn(e); }}
              onFocus={() => { setPreviewDraft(null); setPreviewBuiltIn(e); }}>
              <button type="button" className="card-select" onClick={() => { setPreviewDraft(null); setPreviewBuiltIn(e); }} aria-label={`Preview ${e.manifest.title}`}>
                <img src={`/app/${e.manifest.id}.jpg`} alt="" loading="lazy" />
              </button>
              <span className="name">{e.manifest.title}</span>
              <button type="button" className="card-edit" onClick={() => editBuiltIn(e)}>Edit</button>
            </div></li>
            ))}
            {buildFilter !== 'app' && visibleOwnDrafts.map(d => (
            <li key={`draft-${d.id}`}><div className="card effect-card" aria-current={previewDraft?.id === d.id ? 'true' : undefined}
              onMouseEnter={() => { setPreviewBuiltIn(null); setPreviewDraft(d); }}
              onFocus={() => { setPreviewBuiltIn(null); setPreviewDraft(d); }}>
              <button type="button" className="card-select" onClick={() => { setPreviewBuiltIn(null); setPreviewDraft(d); }} aria-label={`Preview ${d.manifest.title}`}>
                <img src={d.published ? `/thumb/${d.id}-${d.published}.jpg` : `/app/${d.id}.jpg`} alt="" loading="lazy" onError={e => { e.currentTarget.src = '/icon.svg'; }} />
              </button>
                <span className="name">{d.manifest.title}</span>
                <span className="by soft small">{d.submission?.status === 'submitted' ? 'Waiting for review' : d.published ? `Published, version ${d.published}` : 'Draft'}</span>
              <button type="button" className="card-edit" onClick={() => pick(d)}>Edit</button>
            </div></li>
            ))}
          </ul>
        </section>
      )}

      <section className="preview" aria-label="Preview">
        <div className="screen">
          <canvas ref={other} width={360} height={780} hidden={!!live} />
          <div ref={host} className="layer" />
          {!!live && <Face dim={cur?.manifest.dimCenter} low={low === 1} />}
        </div>
        {!cur && previewBuiltIn && (
          <div className="preview-info">
            <h2>{previewBuiltIn.manifest.title}</h2>
            <p className="soft small">{previewBuiltIn.manifest.category}</p>
          </div>
        )}
        {!cur && previewDraft && (
          <div className="preview-info">
            <h2>{previewDraft.manifest.title}</h2>
            <p className="soft small">{previewDraft.manifest.category} · Draft</p>
          </div>
        )}
        {noWebGL && <p className="bad small">The preview needs WebGL2, which this browser does not have.</p>}
        <Choice label="Alarm" options={[[0, 'Charged'], [1, 'Low battery']]} value={low} onPick={setLow} />
        <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} />
        <button type="button" onClick={() => { if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); } }}>{playing ? 'Pause' : 'Play'}</button>
      </section>

      {cur && (
        <section className="work">
          <div className="head">
            <div>
              <button type="button" className="quiet small" onClick={backToBuild}>← Back</button>
              <h1>{cur.manifest.title || cur.id}</h1>
              <p className="small">{state}{dirty() && state !== 'Not saved yet' ? ', with unsaved changes' : ''}
                {waits && cur.published ? `. Version ${cur.published} stays published meanwhile.` : ''}
                {s?.status === 'rejected' && <><br />The admin wrote: {s.note}</>}</p>
            </div>
            <div className="row">
              {btn('Save', () => act('Saved.', save), !me.admin && waits, !dirty() && !!(cur.revision || cur.untouched))}
              {me.admin ? btn('Publish', publish, true, !result.ok || lostPreview)
                : waits ? btn('Withdraw', withdraw)
                : btn('Submit for review', submit, true, !result.ok || lostPreview)}
              {me.admin && cur.published && btn('Unpublish', unpublish)}
              {!(cur.untouched && !cur.revision) && btn('Delete', remove)}
            </div>
          </div>
          <p className={'small' + (message[1] ? ' bad' : '')} aria-live="polite">{message[0]}</p>
          <Choice label="What to edit" options={[[CODE, 'Code'], [PARAMS, 'Parameters'], [SETTINGS, 'Settings']]} value={part} onPick={setPart} />
          <pre className={'code out' + (result.ok ? ' soft' : ' bad')} aria-live="polite">{result.text}</pre>
          {part === CODE && <CodeEditor key={cur.id} draft={cur} bad={result.bad} onChange={() => { setResult(r => ({ ...r, bad: [] })); clearTimeout(timer.current); timer.current = setTimeout(() => build(), 350); changed(); }} />}
          {part === PARAMS && <div className="panel"><Params key={cur.id} draft={cur} player={player.current} onChange={() => { build(); changed(); }} /></div>}
          {part === SETTINGS && <div className="panel"><Settings key={cur.id} draft={cur} library={library} onChange={rebuild => { if (rebuild) build(); changed(); }} /></div>}
        </section>
      )}
    </main>
  );
}

function CodeEditor({ draft, bad, onChange }: { draft: Draft; bad: number[]; onChange: () => void }) {
  const gutter = useRef<HTMLPreElement>(null), code = useRef<HTMLTextAreaElement>(null);
  const lines = draft.glsl.split('\n').length;
  return (
    <div className="editor">
      <pre ref={gutter} className="code" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} className={bad.includes(i + 1) ? 'bad' : ''}>{i + 1}{'\n'}</span>)}</pre>
      <textarea ref={code} className="code" spellCheck={false} wrap="off" aria-label="Shader code" defaultValue={draft.glsl}
        onInput={e => { draft.glsl = e.currentTarget.value; onChange(); }}
        onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }} />
    </div>
  );
}

function Settings({ draft, library, onChange }: { draft: Draft; library: Library; onChange: (rebuild: boolean) => void }) {
  const m = draft.manifest;
  const slots = [0, 1].map(i => m.textures?.[i] ?? { file: '', wrap: 'repeat' });
  const setSlot = (i: number, key: 'file' | 'wrap', value: string) => {
    const next = slots.map((x, j) => (j === i ? { ...x, [key]: value } : x));
    m.textures = next.filter(x => x.file).map(x => ({ file: x.file, wrap: x.wrap || 'repeat' }));
    onChange(true);
  };
  return (
    <>
      <label className="field">Name<input defaultValue={m.title} maxLength={40} onInput={e => { m.title = e.currentTarget.value; onChange(false); }} /></label>
      <label className="field">Category<select defaultValue={m.category} onChange={e => { m.category = e.target.value; onChange(false); }}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="row"><input type="checkbox" defaultChecked={!!m.dimCenter} onChange={e => { m.dimCenter = e.target.checked; onChange(false); }} />Darken the middle, so the text is easy to read</label>
      <p />
      {slots.map((t, i) => (
        <div className="field" key={i}>
          <span className="small soft">Texture {i}, uTex{i} in the shader</span>
          <div className="row">
            <select aria-label={`Texture ${i}`} value={t.file} onChange={e => setSlot(i, 'file', e.target.value)}><option value="">None</option>{library.textureFiles.map(f => <option key={f}>{f}</option>)}</select>
            <select aria-label={`Texture ${i} at its edges`} value={t.wrap || 'repeat'} onChange={e => setSlot(i, 'wrap', e.target.value)}>{['repeat', 'mirror', 'clamp'].map(w => <option key={w}>{w}</option>)}</select>
          </div>
        </div>
      ))}
    </>
  );
}

function Params({ draft, player, onChange }: { draft: Draft; player: Player | null; onChange: () => void }) {
  const ask = useAsk();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const m = draft.manifest;
  m.params ??= [];
  const values = player?.values ?? {};
  async function add() {
    const name = { current: '' };
    if (!(await ask('Add a parameter', <label className="field">Name, used in the shader as p_name<input maxLength={40} autoFocus onChange={e => { name.current = e.target.value; }} /></label>, ['yes', 'Add', true]))) return;
    const n = name.current.trim();
    if (!/^[a-z][a-zA-Z0-9]*$/.test(n) || paramsOf(m).some(p => p.name === n)) { await ask('Use a name that is new here: letters and digits, starting with a small letter.'); return; }
    m.params!.push({ name: n, label: n, min: 0, max: 2, default: 1, step: 0.01 });
    onChange();
  }
  return (
    <>
      {paramsOf(m).map((p, i) => {
        const own = i >= 2 ? m.params!.find(x => x.name === p.name) : undefined, value = values[p.name] ?? p.default;
        const set = (v: string) => { values[p.name] = Number(v); render(); };
        const edit = (key: 'default' | 'min' | 'max', label: string) => <>{label}<input type="number" step="any" defaultValue={own![key]} aria-label={`${label} of ${p.name}`}
          onChange={e => { own![key] = Number(e.target.value); if (key === 'default') delete values[p.name]; onChange(); }} /></>;
        return (
          <div className="param" key={p.name}>
            <span>{p.label || p.name}</span>
            <input type="range" min={p.min} max={p.max} step={p.step || 0.01} value={value} aria-label={p.label || p.name} onChange={e => set(e.target.value)} />
            <input type="number" step={p.step || 0.01} value={value} aria-label={(p.label || p.name) + ' value'} onChange={e => set(e.target.value)} />
            {own && <div className="edit soft">p_{p.name} {edit('default', 'starts at')} {edit('min', 'from')} {edit('max', 'to')}
              <button type="button" onClick={() => { m.params = m.params!.filter(x => x !== own); onChange(); }}>Remove</button></div>}
          </div>
        );
      })}
      <p className="small soft">The sliders are for trying things out. People get the "starts at" value.</p>
      <button type="button" onClick={add}>Add a parameter</button>
    </>
  );
}

function draftFrom(base: BuiltIn, id: string, title: string): Draft {
  const { androidName: _a, swiftCase: _s, version: _v, bundled: _b, native: _n, ...m } = structuredClone(base.manifest);
  return { id, manifest: { ...m, id, title }, glsl: base.glsl.replace(new RegExp(`^vec4 ${base.manifest.id}\\(\\)`, 'm'), `vec4 ${id}()`), revision: null, published: null, submission: null };
}

/** A stand-in for whatever is on the phone's screen, for the "over other apps" view. */
function phone(c: CanvasRenderingContext2D, w: number, h: number) {
  const s = h / 780;
  c.fillStyle = '#eef1f6'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#2f6fed'; c.fillRect(0, 0, w, 64 * s);
  for (let i = 0; i < 9; i++) {
    const y = (86 + i * 78) * s;
    c.fillStyle = '#fff'; c.fillRect(10 * s, y, w - 20 * s, 66 * s);
    c.fillStyle = ['#ff7a59', '#34c38f', '#5b8def', '#f4b740'][i % 4]; c.beginPath(); c.arc(40 * s, y + 33 * s, 18 * s, 0, 7); c.fill();
    c.fillStyle = '#c3cad6'; c.fillRect(70 * s, y + 18 * s, 150 * s, 9 * s); c.fillRect(70 * s, y + 38 * s, 220 * s, 7 * s);
  }
}
