import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { matches } from '../../components/Browse';
import { useAsk } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import { useWorkbench } from '../../components/Workbench';
import { api, type ApiError, type Library } from '../../lib/api';
import { useLibrary } from '../../lib/queries';
import { hasPlayed, usePlayed } from '../../lib/stopped';
import { pictureOf } from '../../lib/thumbs';
import { useWide } from '../../lib/useWide';
import { day, nextAfter, personOf, thumbOf, useAdminDrafts, useAnew, usePublished, type AdminDraft } from './data';
import { DraftEditor } from './Editor';
import { AdminFrame, Item, ListState, Message, Row, Search, useBack, useHeld, useSay } from './parts';

const HERE = '/admin/library/drafts';
/** Two people can have an effect with the same id. */
const keyOf = (d: AdminDraft) => `${d.github_id}/${d.id}`;

export function Drafts({ myId, q, open, edit }: { myId: string; q: string; open: string; edit: boolean }) {
  const query = useAdminDrafts(), live = usePublished().data, library = useLibrary(), wide = useWide(), say = useSay(), anew = useAnew(), navigate = useNavigate(), back = useBack(HERE);
  const [words, setWords] = useState(q);
  usePlayed();
  const all = query.data ?? [], shown = all.filter(d => matches(words, d.manifest.title, d.username, d.id, d.guest && 'guest'));
  const { held, hold } = useHeld<AdminDraft>();
  const cur = held ?? (open ? all.find(d => keyOf(d) === open) : wide ? shown[0] : undefined);
  if (edit) { const [person, id] = open.split('/'); return <DraftEditor person={person} id={id} query={query} />; }

  const done = async (d: AdminDraft, text: string) => {
    hold(d);
    const left = (await query.refetch()).data ?? [], next = nextAfter(shown.map(keyOf), keyOf(d), left.map(keyOf).filter(k => k !== keyOf(d)));
    anew();
    say({ text });
    if (!wide) back(); else navigate(next ? `${HERE}/${next}` : HERE, { replace: true });
  };
  return (
    <AdminFrame open={open} list={<>
      <Search label="Search drafts" count={all.length} value={words} onChange={setWords} />
      <ListState query={query} what="The saved drafts">{shown.length ? null : all.length ? 'Nothing matches.' : 'There are no saved drafts.'}</ListState>
      <ul className="picks">{shown.map(d => <Row key={keyOf(d)} to={`${HERE}/${keyOf(d)}`} title={d.manifest.title || d.id} tint={d.manifest.glow} current={d === cur}
        sub={`${personOf(d.username, d.github_id)}, ${day(d.updated_at)}${d.published ? `. Changed since version ${d.published}` : ''}`} img={d.published ? thumbOf(live, d.id) : undefined}
        drawn={d.glsl} draw={library.data && hasPlayed(d.glsl) ? () => pictureOf(library.data!, { ...d.manifest, id: d.id }, d.glsl) : undefined} />)}</ul>
    </>}>
      {cur ? (library.data ? <Saved key={keyOf(cur)} d={cur} mine={cur.github_id === myId} library={library.data} picture={cur.published ? thumbOf(live, cur.id) : undefined} done={done} again={() => query.refetch()} />
          : <Item title={cur.manifest.title} back={HERE}><ListState query={library} what="The preview" /></Item>)
        : open ? <Item title={query.isSuccess ? 'This draft is no longer here' : 'Drafts'} back={HERE}><ListState query={query} what="The saved drafts">It was submitted, published or deleted.</ListState></Item>
        : <section className="side"><Message /></section>}
    </AdminFrame>
  );
}

