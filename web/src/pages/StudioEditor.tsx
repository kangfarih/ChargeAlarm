import { useState } from 'react';
import { useAsk } from '../components/Dialog';
import { Modal } from '../components/Dialog';
import { Icon, IconButton } from '../components/Icon';
import { NameField } from '../components/Workbench';
import type { SaveState } from '../lib/autosave';
import { dropLeaveGuard } from '../lib/leave';
import { statusOf, type Draft } from '../lib/drafts';
import { useCategories } from '../lib/queries';
import { useWide } from '../lib/useWide';

/** The one main thing to do with an effect now. */
export interface Main { label: string; run: () => void; off?: boolean; busy?: boolean; quiet?: boolean }
export interface MoreActions { category?: (c: string) => void; keep?: () => void; history?: () => void; unpublish?: () => void; remove?: () => void }

/** The editor's own top bar: the way back, the name, how the saving goes, and what can be done. */
export function EditorHead({ draft, state, locked, main, more, onBack, onName }: {
  draft: Draft; state: SaveState; locked: boolean; main: Main; more: MoreActions; onBack: () => void; onName: () => void;
}) {
  return (
    <>
      <h1 className="hidden">{draft.manifest.title || draft.id}</h1>
      <IconButton icon="back" label="Your effects" className="quiet" onClick={onBack} />
      <NameField key={draft.id + locked} draft={draft} lockName={locked} onChange={onName} />
      <SaveLine draft={draft} state={state} />
      <div className="row actions">
        <More draft={draft} actions={more} />
        <button type="button" className={main.quiet ? '' : 'main'} disabled={main.off} aria-busy={main.busy || undefined} onClick={main.run}>{main.label}</button>
      </div>
    </>
  );
}

function SaveLine({ draft, state }: { draft: Draft; state: SaveState }) {
  const ask = useAsk(), [copied, setCopied] = useState(false);
  if (state.kind !== 'failed') {
    if (statusOf(draft) === 'app' && state.kind === 'saved') return <span className="save-line soft small">Comes with the app</span>;
    return <span className="save-line soft small">{state.kind === 'saved' ? <><Icon name="admin" size={14} />Saved</> : 'Saving'}</span>;
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(draft.glsl); setCopied(true); } catch {
      await ask('Copy your code', <label className="field">Your browser did not let the site copy it, so copy it from here.<textarea readOnly rows={8} defaultValue={draft.glsl} onFocus={e => e.target.select()} /></label>);
    }
  };
  return (
    <span className="save-line bad small" role="status">Not saved: {state.reason}
      {state.stuck === 'changed' && <span className="row">
        <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy my code'}</button>
        <button type="button" onClick={async () => {
          if (!copied && !(await ask('Reload this effect?', <p>What you typed since the last save is lost. Copy your code first to keep it.</p>, ['yes', 'Reload', true]))) return;
          dropLeaveGuard(); location.reload();
        }}>Reload</button></span>}
    </span>
  );
}

/** The rare things, behind three dots. */
export function More({ draft, actions }: { draft: Draft; actions: MoreActions }) {
  const [open, setOpen] = useState(false), categories = useCategories(), wide = useWide();
  const { category, keep, history, unpublish, remove } = actions, now = draft.manifest.category;
  if (!category && !keep && !history && !unpublish && !remove) return null;
  const run: Record<string, (() => void) | undefined> = { keep, history, unpublish, remove };
  return (
    <>
      <IconButton icon="more" label="More" className="quiet" onClick={() => setOpen(true)} />
      {open && <Modal light className="menu-panel" label="More" onClose={value => { setOpen(false); run[value]?.(); }}>{done => <>
        {category && <label className="item between">Category<select className="plain-select" value={now} onChange={e => category(e.target.value)}>
          {(categories.includes(now) ? categories : [...categories, now]).map(c => <option key={c}>{c}</option>)}</select></label>}
        {keep && <button type="button" className="item" onClick={() => done('keep')}>Save version</button>}
        {history && <button type="button" className="item" onClick={() => done('history')}>History</button>}
        {(unpublish || remove) && (category || keep) && <hr />}
        {unpublish && <button type="button" className="item" onClick={() => done('unpublish')}>Unpublish</button>}
        {remove && <button type="button" className="item bad" onClick={() => done('remove')}>Delete</button>}
        {!wide && <button type="button" className="quiet wide" onClick={() => done()}>Close</button>}
      </>}</Modal>}
    </>
  );
}
