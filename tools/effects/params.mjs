// The controls of an effect, declared in its own shader code. Pure functions, no Node APIs, so the
// website, the Effect Studio and the build all read an effect the same way.
//
//   uniform float p_size;   // @label("Size") @range(0.6, 1.4) @default(1.0) @step(0.01)
//   uniform vec2  p_offset; // @label("Position") @range(-0.5, 0.5) @default(-0.12, 0.15)
//   uniform vec3  p_tint;   // @color @default(1.0, 0.55, 0.2)
//   uniform int   p_shape;  // @options("Flat", "Diagonal") @default(1)
//   uniform bool  p_stars;  // @default(true)
//   // @detail("Low", "Medium", "High") @default(2)
//
// The code uses them as p_size and so on. A file without any declarations is an older effect whose sliders
// are in its manifest; it keeps working as before.

/** Control types: what a control is, and the GLSL type it has in the shader. */
export const TYPES = { float: 'float', vec2: 'vec2', color: 'vec3', choice: 'int', bool: 'bool' };
export const RESERVED = ['speed', 'intensity'];
export const NAME = /^[a-z][a-zA-Z0-9]*$/;

const DECL = /^[ \t]*uniform[ \t]+(float|vec2|vec3|int|bool)[ \t]+p_([A-Za-z0-9_]+)[ \t]*;[ \t]*(?:\/\/(.*))?$/;
const DETAIL = /^[ \t]*\/\/[ \t]*@detail\b(.*)$/;
const ANY_UNIFORM = /^[ \t]*uniform\b/;

/** Reads "@name(args) @name ..." from a comment. Throws on anything it does not understand. */
function annotations(text) {
  const out = {};
  let rest = (text || '').trim();
  while (rest) {
    const m = /^@([a-z]+)[ \t]*/.exec(rest);
    if (!m) throw new Error('write each setting as @name(...), for example @range(0.0, 1.0)');
    const key = m[1];
    rest = rest.slice(m[0].length);
    let args = null;
    if (rest.startsWith('(')) {
      let i = 1, quoted = false;
      for (; i < rest.length; i++) {
        if (rest[i] === '"') quoted = !quoted;
        else if (rest[i] === ')' && !quoted) break;
      }
      if (i >= rest.length) throw new Error(`@${key}( has no closing bracket`);
      args = splitArgs(rest.slice(1, i), key);
      rest = rest.slice(i + 1).trimStart();
    }
    if (Object.hasOwn(out, key)) throw new Error(`@${key} is there twice`);
    out[key] = args;
  }
  return out;
}

function splitArgs(text, key) {
  const parts = [];
  let cur = '', quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (ch === ',' && !quoted) { parts.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim() || parts.length) parts.push(cur);
  return parts.map(p => {
    const t = p.trim();
    if (/^"[^"]*"$/.test(t)) return t.slice(1, -1);
    if (t === 'true' || t === 'false') return t === 'true';
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return Number(t);
    throw new Error(`@${key}: "${t}" is not a number, true/false or "text"`);
  });
}

const KNOWN = { float: ['label', 'range', 'default', 'step'], vec2: ['label', 'range', 'default', 'step'], color: ['label', 'color', 'default'], choice: ['label', 'options', 'default'], bool: ['label', 'default'] };
const nums = (a, n, what) => {
  if (!Array.isArray(a) || a.length !== n || !a.every(Number.isFinite)) throw new Error(`${what} needs ${n} number${n > 1 ? 's' : ''}`);
  return a;
};

