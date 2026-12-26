import { useQueryClient } from '@tanstack/react-query';
import { useAsk } from '../components/Dialog';
import { api, type Me } from './api';
import { meQuery } from './queries';

/** Starts a guest account. Resolves with it, or null when the server said no (and the person was told why). */
export function useGuest() {
  const client = useQueryClient(), ask = useAsk();
  return async (): Promise<Me | null> => {
    try {
      const me = await api<Me>('POST', '/api/auth/guest');
      client.setQueryData(meQuery.queryKey, me);
      return me;
    } catch (e) {
      await ask('A guest account could not be started', <p>{(e as Error).message}</p>);
      return null;
    }
  };
}
