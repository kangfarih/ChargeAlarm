import { lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import { DialogProvider } from './components/Dialog';
import { Shell, RouteFailed } from './components/Shell';
import { Discover } from './pages/Discover';

// Discover is part of the first download, because most people land there. The rest loads when it is opened.
const Studio = lazy(() => import('./pages/Studio'));
const Start = lazy(() => import('./pages/Start'));
const Review = lazy(() => import('./pages/Review'));
const Guide = lazy(() => import('./pages/Guide'));
const Terms = lazy(() => import('./pages/Legal').then(m => ({ default: m.Terms })));
const Privacy = lazy(() => import('./pages/Legal').then(m => ({ default: m.Privacy })));
const NotFound = lazy(() => import('./pages/Legal').then(m => ({ default: m.NotFound })));

export const router = createBrowserRouter([{
  // Dialogs are inside the router, so a dialog can hold a link.
  element: <DialogProvider><Shell /></DialogProvider>,
  errorElement: <RouteFailed />,
  children: [
    { index: true, element: <Discover /> },
    { path: 'effects/:id', element: <Discover /> },
    { path: 'studio', element: <Studio /> },
    { path: 'studio/:id', element: <Studio /> },
    { path: 'start', element: <Start /> },
    { path: 'admin', element: <Review /> },
    { path: 'guide', element: <Guide /> },
    { path: 'terms', element: <Terms /> },
    { path: 'privacy', element: <Privacy /> },
    { path: '*', element: <NotFound /> },
  ],
}]);
