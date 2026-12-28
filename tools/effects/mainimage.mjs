// Rewrites an effect written as "vec4 <id>() { ... }" into the standard form, Shadertoy's
//   void mainImage(out vec4 fragColor, in vec2 fragCoord) { ... }
// so it copies straight into a Shadertoy-style previewer. Pure, so the Studio uses it too: it rewrites older code
// when it is opened. The rewrite keeps the picture the same: vUv becomes uv, worked out from fragCoord with the
// top left as 0,0 as before, and each "return paint(c, a)" or "return liveOut(c, a)" sets fragColor = vec4(c, a),
// which the engine turns back into paint(c, a) (liveOut does the same sum).
import { hasEntry, uncommented } from './assemble.mjs';

const TOP_LEFT = 'vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy';

function closing(s, open) { // index just after the bracket that closes the one at `open`, in uncommented text
  const o = s[open], c = { '(': ')', '{': '}' }[o];
  let d = 0;
  for (let i = open; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && --d === 0) return i + 1; }
  throw new Error('a bracket is not closed');
}

/** The code in the standard form, or the same code when it has no "vec4 <id>() {" (it may already be standard). */
export function toMainImage(id, glsl) {
  if (!hasEntry(id, glsl)) return glsl;
  const plain = uncommented(glsl), head = new RegExp(`^vec4 ${id}\\(\\) \\{`, 'm').exec(plain);
  if (/\bvoid\s+mainImage\s*\(/.test(plain)) throw new Error(`${id}: it already has a mainImage function`);
  const open = head.index + head[0].length - 1, end = closing(plain, open);
  let body = glsl.slice(open + 1, end - 1);
  const flat = () => uncommented(body);

  // Every way out of the entry has to be "return paint(...);" or "return liveOut(...);".
  const returns = [...flat().matchAll(/\breturn\b/g)].length;
  const outs = [];
  for (let m, re = /\breturn[ \t]+(paint|liveOut)\(/g; (m = re.exec(flat()));) {
    const args = m.index + m[0].length - 1, after = closing(flat(), args);
    if (!/^[ \t]*;/.test(flat().slice(after))) throw new Error(`${id}: a return does more than ${m[1]}(...)`);
    outs.push([m.index, after + flat().slice(after).indexOf(';') + 1, body.slice(args + 1, after - 1)]);
  }
  if (outs.length !== returns) throw new Error(`${id}: every return has to be paint(...) or liveOut(...)`);
  // From the last, so earlier positions stay right. The last statement needs no return; earlier ones keep theirs.
  const last = outs.length - 1, tail = flat().slice(outs[last][1]).trim();
  outs.forEach(([from, to, args], i) => {
    const set = `fragColor = vec4(${args});`;
    // A return on a line of its own becomes two statements; after "if (...)" on the same line it needs braces.
    const alone = !flat().slice(flat().lastIndexOf('\n', from - 1) + 1, from).trim();
    outs[i] = [from, to, i === last && !tail ? set : alone ? `${set} return;` : `{ ${set} return; }`];
  });
  for (const [from, to, text] of outs.reverse()) body = body.slice(0, from) + text + body.slice(to);

  // vUv (top left is 0,0) becomes uv, worked out from fragCoord.
  const code = flat();
  if (/\bvUv\b/.test(code)) {
    if (!/\buv\b/.test(code)) {
      const line = code.indexOf('\n');
      if (line < 0 || code.slice(0, line).trim()) throw new Error(`${id}: put the entry's first statement on its own line`);
      body = body.slice(0, line + 1) + `    vec2 uv = ${TOP_LEFT};   // 0,0 is the top left\n` + body.slice(line + 1).replace(/\bvUv\b/g, 'uv');
    } else {
      // "vec2 uv = vUv" is already there, and uv is never changed: it takes the new value, and vUv after it is uv.
      const decl = /\bvec2[ \t]+uv[ \t]*=[ \t]*vUv\b/.exec(code);
      const assigned = [...code.matchAll(/\buv[ \t]*[-+*/]?=(?!=)/g)].length;
      const at = decl ? decl.index + decl[0].length - 3 : -1;
      if (!decl || assigned !== 1 || /\bvUv\b/.test(code.slice(0, at))) throw new Error(`${id}: it uses both uv and vUv; rename one first`);
      body = body.slice(0, at) + TOP_LEFT + body.slice(at + 3).replace(/\bvUv\b/g, 'uv');
    }
  }
  // Shadertoy's names for the time and the screen size.
  body = body.replace(/\buTime\b/g, 'iTime').replace(/\buSize\.([xy])\b(?![xy])/g, 'iResolution.$1').replace(/\buSize\b/g, 'iResolution.xy');
  return glsl.slice(0, head.index) + 'void mainImage(out vec4 fragColor, in vec2 fragCoord) {' + body + glsl.slice(end - 1);
}
