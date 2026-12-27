// node --test tools/effects/params.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { effectGlsl } from './assemble.mjs';
import { addControl, declarationLine, migrateEffect, readControls, removeControl, resolveControls, setDefault, stripDeclarations } from './params.mjs';

const CODE = `uniform float p_tilt;   // @label("Tilt (radians)") @range(0.0, 1.57) @default(1.13)
uniform vec2  p_offset; // @label("Position") @range(-0.5, 0.5) @default(-0.12, 0.15)
uniform vec3  p_tint;   // @color @default(1.0, 0.55, 0.2)
uniform int   p_shape;  // @options("Flat", "Diagonal") @default(1)
uniform bool  p_stars;  // @default(true)
// @detail("Low", "Medium", "High") @default(1)
vec4 fx() { return paint(p_tint, 1.0); }
`;

test('reads every kind of control and the detail levels', () => {
  const r = readControls(CODE);
  assert.deepEqual(r.errors, []);
  assert.equal(r.declared, true);
  assert.deepEqual(r.params.map(p => [p.name, p.type, p.default]), [
    ['tilt', 'float', 1.13], ['offset', 'vec2', [-0.12, 0.15]], ['tint', 'color', [1, 0.55, 0.2]], ['shape', 'choice', 1], ['stars', 'bool', true],
  ]);
  assert.equal(r.params[0].label, 'Tilt (radians)');
  assert.deepEqual(r.params[3].options, ['Flat', 'Diagonal']);
  assert.deepEqual(r.detail, { levels: ['Low', 'Medium', 'High'], default: 1 });
});

test('says what is wrong, on the right line', () => {
  const r = readControls('vec4 fx() {}\nuniform float p_x; // @range(1.0, 0.0)\nuniform vec3 p_c;\nuniform float uOther;\nuniform float p_speed; // @range(0.0, 1.0)');
  assert.deepEqual(r.errors.map(e => e.line), [2, 3, 4, 5]);
  assert.match(r.errors[0].text, /lowest value first/);
  assert.match(r.errors[1].text, /@color/);
  assert.match(r.errors[3].text, /built in/);
  assert.match(readControls('uniform float p_x; // @range(0.0, 1.0) @default(2.0)').errors[0].text, /inside @range/);
  assert.match(readControls('uniform int p_x; // @options("A", "B") @default(2)').errors[0].text, /from 0 to 1/);
  assert.match(readControls('uniform float p_x; // @range(0.0, 1.0) @wobble').errors[0].text, /@wobble/);
});

test('an older effect keeps the sliders of its manifest', () => {
  const m = { params: [{ name: 'size', label: 'Size', min: 0.6, max: 1.4, default: 1 }] };
  assert.deepEqual(resolveControls(m, 'vec4 fx() {}').params, [{ name: 'size', label: 'Size', min: 0.6, max: 1.4, default: 1, type: 'float', step: 0.01 }]);
  // Declarations in the code win over the manifest.
  assert.deepEqual(resolveControls(m, 'uniform bool p_on; // @default(true)\nvec4 fx() {}').params.map(p => p.name), ['on']);
});

test('moving sliders into the code gives the apps the same shader', () => {
  const manifest = { id: 'fx', title: 'Fx', params: [{ name: 'size', label: 'Size', min: 0.6, max: 1.4, default: 1, step: 0.01 }, { name: 'n', label: 'n', min: 0, max: 5, default: 2.5, step: 0.5 }] };
  const glsl = 'vec4 fx() { return paint(vec3(p_size), p_n); }\n';
  const next = migrateEffect(manifest, glsl);
  assert.equal(next.changed, true);
  assert.deepEqual(next.manifest.params, []);
  assert.equal(next.glsl.split('\n')[0], 'uniform float p_size; // @label("Size") @range(0.6, 1.4) @default(1.0)');
  assert.equal(next.glsl.split('\n')[1], 'uniform float p_n; // @range(0.0, 5.0) @default(2.5) @step(0.5)');
  assert.equal(effectGlsl(next.manifest, next.glsl), effectGlsl(manifest, glsl));
  assert.equal(migrateEffect(next.manifest, next.glsl).changed, false);
});

test('declarations come out of the code, with or without their lines', () => {
  assert.equal(stripDeclarations(CODE), 'vec4 fx() { return paint(p_tint, 1.0); }\n');
  assert.equal(stripDeclarations(CODE, true).split('\n').length, CODE.split('\n').length);
});

test('the Studio edits declarations in the code', () => {
  let g = addControl('uniform float p_a; // @range(0.0, 1.0)\nvec4 fx() {}', 'b', 'choice');
  assert.equal(g.split('\n')[1], 'uniform int p_b; // @options("First", "Second") @default(0)');
  g = setDefault(g, 'a', 0.25);
  assert.equal(readControls(g).params[0].default, 0.25);
  g = setDefault(g, 'b', 1);
  assert.equal(readControls(g).params[1].default, 1);
  g = removeControl(g, 'a');
  assert.deepEqual(readControls(g).params.map(p => p.name), ['b']);
  assert.throws(() => addControl(g, 'b'), /already/);
  assert.throws(() => addControl(g, 'speed'), /letters/);
  for (const p of readControls(CODE).params) assert.deepEqual(readControls(declarationLine(p)).params[0], p);
});

test('baked code holds typed constants and the detail level', () => {
  const code = effectGlsl({ id: 'fx', title: 'Fx' }, CODE);
  assert.match(code, /const vec2 p_fx_offset = vec2\(-0\.12, 0\.15\);/);
  assert.match(code, /const int p_fx_shape = 1;/);
  assert.match(code, /const bool p_fx_stars = true;/);
  assert.match(code, /#undef DETAIL\n#define DETAIL 1\n/);
  assert.doesNotMatch(code, /uniform /);
});
