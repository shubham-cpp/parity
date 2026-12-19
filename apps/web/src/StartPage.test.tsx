import { ParityTheme } from '@parity/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
    await screen.findByText('The demo is ready');
  });

  it('shows what really happens to the bakery with a cheaper quote', async () => {
    fetchMock.mockResolvedValue(healthy());
    renderAt('/');
    const figure = await screen.findByRole('figure');
    // Worked out by the packages when the app was built. These are the numbers of the demo itself.
    expect(figure.textContent).toContain('$3,476 a year');
    expect(figure.textContent).toContain('$2,901 a year');
    expect(figure.textContent).toContain('$575 less than today');
    const rows = within(figure)
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/^Water backup\$25,000 →.*Not coveredLost/);
    expect(rows[1]).toMatch(/^Spoilage\$50,000 →.*\$10,000Restored to \$50,000 by the agent$/);
    expect(rows[2]).toMatch(/^Property deductible.*Restored to \$1,000 by the agent$/);
  });

  it('says when the database is down, and checks again', async () => {
    fetchMock.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(healthy());
    renderAt('/');
    expect(await screen.findByText('The demo server cannot reach its database')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('The demo is ready')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
  });

  it('says when the server does not answer', async () => {
    fetchMock.mockResolvedValue(new Response('Bad gateway', { status: 502 }));
    renderAt('/');
    expect(await screen.findByText('The demo server does not answer')).toBeTruthy();
  });

  it('can skip ahead to the questions of the prepared bakery', async () => {
    fetchMock.mockImplementation((input) => {
      const url = input as string;
      if (url.endsWith('/health')) return Promise.resolve(healthy());
      return Promise.resolve(
        Response.json({ error: { code: 'TOO_MANY', message: 'Too many demos.' } }, { status: 429 }),
      );
    });
    renderAt('/');
    const main = await screen.findByRole('link', { name: 'Try the demo' });
    const skip = screen.getByRole('button', { name: /^Skip ahead/ });
    expect(main.compareDocumentPosition(skip)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(skip);
    expect((await screen.findByRole('alert')).textContent).toBe('Too many demos.');
  });
});

it('offers a way back from an unknown address', () => {
  renderAt('/nowhere');
  expect(screen.getByRole('link', { name: /start page/i }).getAttribute('href')).toBe('/');
});
