import type { ExtractedItem, Origin, PolicyItems, PolicyView, ReadPolicy } from '@parity/contracts';
import { catalogue, itemIds } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';
import { ParityTheme } from '@parity/ui';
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
  const extractedOf = (itemId: ItemId) => {
    if (itemId === 'water_backup') return refused;
    if (itemId === 'spoilage') return spoilage;
    return { ...plain, value: statedValue(itemId), source };
  };
  const items = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      {
        ...extractedOf(itemId),
        confirmed: confirmed[itemId]
          ? { value: confirmed[itemId], how: 'corrected', at: '2026-12-19T12:00:00.000Z' }
          : null,
      },
    ]),
  ) as PolicyItems;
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
  await screen.findByRole('heading', { level: 1, name: 'Check each value' });
  expect(screen.getByText('Juniper Street Bakery')).toBeTruthy();
}
const sentBody = (call: number) =>
  JSON.parse(fetchMock.mock.calls[call]?.[1]?.body as string) as unknown;
const item = (itemId: ItemId) => {
  const found = document.getElementById(itemId);
  if (!found) throw new Error(`There is no ${itemId}`);
  return { element: found, ...within(found) };
};
const textOf = (itemId: ItemId) => item(itemId).element.textContent;
const change = (itemId: ItemId) => {
  fireEvent.click(item(itemId).getByRole('button', { name: /^Change/ }));
};
/** Accepts the value as it was read, or sends the form. jsdom never ends the animation of "loading". */
const confirm = (itemId: ItemId) => {
  fireEvent.click(item(itemId).getByRole('button', { name: /^(loading )?Confirm/ }));
};
/** Opens what stands around the policy's words. */
const openWords = (itemId: ItemId) => {
  fireEvent.click(document.getElementById(`${itemId}-words`) ?? document.body);
};
const marked = () => document.querySelector('.item-marked')?.id;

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
  // Each item has its own button. There is no way to confirm several.
  expect(screen.getAllByRole('button', { name: /^Confirm/ })).toHaveLength(itemIds.length);
  expect(marked()).toBe('each_occurrence');
  saved('each_occurrence');
  aMomentLater();
  confirm('each_occurrence');
  await opened(itemIds[1]);
  expect(textOf('each_occurrence')).toMatch(/\$5,000.*Corrected/);
  const value = { status: 'stated', value: 5_000_00 };
  expect(sentBody(1)).toEqual({ itemId: 'each_occurrence', read: value, value });
  expect(focused()).toBe('Confirm $5,000 for General aggregate');
  expect(marked()).toBe('general_aggregate');
});

it('does not take a second press for the item that has only just appeared', async () => {
  await openPolicy();
  aMomentLater();
  saved('each_occurrence');
  confirm('each_occurrence');
  await opened(itemIds[1]);
  confirm('general_aggregate');
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  }); // a request would start a little later
  expect(fetchMock).toHaveBeenCalledTimes(2);
  aMomentLater();
  saved('each_occurrence', 'general_aggregate');
  confirm('general_aggregate');
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

