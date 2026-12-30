// The effect editor that the Build page and the Review page share: the phone preview with its settings, and the
// name, category, and the Code, Controls and History tabs. A page keeps the draft and decides what Save does; this does the rest.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { BUILTIN_PARAMS } from '../../shared/assemble.mjs';
import { addControl, migrateEffect, readControls, removeControl, setDefault, TYPES } from '../../shared/params.mjs';
import { useLocation, useNavigate } from 'react-router';
import { standard, when } from '../lib/drafts';
import { useCategories } from '../lib/queries';
import { FINE_AFTER, hasPlayed, markFine, markPlayed, markStopped, markTrying, stoppedLastTime } from '../lib/stopped';
import { Chips } from './Browse';
import { Choice, Face, Failed, Loading } from './bits';
import { useWide } from '../lib/useWide';
import { CodeEditor, helpersOf, type CodeError } from './CodeEditor';
import { Modal, useAsk } from './Dialog';
import { Icon, IconButton } from './Icon';
import { api, type Library, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { createPlayer, type Control, type ControlValue, type Player } from '../lib/player.js';

/** What the editor works on. Pages change it in place, and redraw. */
export interface WorkDraft { id: string; manifest: Manifest; glsl: string; revision: number | null; published?: number | null; by_admin?: boolean }

/** Why the preview does not play: it was too heavy just now, or the last time, or nobody pressed Play yet. */
type Held = 'now' | 'before' | 'wait' | null;

// Controls are read from the code; the tab only tries values out and writes defaults back into it.
const CODE = 0, PARAMS = 1, HISTORY = 3;

/**
 * The preview and the tabs, for one draft at a time. [cur] is the draft on the phone, or null. Returns the pieces for
 * the page to place: the phone (stage), the tabs (panel), and build() to compile the draft after a change.
 * [sorting] is the admin's editor: the category is a field above the tabs.
 * [wait] is for other people's effects: nothing runs before Play is pressed, unless this code already played well.
 * [bare] leaves the alert's words out, so only the effect shows.
 */
export function useWorkbench(library: Library, cur: WorkDraft | null, { sorting = false, wait = false, bare = false }: { sorting?: boolean; wait?: boolean; bare?: boolean } = {}) {
  const [part, setPart] = useState(CODE);
  const [low, setLow] = useState(0);
  const [live, setLive] = useState(1);
  const [result, setResult] = useState<{ ok: boolean; text: string; errors: CodeError[] }>({ ok: false, text: '', errors: [] });
  // The detail level being tried (null: the effect's own default), a picture to put behind it, and how fast it runs here.
  const [detail, setDetail] = useState<number | null>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [pictureFailed, setPictureFailed] = useState(false);
  const [fps, setFps] = useState(0);
  const helpers = useMemo(() => helpersOf(library.common, library.platform), [library]);
  const [playing, setPlaying] = useState(true);
  // The effect that stopped the preview, now or the last time it played: it waits for Play.
  const [held, setHeld] = useState<Held>(null);
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState(0);   // a new number starts the code editor over with the draft's text
  const [settings, setSettings] = useState<React.CSSProperties | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wide = useWide(), full = useFullScreen();

  // The preview: one canvas and one player for as long as the page is open, and a new one after an effect stopped it.
  const host = useRef<HTMLDivElement>(null), other = useRef<HTMLCanvasElement>(null), screen = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null), loop = useRef<Loop | null>(null);
  const trial = useRef<{ id: string; glsl: string; since: number; frames: number } | null>(null), holding = useRef(false), pressed = useRef(false);
  const [noWebGL, setNoWebGL] = useState(false);
  const settle = () => { if (trial.current) { markFine(trial.current.id); trial.current = null; } };
  const hold = (how: Held) => { holding.current = !!how; setHeld(how); };
  useEffect(() => {
    const canvas = document.createElement('canvas');
    host.current!.append(canvas);
    const made = createPlayer(canvas, library);
    if (!made) { setNoWebGL(true); canvas.remove(); return; }
    player.current = made;
    let frames = 0, since = 0;
    loop.current = animate(made, canvas, now => {
      const t = trial.current;
      if (t && ++t.frames > 3 && Date.now() - t.since > FINE_AFTER) { markPlayed(t.glsl); settle(); }
      frames++;
      if (!since) since = now;
      else if (now - since > 1000) { setFps(Math.round(frames * 1000 / (now - since))); frames = 0; since = now; }
    });
    loop.current.onlost = () => {
      if (latest.current) markStopped(latest.current.id);
      trial.current = null;
      hold('now'); setFps(0);
      setResult({ ok: false, text: 'The effect was too heavy and the preview stopped. Make it lighter, then press Play.', errors: [] });
    };
    // Play was pressed for it, so it plays, also for someone who prefers less motion.
    if (pressed.current) { pressed.current = false; loop.current.playing = true; }
    setPlaying(loop.current.playing);
    return () => { clearTimeout(timer.current); settle(); loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; };
  }, [library, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = useRef(cur);
  latest.current = cur;
  // The picture behind the effect: on the alarm screen the effect bends it, over other apps it stands for the app.
  useEffect(() => {
    const c = other.current?.getContext('2d');
    if (c) { if (picture) cover(c, picture, 360, 780); else phone(c, 360, 780); }
    player.current?.useBackdrop(picture ? (b, w, h) => cover(b, picture, w, h) : null);
  }, [picture, attempt]);
  useEffect(() => { if (player.current) Object.assign(player.current.state, { live, kind: low, percent: low ? 20 : 80, detail }); }, [live, low, cur, attempt, detail]);

  /** Compiles the draft and shows what came of it by the tabs. False when it does not run. */
  const build = (d = cur): boolean => {
    if (!d || !player.current || holding.current) return false;
    if (trial.current?.id !== d.id) { settle(); markTrying(d.id); }
    trial.current = { id: d.id, glsl: d.glsl, since: Date.now(), frames: 0 };
    const r = player.current.load(d.manifest, d.glsl);
    if (!r.ok) settle();
    setResult({ ok: r.ok, errors: r.errors, text: r.ok ? 'It runs' : r.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n') });
    player.current.ready().catch(e => setResult(x => ({ ...x, ok: false, text: e.message })));
    return r.ok;
  };
  const tryDetail = (level: number | null) => { setDetail(level); if (player.current) player.current.state.detail = level; };
  /** A draft was opened, or its text replaced: start its preview from its own defaults. */
  const open = (d: WorkDraft | null) => {
    if (player.current) for (const k of Object.keys(player.current.values)) delete player.current.values[k];
    clearTimeout(timer.current); tryDetail(null); setOpened(n => n + 1);
    const before = !!d && stoppedLastTime(d.id);
    const waits = !before && wait && !!d && !hasPlayed(d.glsl);
    hold(before ? 'before' : waits ? 'wait' : null);
    if (waits) setResult({ ok: false, text: '', errors: [] });
    if (before) setResult({ ok: false, text: 'This effect stopped the preview last time. Make it lighter, then press Play.', errors: [] });
    if (!d || before || waits) { settle(); player.current?.clear(); }
    // The effect before it stopped the graphics, so this one needs a new player.
    else if (player.current?.lost()) setAttempt(n => n + 1);
    else build(d);
  };
  useEffect(() => { open(cur); }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new player, after Play or when the shared code arrived again, starts with the effect that is open.
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } build(); }, [attempt, library]); // eslint-disable-line react-hooks/exhaustive-deps
  const play = () => { pressed.current = true; hold(null); setAttempt(n => n + 1); };
  /** Before Publish, Submit or Approve: compiled at the effect's own detail level, or an error to show. */
  const mustRun = () => {
    clearTimeout(timer.current); tryDetail(null);
    if (holding.current) throw new Error('This effect stopped the preview. Make it lighter, then press Play to try it.');
    if (!build()) throw new Error('Fix the shader first. The problem is shown by the code.');
  };
  const levels = cur ? readControls(cur.glsl).detail as { levels: string[]; default: number } | null : null;
  const slow = result.ok && fps > 0 && fps < 45;

  const showSettings = () => {
    const r = screen.current!.getBoundingClientRect();
    setSettings(wide ? { inset: `auto auto ${Math.max(16, innerHeight - r.bottom)}px ${r.right + 16}px` } : {});
  };

  /** The phone. While the draft is being edited it has the preview's settings; otherwise [extra] goes under it. */
  const stage = (editing: boolean, extra?: ReactNode, poster?: string) => <>
    <div ref={screen} className={'screen' + (full.on ? ' big' : '')}>
      <div className="phone" onClick={!wide && editing && !full.on && held !== 'wait' ? full.open : undefined}>
        <canvas ref={other} width={360} height={780} hidden={!!live} />
        <div ref={host} className="layer" />
        {!!live && cur && !held && !bare && <Face dim={cur.manifest.dimCenter} low={low === 1} />}
        {!cur && <div className="empty-screen soft small">Pick an effect to see it here.</div>}
        {cur && held === 'wait' && <div className="empty-screen poster">
          {poster ? <img src={poster} alt="" /> : <span className="blank" aria-hidden="true">{cur.manifest.title.trim().charAt(0).toUpperCase() || '?'}</span>}
          <button type="button" className="glass big" onClick={e => { e.stopPropagation(); play(); }}><Icon name="play" />Play</button>
        </div>}
        {cur && held && held !== 'wait' && <div className="empty-screen small">
          <p>{held === 'now' ? 'This effect was too heavy and stopped.' : 'This effect stopped the preview last time.'}</p>
          <button type="button" onClick={e => { e.stopPropagation(); play(); }}>Play</button>
        </div>}
      </div>
      {full.on && <IconButton icon="close" label="Close full screen" className="glass close" onClick={full.close} />}
      {cur && held !== 'wait' && <div className="screen-controls">
        {!held && <IconButton className="glass" icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onClick={() => { if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); } }} />}
        {editing && <IconButton className="glass" icon="settings" label="Preview settings" onClick={showSettings} />}
        {!full.on && (!editing || !wide) && <IconButton className="glass" icon="full" label="Full screen" onClick={full.open} />}
      </div>}
    </div>
    {noWebGL && <p className="bad small">The preview needs WebGL2, which this browser does not have.</p>}
    {!editing && extra}
    {cur && editing && settings && <Modal light className="preview-settings sheet" label="Preview settings" style={settings} onClose={() => setSettings(null)}>{done => <>
      <div className="field"><span className="small soft">Alert</span><Choice label="Alert" options={[[0, 'Charged'], [1, 'Low battery']]} value={low} onPick={setLow} /></div>
      <div className="field"><span className="small soft">Where it plays</span><Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} /></div>
      {levels && <div className="field"><span className="small soft">Detail</span><Choice label="Detail" options={levels.levels.map((l, i) => [i, l] as [number, string])} value={detail ?? levels.default} onPick={v => { tryDetail(v); build(); }} /></div>}
      <div className="between"><span>Background picture</span><span className="row">
        {picture && <button type="button" className="quiet" onClick={() => setPicture(null)}>Remove</button>}
        <label className="button">Choose<input type="file" accept="image/*" className="hidden" onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try { setPicture(await createImageBitmap(f)); setPictureFailed(false); } catch { setPictureFailed(true); }
        }} /></label></span></div>
      {pictureFailed && <p className="bad small">That picture could not be opened. Try a JPEG or PNG.</p>}
      {result.ok && fps > 0 && <p className="small soft">{fps} frames a second on this {wide ? 'computer' : 'phone'}</p>}
      {!wide && <button type="button" className="main big" onClick={() => done()}>Done</button>}
    </>}</Modal>}
  </>;

  /**
   * The tabs for [d]. [history] is the address its published versions and saves are under, or empty for no History tab.
   * [changed] redraws the page after an edit, [keep] runs before an earlier version replaces the text (false: leave it),
   * and [said] tells the page which one was opened. [saved] is the code to compare the controls
   * with, to mark new defaults: as last saved, or, when [autosaves], as it was when the editor opened.
   */
  const panel = (d: WorkDraft, { history, changed, keep, said, saved, note, readOnly = false, autosaves = false }: { history: string; changed: () => void; keep?: (old: Earlier) => Promise<boolean>; said: (opened: string) => void; saved?: string | null; note?: ReactNode; readOnly?: boolean; autosaves?: boolean }) => {
    const tab = part === HISTORY && !history ? CODE : part;
    return <>
    {sorting && <CategoryField key={'cat:' + d.id + ':' + opened} draft={d} onChange={changed} />}
    {note}
    <div className="parts">
      <Chips label="What to edit" value={String(tab)} onPick={v => setPart(Number(v))} options={[{ value: String(CODE), text: 'Code' }, { value: String(PARAMS), text: 'Controls' }, ...(history ? [{ value: String(HISTORY), text: 'History' }] : [])]} />
      {result.ok && <span className="small soft runs" role="status">It runs</span>}
    </div>
    {!result.ok && result.text && <pre className="code out bad" aria-live="polite">{result.text}</pre>}
    {slow && <p className="small bad">{fps} frames a second here. {wide ? 'Phones are slower, so try' : 'Try'} a lower detail or fewer loops.</p>}
    {tab === CODE && <CodeEditor key={d.id + ':' + opened + readOnly} readOnly={readOnly} value={d.glsl} errors={result.errors} helpers={helpers} words={readControls(d.glsl).params.map(p => 'p_' + p.name)}
      onChange={text => { d.glsl = text; clearTimeout(timer.current); timer.current = setTimeout(() => build(), 350); changed(); }} />}
    {tab === PARAMS && <fieldset disabled={readOnly} className="panel controls-panel"><Params key={d.id + ':' + opened} draft={d} player={player.current} saved={saved ?? null} autosaves={autosaves}
      onChange={() => { build(); changed(); }}
      onEdit={() => {
        // The value shows at once; the shader takes the new default a moment later, then the tried value can go.
        changed(); clearTimeout(timer.current);
        timer.current = setTimeout(() => { if (player.current) for (const p of readControls(d.glsl).params) delete player.current.values[p.name]; build(d); }, 350);
      }} />
      <Look key={'look:' + d.id + ':' + opened} draft={d} library={library} onChange={rebuild => { if (rebuild) build(); changed(); }} /></fieldset>}
    {tab === HISTORY && <History key={d.id} draft={d} base={history} onOpen={async (old, name) => {
      if (keep && !(await keep(old))) return;
      // An old version can have its sliders in the manifest, or code from before mainImage.
      const moved = migrateEffect(old.manifest, old.glsl);
      d.manifest = { ...moved.manifest, id: d.id }; d.glsl = standard(d.id, moved.glsl);
      open(d); changed(); said(name);
    }} />}
    </>;
  };

  return { player, build, open, opened, mustRun, tryDetail, result, held, slow, fps, stage, panel };
}

