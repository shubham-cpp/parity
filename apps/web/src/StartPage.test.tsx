import type { QuotesView } from '@parity/contracts';
import { ParityTheme } from '@parity/ui';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from './routes';
import { offerView } from './test-offer';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function renderAt(path: string, queryClient = new QueryClient()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <ParityTheme>
        <RouterProvider router={router} />
      </ParityTheme>
    </QueryClientProvider>,
  );
  return router;
}

const healthy = () => Response.json({ status: 'ok', database: 'up' });
const unavailable = () =>
  Response.json({ status: 'unavailable', database: 'down' }, { status: 503 });

const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message, requestId: 'r' } }, { status });
const expiresAt = '2026-12-20T12:00:00.000Z';
/** Answers each request by its method and path. Everything else finds no demo and good health. */
function server(answers: Record<string, () => Response>) {
  const changes: string[] = [];
  fetchMock.mockImplementation((url, init) => {
    const path = `${init?.method ?? 'GET'} ${(url as string).replace('/api/v1/', '')}`;
    if (init?.method) changes.push(init.body ? `${path} ${init.body as string}` : path);
    const answer = answers[path];
    if (answer) return Promise.resolve(answer());
    if (path === 'GET health') return Promise.resolve(healthy());
    if (path === 'GET demo') return Promise.resolve(Response.json({ demo: null }));
    return Promise.resolve(refusal(404, 'NOT_FOUND', `Nothing at ${path}`));
  });
  return changes;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });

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
    const replies = [unavailable, healthy];
    server({ 'GET health': () => (replies.shift() ?? healthy)() });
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

  it('does not check again because the visitor came back to the tab', async () => {
    server({});
    renderAt('/');
    await screen.findByText('The demo is ready');
    const checks = () => fetchMock.mock.calls.filter(([url]) => url === '/api/v1/health').length;
    const status = screen.getByText('The demo is ready');
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    focusManager.setFocused(undefined);
    expect(checks()).toBe(1);
    expect(screen.getByText('The demo is ready')).toBe(status);
  });

  it('skips ahead once on a double click, and drops what it had loaded of the bakery', async () => {
    const policy = {
      state: 'unread',
      id: 'p1',
      revision: 2,
      title: 'Juniper Street Bakery',
      expiresAt,
      sent: null,
      pages: ['One page'],
    };
    const quotes: QuotesView = {
      policyId: 'p1',
      revision: 2,
      title: 'Juniper Street Bakery',
      expiresAt,
      sent: null,
      prepared: { values: true, answers: true },
      currentPremiumCents: 347_600,
      quotes: [],
    };
    const changes = server({
      'POST demo': () => Response.json({ expiresAt }),
      'POST policies/prepared': () => Response.json(policy),
      'GET policies/p1/quotes': () => Response.json(quotes),
    });
    const queryClient = new QueryClient();
    queryClient.setQueryData(['policy', 'p1'], { ...policy, revision: 0 });
    const router = renderAt('/', queryClient);
    const skip = await screen.findByRole('button', { name: 'Skip ahead to the three quotes' });
    fireEvent.click(skip);
    fireEvent.click(skip);
    await screen.findByText('Prepared example.');
    expect(router.state.location.pathname).toBe('/policies/p1/quotes');
    expect(changes).toEqual(['POST demo', 'POST policies/prepared']);
    expect(queryClient.getQueryData(['policy', 'p1'])).toEqual(policy);
    const linkTo = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(linkTo('See the values')).toBe('/policies/p1');
    expect(linkTo('See the answers')).toBe('/policies/p1/questions');
  });

  it('says why it cannot skip ahead', async () => {
    server({ 'POST demo': () => refusal(429, 'DEMO_BUSY', 'Too many demos.') });
    renderAt('/');
    const skip = await screen.findByRole('button', { name: /^Skip ahead/ });
    const main = within(screen.getByRole('main')).getByRole('link', { name: 'Try the demo' });
    expect(main.compareDocumentPosition(skip)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(skip);
    expect((await screen.findByRole('alert')).textContent).toBe('Too many demos.');
  });
});

