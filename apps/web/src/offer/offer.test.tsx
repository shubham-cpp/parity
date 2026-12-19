import { noteLength, signRequestSchema, type ClientOffer } from '@parity/contracts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  clientOffer,
  items,
  offerItem,
  sentBackByClient,
  signedByClient,
  snapshot,
} from '../test-offer';
import { limits } from './OfferForm';
import { OfferPage } from './OfferPage';

const token = 'secret-of-the-link';
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

type Reply = ClientOffer | Response | 'lost';
/** Answers the requests in this order. One more request than that fails the test. */
function replies(...list: Reply[]) {
  for (const reply of list) {
    if (reply === 'lost') fetchMock.mockRejectedValueOnce(new TypeError('no connection'));
    else fetchMock.mockResolvedValueOnce(reply instanceof Response ? reply : Response.json(reply));
  }
}
const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message, requestId: 'r1' } }, { status });
const gone = () => refusal(404, 'LINK_NOT_VALID', 'This link does not work.');

const asked = () => fetchMock.mock.calls.map(([url]) => url as string);
const lastBody = () => JSON.parse(fetchMock.mock.lastCall?.[1]?.body as string) as unknown;

async function open(...list: Reply[]) {
  replies(...list);
  render(<OfferPage token={token} />);
  await screen.findByRole('heading', { level: 1 });
}
const title = () => screen.getByRole('heading', { level: 1 });
const button = (name: string) => screen.getByRole('button', { name });
const choose = (item: RegExp, choice: string) => {
  fireEvent.click(
    within(screen.getByRole('group', { name: item })).getByRole('radio', { name: choice }),
  );
};
const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Your full name' });
const statement = () => screen.getByRole<HTMLInputElement>('checkbox');
function fillIn() {
  choose(/Water backup/, 'I accept this');
  choose(/Property deductible/, 'I accept this');
  fireEvent.change(nameField(), { target: { value: 'Maria Lopez' } });
  fireEvent.click(statement());
}
const expectKept = () => {
  expect(screen.getAllByRole('radio', { name: 'I accept this', checked: true })).toHaveLength(2);
  expect(nameField().value).toBe('Maria Lopez');
  expect(statement().checked).toBe(true);
};

it('leads with the price and the number of things given up', async () => {
  const titleOf = async (changes: Partial<typeof snapshot>) => {
    await open(clientOffer({ snapshot: { ...snapshot, ...changes } }));
    const text = title().textContent;
    cleanup();
    return text;
  };
  expect(await titleOf({})).toBe('You would pay $575 less a year and give up 2 things');
  expect(await titleOf({ currentPremiumCents: null, items: [items.water] })).toBe(
    'You would pay $2,901 a year and give up 1 thing',
  );
  expect(await titleOf({ currentPremiumCents: 280_100, items: [] })).toBe(
    'You would pay $100 more a year',
  );
  expect(await titleOf({ currentPremiumCents: 290_100, items: [items.waiting] })).toBe(
    'You would pay the same as today',
  );
});

it('says that the current policy is silent, and who gave a value', async () => {
  const waiting = { ...items.waiting, quoteFrom: 'agent' as const };
  const water = { ...items.water, currentFrom: 'agent' as const };
  await open(clientOffer({ snapshot: { ...snapshot, items: [waiting, water] } }));
  const card = (name: string) =>
    within(screen.getByRole('heading', { name }).closest('li') ?? document.body);
  card('Business income waiting period').getByText('Your current policy does not say');
  card('Business income waiting period').getByText('Your agent asked Northgale');
  card('Water backup').getByText('Entered by your agent');
  card('Water backup').getByText('Nothing is kept below ground.');
  screen.getByText(/For 1 item, your current policy does not say what you have today/);
});

it('shows every item of the offer somewhere', async () => {
  const { finding } = items.spoilage;
  const other = offerItem({ ...finding, itemId: 'contents', result: 'not_applicable' });
  await open(clientOffer({ snapshot: { ...snapshot, items: [...snapshot.items, other] } }));
  for (const name of [
    'Water backup',
    'Property deductible',
    'Cyber incident',
    'Spoilage',
    'Business personal property',
  ]) {
    screen.getByText(name);
  }
  screen.getByText('1 item stays the same, 1 item does not apply to you');
  expect(document.body.textContent).not.toMatch(/fully covered/i);
});