/** Full screen is a step in the browser's history, so Back closes it. Escape does too. */
function useFullScreen() {
  const navigate = useNavigate(), location = useLocation(), on = !!location.state?.full;
  useEffect(() => {
    if (!on) return;
    // Everything behind it is out of reach until it closes.
    const rest = [...document.querySelectorAll<HTMLElement>('#top, #tabs, main > .head, main > .side, footer')];
    const from = document.activeElement as HTMLElement | null;
    for (const e of rest) e.inert = true;
    document.querySelector<HTMLElement>('.screen.big .close')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) navigate(-1); };
    addEventListener('keydown', key);
    return () => { for (const e of rest) e.inert = false; removeEventListener('keydown', key); from?.focus?.(); };
  }, [on, navigate]);
  return { on, open: () => navigate(location.pathname + location.search, { state: { ...location.state, full: true } }), close: () => navigate(-1) };
}

/**
 * The effect's name and category, shown above the tabs. [lockName] keeps the name as it is: on the Admin page the
 * name stays the author's, because the effect's address is made from it.
 */
export function NameField({ draft, lockName, onChange }: { draft: WorkDraft; lockName?: boolean; onChange: () => void }) {
  return <input className="name-field" aria-label="Name" defaultValue={draft.manifest.title} maxLength={40} readOnly={lockName} placeholder="Name"
    title={lockName ? 'The name stays the author\u2019s: the effect\u2019s address is made from it.' : undefined}
    onInput={e => { draft.manifest.title = e.currentTarget.value; onChange(); }} />;
}
export function CategoryField({ draft, onChange }: { draft: WorkDraft; onChange: () => void }) {
  const categories = useCategories(), m = draft.manifest;
  return <label className="field category-field">Category<select defaultValue={m.category} onChange={e => { m.category = e.target.value; onChange(); }}>
    {(categories.includes(m.category) ? categories : [...categories, m.category]).map(c => <option key={c}>{c}</option>)}</select></label>;
}

