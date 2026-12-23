#!/usr/bin/env node
// Makes the small pictures the Android Effects tab shows for each effect.
//   node tools/effects/thumbs.mjs
// Renders every effect with Metal (macOS only: it uses swiftc), then puts it over a dark backdrop. An effect with no picture still works in the app: its card shows
// the name on a plain background.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { ROOT } from './load.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-thumbs-'));
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) { console.error(`${cmd} failed:\n${r.stdout}${r.stderr}`); process.exit(1); }
};
const metal = path.join(tmp, 'effects.metal'), bin = path.join(tmp, 'render-metal'), pics = path.join(tmp, 'png');
run('node', ['tools/effects/build.mjs', '--metal', metal]);
run('swiftc', ['tools/effects/render-metal.swift', '-o', bin]);
const flatten = path.join(tmp, 'flatten');
run('swiftc', ['tools/effects/flatten.swift', '-o', flatten]);
run(bin, [metal, pics]);
const out = path.join(ROOT, 'android/app/src/main/assets/thumbs');
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) fs.rmSync(path.join(out, f));   // no picture left for a deleted effect
// Two frames are rendered; the one with more going on (the bigger PNG) makes the better picture.
const ids = [...new Set(fs.readdirSync(pics).map(f => f.replace(/-\d+\.png$/, '')))];
for (const id of ids) {
  const frames = fs.readdirSync(pics).filter(f => f.startsWith(id + '-')).map(f => path.join(pics, f));
  const best = frames.sort((x, y) => fs.statSync(y).size - fs.statSync(x).size)[0];
  run(flatten, [best, path.join(out, id + '.jpg'), '420']);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('thumbnails in ' + out);
