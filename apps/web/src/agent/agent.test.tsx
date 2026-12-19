import { ParityTheme } from '@parity/ui';
import type { ExtractedItem, Origin, PolicyItems, PolicyView, ReadPolicy } from '@parity/contracts';
import { catalogue, itemIds, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../routes';

const fetchMock = vi.fn<typeof fetch>();
const now = performance.now.bind(performance);
let skipped = 0;
/** An item takes no press in the moment after it appears. */
const aMomentLater = () => {
  skipped += 1000;
};
beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now() + skipped);
  vi.stubGlobal('fetch', fetchMock);
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has no layout
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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

const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message, requestId: 'r1' } }, { status });

const pages = [
  'Section I. Property\nSpoilage $50,000 NM 10\nSpoiled stock needs a log.\nWater backup $25,000',
  '<img src=x onerror=alert(1)>',
];
const at = (words: string) => {
  const start = pages[0]?.indexOf(words) ?? 0;
  return { page: 1, start, end: start + words.length };
};
const source = at('Spoilage $50,000');

function statedValue(itemId: ItemId): Value {
  const item: CoverageItem = catalogue[itemId];
  if (item.type === 'choice') return { status: 'stated', value: 'replacement_cost' };
  const values = { money: 5_000_00, months: 12, hours: 72, included: true } as const;
  return { status: 'stated', value: values[item.type] };
}

const plain = { failure: null, claimed: null, extra: [], named: true, mentions: [] };

/** Every item has a value, apart from water backup: for that, the limit of spoilage was offered. */
function policyView(confirmed: Partial<Record<ItemId, Value>> = {}, origin?: Origin): ReadPolicy {
  const refused: ExtractedItem = {
    ...plain,
    value: { status: 'unknown' },
    failure: 'wrong_item',
    claimed: { status: 'stated', value: 50_000_00 },
    source,
  };
  const spoilage: ExtractedItem = {
    ...plain,
    value: { status: 'stated', value: 50_000_00 },
    source,
    extra: ['NM 10'],
    mentions: [{ ...at('Spoiled stock needs a log.'), mayChange: true }],
  };
  const items = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      {
        ...(itemId === 'water_backup'
          ? refused
          : itemId === 'spoilage'
            ? spoilage
            : { ...plain, value: statedValue(itemId), source }),
        confirmed: confirmed[itemId]
          ? { value: confirmed[itemId], how: 'corrected', at: '2026-12-19T12:00:00.000Z' }
          : null,
      },
    ]),
  ) as unknown as PolicyItems;
  return {
    state: 'read',
    id: 'p1',
    title: 'Juniper Street Bakery',
    expiresAt: '2026-12-20T12:00:00.000Z',
    sent: null,
    revision: 3,
    origin: origin ?? { kind: 'recorded', because: 'no_key', model: 'some-model' },
    pages,
    items,
    confirmedPolicy: itemIds.every((itemId) => confirmed[itemId])
      ? (confirmed as ReadPolicy['confirmedPolicy'])
      : null,
  };
}

async function openPolicy(view = policyView()) {
  fetchMock.mockResolvedValueOnce(Response.json(view));
  renderAt('/policies/p1');
  await screen.findByRole('heading', { level: 1, name: 'Juniper Street Bakery' });
}
const sentBody = (call: number) =>
  JSON.parse(fetchMock.mock.calls[call]?.[1]?.body as string) as unknown;
const row = (name: RegExp) => screen.getByRole('button', { name });

it.for<[string, Origin, string, RegExp]>([
  [
    'recorded earlier',
    { kind: 'recorded', because: 'daily_limit', model: 'some-model' },
    'Recorded result',
    /read earlier by some-model.*All live readings for today are used/,
  ],
  [
    'live',
    { kind: 'live', model: 'some-model' },
    'Live AI reading',
    /Read by some-model during this demo/,
  ],
])('says where the values came from: %s', async ([, origin, title, text]) => {
  await openPolicy(policyView({}, origin));
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByText(text)).toBeTruthy();
});

