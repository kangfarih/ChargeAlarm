import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BUILTIN_PARAMS } from '../../shared/assemble.mjs';
import { addControl, migrateEffect, readControls, removeControl, setDefault, TYPES } from '../../shared/params.mjs';
import { toMainImage } from '../../shared/mainimage.mjs';
import { CATEGORIES, checkManifest, checkOnline, heavyCode, idFromTitle } from '../../shared/rules.mjs';
import { Card, Chips, counted, Frame, matches, Menu, PageHead, Tools, useFilters, useTyped } from '../components/Browse';
import { Choice, Face, Failed, Loading } from '../components/bits';
import { CodeEditor, helpersOf, type CodeError } from '../components/CodeEditor';
import { useAsk } from '../components/Dialog';
import { api, type BuiltIn, type Library, type Manifest, type Me } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { light } from '../lib/glow';
import { createPlayer, type Control, type ControlValue, type Player } from '../lib/player.js';
import { pictureOf } from '../lib/thumbs';
import { signInHref, useLibrary, useMe } from '../lib/queries';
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
  const online = useQuery({ queryKey: ['discover'], queryFn: () => api<{ id: string; entry: { thumb: string } }[]>('GET', '/api/discover') });
  if (library.isPending || drafts.isPending) return <main><Loading>Opening the Studio…</Loading></main>;
  if (library.isError || drafts.isError) return <main><Failed error={library.error ?? drafts.error} retry={() => { library.refetch(); drafts.refetch(); }}>The Studio could not open.</Failed></main>;
  return <Editor me={me} library={library.data} first={drafts.data} pictures={online.data} reloadDrafts={async () => (await drafts.refetch()).data ?? []} />;
}

// Controls are read from the code; the tab only tries values out and writes defaults back into it.
const CODE = 0, PARAMS = 1, SETTINGS = 2, HISTORY = 3;

/**
 * The editor. Drafts are plain objects that the inputs change in place, and render() redraws: that keeps the
 * text and the focus where they are while someone types, the way an editor should.
 */
