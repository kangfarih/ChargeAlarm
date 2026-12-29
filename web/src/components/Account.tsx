import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { dropLeaveGuard } from '../lib/leave';
import { useAsk } from './Dialog';

export function Forget() {
  const ask = useAsk(), client = useQueryClient();
  return (
    <button type="button" className="quiet small" onClick={async () => {
      const sure = await ask('Delete your account?', <p>Your drafts, submissions and username are removed for good. Effects of yours that were published stay, without your name.</p>, ['yes', 'Delete my account', true]);
      if (!sure) return;
      try { await api('DELETE', '/api/me'); dropLeaveGuard(); client.clear(); location.href = '/'; } catch (e) { ask((e as Error).message); }
    }}>Delete my account</button>
  );
}

export const Blocked = () => (
  <main><h1>Your account has been blocked</h1><p>You can still discover effects, but not make or submit them.</p><Forget /></main>
);
