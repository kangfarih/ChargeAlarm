import { useSyncExternalStore } from 'react';

const wide = matchMedia('(min-width: 900px)');
export const useWide = () => useSyncExternalStore(f => { wide.addEventListener('change', f); return () => wide.removeEventListener('change', f); }, () => wide.matches);
