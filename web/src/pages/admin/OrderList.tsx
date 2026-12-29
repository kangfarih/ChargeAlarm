import { useState } from 'react';
import { Link } from 'react-router';
import { IconButton } from '../../components/Icon';
import { useWide } from '../../lib/useWide';

export interface Ordered { id: string; name: string; sub?: string | number; to?: string }

/** Drag a row by its handle or press the arrow keys on it; on a phone there are buttons, since dragging does not work by touch. [last] stays last. */
export function OrderList({ items, last, picked, arrange }: { items: Ordered[]; last?: Ordered; picked?: string; arrange: (ids: string[]) => void }) {
  const wide = useWide(), [dragged, setDragged] = useState<{ id: string; order: string[] } | null>(null);
  const ids = items.map(i => i.id), order = dragged?.order ?? ids;
  const shown = order.flatMap(id => items.find(i => i.id === id) ?? []);
  const moved = (from: number, to: number) => { const next = [...order]; const [c] = next.splice(from, 1); next.splice(to, 0, c); return next; };
  const move = (from: number, by: number) => { const to = from + by; if (to >= 0 && to < order.length) arrange(moved(from, to)); };
  return <ul className="cats">{(last ? [...shown, last] : shown).map((c, i) => {
    const fixed = c === last, name = <>{c.name}<span className="soft small">{c.sub}</span></>;
    return <li key={c.id} className={'cat' + (c.id === dragged?.id ? ' dragging' : '')} aria-current={c.id === picked ? 'true' : undefined} draggable={wide && !fixed}
      onDragStart={e => { setDragged({ id: c.id, order: ids }); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={e => { if (!dragged || fixed) return; e.preventDefault(); const from = dragged.order.indexOf(dragged.id); if (from !== i) setDragged({ ...dragged, order: moved(from, i) }); }}
      onDragEnd={() => { if (dragged) arrange(dragged.order); setDragged(null); }}>
      {c.to ? <Link className="cat-name" to={c.to} replace={wide} state={wide ? null : { fromList: true }} draggable={false}>{name}</Link> : <span className="cat-name">{name}</span>}
      {!fixed && (wide ? <button type="button" className="grip" aria-label={`Move ${c.name}: drag, or press the up and down arrows`}
          onKeyDown={e => { const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (by) { e.preventDefault(); move(i, by); } }}>⠿</button>
        : <><IconButton icon="up" label={`Move ${c.name} up`} className="quiet" disabled={!i} onClick={() => move(i, -1)} /><IconButton icon="down" label={`Move ${c.name} down`} className="quiet" disabled={i === shown.length - 1} onClick={() => move(i, 1)} /></>)}
    </li>;
  })}</ul>;
}
