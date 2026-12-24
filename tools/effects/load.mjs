// Reads and validates effects/. Node only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const EFFECTS = path.join(ROOT, 'effects');
const read = p => fs.readFileSync(p, 'utf8');

export function titleToAndroid(t) { return t.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''); }
export function titleToSwift(t) {
  const w = t.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ');
  return w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x[0].toLowerCase() + x.slice(1))).join('');
}

export function load() {
  const index = JSON.parse(read(path.join(EFFECTS, 'index.json')));
  const effects = index.order.map(id => {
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
    return { manifest, glsl: manifest.native ? '' : read(file) };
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
  for (const { manifest: m, glsl } of effects) {
    if (!/^[a-z][a-z0-9]*$/.test(m.id)) throw new Error(`bad effect id "${m.id}" (lowercase letters and digits)`);
    if (!Number.isInteger(m.version) || m.version < 1) throw new Error(`${m.id}: version must be a whole number from 1`);
    if (['water', 'danger'].includes(m.id) && m.bundled === false) throw new Error(`${m.id}: it is an alert default, so it must stay bundled`);
    if (!m.title) throw new Error(`${m.id}: missing title`);
    dup(seen.id, m.id, 'id'); dup(seen.s, m.swiftCase, 'Swift case'); dup(seen.t, m.title, 'title');
    if (!m.native) dup(seen.a, m.androidName, 'Android name');
    if (!Array.isArray(m.glow) || m.glow.length !== 3) throw new Error(`${m.id}: glow must be [r, g, b]`);
    const names = new Set(['speed', 'intensity']);
    for (const p of m.params) {
      if (!/^[a-z][a-zA-Z0-9]*$/.test(p.name) || names.has(p.name)) throw new Error(`${m.id}: bad or repeated param "${p.name}"`);
      names.add(p.name);
      if (![p.min, p.max, p.default].every(Number.isFinite) || p.min >= p.max || p.default < p.min || p.default > p.max) throw new Error(`${m.id}: param ${p.name} needs min < max and a default between them`);
    }
    for (const t of m.textures || []) {
      if (!fs.existsSync(path.join(ROOT, 'shared/textures', t.file))) throw new Error(`${m.id}: texture ${t.file} is not in shared/textures`);
      if (!['repeat', 'mirror', 'clamp'].includes(t.wrap || 'repeat')) throw new Error(`${m.id}: unknown texture wrap "${t.wrap}"`);
    }
    if ((m.textures || []).length > 2) throw new Error(`${m.id}: at most two textures`);
    if (!m.native && !new RegExp(`^vec4 ${m.id}\\(\\) \\{`, 'm').test(glsl)) throw new Error(`${m.id}: effect.glsl needs "vec4 ${m.id}() {"`);
  }
}
