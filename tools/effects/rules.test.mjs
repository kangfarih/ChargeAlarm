// node --test tools/effects/rules.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { heavyCode, LOOPS } from './rules.mjs';

test('loops need a fixed number of rounds, and not too many', () => {
  const code = `vec4 a() {
  for (int i = 0; i < 100; i++) {}
  for (int i = 0; i < 20; i++) {
    for (int j = 0; j < 20; j++) x;
  }
  while (true) {}
  for (int k = 0; k < n; k++) {}
  // for (int z = 0; z < 999; z++)
  /* for (int z = 0; z < 999; z++) */
}`;
  assert.deepEqual(heavyCode(code).map(p => p.line), [2, 4, 6, 7]);
});

test('ordinary loops pass', () => {
  assert.deepEqual(heavyCode(`vec4 a() {
  for (int i = 0; i < ${LOOPS.one}; i++) { s += 1.0; }
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { s += 1.0; }
  for (int l = 0; l < 2; l++) {
    for (int k = 0; k < 28; k++) { s += 1.0; }
  }
}`), []);
});
