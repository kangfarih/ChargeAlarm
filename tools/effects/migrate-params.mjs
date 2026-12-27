#!/usr/bin/env node
// Moves the sliders of effects/fx/*/effect.json into declarations at the top of effect.glsl. Safe to run again.
//   node tools/effects/migrate-params.mjs
// It refuses an effect whose generated app code would change, so the apps get exactly what they had.
import fs from 'node:fs';
import path from 'node:path';
import { EFFECTS } from './load.mjs';
import { assembleGlsl, effectGlsl, effectToMetal } from './assemble.mjs';
import { migrateEffect } from './params.mjs';

const lib = f => fs.readFileSync(path.join(EFFECTS, 'lib', f), 'utf8');
const [common, platform] = [lib('common.glsl'), lib('platform.glsl')];
const same = (a, b) => [effectGlsl, effectToMetal, (m, g) => assembleGlsl({ common, platform, effects: [{ manifest: m, glsl: g }], mode: 'web' }).replace(/\n\n+/g, '\n')]
  .every(f => f(a.manifest, a.glsl) === f(b.manifest, b.glsl));
let moved = 0;
for (const id of fs.readdirSync(path.join(EFFECTS, 'fx'))) {
  const dir = path.join(EFFECTS, 'fx', id), jsonFile = path.join(dir, 'effect.json'), glslFile = path.join(dir, 'effect.glsl');
  if (!fs.existsSync(glslFile)) continue;
  const manifest = JSON.parse(fs.readFileSync(jsonFile, 'utf8')), glsl = fs.readFileSync(glslFile, 'utf8');
  const next = migrateEffect(manifest, glsl);
  if (!next.changed && !('params' in manifest)) continue;
  if (!same({ manifest, glsl }, next)) throw new Error(`${id}: the moved controls would change the shader, so nothing was written for it`);
  const { params: _, ...file } = next.manifest;
  fs.writeFileSync(glslFile, next.glsl);
  fs.writeFileSync(jsonFile, JSON.stringify(file, null, 2) + '\n');
  console.log(`${id}: ${next.changed ? 'controls moved into effect.glsl' : 'empty params removed'}`);
  moved++;
}
console.log(moved ? `${moved} effects updated.` : 'Nothing to move.');
