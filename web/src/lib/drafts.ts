import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { idFromTitle } from '../../shared/rules.mjs';
import { toMainImage } from '../../shared/mainimage.mjs';
import { api, type BuiltIn, type Library, type Manifest } from './api';

/** Older code, written as vec4 <id>(), in the standard mainImage form, which looks the same. Left as it is if it cannot be. */
export function standard(id: string, glsl: string) {
  try { return toMainImage(id, glsl); } catch { return glsl; }
}

/** An effect someone is making. The editor changes it in place. */
export interface Draft {
  id: string; manifest: Manifest; glsl: string; revision: number | null; published: number | null; updated_at?: string; by_admin?: boolean;
  submission: { number: number; status: 'submitted' | 'published' | 'rejected'; note: string } | null;
  /** One of the app's own effects, in the admin's list. It becomes a draft at the first change. */
  untouched?: boolean;
}

export type Status = 'all' | 'draft' | 'waiting' | 'published' | 'changes' | 'app';
/** The filters, and the words on each card. */
export const STATUSES: [Status, string, string][] = [
  ['all', 'All', ''], ['draft', 'Drafts', 'Draft'], ['waiting', 'Waiting for review', 'Waiting for review'], ['published', 'Published', 'Published'],
  ['changes', 'Changes asked', 'Changes asked'], ['app', 'In the app', 'In the app'],
];
export const statusOf = (d: Draft): Status => d.untouched && !d.revision ? 'app'
  : d.submission?.status === 'submitted' ? 'waiting' : d.submission?.status === 'rejected' ? 'changes' : d.published ? 'published' : 'draft';

/** A copy of [base] under a new name, not saved yet. */
export function draftFrom(base: BuiltIn, id: string, title: string): Draft {
  const { androidName: _a, swiftCase: _s, version: _v, bundled: _b, native: _n, ...m } = structuredClone(base.manifest);
  // In mainImage form the code does not name the effect, so it carries over as it is.
  const glsl = standard(base.manifest.id, base.glsl);
  return { id, manifest: { ...m, id, title, params: [] }, glsl: glsl.replace(new RegExp(`^vec4 ${base.manifest.id}\\(\\)`, 'm'), `vec4 ${id}()`), revision: null, published: null, submission: null };
}

/** Something small that already runs. Other stands for "no category yet": Submit asks for one. */
export const emptyDraft = (id: string, title: string): Draft => ({
  id, revision: null, published: null, submission: null,
  manifest: { id, title, textures: [], category: 'Other', dimCenter: false, glow: [0.2, 0.6, 1], params: [] },
  glsl: `uniform float p_amount; // @label("Amount") @range(0.0, 1.5) @default(1.0)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;          // 0,0 is the bottom left, as in Shadertoy
    float pulse = 0.6 + 0.4 * sin(iTime * 3.0);
    float glow = smoothstep(0.45, 1.1, edge(uv)) * pulse * p_amount;
    vec3 col = vec3(0.2, 0.6, 1.0);
    // Alpha is how much the effect covers the phone: 0 shows the apps behind it.
    fragColor = vec4(col, glow);
}
`,
});

/** Saves a new effect under [title], as a copy of [base] or empty. Throws the reason when it cannot be. */
export async function createDraft(library: Library, title: string, base?: BuiltIn): Promise<string> {
  const name = title.trim(), id = idFromTitle(name);
  if (!id) throw new Error('The name needs at least one letter.');
  if (library.builtIn.some(e => e.manifest.id === id)) throw new Error('That name is used by an effect in the app. Please pick another.');
  const d = base ? draftFrom(base, id, name) : emptyDraft(id, name);
  await api('PUT', '/api/drafts/' + id, { manifest: d.manifest, glsl: d.glsl, revision: null });
  return id;
}

/** The pictures of the app's own effects, and of what is published. */
export function usePictures(library: Library | undefined): Record<string, string> {
  const online = useQuery({ queryKey: ['discover'], queryFn: () => api<{ id: string; entry: { thumb: string } }[]>('GET', '/api/discover') }).data;
  return useMemo(() => {
    const p: Record<string, string> = {};
    for (const e of library?.builtIn ?? []) p[e.manifest.id] = `/app/${e.manifest.id}.jpg`;
    for (const e of online ?? []) p[e.id] = '/' + e.entry.thumb;
    return p;
  }, [library, online]);
}

/** "today at 14:05", "yesterday at 21:48", "27 December at 10:12". */
export function when(date: string): string {
  const d = new Date(date), now = new Date(), day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(now) - day(d)) / 86_400_000);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const date_ = ago === 0 ? 'today' : ago === 1 ? 'yesterday'
    : d.toLocaleDateString([], { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
  return `${date_} at ${time}`;
}
