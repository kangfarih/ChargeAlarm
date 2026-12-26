import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { DialogProvider } from './components/Dialog';
import { queryClient } from './lib/queries';
import { watchForNewVersion } from './lib/fresh';
import { router } from './router';
import './site.css';

watchForNewVersion();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <DialogProvider>
        <RouterProvider router={router} />
      </DialogProvider>
    </QueryClientProvider>
  </StrictMode>,
);
