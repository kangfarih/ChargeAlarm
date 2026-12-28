// Builds shader source from effects/. Pure functions, no Node APIs, so the web editor
// imports this same file and previews exactly what the apps will run.
import { resolveControls, stripDeclarations, TYPES } from './params.mjs';

export const BUILTIN_PARAMS = [
  { name: 'speed', label: 'Speed', type: 'float', min: 0.2, max: 3, step: 0.05, default: 1, note: 'Scales uTime' },
  { name: 'intensity', label: 'Intensity', type: 'float', min: 0.2, max: 1, step: 0.05, default: 1, note: 'Blends the finished effect with what is behind it' },
];

/** The effect with its controls read from its code (or, for an older effect, from its manifest). */
export function withControls(m, glsl) {
  if (m.native) return { ...m, params: [] };
  const { params, detail } = resolveControls(m, glsl);
  return { ...m, params, detail };
}

export function paramsOf(m) {
  const own = (m.params || []).map(p => ({ step: 0.01, type: 'float', ...p }));
  return [...BUILTIN_PARAMS, ...own];
}
export const paramUniform = (id, name) => `p_${id}_${name}`;

// The standard way to write an effect is Shadertoy's: void mainImage(out vec4 fragColor, in vec2 fragCoord), so code
// copies straight between the Studio and Shadertoy-style previewers. Its fragCoord counts pixels from the bottom
// left, as in Shadertoy, and fragColor is plain (not premultiplied) colour with its alpha as how much it covers.
// The engine still calls "vec4 <id>() {", which the apps' shared files and the Mac translation need, so the build
// turns mainImage into that function in place (below). Older effects that are written as vec4 <id>() keep working.
const MAIN_IMAGE = /^[ \t]*void[ \t\n]+mainImage[ \t\n]*\([ \t\n]*out[ \t\n]+vec4[ \t\n]+(\w+)[ \t\n]*,[ \t\n]*(?:in[ \t\n]+)?vec2[ \t\n]+(\w+)[ \t\n]*\)[ \t\n]*\{/m;
/** Comments become spaces of the same length, so positions and line numbers stay as they are. */
export const uncommented = s => String(s).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, c => c.replace(/[^\n]/g, ' '));
export const hasEntry = (id, glsl) => new RegExp(`^vec4 ${id}\\(\\) \\{`, 'm').test(glsl);
/** True for code whose entry is mainImage, with no "vec4 <id>() {" of its own. */
export const shadertoyStyle = (id, glsl) => !hasEntry(id, glsl) && MAIN_IMAGE.test(uncommented(glsl));

// Shadertoy's inputs, as this engine has them. iMouse has its y from the bottom, like fragCoord. Shadertoy's
// pictures are the right way up for coordinates from the bottom, so texture(iChannel0, p) reads uTex0 at p with
// y turned round; uTex0 and scr() read with 0,0 at the top left, as the rest of the engine does.
function SHADERTOY_INPUTS(s) {
  s = renameCalls(s, 'texture', args => {
    const m = /^\s*iChannel([01])\s*,([\s\S]*)$/.exec(args);
    return m ? `texture(uTex${m[1]}, (${m[2].trim()}) * vec2(1.0, -1.0) + vec2(0.0, 1.0))` : `texture(${args})`;
  });
  return s.replace(/\biResolution\b/g, 'vec3(uSize, 1.0)').replace(/\biTime\b/g, 'uTime')
    .replace(/\biFrame\b/g, 'int(uTime * 60.0)').replace(/\biMouse\b/g, 'vec4(uCursor.x, uSize.y - uCursor.y, 0.0, 0.0)')
    .replace(/\biChannel([01])\b/g, 'uTex$1');
}
const COLOR = 'mainImageColor', COORD = 'mainImageCoord';

/**
 * Turns mainImage into "vec4 <id>() {" where it stands, keeping every line where the author wrote it, so compile
 * errors point at their own lines. Its parameters become locals: fragCoord from the bottom left, and fragColor
 * starting as opaque black, so code that never sets alpha covers the screen as it does in Shadertoy.
 * "return;" and the end of the function return the colour through paint().
 */
