import type { RouteObject } from 'react-router';
import { Layout } from './Layout';
import { NotFoundPage } from './NotFoundPage';
import { PageError, PageLoading } from './PageStates';

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      {
        // Every page loads on demand, so that a page for someone else stays small.
        index: true,
        lazy: async () => ({ Component: (await import('./StartPage')).StartPage }),
        HydrateFallback: PageLoading,
        ErrorBoundary: PageError,
      },
      {
        path: 'policies',
        lazy: async () => ({ Component: (await import('./agent/AgentArea')).AgentArea }),
        HydrateFallback: PageLoading,
        ErrorBoundary: PageError,
        children: [
          {
            path: 'new',
            lazy: async () => ({
              Component: (await import('./agent/NewPolicyPage')).NewPolicyPage,
            }),
          },
          {
            path: ':id',
            lazy: async () => ({ Component: (await import('./agent/PolicyPage')).PolicyPage }),
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
