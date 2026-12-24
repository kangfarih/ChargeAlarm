#!/usr/bin/env node
// Runs the site on this computer only, with stand-in accounts instead of GitHub.
//   DATABASE_URL=... EFFECTS_SIGNING_KEY=... node web/dev.mjs        then open http://127.0.0.1:5180
//   http://127.0.0.1:5180/dev/sign-in?as=1&next=/admin               1 is the admin, any other number is someone else
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PICTURES, TEXTURES, writeLibrary } from './library.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PORT = 5180;
process.env.SITE_URL = `http://127.0.0.1:${PORT}`;
process.env.SESSION_SECRET ||= 'only-for-this-computer-0123456789-abcdef';
process.env.ADMIN_GITHUB_ID = '1';
writeLibrary(path.join(HERE, 'generated/library.json'));
const { handle } = await import('./lib/routes.mjs');
const { useStandIn } = await import('./lib/integrity.mjs');
const { remember, sessionCookie } = await import('./lib/auth.mjs');

// A debug build of the app cannot get a real proof from Google, so it sends "stand-in:<hash>". Only this computer accepts that.
useStandIn(async token => token.startsWith('stand-in:') ? {
  requestDetails: { requestPackageName: 'com.farih.chargealarm', requestHash: token.slice(9), timestampMillis: String(Date.now()) },
  appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' }, accountDetails: { appLicensingVerdict: 'LICENSED' },
  deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
} : null);

const headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(HERE, 'vercel.json'))).headers[0].headers.map(h => [h.key, h.value]));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
function page(url) {
  if (url === '/library.json') return path.join(HERE, 'generated/library.json');
  if (url.startsWith('/textures/')) return path.join(TEXTURES, path.basename(url));
  if (url.startsWith('/app/')) return path.join(PICTURES, path.basename(url));
  if (/^\/shared\/(assemble|rules)\.mjs$/.test(url)) return path.join(HERE, url);
  if (!/^\/[\w.-]*$/.test(url)) return null;
  return path.join(HERE, 'public', url === '/' ? 'index.html' : path.extname(url) ? url : url + '.html');
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, process.env.SITE_URL);
  if (url.pathname === '/dev/sign-in') {
    const id = Number(url.searchParams.get('as'));
    await remember(id, id === 1 ? 'admin' : `person${id}`);
    res.writeHead(302, { 'Set-Cookie': sessionCookie(id), Location: url.searchParams.get('next') || '/studio' });
    return res.end();
  }
  const file = /^\/(api|fx|thumb|catalog)\b/.test(url.pathname) ? null : page(url.pathname);
  if (file && fs.existsSync(file)) {
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(file));
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const answer = await handle(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
  res.writeHead(answer.status, { ...headers, ...Object.fromEntries(answer.headers), ...(answer.headers.getSetCookie().length ? { 'Set-Cookie': answer.headers.getSetCookie() } : {}) });
  res.end(Buffer.from(await answer.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`${process.env.SITE_URL} (local, stand-in accounts)`));