it('asks for what is missing, one after the other, and sends nothing before', async () => {
  await open(clientOffer());
  fireEvent.click(button('Sign'));
  const [first] = screen.getAllByRole('radio');
  expect(document.activeElement).toBe(first);
  screen.getByText('Choose one for Property deductible.');
  choose(/Water backup/, 'I accept this');
  choose(/Property deductible/, 'I accept this');
  fireEvent.change(nameField(), { target: { value: '  ' } });
  fireEvent.click(button('Sign'));
  expect(document.activeElement).toBe(nameField());
  fireEvent.change(nameField(), { target: { value: 'Maria Lopez' } });
  fireEvent.click(button('Sign'));
  expect(document.activeElement).toBe(statement());
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('signs exactly what was shown, with the secret in a header only', async () => {
  await open(clientOffer(), clientOffer(signedByClient));
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
  expect(document.activeElement).toBe(title());
  expect(lastBody()).toEqual({
    name: 'Maria Lopez',
    fingerprint: 'f'.repeat(64),
    acknowledged: ['water_backup', 'property_deductible'],
    agreed: true,
  });
  expect(asked()).toEqual(['/api/v1/client-offer', '/api/v1/client-offer/signature']);
  for (const [, init] of fetchMock.mock.calls) {
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${token}`);
  }
});

it('signs once, however often the button is pressed', async () => {
  await open(clientOffer(), clientOffer(signedByClient));
  fillIn();
  for (let press = 0; press < 3; press++) fireEvent.click(button(press ? 'Signing…' : 'Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('shows the signature when only the reply got lost', async () => {
  await open(clientOffer(), 'lost', clientOffer(signedByClient));
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
  screen.getByText('Maria Lopez');
});

it('keeps what was entered when nothing arrived, and can try again', async () => {
  await open(clientOffer(), 'lost', 'lost');
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByText(/your answer may not have arrived/);
  expectKept();

  replies('lost', clientOffer()); // it still says that nothing was signed
  fireEvent.click(button('Sign'));
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
  await screen.findByText(/your answer may not have arrived/);
  expectKept();

  replies(refusal(400, 'INVALID', 'Enter at least one letter or number'));
  fireEvent.click(button('Sign'));
  await screen.findByText('Enter at least one letter or number');
  expectKept();

  replies(clientOffer(signedByClient));
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
});

it('shows the answer that was given in another window', async () => {
  await open(
    clientOffer(),
    refusal(409, 'ALREADY_SENT_BACK', 'Already sent back.'),
    clientOffer(sentBackByClient),
  );
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You sent it back' });
  screen.getByText('We had a flood.');
});

it('says one thing about every link that does not work, also while signing', async () => {
  await open(gone());
  expect(title().textContent).toBe('This link does not work');
  expect(screen.queryByRole('button')).toBeNull();
  cleanup();
  await open(clientOffer(), gone());
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'This link does not work' });
});

it('loads again after a lost connection', async () => {
  await open('lost');
  expect(title().textContent).toBe('Your offer did not load');
  replies(clientOffer());
  fireEvent.click(button('Try again'));
  await screen.findByRole('heading', { name: /^You would pay/ });
  expect(document.activeElement).toBe(title());
});

it('sends back what the client does not accept', async () => {
  await open(clientOffer(), clientOffer(sentBackByClient));
  choose(/Property deductible/, 'I accept this');
  choose(/Water backup/, 'I don’t accept this');
  expect(screen.queryByRole('button', { name: 'Sign' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' We had a flood. ' } });
  fireEvent.click(button('Send it back'));
  await screen.findByRole('heading', { name: 'You sent it back' });
  expect(document.activeElement).toBe(title());
  expect(asked()[1]).toBe('/api/v1/client-offer/refusal');
  expect(lastBody()).toEqual({ items: ['water_backup'], note: 'We had a flood.' });
});

it('needs a note when no item is refused, and goes back to signing without a loss', async () => {
  await open(clientOffer());
  fillIn();
  fireEvent.click(button('Send it back instead'));
  await waitFor(() => {
    expect(document.activeElement?.textContent).toBe('Send it back to your agent');
  });
  fireEvent.click(button('Send it back'));
  screen.getByText('Write what should change.');
  expect(document.activeElement).toBe(screen.getByRole('textbox'));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(button('Go back to signing'));
  await waitFor(() => {
    expect(document.activeElement?.textContent).toBe('Sign, or send it back');
  });
  expectKept();
});

it('finds out when the agent has completed the switch', async () => {
  await open(clientOffer(signedByClient));
  const bound = { policyNumber: 'DEMO-12345678', at: '2026-12-19T14:00:00.000Z' };
  replies(clientOffer({ ...signedByClient, state: 'bound', bound }));
  fireEvent.click(button('Check if it is complete'));
  await screen.findByRole('heading', { name: 'Your policy with Northgale is in place' });
  screen.getByText('DEMO-12345678');
  screen.getByText(/not a real policy/);
  screen.getByText(/not a legal signature/);
});

it('has the same limits as the API, whose schemas it does not load', () => {
  expect(limits.note).toBe(noteLength);
  const sign = (length: number) =>
    signRequestSchema.safeParse({
      name: 'a'.repeat(length),
      fingerprint: 'f'.repeat(64),
      acknowledged: [],
      agreed: true,
    }).success;
  expect([sign(limits.name), sign(limits.name + 1)]).toEqual([true, false]);
});
