import { noteLength, signRequestSchema } from '@parity/contracts';
import type { ClientOffer } from '@parity/contracts';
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
  sessionStorage.clear();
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
  const silent = { ...items.waiting, currentFrom: 'agent' as const };
  await open(clientOffer({ snapshot: { ...snapshot, items: [waiting, water] } }));
  const card = (name: string) =>
    within(screen.getByRole('heading', { name }).closest('li') ?? document.body);
  card('Business income waiting period').getByText('The current policy does not say');
  card('Business income waiting period').getByText(/^Accepting means/);
  card('Business income waiting period').getByText('Your agent asked Northgale');
  card('Water backup').getByText('Entered by your agent');
  expect(card('Water backup').queryByText(/^Accepting means/)).toBeNull();
  card('Water backup').getByText(items.water.acceptedBecause ?? '');
  screen.getByText(/For 1 item, your current policy does not say what you have today/);
  cleanup();
  // The agent looked and found nothing, which is no value that anybody entered.
  await open(clientOffer({ snapshot: { ...snapshot, items: [silent] } }));
  expect(screen.queryByText('Entered by your agent')).toBeNull();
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
  screen.getByText('1 item without a difference, 1 item that does not apply');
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

/** Answers in this window after the other answer was given in another one. */
function answerTooLate(stored: Partial<ClientOffer>, lostReply = false) {
  replies(
    lostReply ? 'lost' : refusal(409, 'ALREADY_ANSWERED', 'Already answered.'),
    clientOffer(stored),
  );
  fireEvent.click(button(screen.queryByRole('button', { name: 'Sign' }) ? 'Sign' : 'Send it back'));
  return screen.findByRole('heading', { level: 1, name: /already/ });
}
const conflict = () => within(screen.getByRole('alert'));

it('says that sending it back came too late, and keeps the note', async () => {
  for (const lostReply of [false, true]) {
    await open(clientOffer());
    choose(/Water backup/, 'I don’t accept this');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Please add it again.' } });
    await answerTooLate(signedByClient, lostReply);
    expect(title().textContent).toBe('This offer is already signed');
    conflict().getByText('Your answer was not recorded');
    conflict().getByText(/already been signed as Maria Lopez/);
    conflict().getByText(/call your agent/);
    conflict().getByText('Please add it again.');
    conflict().getByText(/Water backup/);

    // It stays until the page is closed, because the note is nowhere else.
    replies(clientOffer(signedByClient));
    fireEvent.click(button('Check if it is complete'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
    conflict().getByText('Please add it again.');
    cleanup();
    fetchMock.mockReset();
    sessionStorage.clear();
  }
});

it('says that a signature came too late, also one with another name', async () => {
  await open(clientOffer());
  fillIn();
  await answerTooLate(sentBackByClient);
  expect(title().textContent).toBe('This offer was already sent back');
  conflict().getByText('Your answer was not recorded');
  conflict().getByText(/You tried to sign.*already been sent back/);
  screen.getByText('We had a flood.');
  cleanup();

  await open(clientOffer());
  fillIn();
  fireEvent.change(nameField(), { target: { value: 'Ana Lopez' } });
  await answerTooLate(signedByClient);
  conflict().getByText(/You tried to sign as Ana Lopez.*already been signed as Maria Lopez/);
});

it('says that another refusal came first when only the note differs', async () => {
  await open(clientOffer());
  choose(/Water backup/, 'I don’t accept this');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Please add it again.' } });
  await answerTooLate(sentBackByClient);
  conflict().getByText(/You tried to send this offer back.*already been sent back/);
  conflict().getByText('Please add it again.');
  screen.getByText('We had a flood.');
});

it('says nothing when the stored answer is the same one', async () => {
  await open(
    clientOffer(),
    refusal(409, 'ALREADY_SIGNED', 'Already signed.'),
    clientOffer(signedByClient),
  );
  fillIn();
  fireEvent.change(nameField(), { target: { value: ' Maria Lopez ' } });
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('points to the answers about the business before signing', async () => {
  await open(clientOffer());
  const list = screen.getByText('How many people?').closest('details');
  expect(list?.open).toBe(false); // the page stays short
  screen.getByRole('heading', { name: '1 answer about your business' });
  fireEvent.click(button('Check the 1 answer'));
  expect(list?.open).toBe(true);
  expect(document.activeElement).toBe(list?.querySelector('summary'));
});

it('keeps the choices, the name and the note when the page is loaded again', async () => {
  await open(clientOffer());
  choose(/Property deductible/, 'I accept this');
  fireEvent.change(nameField(), { target: { value: 'Maria Lopez' } });
  fireEvent.click(statement());
  choose(/Water backup/, 'I don’t accept this');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'We had a flood.' } });
  cleanup();

  await open(clientOffer());
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('We had a flood.');
  expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(2);
  choose(/Water backup/, 'I accept this');
  expect(nameField().value).toBe('Maria Lopez');
  // Agreeing is done anew each time.
  expect(statement().checked).toBe(false);
  cleanup();

  // Another offer starts empty.
  await open(clientOffer({ fingerprint: 'e'.repeat(64) }));
  expect(screen.queryByRole('radio', { checked: true })).toBeNull();
});

it('says what the client sent back last, how it stands now, and what the agent writes', async () => {
  const previous = {
    carrierName: 'Brindlemoor',
    sentBackAt: '2026-12-18T12:00:00.000Z',
    note: 'We had a flood.',
    items: [
      { itemId: 'water_backup', label: 'Water backup', was: 'Not covered', now: '$25,000' },
    ] satisfies NonNullable<ClientOffer['snapshot']['previous']>['items'],
  };
  await open(clientOffer({ snapshot: { ...snapshot, previous, message: 'As agreed.' } }));
  const section = within(screen.getByRole('region', { name: 'You sent an offer back' }));
  section.getByText(/Brindlemoor’s offer/);
  section.getByText('We had a flood.');
  section.getByText('Then: Not covered');
  section.getByText('$25,000');
  section.getByText('As agreed.');
  cleanup();
  await open(clientOffer());
  expect(screen.queryByText(/an offer back/)).toBeNull();
});

it('forgets what was entered once there is an answer', async () => {
  await open(clientOffer(), clientOffer(signedByClient));
  fillIn();
  const kept = () => Object.keys(sessionStorage).map((key) => sessionStorage.getItem(key));
  expect(kept().join()).toContain('Maria Lopez');
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
  expect(kept().join()).not.toContain('Maria Lopez');
});

it('works in a browser that blocks storage', async () => {
  vi.stubGlobal('sessionStorage', {
    getItem: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
    setItem: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
    removeItem: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
    clear: () => undefined,
  });
  await open(clientOffer(), clientOffer(signedByClient));
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'You signed' });
});