describe('a fresh demo', () => {
  const running = (isEmpty: boolean) => () => Response.json({ demo: { expiresAt, isEmpty } });
  const fresh = () => Response.json({ expiresAt });

  it('is offered on the start page only while there is something to leave', async () => {
    for (const isEmpty of [true, false]) {
      server({ 'GET demo': running(isEmpty) });
      renderAt('/');
      await screen.findByText('The demo is ready');
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
      const offered = screen.queryAllByRole('button', { name: 'Start a fresh demo' });
      expect(offered).toHaveLength(isEmpty ? 0 : 1);
      cleanup();
    }
  });

  it('says what becomes of the old one, and starts once', async () => {
    const changes = server({ 'GET demo': running(false), 'POST demo/fresh': fresh });
    const queryClient = new QueryClient();
    queryClient.setQueryData(['policy', 'p1'], { title: 'Of the old demo' });
    const router = renderAt('/', queryClient);
    fireEvent.click(await screen.findByRole('button', { name: 'Start a fresh demo' }));
    const panel = screen.getByRole('group', { name: 'Start a fresh demo?' });
    expect(document.activeElement).toBe(panel);
    expect(panel.textContent).toMatch(
      /cannot come back.*deleted.*link that you sent.*keeps working/,
    );
    fireEvent.click(button('Keep this demo'));
    expect(document.activeElement).toBe(button('Start a fresh demo'));
    expect(changes).toEqual([]);

    fireEvent.click(button('Start a fresh demo'));
    const start = button('Start fresh');
    fireEvent.click(start);
    fireEvent.click(start);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/policies/new');
    });
    expect(changes).toEqual(['POST demo/fresh {"leaveOffer":false}']);
    await waitFor(() => {
      expect(queryClient.getQueryData(['policy', 'p1'])).toBeUndefined();
    });
  });

  it('asks about an offer that only the server knows of', async () => {
    let isFirst = true;
    const changes = server({
      'GET demo': running(false),
      'POST demo/fresh': () => {
        if (!isFirst) return fresh();
        isFirst = false;
        return refusal(409, 'OFFER_WOULD_BE_LEFT', 'An offer is out.');
      },
    });
    const router = renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Start a fresh demo' }));
    fireEvent.click(button('Start fresh'));
    const panel = await screen.findByRole('group', { name: /An offer is still out/ });
    expect(panel.textContent).toMatch(/client can still open.*no longer.*bind the policy/);
    expect(document.activeElement).toBe(panel);
    fireEvent.click(button('Leave the offer and start fresh'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/policies/new');
    });
    expect(changes).toEqual([
      'POST demo/fresh {"leaveOffer":false}',
      'POST demo/fresh {"leaveOffer":true}',
    ]);
  });

  it('is offered where nothing can be changed, and asks about the offer there at once', async () => {
    const at = '2026-12-19T14:00:00.000Z';
    for (const state of ['sent', 'bound'] as const) {
      const quotes: QuotesView = {
        policyId: 'p1',
        revision: 2,
        title: 'Juniper Street Bakery',
        expiresAt,
        sent: { carrierId: 'northgale', state },
        prepared: { values: false, answers: false },
        currentPremiumCents: null,
        quotes: [],
      };
      server({ 'GET policies/p1/quotes': () => Response.json(quotes) });
      renderAt('/policies/p1/quotes');
      fireEvent.click(await screen.findByRole('button', { name: 'Start a fresh demo' }));
      screen.getByRole('group', {
        name: state === 'sent' ? /An offer is still out/ : 'Start a fresh demo?',
      });
      cleanup();
    }
    const bound = offerView({ state: 'bound', bound: { policyNumber: 'DEMO-1', at }, blocks: [] });
    server({ 'GET policies/p1/offer': () => Response.json({ ...bound, offer: null }) });
    renderAt('/policies/p1/offer');
    await screen.findByRole('button', { name: 'Start a fresh demo' });
  });
});

it('offers a way back from an unknown address', () => {
  renderAt('/nowhere');
  expect(screen.getByRole('link', { name: /start page/i }).getAttribute('href')).toBe('/');
});
