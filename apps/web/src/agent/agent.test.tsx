import { ParityTheme } from '@parity/ui';
import type { ExtractedItem, Origin, PolicyItems, PolicyView } from '@parity/contracts';
import { catalogue, itemIds, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { routes } from '../routes';

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has no layout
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

const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message, requestId: 'r1' } }, { status });

const pages = [
  'Spoilage $50,000\nSpoiled stock needs a log.\nWater backup $25,000',
  '<img src=x onerror=alert(1)>',
];
const source = { page: 1, start: 0, end: 16 };
const mention = { page: 1, start: 17, end: 43 };

function statedValue(itemId: ItemId): Value {
  const item: CoverageItem = catalogue[itemId];
  if (item.type === 'choice') return { status: 'stated', value: 'replacement_cost' };
  return { status: 'stated', value: item.type === 'included' ? true : 5_000_00 };
}

/** Every value is checked, apart from a look at spoilage, and its limit offered as water backup. */
function policyView(confirmed: Partial<Record<ItemId, Value>> = {}, origin?: Origin): PolicyView {
  const refused: ExtractedItem = {
    value: { status: 'unknown' },
    flag: 'wrong_item',
    claimed: { status: 'stated', value: 50_000_00 },
    source,
    mentions: [],
  };
  const look: ExtractedItem = {
    value: { status: 'stated', value: 50_000_00 },
    flag: 'mentioned_elsewhere',
    claimed: null,
    source,
    mentions: [mention],
  };
  const items = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      {
        ...(itemId === 'water_backup'
          ? refused
          : itemId === 'spoilage'
            ? look
            : { value: statedValue(itemId), flag: null, claimed: null, source, mentions: [] }),
        confirmed: confirmed[itemId]
          ? { value: confirmed[itemId], how: 'corrected', at: '2026-12-19T12:00:00.000Z' }
          : null,
      },
    ]),
  ) as unknown as PolicyItems;
  return {
    id: 'p1',
    title: 'Juniper Street Bakery',
    expiresAt: '2026-12-20T12:00:00.000Z',
    origin: origin ?? { kind: 'recorded', because: 'no_key', model: 'some-model' },
    pages,
    items,
    confirmedPolicy: null,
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

it('keeps values that are refused or need a look out of the group that is confirmed together', async () => {
  await openPolicy();
  const single = screen.getByRole('region', { name: 'Check one by one' });
  expect(
    within(single).getByRole('button', { name: /Water backup.*Unknown.*Failed/ }),
  ).toBeTruthy();
  expect(
    within(single).getByRole('button', { name: /Spoilage.*\$50,000.*Needs a look/ }),
  ).toBeTruthy();
  fetchMock.mockResolvedValueOnce(Response.json(policyView()));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm these 16' }));
  await waitFor(() => {
    expect(sentBody(1)).toEqual({ action: 'confirm_checked' });
  });
});

it('shows why a value was refused, marks its source, and does not fill it in', async () => {
  await openPolicy();
  fireEvent.click(row(/Water backup/));
  expect(screen.getByText(/does not name this item/)).toBeTruthy();
  expect(screen.getByText('$50,000', { selector: 'strong' })).toBeTruthy();
  expect(document.querySelector('mark')?.textContent).toBe('Spoilage $50,000');
  expect(screen.getAllByRole<HTMLInputElement>('radio').some(({ checked }) => checked)).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText('Choose what the policy says.');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
  const amount = await screen.findByRole('textbox', { name: 'Amount in dollars' });
  fireEvent.change(amount, { target: { value: 'lots' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  const error = await screen.findByText(/Enter an amount in dollars/);
  const errorId = error.closest('[id]')?.id ?? 'missing';
  expect(amount.getAttribute('aria-describedby')).toContain(errorId);
  expect(amount.getAttribute('aria-invalid')).toBe('true');

  fireEvent.change(amount, { target: { value: '$25,000.50' } });
  const value = { status: 'stated', value: 25_000_50 } as const;
  fetchMock.mockResolvedValueOnce(Response.json(policyView({ water_backup: value })));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(
    await screen.findByRole('button', { name: /Water backup.*\$25,000\.50.*Corrected/ }),
  ).toBeTruthy();
  expect(sentBody(1)).toEqual({ action: 'confirm_item', item: { itemId: 'water_backup', value } });
});

it('does not ask for an amount right after another answer was chosen', async () => {
  await openPolicy();
  fireEvent.click(row(/Water backup/));
  fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
  await screen.findByRole('textbox');
  fetchMock.mockResolvedValueOnce(Response.json(policyView()));
  // Both at once, as with quick keys: the amount field is still there when the form is sent.
  fireEvent.click(screen.getByRole('radio', { name: 'Not covered' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => {
    expect(sentBody(1)).toMatchObject({ item: { value: { status: 'not_included' } } });
  });
});

it('fills in a value that needs a look, and shows every other line about the item', async () => {
  await openPolicy();
  fireEvent.click(row(/^Spoilage ?\$/));
  expect(screen.getByText(/Other lines in this policy mention this too/)).toBeTruthy();
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('50,000');
  const others = screen.getByRole('region', { name: 'Other lines that may be about this' });
  expect(within(others).getByText('Spoiled stock needs a log.')).toBeTruthy();
  fireEvent.click(within(others).getByRole('button', { name: 'Show in the text' }));
  expect(document.querySelector('mark')?.textContent).toBe('Spoiled stock needs a log.');
});

it('says that a file without any item does not look like a policy', async () => {
  const view = policyView();
  for (const itemId of itemIds) {
    Object.assign(view.items[itemId], {
      value: { status: 'unknown' },
      flag: 'not_found',
      claimed: null,
      source: null,
      mentions: [],
    });
  }
  await openPolicy(view);
  expect(screen.getByRole('heading', { name: 'This does not look like a policy' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Choose another file' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Not found/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /enter the values by hand/ }));
  expect(screen.getAllByRole('button', { name: /Not found/ })).toHaveLength(itemIds.length);
});

it('keeps what was typed when saving fails, and says why', async () => {
  await openPolicy();
  fireEvent.click(row(/^Contents/));
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  fetchMock.mockResolvedValueOnce(refusal(503, 'SERVICE_UNAVAILABLE', 'Please try again shortly.'));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText('Please try again shortly.')).toBeTruthy();
  expect(amount.value).toBe('7');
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
  fireEvent.click(screen.getByRole('button', { name: 'Confirm these 16' }));
  await screen.findByRole('heading', { name: 'This demo has ended' });
  expect(screen.getByRole('link', { name: 'Start a new demo' }).getAttribute('href')).toBe(
    '/policies/new',
  );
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
  expect((await screen.findByText(/^Reading the policy/)).className).not.toContain('hidden');
  fail();
  expect((await screen.findByText(/Too many demos/)).closest('li')?.textContent).toContain(
    'A Bakery',
  );
}, 15_000);
