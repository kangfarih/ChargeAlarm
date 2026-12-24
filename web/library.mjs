// Collects the shared shader code and the built-in effects for the site.
import fs from 'node:fs';
import path from 'node:path';
import { load, ROOT } from '../tools/effects/load.mjs';

export const TEXTURES = path.join(ROOT, 'shared/textures');
export function writeLibrary(file) {
  const { common, platform, effects } = load();
  const builtIn = effects.filter(e => e.manifest.bundled && !e.manifest.native);
  const textureFiles = fs.readdirSync(TEXTURES).filter(f => /\.(png|jpg)$/.test(f));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ common, platform, textureFiles, builtIn }));
}
