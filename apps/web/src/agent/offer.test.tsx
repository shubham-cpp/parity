import type { OfferItem, OfferView, ReviewView } from '@parity/contracts';
import { ParityTheme } from '@parity/ui';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { routes } from '../routes';
import { offerView, sentBackByClient, signedByClient, snapshot } from '../test-offer';
import { dayText } from '../wording';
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
  vi.unstubAllEnvs();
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
  expect(title()).toBe('The link was opened'); // perhaps by the agent, in another window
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
  screen.getByText(/starting on January 15, 2027/);
  screen.getByText('January 15, 2027'); // in the record
  button('Start a fresh demo');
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

it('can take back an offer that another release sent and this one cannot show', async () => {
  const outdated = (state: 'signed' | 'bound') => ({
    ...offerView(),
    offer: null,
    sent: { carrierId: null, state },
  });
  const { state, changes } = server(outdated('signed'));
  const router = await open();
  expect(title()).toBe('This offer can no longer be used');
  screen.getByText(/link does not work any more/);
  expect(screen.queryByRole('button', { name: /bind/ })).toBeNull();
  state.change = () => {
    state.view = { ...offerView(), sent: null, offer: null };
    return Response.json(state.view);
  };
  fireEvent.click(button('Take the offer back'));
  fireEvent.click(button('Take it back'));
  await vi.waitFor(() => {
    expect(router.state.location.pathname).toBe('/policies/p1/quotes');
  });
  expect(changes).toEqual(['DELETE /api/v1/policies/p1/offer?revision=20']);
  cleanup();

  // A bound policy stays bound.
  state.view = outdated('bound');
  await open();
  expect(title()).toBe('The policy is bound');
  screen.getByText(/can no longer be shown/);
  button('Start a fresh demo');
  expect(screen.queryByRole('button', { name: 'Take the offer back' })).toBeNull();
});

it('keeps saying why when the offer is gone', async () => {
  const { state } = server(signed());
  await open();
  state.change = () => {
    state.view = { ...offerView(), sent: null, offer: null };
    return Response.json(
      { error: { code: 'CASE_CHANGED', message: 'Changed.', requestId: 'r' } },
      { status: 409 },
    );
  };
  fireEvent.click(button('Pay and bind (demo)'));
  await screen.findByRole('heading', { name: 'No offer is out with this client' });
  screen.getByText(/something about this client was changed meanwhile/);
});

it('says that the offer was taken back when only the reply got lost', async () => {
  const { state } = server(signed());
  await open();
  state.change = () => {
    state.view = { ...offerView(), sent: null, offer: null };
    return 'lost';
  };
  fireEvent.click(button('Take the offer back'));
  fireEvent.click(button('Take it back'));
  await screen.findByRole('heading', { name: 'No offer is out with this client' });
  screen.getByText(/but the offer was taken back/);
});

it('says so when it cannot ask for news, until it can again', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  server(offerView());
  await open();
  const working = fetchMock.getMockImplementation();
  fetchMock.mockImplementation(() => Promise.reject(new TypeError('no connection')));
  await wait(20_000);
  screen.getByText(/could not be loaded/);
  screen.getByText(/tries again by itself/);
  expect(title()).toBe('The link was opened');
  if (working) fetchMock.mockImplementation(working);
  await wait(6_000);
  expect(screen.queryByText(/could not be loaded/)).toBeNull();
});

