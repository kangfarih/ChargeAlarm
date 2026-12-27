// What makes an effect valid. No file access, so the Studio's server and the browser use it too.
import { resolveControls } from './params.mjs';
export const CATEGORIES = ['Magic', 'Weather', 'Alert', 'Retro', 'Other'];
export const ID = /^[a-z][a-z0-9]*$/;

/** Throws when an effect cannot be built. [textureFiles] are the pictures the apps carry. */
export function checkManifest(m, glsl, textureFiles) {
  if (!ID.test(m.id)) throw new Error(`bad effect id "${m.id}" (lowercase letters and digits)`);
  if (!Number.isInteger(m.version) || m.version < 1) throw new Error(`${m.id}: version must be a whole number from 1`);
  if (['water', 'danger'].includes(m.id) && m.bundled === false) throw new Error(`${m.id}: it is an alert default, so it must stay bundled`);
  if (!m.title) throw new Error(`${m.id}: missing title`);
  if (!Array.isArray(m.glow) || m.glow.length !== 3 || !m.glow.every(Number.isFinite)) throw new Error(`${m.id}: glow must be [r, g, b]`);
  // Controls declared in the code are checked as they are read; an older effect's sliders are checked here.
  let params;
  try { params = m.native ? [] : resolveControls(m, glsl).params; } catch (e) { throw new Error(`${m.id}: ${e.message}`); }
  const names = new Set(['speed', 'intensity']);
  for (const p of params) {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(p.name) || names.has(p.name)) throw new Error(`${m.id}: bad or repeated param "${p.name}"`);
    names.add(p.name);
    if (p.type === 'float' && (![p.min, p.max, p.default].every(Number.isFinite) || p.min >= p.max || p.default < p.min || p.default > p.max)) throw new Error(`${m.id}: param ${p.name} needs min < max and a default between them`);
  }
  const textures = m.textures || [];
  for (const t of textures) {
    if (!textureFiles.includes(t.file)) throw new Error(`${m.id}: texture ${t.file} is not in shared/textures`);
    if (!['repeat', 'mirror', 'clamp'].includes(t.wrap || 'repeat')) throw new Error(`${m.id}: unknown texture wrap "${t.wrap}"`);
  }
  if (textures.length > 2) throw new Error(`${m.id}: at most two textures`);
  if (!m.native && !new RegExp(`^vec4 ${m.id}\\(\\) \\{`, 'm').test(glsl)) throw new Error(`${m.id}: effect.glsl needs "vec4 ${m.id}() {"`);
}

/** Extra limits for effects that people make online. */
export function checkOnline(m, glsl) {
  if (typeof m.title !== 'string' || !m.title.trim() || m.title.length > 40) throw new Error('The name needs 1 to 40 characters.');
  if (!CATEGORIES.includes(m.category)) throw new Error(`Pick one of these categories: ${CATEGORIES.join(', ')}.`);
  if (resolveControls(m, glsl).params.length > 8) throw new Error('An effect can have at most 8 controls.');
  if (new TextEncoder().encode(glsl).length > 50_000) throw new Error('The shader is too long (50 KB at most).');
}

/** "Rain on glass" -> "rainonglass". Empty when nothing usable is left. */
export function idFromTitle(title) {
  return title.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 40);
}
