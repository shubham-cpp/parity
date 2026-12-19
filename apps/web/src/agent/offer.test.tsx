import type { OfferItem, OfferView, ReviewView } from '@parity/contracts';
import { ParityTheme } from '@parity/ui';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { routes } from '../routes';
import { offerView, sentBackByClient, signedByClient, snapshot } from '../test-offer';
import { linkOf, rememberLink } from './offer-link';

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** What the server has now. A change answers, loses its reply, or is refused. */
function server(first: OfferView | ReviewView) {
  const state = { view: first, change: (): Response | 'lost' => Response.json(state.view) };
  const changes: string[] = [];
  fetchMock.mockImplementation((url, init) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') return Promise.resolve(Response.json(state.view));
    changes.push(`${method} ${url as string}`);
    const reply = state.change();
    return reply === 'lost' ? Promise.reject(new TypeError('lost')) : Promise.resolve(reply);
  });
  return { state, changes };
}
async function open(path = '/policies/p1/offer') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ParityTheme>
        <RouterProvider router={router} />
      </ParityTheme>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { level: 1 });
  return router;
}
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const signed = (changes = {}) => offerView({ ...signedByClient, blocks: [], ...changes }, 21);
const bound = () =>
  signed({
    state: 'bound',
    bound: { policyNumber: 'DEMO-12345678', at: '2026-12-19T14:00:00.000Z' },
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('asks for news while the client has something to do, and only while it is looked at', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const { state } = server(offerView({ state: 'sent', openedAt: null }));
  await open();
  expect(title()).toBe('Sent to the client');
  const count = () => fetchMock.mock.calls.length;

  act(() => {
    focusManager.setFocused(false);
  });
  const whileHidden = count();
  await wait(30_000);
  expect(count()).toBe(whileHidden);

  act(() => {
    focusManager.setFocused(true);
  });
  state.view = offerView();
  await wait(6_000);
  expect(title()).toBe('The client opened the offer');
  state.view = signed();
  await wait(6_000);
  expect(title()).toBe('The client signed');
  const whenSigned = count();
  await wait(30_000);
  expect(count()).toBe(whenSigned);
});

it('shows the link only for the offer it belongs to', async () => {
  server(offerView());
  rememberLink('p1', { sentAt: '2026-12-01T00:00:00.000Z', token: 'old' });
  expect(linkOf('p1', snapshot.sentAt)).toBeNull();
  await open();
  screen.getByRole('heading', { name: 'The link is not available here' });
  cleanup();
  rememberLink('p1', { sentAt: snapshot.sentAt, token: 'new' });
  await open();
  const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Link for the client' });
  expect(field.value).toBe(`${location.origin}/offer#new`);

  // Without a clipboard the text is selected, so that it can still be copied.
  fireEvent.click(button('Copy the link'));
  await screen.findByText(/could not be copied. It is selected now/);
  expect(field.selectionEnd).toBe(field.value.length);
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  fireEvent.click(button('Copy the link'));
  await screen.findByText('Link copied.');
  expect(writeText).toHaveBeenCalledWith(field.value);
});

it('says what blocks binding, also after the signature', async () => {
  const { state } = server(offerView());
  await open();
  screen.getByText('The client has not signed yet.');
  expect(screen.queryByRole('button', { name: /bind/ })).toBeNull();
  cleanup();
  state.view = signed({ blocks: ['quote_changed'] });
  await open();
  screen.getByText(/Northgale’s quote is no longer the one you sent/);
  expect(screen.queryByRole('button', { name: /bind/ })).toBeNull();
});

it('binds once, and shows the policy when only the reply got lost', async () => {
  const { state, changes } = server(signed());
  await open();
  expect(screen.queryByRole('textbox')).toBeNull(); // no payment data of any kind
  state.change = () => {
    state.view = bound();
    return 'lost';
  };
  const bind = button('Pay and bind (demo)');
  fireEvent.click(bind);
  fireEvent.click(bind);
  await screen.findByText(/but the policy was bound/);
  expect(changes).toEqual(['POST /api/v1/policies/p1/offer/binding?revision=21']);
  expect(title()).toBe('The policy is bound');
  screen.getByText('DEMO-12345678');
  screen.getByText(/not a real policy/);
  expect(screen.queryByRole('button', { name: 'Take the offer back' })).toBeNull();
});

it('says so when the policy was not bound', async () => {
  const { state } = server(signed());
  await open();
  state.change = () => {
    state.view = signed({ blocks: ['quote_changed'] });
    return Response.json(
      { error: { code: 'QUOTE_CHANGED', message: 'The quote has changed.', requestId: 'r' } },
      { status: 409 },
    );
  };
  fireEvent.click(button('Pay and bind (demo)'));
  await screen.findByText('The quote has changed.');
  expect(title()).toBe('The client signed');
  expect(screen.queryByRole('button', { name: /bind/ })).toBeNull();
});

it('says what is lost before it takes an offer back', async () => {
  const { state, changes } = server(signed());
  await open();
  fireEvent.click(button('Take the offer back'));
  screen.getByText(/link stops working, and their signature is deleted/);
  expect(changes).toEqual([]);
  fireEvent.click(button('Leave it'));
  expect(document.activeElement).toBe(button('Take the offer back'));
  fireEvent.click(button('Take the offer back'));
  state.change = () => {
    state.view = { ...offerView(), sent: null, offer: null };
    return 'lost';
  };
  fireEvent.click(button('Take it back'));
  await screen.findByRole('heading', { name: 'No offer is out with this client' });
  expect(changes).toEqual(['DELETE /api/v1/policies/p1/offer?revision=21']);
});

it('shows what the client does not accept', async () => {
  server(offerView(sentBackByClient));
  await open();
  expect(title()).toBe('The client sent it back');
  screen.getByText('Water backup');
  screen.getByText('We had a flood.');
  button('Take the offer back');
});

/* The other pages of a client, while an offer is out and after it came back. */

const reviewItem = ({ finding, acceptedBecause }: OfferItem) => ({
  finding,
  acceptedBecause,
  canSupply: false,
  isSupplied: false,
  suppliedBefore: null,
  restore: null,
});
function review(changes: Partial<ReviewView> = {}): ReviewView {
  const { policyId, title, expiresAt } = offerView();
  return {
    policyId,
    title,
    expiresAt,
    revision: 20,
    sent: null,
    currentPremiumCents: snapshot.currentPremiumCents,
    carrier: snapshot.carrier,
    returned: null,
    result: {
      status: 'quoted',
      premiumCents: 290_100,
      differenceCents: -57_500,
      breakdown: snapshot.breakdown,
      endorsements: [{ id: 'more', label: 'More spoilage', priceCents: 18_500 }],
      items: snapshot.items.map(reviewItem),
      blocks: [],
    },
    ...changes,
  };
}
const openReview = async () => open('/policies/p1/quotes/northgale');

it('sends once, keeps the link, and goes on to the offer', async () => {
  const { state, changes } = server(review());
  const router = await openReview();
  state.change = () => {
    state.view = offerView({ state: 'sent', openedAt: null });
    return Response.json({ ...state.view, token: 'the-secret' });
  };
  const send = button('Send to the client');
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByRole('heading', { name: 'Sent to the client' });
  expect(changes).toEqual(['POST /api/v1/policies/p1/offer?revision=20']);
  expect(router.state.location.pathname).toBe('/policies/p1/offer');
  expect(screen.getByRole<HTMLInputElement>('textbox').value).toMatch(/\/offer#the-secret$/);
});

it('is locked as soon as an offer is out, even if nobody heard of it', async () => {
  const { state } = server(review());
  await openReview();
  expect(button('Remove: More spoilage').hasAttribute('disabled')).toBe(false);
  state.change = () => {
    state.view = review({ sent: { carrierId: 'northgale', state: 'sent' }, revision: 21 });
    return 'lost';
  };
  fireEvent.click(button('Send to the client'));
  await screen.findByText(/An offer is out with the client, so nothing here can be changed/);
  await screen.findByText(/The connection was lost/);
  expect(screen.queryByRole('button', { name: 'Send to the client' })).toBeNull();
  for (const name of ['Remove: More spoilage', 'Withdraw: Water backup']) {
    expect(button(name).hasAttribute('disabled')).toBe(true);
  }
  const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(links).toContain('/policies/p1/offer');
});

it('keeps in sight why the client sent the last offer back', async () => {
  server(review({ returned: { items: ['water_backup'], note: 'We had a flood.' } }));
  await openReview();
  const said = within(screen.getByRole('region', { name: 'The client sent this quote back' }));
  said.getByRole('link', { name: 'Water backup' });
  said.getByText('We had a flood.');
});
