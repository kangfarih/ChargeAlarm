// Renders every shader effect in headless Chrome (WebGL2), same frame settings as render-metal.swift.
//   node tools/effects/render-web.mjs <outdir>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { load } from './load.mjs';
import { server, renderStatus } from './serve.mjs';

export const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
export const TIMES = [3, 8];

const TRIES = 3;   // headless Chrome now and then exits without a picture, mostly on busy CI machines

// Async on purpose: this process also serves the page Chrome loads. Answers the end of what Chrome printed.
const run = (cmd, args, ms) => new Promise(done => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err = (err + d).slice(-400); });
  const timer = setTimeout(() => { err += '\n(stopped after ' + ms / 1000 + ' s)'; p.kill('SIGKILL'); }, ms);
  const finish = () => { clearTimeout(timer); done(err.trim()); };
  p.on('exit', finish);
  p.on('error', e => { err += '\n' + e.message; finish(); });
});

// One picture, in a profile of its own so that no other Chrome can take over the window.
async function shoot(file, url) {
  let said = '';
  for (let i = 0; i < TRIES && !fs.existsSync(file); i++) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'render-chrome-'));
    said = await run(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars',
      '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`,
      '--window-size=360,780', '--virtual-time-budget=4000', `--screenshot=${file}`, url], 60000);
    fs.rmSync(profile, { recursive: true, force: true });
  }
  return said;
}

export async function renderWeb(outDir, only) {
  if (!CHROME) throw new Error('Chrome not found (set CHROME=/path/to/chrome)');
  fs.mkdirSync(outDir, { recursive: true });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port, failed = [];
  try {
    for (const { manifest: m } of load().effects) {
      if (m.native || (only && m.id !== only)) continue;
      for (const t of TIMES) {
        const file = path.join(outDir, `${m.id}-${t}.png`);
        fs.rmSync(file, { force: true });
        renderStatus.delete(`${m.id}-${t}`);
        const said = await shoot(file, `http://localhost:${port}/?render=1&id=${m.id}&t=${t}`);
        const st = renderStatus.get(`${m.id}-${t}`);
        if (!fs.existsSync(file)) failed.push(`${m.id}-${t} (no picture after ${TRIES} tries${said ? '; Chrome said: ' + said.split('\n').slice(-3).join(' / ') : ''})`);
        else if (!st?.ok) failed.push(`${m.id}-${t}: ${st ? st.log.split('\n')[0] : 'the page never reported'}`);
      }
    }
  } finally { server.close(); }
  return failed;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const out = process.argv[2];
  if (!out) { console.error('usage: node tools/effects/render-web.mjs <outdir>'); process.exit(2); }
  const failed = await renderWeb(out, process.argv[3]);
  console.log(failed.length ? 'no picture for: ' + failed.join(', ') : 'rendered into ' + out);
  process.exit(failed.length ? 1 : 0);
}
