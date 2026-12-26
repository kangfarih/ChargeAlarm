// The website's pages, built into one app. The server (lib/, api/) is not part of this.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  publicDir: 'static',
  plugins: [react()],
  resolve: {
    // player.js asks for /shared/assemble.mjs, the way the Effect Studio on this computer serves it.
    alias: [{ find: /^\/shared\/(.*)$/, replacement: path.join(here, 'shared/$1') }],
    preserveSymlinks: false,
  },
  build: { outDir: 'dist/public', emptyOutDir: true, sourcemap: false, target: 'es2022' },
});