function Saved({ d, mine, library, picture, done, again }: { d: AdminDraft; mine: boolean; library: Library; picture?: string; done: (d: AdminDraft, text: string) => Promise<void>; again: () => Promise<unknown> }) {
  const ask = useAsk(), navigate = useNavigate(), wide = useWide();
  const text = JSON.stringify(d.manifest) + d.glsl, title = d.manifest.title || d.id, name = personOf(d.username, d.github_id), at = `/api/admin/drafts/${d.github_id}/${d.id}`;
  const cur = useMemo(() => ({ id: d.id, manifest: d.manifest, glsl: d.glsl, revision: null }), [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const bench = useWorkbench(library, cur, { wait: true, bare: true });
  const [doing, setDoing] = useState(''), [problem, setProblem] = useState('');
  const run = async (what: string, job: () => Promise<unknown>, text: string) => {
    if (doing) return;
    setDoing(what); setProblem('');
    try { await job(); await done(d, text); } catch (e) {
      // The author saved meanwhile: show what they have now, and let the admin look again.
      if ((e as ApiError).status === 409 || (e as ApiError).status === 404) await again();
      setProblem((e as Error).message);
    }
    setDoing('');
  };
  const picked = async () => { bench.mustRun(); return bench.player.current!.picture(); };
  const send = async () => {
    if (await ask(`Send ${title} to review?`, <>
      <p>It moves to Review as {name}'s submission, where you can approve or reject it. They see it as waiting for review.</p>
      <p className="soft small">It works even if they never accepted the terms. Those are what let an effect be shown here and offered in the app, so check before you approve one from someone who hasn't.</p>
    </>, ['yes', 'Send to review', true])) run('send', () => api('POST', at + '/submit', { revision: d.revision }), `${title} is waiting for review, as ${name}'s submission.`);
  };
  const publish = async () => {
    if (await ask(`Publish ${title}?`, mine ? <p>It goes public under your name, on this site and in the app.</p> : <>
      <p>It goes public under {name}'s name, on this site and in the app, without them submitting it. They cannot take it down themselves; you can unpublish it later.</p>
      <p className="soft small">This works only if they accepted the terms when they submitted an effect before.</p>
    </>, ['yes', 'Publish', true])) run('publish', async () => (mine ? api('POST', '/api/admin/publish', { id: d.id, picture: await picked() })
      : api('POST', at + '/publish', { picture: await picked(), revision: d.revision })), mine ? `${title} is published.` : `${title} is published, with ${name}'s name on it.`);
  };
  // The admin's own effects save by themselves in Build.
  const edit = () => (mine ? navigate('/studio/' + d.id) : navigate(`/admin/library/drafts/${keyOf(d)}/edit`, { state: { fromItem: true } }));
  const off = !bench.result.ok || !!doing, word = mine ? 'Edit' : 'Edit the code';
  const publishing = <button key="publish" type="button" className={mine ? 'main big' : 'big'} disabled={off} aria-busy={doing === 'publish' || undefined} onClick={publish}>Publish</button>;
  return (
    <Item title={title} lead={<>by {mine ? 'you' : name}{d.guest ? ', a guest' : ''}{d.published ? `. Version ${d.published} is published, and this changed since` : ''}</>} back={HERE} stage={bench.stage(true, null, picture)}
      more={wide ? [] : [{ label: word, run: edit }]}
      actions={<>
        {wide && <button type="button" className="big" onClick={edit}>{word}</button>}
        {(d.guest || mine) && publishing}
        {!mine && <button type="button" className="main big" disabled={off} aria-busy={doing === 'send' || undefined} onClick={send}>Send to review</button>}
      </>}>
      <p className="checks small" role="status">{bench.result.ok ? <span className="good"><Icon name="admin" size={16} />It runs</span>
        : bench.held === 'wait' ? <span className="soft">Press Play to try it. It may be half-written.</span> : <span className="bad">{bench.result.text}</span>}</p>
      {problem && <p className="small bad" role="alert">{problem}</p>}
      {!mine && <p className="soft small">Send to review puts it in Review, as if they pressed Submit.{d.guest ? ' Publish works only if they accepted the terms before.' : ''}</p>}
    </Item>
  );
}
