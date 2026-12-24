import { dangerouslyDeleteByTag } from '@vercel/functions';

/** The site's own address. Never taken from the request, so a request cannot choose it. */
export const site = () => process.env.SITE_URL || 'https://battery-alarm-studio-effects.vercel.app';

/**
 * Kept by Vercel's cache, so that most visits do not wake the database. Whatever changes what is published
 * empties it at once; the hour is only a safety net.
 */
export const CACHED = { 'Cache-Control': 'public, max-age=0', 'Vercel-CDN-Cache-Control': 'public, max-age=3600', 'Vercel-Cache-Tag': 'published' };
/** For the like counts: a minute late is fine, and the database is asked at most once a minute. */
export const BRIEFLY = { 'Cache-Control': 'public, max-age=0', 'Vercel-CDN-Cache-Control': 'public, max-age=60' };
export async function emptyCache() {
  // Deleted, not refreshed in the background: the list and its signature must never be from different moments.
  if (process.env.VERCEL) await dangerouslyDeleteByTag('published').catch(e => console.error('cache not emptied:', e));
}

/** An error whose message is meant for the person. Anything else is reported as a plain failure. */
export class Refused extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