it('does not take the second press of a slow double click', async () => {
  await openPolicy();
  let clock = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => clock); // a busy computer takes longer
  saved('each_occurrence');
  confirm('each_occurrence');
  clock += 10;
  await opened(itemIds[1]);
  clock += 210; // enough to see the item, but too soon after the last press
  confirm('general_aggregate');
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('takes every press that is meant, however quickly the items open', async () => {
  await openPolicy();
  // The first item needs no wait, because nothing was pressed before it.
  saved('each_occurrence');
  confirm('each_occurrence');
  await opened(itemIds[1]);
  skipped += 420; // since the last press, and so more than it takes to see it
  saved('each_occurrence', 'general_aggregate');
  confirm('general_aggregate');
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
  confirm('each_occurrence');
  skipped += 3000; // the server is slow
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  answer();
  await opened(itemIds[1]);
  confirm('general_aggregate');
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

describe('while a save takes long', () => {
  /** Holds each answer back until it is asked for. */
  function slowServer() {
    const answers: ((reply: Response | Error) => void)[] = [];
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          answers.push((reply) => {
            if (reply instanceof Error) reject(reply);
            else resolve(reply);
          });
        }),
    );
    const sent = () => fetchMock.mock.calls.slice(1);
    return {
      sent,
      answer: async (reply: Response | Error) => {
        await waitFor(() => {
          expect(answers.length).toBeGreaterThan(0);
        });
        answers.shift()?.(reply);
        await act(
          () =>
            new Promise((resolve) => {
              setTimeout(resolve, 30);
            }),
        );
      },
    };
  }
  const storedAs = (revision: number, ...done: ItemId[]) =>
    Response.json({
      ...policyView(Object.fromEntries(done.map((itemId) => [itemId, statedValue(itemId)]))),
      revision,
    });
  const buttonOf = (itemId: ItemId) => item(itemId).getByRole('button', { name: /Confirm/ });
  const press = (itemId: ItemId) => {
    act(() => {
      buttonOf(itemId).focus();
    });
    confirm(itemId);
  };

  it('leaves the agent in the item they went on to, also in a form', async () => {
    await openPolicy();
    const server = slowServer();
    press('each_occurrence');
    change('contents');
    const amount = await screen.findByRole<HTMLInputElement>('textbox');
    amount.focus();
    fireEvent.change(amount, { target: { value: '12' } });
    await server.answer(storedAs(4, 'each_occurrence'));
    expect(textOf('each_occurrence')).toContain('Corrected');
    expect(document.activeElement).toBe(amount);
    expect(amount.value).toBe('12');
    expect(marked()).toBe('contents');
  });

  it('sends every press in order, each with the revision before it', async () => {
    await openPolicy();
    const server = slowServer();
    press('each_occurrence');
    press('contents');
    press('contents');
    press('cyber');
    await waitFor(() => {
      expect(server.sent()).toHaveLength(1);
    });
    expect(document.querySelectorAll('.ant-btn-loading')).toHaveLength(3);
    await server.answer(storedAs(4, 'each_occurrence'));
    await server.answer(storedAs(5, 'each_occurrence', 'contents'));
    await server.answer(storedAs(6, 'each_occurrence', 'contents', 'cyber'));
    expect(server.sent().map(([url]) => url)).toEqual([
      '/api/v1/policies/p1?revision=3',
      '/api/v1/policies/p1?revision=4',
      '/api/v1/policies/p1?revision=5',
    ]);
    expect([1, 2, 3].map(sentBody)).toMatchObject([
      { itemId: 'each_occurrence' },
      { itemId: 'contents' },
      { itemId: 'cyber' },
    ]);
    // From the last one that was pressed to the next open item, and not to one in between.
    await opened('general_aggregate');
  });

  it('says what failed at its own item, and saves the others', async () => {
    await openPolicy();
    const server = slowServer();
    press('each_occurrence');
    press('contents');
    await server.answer(refusal(503, 'SERVICE_UNAVAILABLE', 'Please try again shortly.'));
    expect(textOf('each_occurrence')).toContain('Please try again shortly.');
    await server.answer(storedAs(4, 'contents'));
    const contents = textOf('contents');
    expect(contents).toContain('Corrected');
    expect(contents).not.toContain('try again');
    expect(textOf('each_occurrence')).toContain('Please try again shortly.');
    expect(server.sent().map(([url]) => url)).toEqual([
      '/api/v1/policies/p1?revision=3',
      '/api/v1/policies/p1?revision=3',
    ]);
  });

  it('saves nothing over a change in another window that the agent has not seen', async () => {
    await openPolicy();
    fetchMock.mockImplementation((_, init) =>
      Promise.resolve(
        init?.method === 'PATCH'
          ? refusal(409, 'CASE_CHANGED', 'Nothing was saved.')
          : storedAs(9, 'medical_expenses'),
      ),
    );
    press('each_occurrence');
    press('contents');
    await item('contents').findByText(/^Not saved/);
    await item('each_occurrence').findByText(/^Not saved/);
    const patches = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');
    expect(patches.map(([url]) => url)).toEqual([
      '/api/v1/policies/p1?revision=3',
      '/api/v1/policies/p1?revision=3',
    ]);
  });
});

