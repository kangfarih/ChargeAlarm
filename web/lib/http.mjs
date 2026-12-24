/** The site's own address. Never taken from the request, so a request cannot choose it. */
export const site = () => process.env.SITE_URL || 'https://battery-alarm-studio-effects.vercel.app';

/** An error whose message is meant for the person. Anything else is reported as a plain failure. */
export class Refused extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
