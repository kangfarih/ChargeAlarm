// Compiles an effect's shader on the server, with glslang (the reference GLSL compiler, built as WebAssembly),
// so an effect that does not compile is refused before anyone reviews it.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { checkSource } from '../shared/assemble.mjs';

const require = createRequire(import.meta.url);
let loading = null, out = [];

/** The compiler, or null when it cannot start here; the browser still compiles every effect before it plays. */
function compiler() {
  loading ??= new Promise(done => {
    try {
      // The compiler is read here by name, so the deploy keeps it (vercel.json also lists it).
      const wasmBinary = fs.readFileSync(require.resolve('@webgpu/glslang/dist/node-devel/glslang.wasm'));
      const made = require('@webgpu/glslang/dist/node-devel/glslang.js')({ wasmBinary, printErr: t => out.push(t), print: () => {} });
      // The module is "thenable" and would resolve to itself for ever, so its then goes once it has started.
      made.then(m => { delete m.then; done(m); });
    } catch (e) { console.error('the shader compiler did not start:', e.message); done(null); }
  });
  return loading;
}

/**
 * Problems in the effect, as { line, text } with the line in the effect's own code (null: the shared code).
 * Every detail level is compiled, since each one is different code. An empty list means it compiles.
 */
export async function compileProblems({ common, platform, manifest, glsl, levels = [undefined] }) {
  const glslang = await compiler();
  if (!glslang) return [];
  const problems = [];
  for (const detail of levels) {
    const { source, start } = checkSource({ common, platform, manifest, glsl, detail });
    out = [];
    try { glslang.compileGLSL(source, 'fragment', false); continue; } catch { /* the messages are in out */ }
    const errors = out.map(l => /^ERROR: \d+:(\d+): (.*)$/.exec(l)).filter(Boolean)
      .filter(([, , text]) => !/compilation terminated/.test(text))
      .map(([, n, text]) => ({ line: Number(n) - start >= 1 ? Number(n) - start : null, text: text.trim(), detail }));
    problems.push(...(errors.length ? errors : [{ line: null, text: 'The shader did not compile.', detail }]));
    if (problems.length) break;
  }
  return problems;
}
