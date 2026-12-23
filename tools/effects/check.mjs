#!/usr/bin/env node
// Checks the effects: generated files are current, the Metal version compiles, and the Metal
// and web (WebGL2) renders of every effect look alike.
//   node tools/effects/check.mjs [--metal-only] [--report dir]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, load } from './load.mjs';
import { generate } from './build.mjs';
import { assembleMetal } from './assemble.mjs';
import { decodePng, meanDiff } from './png.mjs';
import { renderWeb, CHROME, TIMES } from './render-web.mjs';

const metalOnly = process.argv.includes('--metal-only');
const ri = process.argv.indexOf('--report');
const work = ri > 0 ? path.resolve(process.argv[ri + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'effects-check-'));
fs.mkdirSync(work, { recursive: true });
const MEAN_LIMIT = 6, BIG_LIMIT = 0.02;       // average colour error, and share of badly wrong pixels
let failed = false;
const say = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed = true; };

// 1. Generated files are current.
if (!metalOnly) {
  const stale = Object.entries(generate()).filter(([rel, text]) => !fs.existsSync(path.join(ROOT, rel)) || fs.readFileSync(path.join(ROOT, rel), 'utf8') !== text).map(([rel]) => rel);
  say(!stale.length, stale.length ? `generated files out of date: ${stale.join(', ')} (run node tools/effects/build.mjs)` : 'generated files are up to date');
}

// 2. Metal compiles and renders (macOS only).
const metalDir = path.join(work, 'metal'), webDir = path.join(work, 'web');
let metalOk = false;
if (process.platform === 'darwin') {
  const metalFile = path.join(work, 'effects.metal'), bin = path.join(work, 'render-metal');
  fs.writeFileSync(metalFile, assembleMetal(load()));
  const cc = spawnSync('swiftc', [path.join(ROOT, 'tools/effects/render-metal.swift'), '-o', bin], { encoding: 'utf8' });
  if (cc.status !== 0) say(false, 'could not build the Metal render tool:\n' + cc.stderr);
  else {
    const r = spawnSync(bin, [metalFile, metalDir], { cwd: ROOT, encoding: 'utf8' });
    metalOk = r.status === 0;
    say(metalOk, metalOk ? 'Metal source compiles and renders' : 'Metal: ' + (r.stdout + r.stderr).trim());
  }
} else console.log('skip Metal (not macOS)');
if (metalOnly) process.exit(failed ? 1 : 0);

// 3. Web render, and 4. compare with Metal.
if (!CHROME) console.log('skip web render (Chrome not found; set CHROME=...)');
else {
  const missing = await renderWeb(webDir);
  say(!missing.length, missing.length ? `web render failed:\n  ${missing.join('\n  ')}` : 'every effect compiles and renders in WebGL2');
  if (metalOk && !missing.length) {
    const rows = [];
    for (const { manifest: m } of load().effects) {
      if (m.native) continue;
      for (const t of TIMES) {
        const f = `${m.id}-${t}.png`, d = meanDiff(decodePng(fs.readFileSync(path.join(metalDir, f))), decodePng(fs.readFileSync(path.join(webDir, f))));
        rows.push({ f, ...d });
        say(d.mean <= MEAN_LIMIT && d.bigShare <= BIG_LIMIT, `${f.padEnd(24)} mean error ${d.mean.toFixed(2)}, badly wrong pixels ${(d.bigShare * 100).toFixed(2)}%`);
      }
    }
    const cell = (dir, f) => `<td><img src="${dir}/${f}" width="180"></td>`;
    fs.writeFileSync(path.join(work, 'report.html'), `<body style="background:#fff;font:13px sans-serif"><h3>Metal (left) vs web (right)</h3><table>${rows.map(r => `<tr><td>${r.f}<br>${r.mean.toFixed(2)}</td>${cell('metal', r.f)}${cell('web', r.f)}</tr>`).join('')}</table>`);
    console.log('report: ' + path.join(work, 'report.html'));
  }
}
process.exit(failed ? 1 : 0);
