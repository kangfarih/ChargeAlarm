import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, type Listed, type Manifest } from '../lib/api';
import { animate, type Loop } from '../lib/animate';
import { createPlayer } from '../lib/player.js';
import { useLibrary } from '../lib/queries';
import { Icon, IconButton } from './Icon';

/**
 * Plays one effect on a phone screen. Until it runs, and wherever it cannot, the effect's picture shows instead,
 * so there is never an empty box. [idle] shows only the picture, while the same effect plays somewhere larger.
 * [wait] runs nothing before Play is pressed.
 */
export function EffectScreen({ effect, idle = false, wait = false, onFull }: { effect: Pick<Listed, 'id' | 'version' | 'built_in' | 'thumb'>; idle?: boolean; wait?: boolean; onFull?: () => void }) {
  const library = useLibrary(), client = useQueryClient();
  const host = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState('');
  const loop = useRef<Loop | null>(null);
  const player = useRef<ReturnType<typeof createPlayer>>(null);
  const [playing, setPlaying] = useState(true);
  // The effect Play was pressed for, so the next one waits again.
  const [pressed, setPressed] = useState(''), waits = wait && pressed !== effect.id;

  useEffect(() => {
    setRunning(false); setNote('');
    if (!library.data || idle || waits) return;
    let ended = false;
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
        const made = createPlayer(canvas, library.data);
        if (!made || !made.load(source.manifest, source.glsl).ok) { made?.destroy(); return still('This browser can only show a picture of it.'); }
        // Only the effect shows, as on a charged alert: the alert's words and the other alert are for the Build page.
        Object.assign(made.state, { kind: 0, percent: 80 });
        player.current = made;
        loop.current = animate(made, canvas);
        canvas.hidden = false;
        loop.current.onlost = () => still('It was too heavy for this device and stopped.');
        if (wait) loop.current.playing = true;
        setPlaying(loop.current.playing);
        setRunning(true);
      } catch (e) { still((e as Error).message); }
    })();
    return () => { ended = true; loop.current?.stop(); player.current?.destroy(); loop.current = null; player.current = null; canvas.remove(); };
  }, [client, effect.id, effect.version, effect.built_in, idle, waits, library.data]);

  return (
    <>
      <div className="screen">
        <img src={effect.thumb} alt="" draggable={false} />
        <div ref={host} className="layer" />
        {waits && <div className="empty-screen poster"><button type="button" className="glass big" onClick={() => setPressed(effect.id)}><Icon name="play" />Play</button></div>}
        {library.isPending && !running && !waits && <span className="screen-wait" aria-hidden="true" />}
        <div className="screen-controls">
          {running && <IconButton className="glass" icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onClick={() => { if (loop.current) { loop.current.playing = !loop.current.playing; setPlaying(loop.current.playing); } }} />}
          {onFull && <IconButton className="glass" icon="full" label="Full screen" onClick={onFull} />}
        </div>
      </div>
      {note && <p className="screen-note soft small" aria-live="polite">{note}</p>}
    </>
  );
}
