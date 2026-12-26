import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, type Listed, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { light } from '../lib/glow';
import { createPlayer } from '../lib/player.js';
import { useLibrary } from '../lib/queries';
import { Choice, Face } from './bits';

/**
 * Plays one effect on a phone screen. Until it runs, and wherever it cannot, the effect's picture shows instead,
 * so there is never an empty box.
 */
export function EffectScreen({ effect, onTitle }: { effect: Listed; onTitle?: (manifest: Manifest) => void }) {
  const library = useLibrary(), client = useQueryClient();
  const host = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState(0);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState('');
  const [dim, setDim] = useState(false);
  const loop = useRef<Loop | null>(null);
  const player = useRef<ReturnType<typeof createPlayer>>(null);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!library.data) return;
    let ended = false;
    setRunning(false); setNote('');
    // A new canvas each time: a canvas keeps the graphics context it was first given, even after it is lost.
    const canvas = document.createElement('canvas');
    canvas.hidden = true;
    host.current!.append(canvas);
    const still = (text: string) => { if (!ended) { canvas.hidden = true; setRunning(false); setNote(text); } };
    (async () => {
      try {
        const source = effect.built_in
          ? library.data.builtIn.find(b => b.manifest.id === effect.id)
          : await client.fetchQuery({ queryKey: ['source', effect.id, effect.version], queryFn: () => api<{ manifest: Manifest; glsl: string }>('GET', `/api/effects/${effect.id}/source`), staleTime: 60_000 });
        if (ended) return;
        if (!source) return still('This effect is no longer available.');
        light(source.manifest.glow); setDim(!!source.manifest.dimCenter); onTitle?.(source.manifest);
        const made = createPlayer(canvas, library.data);
        if (!made || !made.load(source.manifest, source.glsl).ok) { made?.destroy(); return still('This browser can only show a picture of it.'); }
        player.current = made;
        loop.current = animate(made, canvas);
        canvas.hidden = false;
        loop.current.onlost = () => still('It was too heavy for this device and stopped.');
        setPlaying(loop.current.playing);
        setRunning(true);
      } catch (e) { still((e as Error).message); }
    })();
    return () => { ended = true; loop.current?.stop(); player.current?.destroy(); loop.current = null; player.current = null; canvas.remove(); };
    // onTitle is left out on purpose: a new function each time must not restart the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effect.id, effect.version, effect.built_in, library.data]);

  useEffect(() => { if (player.current) Object.assign(player.current.state, { kind, percent: kind ? 20 : 80 }); }, [kind, running]);

  return (
    <>
      <div className="screen">
        <img src={effect.thumb} alt="" />
        <div ref={host} className="layer" />
        <Face dim={dim} low={kind === 1} />
        {library.isPending && !running && <span className="screen-wait" aria-hidden="true" />}
      </div>
      <div className="row screen-controls">
        {running && <Choice label="Alarm" options={[[0, 'Charged'], [1, 'Low battery']]} value={kind} onPick={setKind} />}
        {running && <button type="button" onClick={() => { if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); } }}>{playing ? 'Pause' : 'Play'}</button>}
      </div>
      {note && <p className="soft small" aria-live="polite">{note}</p>}
    </>
  );
}
