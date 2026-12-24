// Renders every shader effect in headless Chrome (WebGL2), same frame settings as render-metal.swift.
//   node tools/effects/render-web.mjs <outdir>
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { load } from './load.mjs';
import { server, renderStatus } from './serve.mjs';

export const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
export const TIMES = [3, 8];

// Async on purpose: this process also serves the page Chrome loads.
const run = (cmd, args, ms) => new Promise(done => {
  const p = spawn(cmd, args, { stdio: 'ignore' });
  const timer = setTimeout(() => p.kill('SIGKILL'), ms);
  p.on('exit', () => { clearTimeout(timer); done(); });
});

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
        await run(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars',
          '--window-size=360,780', '--virtual-time-budget=4000', `--screenshot=${file}`, `http://localhost:${port}/?render=1&id=${m.id}&t=${t}`], 60000);
        const st = renderStatus.get(`${m.id}-${t}`);
        if (!fs.existsSync(file)) failed.push(`${m.id}-${t} (no picture)`);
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
