import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { migrateEffect } from '../../shared/params.mjs';
import { Blocked } from '../components/Account';
import { Card, Frame } from '../components/Browse';
import { Failed, Loading } from '../components/bits';
import { Modal, useAsk } from '../components/Dialog';
import { EffectScreen } from '../components/EffectScreen';
import { IconButton } from '../components/Icon';
import { api, type BuiltIn, type Library, type Listed } from '../lib/api';
import { createDraft, usePictures } from '../lib/drafts';
import { mineQuery, signInHref, useLibrary, useMe } from '../lib/queries';
import { useGuest } from '../lib/useGuest';
import { useSwipe } from '../lib/useSwipe';
import { useWide } from '../lib/useWide';

/** Picking what a new effect starts from, and then its name. A remix opens here with ?from=<id>, straight at the name. */
export default function Start() {
  const me = useMe(), library = useLibrary();
  useEffect(() => { document.title = 'New effect - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  if (me.isPending || library.isPending) return <main><Loading /></main>;
  if (!library.data) return <main><Failed error={library.error} retry={() => library.refetch()}>The starting effects could not be loaded.</Failed></main>;
  if (me.data?.blocked) return <Blocked />;
  return <Picker library={library.data} />;
}

function Picker({ library }: { library: Library }) {
  const me = useMe().data, client = useQueryClient(), ask = useAsk(), guest = useGuest(), wide = useWide();
  const navigate = useNavigate(), location = useLocation(), [params, setParams] = useSearchParams();
  const from = params.get('from'), pictures = usePictures(library);
  const starts = useMemo<Listed[]>(() => library.builtIn.map(({ manifest: m }) => ({
    id: m.id, title: m.title, category: m.category, categories: [m.category], version: m.version ?? 1, thumb: pictures[m.id],
    author: null, guest: false, published_at: null, likes: 0, built_in: true, in_app: true,
  })), [library, pictures]);
  const [at, setAt] = useState(() => Math.max(0, starts.findIndex(e => e.id === from)));
  const chosen = starts[at], move = (by: number) => setAt(n => Math.max(0, Math.min(starts.length - 1, n + by)));
  const swipe = useSwipe(move);

  // Your own published effect is not in the list, so its code is asked for.
  const inApp = library.builtIn.find(e => e.manifest.id === from);
  const own = useQuery({
    queryKey: ['remix', from, me?.githubId], enabled: !!from && !inApp && !!me, retry: false, gcTime: 0,
    queryFn: async (): Promise<BuiltIn> => {
      if (!/^[a-z][a-z0-9]*$/.test(from!) || !(await client.fetchQuery(mineQuery(me!.githubId))).includes(from!)) throw new Error('You can remix the app’s own effects and your own.');
      const source = await api<BuiltIn>('GET', `/api/effects/${from}/source`), moved = migrateEffect(source.manifest, source.glsl);
      return { manifest: moved.manifest, glsl: moved.glsl };
    },
  });

  // What is being named: a copy of an effect, or an empty one.
  const [naming, setNaming] = useState<{ base?: BuiltIn } | null>(null);
  const forget = () => { if (from) setParams({}, { replace: true, state: location.state }); };
  async function start(base?: BuiltIn, id = base?.manifest.id) {
    if (!me) {
      const how = await ask('How do you want to keep it?', <p>As a guest, your effects stay in this browser. With GitHub, you have them anywhere.</p>, ['github', 'Sign in with GitHub'], ['guest', 'Continue as guest', true]);
      if (how === 'github') { window.location.href = signInHref(id ? '/start?from=' + id : '/start'); return; }
      if (how !== 'guest' || !(await guest())) { forget(); return; }
      if (id && !base) return;   // now that there is someone, the effect is asked for, and its name after it
    }
    setNaming({ base });
  }
  // A remix goes straight to the name, once.
  const asked = useRef(false);
  useEffect(() => {
    if (!from || asked.current) return;
    if (inApp || !me) { asked.current = true; start(inApp, from); }
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (own.data) setNaming({ base: own.data }); }, [own.data]);
  useEffect(() => { if (own.error) ask('This effect cannot be remixed', <p>{own.error.message}</p>).then(forget); }, [own.error]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = () => { if (location.state?.fromList) navigate(-1); else navigate('/studio', { replace: true }); };
  const base = () => library.builtIn.find(e => e.manifest.id === chosen.id);
  const name = naming && <Naming library={library} base={naming.base} onCancel={() => { setNaming(null); forget(); }}
    onMade={id => { client.removeQueries({ queryKey: ['drafts'] }); navigate('/studio/' + id, { replace: true, state: location.state }); }} />;

  if (!wide) return (
    <main className="start editing">
      <h1 className="hidden">Pick a start</h1>
      <IconButton icon="close" label="Close" onClick={leave} />
      <div className="reel" {...swipe}>
        {[at - 1, at + 1].map((n, side) => <span key={side} className={'peek ' + (side ? 'after' : 'before')}>{starts[n] && <img src={starts[n].thumb} alt="" draggable={false} />}</span>)}
        <EffectScreen effect={chosen} idle={!!naming} />
      </div>
      <div className="between">
        <IconButton icon="back" label="Previous effect" className="quiet" disabled={!at} onClick={() => move(-1)} />
        <h2 aria-live="polite">{chosen.title}</h2>
        <IconButton icon="next" label="Next effect" className="quiet" disabled={at === starts.length - 1} onClick={() => move(1)} />
      </div>
      <button type="button" className="main big" onClick={() => start(base())}>Start with this</button>
      <button type="button" className="quiet" onClick={() => start()}>Start empty</button>
      {name}
    </main>
  );
  return (
    <Frame className="building start-wide" stageLabel="Playing now" stage={<EffectScreen effect={chosen} idle={!!naming} />} head={<>
      <IconButton icon="close" label="Close" onClick={leave} />
      <h1>Pick a start</h1>
      <div className="row actions">
        <button type="button" className="quiet" onClick={() => start()}>Start empty</button>
        <button type="button" className="main" onClick={() => start(base())}>Start with {chosen.title}</button>
      </div></>}>
      <ul className="grid">{starts.map((e, n) => <li key={e.id}><Card img={e.thumb} title={e.title} current={n === at} onClick={() => setAt(n)} /></li>)}</ul>
      {name}
    </Frame>
  );
}

/** Asks for the name and saves the new effect. A name that is taken, or a full account, is said here, with the name still in the field. */
function Naming({ library, base, onCancel, onMade }: { library: Library; base?: BuiltIn; onCancel: () => void; onMade: (id: string) => void }) {
  const [title, setTitle] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setProblem('');
    try { onMade(await createDraft(library, title, base)); } catch (x) { setProblem((x as Error).message); setBusy(false); }
  };
  return (
    <Modal className="small-dialog sheet" label="Name your effect" onClose={onCancel}>{close => (
      <form onSubmit={go}>
        <h2>Name your effect</h2>
        <label className="field"><span className="hidden">Name</span><input autoFocus maxLength={40} placeholder="Northern lights" value={title} aria-invalid={!!problem} aria-describedby="name-problem" onChange={e => { setTitle(e.target.value); setProblem(''); }} /></label>
        <p id="name-problem" className="bad small" role="alert" hidden={!problem}>{problem}</p>
        <p className="soft small">{base ? `You get your own copy of ${base.manifest.title}. ` : 'It starts as a simple glow. '}It is saved as you work.</p>
        <div className="row end"><button type="button" className="quiet" onClick={() => close()}>Cancel</button>
          <button type="submit" className="main" aria-busy={busy || undefined}>Start</button></div>
      </form>)}
    </Modal>
  );
}
