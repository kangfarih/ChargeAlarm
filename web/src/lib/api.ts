// Every call to the server goes through here, so none can wait forever and every failure reads the same way.

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

const WAIT = 15_000;

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal: AbortSignal.timeout(method === 'GET' ? WAIT : WAIT * 2),
      credentials: 'same-origin',
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
  } catch (e) {
    const slow = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new ApiError(slow ? 'The server took too long to answer. Please try again.' : 'No connection. Please check your internet and try again.', 0, slow ? 'timeout' : 'offline');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || 'Something went wrong. Please try again.', response.status, data?.code);
  return data as T;
}

/** Worth trying again by itself: no connection, too slow, or the server had a moment. Not: refused or not found. */
export const passing = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500 || e.status === 429);

export interface Me { githubId: string; username: string; blocked: boolean; terms: boolean; guest: boolean; admin: boolean }

export interface Listed {
  id: string; title: string; category: string; categories: string[]; version: number; thumb: string;
  author: string | null; guest: boolean; published_at: string | null; likes: number;
  /** built_in: exactly as the apps ship it. in_app: one of the app's own effects, also when it has an update online. */
  built_in: boolean; in_app: boolean;
  /** The effect's main colour, three numbers from 0 to 1. Shown until its picture arrives. */
  glow?: number[];
}
export interface Page { items: Listed[]; total: number; next: number | null }

export interface Manifest {
  id: string; title: string; category: string; dimCenter?: boolean; glow?: number[];
  textures?: { file: string; wrap?: string }[];
  /** A copy of the controls declared in the code; older effects keep their sliders here instead. */
  params?: unknown[];
  [other: string]: unknown;
}
export interface BuiltIn { manifest: Manifest & { version?: number }; glsl: string }
export interface Library { common: string; platform: string; textureFiles: string[]; builtIn: BuiltIn[] }

export const SORTS = [['popular', 'Most liked'], ['newest', 'Newest'], ['name', 'A to Z']] as const;
export type Sort = typeof SORTS[number][0];
