// node --test web/lib/compile.test.mjs (after npm ci in web/)
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from '../../tools/effects/load.mjs';
import { readControls } from '../../tools/effects/params.mjs';
import { compileProblems } from './compile.mjs';

const { common, platform, effects } = load();

test('every effect in effects/ compiles on the server, at every detail level', async () => {
  for (const { manifest, glsl } of effects.filter(e => !e.manifest.native)) {
    const detail = readControls(glsl).detail;
    const levels = detail ? detail.levels.map((_, i) => i) : [undefined];
    assert.deepEqual(await compileProblems({ common, platform, manifest, glsl, levels }), [], manifest.id);
  }
});

test('a mistake comes back on its own line', async () => {
  const glsl = 'uniform float p_a; // @range(0.0, 1.0)\nvec4 brk() {\n    float x = p_a * nope;\n    return paint(vec3(x), 1.0);\n}\n';
  const [p] = await compileProblems({ common, platform, manifest: { id: 'brk', title: 'Broken' }, glsl });
  assert.equal(p.line, 3);
  assert.match(p.text, /nope/);
});

test('each detail level is compiled', async () => {
  const glsl = '// @detail("Low", "High")\nvec4 dd() {\n#if DETAIL >= 1\n    float x = oops;\n#else\n    float x = 1.0;\n#endif\n    return paint(vec3(x), 1.0);\n}\n';
  assert.deepEqual(await compileProblems({ common, platform, manifest: { id: 'dd', title: 'D' }, glsl, levels: [0] }), []);
  const [p] = await compileProblems({ common, platform, manifest: { id: 'dd', title: 'D' }, glsl, levels: [0, 1] });
  assert.deepEqual([p.line, p.detail], [4, 1]);
});
