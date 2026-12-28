#!/usr/bin/env node
// Copies what the database holds into effects/fx/: it is the main copy, and the repo is its backup.
//   node tools/effects/pull.mjs [address]          copy, then build the app code
//   node tools/effects/pull.mjs --check [address]  only say what would change
// An update of a built-in effect published online is copied too, with its picture, so the next app version ships it.
// A built-in effect missing here is restored from the database. An effect here that is newer is left alone.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EFFECTS, ROOT, load, titleToAndroid, titleToSwift } from './load.mjs';
import { writeAll } from './build.mjs';
import { effectGlsl } from './assemble.mjs';
import { checkManifest, checkOnline } from './rules.mjs';
import { migrateEffect } from './params.mjs';
import { toMainImage } from './mainimage.mjs';

const args = process.argv.slice(2), check = args.includes('--check');
const site = args.find(a => !a.startsWith('--')) || 'https://battery-alarm-effects-studio.vercel.app';
const PICTURES = path.join(ROOT, 'android/app/src/main/assets/thumbs');
const changes = [];
// The same key the Android app trusts.
const trusted = /"(MFkwEwYH[^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/com/farih/chargealarm/Catalog.kt'), 'utf8'))[1];
const fetched = async file => { const r = await fetch(`${site}/${file}`); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r; };
const get = async file => (await fetched(file)).text();
const bytes = async file => Buffer.from(await (await fetched(file)).arrayBuffer());
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const ORDER = ['id', 'title', 'category', 'version', 'bundled', 'androidName', 'swiftCase', 'textures', 'dimCenter', 'glow'];
const standard = (id, glsl) => { try { return toMainImage(id, glsl); } catch { return glsl; } };

/** Writes one effect into effects/fx/ the way the repo keeps it: controls in effect.glsl, the rest in effect.json. */
function save(full, glsl, picture) {
  const dir = path.join(EFFECTS, 'fx', full.id);
  fs.mkdirSync(dir, { recursive: true });
  // Here the controls live in effect.glsl; an effect published in the older way gets its sliders moved there.
  const moved = migrateEffect(full, glsl), { params: _, detail: __, ...file } = moved.manifest;
  if (file.bundled) delete file.bundled;          // the default
  if (file.version === 1) delete file.version;    // the default
  // In the order the repo's files have, so git shows only what changed.
  const ordered = Object.fromEntries([...ORDER.filter(k => k in file), ...Object.keys(file).filter(k => !ORDER.includes(k))].map(k => [k, file[k]]));
  fs.writeFileSync(path.join(dir, 'effect.json'), JSON.stringify(ordered, null, 2) + '\n');
  // The repo keeps effects in the standard mainImage form; an effect published in the older form is rewritten,
  // which keeps its picture.
  fs.writeFileSync(path.join(dir, 'effect.glsl'), standard(full.id, moved.glsl));
  if (picture) fs.writeFileSync(path.join(PICTURES, `${full.id}.jpg`), picture);
}

const [text, signature] = await Promise.all([get('catalog.json'), get('catalog.sig')]);
const key = crypto.createPublicKey({ key: Buffer.from(trusted, 'base64'), format: 'der', type: 'spki' });
if (!crypto.verify('sha256', Buffer.from(text), key, Buffer.from(signature, 'base64'))) throw new Error('the signature of the list is wrong, so nothing was copied');

const here = new Map(load({ skipMissing: true }).effects.map(e => [e.manifest.id, e.manifest]));
// Names have to be different in the apps' code too, or nothing here would build any more.
const names = m => [m.title, m.androidName || titleToAndroid(m.title), m.swiftCase || titleToSwift(m.title)];
const taken = [...here.values()].map(m => [m.id, names(m)]);
const textureFiles = fs.readdirSync(path.join(ROOT, 'shared/textures'));
const indexFile = path.join(EFFECTS, 'index.json'), index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
// The list also holds version 2 of each effect's code, for newer apps: the source is the same, so one entry is enough.
for (const entry of JSON.parse(text).effects.filter(e => e.engine === 1)) {
  const own = here.get(entry.id);
  if (own?.native) { console.log(`${entry.id}: drawn by the apps' own code, left alone`); continue; }
  if (own && own.version >= entry.version) { console.log(`${entry.id}: already here`); continue; }
  const { manifest, glsl } = JSON.parse(await get(`api/effects/${entry.id}/source`));
  // An update of a built-in effect keeps the apps' names for it, so alerts saved with it keep working.
  const builtIn = own?.bundled === true;
  const full = builtIn
    ? { ...manifest, version: entry.version, bundled: true, androidName: own.androidName, swiftCase: own.swiftCase }
    : { ...manifest, version: entry.version, bundled: false };
  checkManifest(full, glsl, textureFiles); checkOnline(full, glsl);
  // The list only covers the finished shader, so the source has to give exactly that.
  if (full.id !== entry.id || crypto.createHash('sha256').update(effectGlsl(full, glsl)).digest('hex') !== entry.glslSha256) throw new Error(`${entry.id}: the source does not match the list`);
  if (!builtIn) {
    const mine = /[a-z]/i.test(full.title) ? names(full) : null;
    if (!mine || taken.some(([id, theirs]) => id !== full.id && theirs.some((n, i) => n === mine[i]))) { console.log(`${entry.id}: its title "${full.title}" is unusable or already used here, left out`); continue; }
    taken.push([full.id, mine]);
  }
  // The app shows the picture of a built-in effect, so it comes too, checked against the list like the code.
  const picture = builtIn ? await bytes(entry.thumb) : null;
  if (picture && sha(picture) !== entry.thumbSha256) throw new Error(`${entry.id}: the picture does not match the list`);
  changes.push(`${entry.id}: version ${entry.version}${builtIn ? ' of a built-in effect' : ''}`);
  if (check) continue;
  save(full, glsl, picture);
  if (!index.order.includes(entry.id)) { const at = index.order.indexOf('robot'); index.order.splice(at < 0 ? index.order.length : at, 0, entry.id); }
  console.log(`${entry.id}: version ${entry.version} copied`);
}

// The built-in effects themselves, from the database. Normally the repo already has each of them; one that is
// missing here (a lost or deleted folder) is put back. The list does not cover these, so check the result in git.
const { builtIn: builtIns } = JSON.parse(await get('library.json'));
for (const [position, { manifest, glsl }] of builtIns.entries()) {
  if (here.has(manifest.id) || !manifest.androidName || !manifest.swiftCase) continue;
  checkManifest(manifest, glsl, textureFiles);
  changes.push(`${manifest.id}: built-in effect, restored`);
  if (check) continue;
  save({ ...manifest, bundled: true }, glsl, await bytes(`api/builtins/${manifest.id}.jpg`).catch(() => null));
  if (!index.order.includes(manifest.id)) index.order.splice(Math.min(position, index.order.length), 0, manifest.id);
  console.log(`${manifest.id}: restored from the database`);
}

if (check) {
  // In a GitHub workflow this shows as a warning on the run, without stopping it.
  const say = process.env.GITHUB_ACTIONS ? t => console.log(`::warning title=Effects in the Studio are newer::${t}`) : console.log;
  if (changes.length) say(`The database has ${changes.length} newer effect(s) than the repo: ${changes.join('; ')}. Run node tools/effects/pull.mjs and commit the result to ship them.`);
  else console.log('The repo has everything the database holds.');
} else {
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
  writeAll();
}
