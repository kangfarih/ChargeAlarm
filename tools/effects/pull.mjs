#!/usr/bin/env node
// Copies what is published online into effects/fx/, as a backup and for the Mac app later.
//   node tools/effects/pull.mjs [address]
// Built-in effects are never touched, and neither is an effect here that is newer than the published one.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EFFECTS, ROOT, load, titleToAndroid, titleToSwift } from './load.mjs';
import { writeAll } from './build.mjs';
import { effectGlsl } from './assemble.mjs';
import { checkManifest, checkOnline } from './rules.mjs';
import { migrateEffect } from './params.mjs';

const site = process.argv[2] || 'https://battery-alarm-effects-studio.vercel.app';
// The same key the Android app trusts.
const trusted = /"(MFkwEwYH[^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/com/farih/chargealarm/Catalog.kt'), 'utf8'))[1];
const get = async file => { const r = await fetch(`${site}/${file}`); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.text(); };

const [text, signature] = await Promise.all([get('catalog.json'), get('catalog.sig')]);
const key = crypto.createPublicKey({ key: Buffer.from(trusted, 'base64'), format: 'der', type: 'spki' });
if (!crypto.verify('sha256', Buffer.from(text), key, Buffer.from(signature, 'base64'))) throw new Error('the signature of the list is wrong, so nothing was copied');

const here = new Map(load().effects.map(e => [e.manifest.id, e.manifest]));
// Names have to be different in the apps' code too, or nothing here would build any more.
const names = m => [m.title, m.androidName || titleToAndroid(m.title), m.swiftCase || titleToSwift(m.title)];
const taken = [...here.values()].map(m => [m.id, names(m)]);
const textureFiles = fs.readdirSync(path.join(ROOT, 'shared/textures'));
const indexFile = path.join(EFFECTS, 'index.json'), index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
// The list also holds version 2 of each effect's code, for newer apps: the source is the same, so one entry is enough.
for (const entry of JSON.parse(text).effects.filter(e => e.engine === 1)) {
  const own = here.get(entry.id);
  if (own?.bundled || own?.native) { console.log(`${entry.id}: built into the app, left alone`); continue; }
  if (own && own.version >= entry.version) { console.log(`${entry.id}: already here`); continue; }
  const { manifest, glsl } = JSON.parse(await get(`api/effects/${entry.id}/source`));
  const full = { ...manifest, version: entry.version, bundled: false };
  checkManifest(full, glsl, textureFiles); checkOnline(full, glsl);
  // The list only covers the finished shader, so the source has to give exactly that.
  if (full.id !== entry.id || crypto.createHash('sha256').update(effectGlsl(full, glsl)).digest('hex') !== entry.glslSha256) throw new Error(`${entry.id}: the source does not match the list`);
  const mine = /[a-z]/i.test(full.title) ? names(full) : null;
  if (!mine || taken.some(([id, theirs]) => id !== full.id && theirs.some((n, i) => n === mine[i]))) { console.log(`${entry.id}: its title "${full.title}" is unusable or already used here, left out`); continue; }
  taken.push([full.id, mine]);
  const dir = path.join(EFFECTS, 'fx', entry.id);
  fs.mkdirSync(dir, { recursive: true });
  // Here the controls live in effect.glsl; an effect published in the older way gets its sliders moved there.
  const moved = migrateEffect(full, glsl), { params: _, ...file } = moved.manifest;
  fs.writeFileSync(path.join(dir, 'effect.json'), JSON.stringify(file, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'effect.glsl'), moved.glsl);
  if (!index.order.includes(entry.id)) { const at = index.order.indexOf('robot'); index.order.splice(at < 0 ? index.order.length : at, 0, entry.id); }
  console.log(`${entry.id}: version ${entry.version} copied`);
}
fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
writeAll();