function fromShadertoy(id, s) {
  s = SHADERTOY_INPUTS(s);
  const plain = uncommented(s), head = MAIN_IMAGE.exec(plain);
  const open = head.index + head[0].length - 1, close = matching(plain, open) - 1;
  const [, color, coord] = head;
  const rename = t => t.replace(new RegExp(`\\b${color}\\b`, 'g'), COLOR).replace(new RegExp(`\\b${coord}\\b`, 'g'), COORD);
  const out = `paint(${COLOR}.rgb, ${COLOR}.a)`;
  const body = rename(s.slice(open + 1, close)).replace(/\breturn[ \t]*;/g, `return ${out};`);
  const lines = '\n'.repeat((head[0].match(/\n/g) || []).length);
  const entry = `vec4 ${id}() { vec2 ${COORD} = vec2(vUv.x, 1.0 - vUv.y) * uSize; vec4 ${COLOR} = vec4(0.0, 0.0, 0.0, 1.0);${lines}`;
  return s.slice(0, head.index) + entry + body + `return ${out}; }` + s.slice(close + 1);
}

// The effect author writes p_speed; the file holds p_<id>_speed so effects never collide.
// keepLines leaves the declarations as empty lines, so compile errors keep the author's line numbers.
export function prepareEffect(manifest, glsl, keepLines = false) {
  const m = withControls(manifest, glsl);
  let s = stripDeclarations(glsl, keepLines);
  if (shadertoyStyle(m.id, glsl)) s = fromShadertoy(m.id, s);
  for (const p of paramsOf(m)) s = s.replace(new RegExp(`\\bp_${p.name}\\b`, 'g'), paramUniform(m.id, p.name));
  s = s.replace(/\buTime\b/g, `(uTime * ${paramUniform(m.id, 'speed')})`);
  // Scale the finished colour (premultiplied), so Intensity works the same in every effect.
  for (const fn of ['paint', 'liveOut']) s = renameCalls(s, fn, args => `(${fn}(${args}) * ${paramUniform(m.id, 'intensity')})`);
  return s;
}

const num = v => (Number.isInteger(v) ? v.toFixed(1) : String(v));
/** A control's value written as a GLSL (or, with metal, Metal) literal. */
function literal(p, v, metal = false) {
  const vec = n => (metal ? `float${n}` : `vec${n}`);
  if (p.type === 'vec2') return `${vec(2)}(${v.map(num).join(', ')})`;
  if (p.type === 'color') return `${vec(3)}(${v.map(num).join(', ')})`;
  if (p.type === 'choice') return String(v);
  if (p.type === 'bool') return v ? 'true' : 'false';
  return num(v);
}
const METAL_TYPES = { float: 'float', vec2: 'float2', color: 'float3', choice: 'int', bool: 'bool' };
// DETAIL is a define: each effect sets its own, so the shared files can hold many effects. In the app's own
// code (mode 'app') the app can pick the level with FX_DETAIL, which it puts in front of the file.
const detailDef = (m, level, mode) => {
  if (!m.detail) return '';
  const own = level ?? m.detail.default;
  return mode === 'app'
    ? `#undef DETAIL\n#if defined(FX_DETAIL) && FX_DETAIL < ${m.detail.levels.length}\n#define DETAIL FX_DETAIL\n#else\n#define DETAIL ${own}\n#endif\n`
    : `#undef DETAIL\n#define DETAIL ${own}\n`;
};

export const GLSL_UNIFORMS = `precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uTime, uStrength, uFade, uKind, uPercent, uLive;
uniform float uAmount;   // the intensity the user picked in the app, 1 = full
uniform vec2 uCursor;
uniform sampler2D uTex0, uTex1, uScreen;

in vec2 vUv;          // top-left origin
out vec4 fragColor;
`;

export const GLSL_MAIN = `void main() {
    vec4 fx = EFFECT() * uAmount;
#ifdef FX_ONLY
    fragColor = fx;   // the web renderer asks for the effect alone, as the Mac app draws it
#else
    // With a backdrop, this view is the whole picture: put the effect over it.
    // Over other apps, dim them first so the effect also shows on white screens.
    vec4 under = uLive > 0.5 ? vec4(scr(vUv), 1.0) : vec4(0.0, 0.0, 0.0, 0.75 * uFade);
    fragColor = fx + under * (1.0 - fx.a);
#endif
}
`;

// mode 'web': params are uniforms the editor sets. mode 'baked': params are constants. mode 'app': the effect's
// own controls are uniforms the Android app sets (version 2 of the code), Speed and Intensity stay constants,
// because the app applies them itself. m has its controls.
function paramDecls(m, mode, detail) {
  return paramsOf(m).map((p, i) => mode === 'web' || (mode === 'app' && i >= BUILTIN_PARAMS.length)
    ? `uniform ${TYPES[p.type]} ${paramUniform(m.id, p.name)};`
    : `const ${TYPES[p.type]} ${paramUniform(m.id, p.name)} = ${literal(p, p.default)};`).join('\n') + '\n' + detailDef(m, detail, mode);
}

