// Builds and signs the list the Android app downloads. No database here.
import crypto from 'node:crypto';
import { appControls, effectGlsl, effectGlslLive, ENGINE, LIVE_ENGINE } from '../shared/assemble.mjs';

const sha = data => crypto.createHash('sha256').update(data).digest('hex');

/** One more than every number a phone may already have. */
export const nextVersion = ({ published = 0, retired = 0, builtIn = 0 }) => Math.max(published, retired, builtIn) + 1;

/** What the list says about one published effect, and the shader text the app downloads. */
export function entryFor(m, glsl, picture, version) {
  const code = effectGlsl(m, glsl);
  const entry = {
    id: m.id, version, engine: ENGINE, title: m.title, category: m.category, dimCenter: !!m.dimCenter,
    textures: (m.textures || []).map(t => ({ file: t.file, wrap: t.wrap || 'repeat' })), glslSha256: sha(code),
    glsl: `fx/${m.id}-${version}.glsl`, thumb: `thumb/${m.id}-${version}.jpg`, thumbSha256: sha(picture),
  };
  // The same effect for apps that set its controls themselves. Older apps take only the entry above.
  const code2 = effectGlslLive(m, glsl), { params, detail } = appControls(m, glsl);
  const entry2 = { ...entry, engine: LIVE_ENGINE, glslSha256: sha(code2), glsl: `fx2/${m.id}-${version}.glsl`, params, detail };
  return { entry, code, entry2, code2 };
}

/** The app checks the signature against exactly this text, so store and serve it unchanged. */
export function signList({ seq, entries, retired, categories, builtInCategories, defaults = [] }, pem) {
  const effects = [...entries].sort((a, b) => a.id.localeCompare(b.id));
  // Older apps read only "effects" and "retired"; newer ones also take the categories in order and those of the app's own effects.
  const extra = categories ? { categories, builtInCategories } : {};
  // The effects a phone gets by itself, in order. Without this field the app gets nothing by itself.
  if (defaults.length) extra.defaults = defaults;
  const text = JSON.stringify({ schema: 1, seq, effects, retired, ...extra }, null, 2) + '\n';
  return { text, signature: crypto.sign('sha256', Buffer.from(text), pem).toString('base64') };
}
