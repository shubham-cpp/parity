import type { RouteObject } from 'react-router';

import { Layout } from './Layout';
import { NotFoundPage } from './NotFoundPage';
import { PageError, PageLoading } from './PageStates';
import { StartPage } from './StartPage';

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      {
        // The first page most visitors see comes with the script, so it waits for nothing more.
        index: true,
        Component: StartPage,
        ErrorBoundary: PageError,
      },
      {
        // The pages for the agent load on demand.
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
          {
            path: ':id/questions',
            lazy: async () => ({
              Component: (await import('./agent/QuestionsPage')).QuestionsPage,
            }),
          },
          {
            path: ':id/quotes',
            lazy: async () => ({ Component: (await import('./agent/QuotesPage')).QuotesPage }),
          },
          {
            path: ':id/quotes/:carrierId',
            lazy: async () => ({ Component: (await import('./agent/ReviewPage')).ReviewPage }),
          },
          {
            path: ':id/offer',
            lazy: async () => ({ Component: (await import('./agent/OfferPage')).OfferPage }),
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