/** The version of downloaded code whose controls the app sets live. Older apps only take version 1 (ENGINE). */
export const LIVE_ENGINE = 2;
/** One effect on its own for apps that set its controls: what a version 2 catalog download holds. */
export const effectGlslLive = (m, glsl) => paramDecls(withControls(m, glsl), 'app') + prepareEffect(m, glsl);

/** A control as the Android app reads it: every value as a list of numbers. */
export function appControl(p) {
  const d = p.default, values = Array.isArray(d) ? d : [typeof d === 'boolean' ? (d ? 1 : 0) : d];
  return { name: p.name, label: p.label || p.name, type: p.type, min: p.min ?? 0, max: p.max ?? 1, step: p.step ?? 0.01, default: values, options: p.options ?? [] };
}
/** The controls and detail levels of an effect, for the app. */
export function appControls(m, glsl) {
  const c = withControls(m, glsl);
  return { params: (c.params || []).map(appControl), detail: c.detail || null };
}

// The shared code around an effect. The app keeps these two halves and puts a downloaded effect between
// them; ENGINE goes up when a change here would break effects published for the old one.
export const ENGINE = 1;
export const engineHead = ({ common, platform, banner = '' }) => [banner, GLSL_UNIFORMS, common, '', platform, ''].join('\n');
export const engineMain = () => GLSL_MAIN;
/** One effect on its own, parameters baked in: what a catalog download holds. */
export const effectGlsl = (m, glsl) => paramDecls(withControls(m, glsl), 'baked') + prepareEffect(m, glsl);

// Everything after the "#version" line. `only` = one effect (web editor), else all of them.
// detail picks a detail level for the web editor; otherwise each effect gets its default.
export function assembleGlsl({ common, platform, effects, mode, banner = '', markStart = false, detail }) {
  const out = [banner, GLSL_UNIFORMS, common, '', platform, ''];
  for (const { manifest, glsl } of effects) {
    const m = withControls(manifest, glsl);
    out.push(`// ======== ${m.title.replace(/[\r\n]+/g, ' ')} (${m.id}) ========`, paramDecls(m, mode, detail) + (markStart ? '//@@EFFECT_START\n' : '') + prepareEffect(m, glsl, mode === 'web'), '');
  }
  out.push(GLSL_MAIN);
  return out.join('\n');
}

/**
 * The effect as GLSL ES 3.10 in the form Vulkan wants (uniforms in a block, locations on in and out), so the
 * server can check it with glslang, the reference compiler. 3.10 only adds to 3.00, so code that compiles for
 * the phones compiles here. [start] is the line before the effect's own code, to give errors its line numbers.
 */
export function checkSource({ common, platform, manifest, glsl, detail }) {
  const web = assembleGlsl({ common, platform, effects: [{ manifest, glsl }], mode: 'web', markStart: true, detail });
  const m = withControls(manifest, glsl);
  const head = ['precision highp float;', 'precision highp int;', '',
    'layout(std140, set = 0, binding = 0) uniform Engine {',
    '    vec2 uSize; float uTime, uStrength, uFade, uKind, uPercent, uLive, uAmount; vec2 uCursor;',
    ...paramsOf(m).map(p => `    ${TYPES[p.type]} ${paramUniform(m.id, p.name)};`), '};',
    'layout(set = 0, binding = 1) uniform sampler2D uTex0;', 'layout(set = 0, binding = 2) uniform sampler2D uTex1;',
    'layout(set = 0, binding = 3) uniform sampler2D uScreen;', '',
    'layout(location = 0) in vec2 vUv;', 'layout(location = 0) out vec4 fragColor;', ''].join('\n');
  if (!web.includes(GLSL_UNIFORMS)) throw new Error('the engine head changed; update checkSource');
  const body = web.replace(GLSL_UNIFORMS, head).split('\n')
    .map(l => (/^uniform (?:float|vec2|vec3|int|bool) p_\w+;$/.test(l) ? '' : l)).join('\n');
  const source = `#version 310 es\n#define EFFECT ${m.id}\n${body}`;
  return { source, start: source.split('\n').findIndex(l => l.startsWith('//@@EFFECT_START')) + 1 };
}

// ---------------------------------------------------------------- Metal

function matching(s, open) { // index just after the bracket that closes the one at `open`
  const [o, c] = [s[open], { '(': ')', '{': '}', '[': ']' }[s[open]]];
  let d = 0;
  for (let i = open; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && --d === 0) return i + 1; }
  throw new Error('unbalanced ' + o);
}