function Editor({ me, library, first, pictures: online, reloadDrafts }: { me: Me; library: Library; first: Draft[]; pictures?: { id: string; entry: { thumb: string } }[]; reloadDrafts: () => Promise<Draft[]> }) {
  const ask = useAsk();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const original = (e: BuiltIn): Draft => ({ ...draftFrom(e, e.manifest.id, e.manifest.title), untouched: true });
  const mine = useRef<Draft[] | null>(null);
  // The admin also gets the app's own effects in the list, ready to change and publish.
  mine.current ??= [...first, ...(me.admin ? library.builtIn.filter(e => !first.some(d => d.id === e.manifest.id)).map(original) : [])];
  const drafts = mine.current;
  const [cur, setCur] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const wide = useWide();
  const [filters, change] = useFilters({ q: '', status: 'all', category: '', sort: 'edited' }, { status: STATUSES.map(([v]) => v), category: ['', ...CATEGORIES], sort: ['edited', 'name'] });
  const [typed, setTyped] = useTyped(filters.q, v => change({ q: v }), 150);
  const saved = useRef('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<[string, boolean]>(['', false]);
  const [part, setPart] = useState(CODE);
  const [low, setLow] = useState(0);
  const [live, setLive] = useState(1);
  const [result, setResult] = useState<{ ok: boolean; text: string; errors: CodeError[] }>({ ok: false, text: '', errors: [] });
  // The detail level being tried (null: the effect's own default), a picture to put behind it, and how fast it runs here.
  const [detail, setDetail] = useState<number | null>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [fps, setFps] = useState(0);
  const helpers = useMemo(() => helpersOf(library.common, library.platform), [library]);
  const [playing, setPlaying] = useState(true);
  const [lostPreview, setLost] = useState(false);

  const pictures = useMemo(() => {
    const p: Record<string, string> = {};
    for (const e of library.builtIn) p[e.manifest.id] = `/app/${e.manifest.id}.jpg`;
    for (const e of online ?? []) p[e.id] = '/' + e.entry.thumb;
    return p;
  }, [library, online]);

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
    let frames = 0, since = 0;
    loop.current = animate(made, canvas, now => {
      frames++;
      if (!since) since = now;
      else if (now - since > 1000) { setFps(Math.round(frames * 1000 / (now - since))); frames = 0; since = now; }
    });
    loop.current.onlost = () => { setLost(true); setResult({ ok: false, text: 'The effect was too heavy and the preview stopped. Save your work, then reload the page.', errors: [] }); };
    setPlaying(loop.current.playing);
    return () => { loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; };
  }, [library]);
  // The picture behind the effect: on the alarm screen the effect bends it, over other apps it stands for the app.
  useEffect(() => {
    const c = other.current?.getContext('2d');
    if (c) { if (picture) cover(c, picture, 360, 780); else phone(c, 360, 780); }
    player.current?.useBackdrop(picture ? (b, w, h) => cover(b, picture, w, h) : null);
  }, [picture]);
  useEffect(() => { if (player.current) Object.assign(player.current.state, { live, kind: low, percent: low ? 20 : 80 }); }, [live, low, cur]);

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
    setResult({ ok: r.ok, errors: r.errors, text: r.ok ? 'It runs.' : r.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n') });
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
  // The picture people see is drawn at the effect's own detail level.
  const mustRun = () => { clearTimeout(timer.current); tryDetail(null); if (!build()) throw new Error('Fix the shader first. The problem is shown under the code.'); };
  const tryDetail = (level: number | null) => { setDetail(level); if (player.current) player.current.state.detail = level; };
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
      saved.current = ''; player.current?.clear(); light(null); setCur(null); setEditing(false);
    });
  };

  async function pick(d: Draft) {
    if (d === cur || busy) return false;
    if (cur && dirty()) {
      if (!(await ask('Leave without saving?', <p>Your changes to {cur.manifest.title} would be lost.</p>, ['yes', 'Leave', true]))) return false;
      if (!cur.revision && !cur.untouched) mine.current = mine.current!.filter(x => x !== cur);
      else [cur.manifest, cur.glsl] = JSON.parse(saved.current);
    }
    // An older effect keeps its sliders in the manifest: move them into the code, as declarations.
    const moved = migrateEffect(d.manifest, d.glsl);
    if (moved.changed) { d.manifest = moved.manifest; d.glsl = moved.glsl; }
    d.glsl = standard(d.id, d.glsl);
    saved.current = d.revision || d.untouched ? text(d) : '';
    if (player.current) for (const k of Object.keys(player.current.values)) delete player.current.values[k];
    tryDetail(null);
    setCur(d); say(''); build(d); light(d.manifest.glow);
    return true;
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

  const changed = () => render();
  const levels = cur ? readControls(cur.glsl).detail as { levels: string[]; default: number } | null : null;
  const [opened, setOpened] = useState(0);   // a new number starts the code editor over with the draft's text
  const s = cur?.submission, waits = s?.status === 'submitted', state = cur ? about(cur) : '';
  const btn = (label: string, onClick: () => void, main?: boolean, off?: boolean, quiet?: boolean) =>
    <button type="button" key={label} className={main ? 'main' : quiet ? 'quiet' : ''} disabled={busy || !!off} onClick={onClick}>{label}</button>;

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

  const stage = <>
    <div className="screen">
      <canvas ref={other} width={360} height={780} hidden={!!live} />
      <div ref={host} className="layer" />
      {!!live && cur && <Face dim={cur.manifest.dimCenter} low={low === 1} />}
      {!cur && <div className="empty-screen soft small">Pick an effect to see it here.</div>}
    </div>
    {noWebGL && <p className="bad small">The preview needs WebGL2, which this browser does not have.</p>}
    {cur && !editing && (
      <div className="info">
        <div className="title"><h2>{cur.manifest.title || cur.id}</h2></div>
        <p className="soft small">{state} · {cur.manifest.category}</p>
        <div className="row"><button type="button" className="main" onClick={edit}>Open in editor</button>{!(cur.untouched && !cur.revision) && <button type="button" className="quiet" onClick={remove}>Delete</button>}</div>
      </div>
    )}
    {cur && editing && <div className="controls">
      <Choice label="Alarm" options={[[0, 'Charged'], [1, 'Low battery']]} value={low} onPick={setLow} />
      <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} />
      {levels && <Choice label="Detail" options={levels.levels.map((l, i) => [i, l] as [number, string])} value={detail ?? levels.default} onPick={v => { tryDetail(v); build(); }} />}
      <label className="button small">Background picture<input type="file" accept="image/*" className="hidden" onChange={async e => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try { setPicture(await createImageBitmap(f)); } catch { say('That picture could not be opened. Try a JPEG or PNG.', true); }
      }} /></label>
      {picture && <button type="button" className="quiet small" onClick={() => setPicture(null)}>Remove picture</button>}
      <button type="button" onClick={() => { if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); } }}>{playing ? 'Pause' : 'Play'}</button>
      {result.ok && fps > 0 && <p className={'small speed ' + (fps < 45 ? 'bad' : 'soft')}>{fps} frames a second on this computer.{fps < 45 ? ' Phones are slower, so try a lower detail or fewer loops.' : ''}</p>}
    </div>}

  </>;

  // One frame for both, so the phone and its player stay in place when the editor opens.
  const editor = cur && editing && <>
      <PageHead back={{ label: 'Build effects', onClick: () => setEditing(false) }} title={cur.manifest.title || cur.id}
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
      <p className={'small message' + (message[1] ? ' bad' : '')} aria-live="polite">{message[0]}</p>
      <Chips label="What to edit" value={String(part)} onPick={v => setPart(Number(v))} options={[{ value: String(CODE), text: 'Code' }, { value: String(PARAMS), text: 'Controls' }, { value: String(SETTINGS), text: 'Details' }, { value: String(HISTORY), text: 'History' }]} />
      <pre className={'code out' + (result.ok ? ' soft' : ' bad')} aria-live="polite">{result.text}</pre>
      {part === CODE && <CodeEditor key={cur.id + ':' + opened} value={cur.glsl} errors={result.errors} helpers={helpers} words={readControls(cur.glsl).params.map(p => 'p_' + p.name)}
        onChange={text => { cur.glsl = text; clearTimeout(timer.current); timer.current = setTimeout(() => build(), 350); changed(); }} />}
      {part === PARAMS && <div className="panel controls-panel"><Params key={cur.id + ':' + opened} draft={cur} player={player.current} onChange={() => { build(); changed(); }} /></div>}
      {part === SETTINGS && <div className="panel"><Settings key={cur.id} draft={cur} library={library} onChange={rebuild => { if (rebuild) build(); changed(); }} /></div>}
      {part === HISTORY && <div className="panel"><History key={cur.id + ':' + cur.revision} draft={cur} onOpen={old => {
        cur.manifest = { ...old.manifest, id: cur.id, params: [] }; cur.glsl = old.glsl;
        setOpened(n => n + 1); build(); changed(); setPart(CODE);
        say(`Opened save ${old.revision}, from ${new Date(old.saved_at).toLocaleString()}. Save to keep it, or leave without saving to go back.`);
      }} /></div>}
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
          <Menu label="Category" value={filters.category} options={[['', 'All'], ...CATEGORIES.map(c => [c, c] as const)]} onPick={v => change({ category: v })} />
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