/** How the effect sits on the screen: the darkened middle and its two textures. Under the controls. */
function Look({ draft, library, onChange }: { draft: WorkDraft; library: Library; onChange: (rebuild: boolean) => void }) {
  const m = draft.manifest;
  const slots = [0, 1].map(i => m.textures?.[i] ?? { file: '', wrap: 'repeat' });
  const setSlot = (i: number, key: 'file' | 'wrap', value: string) => {
    const next = slots.map((x, j) => (j === i ? { ...x, [key]: value } : x));
    m.textures = next.filter(x => x.file).map(x => ({ file: x.file, wrap: x.wrap || 'repeat' }));
    onChange(true);
  };
  return (
    <>
      <h3 className="look-head">Screen and textures</h3>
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
const same = (a: ControlValue | undefined, b: ControlValue | undefined) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The controls declared in the code. Changing one writes the value into the code as that control's @default, so
 * Save keeps it, and the apps start from it. [saved] is the code as it was last saved, to mark what changed since.
 * Speed and Intensity are set by people in the app, so for those the tab only tries values out.
 */
function Params({ draft, player, saved, autosaves, onChange, onEdit }: { draft: WorkDraft; player: Player | null; saved: string | null; autosaves: boolean; onChange: () => void; onEdit: () => void }) {
  const ask = useAsk();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const values = player?.values ?? {};
  const read = readControls(draft.glsl);
  const before = new Map(readControls(saved ?? '').params.map(p => [p.name, p.default as ControlValue]));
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
  const changes = read.params.filter(p => before.has(p.name) && !same(before.get(p.name), p.default as ControlValue)).length;
  return (
    <>
      {read.errors.map(e => <p key={e.line} className="bad small">Line {e.line}: {e.text}</p>)}
      {!autosaves && saved !== null && changes > 0 && <p className="note small">{changes === 1 ? '1 control has' : `${changes} controls have`} a new default that is not saved yet.</p>}
      {controls.map(p => {
        const own = read.params.some(x => x.name === p.name);
        const value = own ? (p.default as ControlValue) : values[p.name] ?? p.default;
        // Own controls: the value is the default in the code. The preview takes it at once; the shader is rebuilt
        // with the new default a moment later, by onEdit's caller.
        const set = own
          ? (v: ControlValue) => { values[p.name] = v; draft.glsl = setDefault(draft.glsl, p.name, v); onEdit(); render(); }
          : (v: ControlValue) => { values[p.name] = v; render(); };
        const was = before.get(p.name), changed = own && saved !== null && before.has(p.name) && !same(was, p.default as ControlValue);
        return (
          <div className={'param' + (changed ? ' changed' : '')} key={p.name}>
            <ControlInput p={p} value={value} set={set} />
            {own ? <div className="edit soft">p_{p.name}{changed && <span className="tag">{autosaves ? 'changed' : 'not saved'}</span>}
              {changed && <button type="button" onClick={() => { delete values[p.name]; edit(setDefault(draft.glsl, p.name, was!)); }}>{autosaves ? 'Undo' : 'Back to the saved value'}</button>}
              <button type="button" onClick={() => { delete values[p.name]; edit(removeControl(draft.glsl, p.name)); }}>Remove</button></div>
              : <div className="edit soft">Set by people in the app. Here it only tries values out.</div>}
          </div>
        );
      })}
      <p className="small soft">Declared at the top of the code, like <code>uniform float p_size; // @range(0.5, 2.0) @default(1.0)</code>. A value you set here becomes the control's default in the code, and the apps start from it.</p>
      <button type="button" onClick={add}>Add a control</button>
    </>
  );
}

/** An earlier version of an effect, published or only saved. */
export interface Earlier { manifest: Manifest; glsl: string }
interface Published { version: number; listed: boolean; published_at: string | null; in_app: boolean; pictured: boolean }

/** The published versions and the earlier saves of the draft, newest first. Opening one puts it in the editor. */
function History({ draft, base, onOpen }: { draft: WorkDraft; base: string; onOpen: (old: Earlier, name: string) => Promise<void> }) {
  const ask = useAsk(), [busy, setBusy] = useState(false);
  // Asked again after each save, with the last answer in view meanwhile.
  const often = { gcTime: 0, staleTime: 0, placeholderData: keepPreviousData };
  const versions = useQuery({ queryKey: ['versions', base, draft.published], ...often, queryFn: () => api<Published[]>('GET', `${base}/versions`) });
  const saves = useQuery({
    queryKey: ['history', base, draft.revision], enabled: !!draft.revision, ...often,
    queryFn: () => api<{ revision: number; saved_at: string; by_admin?: boolean }[]>('GET', `${base}/history`),
  });
  const get = async (at: string, name: string) => {
    if (busy) return;
    setBusy(true);
    try { await onOpen(await api<Earlier>('GET', base + at), name); } catch (e) { ask((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="panel history">
      <h2>Published</h2>
      {versions.isPending ? <Loading>Looking for published versions…</Loading>
        : versions.isError ? <Failed error={versions.error} retry={() => versions.refetch()}>The published versions could not be loaded.</Failed>
        : !versions.data.length ? <p className="soft small">Not published yet.</p>
        : <ul>{versions.data.map(v => (
          <li key={v.version}>
            {v.pictured ? <img src={`${base}/versions/${v.version}.jpg`} alt="" loading="lazy" /> : <span className="no-picture" />}
            <span className="when"><strong>Version {v.version}</strong><span className="soft small">{[v.listed && 'Live now', v.in_app ? 'came with the app' : v.published_at && when(v.published_at)].filter(Boolean).join(', ')}</span></span>
            <button type="button" disabled={busy} aria-label={`Open version ${v.version}`} onClick={() => get(`/versions/${v.version}`, `version ${v.version}`)}>Open</button>
          </li>))}</ul>}
      <h2>Saves</h2>
      {!draft.revision ? <p className="soft small">No earlier saves yet.</p>
        : saves.isPending ? <Loading>Looking for earlier saves…</Loading>
        : saves.isError ? <Failed error={saves.error} retry={() => saves.refetch()}>The earlier saves could not be loaded.</Failed>
        : <>
          <p className="soft small">{saves.data.length ? 'The newest 30 are kept.' : 'No earlier saves yet.'}{draft.by_admin ? ' The text you have now was changed by the admin.' : ''}</p>
          <ul>{saves.data.map(h => (
            <li key={h.revision}><span className="when"><span>{when(h.saved_at)}</span>{h.by_admin && <span className="soft small">Changed by the admin</span>}</span>
              <button type="button" disabled={busy} aria-label={`Open the save from ${when(h.saved_at)}`} onClick={() => get(`/history/${h.revision}`, `the save from ${when(h.saved_at)}`)}>Open</button></li>))}</ul></>}
    </div>
  );
}

/** Draws [image] to fill w by h, cut to fit, like the alarm's own background picture. */
function cover(c: CanvasRenderingContext2D, image: ImageBitmap, w: number, h: number) {
  const k = Math.max(w / image.width, h / image.height), iw = image.width * k, ih = image.height * k;
  c.fillStyle = '#05080a'; c.fillRect(0, 0, w, h);
  c.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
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
