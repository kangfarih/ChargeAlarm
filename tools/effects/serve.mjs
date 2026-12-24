#!/usr/bin/env node
// Effect Studio server: serves the editor and reads/writes effects/ on this computer only.
//   node tools/effects/serve.mjs [port]      then open http://localhost:5177
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { load, ROOT, EFFECTS } from './load.mjs';
import { writeAll } from './build.mjs';
import { publish, unpublish, SITE } from './publish.mjs';

const PORT = Number(process.argv[2] || 5177);
export const renderStatus = new Map();   // filled by the render page, read by check.mjs
const STUDIO = path.join(ROOT, 'tools/effect-studio');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };

const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };

function staticFile(url) {
  const u = decodeURIComponent(url.split('?')[0]);
  let file = null;
  if (u === '/') file = path.join(STUDIO, 'index.html');
  else if (u === '/shared/assemble.mjs') file = path.join(ROOT, 'tools/effects/assemble.mjs');
  else if (u === '/player.js') file = path.join(ROOT, 'web/public/player.js');   // the same player the online Studio uses
  else if (u.startsWith('/textures/')) file = path.join(ROOT, 'shared/textures', path.basename(u));
  else if (/^\/[\w.-]+$/.test(u)) file = path.join(STUDIO, u.slice(1));
  return file && fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

const PROJECT = 'battery-alarm-studio-effects';

/** Puts catalog/site online. The Vercel CLI asks the owner to sign in if needed. */
function deploy() {
  if (!fs.existsSync(path.join(SITE, 'catalog.json'))) throw new Error('nothing has been published yet');
  const vercel = args => {
    const r = spawnSync('vercel', args, { cwd: SITE, encoding: 'utf8', timeout: 180000 });
    if (r.status !== 0) throw new Error(`vercel ${args[0]} failed:\n${[r.error?.message, (r.stdout + r.stderr).trim()].filter(Boolean).join('\n')}`);
    return (r.stdout + r.stderr).trim();
  };
  // Without this the folder name would become the project name.
  if (!fs.existsSync(path.join(SITE, '.vercel/project.json'))) vercel(['link', '--yes', '--project', PROJECT]);
  return vercel(['deploy', '--prod', '--yes']);
}

export function saveEffect({ id, manifest, glsl }) {
  if (!/^[a-z][a-z0-9]*$/.test(id)) throw new Error('id must be lowercase letters and digits, starting with a letter');
  if (manifest.id !== id) throw new Error('manifest id does not match');
  const dir = path.join(EFFECTS, 'fx', id);
  const indexPath = path.join(EFFECTS, 'index.json');
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const known = index.order.includes(id);
  fs.mkdirSync(dir, { recursive: true });
  const prev = { json: fs.existsSync(path.join(dir, 'effect.json')) ? fs.readFileSync(path.join(dir, 'effect.json')) : null, glsl: fs.existsSync(path.join(dir, 'effect.glsl')) ? fs.readFileSync(path.join(dir, 'effect.glsl')) : null };
  fs.writeFileSync(path.join(dir, 'effect.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'effect.glsl'), glsl.replace(/\s+$/, '') + '\n');
  if (!known) { const at = index.order.indexOf('robot'); index.order.splice(at < 0 ? index.order.length : at, 0, id); fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n'); }
  try { load(); } catch (e) { // put things back: a bad effect must not break the build for the others
    if (prev.json) fs.writeFileSync(path.join(dir, 'effect.json'), prev.json); else fs.rmSync(dir, { recursive: true });
    if (prev.glsl && prev.json) fs.writeFileSync(path.join(dir, 'effect.glsl'), prev.glsl);
    if (!known) { index.order = index.order.filter(x => x !== id); fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n'); }
    throw e;
  }
}

const server = http.createServer((req, res) => {
  const host = req.headers.host || '';
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return send(res, 403, { error: 'local only' });
  if (req.method === 'GET' && req.url.startsWith('/api/effects')) {
    try { return send(res, 200, { ...load(), textureFiles: fs.readdirSync(path.join(ROOT, 'shared/textures')).filter(f => /\.(png|jpg)$/.test(f)) }); } catch (e) { return send(res, 500, { error: e.message }); }
  }
  if (req.method === 'GET') {
    const f = staticFile(req.url);
    return f ? send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream') : send(res, 404, { error: 'not found' });
  }
  if (req.method === 'POST' && req.url.startsWith('/api/')) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'json only' });
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
    req.on('end', () => {
      try {
        const data = body ? JSON.parse(body) : {};
        if (req.url === '/api/save') { saveEffect(data); return send(res, 200, { ok: true }); }
        if (req.url === '/api/render-status') { renderStatus.set(`${data.id}-${data.t}`, data); return send(res, 200, { ok: true }); }
        if (req.url === '/api/publish') { return send(res, 200, { ok: true, output: publish(data.id) }); }
        if (req.url === '/api/unpublish') { return send(res, 200, { ok: true, output: unpublish(data.id) }); }
        if (req.url === '/api/deploy') { return send(res, 200, { ok: true, output: deploy() }); }
        if (req.url === '/api/build') { return send(res, 200, { ok: true, wrote: writeAll() }); }
        if (req.url === '/api/check') {
          const r = spawnSync('node', ['tools/effects/check.mjs', '--metal-only'], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
          return send(res, 200, { ok: r.status === 0, output: (r.stdout + r.stderr).trim() });
        }
        return send(res, 404, { error: 'unknown call' });
      } catch (e) { return send(res, 400, { error: e.message }); }
    });
    return;
  }
  send(res, 404, { error: 'not found' });
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  server.listen(PORT, '127.0.0.1', () => console.log(`Battery Alarm Studio Effects: http://localhost:${PORT}`));
}
export { server };
