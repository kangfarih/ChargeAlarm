// Builds and signs the list the Android app downloads. No database here.
import crypto from 'node:crypto';
import { effectGlsl, ENGINE } from '../shared/assemble.mjs';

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
  return { entry, code };
}

/** The app checks the signature against exactly this text, so store and serve it unchanged. */
export function signList({ seq, entries, retired }, pem) {
  const effects = [...entries].sort((a, b) => a.id.localeCompare(b.id));
  const text = JSON.stringify({ schema: 1, seq, effects, retired }, null, 2) + '\n';
  return { text, signature: crypto.sign('sha256', Buffer.from(text), pem).toString('base64') };
}
