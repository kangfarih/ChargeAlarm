import { dangerouslyDeleteByTag } from '@vercel/functions';

/** The site's own address. Never taken from the request, so a request cannot choose it. */
export const site = () => process.env.SITE_URL || 'https://battery-alarm-effects-studio.vercel.app';

/**
 * Kept by Vercel's cache, so that most visits do not wake the database. Whatever changes what is published
 * empties it at once; the hour is only a safety net.
 */
export const CACHED = { 'Cache-Control': 'public, max-age=0', 'Vercel-CDN-Cache-Control': 'public, max-age=3600', 'Vercel-Cache-Tag': 'published' };
/**
 * For what Discover lists. After a minute the next visitor still gets the old answer at once, while Vercel fetches a
 * fresh one behind it, so nobody waits for the database. Publishing empties it like the rest.
 */
export const LISTED = { ...CACHED, 'Vercel-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=86400' };
/** What playing any effect needs: kept like the rest, and also shown old rather than waited for. */
export const LIBRARY = { ...CACHED, 'Vercel-CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' };
/**
 * For the picture of a published version, which never changes. It has a tag of its own instead of "published", so that
 * publishing one effect does not empty the pictures of all. Only unpublishing its effect does.
 */
export const picture = id => ({ 'Cache-Control': 'public, max-age=86400', 'Vercel-CDN-Cache-Control': 'public, max-age=86400, stale-while-revalidate=2592000', 'Vercel-Cache-Tag': 'effect-' + id });
/** For the like counts: a minute late is fine, and the database is asked at most once a minute. */
export const BRIEFLY = { 'Cache-Control': 'public, max-age=0', 'Vercel-CDN-Cache-Control': 'public, max-age=60' };
/** Empties what is published, and the pictures of effect [id] when it is given. */
export async function emptyCache(id) {
  if (!process.env.VERCEL) return;
  const tags = id ? ['published', 'effect-' + id] : ['published'];
  // Deleted, not refreshed in the background: the list and its signature must never be from different moments.
  const empty = async () => dangerouslyDeleteByTag(tags);
  await empty().catch(empty).catch(e => console.error('cache not emptied:', e));
}

/** An error whose message is meant for the person. Anything else is reported as a plain failure. */
export class Refused extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