it('says that a signed offer was withdrawn, also after the page was loaded again', async () => {
  const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
  await open(clientOffer({ ...signedByClient, expiresAt }), gone());
  fireEvent.click(button('Check if it is complete'));
  await screen.findByRole('heading', { name: 'This offer was withdrawn' });
  screen.getByText(/Nothing is signed/);
  cleanup();
  await open(gone());
  expect(title().textContent).toBe('This offer was withdrawn');
  cleanup();

  // It is about this one link.
  replies(gone());
  render(<OfferPage token="another-link" />);
  await screen.findByRole('heading', { name: 'This link does not work' });
  cleanup();

  // A bound policy was not withdrawn, whatever happens to the link later.
  const bound = { policyNumber: 'DEMO-12345678', at: '2026-12-19T14:00:00.000Z' };
  await open(clientOffer({ ...signedByClient, expiresAt, state: 'bound', bound }));
  cleanup();
  await open(gone());
  expect(title().textContent).toBe('This link does not work');
  cleanup();

  // After the demo has ended nobody knows what came of it.
  sessionStorage.clear();
  await open(clientOffer({ ...signedByClient, expiresAt: '2020-01-01T00:00:00.000Z' }), gone());
  fireEvent.click(button('Check if it is complete'));
  await screen.findByRole('heading', { name: 'This link does not work' });
});

it('says the same about a withdrawn link when there were too many wrong ones', async () => {
  const tooMany = () => refusal(429, 'TOO_MANY_TRIES', 'Too many tries. Please wait an hour.');
  await open(gone());
  const text = document.body.textContent;
  cleanup();
  await open(tooMany());
  expect(document.body.textContent).toBe(text);
  expect(screen.queryByRole('button')).toBeNull();
  cleanup();
  await open(clientOffer(), tooMany());
  fillIn();
  fireEvent.click(button('Sign'));
  await screen.findByRole('heading', { name: 'This link does not work' });
});

it('says when the new policy starts, and not to cancel the old one', async () => {
  const bound = { policyNumber: 'DEMO-12345678', at: '2026-12-19T14:00:00.000Z' };
  const before =
    /starts on January 15, 2027.*Do not cancel your current policy before the new one is/;
  const after = /starts on January 15, 2027.*do not cancel it for an earlier day/;
  for (const [offer, text] of [
    [clientOffer(), before],
    [clientOffer(signedByClient), before],
    [clientOffer({ ...signedByClient, state: 'bound', bound }), after],
  ] as const) {
    await open(offer);
    screen.getByText(text);
    cleanup();
  }
});

it('puts everything that was signed into the record', async () => {
  const added = [{ id: 'more', label: 'More spoilage', priceCents: 18_500 }];
  const signed = {
    ...snapshot,
    items: [...snapshot.items, items.waiting],
    endorsements: added,
    message: 'As agreed on the phone.',
  };
  await open(clientOffer({ ...signedByClient, snapshot: signed }));
  const record = within(screen.getByRole('article'));
  const headings = record.getAllByRole('heading', { level: 3 }).map((each) => each.textContent);
  expect(headings).toEqual([
    'Accepted changes',
    'The rest of the coverage',
    'Added to the quote',
    'What the agent wrote',
    'Answers about the business',
    'Signature',
  ]);
  record.getByText('More spoilage');
  record.getByText('How many people?');
  expect(record.getAllByText(/Agent’s reason: /).map((each) => each.textContent)).toEqual([
    `Agent’s reason: ${items.water.acceptedBecause}`,
    `Agent’s reason: ${items.deductible.acceptedBecause}`,
    `Agent’s reason: ${items.waiting.acceptedBecause}`,
  ]);
  record.getByText('As agreed on the phone.');
  record.getByText(items.waiting.words.accepting ?? 'missing');
  record.getByText('Fingerprint');
  record.getByText('ffff ffff ffff');
});

it('lists the main coverages first in the record', async () => {
  const { finding } = items.spoilage;
  const like = (itemId: 'general_aggregate' | 'contents') => offerItem({ ...finding, itemId });
  const list = [items.cyber, items.spoilage, like('contents'), like('general_aggregate')];
  await open(clientOffer({ ...signedByClient, snapshot: { ...snapshot, items: list } }));
  const record = within(screen.getByRole('article'));
  const terms = record.getAllByRole('term').map((each) => each.textContent);
  expect(terms.filter((term) => /aggregate|personal|Spoilage|Cyber/.test(term))).toEqual([
    'General aggregate',
    'Business personal property',
    'Spoilage',
    'Cyber incident',
  ]);
  expect(record.queryByRole('heading', { name: 'Accepted changes' })).toBeNull();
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
  await screen.findByRole('heading', { name: 'Your new policy with Northgale is set up' });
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
