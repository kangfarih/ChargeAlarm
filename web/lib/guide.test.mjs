// node --test web/lib/guide.test.mjs (after npm ci in web/)
// The code in docs/shader-format.md has to pass the same checks as an effect made in the Studio,
// so the guide never teaches something the Studio refuses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from '../../tools/effects/load.mjs';
import { readControls } from '../../tools/effects/params.mjs';
import { checkManifest, checkOnline, heavyCode } from '../../tools/effects/rules.mjs';
import { compileProblems } from './compile.mjs';

const { common, platform } = load();
const guide = fs.readFileSync(new URL('../../docs/shader-format.md', import.meta.url), 'utf8');
const blocks = [...guide.matchAll(/```glsl\n([\s\S]*?)```/g)].map(m => m[1]);
const manifest = id => ({ id, title: id, version: 1, category: 'Magic', glow: [0.2, 0.6, 1], textures: [], dimCenter: false, params: [] });

async function passes(id, glsl, controls) {
  const m = manifest(id);
  checkManifest(m, glsl, []);
  checkOnline(m, glsl);
  const read = readControls(glsl);
  assert.deepEqual(read.errors, [], `${id}: controls`);
  assert.deepEqual(read.params.map(p => p.type), controls, `${id}: every control shows`);
  assert.deepEqual(heavyCode(glsl), [], `${id}: loops`);
  const levels = read.detail ? read.detail.levels.map((_, i) => i) : [undefined];
  assert.deepEqual(await compileProblems({ common, platform, manifest: m, glsl, levels }), [], `${id}: compiles`);
}

test('the short version passes', async () => {
  await passes('myeffect', blocks.find(b => b.includes('vec4 myeffect()')), ['float']);
});

test('the Shadertoy example passes', async () => {
  await passes('pasted', blocks.find(b => b.startsWith('void mainImage')), []);
});

test('the complete example passes, with every kind of control', async () => {
  await passes('pulsering', blocks.find(b => b.includes('vec4 pulsering()')), ['float', 'vec2', 'color', 'choice', 'bool']);
});

test('the control declarations in the table all read', () => {
  const read = readControls(blocks.find(b => b.includes('uniform bool  p_stars;')));
  assert.deepEqual(read.errors, []);
  assert.deepEqual(read.params.map(p => p.name), ['size', 'offset', 'tint', 'shape', 'stars']);
  assert.equal(read.detail.levels.length, 3);
});