const hex = (rgb: number[]) => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) / 255 * 100) / 100);
const KINDS = [['float', 'Slider'], ['vec2', 'Position (two sliders)'], ['color', 'Colour'], ['choice', 'Choice'], ['bool', 'On or off']] as const;

const places = (step?: number) => (!step || step < 0.1 ? 2 : step < 1 ? 1 : 0);

/** A full-width slider under its label, with the value on the right. */
function Slider({ label, min = 0, max = 1, step = 0.01, value, put }: { label: string; min?: number; max?: number; step?: number; value: number; put: (n: number) => void }) {
  const fill = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  return (
    <div className="ctl">
      <div className="ctl-head"><span>{label}</span>
        <output className="ctl-value">{value.toFixed(places(step))}</output></div>
      {/* --fill colours the track up to the thumb; set through the style object, which the page's rules allow */}
      <input type="range" className="ctl-range" min={min} max={max} step={step} value={value} aria-label={label} style={{ '--fill': `${fill}%` } as React.CSSProperties} onChange={e => put(Number(e.target.value))} />
    </div>
  );
}

/** One control, the way it is shown for trying out values: each kind in the same stacked layout. */
function ControlInput({ p, value, set }: { p: Control; value: ControlValue; set: (v: ControlValue) => void }) {
  const label = p.label || p.name, step = p.step || 0.01;
  if (p.type === 'vec2') {
    const v = value as number[];
    return <>
      <Slider label={`${label}: left and right`} min={p.min} max={p.max} step={step} value={v[0]} put={n => set([n, v[1]])} />
      <Slider label={`${label}: up and down`} min={p.min} max={p.max} step={step} value={v[1]} put={n => set([v[0], n])} />
    </>;
  }
  if (p.type === 'color') return (
    <div className="ctl"><div className="ctl-head"><span>{label}</span>
      <label className="ctl-swatch"><span className="soft">{hex(value as number[])}</span>
        <input type="color" value={hex(value as number[])} aria-label={label} onChange={e => set(unhex(e.target.value))} /></label></div></div>
  );
  if (p.type === 'choice') return (
    <div className="ctl"><div className="ctl-head"><span>{label}</span><span className="soft">{p.options![value as number]}</span></div>
      <div className="ctl-choices" role="group" aria-label={label}>{p.options!.map((o, i) => (
        <button key={i} type="button" aria-pressed={value === i} onClick={() => set(i)}>{o}</button>
      ))}</div></div>
  );
  if (p.type === 'bool') return (
    <label className="ctl ctl-head ctl-bool"><span>{label}</span>
      <input type="checkbox" role="switch" checked={!!value} aria-label={label} onChange={e => set(e.target.checked)} /></label>
  );
  return <Slider label={label} min={p.min} max={p.max} step={step} value={value as number} put={set} />;
}

