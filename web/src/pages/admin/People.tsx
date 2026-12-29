import { useState } from 'react';
import { matches } from '../../components/Browse';
import { api } from '../../lib/api';
import { useWide } from '../../lib/useWide';
import { personOf, useBlocked } from './data';
import { AdminFrame, ListState, Message, Search, useSay } from './parts';

export function People({ q }: { q: string }) {
  const query = useBlocked(), wide = useWide(), say = useSay();
  const [words, setWords] = useState(q), [busy, setBusy] = useState('');
  // Guests have a number of their own, below zero.
  const kind = (id: string) => (id.startsWith('-') ? 'Guest' : 'GitHub account');
  const all = query.data ?? [], shown = all.filter(p => matches(words, p.username, p.github_id, kind(p.github_id)));
  const unblock = async (id: string, name: string) => {
    setBusy(id); say(null);
    try { await api('POST', `/api/admin/people/${id}/block`, { blocked: false }); await query.refetch(); say({ text: `${name} is unblocked.` }); } catch (e) { say({ text: (e as Error).message, bad: true }); }
    setBusy('');
  };
  const page = <div className="people">
    <h2>Blocked people</h2>
    <p className="soft">They can still look around, but not make or submit effects.</p>
    <Search label="Search people" count={all.length} value={words} onChange={setWords} />
    <ListState query={query} what="The blocked people">{shown.length ? null : all.length ? 'Nobody matches.' : 'Nobody is blocked.'}</ListState>
    <ul className="history">{shown.map(p => {
      const name = personOf(p.username, p.github_id);
      return <li key={p.github_id}><span><strong>{name}</strong><br /><span className="soft small">{kind(p.github_id)}</span></span>
        <button type="button" disabled={!!busy} aria-busy={busy === p.github_id || undefined} aria-label={`Unblock ${name}`} onClick={() => unblock(p.github_id, name)}>Unblock</button></li>;
    })}</ul>
  </div>;
  return <AdminFrame open="" two list={wide ? null : page}>{wide && <section className="side"><Message />{page}</section>}</AdminFrame>;
}
