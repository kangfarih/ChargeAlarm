import { QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import { api, passing, type Library, type Me } from './api';
import { returnTo } from '../../lib/returns.mjs';
import { CATEGORIES } from '../../shared/rules.mjs';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, e) => passing(e) && count < 2,
      retryDelay: n => Math.min(1000 * 2 ** n, 4000),
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export const meQuery = queryOptions({ queryKey: ['me'], queryFn: () => api<Me | null>('GET', '/api/me'), staleTime: 60_000 });
export const useMe = () => useQuery(meQuery);

/** The ids of your own published effects. Asked for apart from the public list, which is the same for everyone. */
export const mineQuery = (githubId: string) => queryOptions({ queryKey: ['mine', githubId], queryFn: () => api<string[]>('GET', '/api/mine') });
export function useMine(): string[] {
  const me = useMe().data;
  return useQuery({ ...mineQuery(me?.githubId ?? ''), enabled: !!me && !me.blocked }).data ?? [];
}

/** The shared shader code and the app's own effects. It only changes with a deploy. */
export const libraryQuery = queryOptions({ queryKey: ['library'], queryFn: () => api<Library>('GET', '/library.json'), staleTime: Infinity, gcTime: Infinity });
export const useLibrary = () => useQuery(libraryQuery);

/** The categories the admin keeps, in order. Until they arrive, the ones a new site starts with. */
export const categoriesQuery = queryOptions({ queryKey: ['categories'], queryFn: () => api<{ name: string; count: number }[]>('GET', '/api/categories'), staleTime: 60_000 });
export function useCategories(): string[] {
  const { data } = useQuery(categoriesQuery);
  return data ? data.map(c => c.name) : [...CATEGORIES];
}

/** GitHub sends people back to the page they were on, when it is one the server knows; otherwise to Discover. */
export const signInHref = (next: string) => '/api/auth/start?next=' + encodeURIComponent(returnTo(next, '/'));
