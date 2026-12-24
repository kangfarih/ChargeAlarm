#!/usr/bin/env node
// Publishes effects for the Android app to download. catalog/site/ is what gets deployed, and it is also
// the record of what is published, so it is kept in git.
//   node tools/effects/publish.mjs keygen | pubkey | publish <id> | unpublish <id>
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { load, ROOT, EFFECTS } from './load.mjs';
import { effectGlsl, ENGINE } from './assemble.mjs';
import { writeAll } from './build.mjs';
import { renderThumbs } from './thumbs.mjs';

export const SITE = path.join(ROOT, 'catalog/site');
export const KEY = process.env.EFFECTS_KEY || path.join(os.homedir(), '.config/chargealarm/effects-signing.pem');
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const catalogPath = path.join(SITE, 'catalog.json');
const readCatalog = () => (fs.existsSync(catalogPath) ? JSON.parse(fs.readFileSync(catalogPath, 'utf8')) : { schema: 1, seq: 0, effects: [] });

export function keygen() {
  if (fs.existsSync(KEY)) throw new Error(`a key is already at ${KEY}; it is never overwritten`);
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.mkdirSync(path.dirname(KEY), { recursive: true, mode: 0o700 });
  fs.writeFileSync(KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  return publicKey();
}

/** The base64 X.509 public key the app checks the catalog with. */
export function publicKey() {
  return crypto.createPublicKey(fs.readFileSync(KEY)).export({ type: 'spki', format: 'der' }).toString('base64');
}

/** Saves the list with a higher sequence number and signs those exact bytes. */
function writeCatalog(effects, retired) {
  if (!fs.existsSync(KEY)) throw new Error(`no signing key: run node tools/effects/publish.mjs keygen`);
  const bytes = Buffer.from(JSON.stringify({ schema: 1, seq: readCatalog().seq + 1, effects, retired }, null, 2) + '\n');
  const signature = crypto.sign('sha256', bytes, fs.readFileSync(KEY)).toString('base64');
  fs.mkdirSync(SITE, { recursive: true });
  fs.writeFileSync(catalogPath, bytes);
  fs.writeFileSync(path.join(SITE, 'catalog.sig'), signature);
}

const remove = entry => { if (entry) for (const f of [entry.glsl, entry.thumb]) fs.rmSync(path.join(SITE, f), { force: true }); };

export function publish(id) {
  const effect = load().effects.find(e => e.manifest.id === id);
  if (!effect || effect.manifest.native) throw new Error(`no shader effect called "${id}"`);
  if (!fs.existsSync(KEY)) throw new Error(`no signing key: run node tools/effects/publish.mjs keygen`);
  const check = spawnSync('node', ['tools/effects/check.mjs', '--metal-only'], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
  if (check.status !== 0) throw new Error('not published, the check failed:\n' + (check.stdout + check.stderr).trim());

  const m = effect.manifest, catalog = readCatalog();
  const old = catalog.effects.find(e => e.id === id);
  const code = effectGlsl(m, effect.glsl);
  const info = {
    engine: ENGINE, title: m.title, category: m.category, dimCenter: !!m.dimCenter,
    textures: (m.textures || []).map(t => ({ file: t.file, wrap: t.wrap || 'repeat' })), glslSha256: sha(code),
  };
  // Phones keep what was taken down, so it can never come back under a number they already have.
  const retired = { ...catalog.retired };
  const same = old && Object.entries(info).every(([k, v]) => JSON.stringify(old[k]) === JSON.stringify(v));
  // A first publish of a built-in effect is an update to it, so it has to outrank the built-in one.
  const last = old?.version ?? retired[id];
  const version = same ? old.version : Math.max(last ? last + 1 : 1, m.bundled ? m.version + 1 : m.version);
  delete retired[id];
  const glsl = `fx/${id}-${version}.glsl`, thumb = `thumb/${id}-${version}.jpg`;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-publish-'));
  // Phones compile the GLSL, which Metal does not check, so the web renderer has to accept it too.
  const web = spawnSync('node', ['tools/effects/render-web.mjs', tmp, id], { cwd: ROOT, encoding: 'utf8', timeout: 180000 });
  if (web.status !== 0) throw new Error('not published, it does not run as GLSL:\n' + (web.stdout + web.stderr).trim());
  renderThumbs([id], tmp);
  const picture = fs.readFileSync(path.join(tmp, id + '.jpg'));
  fs.rmSync(tmp, { recursive: true, force: true });
  remove(old);
  for (const [file, data] of [[glsl, code], [thumb, picture]]) {
    fs.mkdirSync(path.dirname(path.join(SITE, file)), { recursive: true });
    fs.writeFileSync(path.join(SITE, file), data);
  }
  const entry = { id, version, ...info, glsl, thumb, thumbSha256: sha(picture) };
  writeCatalog([...catalog.effects.filter(e => e.id !== id), entry].sort((a, b) => a.id.localeCompare(b.id)), retired);

  // Keep the number with the effect, so a later app release does not ship it as older than the download.
  if (version !== m.version) {
    const file = path.join(EFFECTS, 'fx', id, 'effect.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), version }, null, 2) + '\n');
    writeAll();
  }
  return `published ${id} version ${version} (not online until deployed)`;
}

export function unpublish(id) {
  const catalog = readCatalog();
  const old = catalog.effects.find(e => e.id === id);
  if (!old) throw new Error(`"${id}" is not published`);
  writeCatalog(catalog.effects.filter(e => e.id !== id), { ...catalog.retired, [id]: old.version });
  remove(old);
  return `unpublished ${id} (not online until deployed)`;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [command, id] = process.argv.slice(2);
  const run = { keygen, pubkey: publicKey, publish: () => publish(id), unpublish: () => unpublish(id) }[command];
  if (!run) { console.error('usage: publish.mjs keygen | pubkey | publish <id> | unpublish <id>'); process.exit(2); }
  try { console.log(run()); } catch (e) { console.error(e.message); process.exit(1); }
}