it('closes the form again without a change, with the button and with Escape', async () => {
  await openPolicy(policyView({ spoilage: { status: 'stated', value: 7_00 } }));
  for (const [itemId, label] of [
    ['spoilage', 'Keep $7 for Spoilage'],
    ['contents', 'Cancel for Business personal property'],
  ] as const) {
    change(itemId);
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: '9' } });
    fireEvent.click(item(itemId).getByRole('button', { name: label }));
    expect(screen.queryByRole('textbox')).toBeNull();
    const button = item(itemId).getByRole('button', { name: /^Change/ });
    expect(document.activeElement).toBe(button);
    change(itemId);
    // What was typed before is gone.
    expect((await screen.findByRole<HTMLInputElement>('textbox')).value).not.toBe('9');
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(document.activeElement).toBe(item(itemId).getByRole('button', { name: /^Change/ }));
  }
  expect(fetchMock).toHaveBeenCalledTimes(1);
  // A form that has to be there cannot be closed.
  expect(item('water_backup').queryByRole('button', { name: /^(Keep|Cancel)/ })).toBeNull();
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
  const button = item('each_occurrence').getByRole('button', { name: /^Confirm/ });
  // `fireEvent` returns false when the press was stopped.
  expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
  expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
});

it('returns to items that were skipped, and then says that the policy is done', async () => {
  const [first, second, ...rest] = itemIds;
  const last = rest.at(-1);
  if (!first || !second || !last) throw new Error('Too few items');
  const others = itemIds.filter((itemId) => itemId !== second && itemId !== last);
  const values = Object.fromEntries(others.map((itemId) => [itemId, statedValue(itemId)]));
  await openPolicy(policyView(values));
  // It starts with the first one left. The agent goes to the last one instead.
  expect(marked()).toBe(second);
  aMomentLater();
  saved(...others, last);
  confirm(last);
  await opened(second);
  aMomentLater();
  saved(...itemIds);
  confirm(second);
  await waitFor(() => {
    expect(focused()).toBe('Policy confirmed');
  });
  expect(screen.queryByRole('button', { name: /^Confirm/ })).toBeNull();
});

it('shows why a value was refused, marks its source, and needs a choice', async () => {
  await openPolicy();
  const water = item('water_backup');
  fireEvent.focus(water.getAllByRole('radio')[0] ?? document.body);
  expect(textOf('water_backup')).toContain('Unknown');
  expect(screen.getByText(/names another coverage and not this one/)).toBeTruthy();
  expect(screen.getByText('$50,000', { selector: 'strong' })).toBeTruthy();
  expect(document.querySelector('.sheets mark')?.textContent).toBe('Spoilage $50,000');
  expect(water.getAllByRole<HTMLInputElement>('radio').some(({ checked }) => checked)).toBe(false);

  confirm('water_backup');
  await screen.findByText('Choose an answer.');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(water.getByRole('radio', { name: 'It states an amount' }));
  const amount = await screen.findByRole('textbox', { name: 'Amount in dollars' });
  fireEvent.change(amount, { target: { value: 'lots' } });
  confirm('water_backup');
  const error = await screen.findByText(/Enter whole dollars/);
  const errorId = error.closest('[id]')?.id ?? 'missing';
  expect(amount.getAttribute('aria-describedby')).toContain(errorId);
  expect(amount.getAttribute('aria-invalid')).toBe('true');

  // A limit has no cents, so these are a typing mistake.
  fireEvent.change(amount, { target: { value: '$25,000.50' } });
  confirm('water_backup');
  await screen.findByText(/Enter whole dollars/);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.change(amount, { target: { value: '$25,000.00' } });
  const value = { status: 'stated', value: 25_000_00 } as const;
  fetchMock.mockResolvedValueOnce(Response.json(policyView({ water_backup: value })));
  confirm('water_backup');
  await waitFor(() => {
    expect(textOf('water_backup')).toMatch(/\$25,000.*Corrected/);
  });
  expect(sentBody(1)).toEqual({ itemId: 'water_backup', read: { status: 'unknown' }, value });
});

it('does not ask for an amount right after another answer was chosen', async () => {
  await openPolicy();
  fireEvent.click(item('water_backup').getByRole('radio', { name: 'It states an amount' }));
  await screen.findByRole('textbox');
  fetchMock.mockResolvedValueOnce(Response.json(policyView()));
  // Both at once, as with quick keys: the amount field is still there when the form is sent.
  fireEvent.click(item('water_backup').getByRole('radio', { name: 'Not covered' }));
  confirm('water_backup');
  await waitFor(() => {
    expect(sentBody(1)).toMatchObject({ value: { status: 'not_included' } });
  });
});