/** What the API answers when these items are confirmed, and the button that confirms the open one. */
const saved = (...done: ItemId[]) => {
  const values = Object.fromEntries(done.map((itemId) => [itemId, statedValue(itemId)]));
  fetchMock.mockResolvedValueOnce(Response.json(policyView(values)));
};
/** An item is open, and the one before it is saved. */
const opened = (itemId?: ItemId) =>
  waitFor(() => {
    expect(document.activeElement?.closest('li')?.id).toBe(itemId);
    expect(document.querySelector('.ant-btn-loading')).toBeNull();
  });
const focused = () => document.activeElement?.textContent;

it('confirms one item with the value it showed, and goes on to the next', async () => {
  await openPolicy();
  // The first one is open. There is no way to confirm several.
  expect(document.querySelectorAll('[aria-expanded=true]')).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: /^Confirm/ })).toHaveLength(1);
  saved('each_occurrence');
  aMomentLater();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm $5,000' }));
  await screen.findByRole('button', { name: /^Liability, each occurrence.*Corrected/ });
  const value = { status: 'stated', value: 5_000_00 };
  expect(sentBody(1)).toEqual({ itemId: 'each_occurrence', read: value, value });
  expect(document.activeElement?.closest('li')?.id).toBe(itemIds[1]);
  expect(focused()).toBe('Confirm $5,000');
});

