// Reads and validates effects/. Node only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifest } from './rules.mjs';
import { resolveControls } from './params.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const EFFECTS = path.join(ROOT, 'effects');
const read = p => fs.readFileSync(p, 'utf8');

export function titleToAndroid(t) { return t.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''); }
export function titleToSwift(t) {
  const w = t.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ');
  return w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x[0].toLowerCase() + x.slice(1))).join('');
}

/** skipMissing: leave out an effect whose folder is gone, for pull.mjs, which puts it back. The build never does. */
export function load({ skipMissing = false } = {}) {
  const index = JSON.parse(read(path.join(EFFECTS, 'index.json')));
  const effects = index.order.filter(id => !skipMissing || fs.existsSync(path.join(EFFECTS, 'fx', id, 'effect.json'))).map(id => {
    const dir = path.join(EFFECTS, 'fx', id);
    const manifest = JSON.parse(read(path.join(dir, 'effect.json')));
    if (manifest.id !== id) throw new Error(`fx/${id}/effect.json has id "${manifest.id}"`);
    manifest.androidName ||= titleToAndroid(manifest.title);
    manifest.swiftCase ||= titleToSwift(manifest.title);
    manifest.params ||= [];
    manifest.category ||= 'Other';
    manifest.glow ||= [0.9, 0.1, 0.1];
    manifest.version ||= 1;           // raised by publish.mjs when a published effect changes
    manifest.bundled ??= true;        // false: published online only, not compiled into the apps
    const file = path.join(dir, 'effect.glsl');
    const glsl = manifest.native ? '' : read(file);
    // The controls are declared in effect.glsl; manifest.params is only a copy for whoever reads the manifest.
    try { if (!manifest.native) Object.assign(manifest, resolveControls(manifest, glsl)); } catch (e) { throw new Error(`fx/${id}/effect.glsl ${e.message}`); }
    return { manifest, glsl };
  });
  validate(effects);
  return {
    common: read(path.join(EFFECTS, 'lib/common.glsl')),
    platform: read(path.join(EFFECTS, 'lib/platform.glsl')),
    platformMetal: read(path.join(EFFECTS, 'lib/platform.metal')),
    effects,
  };
}

function validate(effects) {
  const seen = { id: new Set(), a: new Set(), s: new Set(), t: new Set() };
  const dup = (set, v, what) => { if (set.has(v)) throw new Error(`two effects share ${what} "${v}"`); set.add(v); };
  const textureFiles = fs.readdirSync(path.join(ROOT, 'shared/textures'));
  for (const { manifest: m, glsl } of effects) {
    checkManifest(m, glsl, textureFiles);
    dup(seen.id, m.id, 'id'); dup(seen.s, m.swiftCase, 'Swift case'); dup(seen.t, m.title, 'title');
    if (!m.native) dup(seen.a, m.androidName, 'Android name');
  }
}
