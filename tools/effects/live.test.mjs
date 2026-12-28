// node --test tools/effects/live.test.mjs
// Version 2 of an effect's code: the Android app sets the effect's own controls and picks its detail level.
import assert from 'node:assert/strict';
import test from 'node:test';
import { appControls, effectGlsl, effectGlslLive, kotlinEnum } from './assemble.mjs';
import { entryFor } from '../../web/lib/publishing.mjs';
import { resolveControls } from './params.mjs';

const CODE = `uniform float p_size; // @label("Size") @range(0.1, 2) @default(1) @step(0.05)
uniform vec2 p_pos;   // @label("Position") @range(0, 1) @default(0.5, 0.4)
uniform vec3 p_tint;  // @color @default(1, 0.5, 0.2)
uniform int p_mode;   // @options("Calm", "Wild") @default(1)
uniform bool p_glow;  // @default(true)
// @detail("Low", "High") @default(1)
vec4 fx() { return paint(p_tint * p_size, 1.0); }
`;
const m = { id: 'fx', title: 'Test', category: 'Other', version: 3, androidName: 'TEST' };

test('the app sets the own controls, Speed and Intensity stay fixed', () => {
  const code = effectGlslLive(m, CODE);
  assert.match(code, /^uniform float p_fx_size;$/m);
  assert.match(code, /^uniform vec2 p_fx_pos;$/m);
  assert.match(code, /^uniform bool p_fx_glow;$/m);
  assert.match(code, /^const float p_fx_speed = 1\.0;$/m);
  assert.match(code, /#if defined\(FX_DETAIL\) && FX_DETAIL < 2\n#define DETAIL FX_DETAIL\n#else\n#define DETAIL 1\n#endif/);
  // Version 1 keeps everything fixed, for apps that cannot set controls.
  assert.doesNotMatch(effectGlsl(m, CODE), /^uniform /m);
});

test('controls reach the app as lists of numbers', () => {
  const { params, detail } = appControls(m, CODE);
  assert.deepEqual(params.map(p => [p.name, p.type, p.default]), [
    ['size', 'float', [1]], ['pos', 'vec2', [0.5, 0.4]], ['tint', 'color', [1, 0.5, 0.2]], ['mode', 'choice', [1]], ['glow', 'bool', [1]],
  ]);
  assert.deepEqual(params[3].options, ['Calm', 'Wild']);
  assert.deepEqual(detail, { levels: ['Low', 'High'], default: 1 });
});

test('the catalog gets a second entry for new apps', () => {
  const { entry, entry2, code2 } = entryFor({ ...m, textures: [] }, CODE, Buffer.from('jpg'), 4);
  assert.equal(entry.engine, 1);
  assert.equal(entry2.engine, 2);
  assert.equal(entry2.glsl, 'fx2/fx-4.glsl');
  assert.equal(entry2.thumb, entry.thumb);
  assert.equal(entry2.params.length, 5);
  assert.notEqual(entry2.glslSha256, entry.glslSha256);
  assert.match(code2, /uniform float p_fx_size;/);
});

test('a built-in effect lists its controls for the app', () => {
  // load.mjs puts the controls from the code on the manifest, as here.
  const kotlin = kotlinEnum([{ ...m, ...resolveControls(m, CODE) }]);
  assert.match(kotlin, /controls = listOf\(EffectControl\("size", "Size", "float", 0\.1f, 2\.0f, 0\.05f, listOf\(1\.0f\)\)/);
  assert.match(kotlin, /EffectControl\("mode", "mode", "choice", 0\.0f, 1\.0f, 0\.01f, listOf\(1\.0f\), listOf\("Calm", "Wild"\)\)/);
  assert.match(kotlin, /detail = DetailLevels\(listOf\("Low", "High"\), 1\)/);
});

test('Shadertoy code with mainImage becomes the entry, with fragCoord from the bottom left', async () => {
  const { checkManifest } = await import('./rules.mjs');
  const toy = `void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;
    fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);
}
`;
  const t = { id: 'toy', title: 'Toy', category: 'Other', version: 1, glow: [0.5, 0.5, 0.5], textures: [] };
  checkManifest(t, toy, []);
  checkManifest({ ...t, bundled: true }, toy, []);   // built-in effects may use it too: the Mac reads the entry it becomes
  const code = effectGlsl(t, toy);
  assert.match(code, /^vec4 toy\(\) \{ vec2 mainImageCoord = vec2\(vUv\.x, 1\.0 - vUv\.y\) \* uSize; vec4 mainImageColor = vec4\(0\.0, 0\.0, 0\.0, 1\.0\);$/m);
  assert.match(code, /vec2 uv = mainImageCoord \/ vec3\(uSize, 1\.0\)\.xy;/);
  assert.match(code, /sin\(\(uTime \* p_toy_speed\)\)/);
  assert.match(code, /return \(paint\(mainImageColor\.rgb, mainImageColor\.a\) \* p_toy_intensity\); \}\s*$/);
  // An effect with its own entry is left as it is, even if it also has a mainImage.
  assert.doesNotMatch(effectGlsl(m, CODE + toy.replace(/fx/g, 'x')), /mainImageColor/);
});
