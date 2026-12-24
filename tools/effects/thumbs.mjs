#!/usr/bin/env node
// Makes the small pictures the Android Effects tab shows for each effect.
//   node tools/effects/thumbs.mjs
// Renders every effect with Metal (macOS only: it uses swiftc) over an alert colour, the way the full-screen
// alarm draws it. The app adds the percent, title and buttons on top. An effect with no picture still works in
// the app: its card shows the name on a plain background.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { ROOT, load } from './load.mjs';

// The alert colour and the moment (seconds) that show an effect best. The renderer's times are in render-metal.swift.
const GRAPHITE = '455A64', RED = 'C62828', GREEN = '2E7D32', BLUE = '1565C0', PURPLE = '6A1B9A';
const BEST = {
  danger: [RED, 3], radiation: [GREEN, 5.5], damaged: [GRAPHITE, 8], oldtv: [GREEN, 4], frozen: [BLUE, 3],
  overload: [BLUE, 8], water: [BLUE, 3], lightsout: [BLUE, 4], glitch: [PURPLE, 3],
  darkmagic: [GRAPHITE, 4], chaosmagic: [GRAPHITE, 3], sorcerermagic: [GRAPHITE, 5.5],
};

/** Writes <outDir>/<id>.jpg for each id. */
export function renderThumbs(ids, outDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-thumbs-'));
  const run = (cmd, args) => {
    const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${cmd} failed:\n${r.stdout}${r.stderr}`);
  };
  try {
    const metal = path.join(tmp, 'effects.metal'), bin = path.join(tmp, 'render-metal'), pics = path.join(tmp, 'png');
    run('node', ['tools/effects/build.mjs', '--metal', metal]);
    run('swiftc', ['tools/effects/render-metal.swift', '-o', bin]);
    const flatten = path.join(tmp, 'flatten');
    run('swiftc', ['tools/effects/flatten.swift', '-o', flatten]);
    const colors = new Set(ids.map(id => (BEST[id] ?? [GRAPHITE])[0]));
    for (const color of colors) run(bin, [metal, path.join(pics, color), color]);
    fs.mkdirSync(outDir, { recursive: true });
    for (const id of ids) {
      const [color, time] = BEST[id] ?? [GRAPHITE, 4];
      run(flatten, [path.join(pics, color, `${id}-${time}.png`), path.join(outDir, id + '.jpg'), '780']);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const out = path.join(ROOT, 'android/app/src/main/assets/thumbs');
  fs.rmSync(out, { recursive: true, force: true });   // no picture left for a deleted effect
  renderThumbs(load().effects.filter(e => e.manifest.bundled && !e.manifest.native).map(e => e.manifest.id), out);
  console.log('thumbnails in ' + out);
}
