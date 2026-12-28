// node --test tools/effects/mainimage.test.mjs
// mainImage is the standard way to write an effect: how it becomes the engine's entry, and how older code is rewritten.
import assert from 'node:assert/strict';
import test from 'node:test';
import { effectGlsl, effectToMetal } from './assemble.mjs';
import { load } from './load.mjs';
import { toMainImage } from './mainimage.mjs';
import { checkManifest } from './rules.mjs';

const m = id => ({ id, title: id, category: 'Other', version: 1, glow: [0.5, 0.5, 0.5], textures: [] });

test('any parameter names, return; and lines that stay where the author wrote them', () => {
  const code = `float f(float x) { return x; }   /* a { in a comment */
void mainImage( out vec4 o,
                vec2 u )
{
    vec2 uv = u / iResolution.xy;
    if (uv.x < 0.1) { o = vec4(1.0); return; }
    o = vec4(uv, 0.0, 0.5); // }
}
float g() { return 1.0; }
`;
  const out = effectGlsl(m('named'), code).split('\n').slice(2);   // after the two built-in controls
  assert.match(out[1], /^vec4 named\(\) \{ vec2 mainImageCoord = .* vec4 mainImageColor = vec4\(0\.0, 0\.0, 0\.0, 1\.0\);$/);
  assert.equal(out[4], '    vec2 uv = mainImageCoord / vec3(uSize, 1.0).xy;');
  assert.match(out[5], /\{ mainImageColor = vec4\(1\.0\); return \(paint\(mainImageColor\.rgb, mainImageColor\.a\) \* p_named_intensity\); \}/);
  assert.match(out[7], /^return \(paint\(mainImageColor\.rgb, mainImageColor\.a\) \* p_named_intensity\); \}$/);
  assert.equal(out[8], 'float g() { return 1.0; }');
});

test("Shadertoy's textures read the right way up", () => {
  const code = 'void mainImage(out vec4 c, in vec2 p) {\n    c = texture(iChannel1, p / iResolution.xy);\n}\n';
  assert.match(effectGlsl(m('tex'), code), /texture\(uTex1, \(mainImageCoord \/ vec3\(uSize, 1\.0\)\.xy\) \* vec2\(1\.0, -1\.0\) \+ vec2\(0\.0, 1\.0\)\)/);
});

test('mainImage needs no name of its own, so the code fits any effect', () => {
  const code = 'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n    fragColor = vec4(1.0, 0.0, 0.0, 0.5);\n}\n';
  for (const id of ['red', 'another']) { checkManifest(m(id), code, []); assert.match(effectToMetal(m(id), code), new RegExp(`fragment float4 ${id}\\(`)); }
});

test('older code is rewritten into mainImage, returns and vUv included', () => {
  const old = `float b_helper(vec2 p) { return length(p); }
vec4 b() {
    float tall = uSize.y / uSize.x;
    vec2 p = vec2(vUv.x, vUv.y * tall);
    vec3 col = vec3(b_helper(p), 0.0, uTime);
    if (uLive > 0.5) return liveOut(mix(scr(vUv), col, 0.5), 1.0);
    return paint(col, 0.8);
}
`;
  const next = toMainImage('b', old);
  assert.equal(next, `float b_helper(vec2 p) { return length(p); }
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy;   // 0,0 is the top left
    float tall = iResolution.y / iResolution.x;
    vec2 p = vec2(uv.x, uv.y * tall);
    vec3 col = vec3(b_helper(p), 0.0, iTime);
    if (uLive > 0.5) { fragColor = vec4(mix(scr(uv), col, 0.5), 1.0); return; }
    fragColor = vec4(col, 0.8);
}
`);
  assert.equal(toMainImage('b', next), next);   // already standard: left alone
  // "vec2 uv = vUv" takes the new value; later vUv reads become uv.
  const withUv = 'vec4 c() {\n    vec2 uv = vUv, q = uv * 2.0;\n    return paint(vec3(vUv, 0.0), q.x);\n}\n';
  assert.equal(toMainImage('c', withUv), 'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n    vec2 uv = vec2(fragCoord.x, iResolution.y - fragCoord.y) / iResolution.xy, q = uv * 2.0;\n    fragColor = vec4(vec3(uv, 0.0), q.x);\n}\n');
  assert.throws(() => toMainImage('d', 'vec4 d() {\n    vec4 x = paint(vec3(1.0), 1.0);\n    return x;\n}\n'), /every return/);
});

test('the effects in effects/ are written with mainImage', () => {
  const left = load().effects.filter(e => !e.manifest.native && toMainImage(e.manifest.id, e.glsl) !== e.glsl).map(e => e.manifest.id);
  assert.deepEqual(left, [], 'run node tools/effects/to-mainimage.mjs');
});