it('shows a source in its place, with notes that help to look', async () => {
  await openPolicy();
  expect(screen.queryByRole('figure')).toBeNull();
  openWords('spoilage');
  const excerpt = screen.getByRole('figure');
  expect(within(excerpt).getByText('Page 1, under “Section I. Property”')).toBeTruthy();
  expect(excerpt.querySelector('mark')?.textContent).toBe('Spoilage $50,000');
  expect(within(excerpt).getByText('Spoiled stock needs a log.')).toBeTruthy();
  expect(screen.getByText('Also on this line: NM 10')).toBeTruthy();
  expect(textOf('spoilage')).toContain('May change this: Spoiled stock needs a log.Show on page 1');
  const button = screen.getByRole('button', { name: 'Confirm $50,000 for Spoilage' });
  const about = (button.getAttribute('aria-describedby') ?? '').split(' ');
  expect(about.map((id) => document.getElementById(id)?.textContent).join()).toContain(
    'Spoiled stock needs a log.',
  );

  screen.getByText('Read the other line about this').click();
  const [inNote, inList] = screen.getAllByRole('button', { name: 'Show on page 1' });
  for (const show of [inList, inNote]) {
    openWords('contents'); // marks another line
    fireEvent.click(show ?? document.body);
    expect(document.querySelector('.sheets mark')?.textContent).toBe('Spoiled stock needs a log.');
  }
  expect(document.querySelector('.sheets mark')?.textContent).toBe('Spoiled stock needs a log.');
  // Going on within the item leaves that line marked.
  fireEvent.focus(button);
  expect(document.querySelector('.sheets mark')?.textContent).toBe('Spoiled stock needs a log.');
  openWords('spoilage');
  expect(screen.queryByRole('figure')).toBeNull();
});

it('opens a form to correct a value, also after it was confirmed', async () => {
  await openPolicy(policyView({ spoilage: { status: 'stated', value: 7_00 } }));
  const spoilage = item('spoilage');
  expect(spoilage.queryByRole('radio')).toBeNull();
  expect(spoilage.queryByRole('button', { name: /^Confirm/ })).toBeNull();
  expect(spoilage.element.textContent).toMatch(/\$7.*Corrected/);
  change('spoilage');
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('7');
  expect(document.activeElement).toBe(spoilage.getByRole('radio', { name: 'It states an amount' }));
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
  expect(screen.queryByText(/The AI found nothing about this/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Enter the values by hand' }));
  expect(screen.getAllByText(/The AI found nothing about this/)).toHaveLength(itemIds.length);
  expect(document.activeElement?.closest('li')?.id).toBe(itemIds[0]);
  expect(screen.queryByRole('heading', { name: 'Written the same way' })).toBeNull();
  expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
});

it('keeps what was typed when saving fails, and says why', async () => {
  await openPolicy();
  change('contents');
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  fetchMock.mockResolvedValueOnce(refusal(503, 'SERVICE_UNAVAILABLE', 'Please try again shortly.'));
  confirm('contents');
  expect(await screen.findByText('Please try again shortly.')).toBeTruthy();
  expect(amount.value).toBe('7');
});

it('wants an explicit choice before it believes that something is not covered', async () => {
  const view = policyView();
  Object.assign(view.items.cyber, { value: { status: 'not_included' } });
  await openPolicy(view);
  expect(screen.getByText(/a loss stays hidden/)).toBeTruthy();
  aMomentLater();
  confirm('cyber');
  await screen.findByText('Choose an answer.');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(Response.json(view));
  fireEvent.click(item('cyber').getByRole('radio', { name: 'Not covered' }));
  confirm('cyber');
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
    change('spoilage_deductible');
    expect(item('spoilage_deductible').getAllByRole('radio')).toHaveLength(count);
    expect(
      item('spoilage_deductible').queryAllByRole('radio', { name: 'Does not apply' }),
    ).toHaveLength(count - 2);
    cleanup();
  }
});

it('refuses more than a billion dollars, as the API does', async () => {
  await openPolicy();
  fireEvent.click(item('water_backup').getByRole('radio', { name: 'It states an amount' }));
  const amount = await screen.findByRole('textbox', { name: 'Amount in dollars' });
  fireEvent.change(amount, { target: { value: '1,000,000,001' } });
  confirm('water_backup');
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
  change('contents');
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  const contents = { status: 'stated', value: 9_00 } as const;
  fetchMock
    .mockImplementationOnce(reply)
    .mockResolvedValueOnce(Response.json({ ...policyView({ contents }), revision: 9 }));
  confirm('contents');
  await screen.findByText(text);
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/policies/p1?revision=3');
  expect(screen.getByText(/^This is now \$9\./)).toBeTruthy();
  expect(amount.value).toBe('7');

  saved('contents');
  confirm('contents');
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
  confirm('each_occurrence');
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
  change('contents');
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  fetchMock
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(Response.json({ ...policyView({ contents }), revision: 4 }));
  item('contents')
    .getByRole('button', { name: /^Confirm/ })
    .focus();
  confirm('contents');
  expect((await screen.findByText(/^The connection was lost for a moment/)).textContent).toBe(
    'The connection was lost for a moment, but $7 was saved.',
  );
  expect(screen.queryByText(/another window|may not have been saved/)).toBeNull();
  expect(document.activeElement).toBe(item('contents').getByRole('button', { name: /^Change/ }));
});

it('gives the form and its item different ids', async () => {
  await openPolicy();
  expect(document.querySelectorAll('[id="water_backup"]')).toHaveLength(1);
});

it.for([
  ['a limit of nothing', 'water_backup', '0', /must be more than 0/],
  ['a wait of more than a year', 'business_income_waiting_period', '8761', /up to 8,760/],
] as const)('refuses %s', async ([, itemId, typed, rule]) => {
  const view = policyView();
  view.items.business_income_waiting_period.value = { status: 'unknown' };
  await openPolicy(view);
  fireEvent.click(item(itemId).getByRole('radio', { name: 'It states an amount' }));
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: typed } });
  confirm(itemId);
  await screen.findByText(rule);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('takes a deductible of nothing', async () => {
  await openPolicy();
  change('property_deductible');
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: '0' } });
  fetchMock.mockResolvedValueOnce(Response.json(policyView()));
  confirm('property_deductible');
  await waitFor(() => {
    expect(sentBody(1)).toMatchObject({ value: { status: 'stated', value: 0 } });
  });
});

