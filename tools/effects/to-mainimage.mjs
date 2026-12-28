#!/usr/bin/env node
// Rewrites the effects in effects/fx that are still written as "vec4 <id>() {" into the standard form,
// Shadertoy's mainImage (see tools/effects/mainimage.mjs). Effects already in that form are left alone.
//   node tools/effects/to-mainimage.mjs           rewrite them
//   node tools/effects/to-mainimage.mjs --check   only list the ones still to do
import fs from 'node:fs';
import path from 'node:path';
import { EFFECTS, load } from './load.mjs';
import { toMainImage } from './mainimage.mjs';

const check = process.argv.includes('--check');
const left = [];
for (const { manifest, glsl } of load().effects.filter(e => !e.manifest.native)) {
  const next = toMainImage(manifest.id, glsl);
  if (next === glsl) continue;
  left.push(manifest.id);
  if (!check) fs.writeFileSync(path.join(EFFECTS, 'fx', manifest.id, 'effect.glsl'), next);
}
console.log(left.length ? `${check ? 'Still written as vec4 <id>()' : 'Rewritten'}: ${left.join(', ')}` : 'Every effect uses mainImage.');
if (check && left.length) process.exitCode = 1;
