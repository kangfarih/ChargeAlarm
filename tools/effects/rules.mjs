// What makes an effect valid. No file access, so the Studio's server and the browser use it too.
import { resolveControls } from './params.mjs';
import { hasEntry, shadertoyStyle } from './assemble.mjs';
/** The categories a new database starts with. The admin changes them on the site's Admin page. */
export const CATEGORIES = ['Magic', 'Weather', 'Alert', 'Retro', 'Other'];
export const ID = /^[a-z][a-z0-9]*$/;

/**
 * Throws when an effect cannot be built. [textureFiles] are the pictures the apps carry. [unfinished] is for code
 * someone is still typing: its entry function may be missing for now.
 */
export function checkManifest(m, glsl, textureFiles, { unfinished = false } = {}) {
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
  if (!unfinished && !m.native && !hasEntry(m.id, glsl) && !shadertoyStyle(m.id, glsl)) {
    throw new Error(`${m.id}: the code needs Shadertoy's entry, "void mainImage(out vec4 fragColor, in vec2 fragCoord) {"`);
  }
}

/** Extra limits for effects that people make online. */
export function checkOnline(m, glsl) {
  if (typeof m.title !== 'string' || !m.title.trim() || m.title.length > 40) throw new Error('The name needs 1 to 40 characters.');
  // The admin keeps the categories on the site, so any name of theirs is fine; one that is gone counts as Other.
  if (typeof m.category !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} &'-]{0,23}$/u.test(m.category)) throw new Error('Pick a category.');
  if (resolveControls(m, glsl).params.length > 8) throw new Error('An effect can have at most 8 controls.');
  if (new TextEncoder().encode(glsl).length > 50_000) throw new Error('The shader is too long (50 KB at most).');
}

/** "Rain on glass" -> "rainonglass". Empty when nothing usable is left. */
export function idFromTitle(title) {
  return title.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 40);
}

/** Most rounds one loop may run, and loops inside loops together, in an effect people submit. */
export const LOOPS = { one: 64, nested: 256 };

/**
 * Code that would be too slow on a phone, in an effect people submit: loops without a fixed number of rounds,
 * or with too many. Gives { line, text } for each, with the line in the effect's own code. The admin's own
 * effects are not held to this.
 */
export function heavyCode(glsl) {
  // Comments become spaces, so positions and line numbers stay as they are.
  const code = String(glsl).replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, c => ' '.repeat(c.length));
  const lineAt = i => code.slice(0, i).split('\n').length;
  const problems = [], open = [];   // open: loops whose { } we are inside, as [brace depth, rounds]
  let depth = 0;
  const re = /\b(for|while|do)\b|[{}]/g;
  for (let m; (m = re.exec(code));) {
    if (m[0] === '{') { depth++; continue; }
    if (m[0] === '}') { depth--; while (open.length && open[open.length - 1][0] > depth) open.pop(); continue; }
    const line = lineAt(m.index);
    if (m[1] !== 'for') { problems.push({ line, text: `use a for loop with a fixed number of rounds instead of ${m[1]}` }); continue; }
    const head = /^for\s*\(([^;]*);([^;]*);([^)]*)\)/.exec(code.slice(m.index));
    const bound = head && /^\s*\w+\s*(<=?)\s*(\d+)\s*$/.exec(head[2]);
    const from = head && /=\s*(-?\d+)\s*$/.exec(head[1]);
    if (!bound) { problems.push({ line, text: `give the loop a fixed number of rounds, like i < ${LOOPS.one}` }); continue; }
    const rounds = Number(bound[2]) - (from ? Number(from[1]) : 0) + (bound[1] === '<=' ? 1 : 0);
    const inside = open.reduce((n, [, r]) => n * r, 1) * Math.max(rounds, 1);
    if (rounds > LOOPS.one) problems.push({ line, text: `this loop runs ${rounds} rounds; at most ${LOOPS.one}` });
    else if (inside > LOOPS.nested) problems.push({ line, text: `with the loops around it, this runs ${inside} rounds a pixel; at most ${LOOPS.nested}` });
    const after = code.slice(m.index + head[0].length).match(/^\s*\{/);
    if (after) open.push([depth + 1, Math.max(rounds, 1)]);
  }
  return problems;
}
