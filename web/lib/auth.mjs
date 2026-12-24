// Sign-in with GitHub, and who may do what.
import crypto from 'node:crypto';
import { query } from './db.mjs';
import { json, Refused, site } from './http.mjs';

const WEEK = 7 * 24 * 3600;
const PAGES = ['/', '/studio', '/admin'];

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

export function sessionCookie(githubId) {
  const body = 'v1.' + Buffer.from(JSON.stringify({ id: String(githubId), until: Math.floor(Date.now() / 1000) + WEEK })).toString('base64url');
  return cookie('session', `${body}.${mac(body)}`, WEEK);
}

/** Who is asking. Read from the database each time, so blocking someone works at once. */
export async function currentPerson(request) {
  const value = cookies(request).session || '';
  const at = value.lastIndexOf('.');
  if (at < 0 || !value.startsWith('v1.') || !same(value.slice(at + 1), mac(value.slice(0, at)))) return null;
  const { id, until } = JSON.parse(Buffer.from(value.slice(3, at), 'base64url'));
  if (until < Date.now() / 1000) return null;
  const [row] = await query('select username, blocked, terms_at from people where github_id = $1', [id]);
  return row ? { githubId: id, username: row.username, blocked: row.blocked, terms: !!row.terms_at, admin: id === process.env.ADMIN_GITHUB_ID } : null;
}

export const remember = (githubId, username) =>
  query('insert into people (github_id, username) values ($1, $2) on conflict (github_id) do update set username = excluded.username', [githubId, username]);

export function start(request) {
  const next = new URL(request.url).searchParams.get('next');
  const state = crypto.randomBytes(24).toString('base64url');
  const to = new URL('https://github.com/login/oauth/authorize');
  to.search = new URLSearchParams({ client_id: need('GITHUB_CLIENT_ID'), redirect_uri: site() + '/api/auth/callback', state });
  return new Response(null, { status: 302, headers: {
    Location: to.href, 'Cache-Control': 'no-store',
    'Set-Cookie': cookie('signin', `${state}.${PAGES.indexOf(PAGES.includes(next) ? next : '/studio')}`, 600),
  } });
}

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
  return back(PAGES[Number(page)] ?? '/studio', sessionCookie(user.id));
}

export const signOut = () => json({ ok: true }, 200, { 'Set-Cookie': cookie('session', '', 0) });
