import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Manifest } from '../../lib/api';
import { when } from '../../lib/drafts';

export interface Submission { number: number; id: string; manifest: Manifest; glsl: string; created_at: string; username: string | null; github_id: string; guest: boolean; published_source: string | null; published_title: string | null; edited?: boolean }
export interface AdminDraft { id: string; manifest: Manifest; glsl: string; revision: number; updated_at: string; github_id: string; username: string | null; guest: boolean; published: number | null; changed: boolean }
export interface Report { number: number; id: string; reason: string; created_at: string; reporter: string | null; title: string | null; author: string | null; author_id: string | null }
export interface Published { id: string; version: number; entry: { title: string; thumb: string; category?: string }; author: string | null; guest?: boolean; published_at?: string | null }
export interface Blocked { github_id: string; username: string }
export interface Sorted { id: string; title: string; thumb: string; built_in: boolean; categories: string[] }
/** [always]: these cannot be taken off. [most]: how many there can be. */
export interface DefaultData { ids: string[]; always: string[]; most: number }
export interface CategoryData { categories: string[]; effects: Sorted[] }

/** Each list is asked for by the page that shows it, and read again when the admin comes back to the window. */
const list = <T,>(key: string[], path: string) => ({ queryKey: key, queryFn: () => api<T>('GET', path), refetchOnWindowFocus: true, staleTime: 5000 });
export const CATEGORIES_KEY = ['admin', 'categories'];
export const useWaiting = () => useQuery(list<Submission[]>(['admin', 'submissions'], '/api/admin/submissions'));
export const useReports = () => useQuery(list<Report[]>(['admin', 'reports'], '/api/admin/reports'));
export const useAdminDrafts = () => useQuery(list<AdminDraft[]>(['admin', 'drafts'], '/api/admin/drafts'));
export const usePublished = () => useQuery(list<Published[]>(['discover'], '/api/discover'));
export const useAdminCategories = () => useQuery(list<CategoryData>(CATEGORIES_KEY, '/api/admin/categories'));
export const DEFAULTS_KEY = ['admin', 'defaults'];
export const useDefaults = () => useQuery(list<DefaultData>(DEFAULTS_KEY, '/api/admin/defaults'));
export const useBlocked = () => useQuery(list<Blocked[]>(['admin', 'people'], '/api/admin/people'));

/** After something was published, sorted or taken down: every page reads its lists again when it is next shown. */
export function useAnew() {
  const client = useQueryClient();
  return () => { for (const key of ['admin', 'discover', 'effects', 'effect', 'categories']) client.invalidateQueries({ queryKey: [key] }); };
}

export const personOf = (name: string | null | undefined, githubId: string | null) => name || (githubId ? `account ${githubId}` : 'someone who left');
/** The published picture of an effect, when it has one. */
export const thumbOf = (live: Published[] | undefined, id: string) => { const e = live?.find(x => x.id === id); return e && '/' + e.entry.thumb; };
/** "today", "27 December". */
export const day = (date: string) => when(date).split(' at ')[0];
export const listed = (words: string[]) => (words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]);
/** What to show once [key] is done with: the one after it that is still there, or the first. */
export const nextAfter = (order: string[], key: string, left: string[]) => order.slice(order.indexOf(key) + 1).find(k => left.includes(k)) ?? left.find(k => k !== key);
