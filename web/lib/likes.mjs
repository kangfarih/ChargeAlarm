// Likes: one for each effect and device. See integrity.mjs for how a like proves where it comes from.
import { query } from './db.mjs';
import { Refused } from './http.mjs';
import { prove } from './integrity.mjs';
import { builtIn, source } from './store.mjs';

/** { effect id: number of likes }, only for effects people can see. */
export const likes = async () => Object.fromEntries((await query('select id, count(*)::int as n from likes group by id')).map(r => [r.id, r.n]));

// Google answers 10,000 questions a day. This keeps one address from using them all up. It is remembered only in
// this server's memory, never saved, and it is approximate because there can be more than one server.
const WINDOW = 10 * 60_000, MOST = 60, seen = new Map();
export function slowDown(address, now = Date.now()) {
  if (seen.size > 5000) for (const [k, v] of seen) if (v.until < now) seen.delete(k);
  if (seen.size > 20_000) seen.clear();
  const mine = seen.get(address);
  if (!mine || mine.until < now) return void seen.set(address, { n: 1, until: now + WINDOW });
  if (++mine.n > MOST) throw new Refused(429, 'Too many likes from this connection. Please try again later.');
}

export async function setLike(address, { id, liked, device, token }) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9]{0,39}$/.test(id) || typeof liked !== 'boolean' ||
    typeof device !== 'string' || !/^[0-9a-f]{64}$/.test(device) || typeof token !== 'string' || !token || token.length > 20_000) throw new Refused(400, 'That is not a like.');
  slowDown(address);
  if (!(await builtIn(id)) && !(await source(id))) throw new Refused(404, 'That effect is not published.');
  await prove(token, { id, liked, device });
  // Sending the same like again changes nothing, so a repeated or copied request cannot add up.
  if (liked) await query('insert into likes (id, device) values ($1, $2) on conflict do nothing', [id, device]);
  else await query('delete from likes where id = $1 and device = $2', [id, device]);
  const [{ n }] = await query('select count(*)::int as n from likes where id = $1', [id]);
  return { likes: n };
}