describe('two groups', () => {
  const names = (group: string) => {
    const list = screen.queryByRole('list', { name: group });
    return Array.from(list?.children ?? [], ({ id }) => id);
  };
  /** The policy states $50,000 for these two, and nothing speaks against it. */
  const plainView = (confirmed: Partial<Record<ItemId, Value>> = {}) => {
    const view = policyView(confirmed);
    const value = { status: 'stated', value: 50_000_00 } as const;
    Object.assign(view.items.general_aggregate, { value });
    Object.assign(view.items.contents, { value });
    return view;
  };

  it('goes through what needs a closer look first, and moves nothing that is confirmed', async () => {
    await openPolicy(plainView());
    expect(names('Written the same way')).toEqual(['general_aggregate', 'contents']);
    const closer = names('Look closer');
    expect(closer).toHaveLength(16);
    expect(marked()).toBe('each_occurrence');
    aMomentLater();
    fetchMock.mockResolvedValueOnce(
      Response.json(plainView({ each_occurrence: statedValue('each_occurrence') })),
    );
    confirm('each_occurrence');
    // Not to the general aggregate, which is next in the catalogue.
    await opened('products_aggregate');
    expect(names('Look closer')).toEqual(closer);
    screen.getByText('1 of 16 confirmed');
    screen.getByText('0 of 2 confirmed');
  });

  it('says on each card what there is to look at', async () => {
    await openPolicy(plainView());
    expect(textOf('medical_expenses')).toContain('Written differently');
    expect(textOf('contents')).not.toContain('Written differently');
  });

  it('marks what the mouse rests on, and keeps it when the mouse leaves', async () => {
    await openPolicy(plainView());
    const point = (itemId: ItemId, pointerType: string) =>
      fireEvent.pointerMove(item(itemId).element, { pointerType });
    const wait = (ms: number) =>
      act(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, ms);
          }),
      );
    point('spoilage', 'mouse');
    await wait(50);
    fireEvent.pointerOut(item('spoilage').element, { pointerType: 'mouse' });
    await wait(200);
    expect(marked()).toBe('each_occurrence'); // only passed over
    fireEvent.pointerOver(item('spoilage').element, { pointerType: 'mouse' }); // the page moved
    point('spoilage', 'touch');
    await wait(200);
    expect(marked()).toBe('each_occurrence');
    point('spoilage', 'mouse');
    await wait(200);
    expect(marked()).toBe('spoilage');
    fireEvent.pointerOut(item('spoilage').element, { pointerType: 'mouse' });
    await wait(200);
    expect(marked()).toBe('spoilage');
    expect(document.activeElement).toBe(document.body); // the focus stays
  });

  it('marks and confirms the same item with the keyboard, wherever the mouse is', async () => {
    await openPolicy(plainView());
    const wait = () =>
      act(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, 200);
          }),
      );
    const button = item('contents').getByRole('button', { name: /^Confirm/ });
    act(() => {
      button.focus();
    });
    expect(button.matches(':focus-visible')).toBe(true);
    fireEvent.pointerMove(item('spoilage').element, { pointerType: 'mouse' });
    await wait();
    expect(marked()).toBe('contents');
    // After a press with the mouse nothing shows the focus, so the mouse can mark another item.
    fireEvent.click(document.getElementById('spoilage-words') ?? document.body);
    expect(marked()).toBe('spoilage');
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(false); // only goes back to it
    expect(marked()).toBe('contents');
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
  });

  it('keeps the reason on a card after it is confirmed', async () => {
    const closed: ItemId[] = ['water_backup', 'medical_expenses', 'spoilage'];
    await openPolicy(plainView(Object.fromEntries(closed.map((id) => [id, statedValue(id)]))));
    const waterBackup = textOf('water_backup');
    expect(waterBackup).toContain('names another coverage and not this one');
    expect(waterBackup).not.toContain('Look for the line');
    expect(textOf('medical_expenses')).toContain('Written differently');
    expect(textOf('spoilage')).toContain('May change this');
    for (const { id } of document.querySelectorAll('.cards .item')) {
      expect(document.querySelectorAll(`#${id} .item-notes > *`).length).toBeGreaterThan(0);
    }
  });

  it('takes a quick press on an item that the mouse has just marked', async () => {
    await openPolicy(plainView());
    aMomentLater();
    act(() => {
      document.getElementById('spoilage-words')?.focus();
    });
    expect(marked()).toBe('spoilage');
    fetchMock.mockResolvedValueOnce(Response.json(plainView()));
    confirm('spoilage');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it('marks nothing for an item that has no line', async () => {
    const view = plainView();
    Object.assign(view.items.cyber, {
      value: { status: 'unknown' },
      failure: 'not_found',
      source: null,
    });
    await openPolicy(view);
    fireEvent.focus(document.getElementById('cyber-words') ?? document.body);
    expect(document.querySelector('.sheets mark')).toBeNull();
    screen.getByText('There is no line to mark for “Cyber incident”.');
  });
});

