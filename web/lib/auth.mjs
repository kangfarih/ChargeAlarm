// Sign-in with GitHub, and who may do what.
import crypto from 'node:crypto';
import { query, tx } from './db.mjs';
import { json, Refused, site } from './http.mjs';
import { returnTo } from './returns.mjs';

const WEEK = 7 * 24 * 3600, GUEST_DAYS = 180;
/** How many guest accounts one connection may start in a day. */
export const GUESTS_A_DAY = 3;

const need = name => {
  if (!process.env[name]) throw new Error(`${name} is not set`);
  return process.env[name];
};
function mac(text) {
  const secret = need('SESSION_SECRET');
  if (secret.length < 32) throw new Error('SESSION_SECRET needs at least 32 characters');
  return crypto.createHmac('sha256', secret).update(text).digest('base64url');
}
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

const secure = () => (site().startsWith('https:') ? '; Secure' : '');
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure()}`;
const cookies = request => Object.fromEntries((request.headers.get('cookie') || '').split(/;\s*/).map(c => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]));

/** A guest has nothing but this cookie to come back with, so it lasts longer than a GitHub sign-in. */
export function sessionCookie(githubId, seconds = WEEK) {
  const body = 'v1.' + Buffer.from(JSON.stringify({ id: String(githubId), until: Math.floor(Date.now() / 1000) + seconds })).toString('base64url');
  return cookie('session', `${body}.${mac(body)}`, seconds);
}

/** Who is asking. Read from the database each time, so blocking someone works at once. */
export async function currentPerson(request) {
  const value = cookies(request).session || '';
  const at = value.lastIndexOf('.');
  if (at < 0 || !value.startsWith('v1.') || !same(value.slice(at + 1), mac(value.slice(0, at)))) return null;
  const { id, until } = JSON.parse(Buffer.from(value.slice(3, at), 'base64url'));
  if (until < Date.now() / 1000) return null;
  const [row] = await query('select username, blocked, terms_at, guest from people where github_id = $1', [id]);
  return row ? { githubId: id, username: row.username, blocked: row.blocked, terms: !!row.terms_at, guest: row.guest, admin: !row.guest && id === process.env.ADMIN_GITHUB_ID } : null;
}

export const remember = (githubId, username) =>
  query('insert into people (github_id, username) values ($1, $2) on conflict (github_id) do update set username = excluded.username', [githubId, username]);

/**
 * Starts a guest account, for making and submitting effects without GitHub. Its number is negative, so it can
 * never be a GitHub number. The address is kept only scrambled, and only for a day, to limit how many one
 * connection makes.
 */
export async function guest(request, address) {
  const already = await currentPerson(request);
  if (already) return json(already);
  const scrambled = mac('guest:' + (address || 'unknown'));
  const person = await tx(async client => {
    await client.query(`delete from guest_starts where created_at < now() - interval '1 day'`);
    // One at a time for each address, so two requests at once cannot both slip under the limit.
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [scrambled]);
    const { rows: [{ n }] } = await client.query('select count(*)::int as n from guest_starts where address = $1', [scrambled]);
    if (n >= GUESTS_A_DAY) throw new Refused(429, 'Too many guest accounts were started from this connection today. Please try again tomorrow, or sign in with GitHub.');
    await client.query('insert into guest_starts (address) values ($1)', [scrambled]);
    for (;;) {
      const id = String(-crypto.randomInt(1, 2 ** 47)), username = 'guest-' + crypto.randomBytes(4).toString('hex').slice(0, 6);
      const { rows } = await client.query('insert into people (github_id, username, guest) values ($1, $2, true) on conflict do nothing returning github_id', [id, username]);
      if (rows.length) return { githubId: id, username, blocked: false, terms: false, guest: true, admin: false };
    }
  });
  return json(person, 200, { 'Set-Cookie': sessionCookie(person.githubId, GUEST_DAYS * 24 * 3600) });
}

/**
 * When a guest signs in with GitHub, their effects come along, unless the guest was blocked.
 * An effect whose name the GitHub account already uses stays with the guest.
 */
export async function adopt(guestId, githubId) {
  await tx(async client => {
    const { rows: [g] } = await client.query('select blocked from people where github_id = $1 and guest for update', [guestId]);
    if (!g || g.blocked) return;
    await moveWork(client, guestId, githubId);
  });
}

/**
 * Moves one account's drafts, submissions, published effects and reports to another, inside the caller's
 * transaction. A draft whose name the other account already uses stays where it is. The first account goes
 * once nothing of its own is left.
 */
export async function moveWork(client, guestId, githubId) {
    const both = [guestId, githubId];
    // The earlier saves go with the drafts that move, below.
    if ((await client.query(`select to_regclass('draft_history') is not null as ok`)).rows[0].ok)
      await client.query(`update draft_history set owner = $2 where owner = $1 and id in (select id from drafts where owner = $1)
        and id not in (select id from drafts where owner = $2) and id not in (select id from draft_history where owner = $2)`, both);
    await client.query('update drafts set owner = $2 where owner = $1 and id not in (select id from drafts where owner = $2)', both);
    await client.query(`update submissions set owner = $2 where owner = $1 and id not in (select id from submissions where owner = $2 and status = 'submitted')`, both);
    await client.query('update versions set owner = $2 where owner = $1', both);
    await client.query('update reports set reporter = $2 where reporter = $1 and not exists (select 1 from reports r where r.reporter = $2 and r.id = reports.id and r.open)', both);
    await client.query('update people set terms_at = coalesce(people.terms_at, g.terms_at) from people g where people.github_id = $2 and g.github_id = $1', both);
    const { rows: [{ left }] } = await client.query(
      `select (select count(*) from drafts where owner = $1) + (select count(*) from submissions where owner = $1) + (select count(*) from reports where reporter = $1) as left`, [guestId]);
    if (Number(left) === 0) await client.query('delete from people where github_id = $1', [guestId]);
    return Number(left);
}

export function start(request) {
  const next = new URL(request.url).searchParams.get('next');
  const state = crypto.randomBytes(24).toString('base64url');
  const to = new URL('https://github.com/login/oauth/authorize');
  to.search = new URLSearchParams({ client_id: need('GITHUB_CLIENT_ID'), redirect_uri: site() + '/api/auth/callback', state });
  return new Response(null, { status: 302, headers: {
    Location: to.href, 'Cache-Control': 'no-store',
    'Set-Cookie': cookie('signin', `${state}.${encodeURIComponent(returnTo(next))}`, 600),
  } });
}

const readable = text => { try { return decodeURIComponent(text ?? ''); } catch { return ''; } };

export async function callback(request) {
  const params = new URL(request.url).searchParams;
  const [state, page] = (cookies(request).signin || '').split('.');
  if (!state || !same(params.get('state') || '', state)) throw new Refused(400, 'That sign-in did not start here or took too long. Please sign in again.');
  const back = (path, ...set) => {
    const headers = new Headers({ Location: site() + path, 'Cache-Control': 'no-store' });
    for (const c of [cookie('signin', '', 0), ...set]) headers.append('Set-Cookie', c);
    return new Response(null, { status: 302, headers });
  };
  if (!params.get('code')) return back('/');   // they pressed Cancel at GitHub
  const answer = await (await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: need('GITHUB_CLIENT_ID'), client_secret: need('GITHUB_CLIENT_SECRET'), code: params.get('code'), redirect_uri: site() + '/api/auth/callback' }),
  })).json();
  if (!answer.access_token) throw new Refused(400, 'GitHub did not accept the sign-in. Please try again.');
  // Used once to learn who this is, then forgotten.
  const profile = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${answer.access_token}`, 'User-Agent': 'battery-alarm-studio-effects' } });
  const user = await profile.json();
  if (!profile.ok || !Number.isInteger(user.id)) throw new Refused(502, 'GitHub did not say who you are. Please try again.');
  await remember(user.id, user.login);
  const before = await currentPerson(request).catch(() => null);
  if (before?.guest) await adopt(before.githubId, String(user.id)).catch(e => console.error('guest effects not moved:', e));
  return back(returnTo(readable(page)), sessionCookie(user.id));
}

export const signOut = () => json({ ok: true }, 200, { 'Set-Cookie': cookie('session', '', 0) });
