import { ParityTheme } from '@parity/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from './routes';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ParityTheme>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </ParityTheme>
    </QueryClientProvider>,
  );
}

const healthy = () => Response.json({ status: 'ok', database: 'up' });
const unavailable = () =>
  Response.json({ status: 'unavailable', database: 'down' }, { status: 503 });

describe('start page', () => {
  it('says what Parity is and carries the disclosure', async () => {
    fetchMock.mockResolvedValue(healthy());
    renderAt('/');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain(
      'cheaper policy',
    );
    expect(screen.getByRole('contentinfo').textContent).toContain('Not affiliated');
    await screen.findByText('Connected');
  });

  it('shows that the API runs while its database is down, then recovers', async () => {
    fetchMock.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(healthy());
    renderAt('/');
    expect(await screen.findByText('Running')).toBeTruthy();
    expect(screen.getByText('Not reachable')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /check again/i }));
    expect(await screen.findByText('Connected')).toBeTruthy();
  });

  it('does not guess about the database when the API is unreachable', async () => {
    fetchMock.mockResolvedValue(new Response('Bad gateway', { status: 502 }));
    renderAt('/');
    expect(await screen.findByText('Not reachable')).toBeTruthy();
    expect(screen.getByText('Unknown while the API is down')).toBeTruthy();
  });
});

it('offers a way back from an unknown address', () => {
  renderAt('/nowhere');
  expect(screen.getByRole('link', { name: /start page/i }).getAttribute('href')).toBe('/');
});