it('follows another window only where the agent is not at work', async () => {
  await openPolicy();
  change('contents');
  const amount = await screen.findByRole<HTMLInputElement>('textbox');
  fireEvent.change(amount, { target: { value: '7' } });
  const nine = { status: 'stated', value: 9_00 } as const;
  fetchMock
    .mockResolvedValueOnce(refusal(409, 'CASE_CHANGED', 'Nothing was saved.'))
    .mockResolvedValueOnce(Response.json(policyView({ contents: nine, water_backup: nine })));
  confirm('each_occurrence');
  await item('each_occurrence').findByText(/^Not saved/);
  expect(amount.value).toBe('7');
  expect(textOf('contents')).toContain('This is now $9.');
  // This one was not touched, so its form has made way for the value.
  const waterBackup = textOf('water_backup');
  expect(waterBackup).toMatch(/\$9.*Corrected/);
  expect(waterBackup).not.toContain('This is now');
  expect(item('water_backup').queryByRole('radio')).toBeNull();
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
      const text = document.querySelector('.visually-hidden[role=status]')?.textContent;
      if (text && text !== said.at(-1)) said.push(text);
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
    expect(focused()).toBe('Confirm $5,000 for Liability, each occurrence');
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
    // The values are there, and nothing has moved.
    expect(screen.getByRole('heading', { name: '18 values to check' })).toBeTruthy();
    expect(screen.getAllByText('To confirm')).toHaveLength(itemIds.length);
    expect(screen.queryByRole('button', { name: /^Confirm/ })).toBeNull();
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
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 50);
        }),
    );
    expect(screen.queryByRole('heading', { name: '18 values to find' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Confirm/ })).toHaveLength(itemIds.length);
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
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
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