it('keeps the link when the browser stores nothing', () => {
  vi.stubGlobal('sessionStorage', {
    getItem: () => null,
    setItem: () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
    removeItem: () => undefined,
    clear: () => undefined,
  });
  expect(() => {
    rememberLink('p9', { sentAt: snapshot.sentAt, token: 'kept' });
  }).not.toThrow();
  expect(linkOf('p9', snapshot.sentAt)).toBe(`${location.origin}/offer#kept`);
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
  const { policyId, title: name, expiresAt, prepared } = offerView();
  return {
    prepared,
    policyId,
    title: name,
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

/** In the agent's own calendar, as `<input type="date">` has it. */
function inDays(days: number) {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return day.toLocaleDateString('en-CA'); // 2027-03-01
}

it('has the agent choose the day the policy starts, from today to 90 days ahead', async () => {
  const { changes } = server(review());
  await openReview();
  const field = screen.getByLabelText<HTMLInputElement>('New policy starts');
  expect(field.type).toBe('date');
  expect([field.value, field.min, field.max]).toEqual([inDays(1), inDays(0), inDays(90)]);
  for (const wrong of ['', inDays(-1), inDays(91)]) {
    fireEvent.change(field, { target: { value: wrong } });
    fireEvent.click(button('Send to the client'));
    screen.getByText(`Choose a day from ${dayText(inDays(0))} to ${dayText(inDays(90))}.`);
    expect(document.activeElement).toBe(field);
  }
  expect(changes).toEqual([]);
  fireEvent.change(field, { target: { value: inDays(90) } });
  fireEvent.click(button('Send to the client'));
  await vi.waitFor(() => {
    expect(changes).toHaveLength(1);
  });
  expect(
    JSON.parse(
      fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body as string,
    ),
  ).toMatchObject({
    startsOn: inDays(90),
  });
});

it.for([
  ['Pacific/Kiritimati', '2026-12-20', '2026-12-21'], // already the next day there
  ['Pacific/Pago_Pago', '2026-12-19', '2026-12-20'],
])('counts days in the calendar of the agent: %s', async ([timeZone, today, tomorrow]) => {
  vi.stubEnv('TZ', timeZone);
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-19T11:30:00.000Z') });
  server(review());
  await openReview();
  const field = screen.getByLabelText<HTMLInputElement>('New policy starts');
  expect([field.min, field.value]).toEqual([today, tomorrow]);
});

it('names the day a policy starts as it is, in every time zone', () => {
  expect(dayText('2027-03-01')).toBe('March 1, 2027');
});

it('says that a day which has passed needs a new offer', async () => {
  server(signed({ blocks: ['start_passed'] }));
  await open();
  screen.getByText(/January 15, 2027, and that day is over. Take the offer back/);
  button('Take the offer back');
  expect(screen.queryByRole('button', { name: /bind/ })).toBeNull();
});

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

it('can write the client an answer after a refusal, and only then', async () => {
  const { state } = server(
    review({ returned: { carrier: 'Northgale', items: [], note: 'Too expensive.' } }),
  );
  await openReview();
  const field = screen.getByRole('textbox', { name: /Answer to the client/ });
  state.change = () =>
    Response.json(
      { error: { code: 'UNCHANGED_SINCE_REFUSAL', message: 'The same offer.', requestId: 'r' } },
      { status: 409 },
    );
  fireEvent.click(button('Send to the client'));
  await screen.findByText('The same offer.');
  fireEvent.change(field, { target: { value: ' As agreed on the phone. ' } });
  fireEvent.click(button('Send to the client'));
  await screen.findByText('The same offer.');
  const bodies = fetchMock.mock.calls.flatMap(([, init]) =>
    init?.method === 'POST' ? [JSON.parse(init.body as string) as unknown] : [],
  );
  expect(bodies).toEqual([
    { carrierId: 'northgale', startsOn: inDays(1), message: null },
    { carrierId: 'northgale', startsOn: inDays(1), message: 'As agreed on the phone.' },
  ]);
  cleanup();
  state.view = review();
  await openReview();
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('keeps in sight why the client sent the last offer back', async () => {
  const returned = { items: ['water_backup' as const], note: 'We had a flood.' };
  const { state } = server(review({ returned: { ...returned, carrier: 'Northgale' } }));
  await openReview();
  const said = within(screen.getByRole('region', { name: 'The client sent this quote back' }));
  said.getByRole('link', { name: 'Water backup' });
  said.getByText('We had a flood.');
  cleanup();

  // Also on the quote of another carrier, where the agent can answer it as well.
  state.view = review({ returned: { ...returned, carrier: 'Brindlemoor' } });
  await openReview();
  const other = screen.getByRole('region', { name: 'The client sent Brindlemoor’s quote back' });
  within(other).getByText('We had a flood.');
  screen.getByRole('textbox', { name: /Answer to the client/ });
});
