import { useReducer, useRef, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { Frame } from '../../components/Browse';
import { CopyCode, Failed, Loading } from '../../components/bits';
import { IconButton } from '../../components/Icon';
import { NameField, useWorkbench, type WorkDraft } from '../../components/Workbench';
import { api, type ApiError, type Library } from '../../lib/api';
import { standard } from '../../lib/drafts';
import { useLeaveGuard } from '../../lib/leave';
import { useLibrary } from '../../lib/queries';
import { useWide } from '../../lib/useWide';
import { migrateEffect } from '../../../shared/params.mjs';
import { personOf, type AdminDraft, type Submission } from './data';

/** The first [found] stays: the list may be read again, fail, or lose the effect while someone edits it. */
function useKept<T>(found: T | undefined) {
  const kept = useRef<T>(undefined);
  kept.current ??= found;
  return kept.current;
}

/** Editing an effect that waits for review. It stays waiting, with the new code. */
export function SubmissionEditor({ number, query }: { number: string; query: UseQueryResult<Submission[]> }) {
  const s = useKept(query.data?.find(x => String(x.number) === number));
  if (!s) return <NotYet query={query} />;
  return <AdminEditor title={s.manifest.title} by={personOf(s.username, s.github_id)} what="waiting for review" back={`/admin/review/${number}`} backLabel="Review"
    draft={{ id: s.id, manifest: s.manifest, glsl: s.glsl, revision: 1 }} history={`/api/admin/drafts/${s.github_id}/${s.id}`}
    onSave={async w => {
      await api('PUT', `/api/admin/submissions/${number}`, { manifest: w.manifest, glsl: w.glsl });
      w.revision = (w.revision ?? 1) + 1;
      await query.refetch();
      return 'Saved. It is still waiting for review, now with your code, and their draft has it too. Go back to approve it.';
    }} />;
}

/** Editing someone's saved draft. It stays theirs. */
export function DraftEditor({ person, id, query }: { person: string; id: string; query: UseQueryResult<AdminDraft[]> }) {
  const d = useKept(query.data?.find(x => x.github_id === person && x.id === id));
  if (!d) return <NotYet query={query} />;
  const at = `/api/admin/drafts/${person}/${id}`;
  return <AdminEditor title={d.manifest.title} by={personOf(d.username, person)} what="saved draft" back={`/admin/library/drafts/${person}/${id}`} backLabel="Drafts"
    draft={{ id, manifest: d.manifest, glsl: d.glsl, revision: d.revision }} history={at}
    onSave={async w => {
      w.revision = (await api<{ revision: number }>('PUT', at, { manifest: w.manifest, glsl: w.glsl, revision: w.revision })).revision;
      await query.refetch();
      return 'Saved in their draft. It stays theirs, and their version before it is in its history.';
    }} />;
}

function NotYet({ query }: { query: UseQueryResult<unknown> }) {
  const navigate = useNavigate();
  return <main>{query.isPending ? <Loading>Opening the editor…</Loading> : query.isError ? <Failed error={query.error} retry={() => query.refetch()}>The editor could not open.</Failed>
    : <div className="state"><h1>This effect is no longer here</h1><p className="soft">It was withdrawn, submitted, deleted or already handled.</p><p /><button type="button" className="main" onClick={() => navigate('/admin', { replace: true })}>Go to Review</button></div>}</main>;
}

interface EditorProps { title: string; by: string; what: string; draft: WorkDraft; history: string; back: string; backLabel: string; onSave: (draft: WorkDraft) => Promise<string> }
/**
 * The admin's editor for someone else's effect: the same preview, tabs and history as in Build, with a Save button. The
 * effect stays its author's: the name is kept, and the save is marked as the admin's.
 */
function AdminEditor(props: EditorProps) {
  const library = useLibrary();
  if (library.isPending) return <main><Loading>Opening the editor…</Loading></main>;
  if (library.isError) return <main><Failed error={library.error} retry={() => library.refetch()}>The editor could not open.</Failed></main>;
  return <Bench library={library.data} {...props} />;
}

function Bench({ library, title, by, what, draft, history, back, backLabel, onSave }: EditorProps & { library: Library }) {
  const navigate = useNavigate(), location = useLocation(), wide = useWide();
  // A copy, changed in place while editing, so leaving without saving leaves the list as it was.
  const [work] = useState<WorkDraft>(() => {
    const manifest = structuredClone(draft.manifest), moved = migrateEffect(manifest, draft.glsl);
    return { ...draft, manifest: moved.changed ? moved.manifest : manifest, glsl: standard(draft.id, moved.changed ? moved.glsl : draft.glsl) };
  });
  const text = () => JSON.stringify([work.manifest, work.glsl]);
  const saved = useRef(text()), [, render] = useReducer((n: number) => n + 1, 0);
  const [note, setNote] = useState<{ text: string; bad?: boolean; copy?: boolean }>({ text: '' }), [busy, setBusy] = useState(false);
  const dirty = text() !== saved.current;
  useLeaveGuard(() => text() !== saved.current, () => 'Your changes to the code are not saved yet.');
  const bench = useWorkbench(library, work, { sorting: true, wait: true });
  const save = async () => {
    setBusy(true);
    const sent = text();
    try { const done = await onSave(work); saved.current = sent; setNote({ text: done }); } catch (e) { setNote({ text: (e as Error).message, bad: true, copy: (e as ApiError).status === 409 }); }
    setBusy(false);
  };
  const leave = () => { if (location.state?.fromItem) navigate(-1); else navigate(back, { replace: true }); };
  return (
    <Frame stage={bench.stage(true)} stageLabel="Preview" keepStage className="studio building editing" head={<>
      <h1 className="hidden">{title}</h1>
      <IconButton icon="back" label={backLabel} className="quiet" onClick={leave} />
      <NameField draft={work} lockName onChange={render} />
      <span className="save-line soft small">by {by}{wide && `, ${what}`}{dirty ? ', not saved' : ''}</span>
      <div className="row actions"><button type="button" className="main" disabled={!dirty || busy} aria-busy={busy || undefined} onClick={save}>{busy ? 'Saving' : 'Save changes'}</button></div>
    </>}>
      {bench.panel(work, { history, changed: render, said: name => setNote({ text: `Opened ${name}. Save changes to keep it, or leave without saving to go back.` }), saved: JSON.parse(saved.current)[1],
        note: <><p className={'small message' + (note.bad ? ' bad' : '')} aria-live="polite">{note.text}</p>{note.copy && <p><CopyCode glsl={work.glsl} /></p>}</> })}
    </Frame>
  );
}
