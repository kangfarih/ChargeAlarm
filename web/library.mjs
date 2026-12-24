// Collects the shared shader code and the built-in effects for the site.
import fs from 'node:fs';
import path from 'node:path';
import { load, ROOT } from '../tools/effects/load.mjs';

/** The app's own pictures of its built-in effects. */
export const PICTURES = path.join(ROOT, 'android/app/src/main/assets/thumbs');
export const TEXTURES = path.join(ROOT, 'shared/textures');
export function writeLibrary(file) {
  const { common, platform, effects } = load();
  const builtIn = effects.filter(e => e.manifest.bundled && !e.manifest.native);
  const textureFiles = fs.readdirSync(TEXTURES).filter(f => /\.(png|jpg)$/.test(f));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ common, platform, textureFiles, builtIn }));
}