function renameCalls(s, name, fn) { // rewrite every name( ... ) call; fn gets the argument text
  let out = '', i = 0;
  const re = new RegExp(`\\b${name}\\(`, 'g');
  for (let m; (m = re.exec(s));) {
    const open = m.index + name.length, end = matching(s, open);
    out += s.slice(i, m.index) + fn(s.slice(open + 1, end - 1));
    i = end; re.lastIndex = end;
  }
  return out + s.slice(i);
}

function topLevelCommas(args) {
  let d = 0, n = 0;
  for (const ch of args) { if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d--; else if (ch === ',' && d === 0) n++; }
  return n;
}

export function glslToMetal(src) {
  let s = src;
  s = s.replace(/\b(vec|ivec|uvec|bvec)([234])\b/g, (_, k, n) => ({ vec: 'float', ivec: 'int', uvec: 'uint', bvec: 'bool' }[k]) + n);
  s = s.replace(/\bmat([234])\b/g, 'float$1x$1');
  s = renameCalls(s, 'atan', a => (topLevelCommas(a) ? `atan2(${a})` : `atan(${a})`));
  s = s.replace(/\bmod\(/g, 'glmod(').replace(/\binversesqrt\(/g, 'rsqrt(');
  // Global arrays: const T NAME[N] = T[N](...);  ->  constant T NAME[N] = {...};
  s = s.replace(/^const (\w+) (\w+)\[(\d+)\] = \1\[\3\]\(([\s\S]*?)\);/gm, 'constant $1 $2[$3] = {$4};');
  s = s.replace(/^const (float|int|float\d) /gm, 'constant $1 ');
  return s;
}

// Splits "type id() { ... }" out of an effect file: [before, entry, after].
function splitEntry(id, text) {
  const m = new RegExp(`^vec4 ${id}\\(\\) \\{`, 'm').exec(text);
  if (!m) throw new Error(`effect ${id}: no "vec4 ${id}() {" entry function`);
  const open = m.index + m[0].length - 1;
  return [text.slice(0, m.index), text.slice(open, matching(text, open)), text.slice(matching(text, open))];
}

const UNIFORMS = { uTime: 'u.time', uSize: 'u.size', uStrength: 'u.strength', uFade: 'u.fade', uKind: 'u.kind', uPercent: 'u.percent', uLive: 'u.live', uCursor: 'u.cursor', vUv: 'in.uv' };
const WRAP = { repeat: 'repeat', mirror: 'mirrored_repeat', clamp: 'clamp_to_edge' };

export function effectToMetal(manifest, glsl) {
  const m = withControls(manifest, glsl);
  const text = prepareEffect(m, glsl);
  const [before, entry, after] = splitEntry(m.id, text);
  const code = t => t.replace(/\/\/.*$/gm, '');
  const bad = [...(code(before) + code(after)).matchAll(/\b(uTime|uSize|uStrength|uFade|uKind|uPercent|uLive|uCursor|vUv|uTex[01]|uScreen)\b/g)];
  if (bad.length) throw new Error(`effect ${m.id}: helper functions may not read ${bad[0][1]}; pass it in as an argument`);
  let body = glslToMetal(entry);
  for (const [k, v] of Object.entries(UNIFORMS)) body = body.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
  body = body.replace(/\bpaint\(/g, 'paint(u, ').replace(/\bliveOut\(/g, 'liveOut(u, ')
    .replace(/\bblurScr\(/g, 'blurScr(s, u.size, ').replace(/\bscr\(/g, 'scr(s, ');
  body = body.replace(/\btexture\(uTex([01]),/g, 't$1.sample(smp$1,').replace(/\btexture\(uScreen,/g, 's.sample(clampS,');
  const tex = m.textures || [];
  const args = tex.map((_, i) => `texture2d<float> t${i} [[texture(${i})]]`);
  const smp = tex.map((t, i) => `    constexpr sampler smp${i}(address::${WRAP[t.wrap || 'repeat']}, filter::linear);`);
  const sig = `fragment float4 ${m.id}(V in [[stage_in]], constant U& u [[buffer(0)]], ${[...args, 'texture2d<float> s [[texture(2)]]'].join(', ')})`;
  const params = paramsOf(m).map(p => `constant ${METAL_TYPES[p.type]} ${paramUniform(m.id, p.name)} = ${literal(p, p.default, true)};`).join('\n') + (m.detail ? '\n' + detailDef(m).trimEnd() : '');
  const head = body.replace(/^\{/, `{\n${smp.join('\n')}${smp.length ? '\n' : ''}`);
  return `${params}\n${glslToMetal(before)}${sig} ${head}${glslToMetal(after)}`;
}

export const METAL_HEAD = `#include <metal_stdlib>
using namespace metal;

struct U { float2 size; float time; float strength; float fade; float kind; float percent; float live; float2 cursor; };
struct V { float4 pos [[position]]; float2 uv; };

vertex V vmain(uint id [[vertex_id]]) {
    float2 p = float2((id << 1) & 2, id & 2);
    V v; v.pos = float4(p * 2 - 1, 0, 1); v.uv = float2(p.x, 1 - p.y); return v;
}

constexpr sampler clampS(address::clamp_to_edge, filter::linear);

// GLSL's mod() is floor-based; Metal's fmod() is not.
float glmod(float x, float y) { return x - y * floor(x / y); }
float2 glmod(float2 x, float y) { return x - y * floor(x / y); }
float2 glmod(float2 x, float2 y) { return x - y * floor(x / y); }
float3 glmod(float3 x, float y) { return x - y * floor(x / y); }
`;

export function assembleMetal({ common, platformMetal, effects }) {
  const out = [METAL_HEAD, glslToMetal(common), '', platformMetal];
  for (const { manifest: m, glsl } of effects) {
    if (m.native) continue;
    out.push(`// ======== ${m.title} (${m.id}) ========`, effectToMetal(m, glsl));
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- Kotlin and Swift lists

const kf = v => `${num(v)}f`;
const kotlinControl = c => `EffectControl(${JSON.stringify(c.name)}, ${JSON.stringify(c.label)}, ${JSON.stringify(c.type)}, ${kf(c.min)}, ${kf(c.max)}, ${kf(c.step)}, listOf(${c.default.map(kf).join(', ')})${c.options.length ? `, listOf(${c.options.map(o => JSON.stringify(o)).join(', ')})` : ''})`;

export function kotlinEnum(list) {
  const rows = list.filter(m => !m.native).map(m => {
    const tex = (m.textures || []).map(t => JSON.stringify(t.file)).join(', ');
    const mirror = (m.textures || []).some(t => t.wrap === 'mirror');
    const args = [`key = ${JSON.stringify(m.androidName)}`, `shader = ${JSON.stringify(m.id)}`, `title = ${JSON.stringify(m.title)}`,
      `category = ${JSON.stringify(m.category)}`, `version = ${m.version}`,
      tex ? `textures = listOf(${tex})` : '', mirror ? 'mirrorTextures = true' : '', m.dimCenter ? 'dimCenter = true' : '',
      m.params?.length ? `controls = listOf(${m.params.map(p => kotlinControl(appControl(p))).join(', ')})` : '',
      m.detail ? `detail = DetailLevels(listOf(${m.detail.levels.map(l => JSON.stringify(l)).join(', ')}), ${m.detail.default})` : ''].filter(Boolean);
    return `    ScreenEffect(${args.join(', ')}),`;
  });
  return `// GENERATED by tools/effects/build.mjs from effects/. Do not edit: edit effects/ and run the build.
package com.farih.chargealarm

/** The effects built into the app. Their code is in assets/effects.glsl. */
val builtInEffects: List<ScreenEffect> = listOf(
${rows.join('\n')}
)
`;
}

export function swiftEnum(list, metal) {
  const cases = list.map(m => `    case ${m.swiftCase} = ${JSON.stringify(m.title)}`).join('\n');
  const shaderName = list.map(m => `        case .${m.swiftCase}: ${m.native ? 'return nil' : `return ${JSON.stringify(m.id)}`}`).join('\n');
  const tex = list.filter(m => (m.textures || []).length).map(m => `        case .${m.swiftCase}: return [${m.textures.map(t => JSON.stringify(t.file.replace(/\.\w+$/, ''))).join(', ')}]`).join('\n');
  const glow = list.map(m => `        case .${m.swiftCase}: return (${m.glow.map(num).join(', ')})`).join('\n');
  return `// GENERATED by tools/effects/build.mjs from effects/. Do not edit: edit effects/ and run the build.
import SwiftUI

enum ScreenEffect: String, Codable, CaseIterable, Identifiable {
${cases}
    var id: String { rawValue }

    /// Name of the Metal function, or nil when the effect is drawn in Swift.
    var shaderName: String? {
        switch self {
${shaderName}
        }
    }

    /// Texture files (without extension) bound to texture slots 0, 1.
    var textureFiles: [String] {
        switch self {
${tex}
        default: return []
        }
    }

    /// Colour of the plain glow used when Metal cannot be used.
    var glowRGB: (Double, Double, Double) {
        switch self {
${glow}
        }
    }
}

enum GeneratedShaders {
    static let source = """
${metal.replace(/\\/g, '\\\\').split('\n').map(l => (l ? '    ' + l : l)).join('\n')}
    """
}
`;
}
