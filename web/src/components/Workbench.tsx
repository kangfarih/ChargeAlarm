// The effect editor that the Build page and the Review page share: the phone preview with its settings, and the
// name, category, and the Code, Controls and History tabs. A page keeps the draft and decides what Save does; this does the rest.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { BUILTIN_PARAMS } from '../../shared/assemble.mjs';
import { addControl, readControls, removeControl, setDefault, TYPES } from '../../shared/params.mjs';
import { toMainImage } from '../../shared/mainimage.mjs';
import { useCategories } from '../lib/queries';
import { Chips } from './Browse';
import { Choice, Face, Failed, Loading } from './bits';
import { CodeEditor, helpersOf, type CodeError } from './CodeEditor';
import { useAsk } from './Dialog';
import { api, type Library, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { createPlayer, type Control, type ControlValue, type Player } from '../lib/player.js';

/** What the editor works on. Pages change it in place, and redraw. */
export interface WorkDraft { id: string; manifest: Manifest; glsl: string; revision: number | null; by_admin?: boolean }

/** Older code, written as vec4 <id>(), in the standard mainImage form, which looks the same. Left as it is if it cannot be. */
export function standard(id: string, glsl: string) {
  try { return toMainImage(id, glsl); } catch { return glsl; }
}

// Controls are read from the code; the tab only tries values out and writes defaults back into it.
const CODE = 0, PARAMS = 1, HISTORY = 3;

/**
 * The preview and the tabs, for one draft at a time. [cur] is the draft on the phone, or null. Returns the pieces for
 * the page to place: the phone (stage), the tabs (panel), and build() to compile the draft after a change.
 */
export function useWorkbench(library: Library, cur: WorkDraft | null) {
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
  const [lostPreview, setLost] = useState(false);
  const [opened, setOpened] = useState(0);   // a new number starts the code editor over with the draft's text
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The preview: one canvas and one player for as long as the page is open.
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
    if (cur) build(cur);
    return () => { clearTimeout(timer.current); loop.current?.stop(); made.destroy(); canvas.remove(); player.current = null; };
  }, [library]); // eslint-disable-line react-hooks/exhaustive-deps
  // The picture behind the effect: on the alarm screen the effect bends it, over other apps it stands for the app.
  useEffect(() => {
    const c = other.current?.getContext('2d');
    if (c) { if (picture) cover(c, picture, 360, 780); else phone(c, 360, 780); }
    player.current?.useBackdrop(picture ? (b, w, h) => cover(b, picture, w, h) : null);
  }, [picture]);
  useEffect(() => { if (player.current) Object.assign(player.current.state, { live, kind: low, percent: low ? 20 : 80 }); }, [live, low, cur]);

  /** Compiles the draft and shows what came of it under the tabs. False when it does not run. */
  const build = (d = cur): boolean => {
    if (!d || !player.current) return false;
    const r = player.current.load(d.manifest, d.glsl);
    setResult({ ok: r.ok, errors: r.errors, text: r.ok ? 'It runs.' : r.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n') });
    player.current.ready().catch(e => setResult(x => ({ ...x, ok: false, text: e.message })));
    return r.ok;
  };
  const tryDetail = (level: number | null) => { setDetail(level); if (player.current) player.current.state.detail = level; };
  /** A draft was opened: start its preview from its own defaults. */
  const open = (d: WorkDraft | null) => {
    if (player.current) for (const k of Object.keys(player.current.values)) delete player.current.values[k];
    clearTimeout(timer.current); tryDetail(null); setOpened(n => n + 1);
    if (d) build(d); else player.current?.clear();
  };
  /** Before Publish, Submit or Approve: compiled at the effect's own detail level, or an error to show. */
  const mustRun = () => { clearTimeout(timer.current); tryDetail(null); if (!build()) throw new Error('Fix the shader first. The problem is shown under the code.'); };
  const levels = cur ? readControls(cur.glsl).detail as { levels: string[]; default: number } | null : null;

  /** The phone, and under it the preview's settings while the draft is being edited. [extra] goes under the phone otherwise. */
  const stage = (editing: boolean, extra?: ReactNode) => <>
    <div className="screen">
      <canvas ref={other} width={360} height={780} hidden={!!live} />
      <div ref={host} className="layer" />
      {!!live && cur && <Face dim={cur.manifest.dimCenter} low={low === 1} />}
      {!cur && <div className="empty-screen soft small">Pick an effect to see it here.</div>}
    </div>
    {noWebGL && <p className="bad small">The preview needs WebGL2, which this browser does not have.</p>}
    {!editing && extra}
    {cur && editing && <div className="controls">
      <Choice label="Alarm" options={[[0, 'Charged'], [1, 'Low battery']]} value={low} onPick={setLow} />
      <Choice label="Where it plays" options={[[1, 'Alarm screen'], [0, 'Over other apps']]} value={live} onPick={setLive} />
      {levels && <Choice label="Detail" options={levels.levels.map((l, i) => [i, l] as [number, string])} value={detail ?? levels.default} onPick={v => { tryDetail(v); build(); }} />}
      <label className="button small">Background picture<input type="file" accept="image/*" className="hidden" onChange={async e => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try { setPicture(await createImageBitmap(f)); setPictureFailed(false); } catch { setPictureFailed(true); }
      }} /></label>
      {picture && <button type="button" className="quiet small" onClick={() => setPicture(null)}>Remove picture</button>}
      <button type="button" onClick={() => { if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); } }}>{playing ? 'Pause' : 'Play'}</button>
      {pictureFailed && <p className="bad small">That picture could not be opened. Try a JPEG or PNG.</p>}
      {result.ok && fps > 0 && <p className={'small speed ' + (fps < 45 ? 'bad' : 'soft')}>{fps} frames a second on this computer.{fps < 45 ? ' Phones are slower, so try a lower detail or fewer loops.' : ''}</p>}
    </div>}
  </>;

  /**
   * The tabs for [d]. [history] is the address of its earlier saves, [changed] redraws the page after an edit, and
   * [said] tells the page what happened when an earlier save was opened. [lockName] keeps the name as it is.
   * [saved] is the code as last saved (null for a draft never saved), so the Controls tab can mark new defaults.
   */
  const panel = (d: WorkDraft, { history, changed, said, saved, note }: { history: string; changed: () => void; said: (text: string) => void; lockName?: boolean; saved?: string | null; note?: ReactNode }) => <>
    <CategoryField key={'cat:' + d.id + ':' + opened} draft={d} onChange={changed} />
    {note}
    <Chips label="What to edit" value={String(part)} onPick={v => setPart(Number(v))} options={[{ value: String(CODE), text: 'Code' }, { value: String(PARAMS), text: 'Controls' }, { value: String(HISTORY), text: 'History' }]} />
    <pre className={'code out' + (result.ok ? ' soft' : ' bad')} aria-live="polite">{result.text}</pre>
    {part === CODE && <CodeEditor key={d.id + ':' + opened} value={d.glsl} errors={result.errors} helpers={helpers} words={readControls(d.glsl).params.map(p => 'p_' + p.name)}
      onChange={text => { d.glsl = text; clearTimeout(timer.current); timer.current = setTimeout(() => build(), 350); changed(); }} />}
    {part === PARAMS && <div className="panel controls-panel"><Params key={d.id + ':' + opened} draft={d} player={player.current} saved={saved ?? null}
      onChange={() => { build(); changed(); }}
      onEdit={() => {
        // The value shows at once; the shader takes the new default a moment later, then the tried value can go.
        changed(); clearTimeout(timer.current);
        timer.current = setTimeout(() => { if (player.current) for (const p of readControls(d.glsl).params) delete player.current.values[p.name]; build(d); }, 350);
      }} />
      <Look key={'look:' + d.id + ':' + opened} draft={d} library={library} onChange={rebuild => { if (rebuild) build(); changed(); }} /></div>}
    {part === HISTORY && <div className="panel"><History key={d.id + ':' + d.revision} draft={d} base={history} onOpen={old => {
      d.manifest = { ...old.manifest, id: d.id, params: [] }; d.glsl = old.glsl;
      setOpened(n => n + 1); build(d); changed(); setPart(CODE);
      said(`Opened save ${old.revision}, from ${new Date(old.saved_at).toLocaleString()}. Save to keep it, or leave without saving to go back.`);
    }} /></div>}
  </>;

  return { player, build, open, mustRun, tryDetail, result, lostPreview, stage, panel };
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
function Params({ draft, player, saved, onChange, onEdit }: { draft: WorkDraft; player: Player | null; saved: string | null; onChange: () => void; onEdit: () => void }) {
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
      {saved !== null && changes > 0 && <p className="note small">{changes === 1 ? '1 control has' : `${changes} controls have`} a new default that is not saved yet.</p>}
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
            {own ? <div className="edit soft">p_{p.name}{changed && <span className="tag">not saved</span>}
              {changed && <button type="button" onClick={() => { delete values[p.name]; edit(setDefault(draft.glsl, p.name, was!)); }}>Back to the saved value</button>}
              <button type="button" onClick={() => { delete values[p.name]; edit(removeControl(draft.glsl, p.name)); }}>Remove</button></div>
              : <div className="edit soft">Set by people in the app. Here it only tries values out.</div>}
          </div>
        );
      })}
      <p className="small soft">Declared at the top of the code, like <code>uniform float p_size; // @range(0.5, 2.0) @default(1.0)</code>. A value you set here becomes the control's default in the code, which Save keeps and the apps start from.</p>
      <button type="button" onClick={add}>Add a control</button>
    </>
  );
}

interface Saved { revision: number; saved_at: string; manifest: Manifest; glsl: string }

/** Earlier saves of the draft, newest first. Opening one puts it in the editor; saving keeps it. */
function History({ draft, base, onOpen }: { draft: WorkDraft; base: string; onOpen: (old: Saved) => void }) {
  const ask = useAsk();
  const list = useQuery({
    queryKey: ['history', base, draft.revision], enabled: !!draft.revision, gcTime: 0,
    queryFn: () => api<{ revision: number; saved_at: string; by_admin?: boolean }[]>('GET', `${base}/history`),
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
            try { onOpen(await api<Saved>('GET', `${base}/history/${h.revision}`)); } catch (e) { ask((e as Error).message); }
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
