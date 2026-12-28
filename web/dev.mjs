#!/usr/bin/env node
// Runs the site on this computer only, with stand-in accounts instead of GitHub. The pages come from Vite,
// so a change to them shows at once.
//   cd web && npm run dev                                      uses .env.production.local, including the production database
//   http://127.0.0.1:5180/dev/sign-in?as=1&next=/admin               1 is the admin, any other number is someone else
// With the production database, the admin is your real account (ADMIN_GITHUB_ID from .env.production.local), so
// what you make here is yours on the site too. A local database gets a stand-in admin, number 1.
//   node web/dev.mjs --built     serves what node web/build.mjs packed, with the site's real headers, the way Vercel does
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { PICTURES, TEXTURES, writeLibrary } from './library.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PORT = 5180;
process.env.SITE_URL = `http://127.0.0.1:${PORT}`;
process.env.SESSION_SECRET = 'only-for-this-computer-0123456789-abcdef';
const ADMIN = /^\d+$/.test(process.env.ADMIN_GITHUB_ID || '') ? process.env.ADMIN_GITHUB_ID : '1';
process.env.ADMIN_GITHUB_ID = ADMIN;
delete process.env.VERCEL;
process.env.VERCEL_ENV = 'development';
writeLibrary(path.join(HERE, 'generated/library.json'));
const { handle } = await import('./lib/routes.mjs');
const { useStandIn } = await import('./lib/integrity.mjs');
const { remember, sessionCookie } = await import('./lib/auth.mjs');
const { query } = await import('./lib/db.mjs');
// The admin keeps the name the site already knows; anyone else is a stand-in, person2, person3 and so on.
async function signIn(as) {
  const id = as === 1 ? ADMIN : String(as);
  const [known] = await query('select username from people where github_id = $1', [id]);
  if (!known) await remember(id, id === ADMIN ? 'admin' : `person${as}`);
  return id;
}

// A debug build of the app cannot get a real proof from Google, so it sends "stand-in:<hash>". Only this computer accepts that.
useStandIn(async token => token.startsWith('stand-in:') ? {
  requestDetails: { requestPackageName: 'com.farih.chargealarm', requestHash: token.slice(9), timestampMillis: String(Date.now()) },
  appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' }, accountDetails: { appLicensingVerdict: 'LICENSED' },
  deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
} : null);

// The site's security headers, except the script rule: Vite's quick reload needs a script of its own in the page.
const BUILT = process.argv.includes('--built'), PACKED = path.join(HERE, 'dist/public');
const headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(HERE, 'vercel.json'))).headers[0].headers.map(h => [h.key, h.value]));
if (!BUILT) delete headers['Content-Security-Policy'];
const TYPES = { '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8' };
function file(url) {
  if (BUILT) {
    if (url.includes('..')) return null;
    const f = path.join(PACKED, url);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
    // Like vercel.json: a missing code file is a 404, so the page notices a new version; any other page is the app.
    return /^\/(api|fx2?|thumb|catalog|library|assets)\b/.test(url) ? null : path.join(PACKED, 'index.html');
  }
  if (url.startsWith('/textures/')) return path.join(TEXTURES, path.basename(url));
  if (url.startsWith('/app/')) return path.join(PICTURES, path.basename(url));
  if (url === '/guide.md') return path.join(HERE, '../docs/shader-format.md');
  return null;
}
const vite = BUILT ? null : await createServer({ configFile: path.join(HERE, 'vite.config.ts'), server: { middlewareMode: true }, appType: 'spa' });

http.createServer(async (req, res) => {
  const url = new URL(req.url, process.env.SITE_URL);
  if (url.pathname === '/dev/sign-in') {
    const id = await signIn(Number(url.searchParams.get('as')) || 1);
    res.writeHead(302, { 'Set-Cookie': sessionCookie(id), Location: url.searchParams.get('next') || '/studio' });
    return res.end();
  }
  if (!(req.headers.cookie || '').split(/;\s*/).some(c => c.startsWith('session='))) {
    res.setHeader('Set-Cookie', sessionCookie(await signIn(1)));
  }
  const found = file(url.pathname);
  if (found && fs.existsSync(found)) {
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(found)], 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(found));
  }
  if (BUILT && url.pathname.startsWith('/assets/')) { res.writeHead(404); return res.end(); }
  if (!BUILT && !/^\/(api|fx2?|thumb|catalog|library)\b/.test(url.pathname)) { for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); return vite.middlewares(req, res); }
  req.headers['x-real-ip'] ??= req.socket.remoteAddress;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const answer = await handle(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
  res.writeHead(answer.status, { ...headers, ...Object.fromEntries(answer.headers), ...(answer.headers.getSetCookie().length ? { 'Set-Cookie': answer.headers.getSetCookie() } : {}) });
  res.end(Buffer.from(await answer.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`${process.env.SITE_URL} (local, stand-in accounts)`));
