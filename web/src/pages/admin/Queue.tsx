import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { matches } from '../../components/Browse';
import { useAsk } from '../../components/Dialog';
import { EffectScreen } from '../../components/EffectScreen';
import { Icon } from '../../components/Icon';
import { useWorkbench } from '../../components/Workbench';
import { api, type ApiError, type Library } from '../../lib/api';
import { createPlayer } from '../../lib/player.js';
import { useLibrary } from '../../lib/queries';
import { hasPlayed, usePlayed } from '../../lib/stopped';
import { pictureOf } from '../../lib/thumbs';
import { useWide } from '../../lib/useWide';
import { readControls } from '../../../shared/params.mjs';
import { heavyCode } from '../../../shared/rules.mjs';
import { Changes } from './Changes';
import { day, nextAfter, personOf, thumbOf, useAnew, usePublished, useReports, useWaiting, type Published, type Report, type Submission } from './data';
import { SubmissionEditor } from './Editor';
import { AdminFrame, Item, ListState, Message, Row, Search, TextDialog, useHeld, useSay, type MoreItem } from './parts';

type Entry = { key: string } & ({ s: Submission; r?: undefined } | { r: Report; s?: undefined });
/** Does it, then opens the next one. Answers with what is wrong when this one stays open, or with nothing. */
type Finish = (key: string, done: string, job: () => Promise<unknown>) => Promise<string>;

/** Waiting effects, oldest first, then reports. [open] is the one in the address, such as "review/12". */
export function Queue({ myId, q, open = '', edit = false }: { myId: string; q: string; open?: string; edit?: boolean }) {
  const waiting = useWaiting(), reports = useReports(), live = usePublished().data, library = useLibrary();
  const wide = useWide(), navigate = useNavigate(), location = useLocation(), say = useSay(), ask = useAsk(), anew = useAnew();
  const [words, setWords] = useState(q);
  usePlayed();
  // What was typed as a note, kept when the dialog was closed by accident.
  const notes = useRef(new Map<string, string>());
  const here = useRef(location);
  here.current = location;

  const entries = (w = waiting.data, r = reports.data): Entry[] => [...(w ?? []).map(s => ({ key: 'review/' + s.number, s })), ...(r ?? []).map(x => ({ key: 'reports/' + x.number, r: x }))];
  const all = entries();
  const shown = all.filter(({ s, r }) => (s ? matches(words, s.manifest.title, s.username, s.id, s.guest && 'guest') : matches(words, r.title, r.id, r.author, r.reporter, r.reason, 'reported')));
  // Without one in the address, the first is open beside the list. It stays open when something new comes in before it.
  const first = useRef('');
  const { held, hold } = useHeld<Entry>();
  if (!held && !all.some(e => e.key === first.current)) first.current = all[0]?.key ?? '';
  const key = held?.key ?? (open || (wide ? first.current : '')), current = held ?? all.find(e => e.key === key);

  const finish: Finish = async (key, done, job) => {
    let message = { text: done, bad: false };
    const from = here.current.pathname, order = all.map(e => e.key);
    hold(all.find(e => e.key === key));
    try { await job(); } catch (e) {
      const { code, status, message: why } = e as ApiError;
      if (code === 'gone') message = { text: why, bad: true };
      else if (status === 0 || status >= 500) {
        // The answer got lost: whether it was done shows in the list.
        const again = await (key.startsWith('review/') ? waiting : reports).refetch();
        if (again.isError || (again.data as { number: number }[]).some(x => key.endsWith('/' + x.number))) { hold(); return why; }
        message = { text: 'It is no longer waiting.', bad: false };
      } else {
        hold();
        if (code === 'changed') await waiting.refetch();
        return why;
      }
    }
    const [w, r] = await Promise.all([waiting.refetch(), reports.refetch()]);
    anew();
    say(message);
    // Someone who left meanwhile is not brought back.
    if (here.current.pathname === from) {
      const next = nextAfter(order, key, entries(w.data, r.data).map(e => e.key).filter(k => k !== key));
      navigate(next ? '/admin/' + next : '/admin', { replace: true, state: { fromList: here.current.state?.fromList, decided: true } });
    }
    return '';
  };
  const block = async (key: string, githubId: string, name: string): Promise<string> =>
    (await ask(`Block ${name}?`, <p>They can no longer make or submit effects, and what they have waiting is withdrawn. What is published stays until you unpublish it.</p>, ['yes', 'Block', true]))
      ? finish(key, `${name} is blocked.`, () => api('POST', `/api/admin/people/${githubId}/block`, { blocked: true })) : '';

  if (edit) return <SubmissionEditor number={open.slice('review/'.length)} query={waiting} />;

  const nothing = waiting.isSuccess && reports.isSuccess && !all.length;
  const list = <>
    <Search label="Search what is waiting" count={all.length} value={words} onChange={setWords} />
    {waiting.isPending || waiting.isError ? <ListState query={waiting} what="The waiting effects" /> : null}
    <ul className="picks">{shown.map(({ key, s, r }) => (s
      ? <Row key={key} to={'/admin/' + key} current={key === current?.key} title={s.manifest.title} tint={s.manifest.glow} sub={s.published_source === null ? 'New' : 'Update'} img={thumbOf(live, s.id)}
          drawn={s.glsl} draw={library.data && hasPlayed(s.glsl) ? () => pictureOf(library.data!, { ...s.manifest, id: s.id }, s.glsl) : undefined} />
      : <Row key={key} to={'/admin/' + key} current={key === current?.key} title={r.title || r.id} sub={'Reported: ' + r.reason} img={thumbOf(live, r.id)} />))}</ul>
    {all.length > 0 && !shown.length && <p className="soft nothing">Nothing matches.</p>}
    {!waiting.isPending && (reports.isPending || reports.isError) ? <ListState query={reports} what="The reports" /> : null}
    {nothing && !wide && <p className="soft nothing">Nothing is waiting</p>}
  </>;

  const mine = open.startsWith('reports') ? reports : waiting;
  return (
    <AdminFrame open={open} list={list}>
      {current?.s ? (library.data ? <Waiting key={key} s={current.s} myId={myId} library={library.data} picture={thumbOf(live, current.s.id)} finish={finish} block={block} notes={notes.current} />
          : <Item title={current.s.manifest.title} back="/admin"><ListState query={library} what="The preview" /></Item>)
        : current?.r ? <Reported key={key} r={current.r} myId={myId} live={live} finish={finish} block={block} />
        : open && mine.isSuccess ? <Item title="This one is no longer waiting" back="/admin"><p className="soft">It was withdrawn or already handled.</p><p><Link className="button" to="/admin" replace>Go to Review</Link></p></Item>
        : open ? <Item title="Review" back="/admin"><ListState query={mine} what="This one" /></Item>
        : <section className="side"><Message />{nothing && <h2>Nothing is waiting</h2>}</section>}
    </AdminFrame>
  );
}