function control(glslType, name, notes) {
  const a = annotations(notes);
  const type = glslType === 'vec3' ? 'color' : glslType === 'int' ? 'choice' : glslType;
  if (glslType === 'vec3' && !('color' in a)) throw new Error('a vec3 control is a colour: add @color');
  if (glslType === 'int' && !a.options) throw new Error('an int control is a choice: add @options("First", "Second")');
  for (const k of Object.keys(a)) if (!KNOWN[type].includes(k)) throw new Error(`@${k} does not fit a ${glslType} control`);
  const label = a.label ? a.label[0] : name;
  if (typeof label !== 'string' || !label.trim() || label.length > 40) throw new Error('@label needs a text of 1 to 40 characters');
  const p = { name, label, type };
  if (type === 'float' || type === 'vec2') {
    if (!a.range) throw new Error('add @range(lowest, highest)');
    [p.min, p.max] = nums(a.range, 2, '@range');
    if (!(p.min < p.max)) throw new Error('@range needs the lowest value first');
    p.step = a.step ? nums(a.step, 1, '@step')[0] : 0.01;
    if (!(p.step > 0)) throw new Error('@step must be above 0');
    const inside = v => v >= p.min && v <= p.max;
    if (type === 'float') {
      p.default = a.default ? nums(a.default, 1, '@default')[0] : p.min;
      if (!inside(p.default)) throw new Error('@default must be inside @range');
    } else {
      const mid = (p.min + p.max) / 2;
      p.default = a.default ? nums(a.default, 2, '@default') : [mid, mid];
      if (!p.default.every(inside)) throw new Error('@default must be inside @range');
    }
  } else if (type === 'color') {
    if (a.color && a.color.length) throw new Error('@color takes no values; put the colour in @default(r, g, b)');
    p.default = a.default ? nums(a.default, 3, '@default') : [1, 1, 1];
    if (!p.default.every(v => v >= 0 && v <= 1)) throw new Error('colour values go from 0.0 to 1.0');
  } else if (type === 'choice') {
    p.options = a.options;
    if (p.options.length < 2 || p.options.length > 8 || !p.options.every(o => typeof o === 'string' && o.trim() && o.length <= 30)) throw new Error('@options needs 2 to 8 names of up to 30 characters, in quotes');
    p.default = a.default ? nums(a.default, 1, '@default')[0] : 0;
    if (!Number.isInteger(p.default) || p.default < 0 || p.default >= p.options.length) throw new Error(`@default is the number of the option, from 0 to ${p.options.length - 1}`);
  } else {
    if (a.default && (a.default.length !== 1 || typeof a.default[0] !== 'boolean')) throw new Error('@default is true or false');
    p.default = a.default ? a.default[0] : false;
  }
  return p;
}

function detailOf(notes) {
  const a = annotations(notes);
  for (const k of Object.keys(a)) if (!['detail', 'default'].includes(k)) throw new Error(`@${k} does not fit @detail`);
  const levels = a.detail;
  if (!levels || levels.length < 2 || levels.length > 4 || !levels.every(l => typeof l === 'string' && l.trim() && l.length <= 20)) throw new Error('@detail needs 2 to 4 names, lowest first, like @detail("Low", "High")');
  const def = a.default ? nums(a.default, 1, '@default')[0] : levels.length - 1;
  if (!Number.isInteger(def) || def < 0 || def >= levels.length) throw new Error(`@default is the number of the level, from 0 to ${levels.length - 1}`);
  return { levels, default: def };
}

/**
 * Reads the declarations. Never throws: problems come back as { line, text } with the line number in the
 * effect's own code. `declared` is false for an older effect with no declarations at all.
 */
export function readControls(glsl) {
  const params = [], errors = [];
  let detail = null, declared = false;
  const lines = String(glsl ?? '').split('\n');
  lines.forEach((l, i) => {
    const line = i + 1, fail = text => errors.push({ line, text });
    const d = DECL.exec(l);
    if (d) {
      declared = true;
      const [, type, name, notes] = d;
      if (!NAME.test(name)) return fail(`p_${name}: control names are letters and digits, starting with a small letter`);
      if (RESERVED.includes(name)) return fail(`p_${name} is built in; pick another name`);
      if (params.some(p => p.name === name)) return fail(`p_${name} is declared twice`);
      try { params.push(control(type, name, notes)); } catch (e) { fail(`p_${name}: ${e.message}`); }
      return;
    }
    const det = DETAIL.exec(l);
    if (det) {
      declared = true;
      if (detail) return fail('@detail is there twice');
      try { detail = detailOf('@detail' + det[1]); } catch (e) { fail(e.message); }
      return;
    }
    if (ANY_UNIFORM.test(l)) fail('only controls can be uniforms here, like: uniform float p_size; // @range(0.5, 2.0) @default(1.0)');
  });
  return { declared, params, detail, errors };
}

/** Like readControls, but throws the first problem. */
export function controlsOf(glsl) {
  const r = readControls(glsl);
  if (r.errors.length) throw new Error(`line ${r.errors[0].line}: ${r.errors[0].text}`);
  return r;
}

/** An older slider from a manifest, in the shape of a control. */
export const legacyParam = p => ({ ...p, type: 'float', step: Number.isFinite(p?.step) && p.step > 0 ? p.step : 0.01 });