/** The controls declared in the code. Ranges and names are changed in the code; this tries values out. */
function Params({ draft, player, onChange }: { draft: Draft; player: Player | null; onChange: () => void }) {
  const ask = useAsk();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const values = player?.values ?? {};
  const read = readControls(draft.glsl);
  const controls = [...BUILTIN_PARAMS, ...read.params] as Control[];
  const edit = (glsl: string) => { draft.glsl = glsl; onChange(); render(); };
  async function add() {
    const name = { current: '' }, kind = { current: 'float' };
    const yes = await ask('Add a control', <>
      <label className="field">Name, used in the shader as p_name<input maxLength={40} autoFocus onChange={e => { name.current = e.target.value; }} /></label>
      <label className="field">Kind<select defaultValue="float" onChange={e => { kind.current = e.target.value; }}>{KINDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
    </>, ['yes', 'Add', true]);
    if (!yes) return;
    try { edit(addControl(draft.glsl, name.current.trim(), kind.current as keyof typeof TYPES)); } catch (e) { await ask((e as Error).message); }
  }
  return (
    <>
      {read.errors.map(e => <p key={e.line} className="bad small">Line {e.line}: {e.text}</p>)}
      {controls.map(p => {
        const own = read.params.some(x => x.name === p.name), value = values[p.name] ?? p.default;
        const set = (v: ControlValue) => { values[p.name] = v; render(); };
        return (
          <div className="param" key={p.name}>
            <ControlInput p={p} value={value} set={set} />
            {own && <div className="edit soft">p_{p.name}
              <button type="button" disabled={values[p.name] === undefined} onClick={() => { const v = values[p.name]; delete values[p.name]; edit(setDefault(draft.glsl, p.name, v)); }}>Use as default</button>
              <button type="button" onClick={() => { delete values[p.name]; edit(removeControl(draft.glsl, p.name)); }}>Remove</button></div>}
          </div>
        );
      })}
      <p className="small soft">Declared at the top of the code, like <code>uniform float p_size; // @range(0.5, 2.0) @default(1.0)</code>. Try values here, and Use as default writes one into the code.</p>
      <button type="button" onClick={add}>Add a control</button>
    </>
  );
}

interface Saved { revision: number; saved_at: string; manifest: Manifest; glsl: string }

/** Earlier saves of the draft, newest first. Opening one puts it in the editor; saving keeps it. */
function History({ draft, onOpen }: { draft: Draft; onOpen: (old: Saved) => void }) {
  const ask = useAsk();
  const list = useQuery({
    queryKey: ['history', draft.id, draft.revision], enabled: !!draft.revision, gcTime: 0,
    queryFn: () => api<{ revision: number; saved_at: string; by_admin?: boolean }[]>('GET', `/api/drafts/${draft.id}/history`),
  });
  if (!draft.revision) return <p className="soft small">Earlier saves show here once you have saved this effect twice.</p>;
  if (list.isPending) return <Loading>Looking for earlier saves…</Loading>;
  if (list.isError) return <Failed error={list.error} retry={() => list.refetch()}>The earlier saves could not be loaded.</Failed>;
  if (!list.data.length) return <p className="soft small">No earlier saves yet. Each time you save, the version before it is kept here, the newest 30.</p>;
  return (
    <>
      <p className="soft small">The version before each save, newest first. This is save {draft.revision}{draft.by_admin ? ', changed by the admin' : ''}.</p>
      <ul className="history">{list.data.map(h => (
        <li key={h.revision}><span>Save {h.revision} <span className="soft small">{new Date(h.saved_at).toLocaleString()}</span>{h.by_admin && <span className="tag">changed by the admin</span>}</span>
          <button type="button" className="small" onClick={async () => {
            try { onOpen(await api<Saved>('GET', `/api/drafts/${draft.id}/history/${h.revision}`)); } catch (e) { ask((e as Error).message); }
          }}>Open</button></li>
      ))}</ul>
    </>
  );
}

/** Draws [image] to fill w by h, cut to fit, like the alarm's own background picture. */
function cover(c: CanvasRenderingContext2D, image: ImageBitmap, w: number, h: number) {
  const k = Math.max(w / image.width, h / image.height), iw = image.width * k, ih = image.height * k;
  c.fillStyle = '#05080a'; c.fillRect(0, 0, w, h);
  c.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

function draftFrom(base: BuiltIn, id: string, title: string): Draft {
  const { androidName: _a, swiftCase: _s, version: _v, bundled: _b, native: _n, ...m } = structuredClone(base.manifest);
  // In mainImage form the code does not name the effect, so it carries over as it is.
  const glsl = standard(base.manifest.id, base.glsl);
  return { id, manifest: { ...m, id, title, params: [] }, glsl: glsl.replace(new RegExp(`^vec4 ${base.manifest.id}\\(\\)`, 'm'), `vec4 ${id}()`), revision: null, published: null, submission: null };
}

/** Older code, written as vec4 <id>(), in the standard mainImage form, which looks the same. Left as it is if it cannot be. */
function standard(id: string, glsl: string) {
  try { return toMainImage(id, glsl); } catch { return glsl; }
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
