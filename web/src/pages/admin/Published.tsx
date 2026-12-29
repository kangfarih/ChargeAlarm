import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { matches } from '../../components/Browse';
import { useAsk } from '../../components/Dialog';
import { EffectScreen } from '../../components/EffectScreen';
import { api } from '../../lib/api';
import { useWide } from '../../lib/useWide';
import { day, listed, nextAfter, useAdminCategories, useAnew, useDefaults, usePublished } from './data';
import { AdminFrame, Item, ListState, Message, Row, Search, useBack, useHeld, useSay } from './parts';

const HERE = '/admin/library/published';

export function PublishedEffects({ id, q }: { id: string; q: string }) {
  const query = usePublished(), sorted = useAdminCategories().data, defaults = useDefaults().data, wide = useWide(), ask = useAsk(), say = useSay(), anew = useAnew(), navigate = useNavigate(), back = useBack(HERE);
  const [words, setWords] = useState(q), [busy, setBusy] = useState(false);
  const all = query.data ?? [], shown = all.filter(e => matches(words, e.entry.title, e.author, e.id, e.guest && 'guest'));
  const { held, hold } = useHeld<typeof all[number]>();
  const cur = held ?? (id ? all.find(e => e.id === id) : wide ? shown[0] : undefined);
  const effect = useMemo(() => cur && { id: cur.id, version: cur.version, built_in: false, thumb: '/' + cur.entry.thumb }, [cur?.id, cur?.version, cur?.entry.thumb]); // eslint-disable-line react-hooks/exhaustive-deps
  const by = (e: typeof all[number]) => `${e.author || 'someone who left'}, version ${e.version}`;
  const isDefault = !!cur && !!defaults?.ids.includes(cur.id);
  const unpublish = async () => {
    const e = cur!, title = e.entry.title;
    if (!(await ask(`Unpublish ${title}?`, <p>It disappears from this site and from the list in the app. Phones that installed it keep it.{isDefault && ' It is a default in the app: phones without it no longer get it.'}</p>, ['yes', 'Unpublish', true]))) return;
    setBusy(true); say(null);
    try {
      await api('POST', '/api/admin/unpublish', { id: e.id });
      hold(e);
      const left = (await query.refetch()).data ?? [], next = nextAfter(shown.map(x => x.id), e.id, left.map(x => x.id));
      anew();
      say({ text: `${title} is unpublished.` });
      if (!wide) back(); else navigate(next ? `${HERE}/${next}` : HERE, { replace: true });
    } catch (x) { say({ text: (x as Error).message, bad: true }); }
    setBusy(false);
  };
  const categories = cur && sorted?.effects.find(e => e.id === cur.id)?.categories;
  return (
    <AdminFrame open={id} list={<>
      <Search label="Search published" count={all.length} value={words} onChange={setWords} />
      <ListState query={query} what="The published effects">{shown.length ? null : all.length ? 'Nothing matches.' : 'Nothing is published.'}</ListState>
      <ul className="picks">{shown.map(e => <Row key={e.id} to={`${HERE}/${e.id}`} title={e.entry.title} sub={by(e)} img={'/' + e.entry.thumb} current={e === cur} />)}</ul>
    </>}>
      {cur && effect ? <Item key={cur.id} title={cur.entry.title} lead={'by ' + by(cur)} back={HERE} stage={<EffectScreen effect={effect} />}
          actions={<button type="button" className="big" disabled={busy} aria-busy={busy || undefined} onClick={unpublish}>Unpublish</button>}>
          <p>{[categories && `In ${listed(categories)}.`, cur.published_at && `Published ${day(cur.published_at)}.`, isDefault && 'A default in the app.'].filter(Boolean).join(' ')}</p>
          <p className="soft small">Unpublishing takes it off this site and the list in the app. Phones that installed it keep it.</p>
        </Item>
        : id ? <Item title={query.isSuccess ? 'This effect is not published' : 'Published'} back={HERE}><ListState query={query} what="The published effects" /></Item>
        : <section className="side"><Message /></section>}
    </AdminFrame>
  );
}