/**
 * The effect's own controls: what the code declares, or for an older effect without declarations, the
 * sliders in its manifest. Throws on a bad declaration.
 */
export function resolveControls(m, glsl) {
  const r = controlsOf(glsl);
  if (r.declared) return { params: r.params, detail: r.detail };
  return { params: (m?.params || []).map(legacyParam), detail: null };
}

/** The code without its declarations. keepLines leaves an empty line in place, so line numbers stay. */
export function stripDeclarations(glsl, keepLines = false) {
  const lines = String(glsl).split('\n');
  const keep = [];
  for (const l of lines) {
    if (DECL.test(l) || DETAIL.test(l)) { if (keepLines) keep.push(''); }
    else keep.push(l);
  }
  return keep.join('\n');
}

const lit = v => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const quote = s => `"${s}"`;

/** The declaration line of a control, as the Studio writes it. */
export function declarationLine(p) {
  const type = p.type || 'float', notes = [];
  if (p.label && p.label !== p.name) notes.push(`@label(${quote(p.label)})`);
  if (type === 'float' || type === 'vec2') notes.push(`@range(${lit(p.min)}, ${lit(p.max)})`);
  if (type === 'color') notes.push('@color');
  if (type === 'choice') notes.push(`@options(${p.options.map(quote).join(', ')})`);
  const d = p.default;
  if (type === 'float') notes.push(`@default(${lit(d)})`);
  else if (type === 'vec2' || type === 'color') notes.push(`@default(${d.map(lit).join(', ')})`);
  else if (type === 'choice') notes.push(`@default(${d})`);
  else notes.push(`@default(${d ? 'true' : 'false'})`);
  if ((type === 'float' || type === 'vec2') && p.step && p.step !== 0.01) notes.push(`@step(${p.step})`);
  return `uniform ${TYPES[type]} p_${p.name}; // ${notes.join(' ')}`;
}

/** An older effect, moved to declarations in its code: the manifest keeps no params. Others come back as they are. */
export function migrateEffect(manifest, glsl) {
  const { params = [], ...rest } = manifest || {};
  if (readControls(glsl).declared || !params.length) return { manifest: { ...rest, params: [] }, glsl, changed: false };
  const head = params.map(p => declarationLine(legacyParam(p))).join('\n') + '\n';
  return { manifest: { ...rest, params: [] }, glsl: head + glsl, changed: true };
}

// ---------------------------------------------------------------- edits the Studio makes in the code

const findLine = (lines, name) => lines.findIndex(l => { const d = DECL.exec(l); return d && d[2] === name; });

/** Adds a new slider at the top of the code, after the other declarations. */
export function addControl(glsl, name, type = 'float') {
  if (!NAME.test(name) || RESERVED.includes(name)) throw new Error('Use letters and digits, starting with a small letter.');
  const lines = String(glsl).split('\n');
  if (findLine(lines, name) >= 0) throw new Error(`There is already a control p_${name}.`);
  const p = { name, label: name, type, min: 0, max: 1, step: 0.01,
    default: { float: 0.5, vec2: [0.5, 0.5], color: [1, 1, 1], choice: 0, bool: false }[type], options: ['First', 'Second'] };
  let at = 0;
  lines.forEach((l, i) => { if (DECL.test(l) || DETAIL.test(l)) at = i + 1; });
  lines.splice(at, 0, declarationLine(p));
  return lines.join('\n');
}

export function removeControl(glsl, name) {
  const lines = String(glsl).split('\n'), i = findLine(lines, name);
  if (i >= 0) lines.splice(i, 1);
  return lines.join('\n');
}

/** Writes a value into the control's @default(...), keeping the rest of its line. */
export function setDefault(glsl, name, value) {
  const lines = String(glsl).split('\n'), i = findLine(lines, name);
  if (i < 0) return glsl;
  const p = readControls(lines[i]).params[0];
  if (!p) return glsl;
  const text = p.type === 'float' ? lit(value) : p.type === 'vec2' || p.type === 'color' ? value.map(lit).join(', ')
    : p.type === 'choice' ? String(value) : value ? 'true' : 'false';
  const l = lines[i];
  lines[i] = /@default\([^)]*\)/.test(l) ? l.replace(/@default\([^)]*\)/, `@default(${text})`) : `${l.replace(/\s+$/, '')} @default(${text})`;
  return lines.join('\n');
}