function Waiting({ s, myId, library, picture, finish, block, notes }: {
  s: Submission; myId: string; library: Library; picture?: string; finish: Finish; block: (key: string, githubId: string, name: string) => Promise<string>; notes: Map<string, string>;
}) {
  const navigate = useNavigate(), key = 'review/' + s.number, name = personOf(s.username, s.github_id), title = s.manifest.title;
  // The same effect for as long as its text is the same, so a list that is read again does not start it over.
  const text = JSON.stringify(s.manifest) + s.glsl;
  const cur = useMemo(() => ({ id: s.id, manifest: s.manifest, glsl: s.glsl, revision: null }), [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const bench = useWorkbench(library, cur, { wait: true, bare: true });
  const [doing, setDoing] = useState(''), [problem, setProblem] = useState(''), [asking, setAsking] = useState(false), [speed, setSpeed] = useState<Speed | null>(null);
  useEffect(() => { setSpeed(null); }, [cur]);
  const heavy = useMemo(() => heavyCode(s.glsl), [s.glsl]);
  const run = async (what: string, job: () => Promise<string>) => { if (doing) return; setDoing(what); setProblem(''); setProblem(await job()); setDoing(''); };
  const approve = () => run('approve', () => finish(key, `${title} is published.`, async () => {
    bench.mustRun();
    await api('POST', `/api/admin/submissions/${s.number}/approve`, { picture: await bench.player.current!.picture(), seen: { manifest: cur.manifest, glsl: cur.glsl } });
  }));
  const time = () => run('time', async () => { setSpeed({ text: 'Timing it\u2026', slow: false }); await new Promise(r => setTimeout(r, 50)); setSpeed(await timeIt(library, s)); return ''; });
  const more: MoreItem[] = [
    { label: 'Time it', run: time, off: !bench.result.ok || !!doing },
    { label: 'Edit the code', run: () => navigate(`/admin/${key}/edit`, { state: { fromItem: true } }) },
    ...(s.github_id !== myId ? [{ label: 'Block this person', bad: true, run: () => run('block', () => block(key, s.github_id, name)) }] : []),
  ];
  const update = s.published_source !== null;
  return (
    <Item title={title} back="/admin" more={more} stage={bench.stage(true, null, picture)}
      lead={<>{update ? 'Update' : 'New'}, in {s.manifest.category}, by {name}{s.edited ? ', with your changes' : ''}</>}
      actions={<>
        <button type="button" className="big" disabled={!!doing} onClick={() => setAsking(true)}>Reject</button>
        <button type="button" className="main big" disabled={!bench.result.ok || !!doing} aria-busy={doing === 'approve' || undefined} onClick={approve}>Approve</button>
      </>}>
      {s.published_title && s.published_title !== title && <p className="note small">Renames {s.published_title} to {title}.</p>}
      <p className="checks small" role="status">
        {bench.result.ok ? <span className="good"><Icon name="admin" size={16} />It runs</span>
          : bench.held === 'now' ? <span className="bad">It was too heavy and the graphics stopped. Better not to approve it.</span>
          : bench.held === 'before' ? <span className="bad">It stopped the preview last time. Better not to approve it.</span>
          : bench.held === 'wait' ? <span className="soft">Read the code first, then press Play. A bad effect can freeze this page.</span>
          : <span className="bad">{bench.result.text && 'It does not run. ' + bench.result.text}</span>}
        {!heavy.length && <span className="good"><Icon name="admin" size={16} />Light enough for phones</span>}
      </p>
      {heavy.length > 0 && <p className="small bad">Too heavy for the rules people submit under. {heavy.map(h => `Line ${h.line}: ${h.text}.`).join(' ')}</p>}
      {bench.slow && <p className="small bad">Only {bench.fps} frames a second here.</p>}
      {speed && <p className={'small ' + (speed.slow ? 'bad' : 'soft')} role="status">{speed.text}</p>}
      {problem && <p className="small bad" role="alert">{problem}</p>}
      <Changes key={text} now={s.glsl} before={s.published_source} />
      {asking && <TextDialog title="What should they change?" label="Your note" hint="They see this note on their effect." action="Reject" long max={1000} missing="Write a short note, so they know what to change."
        initial={notes.get(key) ?? ''} onText={t => notes.set(key, t)} onClose={() => setAsking(false)}
        save={note => finish(key, `${title} was rejected.`, () => api('POST', `/api/admin/submissions/${s.number}/reject`, { note }))} />}
    </Item>
  );
}

function Reported({ r, myId, live, finish, block }: { r: Report; myId: string; live?: Published[]; finish: Finish; block: (key: string, githubId: string, name: string) => Promise<string> }) {
  const ask = useAsk(), key = 'reports/' + r.number, title = r.title || r.id, entry = r.title ? live?.find(e => e.id === r.id) : undefined;
  const [doing, setDoing] = useState(''), [problem, setProblem] = useState('');
  const run = async (what: string, job: () => Promise<string>) => { if (doing) return; setDoing(what); setProblem(''); setProblem(await job()); setDoing(''); };
  const effect = useMemo(() => entry && { id: entry.id, version: entry.version, built_in: false, thumb: '/' + entry.entry.thumb }, [entry]);
  const unpublish = async () => {
    if (await ask(`Unpublish ${title}?`, <p>It disappears from this site and from the list in the app. Phones that installed it keep it. Every report of it is closed.</p>, ['yes', 'Unpublish', true]))
      run('unpublish', () => finish(key, `${title} is unpublished.`, () => api('POST', '/api/admin/unpublish', { id: r.id })));
  };
  return (
    <Item title={title} back="/admin" stage={effect && <EffectScreen effect={effect} wait />}
      lead={r.title ? <>Published{r.author ? `, by ${r.author}` : ''}</> : 'No longer published'}
      more={r.author_id && r.author_id !== myId ? [{ label: `Block ${personOf(r.author, r.author_id)}`, bad: true, run: () => run('block', () => block(key, r.author_id!, personOf(r.author, r.author_id))) }] : []}
      actions={<>
        {r.title && <button type="button" className="big" disabled={!!doing} aria-busy={doing === 'unpublish' || undefined} onClick={unpublish}>Unpublish</button>}
        <button type="button" className="main big" disabled={!!doing} aria-busy={doing === 'close' || undefined} onClick={() => run('close', () => finish(key, 'The report is closed.', () => api('POST', `/api/admin/reports/${r.number}/close`)))}>Close report</button>
      </>}>
      <p className="reason">{r.reason}</p>
      <p className="soft small">Reported by {r.reporter || 'someone'}, {day(r.created_at)}</p>
      {problem && <p className="small bad" role="alert">{problem}</p>}
    </Item>
  );
}

/** Above this many milliseconds a frame on the computer that reviews, an effect is likely to stutter on phones. */
const SLOW_MS = 8;
interface Speed { text: string; slow: boolean }
/** Times each detail level at a phone's size, on a canvas of its own, so the preview keeps playing. */
async function timeIt(library: Library, s: Submission): Promise<Speed> {
  const made = createPlayer(document.createElement('canvas'), library);
  if (!made) return { text: 'This browser cannot time it.', slow: false };
  const detail = readControls(s.glsl).detail as { levels: string[] } | null;
  const levels: [number | null, string][] = detail ? detail.levels.map((n, i) => [i, n]) : [[null, '']];
  const parts: string[] = [];
  let slow = false;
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
  return { slow, text: `${parts.join(', ')} a frame at 1080 by 2400 here.${slow ? ` Over ${SLOW_MS} ms is heavy for a phone.` : ''}` };
}