it('does not take a second press for the item that has only just appeared', async () => {
  await openPolicy();
  aMomentLater();
  saved('each_occurrence');
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await opened(itemIds[1]);
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await new Promise((resolve) => setTimeout(resolve, 50)); // a request would start a little later
  expect(fetchMock).toHaveBeenCalledTimes(2);
  aMomentLater();
  saved('each_occurrence', 'general_aggregate');
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

it('does not take the second press of a slow double click', async () => {
  await openPolicy();
  saved('each_occurrence');
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await opened(itemIds[1]);
  skipped += 300; // enough to see the item, but too soon after the last press
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('takes every press that is meant, however quickly the items open', async () => {
  await openPolicy();
  const press = () => {
    fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  };
  // The first item needs no wait, because nothing was pressed before it.
  saved('each_occurrence');
  press();
  await opened(itemIds[1]);
  skipped += 420; // since the last press, and so more than it takes to see the item
  saved('each_occurrence', 'general_aggregate');
  press();
  await opened(itemIds[2]);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('does not take an impatient press that meets the next item as it opens', async () => {
  await openPolicy();
  let answer = () => {};
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = () => {
          resolve(Response.json(policyView({ each_occurrence: statedValue('each_occurrence') })));
        };
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  skipped += 3000; // the server is slow
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  answer();
  await opened(itemIds[1]);
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('says that values can be changed only while they can', async () => {
  const all = Object.fromEntries(itemIds.map((itemId) => [itemId, statedValue(itemId)]));
  await openPolicy(policyView(all));
  screen.getByText(/You can still change each one/);
  cleanup();
  await openPolicy({ ...policyView(all), sent: { carrierId: 'northgale', state: 'bound' } });
  expect(screen.queryByText(/can still change/)).toBeNull();
});

it('ignores the presses that a held key repeats', async () => {
  await openPolicy();
  const confirm = screen.getByRole('button', { name: /^Confirm/ });
  // `fireEvent` returns false when the press was stopped.
  expect(fireEvent.keyDown(confirm, { key: 'Enter', repeat: true })).toBe(false);
  expect(fireEvent.keyDown(confirm, { key: 'Enter' })).toBe(true);
});

it('returns to items that were skipped, and then says that the policy is done', async () => {
  const [first, second, ...rest] = itemIds;
  const last = rest.at(-1);
  if (!first || !second || !last) throw new Error('Too few items');
  const others = itemIds.filter((itemId) => itemId !== second && itemId !== last);
  const values = Object.fromEntries(others.map((itemId) => [itemId, statedValue(itemId)]));
  await openPolicy(policyView(values));
  // Opened on the first one left. The agent goes to the last one instead.
  expect(document.querySelector('.item-open')?.id).toBe(second);
  fireEvent.click(row(new RegExp(`^${catalogue[last].label}`)));
  aMomentLater();
  saved(...others, last);
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await opened(second);
  aMomentLater();
  saved(...itemIds);
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await waitFor(() => {
    expect(focused()).toBe('Policy confirmed');
  });
  expect(document.querySelector('.item-open')).toBeNull();
});

it('shows why a value was refused, marks its source, and needs a choice', async () => {
  await openPolicy();
  fireEvent.click(row(/^Water backup.*Unknown.*Refused/));
  aMomentLater();
  expect(screen.getByText(/names another coverage and not this one/)).toBeTruthy();
  expect(screen.getByText('$50,000', { selector: 'strong' })).toBeTruthy();
  expect(document.querySelector('mark')?.textContent).toBe('Spoilage $50,000');
  expect(screen.getAllByRole<HTMLInputElement>('radio').some(({ checked }) => checked)).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText('Choose an answer.');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
  const amount = await screen.findByRole('textbox', { name: 'Amount in dollars' });
  fireEvent.change(amount, { target: { value: 'lots' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  const error = await screen.findByText(/Enter whole dollars/);
  const errorId = error.closest('[id]')?.id ?? 'missing';
  expect(amount.getAttribute('aria-describedby')).toContain(errorId);
  expect(amount.getAttribute('aria-invalid')).toBe('true');

  // A limit has no cents, so these are a typing mistake.
  fireEvent.change(amount, { target: { value: '$25,000.50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText(/Enter whole dollars/);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.change(amount, { target: { value: '$25,000.00' } });
  const value = { status: 'stated', value: 25_000_00 } as const;
  fetchMock.mockResolvedValueOnce(Response.json(policyView({ water_backup: value })));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(
    await screen.findByRole('button', { name: /^Water backup.*\$25,000.*Corrected/ }),
  ).toBeTruthy();
  expect(sentBody(1)).toEqual({ itemId: 'water_backup', read: { status: 'unknown' }, value });
});

it('does not ask for an amount right after another answer was chosen', async () => {
  await openPolicy();
  fireEvent.click(row(/^Water backup/));
  fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
  await screen.findByRole('textbox');
  fetchMock.mockResolvedValueOnce(Response.json(policyView()));
  // Both at once, as with quick keys: the amount field is still there when the form is sent.
  fireEvent.click(screen.getByRole('radio', { name: 'Not covered' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(sentBody(1)).toMatchObject({ value: { status: 'not_included' } });
  });
});

it('shows a source in its place, with notes that help to look', async () => {
  await openPolicy();
  fireEvent.click(row(/^Spoilage ?\$/));
  const excerpt = screen.getByRole('figure');
  expect(within(excerpt).getByText('Page 1, under “Section I. Property”')).toBeTruthy();
  expect(excerpt.querySelector('mark')?.textContent).toBe('Spoilage $50,000');
  expect(within(excerpt).getByText('Spoiled stock needs a log.')).toBeTruthy();
  expect(screen.getByText('Also on this line: NM 10')).toBeTruthy();
  expect(screen.getByText('May change this, page 1: “Spoiled stock needs a log.”')).toBeTruthy();
  const confirm = screen.getByRole('button', { name: 'Confirm $50,000' });
  const about = (confirm.getAttribute('aria-describedby') ?? '').split(' ');
  expect(about.map((id) => document.getElementById(id)?.textContent).join()).toContain(
    'Spoiled stock needs a log.',
  );

  screen.getByText('Read the other line about this').click();
  fireEvent.click(screen.getByRole('button', { name: 'Show on page 1' }));
  expect(document.querySelector('.sheets mark')?.textContent).toBe('Spoiled stock needs a log.');
});

it('opens a form to correct a value, also after it was confirmed', async () => {
  await openPolicy(policyView({ spoilage: { status: 'stated', value: 7_00 } }));
  fireEvent.click(row(/^Business income ?\D/));
  expect(screen.queryByRole('radio')).toBeNull();
  fireEvent.click(row(/^Spoilage ?\$7/));
  expect(screen.queryByRole('button', { name: /^Confirm/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('7');
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'It states an amount' }));
});

it('says that a file without any item does not look like a policy', async () => {
  const view = policyView();
  for (const itemId of itemIds) {
    Object.assign(view.items[itemId], {
      value: { status: 'unknown' },
      failure: 'not_found',
      claimed: null,
      source: null,
      mentions: [],
    });
  }
  await openPolicy(view);
  expect(screen.getByRole('heading', { name: 'This does not look like a policy' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Choose another file' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Not found/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Enter the values by hand' }));
  expect(screen.getAllByRole('button', { name: /Not found/ })).toHaveLength(itemIds.length);
  expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
});

it('keeps what was typed when saving fails, and says why', async () => {
  await openPolicy();
  fireEvent.click(row(/^Business personal property/));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  fetchMock.mockResolvedValueOnce(refusal(503, 'SERVICE_UNAVAILABLE', 'Please try again shortly.'));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText('Please try again shortly.')).toBeTruthy();
  expect(amount.value).toBe('7');
});

it('wants an explicit choice before it believes that something is not covered', async () => {
  const view = policyView();
  Object.assign(view.items.cyber, { value: { status: 'not_included' } });
  await openPolicy(view);
  fireEvent.click(row(/^Cyber incident.*Not covered/));
  expect(screen.getByText(/a loss stays hidden/)).toBeTruthy();
  aMomentLater();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText('Choose an answer.');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(Response.json(view));
  fireEvent.click(screen.getByRole('radio', { name: 'Not covered' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(sentBody(1)).toMatchObject({ value: { status: 'not_included' } });
  });
});

it('offers "Does not apply" for a term only when its coverage is not there', async () => {
  const spoilage = { status: 'not_included' } as const;
  for (const [values, count] of [
    [{}, 2],
    [{ spoilage }, 3],
  ] as const) {
    await openPolicy(policyView(values));
    fireEvent.click(row(/^Spoilage deductible/));
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getAllByRole('radio')).toHaveLength(count);
    expect(screen.queryAllByRole('radio', { name: 'Does not apply' })).toHaveLength(count - 2);
    cleanup();
  }
});

it('refuses more than a billion dollars, as the API does', async () => {
  await openPolicy();
  fireEvent.click(row(/^Water backup/));
  fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
  const amount = await screen.findByRole('textbox', { name: 'Amount in dollars' });
  fireEvent.change(amount, { target: { value: '1,000,000,001' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText(/up to 1 billion/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.for<[string, () => Promise<Response>, RegExp]>([
  [
    'another window was faster',
    () => Promise.resolve(refusal(409, 'CASE_CHANGED', 'Nothing was saved.')),
    /^Not saved, because something about this client was changed/,
  ],
  [
    'no reply came',
    () => Promise.reject(new TypeError('Failed to fetch')),
    /^The connection was lost/,
  ],
])('loads the newest values when %s, and keeps what was typed', async ([, reply, text]) => {
  await openPolicy();
  fireEvent.click(row(/^Business personal property/));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  const contents = { status: 'stated', value: 9_00 } as const;
  fetchMock
    .mockImplementationOnce(reply)
    .mockResolvedValueOnce(Response.json({ ...policyView({ contents }), revision: 9 }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText(text);
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/policies/p1?revision=3');
  expect(screen.getByText(/^This is now \$9\./)).toBeTruthy();
  expect(amount.value).toBe('7');

  saved('contents');
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(fetchMock.mock.lastCall?.[0]).toBe('/api/v1/policies/p1?revision=9');
  });
});

it('shows policy text as text', async () => {
  await openPolicy();
  expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
  expect(document.querySelector('img')).toBeNull();
});

it('explains an ended demo, also when it ends while the page is open', async () => {
  await openPolicy();
  fetchMock.mockImplementation(() =>
    Promise.resolve(refusal(401, 'SESSION_ENDED', 'This demo has ended.')),
  );
  aMomentLater();
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }));
  await screen.findByRole('heading', { name: 'This demo has ended' });
  expect(screen.getByRole('link', { name: 'Start a new demo' }).getAttribute('href')).toBe(
    '/policies/new',
  );
});

it('says that a value was saved although its reply got lost', async () => {
  await openPolicy();
  const ids = Array.from(document.querySelectorAll('[id]'), ({ id }) => id);
  expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  aMomentLater();
  const contents = { status: 'stated', value: 7_00 } as const;
  fireEvent.click(row(/^Business personal property/));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  fetchMock
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(Response.json({ ...policyView({ contents }), revision: 4 }));
  const confirm = screen.getByRole('button', { name: 'Confirm' });
  confirm.focus();
  fireEvent.click(confirm);
  expect((await screen.findByText(/^The connection was lost for a moment/)).textContent).toBe(
    'The connection was lost for a moment, but $7 was saved.',
  );
  expect(screen.queryByText(/another window|may not have been saved/)).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change' }));
});

it('gives the form and its item different ids', async () => {
  await openPolicy();
  fireEvent.click(row(/^Water backup/));
  expect(document.querySelectorAll('[id="water_backup"]')).toHaveLength(1);
});

it.for([
  ['a limit of nothing', /^Water backup/, '0', /must be more than 0/],
  ['a wait of more than a year', /^Business income waiting/, '8761', /up to 8,760/],
] as const)('refuses %s', async ([, item, typed, rule]) => {
  const view = policyView();
  view.items.business_income_waiting_period.value = { status: 'unknown' };
  await openPolicy(view);
  fireEvent.click(row(item));
  fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: typed } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText(rule);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('takes a deductible of nothing', async () => {
  await openPolicy();
  fireEvent.click(row(/^Property deductible/));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: '0' } });
  fetchMock.mockResolvedValueOnce(Response.json(policyView()));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(sentBody(1)).toMatchObject({ value: { status: 'stated', value: 0 } });
  });
});

describe('a policy without values', () => {
  const { id, revision, title, expiresAt } = policyView();
  const waiting = (state: 'unread' | 'reading' | 'failed'): PolicyView => ({
    state,
    id,
    revision,
    title,
    expiresAt,
    sent: null,
    pages,
  });
  /** The API: what it stores, and how it answers the request to read. */
  function api(stored: PolicyView) {
    let answer: (reply: Response | 'cut off') => void = () => {};
    const server = {
      stored,
      readings: 0,
      answer: (reply: Response | 'cut off') => {
        answer(reply);
      },
    };
    fetchMock.mockImplementation((_, init) => {
      if (init?.method !== 'POST') return Promise.resolve(Response.json(server.stored));
      server.readings++;
      return new Promise((resolve, reject) => {
        answer = (reply) => {
          if (reply === 'cut off') reject(new TypeError('Failed to fetch'));
          else resolve(reply);
        };
      });
    });
    return server;
  }
  const finish = (server: ReturnType<typeof api>) => {
    server.stored = policyView({}, { kind: 'live', model: 'some-model' });
    server.answer(Response.json(server.stored));
  };
  /** What a screen reader was told, in order. */
  function listen() {
    const said: string[] = [];
    new MutationObserver(() => {
      const now = document.querySelector('.visually-hidden[role=status]')?.textContent;
      if (now && now !== said.at(-1)) said.push(now);
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
    return said;
  }
  const openWaiting = async () => {
    renderAt('/policies/p1');
    await screen.findByRole('heading', { name: '18 values to find' });
  };

  it('shows its text and what is looked for, and then goes to the first value', async () => {
    const server = api(waiting('unread'));
    const said = listen();
    await openWaiting();
    expect(screen.getByText(/Spoiled stock needs a log/)).toBeTruthy();
    expect(screen.getAllByText('Waiting')).toHaveLength(itemIds.length);
    expect(
      screen.getByText(/usually takes 5 to 10 seconds/, { selector: '.origin p' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull(); // there is nothing to confirm
    expect(screen.queryByRole('progressbar')).toBeNull();
    await waitFor(() => {
      expect(said).toHaveLength(1);
    });
    const text = document.querySelector('.sheets');
    finish(server);
    await opened(itemIds[0]);
    expect(focused()).toBe('Confirm $5,000');
    expect(screen.getByText('Live AI reading')).toBeTruthy();
    expect(document.querySelector('.sheets')).toBe(text); // where it was scrolled to stays
    expect(server.readings).toBe(1);
    expect(said).toEqual([
      expect.stringMatching(/^The AI is reading this policy/),
      expect.stringMatching(/^The AI has read this policy/),
    ]);
  });

  it('does not take an agent who is at work away from the text', async () => {
    const server = api(waiting('unread'));
    await openWaiting();
    const text = screen.getByRole('region', { name: 'Pages' });
    text.focus();
    fireEvent.keyDown(text, { key: 'ArrowDown' });
    finish(server);
    const ready = await screen.findByRole('button', { name: 'The values are ready. Check them' });
    expect(document.activeElement).toBe(text);
    expect(document.querySelector('[aria-expanded=true]')).toBeNull();
    fireEvent.click(ready);
    await opened(itemIds[0]);
    expect(screen.queryByRole('button', { name: /The values are ready/ })).toBeNull();
  });

  it('says once that it takes long', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const server = api(waiting('unread'));
      const said = listen();
      await openWaiting();
      await act(() => vi.advanceTimersByTimeAsync(11_500));
      expect(screen.queryByText('The AI is still reading')).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(40_000));
      expect(screen.getByText('The AI is still reading')).toBeTruthy();
      finish(server);
      await opened(itemIds[0]);
      expect(said.map((text) => text.split('.')[0])).toEqual([
        'The AI is reading this policy',
        'The AI is still reading',
        'The AI has read this policy',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for a reading that runs already, after a reload or in a second tab', async () => {
    const server = api(waiting('reading'));
    await openWaiting();
    server.stored = policyView();
    await waitFor(() => opened(itemIds[0]), { timeout: 5_000 });
    expect(server.readings).toBe(0);
  });

  it('keeps the values when an older answer arrives after them', async () => {
    const server = api(waiting('unread'));
    await openWaiting();
    let answerLate = () => {};
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerLate = () => {
            resolve(Response.json(waiting('reading')));
          };
        }),
    );
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    finish(server);
    await opened(itemIds[0]);
    answerLate();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole('heading', { name: '18 values to find' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm $5,000' })).toBeTruthy();
  });

  it('says why a reading failed, and tries again', async () => {
    const server = api(waiting('unread'));
    await openWaiting();
    server.stored = waiting('failed');
    server.answer(refusal(503, 'NO_READER', 'This policy cannot be read right now.'));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(
      screen.getByText('This policy cannot be read right now.', { selector: '.origin p' }),
    ).toBeTruthy();
    expect(screen.getAllByText('Not read yet')).toHaveLength(itemIds.length);
    fireEvent.pointerDown(again);
    fireEvent.click(again);
    expect((await screen.findAllByText('Waiting')).length).toBe(itemIds.length);
    expect(focused()).toBe('18 values to find');
    finish(server);
    await opened(itemIds[0]);
    expect(server.readings).toBe(2);
  });

  it('does not start again by itself after a reading was cut off', async () => {
    const server = api(waiting('failed'));
    await openWaiting();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(
      screen.getByText(/stopped before it was finished/, { selector: '.origin p' }),
    ).toBeTruthy();
    expect(server.readings).toBe(0);
  });

  it('finds the result after the connection broke during the reading', async () => {
    const server = api(waiting('unread'));
    await openWaiting();
    server.stored = waiting('reading');
    server.answer('cut off');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    server.stored = policyView();
    await waitFor(() => opened(itemIds[0]), { timeout: 5_000 });
    expect(server.readings).toBe(1);
  });

  it('explains a demo that ended during the reading', async () => {
    const server = api(waiting('unread'));
    await openWaiting();
    const ended = () => refusal(401, 'SESSION_ENDED', 'This demo has ended.');
    fetchMock.mockImplementation(() => Promise.resolve(ended()));
    server.answer(ended());
    await screen.findByRole('heading', { name: 'This demo has ended' });
  });
});

it('explains a policy that is not there', async () => {
  fetchMock.mockResolvedValueOnce(refusal(404, 'NOT_FOUND', 'There is no such policy'));
  renderAt('/policies/other');
  await screen.findByRole('heading', { name: 'This policy is not in your demo' });
});

it('offers the samples again after they did not load', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(refusal(503, 'X', 'Not available.')));
  renderAt('/policies/new');
  const retry = await screen.findByRole('button', { name: 'Try again' }, { timeout: 10_000 });
  const about = { id: 'a', insured: 'A Bakery', insurer: 'An Insurer', about: 'Plain.' };
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ samples: [about], acceptsAnyPdf: false })),
  );
  fireEvent.click(retry);
  await screen.findByRole('heading', { name: 'A Bakery' });

  // Reading fails: the reason stands with the sample.
  let fail = () => {};
  fetchMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        fail = () => {
          resolve(refusal(429, 'DEMO_BUSY', 'Too many demos were started this hour.'));
        };
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Read policy A Bakery' }));
  expect((await screen.findByText('Opening the policy…')).className).not.toContain('hidden');
  fail();
  expect((await screen.findByText(/Too many demos/)).closest('li')?.textContent).toContain(
    'A Bakery',
  );
}, 15_000);
