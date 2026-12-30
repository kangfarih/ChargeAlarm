#!/usr/bin/env node
// Runs the site on this computer only, with stand-in accounts instead of GitHub. The pages come from Vite,
// so a change to them shows at once.
//   cd web && npm run dev                                      uses .env.production.local, including the production database
//   cd web && npm run dev:admin                                the same, signed in as the admin (this file with --admin)
//   http://127.0.0.1:5180/dev/sign-in?as=2                     signs in as someone else; 1 is the admin, only with --admin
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
// Without --admin you start signed out, and nobody here is the admin. The two ways sign their cookies differently,
// so a browser that was the admin before is not the admin in a plain run.
const AS_ADMIN = process.argv.includes('--admin');
process.env.SESSION_SECRET = 'only-for-this-computer-0123456789-abcdef' + (AS_ADMIN ? '-admin' : '');
const ADMIN = /^\d+$/.test(process.env.ADMIN_GITHUB_ID || '') ? process.env.ADMIN_GITHUB_ID : '1';
process.env.ADMIN_GITHUB_ID = ADMIN;
delete process.env.VERCEL;
process.env.VERCEL_ENV = 'development';
writeLibrary(path.join(HERE, 'generated/library.json'));
const { handle } = await import('./lib/routes.mjs');
const { useStandIn } = await import('./lib/integrity.mjs');
const { currentPerson, remember, sessionCookie } = await import('./lib/auth.mjs');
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
    const as = Number(url.searchParams.get('as')) || (AS_ADMIN ? 1 : 2);
    if (!AS_ADMIN && (as === 1 || String(as) === ADMIN)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('To be the admin here, stop this and run: npm run dev:admin');
    }
    const id = await signIn(as);
    res.writeHead(302, { 'Set-Cookie': sessionCookie(id), Location: url.searchParams.get('next') || '/studio' });
    return res.end();
  }
  // Only when a page is opened, and not over someone else you signed in as.
  if (AS_ADMIN && (req.headers.accept || '').includes('text/html') && !await currentPerson(new Request(url, { headers: { cookie: req.headers.cookie || '' } }))) {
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
}).listen(PORT, '127.0.0.1', () => console.log(`${process.env.SITE_URL} (local, ${AS_ADMIN ? 'signed in as the admin' : 'signed out; npm run dev:admin for the admin'})`));
