// Asks Google whether a like came from this app, installed from Google Play, on a genuine phone.
// The app gets a token for one exact like (Play Integrity, "standard request"); only Google can read it.
import crypto from 'node:crypto';
import { Refused } from './http.mjs';

const PACKAGE = 'com.farih.chargealarm', FRESH = 10 * 60_000;
const NOT_READY = () => new Refused(503, 'Likes are not available right now. Please try again later.');

/** The same text the app has signed: changing any part of a like makes its token useless. */
export const likeHash = ({ id, liked, device }) => crypto.createHash('sha256').update(`like|${id}|${liked}|${device}`).digest('hex');

let access;   // Google's pass for this server, kept until just before it runs out
async function pass(key) {
  if (access?.until > Date.now()) return access.token;
  const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/playintegrity', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(claim), key.private_key).toString('base64url');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${claim}.${signature}` }),
  });
  if (!response.ok) throw new Error(`Google refused this server's key: HTTP ${response.status}`);
  const { access_token: token, expires_in: seconds } = await response.json();
  access = { token, until: Date.now() + (seconds - 120) * 1000 };
  return token;
}

async function askGoogle(token) {
  if (!process.env.PLAY_INTEGRITY_KEY) throw NOT_READY();
  let response;
  try {
    const bearer = await pass(JSON.parse(process.env.PLAY_INTEGRITY_KEY));
    response = await fetch(`https://playintegrity.googleapis.com/v1/${PACKAGE}:decodeIntegrityToken`, {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ integrity_token: token }),
    });
  } catch (e) { console.error('likes:', e.message); throw NOT_READY(); }
  if (response.status === 400) return null;   // not a token from Google
  if (!response.ok) { console.error(`likes: Google answered HTTP ${response.status}`); throw NOT_READY(); }
  return (await response.json()).tokenPayloadExternal;
}

let read = askGoogle;
/** Only for web/dev.mjs, on this computer. */
export function useStandIn(other) {
  if (process.env.VERCEL) throw new Error('Never on the real site');
  read = other;
}

/** Why Google's answer is not good enough for this like, or null when it is. */
export function problem(verdict, like, now = Date.now()) {
  const request = verdict?.requestDetails;
  if (request?.requestPackageName !== PACKAGE) return 'another app';
  if (request.requestHash !== likeHash(like)) return 'made for another like';
  if (!(Math.abs(now - Number(request.timestampMillis)) < FRESH)) return 'too old';
  if (verdict.appIntegrity?.appRecognitionVerdict !== 'PLAY_RECOGNIZED') return 'a changed app';
  if (verdict.accountDetails?.appLicensingVerdict !== 'LICENSED') return 'not installed from Play';
  const device = verdict.deviceIntegrity ?? {};
  if (!device.deviceRecognitionVerdict?.includes('MEETS_DEVICE_INTEGRITY')) return 'not a genuine phone';
  // Only sent when it is switched on in Play Console. Level 3 is more than 25 requests in an hour.
  if (['LEVEL_3', 'LEVEL_4'].includes(device.recentDeviceActivity?.deviceActivityLevel)) return 'too many requests';
  return null;
}

export async function prove(token, like) {
  const why = problem(await read(token), like);
  if (!why) return;
  console.warn(`like refused: ${why}`);
  if (why === 'too many requests') throw new Refused(429, 'That was a lot of likes. Please try again in an hour.');
  throw new Refused(403, 'Likes only work in the app from Google Play, on a phone Google recognizes.');
}
